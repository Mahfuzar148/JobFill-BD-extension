import type { NormalizedJobCircular } from '../jobs/types/job.types';
import type { UserProfile } from '../types/profile';
import { createCvDraftFromProfile, type CvLanguage } from './cv-repository';

export function jobCv(profile: UserProfile, job: NormalizedJobCircular, language: CvLanguage) {
  const role = job.jobTitle.trim();
  const org = job.organization.trim();
  const draft = createCvDraftFromProfile(profile, { language, versionTitle: [role, org].filter(Boolean).join(' · ') });
  const description = [role, job.description, job.qualification, ...(job.requirements || [])].join(' ').toLocaleLowerCase();
  const relevant = draft.skills.filter(skill => {
    const name = skill.trim().toLocaleLowerCase();
    if (!name) return false;
    const escaped = name.replace(/[.*+?^$()|[\]\\]/g, '\\$&');
    return new RegExp('(^|[^\\p{L}\\p{M}\\p{N}])' + escaped + '(?![\\p{L}\\p{M}\\p{N}])', 'u').test(description);
  });
  draft.skills = [...relevant, ...draft.skills.filter(skill => !relevant.includes(skill))];
  draft.careerObjective = language === 'bn'
    ? [org, role].filter(Boolean).join(' · ') + ' পদে কাজ করতে আগ্রহী।'
    : 'Seeking the position of ' + role + (org ? ' at ' + org : '') + '.';
  if (relevant.length) draft.careerObjective += (language === 'bn' ? ' প্রাসঙ্গিক দক্ষতা ' : ' Relevant skills include ') + relevant.slice(0, 3).join(', ') + (language === 'bn' ? '।' : '.');
  return { draft, relevant };
}
