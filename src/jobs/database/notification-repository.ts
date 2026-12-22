// JobFill BD - Job Notification Repository (IndexedDB + Fallback)

import { STORES } from '../../database/indexeddb';
import { JobNotificationRecord } from '../types/job.types';
import { SharedStoreCrud } from './job-repository';
import { activeCandidateId } from './active-candidate';

export function isCandidateAlert(type: JobNotificationRecord['type']) {
  return ['exam_reminder', 'admit_card_alert', 'result_alert', 'expired_job', 'deadline_reminder', 'urgent_deadline'].includes(type);
}

const notifCrud = new SharedStoreCrud<JobNotificationRecord>(STORES.NOTIFICATIONS, 'id');

export class JobNotificationRepository {
  public static async getAll(): Promise<JobNotificationRecord[]> {
    const list = await notifCrud.getAll();
    const id = await activeCandidateId();
    return list.filter(n => !isCandidateAlert(n.type) || n.profileId === id).sort((a, b) => b.createdAt - a.createdAt);
  }

  public static async add(notification: JobNotificationRecord): Promise<void> {
    if (isCandidateAlert(notification.type)) notification.profileId = await activeCandidateId();
    await notifCrud.put(notification);
  }

  public static async getUnreadCount(): Promise<number> {
    const all = await this.getAll();
    return all.filter((n) => !n.isRead).length;
  }

  public static async markAsRead(id: string): Promise<void> {
    const found = await notifCrud.getByKey(id);
    if (found && (!isCandidateAlert(found.type) || found.profileId === await activeCandidateId())) {
      await notifCrud.put({ ...found, isRead: true });
    }
  }

  public static async markAllAsRead(): Promise<void> {
    const all = await this.getAll();
    const unread = all.filter((n) => !n.isRead).map((n) => ({ ...n, isRead: true }));
    await notifCrud.putMany(unread);
  }

  public static async clearRead(): Promise<void> {
    const all = await this.getAll();
    for (const item of all) {
      if (item.isRead) {
        await notifCrud.remove(item.id);
      }
    }
  }

  public static async deleteById(id: string): Promise<void> {
    const found = await notifCrud.getByKey(id);
    if (found && (!isCandidateAlert(found.type) || found.profileId === await activeCandidateId())) await notifCrud.remove(id);
  }

  public static async clearAll(): Promise<void> {
    await notifCrud.clear();
  }
}
