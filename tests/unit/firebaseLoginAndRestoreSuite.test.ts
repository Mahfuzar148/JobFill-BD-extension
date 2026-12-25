import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Timestamp } from 'firebase/firestore/lite';
import {
  enableFirebaseProfileBackup,
  syncFirebaseBackupNow,
} from '../../src/cloud/firebase-profile-backup';
import {
  firebaseBackupStatusKey,
  firebaseProfileChangedKey,
  firebaseProfileOwnerKey,
  notifyCloudBackupChange,
} from '../../src/cloud/firebase-config';
import { createEmptyProfile } from '../../src/types/defaults';

const mock = vi.hoisted(() => ({
  get: vi.fn(),
  commit: vi.fn(),
  getProfiles: vi.fn(),
  saveProfiles: vi.fn(),
  select: vi.fn(),
  decrypt: vi.fn(),
  encrypt: vi.fn(),
  setLocal: vi.fn(),
  getLocal: vi.fn(),
  removeLocal: vi.fn(),
  executeTransaction: vi.fn(),
  importMappings: vi.fn(),
  linkWithCredential: vi.fn(),
}));

vi.mock('../../src/cloud/firebase-client', () => ({
  firebaseAuth: {
    currentUser: { uid: 'test-owner', email: 'applicant@example.com' },
    authStateReady: vi.fn(async () => {}),
  },
  firebaseFirestore: {},
}));

vi.mock('firebase/auth/web-extension', async (original) => ({
  ...(await original<typeof import('firebase/auth/web-extension')>()),
  linkWithCredential: mock.linkWithCredential,
  signOut: vi.fn(async () => {}),
}));

vi.mock('firebase/firestore/lite', async (original) => ({
  ...(await original<typeof import('firebase/firestore/lite')>()),
  doc: vi.fn(),
  getDoc: mock.get,
  runTransaction: mock.commit,
}));

vi.mock('../../src/database/indexeddb', async (original) => ({
  ...(await original<typeof import('../../src/database/indexeddb')>()),
  IndexedDBManager: { executeTransaction: mock.executeTransaction },
}));

vi.mock('../../src/database/mapping-repository', () => ({
  MappingRepository: { importMappings: mock.importMappings },
}));

vi.mock('../../src/services/storage', async (original) => ({
  ...(await original<typeof import('../../src/services/storage')>()),
  getAllProfiles: mock.getProfiles,
  saveAllProfiles: mock.saveProfiles,
  setActiveProfileId: mock.select,
}));

vi.mock('../../src/utils/crypto', async (original) => ({
  ...(await original<typeof import('../../src/utils/crypto')>()),
  deriveMasterVaultCryptoKey: vi.fn(async () => ({})),
  decryptDataWithKey: mock.decrypt,
  encryptDataWithKey: mock.encrypt,
}));

describe('Firebase Google/Facebook/Gmail auth linking & full uninstall recovery', () => {
  const passphrase = 'test passphrase only';
  const remoteProfile = { ...createEmptyProfile('Applicant'), id: 'saved-applicant' };

  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal('__JOBFILL_FIREBASE_BACKUP_ENABLED__', true);
    vi.stubGlobal('navigator', { locks: { request: (_id: string, work: () => unknown) => work() } });
    mock.getLocal.mockResolvedValue({ [firebaseProfileChangedKey]: 'change-1' });
    vi.stubGlobal('chrome', {
      storage: {
        local: {
          get: mock.getLocal,
          set: mock.setLocal,
          remove: mock.removeLocal,
        },
      },
      runtime: { id: 'adgeglniobppokbfgoddfnlhadbgbmmj' },
    });
    mock.encrypt.mockResolvedValue({ ciphertextHex: 'ab'.repeat(24) });
    mock.get.mockResolvedValue({
      data: () => ({
        revision: 'existing-revision',
        updatedAt: Timestamp.fromMillis(54321),
        encrypted: {
          version: '1.0',
          algorithm: 'AES-GCM',
          iterations: 600000,
          saltHex: 'ab'.repeat(16),
          ivHex: 'cd'.repeat(12),
          ciphertextHex: '12'.repeat(16),
        },
      }),
    });
    mock.getProfiles.mockResolvedValue([createEmptyProfile('My Job Profile')]);
  });

  afterEach(() => vi.unstubAllGlobals());

  it('restores profiles along with bookmarks, application tracker records, and adaptive mappings on reinstall', async () => {
    const bookmark = { jobId: 'bb-ad-150', savedAt: 1700000000000 };
    const appRec = { jobId: 'bb-ad-150', status: 'Applied', updatedAt: 1700000000500 };
    const mapping = {
      fingerprintHash: 'bb.org.bd::edu::input::txtSSCGPA',
      domain: 'bb.org.bd',
      canonicalKey: 'education.ssc.gpa',
      confirmationCount: 2,
      lastConfirmedAt: '2026-12-25T00:00:00.000Z',
      accuracyScore: 100,
    };

    mock.decrypt.mockResolvedValueOnce(
      JSON.stringify({
        profiles: [remoteProfile],
        appData: {
          bookmarks: [bookmark],
          applications: [appRec],
          mappings: [mapping],
        },
      })
    );

    const writtenItems: Array<Record<string, unknown>> = [];
    mock.executeTransaction.mockImplementation(async (storeName: string, mode: string, cb: (store: any) => Promise<any>) => {
      if (storeName === 'encrypted_vault') return undefined;
      if (mode === 'readonly') {
        return cb({
          getAll: () => {
            const req: any = { result: [] };
            queueMicrotask(() => req.onsuccess?.());
            return req;
          },
        });
      }
      const putStore: any = {
        put: (row: Record<string, unknown>) => writtenItems.push({ storeName, row }),
        transaction: {},
      };
      queueMicrotask(() => putStore.transaction.oncomplete?.());
      return cb(putStore);
    });

    await enableFirebaseProfileBackup(passphrase);

    expect(mock.saveProfiles).toHaveBeenCalledWith([remoteProfile]);
    expect(mock.select).toHaveBeenCalledWith(remoteProfile.id);
    expect(mock.importMappings).toHaveBeenCalledWith([mapping]);
    expect(writtenItems).toEqual([
      { storeName: 'bookmarks', row: bookmark },
      { storeName: 'applications', row: appRec },
    ]);
    expect(mock.setLocal).toHaveBeenCalledWith({
      [firebaseBackupStatusKey]: { uid: 'test-owner', updatedAt: 54321 },
      [firebaseProfileOwnerKey]: 'test-owner',
    });
  });

  it('links an email/password credential onto an existing Google/Facebook Firebase account', async () => {
    const { linkFirebaseEmailPassword } = await import('../../src/cloud/firebase-auth-flow');
    mock.linkWithCredential.mockResolvedValueOnce({ user: { uid: 'test-owner' } });
    await linkFirebaseEmailPassword('applicant@example.com', 'Secret123!');
    expect(mock.linkWithCredential).toHaveBeenCalledOnce();
  });

  it('notifies backup listener on non-file data changes and supports immediate syncFirebaseBackupNow()', async () => {
    const configMod = await import('../../src/cloud/firebase-config');
    expect(configMod.firebaseBackupStatusKey).toBe(firebaseBackupStatusKey);
    mock.getLocal.mockResolvedValue({ [firebaseBackupStatusKey]: { uid: 'test-owner' } });
    await notifyCloudBackupChange(false);
    await syncFirebaseBackupNow();
    expect(mock.setLocal).toHaveBeenCalledWith(
      expect.objectContaining({ [firebaseProfileChangedKey]: expect.any(String) })
    );
  });
});
