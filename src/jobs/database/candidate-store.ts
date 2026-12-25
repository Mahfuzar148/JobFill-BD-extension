import { SharedStoreCrud } from './job-repository';
import { activeCandidateId, candidateKey } from './active-candidate';
import { notifyCloudBackupChange } from '../../cloud/firebase-config';
export { activeCandidateId, activeCandidateKey } from './active-candidate';

// Keep the existing IndexedDB keyPath. Only the on-disk key is scoped, never the job ID sent to a portal.
type Owned = { profileId?: string; sourceKey?: string };
export class CandidateStore<T extends Owned> {
  private readonly raw: SharedStoreCrud<T>;
  constructor(store: string, private field: keyof T & string) {
    this.raw = new SharedStoreCrud<T>(store, field);
  }
  private unpack(row: T): T {
    if (!row.sourceKey) return row;
    const { sourceKey, ...rest } = row;
    return { ...rest, [this.field]: sourceKey } as T;
  }
  async getAll(): Promise<T[]> {
    const id = await activeCandidateId();
    return (await this.raw.getAll()).filter(row => row.profileId === id).map(row => this.unpack(row));
  }
  async getByKey(key: string): Promise<T | null> {
    const profileId = await activeCandidateId();
    const item = await this.raw.getByKey(candidateKey(key, profileId));
    return item && item.profileId === profileId ? this.unpack(item) : null;
  }
  async put(item: T): Promise<T> {
    const profileId = await activeCandidateId();
    if (item.profileId && item.profileId !== profileId) throw new Error('Active candidate changed. Reopen the tracker.');
    const id = String(item[this.field]);
    if (profileId) {
      await this.raw.put({ ...item, profileId, sourceKey: id, [this.field]: candidateKey(id, profileId) });
      void notifyCloudBackupChange(false);
      return { ...item, profileId };
    }
    await this.raw.put(item);
    void notifyCloudBackupChange(false);
    return item;
  }
  async remove(id: string) {
    await this.raw.remove(candidateKey(id, await activeCandidateId()));
    void notifyCloudBackupChange(false);
  }
  async unassigned(): Promise<T[]> {
    if (!await activeCandidateId()) return [];
    return (await this.raw.getAll()).filter(row => !row.profileId && !row.sourceKey);
  }
  async assign(id: string, profileId: string) {
    const move = async () => {
      if (!profileId || await activeCandidateId() !== profileId) throw new Error('Wrong candidate');
      const item = await this.raw.getByKey(id);
      if (!item || item.profileId || item.sourceKey) throw new Error('Record already assigned');
      if (await this.raw.getByKey(candidateKey(id, profileId))) throw new Error('This candidate already has this entry.');
      await this.put({ ...item, profileId });
      const saved = await this.raw.getByKey(candidateKey(id, profileId));
      if (saved?.profileId !== profileId) throw new Error('Could not save record.');
      await this.raw.remove(id);
    };
    if (typeof navigator !== 'undefined' && navigator.locks) return navigator.locks.request('jobfill-assign', move);
    return move();
  }
  // Used by the explicit full-data reset and test teardown only.
  clear() { return this.raw.clear(); }
}
