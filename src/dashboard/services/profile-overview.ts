import { educationResult } from '../../services/education-result';
import { calculateProfileScore } from '../../services/storage';
import type { UserProfile } from '../../types/profile';
import type { DashboardTab } from '../components/Sidebar';

const banglaFields: Record<string, string> = {
  "Applicant's Name (English)": 'ইংরেজি নাম',
  "Applicant's Name (Bangla)": 'বাংলা নাম',
  "Father's Name (English)": 'বাবার ইংরেজি নাম',
  "Mother's Name (English)": 'মায়ের ইংরেজি নাম',
  'Date of Birth': 'জন্মতারিখ',
  Gender: 'লিঙ্গ',
  'National ID / Smart Card': 'জাতীয় পরিচয়পত্র বা জন্মনিবন্ধন',
  'Birth Registration No.': 'জন্মনিবন্ধন',
  'Quota Category (কোটা)': 'কোটা',
  'Mobile Number': 'মোবাইল',
  'Email Address': 'ইমেইল',
  Religion: 'ধর্ম',
  'Marital Status': 'বৈবাহিক অবস্থা',
  'Present Address: District': 'বর্তমান জেলা',
  'Present Address: Upazila/Thana': 'উপজেলা বা থানা',
  'Present Address: Post Code': 'পোস্ট কোড',
  'Present Address: Village/House': 'গ্রাম বা বাড়ি',
  'Permanent Address: District': 'স্থায়ী জেলা',
};

export function maskContact(value: string, type: 'email' | 'phone') {
  const trimmed = value.trim();
  if (!trimmed) return '';
  if (type === 'phone') return trimmed.length > 4 ? '•••• ••• ' + trimmed.slice(-3) : '••••';
  const [local, domain] = trimmed.split('@');
  return local && domain ? local[0] + '•••@' + domain : '••••';
}

export function profileOverview(profile: UserProfile, bn: boolean) {
  const score = calculateProfileScore(profile);
  const education = (['ssc', 'hsc', 'graduation', 'masters'] as const)
    .filter(key => key === 'graduation' ? profile.hasGraduation : key !== 'masters' || profile.hasMasters)
    .map(key => {
      const record = profile[key];
      const secondary = 'board' in record;
      const subject = secondary ? record.groupSubject : record.subjectDegree;
      const place = secondary ? record.institution || record.board : record.universityInstitute;
      const title = { ssc: 'SSC', hsc: 'HSC', graduation: bn ? 'স্নাতক' : 'Bachelor’s', masters: bn ? 'মাস্টার্স' : 'Master’s' }[key];
      const result = educationResult(record);
      const gaps: string[] = [];
      if (!record.examination?.trim()) gaps.push(bn ? 'পরীক্ষা' : 'exam');
      if (secondary) {
        if (!record.board?.trim()) gaps.push(bn ? 'বোর্ড' : 'board');
        if (!record.rollNumber?.trim()) gaps.push(bn ? 'রোল' : 'roll');
      } else if (!place?.trim()) gaps.push(bn ? 'বিশ্ববিদ্যালয়' : 'university');
      if (!subject?.trim()) gaps.push(bn ? 'বিষয়' : 'subject');
      if (!record.passingYear?.trim()) gaps.push(bn ? 'সাল' : 'year');
      if (result.state === 'missing') gaps.push(secondary ? 'GPA' : 'CGPA');
      if (result.state === 'invalid') gaps.push(bn ? 'ফলের স্কেল যাচাই করুন' : 'check grade scale');
      // Exam, group and result type may come from the blank form's defaults.
      const started = !!(record.rollNumber || record.registrationNumber || record.passingYear || record.gpa ||
        (secondary ? record.institution : record.subjectDegree || record.universityInstitute || record.appearedStatus));
      return { key, title, started, subject, place, year: record.passingYear, exam: record.examination, result, gaps };
    });
  const actions: { tab: DashboardTab; title: string; detail: string; focus?: string }[] = [];
  const labels = (items: string[]) => items.map(item => bn ? banglaFields[item] || item : item).join(' · ');
  const personal = profile.personal;
  const missing = score.missingKeyFields.filter(name => !/^(SSC|HSC|Graduation):/.test(name));
  const addresses = missing.filter(name => name.includes('Address:'));
  const family = missing.filter(name => /^(Father|Mother)/.test(name));
  const identity = missing.filter(name => !addresses.includes(name) && !family.includes(name));
  if (personal.mobile && personal.confirmMobile && personal.mobile.trim() !== personal.confirmMobile.trim()) {
    identity.unshift(bn ? 'দুই ঘরে মোবাইল নম্বর মেলেনি' : 'Mobile numbers do not match');
  }
  if (identity.length) actions.push({
    tab: 'personal', title: bn ? 'ব্যক্তিগত তথ্য' : 'Personal details',
    detail: identity.length === 1 && identity[0] === 'Birth Registration No.'
      ? (bn ? 'জন্মনিবন্ধন নম্বর দিন। না থাকলে “নেই” বেছে নিন।' : 'Enter the birth number or mark it unavailable if you have none.')
      : labels(identity),
    focus: identity[0] === 'Birth Registration No.' ? 'profile-birth-number' : undefined,
  });
  if (family.length) actions.push({ tab: 'family', title: bn ? 'পারিবারিক তথ্য' : 'Family', detail: labels(family) });
  if (addresses.length) actions.push({ tab: 'address', title: bn ? 'ঠিকানা' : 'Address', detail: labels(addresses) });
  for (const row of education) {
    if (row.gaps.length) actions.push({ tab: 'education', title: row.title, detail: row.gaps.join(' · '), focus: 'profile-' + row.key });
  }
  return { score, education, actions };
}
