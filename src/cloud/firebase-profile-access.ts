import { firebaseBackupEnabled, firebaseBackupStatusKey, firebaseProfileOwnerKey } from './firebase-config';

// A device with cloud profiles remains bound to its owner across sign-out.
// Version 2.1.0 stored the owner's UID only in the backup status.
export async function profileOwner(): Promise<string | undefined> {
  if (!firebaseBackupEnabled || typeof chrome === 'undefined' || !chrome.storage?.local) return;
  const data = await chrome.storage.local.get([firebaseProfileOwnerKey, firebaseBackupStatusKey]);
  const owner = data[firebaseProfileOwnerKey] ?? data[firebaseBackupStatusKey]?.uid;
  if (owner !== undefined && (typeof owner !== 'string' || !owner)) throw new Error('VAULT_LOCKED');
  return owner;
}

export async function requireProfileOwner() {
  const owner = await profileOwner();
  if (!owner) return;
  const { firebaseAuth } = await import('./firebase-client');
  await firebaseAuth.authStateReady();
  if (firebaseAuth.currentUser?.uid !== owner) throw new Error('VAULT_LOCKED');
}
