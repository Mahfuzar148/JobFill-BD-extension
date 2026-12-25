import { doc, getDoc, runTransaction, serverTimestamp, Timestamp } from 'firebase/firestore/lite';
import { signOut } from 'firebase/auth/web-extension';
import { IndexedDBManager, STORES } from '../database/indexeddb';
import { MappingRepository } from '../database/mapping-repository';
import { getAllProfiles, lockVault, normalizeLoadedProfile, saveAllProfiles, setActiveProfileId } from '../services/storage';
import type { UserProfile } from '../types/profile';
import { createEmptyProfile } from '../types/defaults';
import { decryptDataWithKey, deriveMasterVaultCryptoKey, encryptDataWithKey, generateSaltHex } from '../utils/crypto';
import type { EncryptedPayload } from '../utils/crypto';
import { firebaseAuth, firebaseFirestore } from './firebase-client';
import { firebaseBackupStatusKey, firebaseProfileChangedKey, firebaseProfileOwnerKey } from './firebase-config';
import { profileOwner, requireProfileOwner } from './firebase-profile-access';
import { checkPointer, removeFileParts, restoreFiles, stageFiles, verifyFiles, type FileManifest, type FilePointer } from './firebase-file-backup';

const recordId = 'firebase_profile_backup_key';
const iterations = 600_000;
const maxCiphertextLength = 900_000;
const revisionConflict = 'FIREBASE_BACKUP_REVISION_CHANGED';

interface LocalBackupKey {
  id: typeof recordId;
  uid: string;
  key: CryptoKey;
  salt: string;
  revision: string | null;
  changeId: string | null;
  files?: FileManifest;
}

export interface FirebaseBackupStatus {
  uid: string;
  updatedAt?: number;
  files?: { documents: number; cvs: number };
  problem?: 'conflict' | 'locked' | 'retry' | 'size';
}

export interface CloudAppData {
  bookmarks?: Array<Record<string, unknown>>;
  applications?: Array<Record<string, unknown>>;
  mappings?: Array<Record<string, unknown>>;
}

function keyRequest<T>(mode: IDBTransactionMode, operation: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return IndexedDBManager.executeTransaction(STORES.VAULT_STORE, mode, (store) => new Promise((resolve, reject) => {
    const request = operation(store);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  }));
}

async function readStoreRecords(storeName: string): Promise<Array<Record<string, unknown>>> {
  try {
    const rows = await IndexedDBManager.executeTransaction<unknown>(storeName, 'readonly', (store) => new Promise((resolve, reject) => {
      const request = store.getAll();
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    }));
    return Array.isArray(rows) ? (rows as Array<Record<string, unknown>>) : [];
  } catch {
    return [];
  }
}

async function readOptionalAppData(): Promise<CloudAppData | undefined> {
  const [bookmarks, applications] = await Promise.all([
    readStoreRecords(STORES.BOOKMARKS),
    readStoreRecords(STORES.APPLICATIONS),
  ]);
  let mappings: Array<Record<string, unknown>> = [];
  try {
    if (typeof chrome !== 'undefined' && chrome.storage?.local) {
      const res = await chrome.storage.local.get('jobfill_adaptive_mapping_memory');
      if (Array.isArray(res?.jobfill_adaptive_mapping_memory)) {
        mappings = res.jobfill_adaptive_mapping_memory;
      }
    }
  } catch {
    mappings = [];
  }
  if (!bookmarks.length && !applications.length && !mappings.length) return undefined;
  return {
    ...(bookmarks.length ? { bookmarks } : {}),
    ...(applications.length ? { applications } : {}),
    ...(mappings.length ? { mappings } : {}),
  };
}

async function restoreOptionalAppData(appData?: CloudAppData): Promise<void> {
  if (!appData || typeof appData !== 'object') return;
  const mergeStore = async (storeName: string, keyField: string, incoming?: Array<Record<string, unknown>>) => {
    if (!Array.isArray(incoming) || !incoming.length) return;
    try {
      const existing = await readStoreRecords(storeName);
      const byKey = new Map(existing.map((item) => [String(item[keyField] ?? ''), item]));
      const toWrite: Array<Record<string, unknown>> = [];
      for (const item of incoming) {
        if (!item || typeof item !== 'object') continue;
        const key = String(item[keyField] ?? '');
        if (!key) continue;
        const prior = byKey.get(key);
        const priorTs = Number(prior?.updatedAt ?? prior?.savedAt ?? 0);
        const nextTs = Number(item.updatedAt ?? item.savedAt ?? 0);
        if (!prior || nextTs > priorTs) {
          toWrite.push(item);
        }
      }
      if (!toWrite.length) return;
      await IndexedDBManager.executeTransaction(storeName, 'readwrite', (store) => new Promise<void>((resolve, reject) => {
        for (const item of toWrite) store.put(item);
        const tx = store.transaction;
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      }));
    } catch {
      // Non-fatal: profile restore remains intact even if optional hub stores are unavailable.
    }
  };
  await mergeStore(STORES.BOOKMARKS, 'jobId', appData.bookmarks);
  await mergeStore(STORES.APPLICATIONS, 'jobId', appData.applications);
  if (Array.isArray(appData.mappings) && appData.mappings.length) {
    try {
      await MappingRepository.importMappings(appData.mappings as never[]);
    } catch {
      // Ignore mapping restore failure cleanly.
    }
  }
}

function backupDocument(uid: string) {
  return doc(firebaseFirestore, 'jobfillBdProfileBackups', uid);
}

export async function hasSavedFirebaseProfiles(uid: string) {
  await requireProfileOwner();
  if (firebaseAuth.currentUser?.uid !== uid) throw new Error('Sign in to the profile owner account.');
  return (await getDoc(backupDocument(uid))).exists();
}

function confirmAccount(uid: string) {
  if (firebaseAuth.currentUser?.uid !== uid) throw new Error('The signed-in account changed. Try again.');
}

function parseBackup(value: unknown) {
  const backup = value as { revision?: unknown; encrypted?: EncryptedPayload; fileSet?: FilePointer } | undefined;
  const encrypted = backup?.encrypted;
  if (!backup || typeof backup.revision !== 'string' || !encrypted || encrypted.version !== '1.0' ||
    encrypted.algorithm !== 'AES-GCM' || encrypted.iterations !== iterations ||
    !/^[a-f0-9]{32}$/.test(encrypted.saltHex) || !/^[a-f0-9]{24}$/.test(encrypted.ivHex) ||
    typeof encrypted.ciphertextHex !== 'string' || encrypted.ciphertextHex.length > maxCiphertextLength ||
    encrypted.ciphertextHex.length < 32 || encrypted.ciphertextHex.length % 2 !== 0 ||
    !/^[a-f0-9]+$/.test(encrypted.ciphertextHex)) throw new Error('The cloud backup format is invalid.');
  if (backup.fileSet !== undefined) checkPointer(backup.fileSet);
  return { revision: backup.revision, encrypted, fileSet: backup.fileSet };
}

function parseProfiles(plaintext: string, pointer?: FilePointer): { profiles: UserProfile[]; files?: FileManifest; appData?: CloudAppData } {
  const { profiles, files, appData } = JSON.parse(plaintext);
  if (files?.id !== pointer?.id || files?.count !== pointer?.count) throw new Error('File backup reference mismatch.');
  if (!Array.isArray(profiles) || !profiles.length || profiles.some((profile) =>
    !profile || typeof profile.id !== 'string' || typeof profile.profileName !== 'string' ||
    !profile.personal || !profile.address || !profile.ssc) ||
    new Set(profiles.map((profile: UserProfile) => profile.id)).size !== profiles.length) throw new Error('The cloud backup has invalid profile records.');
  return { profiles: profiles.map(normalizeLoadedProfile), files, appData };
}

function profileWithoutDocuments(profile: UserProfile): UserProfile {
  return { ...profile, documents: [] };
}

function isUntouchedDefaultProfile(profile: UserProfile) {
  if (profile.profileName !== 'My Job Profile' || profile.createdAt !== profile.updatedAt) return false;
  const empty = normalizeLoadedProfile(createEmptyProfile('My Job Profile'));
  return JSON.stringify({ ...profile, id: empty.id, createdAt: empty.createdAt, updatedAt: empty.updatedAt }) === JSON.stringify(empty);
}

function mergeProfiles(cloudProfiles: UserProfile[], localProfiles: UserProfile[]) {
  const merged = new Map(cloudProfiles.map((profile) => [profile.id, profileWithoutDocuments(profile)]));
  for (const local of localProfiles) {
    const remote = merged.get(local.id);
    if (!remote || local.updatedAt >= remote.updatedAt) merged.set(local.id, local);
    else merged.set(local.id, { ...remote, documents: local.documents });
  }
  return [...merged.values()];
}

async function writeBackup(local: LocalBackupKey, changeId: string, revision = changeId, includeFiles = !!local.files) {
  confirmAccount(local.uid);
  const profiles = (await getAllProfiles()).map(profileWithoutDocuments);
  const files = includeFiles ? await stageFiles(local.uid, local.key, profiles, local.files) : undefined;
  const appData = await readOptionalAppData();
  const staged = files && files.id !== local.files?.id;
  const ref = backupDocument(local.uid);
  try {
    let encrypted = await encryptDataWithKey(
      JSON.stringify(appData ? { profiles, files, appData } : { profiles, files }),
      local.key,
      local.salt,
      iterations
    );
    if (encrypted.ciphertextHex.length > maxCiphertextLength && appData) {
      // Prioritize core applicant profiles and encrypted files if optional tracker/bookmarks push size over limit.
      encrypted = await encryptDataWithKey(JSON.stringify({ profiles, files }), local.key, local.salt, iterations);
    }
    if (encrypted.ciphertextHex.length > maxCiphertextLength) throw new Error('FIREBASE_BACKUP_TOO_LARGE');
    await runTransaction(firebaseFirestore, async (tx) => {
      confirmAccount(local.uid);
      const current = (await tx.get(ref)).data();
      if (current?.revision === revision && !staged) return;
      if ((current?.revision ?? null) !== local.revision || current?.fileSet?.id !== local.files?.id) {
        throw new Error(revisionConflict);
      }
      const pointer = files ? { fileSet: { id: files.id, count: files.count } } : {};
      tx.set(ref, { encrypted, revision, updatedAt: serverTimestamp(), ...pointer });
    });
  } catch (error) {
    // A lost commit response is ambiguous. Never delete a generation that may have been published.
    if (staged && files) {
      try {
        const current = (await getDoc(ref)).data();
        // A newer generation could already be reusing entries from a successful commit.
        if (current?.fileSet?.id !== files.id && (current?.revision === local.revision || !current ||
            (error instanceof Error && error.message === revisionConflict))) {
          await removeFileParts(local.uid, files, local.files);
        }
      } catch { /* Retry on the next saved change. */ }
    }
    throw error;
  }

  await rememberBackup({ ...local, revision, changeId, files }, Date.now());
  if (staged && local.files) await removeFileParts(local.uid, local.files, files).catch(() => {});
}

async function rememberBackup(local: LocalBackupKey, updatedAt?: number) {
  confirmAccount(local.uid);
  await keyRequest('readwrite', (store) => store.put(local));
  const status: FirebaseBackupStatus = { uid: local.uid };
  if (local.files) status.files = { documents: local.files.documents, cvs: local.files.cvs };
  if (updatedAt !== undefined) status.updatedAt = updatedAt;
  await chrome.storage.local.set({ [firebaseBackupStatusKey]: status, [firebaseProfileOwnerKey]: local.uid });
}

export function enableFirebaseProfileBackup(passphrase: string, includeFiles = false) {
  return navigator.locks.request(recordId, async () => {
    await requireProfileOwner();
    if (passphrase.trim().length < 12) throw new Error('Use a backup passphrase with at least 12 characters.');
    const user = firebaseAuth.currentUser;
    if (!user) throw new Error('Sign in to Firebase first.');
    const existing = await getDoc(backupDocument(user.uid));
    const cloudRecord = existing.data();
    const remote = cloudRecord ? parseBackup(cloudRecord) : undefined;
    const salt = remote?.encrypted.saltHex ?? generateSaltHex();
    const key = await deriveMasterVaultCryptoKey(passphrase, salt, iterations);
    let profilesChanged = true;
    let files: FileManifest | undefined;
    if (remote) {
      const decoded = parseProfiles(await decryptDataWithKey(remote.encrypted, key), remote.fileSet);
      const cloudProfiles = decoded.profiles;
      files = decoded.files;
      const localProfiles = await getAllProfiles();
      const onlyLocalDefault = localProfiles.length === 1 && isUntouchedDefaultProfile(localProfiles[0]);
      const merged = mergeProfiles(cloudProfiles, onlyLocalDefault ? [] : localProfiles);
      profilesChanged = JSON.stringify(merged.map(profileWithoutDocuments)) !== JSON.stringify(cloudProfiles.map(profileWithoutDocuments));
      confirmAccount(user.uid);
      if (files) {
        const filesChanged = await restoreFiles(user.uid, key, files, cloudProfiles, merged);
        profilesChanged = profilesChanged || filesChanged;
      }
      confirmAccount(user.uid);
      await saveAllProfiles(merged);
      await restoreOptionalAppData(decoded.appData);
      if (onlyLocalDefault) {
        const firstProfile = cloudProfiles.find((profile) => !isUntouchedDefaultProfile(profile)) ?? cloudProfiles[0];
        await setActiveProfileId(firstProfile.id);
      }
    }
    const local = { id: recordId, uid: user.uid, key, salt, revision: remote?.revision ?? null, changeId: null, files } as const;
    const changes = await chrome.storage.local.get(firebaseProfileChangedKey);
    const changeId = typeof changes[firebaseProfileChangedKey] === 'string' ? changes[firebaseProfileChangedKey] : crypto.randomUUID();
    if (remote && !profilesChanged && (!includeFiles || files)) {
      const updatedAt = cloudRecord?.updatedAt;
      await rememberBackup({ ...local, changeId }, updatedAt instanceof Timestamp ? updatedAt.toMillis() : undefined);
    } else {
      await writeBackup(local, changeId, crypto.randomUUID(), !!files || includeFiles);
    }
    return remote ? 'Cloud profiles restored and automatic backup enabled.' : 'Encrypted backup saved. Automatic backup is enabled.';
  });
}

export async function enableFirebaseFileBackup() {
  return navigator.locks.request(recordId, async () => {
    await requireProfileOwner();
    const local: LocalBackupKey | undefined = await keyRequest('readonly', store => store.get(recordId));
    if (!local) throw new Error('Restore or enable profile backup first.');
    confirmAccount(local.uid);
    const changes = await chrome.storage.local.get(firebaseProfileChangedKey);
    await writeBackup(local, changes[firebaseProfileChangedKey] ?? crypto.randomUUID(), crypto.randomUUID(), true);
  });
}

// Compare the live Firestore value with the saved device profiles on this device.
// Never return profile text, encryption keys or passwords to the UI.
export async function verifyFirebaseProfileBackup() {
  await flushFirebaseProfileBackup();
  return navigator.locks.request(recordId, async () => {
    await requireProfileOwner();
    const local: LocalBackupKey | undefined = await keyRequest('readonly', store => store.get(recordId));
    if (!local) throw new Error('Enter your original backup passphrase to reconnect.');
    confirmAccount(local.uid);
    const data = (await getDoc(backupDocument(local.uid))).data();
    if (!data) throw new Error('Cloud backup missing. Set up backup again to save your current profiles.');
    const remote = parseBackup(data);
    if (local.revision !== remote.revision) throw new Error('The cloud backup has changed. Restore it before continuing.');
    const { profiles: stored, files } = parseProfiles(await decryptDataWithKey(remote.encrypted, local.key), remote.fileSet);
    const profiles = (await getAllProfiles()).map(profileWithoutDocuments);
    const byId = new Map(stored.map(profile => [profile.id, profileWithoutDocuments(profile)]));
    // Key order has no meaning in JSON objects. Preserve the order of arrays.
    const canonical = (value: unknown) => JSON.stringify(value, (_key, item) =>
      item && typeof item === 'object' && !Array.isArray(item)
        ? Object.fromEntries(Object.keys(item).sort().map(key => [key, item[key]]))
        : item);
    if (profiles.length !== stored.length || profiles.some(p => canonical(p) !== canonical(byId.get(p.id)))) {
      throw new Error('The saved profiles differ from the cloud backup. Restore and merge before uninstalling.');
    }
    const fileBytes = files ? await verifyFiles(local.uid, local.key, files, profiles) : 0;
    // Firestore stores the profile ciphertext as ASCII hex. Exclude document and index overhead.
    const payloadBytes = remote.encrypted.ciphertextHex.length + fileBytes;
    confirmAccount(local.uid);
    await chrome.storage.local.set({ [firebaseProfileOwnerKey]: local.uid });
    return { payloadBytes, total: stored.length, filled: stored.filter(p => !isUntouchedDefaultProfile(p)).length,
      ...(files && { files: { documents: files.documents, cvs: files.cvs } }) };
  });
}

export function flushFirebaseProfileBackup() {
  return navigator.locks.request(recordId, async () => {
    const data = await chrome.storage.local.get([firebaseBackupStatusKey, firebaseProfileChangedKey]);
    const status = data[firebaseBackupStatusKey] as FirebaseBackupStatus | undefined;
    const changeId = data[firebaseProfileChangedKey];
    if (!status || typeof changeId !== 'string' || status.problem === 'conflict') return;
    const local: LocalBackupKey | undefined = await keyRequest('readonly', (store) => store.get(recordId));
    if (!local || local.uid !== status.uid || local.changeId === changeId) return;
    await firebaseAuth.authStateReady();
    if (firebaseAuth.currentUser?.uid !== local.uid) return;
    try {
      await writeBackup(local, changeId);
    } catch (error) {
      const message = error instanceof Error ? error.message : '';
      const problem = message === revisionConflict ? 'conflict' : message === 'VAULT_LOCKED' ? 'locked' :
        message === 'FIREBASE_BACKUP_TOO_LARGE' ? 'size' : 'retry';
      if (status.problem !== problem) await chrome.storage.local.set({ [firebaseBackupStatusKey]: { ...status, problem } });
    }
  });
}

export function stopFirebaseProfileBackup(removeRemote = false) {
  return navigator.locks.request(recordId, async () => {
    await requireProfileOwner();
    const owner = await profileOwner();
    if (owner) await chrome.storage.local.set({ [firebaseProfileOwnerKey]: owner });
    if (removeRemote) {
      const user = firebaseAuth.currentUser;
      if (!user) throw new Error('Sign in before deleting your cloud backup.');
      const ref = backupDocument(user.uid);
      const device: LocalBackupKey | undefined = await keyRequest('readonly', store => store.get(recordId));
      const pointer = await runTransaction(firebaseFirestore, async tx => {
        const data = (await tx.get(ref)).data();
        confirmAccount(user.uid);
        if (data?.fileSet && (device?.uid !== user.uid || !device?.files ||
            device.files.id !== data.fileSet.id || device.revision !== data.revision)) {
          throw new Error('Restore the latest backup before deleting its encrypted files.');
        }
        tx.delete(ref);
        return data?.fileSet ? device?.files : undefined;
      });
      if (pointer) await removeFileParts(user.uid, pointer);
    }
    await keyRequest('readwrite', (store) => store.delete(recordId));
    await chrome.storage.local.remove([firebaseBackupStatusKey, firebaseProfileChangedKey]);
  });
}

export async function signOutOfProfileBackup() {
  await stopFirebaseProfileBackup();
  await signOut(firebaseAuth);
  lockVault();
}

/** Trigger an immediate incremental cloud sync if automatic backup is active. */
export async function syncFirebaseBackupNow() {
  await chrome.storage.local.set({ [firebaseProfileChangedKey]: crypto.randomUUID() });
  await flushFirebaseProfileBackup();
}
