// The Firebase Web App configuration identifies the project. Firestore rules authorize data access.
export const firebaseConfig = {
  apiKey: import.meta.env.VITE_JOBFILL_FIREBASE_API_KEY,
  authDomain: 'chatapp-cad47.firebaseapp.com',
  projectId: 'chatapp-cad47',
  messagingSenderId: '582133983343',
  appId: '1:582133983343:web:ebe96c81070644ecea859a',
};

export const firebaseAuthHost = 'https://jobfill-bd-auth-cad47.web.app';
export const firebaseBackupStatusKey = 'jobfill_firebase_backup_status';
export const firebaseProfileOwnerKey = 'jobfill_firebase_profile_owner';
export const firebaseProfileChangedKey = 'jobfill_firebase_profile_changed';

export const firebaseBackupEnabled = typeof __JOBFILL_FIREBASE_BACKUP_ENABLED__ !== 'undefined' &&
  __JOBFILL_FIREBASE_BACKUP_ENABLED__;
export const firebasePhoneSmsEnabled = typeof __JOBFILL_FIREBASE_PHONE_SMS_ENABLED__ !== 'undefined' &&
  __JOBFILL_FIREBASE_PHONE_SMS_ENABLED__;
export const firebaseFacebookEnabled = typeof __JOBFILL_FIREBASE_FACEBOOK_ENABLED__ !== 'undefined' &&
  __JOBFILL_FIREBASE_FACEBOOK_ENABLED__;

/** Notify the background backup listener whenever synced local data changes. */
export async function notifyCloudBackupChange(requireFileBackup = false) {
  if (!firebaseBackupEnabled || typeof chrome === 'undefined' || !chrome.storage?.local) return;
  try {
    const state = await chrome.storage.local.get(firebaseBackupStatusKey);
    const status = state[firebaseBackupStatusKey];
    if (!status) return;
    if (requireFileBackup && !status.files) return;
    await chrome.storage.local.set({ [firebaseProfileChangedKey]: crypto.randomUUID() });
  } catch {
    // Local persistence succeeded. The next profile save will rescan changes.
  }
}

export async function notifyFileBackupChange() {
  return notifyCloudBackupChange(true);
}
