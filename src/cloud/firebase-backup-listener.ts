import { firebaseBackupStatusKey, firebaseProfileChangedKey } from './firebase-config';

const retryAlarm = 'jobfill-firebase-backup-retry';

export function listenForFirebaseBackupChanges(inWorker = false) {
  if (typeof chrome === 'undefined' || !chrome.storage?.onChanged) return;
  const flush = async () => {
    const current = await chrome.storage.local.get(firebaseBackupStatusKey);
    if (current[firebaseBackupStatusKey]) {
      await (await import('./firebase-profile-backup')).flushFirebaseProfileBackup();
    }
  };
  const retry = () => { void flush().catch(() => {}); };
  const storageChanged: Parameters<typeof chrome.storage.onChanged.addListener>[0] = (changes, area) => {
    if (area === 'local' && changes[firebaseProfileChangedKey]) retry();
    if (inWorker && area === 'local' && changes[firebaseBackupStatusKey]) {
      if (changes[firebaseBackupStatusKey].newValue) void schedule();
      else void chrome.alarms.clear(retryAlarm).catch(() => {});
    }
  };
  const schedule = async () => {
    try {
      const current = await chrome.storage.local.get(firebaseBackupStatusKey);
      if (current[firebaseBackupStatusKey] && !await chrome.alarms.get(retryAlarm)) {
        await chrome.alarms.create(retryAlarm, { periodInMinutes: 5 });
      }
    } catch {
      // A local save or the next dashboard session can retry.
    }
  };
  chrome.storage.onChanged.addListener(storageChanged);
  if (inWorker) {
    chrome.alarms.onAlarm.addListener((alarm) => { if (alarm.name === retryAlarm) retry(); });
    void schedule();
  }
  retry();
  return () => chrome.storage.onChanged.removeListener(storageChanged);
}
