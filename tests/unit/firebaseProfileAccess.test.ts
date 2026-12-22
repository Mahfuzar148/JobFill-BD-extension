import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { requireProfileOwner } from '../../src/cloud/firebase-profile-access';

const auth = vi.hoisted(() => ({
  currentUser: null as null | { uid: string }, authStateReady: vi.fn(),
}));
vi.mock('../../src/cloud/firebase-client', () => ({ firebaseAuth: auth }));
vi.mock('../../src/cloud/firebase-config', () => ({
  firebaseBackupEnabled: true, firebaseProfileOwnerKey: 'owner', firebaseBackupStatusKey: 'status',
}));

describe('local profile access after Firebase backup', () => {
  const get = vi.fn();
  beforeEach(() => {
    auth.currentUser = null;
    vi.stubGlobal('chrome', { storage: { local: { get } } });
  });
  afterEach(() => vi.unstubAllGlobals());
  it('retains local-only access until backup is enabled', async () => {
    get.mockResolvedValue({});
    await expect(requireProfileOwner()).resolves.toBeUndefined();
  });
  it('recognizes backups enabled in the previous version', async () => {
    get.mockResolvedValue({ status: { uid: 'a' } });
    await expect(requireProfileOwner()).rejects.toThrow('VAULT_LOCKED');
    auth.currentUser = { uid: 'a' };
    await expect(requireProfileOwner()).resolves.toBeUndefined();
  });
  it('keeps sign-out and a subsequent new login from exposing the old profiles', async () => {
    get.mockResolvedValue({ owner: 'a' });
    await expect(requireProfileOwner()).rejects.toThrow('VAULT_LOCKED');
    auth.currentUser = { uid: 'b' };
    await expect(requireProfileOwner()).rejects.toThrow('VAULT_LOCKED');
    auth.currentUser = { uid: 'a' };
    await expect(requireProfileOwner()).resolves.toBeUndefined();
  });
});
