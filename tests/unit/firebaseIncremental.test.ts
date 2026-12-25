// @vitest-environment node
import { it, expect, vi } from 'vitest';
import { Bytes } from 'firebase/firestore/lite';
import { createEmptyProfile } from '../../src/types/defaults';
import { restoreFiles, stageFiles, verifyFiles, removeFileParts, sealPart } from '../../src/cloud/firebase-file-backup';

const state = vi.hoisted(() => ({
  uid: 'owner',
  store: new Map<string, { ciphertext: Bytes }>(),
  files: [] as any[], cvs: [] as any[], writes: 0,
}));
vi.mock('../../src/cloud/firebase-client', () => ({ firebaseAuth: { currentUser: { uid: 'owner' } }, firebaseFirestore: {} }));
vi.mock('../../src/database/indexeddb', () => ({
  STORES: { DOCUMENTS: 'docs', CV_DOCUMENTS: 'cv' },
  IndexedDBManager: { executeTransaction: async (name: string) => name === 'docs' ? state.files : state.cvs },
}));
vi.mock('../../src/database/document-repository', () => ({ DocumentRepository: {
  getDocumentById: async (id: string) => state.files.find(item => item.id === id),
  saveDocument: async (item: object) => state.files.push(item),
} }));
vi.mock('../../src/cv/cv-repository', () => ({ CvRepository: { save: async (item: object) => state.cvs.push(item) } }));
vi.mock('firebase/firestore/lite', async importOriginal => {
  const real = await importOriginal<typeof import('firebase/firestore/lite')>();
  return { ...real,
    doc: (_: unknown, ...args: string[]) => args.at(-1),
    getDoc: async (path: string) => ({ data: () => state.store.get(path) }),
    writeBatch: () => ({
      set(path: string, value: { ciphertext: Bytes }) {
        expect(state.store.has(path)).toBe(false);
        state.store.set(path, value);
        state.writes++;
      },
      delete(path: string) { state.store.delete(path); },
      commit: async () => {},
    }),
  };
});

it('reads the legacy archive, changes just one encrypted CV, verifies, restores, and removes obsolete parts safely', async () => {
  const profile = createEmptyProfile('Example');
  const key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  const uid = state.uid;
  const archive = { documents: [], cvs: [] };
  const bytes = new TextEncoder().encode(JSON.stringify(archive));
  const hash = Buffer.from(await crypto.subtle.digest('SHA-256', bytes)).toString('hex');
  const old = { id: crypto.randomUUID(), count: 1, hash, documents: 0, cvs: 0 };
  state.store.set(old.id + '_0', { ciphertext: Bytes.fromUint8Array(await sealPart(key, uid, old, 0, bytes)) });
  expect(await verifyFiles(uid, key, old, [profile])).toBe(bytes.byteLength + 28);
  state.files = [{ id: 'doc1', documentId: 'doc1', profileId: profile.id, createdAt: '2025-01-01', mimeType: 'image/png',
    fileName: 'fixture.png', dataUrl: 'data:image/png;base64,' + 'A'.repeat(720000) }];
  state.cvs = [{ id: 'cv1', profileId: profile.id, updatedAt: '2025-01-01', personal: {}, visibleSections: {}, versionTitle: 'Original' }];
  const first = await stageFiles(uid, key, [profile], old);
  expect(state.writes).toBe(3);
  await removeFileParts(uid, old, first);
  await verifyFiles(uid, key, first, [profile]);
  expect((await stageFiles(uid, key, [profile], first)).id).toBe(first.id);
  state.cvs[0].versionTitle = 'Revised';
  const second = await stageFiles(uid, key, [profile], first);
  expect(state.writes).toBe(4);
  expect(second.entries![0]).toEqual(first.entries![0]);
  expect(second.entries![1].id).not.toEqual(first.entries![1].id);
  await removeFileParts(uid, first, second);
  expect(state.store.size).toBe(3);
  const storedBytes = [...state.store.values()].reduce((sum, part) => sum + part.ciphertext.toUint8Array().byteLength, 0);
  expect(await verifyFiles(uid, key, second, [profile])).toBe(storedBytes);
  await expect(verifyFiles(uid, key, { ...second, count: 1 }, [profile])).rejects.toThrow();
  state.files = [];
  state.cvs = [];
  await restoreFiles(uid, key, second, [profile], [profile]);
  expect(state.cvs[0].versionTitle).toBe('Revised');
  expect(state.files[0].dataUrl.length).toBeGreaterThan(720000);
  await removeFileParts(uid, second);
  expect(state.store.size).toBe(0);
});
