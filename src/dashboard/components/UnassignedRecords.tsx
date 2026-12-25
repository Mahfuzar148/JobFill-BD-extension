import { useEffect, useState } from 'react';
import type { UserProfile } from '../../types/profile';
import { ApplicationRepository } from '../../jobs/database/application-repository';
import { JobVisitRepository } from '../../jobs/database/job-visit-repository';
import { BookmarkRepository } from '../../jobs/database/bookmark-repository';
import { JobRepository } from '../../jobs/database/job-repository';
import { CalendarRepository } from '../../calendar/career-calendar';

type Pending = { type: string; id: string; title: string; assign: (id: string, profileId: string) => Promise<void> };

export function UnassignedRecords({ profile, bn, refresh }: { profile: UserProfile; bn: boolean; refresh: () => Promise<void> }) {
  const [items, setItems] = useState<Pending[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  useEffect(() => {
    let cancelled = false;
    void Promise.all([ApplicationRepository.unassigned(), CalendarRepository.unassigned(),
      BookmarkRepository.unassigned(), JobVisitRepository.unassigned()]).then(async ([apps, events, bookmarks, visits]) => {
      const names = new Map(bookmarks.length ? (await JobRepository.getAllJobs()).map(job => [job.id, job.jobTitle]) : []);
      if (!cancelled) setItems([
        ...apps.map(a => ({ type: bn ? 'আবেদন' : 'Application', id: a.jobId, title: a.jobTitle + ' · ' + a.organization, assign: ApplicationRepository.assign })),
        ...events.map(e => ({ type: bn ? 'ক্যালেন্ডার' : 'Calendar', id: e.id, title: e.title + ' · ' + e.date, assign: CalendarRepository.assign })),
        ...bookmarks.map(b => ({ type: bn ? 'বুকমার্ক' : 'Bookmark', id: b.jobId, title: names.get(b.jobId) || b.jobId, assign: BookmarkRepository.assign })),
        ...visits.map(v => ({ type: bn ? 'ভিজিট' : 'Visit', id: v.visitId, title: v.jobTitle, assign: JobVisitRepository.assign })),
      ]);
    }).catch(() => { if (!cancelled) setError(true); });
    return () => { cancelled = true; };
  }, [profile.id, bn]);
  const name = profile.personal.applicantNameEn || profile.profileName;
  async function assign(item: Pending) {
    if (!confirm(bn ? item.title + ' কি ' + name + ' এর রেকর্ড?' : 'Assign ' + item.title + ' to ' + name + '?')) return;
    setBusy(true);
    setError(false);
    try {
      await item.assign(item.id, profile.id);
      setItems(prev => prev.filter(i => i !== item));
      await refresh();
    } catch { setError(true); }
    finally { setBusy(false); }
  }
  if (!items.length && !error) return null;
  return <details className="mb-4 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950">
    <summary className="cursor-pointer font-bold">{bn ? 'পুরোনো রেকর্ডের প্রার্থী বেছে নিন' : 'Assign previous records'} ({items.length})</summary>
    {error && <p role="alert">{bn ? 'রেকর্ডটি পরীক্ষা করুন। একই আবেদন আগে থেকেই থাকতে পারে।' : 'Check the record. A matching entry may already exist.'}</p>}
    <div className="mt-2 max-h-64 overflow-auto">{items.map(item => <div key={item.type + item.id} className="flex items-center justify-between gap-4 border-t border-amber-200 py-2 text-xs">
      <span className="break-all">{item.type} · {item.title}</span>
      <button className="shrink-0 rounded bg-amber-900 px-3 py-2 text-white" type="button" disabled={busy} onClick={() => void assign(item)}>
        {name} {bn ? 'প্রোফাইলে যোগ করুন' : '· Assign'}
      </button>
    </div>)}</div>
  </details>;
}
