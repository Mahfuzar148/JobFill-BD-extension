import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Timestamp } from 'firebase/firestore/lite';
import { enableFirebaseProfileBackup, signOutOfProfileBackup, verifyFirebaseProfileBackup } from '../../src/cloud/firebase-profile-backup';
import { firebaseBackupStatusKey, firebaseProfileChangedKey, firebaseProfileOwnerKey } from '../../src/cloud/firebase-config';
import { createEmptyProfile } from '../../src/types/defaults';

const mock = vi.hoisted(() => ({
  get: vi.fn(), commit: vi.fn(), deleteRemote: vi.fn(), signOut: vi.fn(),
  getProfiles: vi.fn(), saveProfiles: vi.fn(), select: vi.fn(), decrypt: vi.fn(),
  setLocal: vi.fn(), removeLocal: vi.fn(), keyRequest: vi.fn(),
}));

vi.mock('../../src/cloud/firebase-client', () => ({
  firebaseAuth: { currentUser: { uid: 'test-owner' } }, firebaseFirestore: {},
}));
vi.mock('firebase/auth/web-extension', () => ({ signOut: mock.signOut }));
vi.mock('firebase/firestore/lite', async (original) => ({
  ...await original<typeof import('firebase/firestore/lite')>(),
  doc: vi.fn(), getDoc: mock.get, runTransaction: mock.commit, deleteDoc: mock.deleteRemote,
}));
vi.mock('../../src/database/indexeddb', () => ({
  IndexedDBManager: { executeTransaction: mock.keyRequest }, STORES: { VAULT_STORE: 'test' },
}));
vi.mock('../../src/services/storage', async (original) => ({
  ...await original<typeof import('../../src/services/storage')>(),
  getAllProfiles: mock.getProfiles, saveAllProfiles: mock.saveProfiles, setActiveProfileId: mock.select,
}));
vi.mock('../../src/utils/crypto', async (original) => ({
  ...await original<typeof import('../../src/utils/crypto')>(),
  deriveMasterVaultCryptoKey: vi.fn(), decryptDataWithKey: mock.decrypt,
  encryptDataWithKey: vi.fn(() => ({ ciphertextHex: 'ab'.repeat(24) })),
}));

describe('Firebase profile backup', () => {
  const passphrase = 'test passphrase only';
  const remoteProfile = { ...createEmptyProfile('Applicant'), id: 'saved-applicant' };
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal('navigator', { locks: { request: (_id: string, work: () => unknown) => work() } });
    vi.stubGlobal('chrome', { storage: { local: {
      get: async () => ({ [firebaseProfileChangedKey]: 'change-1' }),
      set: mock.setLocal, remove: mock.removeLocal,
    } } });
    mock.get.mockResolvedValue({ data: () => ({
      revision: 'existing-revision', updatedAt: Timestamp.fromMillis(12345),
      encrypted: { version: '1.0', algorithm: 'AES-GCM', iterations: 600000,
        saltHex: 'ab'.repeat(16), ivHex: 'cd'.repeat(12), ciphertextHex: '12'.repeat(16) },
    }) });
    mock.decrypt.mockResolvedValue(JSON.stringify({ profiles: [remoteProfile] }));
    mock.getProfiles.mockResolvedValue([createEmptyProfile('My Job Profile')]);
  });
  afterEach(() => vi.unstubAllGlobals());

  it('restores a fresh install without uploading a blank profile or changing the remote revision', async () => {
    await enableFirebaseProfileBackup(passphrase);
    expect(mock.saveProfiles).toHaveBeenCalledWith([remoteProfile]);
    expect(mock.select).toHaveBeenCalledWith(remoteProfile.id);
    expect(mock.commit).not.toHaveBeenCalled();
    expect(mock.setLocal).toHaveBeenCalledWith({ [firebaseBackupStatusKey]: { uid: 'test-owner', updatedAt: 12345 }, [firebaseProfileOwnerKey]: 'test-owner' });
  });

  it('preserves a local applicant who still uses the default profile name', async () => {
    const local = createEmptyProfile('My Job Profile');
    local.personal.applicantNameEn = 'Existing applicant';
    mock.getProfiles.mockResolvedValue([local]);
    await enableFirebaseProfileBackup(passphrase);
    expect(mock.saveProfiles).toHaveBeenCalledWith([remoteProfile, local]);
    expect(mock.commit).toHaveBeenCalledOnce();
  });

  it('leaves both copies intact if the passphrase cannot unlock the remote data', async () => {
    mock.decrypt.mockRejectedValueOnce(new Error('Wrong passphrase'));
    await expect(enableFirebaseProfileBackup(passphrase)).rejects.toThrow('Wrong passphrase');
    expect(mock.saveProfiles).not.toHaveBeenCalled();
    expect(mock.commit).not.toHaveBeenCalled();
  });

  it('signs out and removes backup markers without deleting the cloud document', async () => {
    await signOutOfProfileBackup();
    expect(mock.removeLocal).toHaveBeenCalledWith([firebaseBackupStatusKey, firebaseProfileChangedKey]);
    expect(mock.signOut).toHaveBeenCalledOnce();
    expect(mock.deleteRemote).not.toHaveBeenCalled();
  });

  it('checks the saved fields against decrypted data without returning profile details', async () => {
    mock.keyRequest.mockResolvedValueOnce({ uid: 'test-owner', revision: 'existing-revision' });
    mock.getProfiles.mockResolvedValueOnce([remoteProfile]);
    await expect(verifyFirebaseProfileBackup()).resolves.toEqual({ total: 1, filled: 1, payloadBytes: 32 });
    expect(mock.commit).not.toHaveBeenCalled();
  });

  it('refuses to report a successful backup if just one saved field differs', async () => {
    mock.keyRequest.mockResolvedValueOnce({ uid: 'test-owner', revision: 'existing-revision' });
    mock.getProfiles.mockResolvedValueOnce([{ ...remoteProfile, ssc: { ...remoteProfile.ssc, gpa: '4.75' } }]);
    await expect(verifyFirebaseProfileBackup()).rejects.toThrow(/differ from the cloud/);
    expect(mock.commit).not.toHaveBeenCalled();
  });
});
