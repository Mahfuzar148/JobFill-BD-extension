import React, { useEffect, useState } from 'react';
import {
  FileText,
  Briefcase,
  GraduationCap,
  ExternalLink,
  Shield,
  KeyRound,
  CheckSquare,
  Bell,
  Bookmark,
  Clock,
  ClipboardList,
} from 'lucide-react';
import { UserProfile } from '../../types/profile';
import { CandidateOverview } from '../components/CandidateOverview';
import { CandidateJobs } from '../components/CandidateJobs';
import { CalendarRepository } from '../../calendar/career-calendar';
import { candidateActions, type CandidateAction } from '../../jobs/services/candidate-actions';
import { firebaseBackupEnabled } from '../../cloud/firebase-config';
import { BioDataPrintModal } from '../components/BioDataPrintModal';
import { useApp } from '../context/AppContext';
import { JobRepository } from '../../jobs/database/job-repository';
import { BookmarkRepository } from '../../jobs/database/bookmark-repository';
import { ApplicationRepository } from '../../jobs/database/application-repository';
import { computeRealDashboardStats, DashboardRealStats } from '../services/dashboard-stats';
import { MyDocumentsWallet } from '../components/MyDocumentsWallet';
import { GovernmentJobsOverviewSection } from '../components/GovernmentJobsOverviewSection';

interface OverviewPageProps {
  profile: UserProfile;
  unsaved?: boolean;
  onNavigateTab: (tab: any, filterOptions?: any, focus?: string, jobId?: string) => void;
  onChangeProfile?: (p: UserProfile) => void;
  showToast?: (msg: string) => void;
}

export const OverviewPage: React.FC<OverviewPageProps> = ({
  profile,
  unsaved,
  onNavigateTab,
  onChangeProfile,
  showToast,
}) => {
  const { language, userMode, setUserMode } = useApp();
  const [showBioPrint, setShowBioPrint] = useState(false);
  const [realStats, setRealStats] = useState<DashboardRealStats | null>(null);
  const [walletOpen, setWalletOpen] = useState(false);
  const [actions, setActions] = useState<CandidateAction[]>([]);

  useEffect(() => {
    let active = true;
    Promise.all([
      JobRepository.getAllJobs().catch(() => []),
      BookmarkRepository.getAll().catch(() => []),
      ApplicationRepository.getAll().catch(() => []),
      CalendarRepository.getAll().catch(() => []),
    ]).then(([jobs, bookmarks, apps, events]) => {
      if (!active) return;
      setActions(candidateActions(apps, jobs, events, Date.now()));
      setRealStats(computeRealDashboardStats(profile, jobs, bookmarks, apps));
    });
    return () => {
      active = false;
    };
  }, [profile]);

  return (
    <div className="space-y-6">
      <CandidateOverview profile={profile} bn={language === 'bn'} navigate={(tab, focus) => onNavigateTab(tab, undefined, focus)}
        print={() => setShowBioPrint(true)} unsaved={unsaved} />

      {realStats && <CandidateJobs bn={language === 'bn'} actions={actions} recommendations={realStats.recommendations}
        open={(tab, id) => onNavigateTab(tab, undefined, undefined, id)} />}

      {/* Dedicated Government Jobs Section */}
      <GovernmentJobsOverviewSection
        language={language}
        onNavigateTab={onNavigateTab}
      />

      <div>
        <button type="button" aria-expanded={walletOpen} aria-controls="profile-wallet"
          className="flex w-full items-center justify-between rounded-xl border border-slate-200 bg-white p-4 text-sm font-bold dark:border-slate-800 dark:bg-slate-900"
          onClick={() => setWalletOpen(!walletOpen)}>
          {language === 'bn' ? 'ব্যক্তিগত ডকুমেন্ট ও স্বাক্ষর' : 'Private documents & signature'}
          <span aria-hidden="true">{walletOpen ? '−' : '+'}</span>
        </button>
        <div id="profile-wallet">
          {walletOpen && <MyDocumentsWallet
            key={profile.id}
            profile={profile}
            language={language}
            onNavigateTab={onNavigateTab}
            onChangeProfile={onChangeProfile}
            showToast={showToast}
          />}
        </div>
      </div>

      {/* Integrated Student & Job Seeker Real-Data Workspace Panel */}
      <div className="bg-white dark:bg-slate-900 p-5 rounded-xl border border-slate-200 dark:border-slate-800 shadow-sm space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
          <div>
            <h3 className="text-sm font-extrabold text-slate-800 dark:text-white flex items-center gap-2">
              <span>{userMode === 'student' ? '🎓' : '💼'}</span>
              <span>
                {userMode === 'student'
                  ? language === 'bn'
                    ? 'স্টুডেন্ট ও ফ্রেশ গ্র্যাজুয়েট মোড (Student Focus)'
                    : 'Student & Fresh Graduate Workspace'
                  : language === 'bn'
                    ? 'চাকরিপ্রার্থী মোড (Job Seeker Focus)'
                    : 'Job Seeker Career Workspace'}
              </span>
            </h3>
            <p className="text-[11px] text-slate-500">
              {userMode === 'student'
                ? 'Focused on academic records (SSC/HSC/University), internships, fresh grad jobs, eligibility check & ATS CV Builder.'
                : 'Focused on Govt, Bank, Teaching, NGO, Experience Profile, Application Tracker & Local Credential Vault.'}
            </p>
          </div>
          <div className="inline-flex bg-slate-100 dark:bg-slate-800 p-1 rounded-xl text-[11px] font-bold shrink-0">
            <button
              type="button"
              onClick={() => setUserMode('student')}
              className={`px-3 py-1 rounded-lg cursor-pointer ${
                userMode === 'student' ? 'bg-petro-600 text-white' : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              🎓 Student
            </button>
            <button
              type="button"
              onClick={() => setUserMode('job_seeker')}
              className={`px-3 py-1 rounded-lg cursor-pointer ${
                userMode === 'job_seeker' ? 'bg-petro-600 text-white' : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              💼 Job Seeker
            </button>
          </div>
        </div>

        {/* 6 Real IndexedDB Counters (Never Fabricated) */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 text-xs">
          <button
            type="button"
            onClick={() => onNavigateTab('circulars', { statusTab: 'active' })}
            className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-left hover:border-petro-500 cursor-pointer"
          >
            <div className="flex items-center justify-between text-slate-400 mb-1">
              <span>Active Jobs</span>
              <Briefcase className="w-3.5 h-3.5 text-petro-600" />
            </div>
            <div className="text-lg font-black text-slate-800 dark:text-white">
              {realStats ? realStats.totalActiveJobs : '—'}
            </div>
          </button>

          <button
            type="button"
            onClick={() => onNavigateTab('eligibility')}
            className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-left hover:border-petro-500 cursor-pointer"
          >
            <div className="flex items-center justify-between text-slate-400 mb-1">
              <span>Eligible</span>
              <CheckSquare className="w-3.5 h-3.5 text-emerald-600" />
            </div>
            <div className="text-lg font-black text-emerald-700 dark:text-emerald-400">
              {realStats ? realStats.matchingJobsCount : '—'}
            </div>
          </button>

          <button
            type="button"
            onClick={() => onNavigateTab('circulars', { statusTab: 'bookmarked' })}
            className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-left hover:border-petro-500 cursor-pointer"
          >
            <div className="flex items-center justify-between text-slate-400 mb-1">
              <span>Bookmarked</span>
              <Bookmark className="w-3.5 h-3.5 text-sky-600" />
            </div>
            <div className="text-lg font-black text-slate-800 dark:text-white">
              {realStats ? realStats.bookmarkedJobsCount : '—'}
            </div>
          </button>

          <button
            type="button"
            onClick={() => onNavigateTab('tracker')}
            className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-left hover:border-petro-500 cursor-pointer"
          >
            <div className="flex items-center justify-between text-slate-400 mb-1">
              <span>Submitted</span>
              <ClipboardList className="w-3.5 h-3.5 text-indigo-600" />
            </div>
            <div className="text-lg font-black text-slate-800 dark:text-white">
              {realStats ? realStats.applicationsSubmittedCount : '—'}
            </div>
          </button>

          <button
            type="button"
            onClick={() => onNavigateTab('circulars', { statusTab: 'closing_soon' })}
            className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-left hover:border-petro-500 cursor-pointer"
          >
            <div className="flex items-center justify-between text-slate-400 mb-1">
              <span>Closing ≤7d</span>
              <Clock className="w-3.5 h-3.5 text-amber-600" />
            </div>
            <div className="text-lg font-black text-amber-700 dark:text-amber-400">
              {realStats ? realStats.upcomingDeadlinesCount : '—'}
            </div>
          </button>

          <button
            type="button"
            onClick={() => onNavigateTab('calendar')}
            className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-left hover:border-petro-500 cursor-pointer"
          >
            <div className="flex items-center justify-between text-slate-400 mb-1">
              <span>Upcoming Exams</span>
              <Bell className="w-3.5 h-3.5 text-rose-600" />
            </div>
            <div className="text-lg font-black text-rose-700 dark:text-rose-400">
              {realStats ? realStats.upcomingExamsCount : '—'}
            </div>
          </button>
        </div>

        {/* Mode-Contextual Quick Shortcuts (all features remain accessible in both modes) */}
        <div className="flex flex-wrap gap-2 pt-1 text-xs">
          <button
            type="button"
            onClick={() => onNavigateTab(userMode === 'student' ? 'education' : 'credentials')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-petro-50 text-petro-800 border border-petro-200 font-bold hover:bg-petro-100 cursor-pointer"
          >
            {userMode === 'student' ? <GraduationCap className="w-3.5 h-3.5" /> : <KeyRound className="w-3.5 h-3.5" />}
            <span>{userMode === 'student' ? 'Academic Profile (SSC/HSC/Uni)' : 'Local Credential Vault'}</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigateTab('eligibility')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-100 font-semibold hover:bg-slate-200 cursor-pointer"
          >
            <CheckSquare className="w-3.5 h-3.5 text-emerald-600" />
            <span>Check Job Eligibility</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigateTab('cv_builder')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-100 font-semibold hover:bg-slate-200 cursor-pointer"
          >
            <FileText className="w-3.5 h-3.5 text-indigo-600" />
            <span>ATS CV Builder (EN / বাংলা)</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigateTab(userMode === 'student' ? 'exam_center' : 'readiness')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-100 font-semibold hover:bg-slate-200 cursor-pointer"
          >
            <span>{userMode === 'student' ? '📚 Exam & Vocabulary Prep' : '✅ Application Readiness'}</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigateTab(userMode === 'student' ? 'opportunities' : 'calendar')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-100 font-semibold hover:bg-slate-200 cursor-pointer"
          >
            <span>{userMode === 'student' ? '🎓 Scholarships & Internships' : '📅 Career & Exam Calendar'}</span>
          </button>
        </div>
      </div>

      {/* Local Test Pages Sandbox (dev/testing builds only) */}
      {!(typeof __JOBFILL_STORE_CLEAN__ !== 'undefined' && __JOBFILL_STORE_CLEAN__) && (
      <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h3 className="text-base font-bold text-slate-800 flex items-center gap-2">
              <span>🧪</span>
              <span>লোকাল টেস্ট পেজসমূহ (Offline Test Forms)</span>
            </h3>
            <p className="text-xs text-slate-500">
              রিয়েল সাইটে যাওয়ার আগেই লোকাল টেস্ট ফর্মে এক্সটেনশনের কার্যকারিতা পরীক্ষা করে নিন।
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <a
            href="test-pages/petrobangla-form.html"
            target="_blank"
            rel="noopener noreferrer"
            className="p-4 rounded-xl border border-petro-200 bg-petro-50/50 hover:bg-petro-100/60 transition-all flex items-start justify-between group"
          >
            <div>
              <div className="font-bold text-sm text-petro-900 group-hover:text-petro-700 flex items-center gap-1.5">
                PetroBangla / BOGMC Form Replica
                <ExternalLink className="w-3.5 h-3.5 opacity-60" />
              </div>
              <p className="text-xs text-slate-600 mt-1">
                হুবহু ৪টি স্ক্রিনশটের মতো ফিল্ড: Basic Information, Address, SSC/HSC/Graduation/Masters, Job Experience ও Organization Choice।
              </p>
            </div>
          </a>

          <a
            href="test-pages/teletalk-form.html"
            target="_blank"
            rel="noopener noreferrer"
            className="p-4 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 transition-all flex items-start justify-between group"
          >
            <div>
              <div className="font-bold text-sm text-slate-800 group-hover:text-petro-700 flex items-center gap-1.5">
                Standard Teletalk Alljobs Form
                <ExternalLink className="w-3.5 h-3.5 opacity-60" />
              </div>
              <p className="text-xs text-slate-600 mt-1">
                টেলিটক অলজবস সিভি ফরম্যাট এবং বিভিন্ন মন্ত্রণালয় ও অধিদপ্তরের স্ট্যান্ডার্ড রিক্রুটমেন্ট ফর্ম টেস্ট।
              </p>
            </div>
          </a>

          <a
            href="test-pages/bpsc-bcs-form.html"
            target="_blank"
            rel="noopener noreferrer"
            className="p-4 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 transition-all flex items-start justify-between group"
          >
            <div>
              <div className="font-bold text-sm text-slate-800 group-hover:text-petro-700 flex items-center gap-1.5">
                BPSC (47th BCS Form-1 Simulation)
                <ExternalLink className="w-3.5 h-3.5 opacity-60" />
              </div>
              <p className="text-xs text-slate-600 mt-1">
                উচ্চতা, ওজন, বুকের মাপ, ক্যাডার পছন্দক্রম ও বিশেষ বিসিএস ফিল্ড টেস্ট।
              </p>
            </div>
          </a>

          <a
            href="test-pages/dependent-dropdown.html"
            target="_blank"
            rel="noopener noreferrer"
            className="p-4 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 transition-all flex items-start justify-between group"
          >
            <div>
              <div className="font-bold text-sm text-slate-800 group-hover:text-petro-700 flex items-center gap-1.5">
                Cascading Dependent Dropdown Test
                <ExternalLink className="w-3.5 h-3.5 opacity-60" />
              </div>
              <p className="text-xs text-slate-600 mt-1">
                বিভাগ ➔ জেলা ➔ উপজেলা রিয়েল-টাইম ক্যাসকেডিং নির্বাচন প্রক্রিয়া টেস্ট।
              </p>
            </div>
          </a>
        </div>
      </div>
      )}

      {/* Privacy Guarantee Note */}
      <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 flex items-center gap-3 text-xs text-slate-600">
        <Shield className="w-5 h-5 text-petro-600 shrink-0" />
        <div>
          {firebaseBackupEnabled
            ? (language === 'bn' ? 'প্রোফাইল এই ডিভাইসে থাকে। ব্যাকআপ চালু করলে এনক্রিপ্ট করা কপি Firebase-এ সেভ হয়। ফাইল ও সিভির ব্যাকআপ আলাদাভাবে চালু করা যায়।' : 'Your profile stays on this device. Optional Firebase backup stores an encrypted copy. Files and CVs are opt-in.')
            : (language === 'bn' ? 'প্রোফাইল এই ডিভাইসে থাকে। নতুন বিজ্ঞপ্তি দেখতে ইন্টারনেট প্রয়োজন।' : 'Your profile stays on this device. New job listings require internet access.')}
        </div>
      </div>

      {showBioPrint && (
        <BioDataPrintModal
          profile={profile}
          language={language}
          onClose={() => setShowBioPrint(false)}
        />
      )}
    </div>
  );
};
