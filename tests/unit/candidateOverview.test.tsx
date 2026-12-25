// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, it, expect, vi } from 'vitest';
import { createEmptyProfile } from '../../src/types/defaults';
import { profileOverview, maskContact } from '../../src/dashboard/services/profile-overview';
import { CandidateOverview } from '../../src/dashboard/components/CandidateOverview';
import { computeRealDashboardStats } from '../../src/dashboard/services/dashboard-stats';
import { educationResult } from '../../src/services/education-result';
import type { NormalizedJobCircular } from '../../src/jobs/types/job.types';

vi.mock('../../src/services/indexedDB', () => ({
  getDocumentMetadataByProfile: async (id: string) => [
    { profileId: id, documentId: 'photo-' + id, documentType: 'photo' },
    { profileId: 'unrelated', documentId: 'x', documentType: 'nid' },
  ],
  getDocumentById: async (id: string) => ({
    profileId: 'A', dataUrl: 'data:image/png;base64,' + id,
  }),
}));
vi.mock('../../src/cv/cv-repository', () => ({
  CvRepository: { getAll: async (id: string) => id === 'A' ? [{ id: 'CV' }] : [] },
}));

describe('candidate dashboard', () => {
  it('does not present the default education options as achievements', () => {
    const p = createEmptyProfile();
    const state = profileOverview(p, false);
    expect(state.education.every(row => !row.started)).toBe(true);
    expect(state.actions.some(a => a.tab === 'address')).toBe(true);
    expect(state.actions.some(a => a.tab === 'family')).toBe(true);
    p.hasGraduation = false;
    const basic = profileOverview(p, false);
    expect(basic.score.totalFields).toBe(state.score.totalFields - 3);
    expect(basic.education.map(row => row.key)).toEqual(['ssc', 'hsc']);
  });

  it('distinguishes masters details from optional omissions', () => {
    const p = createEmptyProfile();
    p.personal.noBirthRegistration = true;
    p.hasMasters = true;
    p.masters.subjectDegree = 'Economics';
    p.masters.passingYear = '2025';
    const { actions, score } = profileOverview(p, true);
    expect(actions.find(a => a.title === 'মাস্টার্স')?.detail).toBe('বিশ্ববিদ্যালয় · CGPA');
    expect(score.missingKeyFields).not.toContain('Birth Registration No.');
    expect(JSON.stringify(actions)).not.toMatch(/passport/i);
    p.hasMasters = false;
    expect(profileOverview(p, true).education.some(row => row.key === 'masters')).toBe(false);
  });

  it('handles grade scales, class, division and pending results', () => {
    const p = createEmptyProfile();
    p.ssc.gpa = '5.00';
    p.graduation.gpa = '4.12';
    expect(educationResult(p.ssc).label).toBe('5.00 / 5');
    expect(educationResult(p.graduation).state).toBe('invalid');
    p.graduation.resultType = 'Appeared';
    expect(educationResult(p.graduation).state).toBe('pending');
    p.graduation.resultType = 'First Class';
    p.ssc.resultType = 'First Division';
    p.ssc.gpa = '';
    p.graduation.gpa = '';
    const { score } = profileOverview(p, false);
    expect(score.missingKeyFields).not.toContain('SSC: Result (GPA)');
    expect(score.missingKeyFields).not.toContain('Graduation: Result (CGPA)');
  });

  it('masks even incomplete contacts', () => {
    expect(maskContact('bad', 'email')).not.toContain('bad');
    expect(maskContact('123', 'phone')).not.toContain('123');
  });

  it('excludes verified deadlines that have passed even with a stale status', () => {
    const job = { status: 'active', deadlineVerified: true, deadlineAt: 999 } as NormalizedJobCircular;
    const stats = computeRealDashboardStats(createEmptyProfile(), [job], [], [], 1000);
    expect(stats.totalActiveJobs).toBe(0);
    expect(stats.matchingJobsCount).toBe(0);
  });

  it('resets contact visibility, scopes photos and routes to editing tools', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    const box = document.createElement('div');
    const root = createRoot(box);
    const navigate = vi.fn();
    const render = async (id: string) => {
      const profile = createEmptyProfile('Test');
      profile.id = id;
      profile.personal.email = id + 'test@example.com';
      profile.personal.nid = '1234567890';
      await act(async () => {
        root.render(<CandidateOverview profile={profile} bn={false} navigate={navigate} print={vi.fn()} />);
      });
    };
    try {
      await render('A');
      expect(box.innerHTML).not.toContain('Atest@example.com');
      expect(box.innerHTML).not.toContain('1234567890');
      expect(box.querySelector('img')?.src).toContain('photo-A');
      expect(box.textContent).toContain('Documents1');
      expect(box.textContent).toContain('Saved CVs1');
      await act(async () => box.querySelector<HTMLButtonElement>('button[aria-pressed]')!.click());
      expect(box.textContent).toContain('Atest@example.com');
      await render('B');
      expect(box.querySelector('img')).toBeNull();
      expect(box.textContent).toContain('Saved CVs0');
      expect(box.innerHTML).not.toMatch(/[AB]test@example.com/);
      const edit = Array.from(box.querySelectorAll('button')).find(btn => btn.textContent === 'Edit profile');
      edit!.click();
      expect(navigate).toHaveBeenCalledWith('personal');
    } finally {
      await act(async () => root.unmount());
      vi.unstubAllGlobals();
    }
  });
});
