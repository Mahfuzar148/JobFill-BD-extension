import { CalendarRepository } from '../../calendar/career-calendar';
import { ApplicationRepository } from '../database/application-repository';
import { activeCandidateId } from '../database/candidate-store';
import { JobRepository } from '../database/job-repository';
import { candidateActions } from '../services/candidate-actions';

export const candidateAlarm = 'jobfill_candidate_check';
const lastSent = 'jobfill_candidate_notified_v1';

// Store only reminder IDs and expiry times. Do not put applicant details in desktop notifications.
export async function dispatchCandidateReminders(now = Date.now()) {
  const owner = await activeCandidateId();
  if (!owner || !chrome.notifications?.create) return;
  const prefs = await JobRepository.getPreferences();
  const [apps, custom, state] = await Promise.all([
    ApplicationRepository.getAll(), CalendarRepository.getAll(), chrome.storage.local.get(lastSent),
  ]);
  const jobs = apps.length ? await JobRepository.getAllRawJobs() : [];
  const actions = candidateActions(apps, jobs, custom, now);
  const previous: Record<string, number> = state[lastSent] || {};
  const keep = Object.fromEntries(Object.entries(previous).filter(([, expiry]) => expiry > now));
  const due = actions.filter(item => {
    if (item.kind === 'exam' ? prefs.examRemindersEnabled === false :
        item.kind === 'admit' || item.kind === 'result' ? prefs.admitResultAlertsEnabled === false :
        !prefs.deadlineRemindersEnabled) return false;
    const id = JSON.stringify([owner, item.kind, item.id, item.when]);
    if (item.alertAt > now || keep[id]) return false;
    keep[id] = item.when;
    return true;
  });
  if (owner !== await activeCandidateId()) return;
  if (!due.length) {
    if (Object.keys(previous).length !== Object.keys(keep).length) await chrome.storage.local.set({ [lastSent]: keep });
    return;
  }
  const labels = { application: 'আবেদন', fee: 'ফি জমা', exam: 'পরীক্ষা', event: 'ক্যালেন্ডার', admit: 'প্রবেশপত্র', result: 'ফলাফল' };
  await chrome.notifications.create(candidateAlarm, {
    type: 'basic', iconUrl: chrome.runtime.getURL('icons/icon128.png'),
    title: 'JobFill BD · ' + [...new Set(due.map(item => labels[item.kind]))].join(' · '),
    message: 'আপনার ' + due.length + 'টি আপডেট আছে। বিস্তারিত দেখতে ড্যাশবোর্ড খুলুন।',
  });
  await chrome.storage.local.set({ [lastSent]: keep });
}

export function installCandidateReminders() {
  if (!chrome.alarms?.get || !chrome.alarms.create || !chrome.alarms.onAlarm) return;
  void Promise.resolve(chrome.alarms.get(candidateAlarm)).then(alarm => {
    if (!alarm) return chrome.alarms.create(candidateAlarm, { delayInMinutes: 1, periodInMinutes: 10 });
  }).catch(() => {});
  chrome.alarms.onAlarm.addListener(alarm => {
    if (alarm.name === candidateAlarm) void dispatchCandidateReminders().catch(() => {});
  });
}
