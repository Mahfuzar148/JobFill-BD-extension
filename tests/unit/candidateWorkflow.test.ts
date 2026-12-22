// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createEmptyProfile } from '../../src/types/defaults';
import { activeCandidateKey } from '../../src/jobs/database/candidate-store';
import { ApplicationRepository as Apps } from '../../src/jobs/database/application-repository';
import { JobVisitRepository as Visits } from '../../src/jobs/database/job-visit-repository';
import { BookmarkRepository as Bookmarks } from '../../src/jobs/database/bookmark-repository';
import { CalendarRepository as Calendar } from '../../src/calendar/career-calendar';
import { candidateActions, recommend } from '../../src/jobs/services/candidate-actions';
import type { ApplicationTrackerRecord as App, NormalizedJobCircular as Job } from '../../src/jobs/types/job.types';
import type { FullEligibilityReport } from '../../src/jobs/services/eligibility-helper';
import { jobCv } from '../../src/cv/job-cv';
import { profileIssues } from '../../src/readiness/profile-check';
import { dispatchCandidateReminders } from '../../src/jobs/background/candidate-reminders';
import { JobRepository } from '../../src/jobs/database/job-repository';

const select = (id: string) => localStorage.setItem(activeCandidateKey, JSON.stringify(id));
const now = Date.parse('2026-12-22T10:00:00+06:00');
const job = { id: 'job', jobTitle: 'Engineer', organization: 'A', deadlineAt: now + 3600000,
  status: 'active', sourceVerification: 'official_verified', description: 'Excel and reporting', requirements: ['SQL'] } as Job;
const event = { title: 'Prepare', date: '2026-12-24', verifiedDate: true, kind: 'study_plan' as const };

beforeEach(async () => {
  localStorage.clear();
  await Apps.clearAll();
  await Bookmarks.clearAll();
  await Visits.clearAllVisits();
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); localStorage.clear(); });

describe('candidate application workflow', () => {
  it('keeps legacy items separate, assigns once and allows both candidates to track the same job', async () => {
    await Apps.setStatus(job, 'Applied');
    await Bookmarks.addBookmark(job.id);
    const saved = await Calendar.save(event);
    select('anna');
    expect(await Apps.getAll()).toHaveLength(0);
    expect(await Apps.unassigned()).toHaveLength(1);
    await Apps.assign(job.id, 'anna');
    await Bookmarks.assign(job.id, 'anna');
    await Calendar.assign(saved.id, 'anna');
    const first = await Apps.getByJobId(job.id);
    expect(first?.jobId).toBe(job.id);
    expect(first?.status).toBe('Applied');
    expect(await Bookmarks.isBookmarked(job.id)).toBe(true);
    select('bob');
    await expect(Apps.assign(job.id, 'bob')).rejects.toThrow();
    expect(await Apps.getByJobId(job.id)).toBeNull();
    expect(await Bookmarks.isBookmarked(job.id)).toBe(false);
    expect(await Calendar.getAll()).toHaveLength(0);
    await Calendar.remove(saved.id);
    await expect(Apps.upsert(first!)).rejects.toThrow();
    await Apps.setStatus(job, 'Interested');
    await Calendar.save(event);
    expect((await Calendar.getAll())[0].profileId).toBe('bob');
    await Apps.remove(job.id);
    select('anna');
    expect((await Apps.getAll())[0].status).toBe('Applied');
    expect((await Calendar.getAll())[0].id).toBe(saved.id);
  });

  it('keeps visits distinct across profiles and rejects cross-candidate edits', async () => {
    select('a');
    const item = await Visits.recordVisit({ jobId: 'same', jobTitle: 'A', organization: 'Example', circularUrl: 'https://bpsc.gov.bd/job' });
    expect(item).toBeTruthy();
    select('b');
    expect(await Visits.getAllVisits()).toEqual([]);
    await Visits.removeVisit(item!.visitId);
    select('a');
    expect((await Visits.getAllVisits())[0].jobId).toBe('same');
  });

  it('does not infer eligibility from a title or an expired or rejected match', () => {
    const report = { overallStatus: 'ELIGIBLE', failedCount: 0, parsedRequirements: { hasExtractedAnyRequirement: true },
      criteria: [{ status: 'Matched', key: 'subject', labelEn: 'Subject' }] } as FullEligibilityReport;
    expect(recommend(job, report, new Set(), now)?.confirmed).toBe(true);
    expect(recommend(job, { ...report, criteria: [] }, new Set(), now)).toBeUndefined();
    expect(recommend(job, { ...report, failedCount: 1 }, new Set(), now)).toBeUndefined();
    expect(recommend(job, report, new Set(['job']), now)).toBeUndefined();
    expect(recommend({ ...job, deadlineAt: now }, report, new Set(), now)).toBeUndefined();
  });

  it('only links matching, verified official notices and skips expired or paid fees', () => {
    const app = { jobId: 'job', jobTitle: 'Teacher', status: 'Applied', feePaymentStatus: 'paid', feeDeadlineAt: now + 10000,
      examDate: '2026-12-23', deadlineAt: now + 1000 } as App;
    const notice = { ...job, id: 'n', jobTitle: 'Exam Result', relatedCanonicalJobId: 'job', firstDiscoveredAt: now,
      circularUrl: 'https://bpsc.gov.bd/notice/1' };
    const list = candidateActions([app], [notice], [], now);
    expect(list.map(a => a.kind)).toEqual(['exam', 'result']);
    expect(list[0].alertAt).toBe(Date.parse('2026-12-22T09:00:00+06:00'));
    expect(candidateActions([app], [{ ...notice, relatedCanonicalJobId: 'different' }], [], now)).toHaveLength(1);
    expect(candidateActions([app], [{ ...notice, circularUrl: 'https://example.org/' }], [], now)).toHaveLength(1);
    expect(candidateActions([{ ...app, feePaymentStatus: 'unpaid' }], [], [], now)[0].kind).toBe('fee');
  });

  it('sends a private reminder once per due item', async () => {
    select('a');
    await Apps.setStatus(job, 'Interested');
    const create = vi.fn().mockResolvedValue('notice');
    const store: Record<string, unknown> = {};
    vi.stubGlobal('chrome', { notifications: { create }, runtime: { getURL: () => 'icons/icon128.png' },
      storage: { local: { get: async () => store, set: async (data: object) => Object.assign(store, data) } } });
    vi.spyOn(JobRepository, 'getPreferences').mockResolvedValue({ deadlineRemindersEnabled: true } as any);
    vi.spyOn(JobRepository, 'getAllRawJobs').mockResolvedValue([]);
    await dispatchCandidateReminders(now);
    await dispatchCandidateReminders(now + 100);
    expect(create).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(create.mock.calls)).not.toContain('Engineer');
  });

  it('flags contradictory details, invalid grades and time order without modifying profile', () => {
    const p = createEmptyProfile();
    Object.assign(p.personal, { mobile: '01700000000', confirmMobile: '01900000000', passport: 'SAMPLE', noPassport: true });
    Object.assign(p.ssc, { passingYear: '2024', gpa: '6' });
    Object.assign(p.hsc, { passingYear: '2022', gpa: '4' });
    expect(profileIssues(p)).toHaveLength(4);
    expect(p.ssc.gpa).toBe('6');
  });

  it('creates a distinct version and only promotes existing skills', () => {
    const p = createEmptyProfile();
    p.careerProfile!.skills = ['Research', 'SQL', 'Excel'];
    const original = JSON.stringify(p);
    const { draft, relevant } = jobCv(p, job, 'en');
    expect(relevant).toEqual(['SQL', 'Excel']);
    expect(draft.skills).toEqual(['SQL', 'Excel', 'Research']);
    expect(draft.careerObjective).toContain('Engineer');
    expect(draft.careerObjective).not.toContain('reporting');
    expect(JSON.stringify(p)).toBe(original);
  });
});
