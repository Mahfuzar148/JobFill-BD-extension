import { useEffect, useState } from 'react';
import {
  ArrowUpRight, BriefcaseBusiness, ChevronRight, CircleUserRound, Cloud, Eye, EyeOff,
  FileText, Files, GraduationCap, Mail, MapPin, Pencil, Phone, Printer, Sparkles,
} from 'lucide-react';
import type { UserProfile } from '../../types/profile';
import type { DashboardTab } from './Sidebar';
import { getDocumentById, getDocumentMetadataByProfile } from '../../services/indexedDB';
import { CvRepository } from '../../cv/cv-repository';
import { firebaseBackupEnabled, firebaseBackupStatusKey, firebaseProfileOwnerKey } from '../../cloud/firebase-config';
import type { FirebaseBackupStatus } from '../../cloud/firebase-profile-backup';
import { maskContact, profileOverview } from '../services/profile-overview';

interface Props {
  profile: UserProfile;
  bn: boolean;
  navigate: (tab: DashboardTab, focus?: string) => void;
  print: () => void;
  unsaved?: boolean;
}

function BackupLink({ bn, navigate }: Pick<Props, 'bn' | 'navigate'>) {
  const [status, setStatus] = useState<FirebaseBackupStatus>();
  useEffect(() => {
    if (!firebaseBackupEnabled || typeof chrome === 'undefined' || !chrome.storage?.local) return;
    let generation = 0;
    const read = async () => {
      const current = ++generation;
      try {
        const data = await chrome.storage.local.get([firebaseBackupStatusKey, firebaseProfileOwnerKey]);
        const next = data[firebaseBackupStatusKey] as FirebaseBackupStatus | undefined;
        const uid = data[firebaseProfileOwnerKey] ?? next?.uid;
        if (current === generation) setStatus(uid && next?.uid === uid ? next : undefined);
      } catch {
        if (current === generation) setStatus(undefined);
      }
    };
    const update: Parameters<typeof chrome.storage.onChanged.addListener>[0] = (changes, area) => {
      if (area === 'local' && (changes[firebaseBackupStatusKey] || changes[firebaseProfileOwnerKey])) void read();
    };
    chrome.storage.onChanged.addListener(update);
    void read();
    return () => {
      generation++;
      chrome.storage.onChanged.removeListener(update);
    };
  }, []);
  if (!firebaseBackupEnabled) return null;
  const label = status?.problem ? (bn ? 'ব্যাকআপ দেখুন' : 'Check backup')
    : status?.updatedAt ? (bn ? 'শেষ ব্যাকআপ ' : 'Last backup ') +
      new Date(status.updatedAt).toLocaleString(bn ? 'bn-BD' : 'en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
    : bn ? 'সাইন ইন ও ব্যাকআপ' : 'Sign in & backup';
  return <button type="button" onClick={() => navigate('backup')}
    className={'inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-xs font-medium hover:bg-white/20 ' +
      (status?.problem ? 'bg-amber-100 text-amber-900 hover:bg-amber-200' : 'bg-white/10 text-white')}>
    <Cloud size={15} />{label}<ChevronRight size={13} />
  </button>;
}

function useCandidateFiles(id: string) {
  const [photo, setPhoto] = useState('');
  const [documents, setDocuments] = useState<number>();
  const [cvs, setCvs] = useState<number>();
  useEffect(() => {
    let cancelled = false;
    void CvRepository.getAll(id).then(items => {
      if (!cancelled) setCvs(items.length);
    }).catch(() => {});
    void getDocumentMetadataByProfile(id).then(async items => {
      if (cancelled) return;
      const own = items.filter(item => item.profileId === id);
      setDocuments(own.length);
      const photos = own.filter(item => item.documentType === 'photo');
      const candidate = photos.find(item => item.isProcessedVariant) || photos[0];
      if (!candidate) return;
      const record = await getDocumentById(candidate.documentId);
      if (!cancelled && record?.profileId === id && /^data:image\/(png|jpe?g|webp);base64,/i.test(record.dataUrl)) {
        setPhoto(record.dataUrl);
      }
    }).catch(() => {});
    return () => { cancelled = true; };
  }, [id]);
  return { photo, documents, cvs };
}

const panel = 'rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900';
const subtle = 'text-slate-500 dark:text-slate-400';
const link = 'inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:underline dark:text-emerald-400';

// Remount on candidate changes so even the first frame cannot show the previous photo or revealed contacts.
export function CandidateOverview(props: Props) {
  return <CandidateCard key={props.profile.id} {...props} />;
}

function CandidateCard({ profile, bn, navigate, print, unsaved }: Props) {
  const [reveal, setReveal] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const { photo, documents, cvs } = useCandidateFiles(profile.id);
  const { education, actions, score } = profileOverview(profile, bn);
  const p = profile.personal;
  const name = (bn ? p.applicantNameBn || p.applicantNameEn : p.applicantNameEn || p.applicantNameBn) || profile.profileName;
  const otherName = bn ? p.applicantNameEn : p.applicantNameBn;
  const district = profile.address.present.district;
  const experience = profile.jobExperiences.filter(job => !!(job.designation || job.organization));
  const skills = [...new Set([...(profile.careerProfile?.skills || []), ...profile.additionalQualifications.map(q => q.title)].filter(Boolean))];
  const shortcuts = [
    { tab: 'additional', label: bn ? 'দক্ষতা ও প্রশিক্ষণ' : 'Skills & training', value: skills.length, icon: Sparkles },
    { tab: 'experience', label: bn ? 'কাজের অভিজ্ঞতা' : 'Work history', value: experience.length, icon: BriefcaseBusiness },
    { tab: 'documents', label: bn ? 'ছবি ও সনদপত্র' : 'Documents', value: documents, icon: Files },
    { tab: 'cv_builder', label: bn ? 'সেভ করা সিভি' : 'Saved CVs', value: cvs, icon: FileText },
  ] as const;
  return <section aria-label={bn ? 'আমার প্রোফাইল' : 'My profile'} className="space-y-4">
    <div className={panel + ' overflow-hidden'}>
      <div className="relative isolate overflow-hidden bg-gradient-to-br from-slate-950 via-teal-950 to-emerald-800 px-6 py-5 text-white">
        <svg aria-hidden="true" viewBox="0 0 460 240" className="pointer-events-none absolute right-0 top-0 -z-10 h-full w-auto opacity-20" fill="none" stroke="#5eead4">
          {[75, 100, 125, 150, 175, 200, 225, 250].map(radius => <circle key={radius} cx="405" cy="265" r={radius} />)}
        </svg>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="flex items-center gap-2 text-xs font-bold tracking-wide text-emerald-200">
            <CircleUserRound size={16} />{bn ? 'আমার প্রোফাইল' : 'My profile'}
            {unsaved && <span className="text-amber-200">· {bn ? 'সেভ হয়নি' : 'Unsaved changes'}</span>}
          </span>
          <BackupLink bn={bn} navigate={navigate} />
        </div>
        <div className="my-5 flex flex-wrap items-center gap-5">
          <button type="button" onClick={() => navigate('documents')} aria-label={bn ? 'প্রোফাইল ছবি পরিবর্তন' : 'Change profile photo'}
            className="grid h-24 w-24 shrink-0 place-items-center overflow-hidden rounded-2xl bg-emerald-100 text-3xl font-bold text-teal-900 ring-4 ring-white/20 hover:ring-white/50">
            {photo ? <img className="h-full w-full object-cover" src={photo} alt="" /> : (p.applicantNameEn || '').trim().split(/\s+/).slice(0, 2).map(s => s[0]).join('').toUpperCase() || <CircleUserRound size={46} />}
          </button>
          <div className="min-w-0 flex-1 basis-56 space-y-1.5 break-words">
            <h2 className="text-2xl font-bold leading-tight tracking-tight text-white">{name}</h2>
            {otherName && otherName !== name && <p className="text-sm text-teal-100">{otherName}</p>}
            <div className="flex flex-wrap gap-x-4 gap-y-2 text-xs text-slate-100">
              {district && <span className="inline-flex items-center gap-1.5"><MapPin size={14} />{district}</span>}
              {p.mobile && <span className="inline-flex items-center gap-1.5"><Phone size={14} />{reveal ? p.mobile : maskContact(p.mobile, 'phone')}</span>}
              {p.email && <span className="inline-flex min-w-0 items-center gap-1.5 break-all"><Mail className="shrink-0" size={14} />{reveal ? p.email : maskContact(p.email, 'email')}</span>}
              {(p.mobile || p.email) && <button className="inline-flex items-center gap-1 text-emerald-200 hover:underline" aria-pressed={reveal} type="button" onClick={() => setReveal(!reveal)}>
                {reveal ? <EyeOff size={14} /> : <Eye size={14} />}{reveal ? (bn ? 'লুকান' : 'Hide') : (bn ? 'দেখুন' : 'Show')}
              </button>}
            </div>
          </div>
        </div>
        <div className="flex flex-wrap gap-2 text-xs font-semibold">
          <button type="button" onClick={() => navigate('personal')} className="flex items-center gap-2 rounded-lg bg-emerald-300 px-4 py-2.5 text-emerald-950 hover:bg-emerald-200">
            <Pencil size={15} />{bn ? 'তথ্য সম্পাদনা' : 'Edit profile'}
          </button>
          <button type="button" onClick={() => navigate('cv_builder')} className="flex items-center gap-2 rounded-lg border border-white/25 px-4 py-2.5 hover:bg-white/10">
            <FileText size={15} />{bn ? 'সিভি বিল্ডার' : 'CV Builder'}
          </button>
          <button type="button" onClick={print} className="flex items-center gap-2 rounded-lg border border-white/25 px-4 py-2.5 hover:bg-white/10">
            <Printer size={15} />{bn ? 'বায়োডাটা PDF' : 'Bio-data PDF'}
          </button>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-px bg-slate-100 dark:bg-slate-800 xl:grid-cols-4">
        {shortcuts.map(({ tab, label, value, icon: Icon }) => <button type="button" key={tab} onClick={() => navigate(tab)}
          className="flex items-center gap-2 bg-white px-4 py-4 text-left hover:bg-emerald-50 dark:bg-slate-900 dark:hover:bg-slate-800">
          <Icon size={17} className="shrink-0 text-emerald-600" />
          <span className="flex-1 text-xs font-semibold">{label}</span>
          <span className="text-lg font-bold tabular-nums">{value ?? '—'}</span>
          <ArrowUpRight size={13} className={subtle} />
        </button>)}
      </div>
    </div>

    <div className="grid gap-4 lg:grid-cols-5">
      <div className={panel + ' min-w-0 p-5 lg:col-span-3'}>
        <div className="flex items-center justify-between gap-2">
          <h3 className="flex items-center gap-2 text-sm font-bold"><GraduationCap size={19} className="text-emerald-600" />{bn ? 'শিক্ষাগত যোগ্যতা' : 'Education'}</h3>
          <button type="button" onClick={() => navigate('education')} className={link}>{bn ? 'সম্পাদনা' : 'Edit'}<ChevronRight size={14} /></button>
        </div>
        <div className="mt-2 divide-y divide-slate-100 dark:divide-slate-800">
          {education.map(row => <button key={row.key} type="button" onClick={() => navigate('education', 'profile-' + row.key)}
            className="flex w-full items-center justify-between gap-2 rounded py-3 text-left text-xs hover:bg-slate-50 dark:hover:bg-slate-800">
            <div className="min-w-0 break-words">
              <div className="font-bold">{row.title}{row.started && row.exam && row.exam !== row.title ? ' · ' + row.exam : ''}{row.year ? ' · ' + row.year : ''}</div>
              <div className={subtle + ' mt-1'}>{row.started ? [row.subject, row.place].filter(Boolean).join(' · ') : bn ? 'তথ্য যোগ করুন' : 'Add details'}</div>
            </div>
            <span className={'shrink-0 rounded-md px-2 py-1 font-semibold ' +
              (row.result.state === 'recorded' ? 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200' : 'bg-amber-50 text-amber-800 dark:bg-amber-950 dark:text-amber-200')}>
              {row.result.label || (row.started ? (bn ? 'যাচাই করুন' : 'Review') : '—')}
            </span>
          </button>)}
        </div>
        {(skills.length > 0 || experience.length > 0) && <div className="mt-2 space-y-3 border-t border-slate-100 pt-3 text-xs dark:border-slate-800">
          {experience.length > 0 && <button type="button" onClick={() => navigate('experience')} className="flex items-center gap-2 break-words text-left hover:underline"><BriefcaseBusiness size={15} />{[experience[0].designation, experience[0].organization].filter(Boolean).join(' · ')}</button>}
          {skills.length > 0 && <button type="button" onClick={() => navigate('additional')} className="flex flex-wrap gap-1.5">
            {skills.slice(0, 6).map(text => <span className="max-w-full break-words rounded bg-slate-100 px-2 py-1 dark:bg-slate-800" key={text}>{text}</span>)}
            {skills.length > 6 && <span>+{skills.length - 6}</span>}
          </button>}
        </div>}
      </div>
      <div className={panel + ' min-w-0 p-5 lg:col-span-2'}>
        <div className="flex items-center justify-between gap-3">
          <h3 className="text-sm font-bold">{bn ? 'মূল তথ্য পূরণ' : 'Core profile'}</h3>
          <span className="text-xl font-bold text-emerald-700 dark:text-emerald-400">{score.percentage}%</span>
        </div>
        <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-700">
          <div className="h-full rounded-full bg-emerald-500" style={{ width: score.percentage + '%' }} />
        </div>
        <p className={subtle + ' mt-2 text-xs'}>{score.filledFields} / {score.totalFields} {bn ? 'মূল শর্ত পূরণ হয়েছে' : 'core checks complete'}</p>
        <h4 className="mb-1 mt-4 text-xs font-bold">{bn ? 'আবেদনের আগে দেখুন' : 'Before you apply'}</h4>
        <div className="space-y-1">
          {(expanded ? actions : actions.slice(0, 2)).map(item => <button type="button" key={item.title} onClick={() => navigate(item.tab, item.focus)}
            className="flex w-full items-center justify-between gap-2 rounded-lg bg-amber-50 px-3 py-2 text-left text-xs text-amber-950 hover:bg-amber-100 dark:bg-amber-950/60 dark:text-amber-100">
            <span><strong>{item.title}</strong><span className="mt-1 block leading-relaxed">{item.detail}</span></span>
            <ChevronRight className="shrink-0" size={15} />
          </button>)}
          {!actions.length && <p className={subtle + ' text-xs leading-relaxed'}>{bn ? 'প্রতিটি বিজ্ঞপ্তিতে যোগ্যতা ও প্রয়োজনীয় কাগজপত্র আলাদা হতে পারে।' : 'Check the requirements of each circular before applying.'}</p>}
        </div>
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          {actions.length > 2 && <button type="button" aria-expanded={expanded} className={link} onClick={() => setExpanded(!expanded)}>
            {expanded ? (bn ? 'কম দেখুন' : 'Show less') : (bn ? 'আরও ' + (actions.length - 2) + 'টি দেখুন' : 'Show ' + (actions.length - 2) + ' more')}
          </button>}
          <button type="button" onClick={() => navigate('readiness')} className={link}>{bn ? 'আবেদন প্রস্তুতি যাচাই' : 'Check application readiness'}<ArrowUpRight size={15} /></button>
        </div>
      </div>
    </div>
  </section>;
}
