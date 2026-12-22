import { Bytes, doc, getDoc, writeBatch } from 'firebase/firestore/lite';
import { firebaseAuth, firebaseFirestore } from './firebase-client';
import { DocumentRepository, type StoredDocumentItem } from '../database/document-repository';
import { IndexedDBManager, STORES } from '../database/indexeddb';
import { CvRepository, type CvDocumentRecord } from '../cv/cv-repository';
import type { UserProfile } from '../types/profile';

type FileRecord = Omit<StoredDocumentItem, 'nativeEncryptedPayload' | 'encryptedPayload' | 'isEncrypted'> & { dataUrl: string };
interface Archive { documents: FileRecord[]; cvs: CvDocumentRecord[] }
export interface FilePointer { id: string; count: number }
type Entry = FilePointer & { hash: string };
export interface FileManifest extends FilePointer {
  hash: string;
  documents: number;
  cvs: number;
  // This directory is inside the encrypted profile envelope. No file names or hashes in Firestore metadata.
  entries?: Entry[];
}

const pieceSize = 640 * 1024;
const encoder = new TextEncoder();
const invalid = 'Invalid or incomplete file backup. Your saved files have not been replaced.';
const partRef = (uid: string, id: string, i: number) =>
  doc(firebaseFirestore, 'jobfillBdProfileBackups', uid, 'parts', id + '_' + i);

function requireAccount(uid: string) {
  if (firebaseAuth.currentUser?.uid !== uid) throw new Error('The signed-in account changed.');
}

export function checkPointer(pointer: FilePointer) {
  if (!pointer || typeof pointer.id !== 'string' || !/^[a-f0-9-]{36}$/.test(pointer.id) ||
      !Number.isInteger(pointer.count) || pointer.count < 1 || pointer.count > 1024) throw new Error(invalid);
}

// Include the user, generation, order and expected number of pieces in each authentication tag.
function aad(uid: string, pointer: FilePointer, i: number) {
  return encoder.encode(JSON.stringify(['jobfill-files-1', uid, pointer.id, pointer.count, i]));
}

export async function sealPart(key: CryptoKey, uid: string, pointer: FilePointer, i: number, bytes: Uint8Array) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encrypted = await crypto.subtle.encrypt({
    name: 'AES-GCM', iv, additionalData: aad(uid, pointer, i),
  }, key, bytes as BufferSource);
  const out = new Uint8Array(encrypted.byteLength + iv.length);
  out.set(iv);
  out.set(new Uint8Array(encrypted), iv.length);
  return out;
}

export async function openPart(key: CryptoKey, uid: string, pointer: FilePointer, i: number, bytes: Uint8Array) {
  if (bytes.length < 29 || bytes.length > pieceSize + 28) throw new Error(invalid);
  return new Uint8Array(await crypto.subtle.decrypt({
    name: 'AES-GCM', iv: bytes.slice(0, 12), additionalData: aad(uid, pointer, i),
  }, key, bytes.slice(12)));
}

async function digest(bytes: Uint8Array) {
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes as BufferSource));
  return Array.from(hash, b => b.toString(16).padStart(2, '0')).join('');
}

async function records<T>(store: string): Promise<T[]> {
  // A failed storage read must not be interpreted as a request to delete all files.
  return IndexedDBManager.executeTransaction<T[]>(store, 'readonly', source => new Promise((resolve, reject) => {
    const request = source.getAll();
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  }));
}

async function readLocal(profiles: UserProfile[]): Promise<Archive> {
  const ids = new Set(profiles.map(p => p.id));
  const documents: FileRecord[] = [];
  for (const raw of await records<StoredDocumentItem>(STORES.DOCUMENTS)) {
    if (!ids.has(raw.profileId)) continue;
    const file = await DocumentRepository.getDocumentById(raw.id);
    if (!file?.dataUrl || file.profileId !== raw.profileId) throw new Error('A local file could not be unlocked.');
    const { nativeEncryptedPayload, encryptedPayload, isEncrypted, ...record } = file;
    documents.push(record);
  }
  const cvs = (await records<CvDocumentRecord>(STORES.CV_DOCUMENTS)).filter(cv => ids.has(cv.profileId));
  return { documents, cvs };
}

async function snapshot(profiles: UserProfile[]) {
  const archive = await readLocal(profiles);
  const bytes = encoder.encode(JSON.stringify(archive));
  return { archive, bytes, hash: await digest(bytes), documents: archive.documents.length, cvs: archive.cvs.length };
}

function pointers(files: FileManifest): Entry[] {
  checkPointer(files);
  if (files.entries === undefined) return [files];
  if (!Array.isArray(files.entries) || files.entries.length !== files.documents + files.cvs ||
      files.entries.length > 1024 || new Set(files.entries.map(e => e.id)).size !== files.entries.length) throw new Error(invalid);
  let count = 0;
  for (const entry of files.entries) {
    checkPointer(entry);
    if (!/^[0-9a-f]{64}$/.test(entry.hash)) throw new Error(invalid);
    count += entry.count;
  }
  if (count !== files.count) throw new Error(invalid);
  return files.entries;
}

export async function removeFileParts(uid: string, files: FileManifest, keep?: FileManifest) {
  const retained = new Set(keep ? pointers(keep).map(e => e.id) : []);
  for (const pointer of pointers(files)) {
    if (!retained.has(pointer.id)) await removeEntry(uid, pointer);
  }
}

async function removeEntry(uid: string, pointer: FilePointer) {
  checkPointer(pointer);
  for (let start = 0; start < pointer.count; start += 250) {
    requireAccount(uid);
    const batch = writeBatch(firebaseFirestore);
    for (let i = start; i < Math.min(start + 250, pointer.count); i++) batch.delete(partRef(uid, pointer.id, i));
    await batch.commit();
  }
}

async function uploadEntry(uid: string, key: CryptoKey, entry: Entry, bytes: Uint8Array) {
  for (let start = 0; start < entry.count; start += 6) {
    requireAccount(uid);
    const batch = writeBatch(firebaseFirestore);
    for (let i = start; i < Math.min(start + 6, entry.count); i++) {
      const part = bytes.subarray(i * pieceSize, (i + 1) * pieceSize);
      const encrypted = await sealPart(key, uid, entry, i, part);
      batch.set(partRef(uid, entry.id, i), { ciphertext: Bytes.fromUint8Array(encrypted) });
    }
    await batch.commit();
  }
}

export async function stageFiles(uid: string, key: CryptoKey, profiles: UserProfile[], previous?: FileManifest) {
  const { archive, bytes, hash, documents, cvs } = await snapshot(profiles);
  if (previous?.hash === hash) return previous;
  // Old backups contain a single archive. On the first file change convert it once.
  const reusable = new Map((previous?.entries ? pointers(previous) : []).map(entry => [entry.hash, entry]));
  const files: FileManifest = { id: crypto.randomUUID(), count: 0, hash, documents, cvs };
  const pending: { entry: Entry; bytes: Uint8Array }[] = [];
  if (!documents && !cvs) {
    files.count = 1;
    pending.push({ entry: files, bytes });
  } else {
    files.entries = [];
    for (const record of [...archive.documents, ...archive.cvs]) {
      const data = encoder.encode(JSON.stringify(record));
      const fingerprint = await digest(data);
      const prior = reusable.get(fingerprint);
      const entry = prior ?? { id: crypto.randomUUID(), count: Math.ceil(data.length / pieceSize), hash: fingerprint };
      files.count += entry.count;
      files.entries.push(entry);
      if (!prior) pending.push({ entry, bytes: data });
    }
  }
  pointers(files);
  try {
    for (const item of pending) await uploadEntry(uid, key, item.entry, item.bytes);
    return files;
  } catch (error) {
    await removeFileParts(uid, files, previous).catch(() => {});
    throw error;
  }
}

async function readEntry(uid: string, key: CryptoKey, files: Entry) {
  const parts: Uint8Array<ArrayBuffer>[] = [];
  for (let i = 0; i < files.count; i++) {
    requireAccount(uid);
    const part = (await getDoc(partRef(uid, files.id, i))).data()?.ciphertext;
    if (!(part instanceof Bytes)) throw new Error(invalid);
    parts.push(await openPart(key, uid, files, i, part.toUint8Array()));
  }
  const bytes = new Uint8Array(await new Blob(parts).arrayBuffer());
  if (await digest(bytes) !== files.hash) throw new Error(invalid);
  // Each encrypted piece carries a 12-byte IV and a 16-byte authentication tag.
  return { item: JSON.parse(new TextDecoder().decode(bytes)), storedBytes: bytes.byteLength + files.count * 28 };
}

async function readRemote(uid: string, key: CryptoKey, files: FileManifest, profiles: UserProfile[]) {
  const entries = pointers(files);
  let archive: Archive;
  let storedBytes = 0;
  if (!files.entries) {
    const legacy = await readEntry(uid, key, entries[0]);
    archive = legacy.item;
    storedBytes = legacy.storedBytes;
  } else {
    archive = { documents: [], cvs: [] };
    for (const entry of entries) {
      const { item, storedBytes: size } = await readEntry(uid, key, entry);
      storedBytes += size;
      if (archive.documents.length < files.documents) archive.documents.push(item);
      else archive.cvs.push(item);
    }
    if (await digest(encoder.encode(JSON.stringify(archive))) !== files.hash) throw new Error(invalid);
  }
  const ids = new Set(profiles.map(p => p.id));
  for (const list of [archive?.documents, archive?.cvs]) {
    if (!Array.isArray(list) || new Set(list.map(item => item.id)).size !== list.length ||
        list.some(item => !item || !item.id || typeof item.id !== 'string' || !ids.has(item.profileId))) throw new Error(invalid);
  }
  if (archive.documents.length !== files.documents || archive.cvs.length !== files.cvs ||
      archive.documents.some(d => d.documentId !== d.id || typeof d.dataUrl !== 'string' || !d.dataUrl.startsWith('data:') ||
        !d.fileName || !d.mimeType || !d.createdAt) ||
      archive.cvs.some(cv => !cv.updatedAt || !cv.personal || !cv.visibleSections)) throw new Error(invalid);
  return { archive, storedBytes };
}

export async function restoreFiles(uid: string, key: CryptoKey, files: FileManifest, cloud: UserProfile[], merged: UserProfile[]) {
  // Verify every piece before saving anything. A newer local record wins an ID collision.
  const { archive } = await readRemote(uid, key, files, cloud);
  const existing = await readLocal(merged);
  const documents = new Map(existing.documents.map(d => [d.id, d]));
  const cvs = new Map(existing.cvs.map(cv => [cv.id, cv]));
  for (const d of archive.documents) {
    requireAccount(uid);
    const prior = documents.get(d.id);
    if (prior && prior.profileId !== d.profileId) throw new Error(invalid);
    if (!prior || prior.createdAt < d.createdAt) {
      await DocumentRepository.saveDocument(d, true);
      documents.set(d.id, d);
    }
  }
  for (const cv of archive.cvs) {
    requireAccount(uid);
    const prior = cvs.get(cv.id);
    if (prior && prior.profileId !== cv.profileId) throw new Error(invalid);
    if (!prior || prior.updatedAt < cv.updatedAt) await CvRepository.save(cv, true);
  }
  for (const p of merged) {
    p.documents = [...documents.values()].filter(d => d.profileId === p.id).map(d => ({
      id: d.id, type: d.documentType, title: d.title, fileName: d.fileName,
      fileSize: d.fileSize, fileSizeKb: d.fileSizeKb, mimeType: d.mimeType,
      dimensions: d.width ? { width: d.width, height: d.height } : undefined,
      uploadedAt: d.createdAt, isProcessedVariant: d.isProcessedVariant, parentDocumentId: d.parentDocumentId,
      expiresAt: d.expiresAt, validityNotes: d.validityNotes,
    }));
  }
  return (await snapshot(merged)).hash !== files.hash;
}

export async function verifyFiles(uid: string, key: CryptoKey, files: FileManifest, profiles: UserProfile[]) {
  const { storedBytes } = await readRemote(uid, key, files, profiles);
  if ((await snapshot(profiles)).hash !== files.hash) throw new Error('Files differ from the cloud copy. Check backup before uninstalling.');
  return storedBytes;
}
