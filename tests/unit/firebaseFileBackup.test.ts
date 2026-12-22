// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { checkPointer, openPart, sealPart } from '../../src/cloud/firebase-file-backup';

vi.mock('../../src/cloud/firebase-client', () => ({ firebaseAuth: {}, firebaseFirestore: {} }));

describe('encrypted document and CV backup parts', () => {
  const pointer = { id: crypto.randomUUID(), count: 2 };
  const freshKey = () => crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);

  it('recovers the exact binary input and binds each part to one account, generation and position', async () => {
    const data = new TextEncoder().encode('পরীক্ষামূলক ডকুমেন্ট and CV');
    const key = await freshKey();
    const cipher = await sealPart(key, 'owner', pointer, 0, data);
    expect(await openPart(key, 'owner', pointer, 0, cipher)).toEqual(data);
    await expect(openPart(key, 'other', pointer, 0, cipher)).rejects.toThrow();
    await expect(openPart(key, 'owner', pointer, 1, cipher)).rejects.toThrow();
    await expect(openPart(key, 'owner', { ...pointer, id: crypto.randomUUID() }, 0, cipher)).rejects.toThrow();
    await expect(openPart(key, 'owner', { ...pointer, count: 1 }, 0, cipher)).rejects.toThrow();
    await expect(openPart(await freshKey(), 'owner', pointer, 0, cipher)).rejects.toThrow();
    cipher[14] ^= 1;
    await expect(openPart(key, 'owner', pointer, 0, cipher)).rejects.toThrow();
  });

  it('uses a fresh IV for equal plaintext and refuses invalid metadata before downloading', async () => {
    const key = await freshKey();
    const data = new Uint8Array([10, 20, 30]);
    expect(await sealPart(key, 'owner', pointer, 0, data)).not.toEqual(await sealPart(key, 'owner', pointer, 0, data));
    expect(() => checkPointer(pointer)).not.toThrow();
    for (const count of [-1, 0, 0.5, 1025]) expect(() => checkPointer({ ...pointer, count })).toThrow();
    expect(() => checkPointer({ ...pointer, id: 'wrong/path' })).toThrow();
  });
});
