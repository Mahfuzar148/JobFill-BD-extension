import type { UserProfile } from '../types/profile';
import { educationResult } from '../services/education-result';

export type ProfileIssue = { page: 'personal' | 'education' | 'address'; message: string };

export function profileIssues(p: UserProfile, bn = false, now = new Date()): ProfileIssue[] {
  const issues: ProfileIssue[] = [];
  function add(page: ProfileIssue['page'], en: string, bangla: string) { issues.push({ page, message: bn ? bangla : en }); }
  const v = p.personal;
  if (v.mobile && !/^01[3-9]\d{8}$/.test(v.mobile.trim())) add('personal', 'Check the 11-digit mobile number', '১১ সংখ্যার মোবাইল নম্বর যাচাই করুন');
  if (v.confirmMobile && v.mobile.trim() !== v.confirmMobile.trim()) add('personal', 'Mobile numbers do not match', 'মোবাইল নম্বর দুটি মেলেনি');
  if (v.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.email.trim())) add('personal', 'Check the email address', 'ইমেইল ঠিকানা যাচাই করুন');
  if (v.nid && !/^(\d{10}|\d{13}|\d{17})$/.test(v.nid.trim())) add('personal', 'Check NID length', 'এনআইডি নম্বরের দৈর্ঘ্য যাচাই করুন');
  if (v.birthReg && (v.noBirthRegistration || !/^\d{17}$/.test(v.birthReg.trim()))) add('personal', 'Review birth number and absence selection', 'জন্মনিবন্ধন নম্বর ও নেই অপশন যাচাই করুন');
  if (v.passport && v.noPassport) add('personal', 'Passport and absence flag conflict', 'পাসপোর্ট নম্বর ও নেই অপশন একসঙ্গে দেওয়া আছে');
  const birth = new Date(v.dob + 'T00:00:00Z');
  if (v.dob && (!Number.isFinite(birth.getTime()) || birth.toISOString().slice(0, 10) !== v.dob || birth >= now)) {
    add('personal', 'Check the date of birth', 'জন্মতারিখ যাচাই করুন');
  }
  if ([p.address.present, ...(p.address.sameAsPresent ? [] : [p.address.permanent])].some(a => a.postCode && !/^\d{4}$/.test(a.postCode.trim()))) {
    add('address', 'Review the postal code', 'পোস্ট কোড যাচাই করুন');
  }
  let previous = birth.getUTCFullYear();
  for (const key of ['ssc', 'hsc', 'graduation', 'masters'] as const) {
    if ((key === 'graduation' && !p.hasGraduation) || (key === 'masters' && !p.hasMasters)) continue;
    const rec = p[key];
    const result = educationResult(rec);
    const name = { ssc: 'SSC', hsc: 'HSC', graduation: bn ? 'স্নাতক' : 'Graduation', masters: bn ? 'মাস্টার্স' : 'Masters' }[key];
    const year = Number(rec.passingYear);
    if (rec.passingYear && (!/^\d{4}$/.test(rec.passingYear) || year < previous || year <= birth.getUTCFullYear() ||
      (year > now.getFullYear() && result.state !== 'pending'))) add('education', name + ' · check passing year', name + ' · পাসের সাল যাচাই করুন');
    if (year) previous = year;
    if (result.state === 'invalid' || (result.state === 'missing' && (year || rec.rollNumber))) {
      add('education', name + ' · check numerical result and scale', name + ' · ফল ও স্কেল যাচাই করুন');
    }
    if ('universityInstitute' in rec && !rec.universityInstitute.trim() && (year || rec.subjectDegree || rec.gpa)) {
      add('education', name + ' · missing institution', name + ' · প্রতিষ্ঠানের নাম নেই');
    }
  }
  return issues;
}
