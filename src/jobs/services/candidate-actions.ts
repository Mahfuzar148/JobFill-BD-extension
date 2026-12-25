import type { ApplicationTrackerRecord as Application, NormalizedJobCircular as Job } from '../types/job.types';
import type { CalendarEventRecord } from '../../calendar/career-calendar';
import type { FullEligibilityReport } from './eligibility-helper';
import { verifyJobUrl } from './source-verifier';

export type CandidateAction = {
  kind: 'application' | 'fee' | 'exam' | 'event' | 'admit' | 'result';
  id: string;
  title: string;
  when: number;
  alertAt: number;
  url?: string;
};

const hour = 3600000;
const submitted = new Set(['Applied', 'Payment Pending', 'Payment Completed', 'Admit Card Available', 'Exam Scheduled',
  'Result Published', 'Selected', 'Rejected', 'Cancelled', 'Expired']);

function noticeKind(job: Job) {
  const text = [job.noticeClassification, job.subType, job.jobTitle].join(' ').replace(/_/g, ' ');
  if (/\bresults?\b|ফলাফল|চূড়ান্ত তালিকা/i.test(text)) return 'result';
  if (/admit\s*card|প্রবেশপত্র|এডমিট কার্ড/i.test(text)) return 'admit';
  return null;
}

function officialLink(url?: string | null) {
  const check = verifyJobUrl(url);
  return check.isOfficialDomain && check.isSafeToOpen && check.normalizedUrl.startsWith('https:') ? check.normalizedUrl : undefined;
}

export function candidateActions(apps: Application[], jobs: Job[], calendar: CalendarEventRecord[], now: number): CandidateAction[] {
  const actions: CandidateAction[] = [];
  const applications = new Map(apps.map(app => [app.jobId, app]));
  const circulars = new Map<string, Application[]>();
  for (const app of apps) {
    if (app.circularId?.trim()) {
      const key = JSON.stringify([app.organization.trim(), app.circularId.trim()]);
      circulars.set(key, [...(circulars.get(key) || []), app]);
    }
    const add = (kind: CandidateAction['kind'], when: number, hours: number, url?: string) => {
      if (when > now) actions.push({ kind, id: app.jobId, title: app.jobTitle, when, alertAt: when - hours * hour, url });
    };
    if (app.status === 'Rejected' || app.status === 'Cancelled' || app.status === 'Expired') continue;
    if (!submitted.has(app.status) && app.deadlineAt) add('application', app.deadlineAt, 24);
    if (app.feePaymentStatus === 'unpaid' && app.feeDeadlineAt) add('fee', app.feeDeadlineAt, 6);
    if (app.examDate && !['Result Published', 'Selected'].includes(app.status)) {
      // The tracker only has a date. Keep the item through exam day, alert at 09:00 Dhaka the previous day.
      const end = Date.parse(app.examDate + 'T23:59:59.999+06:00');
      if (end > now) actions.push({ kind: 'exam', id: app.jobId, title: app.jobTitle, when: end,
        alertAt: Date.parse(app.examDate + 'T09:00:00+06:00') - 24 * hour });
    }
    for (const kind of ['admit', 'result'] as const) {
      const url = officialLink(kind === 'admit' ? app.admitCardUrl : app.resultUrl);
      const published = kind === 'admit' ? app.admitCardStatus === 'Available' || app.status === 'Admit Card Available'
        : app.status === 'Result Published' || !!app.resultSummary;
      if (published && !(kind === 'admit' && app.admitCardStatus === 'Downloaded')) {
        add(kind, app.updatedAt + 7 * 24 * hour, 7 * 24, url);
      }
    }
  }
  for (const ev of calendar) {
    const when = Date.parse(ev.date + 'T' + (ev.time || '09:00') + ':00+06:00');
    if (when > now) actions.push({ kind: 'event', id: ev.id, title: ev.title, when,
      alertAt: when - (ev.reminderMinutesBefore ?? 1440) * 60000 });
  }
  for (const job of jobs) {
    const kind = noticeKind(job);
    if (!kind || job.sourceVerification !== 'official_verified') continue;
    const url = officialLink(job.circularUrl) || officialLink(job.sourceUrl);
    if (!url || !job.firstDiscoveredAt || job.firstDiscoveredAt > now || job.firstDiscoveredAt + 14 * 24 * hour <= now) continue;
    const related = job.relatedCanonicalJobId ? applications.get(job.relatedCanonicalJobId) : undefined;
    const refs = related ? [related] : job.circularNumber?.trim() && job.organization?.trim()
      ? circulars.get(JSON.stringify([job.organization.trim(), job.circularNumber.trim()])) || [] : [];
    for (const app of refs) {
      if (!submitted.has(app.status) || ['Rejected', 'Cancelled', 'Expired'].includes(app.status)) continue;
      if (kind === 'admit' && app.admitCardStatus === 'Downloaded') continue;
      actions.push({ kind, id: app.jobId, title: job.jobTitle, when: job.firstDiscoveredAt + 14 * 24 * hour,
        alertAt: job.firstDiscoveredAt, url });
    }
  }
  const unique = new Map<string, CandidateAction>();
  for (const item of actions) {
    const key = item.kind + ':' + item.id;
    const old = unique.get(key);
    if (!old || (item.url && (!old.url || item.alertAt > old.alertAt))) unique.set(key, item);
  }
  return Array.from(unique.values()).sort((a, b) => a.when - b.when);
}

export type Recommendation = { job: Job; matched: string[]; confirmed: boolean };
export function recommend(job: Job, report: FullEligibilityReport, tracked: Set<string>, now: number): Recommendation | undefined {
  if (tracked.has(job.id) || noticeKind(job) || job.status === 'expired' || job.possibleDuplicateOfId ||
      (job.deadlineAt && job.deadlineAt <= now) || (job.applicationStartAt && job.applicationStartAt > now) ||
      report.failedCount || report.overallStatus === 'NOT_ELIGIBLE') return;
  const matched = report.criteria.filter(c => c.status === 'Matched' &&
    ['education', 'ssc', 'hsc', 'graduation', 'masters', 'subject', 'gpa', 'passingYear'].includes(c.key));
  if (!matched.length || !report.parsedRequirements.hasExtractedAnyRequirement) return;
  return { job, matched: matched.map(c => c.labelEn),
    confirmed: report.overallStatus === 'ELIGIBLE' && job.sourceVerification === 'official_verified' };
}

export function rankMatches(items: Recommendation[]) {
  return items.sort((a, b) => Number(b.confirmed) - Number(a.confirmed) || b.matched.length - a.matched.length ||
    (a.job.deadlineAt || Infinity) - (b.job.deadlineAt || Infinity)).slice(0, 3);
}

export function alreadyApplied(apps: Application[]) {
  return new Set(apps.filter(a => submitted.has(a.status)).map(a => a.jobId));
}
