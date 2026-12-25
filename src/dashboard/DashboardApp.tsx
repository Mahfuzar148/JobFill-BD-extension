import React, { useState, useEffect } from 'react';
import { Sidebar, DashboardTab } from './components/Sidebar';
import { UnassignedRecords } from './components/UnassignedRecords';
import { activeCandidateKey } from '../jobs/database/candidate-store';
import { Header } from './components/Header';
import { OnboardingModal } from './components/OnboardingModal';
import { AppProvider, useApp } from './context/AppContext';
import { listenForFirebaseBackupChanges } from '../cloud/firebase-backup-listener';

// Profile Pages
import { OverviewPage } from './pages/OverviewPage';
import { PersonalInfoPage } from './pages/PersonalInfoPage';
import { FamilyInfoPage } from './pages/FamilyInfoPage';
import { AddressPage } from './pages/AddressPage';
import { EducationPage } from './pages/EducationPage';
import { AdditionalQualPage } from './pages/AdditionalQualPage';
import { ExperiencePage } from './pages/ExperiencePage';
import { DocumentsPage } from './pages/DocumentsPage';
import { CredentialVaultPage } from './pages/CredentialVaultPage';
import { EligibilityCheckerPage } from './pages/EligibilityCheckerPage';
import { CvBuilderPage } from './pages/CvBuilderPage';
import { CareerCalendarPage } from './pages/CareerCalendarPage';
import { ApplicationReadinessPage } from './pages/ApplicationReadinessPage';
import { JobComparisonPage } from './pages/JobComparisonPage';
import { OpportunitiesPage } from './pages/OpportunitiesPage';
import { CareerPlannerPage } from './pages/CareerPlannerPage';
import { ExamCenterPage } from './pages/ExamCenterPage';

// Automation Pages
import { SmartAutoFillPage } from './pages/SmartAutoFillPage';
import { SavedMappingsPage } from './pages/SavedMappingsPage';
import { ApplicationHistoryPage } from './pages/ApplicationHistoryPage';

// Preferences & System Pages
import { PreferencesPage } from './pages/PreferencesPage';
import { SecurityPage, CloudBackupSection } from './pages/SecurityPage';
import { firebaseBackupEnabled } from '../cloud/firebase-config';
import { SettingsPage } from './pages/SettingsPage';
import { HelpSupportPage } from './pages/HelpSupportPage';

// Job Circular Hub Pages
import { JobCircularPage } from '../jobs/dashboard/JobCircularPage';
import { JobSearchPage } from '../jobs/dashboard/JobSearchPage';
import { GovtOrganizationsPage } from '../jobs/dashboard/GovtOrganizationsPage';
import { OfficialJobPortalsPage } from '../jobs/dashboard/OfficialJobPortalsPage';
import { NotificationCenterPage } from '../jobs/dashboard/NotificationCenterPage';
import { ApplicationTracker } from '../jobs/dashboard/ApplicationTracker';
import { JobRepository } from '../jobs/database/job-repository';
import { JobNotificationRepository } from '../jobs/database/notification-repository';
import { ApplicationRepository } from '../jobs/database/application-repository';
import { NotificationScheduler } from '../jobs/notifications/notification-scheduler';
import { JobAlarmManager } from '../jobs/background/alarm-manager';
import { ApplicationTrackerRecord } from '../jobs/types/job.types';
import { DAY_MS } from '../jobs/services/deadline-parser';

import { UserProfile } from '../types/profile';
import { createEmptyProfile } from '../types/defaults';
import {
  getAllProfiles,
  getActiveProfile,
  setActiveProfileId,
  saveActiveProfile,
  saveAllProfiles,
  calculateProfileScore,
  getSecuritySettings,
  unlockVault,
  lockVault,
  recordActivity,
  checkAutoLock,
} from '../services/storage';
import { KeyManager } from '../security/key-manager';
import { MigrationManager } from '../database/migration-manager';

const VALID_TABS: DashboardTab[] = [
  'overview',
  'search',
  'circulars',
  'eligibility',
  'readiness',
  'calendar',
  'compare',
  'opportunities',
  'career_planner',
  'exam_center',
  'govt_orgs',
  'portals',
  'notifications',
  'tracker',
  'personal',
  'family',
  'address',
  'education',
  'additional',
  'experience',
  'documents',
  'cv_builder',
  'credentials',
  'autofill',
  'mappings',
  'history',
  'preferences',
  'security',
  ...(firebaseBackupEnabled ? ['backup' as const] : []),
  'settings',
  'help',
];

function parseInitialDashboardRoute(): { tab: DashboardTab; jobId: string | null } {
  try {
    const params = new URLSearchParams(window.location.search);
    const t = params.get('tab') as DashboardTab | null;
    const j = params.get('jobId');
    return {
      tab: t && VALID_TABS.includes(t) ? t : 'overview',
      jobId: j || null,
    };
  } catch {
    return { tab: 'overview', jobId: null };
  }
}

const DashboardContent: React.FC<{ signedBackIn?: boolean }> = ({ signedBackIn }) => {
  const { showOnboarding, setShowOnboarding, toast, showToast, language } = useApp();
  const initialRoute = parseInitialDashboardRoute();
  const [activeTab, setActiveTab] = useState<DashboardTab>(signedBackIn ? 'overview' : initialRoute.tab);
  const [loadingProfile, setLoadingProfile] = useState(true);
  const main = React.useRef<HTMLElement>(null);
  const focusField = React.useRef<string>();
  React.useLayoutEffect(() => {
    if (main.current) main.current.scrollTop = 0;
    if (focusField.current) {
      const field = document.getElementById(focusField.current);
      focusField.current = undefined;
      field?.focus({ preventScroll: true });
      field?.scrollIntoView?.({ block: 'center' });
    }
  }, [activeTab]);
  const [selectedJobId, setSelectedJobId] = useState<string | null>(initialRoute.jobId);
  const [pendingJobFilters, setPendingJobFilters] = useState<any>(null);
  const [unreadNotifCount, setUnreadNotifCount] = useState(0);
  const [closingSoonCount, setClosingSoonCount] = useState(0);
  const [trackerRecords, setTrackerRecords] = useState<ApplicationTrackerRecord[]>([]);
  const statsRequest = React.useRef(0);
  const [initialDefaultProfiles] = useState(() => [createEmptyProfile('My Job Profile')]);
  const [profiles, setProfiles] = useState<UserProfile[]>(initialDefaultProfiles);
  const [currentProfile, setCurrentProfile] = useState<UserProfile>(initialDefaultProfiles[0]);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [candidateChanged, setCandidateChanged] = useState(false);
  const dirty = React.useRef(false);
  dirty.current = hasUnsavedChanges;
  const [isSaving, setIsSaving] = useState(false);

  // Security Lock
  const [isLocked, setIsLocked] = useState(false);
  const [isVaultProtected, setIsVaultProtected] = useState(false);
  const [unlockPassword, setUnlockPassword] = useState('');
  const [unlockError, setUnlockError] = useState('');

  useEffect(() => {
    if (!isLocked && typeof __JOBFILL_FIREBASE_BACKUP_ENABLED__ !== 'undefined' && __JOBFILL_FIREBASE_BACKUP_ENABLED__) {
      return listenForFirebaseBackupChanges();
    }
  }, [isLocked]);

  const refreshJobHubStats = async () => {
    const request = ++statsRequest.current;
    try {
      const [unread, jobs, apps] = await Promise.all([
        JobNotificationRepository.getUnreadCount(),
        JobRepository.getAllJobs(),
        ApplicationRepository.getAll(),
      ]);
      const now = Date.now();
      const soon = jobs.filter(
        (j) =>
          j.deadlineVerified &&
          typeof j.deadlineAt === 'number' &&
          j.deadlineAt > now &&
          j.deadlineAt - now <= 7 * DAY_MS
      ).length;
      if (request !== statsRequest.current) return;
      setUnreadNotifCount(unread);
      setClosingSoonCount(soon);
      setTrackerRecords(apps);
    } catch {
      // safe fallback
    }
  };

  useEffect(() => {
    initApp();

    // Listen for navigation messages from desktop notifications or popup
    const msgListener = (msg: any) => {
      if (msg?.action === 'NAVIGATE_DASHBOARD_TAB' && msg?.payload?.tab) {
        if (VALID_TABS.includes(msg.payload.tab)) {
          setPendingJobFilters(null);
          setActiveTab(msg.payload.tab);
        }
        if (msg.payload.jobId) {
          setSelectedJobId(msg.payload.jobId);
        }
      }
    };
    if (typeof chrome !== 'undefined' && chrome.runtime?.onMessage) {
      chrome.runtime.onMessage.addListener(msgListener);
    }

    // Inactivity check every minute + instant check on tab focus/visibility return + throttled user activity tracking
    const engageLockState = () => {
      setIsLocked(true);
      const lockedProfile = createEmptyProfile('Vault Locked');
      setProfiles([lockedProfile]);
      setCurrentProfile(lockedProfile);
    };
    const checkLockNow = async () => {
      const locked = await checkAutoLock();
      if (locked) engageLockState();
    };
    const interval = setInterval(checkLockNow, 60000);
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        void checkLockNow();
      }
    };
    let lastActivityRecordedAt = 0;
    const onUserActivity = () => {
      const now = Date.now();
      if (now - lastActivityRecordedAt >= 15000) {
        lastActivityRecordedAt = now;
        recordActivity();
      }
    };
    window.addEventListener('focus', checkLockNow);
    window.addEventListener('pointerdown', onUserActivity, { passive: true });
    window.addEventListener('keydown', onUserActivity, { passive: true });
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      clearInterval(interval);
      window.removeEventListener('focus', checkLockNow);
      window.removeEventListener('pointerdown', onUserActivity);
      window.removeEventListener('keydown', onUserActivity);
      document.removeEventListener('visibilitychange', onVisibility);
      if (typeof chrome !== 'undefined' && chrome.runtime?.onMessage) {
        chrome.runtime.onMessage.removeListener(msgListener);
      }
    };
  }, []);

  const initApp = async () => {
    try {
      const sec = await getSecuritySettings();
      setIsVaultProtected(Boolean(sec.isPasswordProtected));
      if (sec.isPasswordProtected) {
        if (!KeyManager.isKeyActive()) {
          setIsLocked(true);
          return;
        }
      }
      const existingMig = await MigrationManager.getLatestReport();
      if (!existingMig) {
        await MigrationManager.runSafeMigration();
      }
      await refreshData();
    } catch (e: any) {
      const msg = String(e?.message || '');
      if (msg === 'VAULT_LOCKED' || msg.startsWith('VAULT_LOCKED:')) {
        setIsLocked(true);
      } else if (msg.startsWith('VAULT_')) {
        showToast(
          language === 'bn'
            ? '⚠️ এনক্রিপ্টেড ভল্টে সমস্যা হয়েছে। Security ট্যাব থেকে ব্যাকআপ পুনরুদ্ধার করুন।'
            : `⚠️ Encrypted Vault Error: ${msg}`
        );
      }
    } finally {
      setLoadingProfile(false);
    }
  };

  const handleManualLock = () => {
    lockVault();
    const lockedProfile = createEmptyProfile('Vault Locked');
    setProfiles([lockedProfile]);
    setCurrentProfile(lockedProfile);
    setHasUnsavedChanges(false);
    setUnlockPassword('');
    setUnlockError('');
    setIsLocked(true);
    showToast(language === 'bn' ? '🔒 ভল্ট নিরাপদভাবে লক করা হয়েছে!' : '🔒 Vault locked securely!');
  };

  const refreshData = async () => {
    const all = await getAllProfiles();
    setProfiles(all);
    const active = await getActiveProfile();
    setCurrentProfile(active);
    setHasUnsavedChanges(false);
  };

  const handleUnlock = async () => {
    setUnlockError('');
    const ok = await unlockVault(unlockPassword);
    if (ok) {
      setIsLocked(false);
      setUnlockPassword('');
      await refreshData();
      showToast(language === 'bn' ? '🔓 ভল্ট সফলভাবে আনলক হয়েছে!' : '🔓 Vault unlocked successfully!');
    } else {
      setUnlockError(language === 'bn' ? 'পাসওয়ার্ড ভুল হয়েছে! আবার চেষ্টা করুন।' : 'Incorrect password! Try again.');
    }
  };

  useEffect(() => {
    if (loadingProfile || isLocked) return;
    setCandidateChanged(false);
    setTrackerRecords([]);
    void refreshJobHubStats();
    if (typeof chrome === 'undefined' || !chrome.storage?.onChanged) return;
    const changed: Parameters<typeof chrome.storage.onChanged.addListener>[0] = (changes, area) => {
      const id = changes[activeCandidateKey]?.newValue;
      if (area !== 'local' || !id) return;
      if (id === currentProfile.id) {
        setCandidateChanged(false);
        void refreshJobHubStats();
        return;
      }
      // Pause actions for the old candidate until outstanding edits are resolved.
      statsRequest.current++;
      setTrackerRecords([]);
      setSelectedJobId(null);
      if (dirty.current) setCandidateChanged(true);
      else void refreshData();
    };
    chrome.storage.onChanged.addListener(changed);
    return () => chrome.storage.onChanged.removeListener(changed);
  }, [currentProfile.id, loadingProfile, isLocked]);

  const handleSelectProfile = async (id: string) => {
    if (hasUnsavedChanges) {
      const ok = confirm(
        language === 'bn'
          ? 'আপনার সাম্প্রতিক পরিবর্তনগুলো সেভ করা হয়নি। প্রোফাইল পরিবর্তন করবেন?'
          : 'You have unsaved changes. Discard and switch profile?'
      );
      if (!ok) return;
    }
    const found = profiles.find((p) => p.id === id);
    if (found) {
      setTrackerRecords([]);
      setSelectedJobId(null);
      await setActiveProfileId(found.id);
      setCurrentProfile(found);
      setHasUnsavedChanges(false);

      // Invalidate cached profile snapshots across extension contexts
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('jobfill_profile_updated', { detail: { profileId: found.id } }));
      }
      if (typeof chrome !== 'undefined' && chrome.runtime?.sendMessage) {
        chrome.runtime.sendMessage({ action: 'PROFILE_UPDATED', profileId: found.id }).catch(() => {});
      }
    }
  };

  const handleCreateProfile = async () => {
    if (isSaving) return;
    if (hasUnsavedChanges && !confirm(language === 'bn'
      ? 'বর্তমান প্রোফাইলের সেভ না করা পরিবর্তন বাদ দিয়ে নতুন প্রোফাইল তৈরি করবেন?'
      : 'Discard unsaved changes and create a new profile?')) return;
    const name = prompt(
      language === 'bn' ? 'নতুন প্রার্থীর প্রোফাইলের নাম লিখুন:' : 'Enter new profile name:',
      'Candidate Profile'
    );
    if (!name) return;

    const newProf = createEmptyProfile(name);
    const updated = [...await getAllProfiles(), newProf];
    await saveAllProfiles(updated);
    await setActiveProfileId(newProf.id);
    setProfiles(updated);
    setTrackerRecords([]);
    setSelectedJobId(null);
    setCurrentProfile(newProf);
    setHasUnsavedChanges(false);

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('jobfill_profile_updated', { detail: { profileId: newProf.id } }));
    }
    if (typeof chrome !== 'undefined' && chrome.runtime?.sendMessage) {
      chrome.runtime.sendMessage({ action: 'PROFILE_UPDATED', profileId: newProf.id }).catch(() => {});
    }

    showToast(language === 'bn' ? `✅ "${name}" প্রোফাইল তৈরি হয়েছে!` : `✅ "${name}" profile created!`);
  };

  const handleSave = async () => {
    setIsSaving(true);
    try {
      await saveActiveProfile(currentProfile);

      // Read back from persistent storage to verify transaction commit
      const verified = await getActiveProfile();
      setCurrentProfile(verified);
      const allUpdated = await getAllProfiles();
      setProfiles(allUpdated);
      setHasUnsavedChanges(false);

      // Invalidate cached profile snapshot across extension contexts
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('jobfill_profile_updated', { detail: { profileId: verified.id } }));
      }
      if (typeof chrome !== 'undefined' && chrome.runtime?.sendMessage) {
        chrome.runtime.sendMessage({ action: 'PROFILE_UPDATED', profileId: verified.id }).catch(() => {});
      }

      showToast(language === 'bn' ? '💾 সমস্ত তথ্য সফলভাবে সংরক্ষিত হয়েছে!' : '💾 All profile data saved securely!');
    } catch (err: any) {
      alert('Error saving data: ' + err.message);
    } finally {
      setIsSaving(false);
    }
  };

  // Updaters for profile sections
  const updatePersonal = (updated: any) => {
    setCurrentProfile((prev) => ({
      ...prev,
      personal: { ...prev.personal, ...updated },
    }));
    setHasUnsavedChanges(true);
  };

  const updateAddress = (updated: any) => {
    setCurrentProfile((prev) => ({
      ...prev,
      address: { ...prev.address, ...updated },
    }));
    setHasUnsavedChanges(true);
  };

  const updateSSC = (updated: any) => {
    setCurrentProfile((prev) => ({
      ...prev,
      ssc: { ...prev.ssc, ...updated },
    }));
    setHasUnsavedChanges(true);
  };

  const updateHSC = (updated: any) => {
    setCurrentProfile((prev) => ({
      ...prev,
      hsc: { ...prev.hsc, ...updated },
    }));
    setHasUnsavedChanges(true);
  };

  const updateGrad = (updated: any) => {
    setCurrentProfile((prev) => ({
      ...prev,
      graduation: { ...prev.graduation, ...updated },
    }));
    setHasUnsavedChanges(true);
  };

  const updateMasters = (updated: any) => {
    setCurrentProfile((prev) => ({
      ...prev,
      masters: { ...prev.masters, ...updated },
    }));
    setHasUnsavedChanges(true);
  };

  const score = calculateProfileScore(currentProfile);
  if (loadingProfile) return <p role="status" className="p-6">{language === 'bn' ? 'প্রোফাইল খুলছে…' : 'Loading your profile…'}</p>;

  if (isLocked) {
    return (
      <div className="min-h-screen bg-navy-950 flex items-center justify-center p-4">
        <div className="bg-white dark:bg-slate-900 rounded-2xl p-8 max-w-md w-full shadow-2xl border border-slate-200 dark:border-slate-800 text-center space-y-4">
          <div className="w-16 h-16 bg-petro-100 dark:bg-petro-950 text-petro-700 dark:text-petro-400 rounded-full flex items-center justify-center mx-auto text-2xl shadow-sm">
            🔒
          </div>
          <h2 className="text-xl font-black text-slate-800 dark:text-white">JobFill BD Vault Locked</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {language === 'bn'
              ? 'আপনার সংবেদনশীল তথ্য লোকাল এনক্রিপশনে সুরক্ষিত। প্রোফাইল আনলক করতে মাস্টার পাসওয়ার্ড দিন।'
              : 'Your sensitive data is locally encrypted. Enter your master password to unlock.'}
          </p>

          <div className="space-y-3 pt-2">
            <input
              type="password"
              placeholder="Enter Master Password"
              value={unlockPassword}
              onChange={(e) => setUnlockPassword(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleUnlock()}
              className="w-full text-center text-sm border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-white rounded-xl p-3 focus:border-petro-600 focus:ring-2 focus:ring-petro-500/30"
              autoFocus
            />

            {unlockError && <div className="text-xs text-rose-600 font-semibold">{unlockError}</div>}

            <button
              onClick={handleUnlock}
              className="w-full bg-petro-600 hover:bg-petro-700 text-white font-bold py-3 rounded-xl transition-all shadow-md shadow-petro-600/30 text-sm cursor-pointer"
            >
              {language === 'bn' ? 'ভল্ট আনলক করুন' : 'Unlock Profile Vault'}
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (candidateChanged && hasUnsavedChanges) {
    const bn = language === 'bn';
    return <main className="mx-auto mt-20 max-w-lg space-y-4 rounded-xl border bg-white p-6 text-slate-900 dark:bg-slate-900 dark:text-white">
      <h2 className="font-bold">{bn ? 'অন্য ট্যাবে প্রার্থী বদলেছে' : 'Candidate changed in another tab'}</h2>
      <p>{currentProfile.personal.applicantNameEn || currentProfile.profileName} · {bn ? 'পরিবর্তন সেভ করা হয়নি।' : 'You have unsaved changes.'}</p>
      <div className="flex flex-wrap gap-3 text-sm">
        <button disabled={isSaving} onClick={handleSave} className="rounded-lg bg-emerald-700 px-4 py-2 text-white">
          {bn ? 'সেভ করে এই প্রার্থীকে সক্রিয় রাখুন' : 'Save and keep this candidate active'}
        </button>
        <button disabled={isSaving} onClick={() => void refreshData()} className="rounded-lg border px-4 py-2">
          {bn ? 'পরিবর্তন বাদ দিয়ে প্রার্থী বদলান' : 'Discard changes and switch'}
        </button>
      </div>
    </main>;
  }

  return (
    <div className="flex h-screen bg-slate-50 dark:bg-slate-950 font-sans text-slate-900 dark:text-slate-100 overflow-hidden">
      {/* Sidebar Navigation */}
      <Sidebar
        activeTab={activeTab}
        onSelectTab={(tab) => {
          setPendingJobFilters(null);
          setActiveTab(tab);
          if (tab !== 'circulars' && tab !== 'search') setSelectedJobId(null);
          refreshJobHubStats();
        }}
        completionScore={score.percentage}
        unreadNotificationsCount={unreadNotifCount}
        closingSoonCount={closingSoonCount}
      />

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        <Header
          activeTab={activeTab}
          onNavigateTab={(tab) => {
            setPendingJobFilters(null);
            setActiveTab(tab);
            if (tab !== 'circulars' && tab !== 'search') setSelectedJobId(null);
            refreshJobHubStats();
          }}
          currentProfile={currentProfile}
          allProfiles={profiles}
          onSelectProfile={handleSelectProfile}
          onCreateProfile={handleCreateProfile}
          onSave={handleSave}
          hasUnsavedChanges={hasUnsavedChanges}
          isSaving={isSaving}
          isLocked={isLocked}
          isVaultProtected={isVaultProtected}
          onLockVault={handleManualLock}
        />

        <main key={currentProfile.id} ref={main} className="flex-1 overflow-y-auto p-6 max-w-5xl w-full mx-auto">
          {/* Overview */}
          {activeTab === 'overview' && (
            <OverviewPage key={currentProfile.id} unsaved={hasUnsavedChanges}
              profile={currentProfile}
              onNavigateTab={(tab: any, filterOptions?: any, focus?: string, jobId?: string) => {
                focusField.current = focus;
                const targetTab = tab === 'jobs' ? 'circulars' : tab;
                setActiveTab(targetTab);
                setPendingJobFilters(filterOptions ?? null);
                setSelectedJobId(jobId ?? null);
                refreshJobHubStats();
              }}
              onChangeProfile={(p) => {
                setCurrentProfile(p);
                setHasUnsavedChanges(true);
              }}
              showToast={showToast}
            />
          )}

          {/* Job Circular Hub */}
          {activeTab === 'search' && (
            <JobSearchPage
              initialSelectedJobId={selectedJobId}
              onDataChanged={refreshJobHubStats}
            />
          )}
          {activeTab === 'circulars' && (
            <JobCircularPage
              initialSelectedJobId={selectedJobId}
              initialFilters={pendingJobFilters || undefined}
              onNavigateNotifications={() => setActiveTab('notifications')}
              onNavigateTracker={() => setActiveTab('tracker')}
              onNavigateSettings={() => setActiveTab('settings')}
              onNavigatePortals={() => setActiveTab('portals')}
              onDataChanged={refreshJobHubStats}
            />
          )}
          {activeTab === 'eligibility' && (
            <EligibilityCheckerPage
              profile={currentProfile}
              onOpenJobCircular={(jobId) => {
                setSelectedJobId(jobId);
                setActiveTab('circulars');
              }}
            />
          )}
          {activeTab === 'readiness' && (
            <ApplicationReadinessPage
              initialJobId={selectedJobId}
              profile={currentProfile}
              onNavigateTab={setActiveTab}
            />
          )}
          {activeTab === 'calendar' && (
            <CareerCalendarPage profile={currentProfile} showToast={showToast} />
          )}
          {activeTab === 'compare' && (
            <JobComparisonPage
              onOpenJobCircular={(jobId) => {
                setSelectedJobId(jobId);
                setActiveTab('circulars');
              }}
            />
          )}
          {activeTab === 'opportunities' && (
            <OpportunitiesPage
              onOpenJobCircular={(jobId) => {
                setSelectedJobId(jobId);
                setActiveTab('circulars');
              }}
              showToast={showToast}
            />
          )}
          {activeTab === 'career_planner' && (
            <CareerPlannerPage
              profile={currentProfile}
              onNavigateTab={setActiveTab}
              showToast={showToast}
            />
          )}
          {activeTab === 'exam_center' && <ExamCenterPage showToast={showToast} />}
          {activeTab === 'govt_orgs' && (
            <GovtOrganizationsPage onDataChanged={refreshJobHubStats} />
          )}
          {activeTab === 'portals' && <OfficialJobPortalsPage />}
          {activeTab === 'notifications' && (
            <NotificationCenterPage
              language={language}
              onOpenJobDetails={(jobId) => {
                setSelectedJobId(jobId);
                setActiveTab('circulars');
              }}
              onOpenSettings={() => setActiveTab('settings')}
              onNotificationsChanged={refreshJobHubStats}
              showToast={showToast}
            />
          )}
          {activeTab === 'tracker' && (
            <UnassignedRecords profile={currentProfile} bn={language === 'bn'} refresh={refreshJobHubStats} />
          )}
          {activeTab === 'tracker' && (
            <ApplicationTracker
              records={trackerRecords.filter(record => !record.profileId || record.profileId === currentProfile.id)}
              language={language}
              onUpdateRecord={async (rec) => {
                await ApplicationRepository.upsert({ ...rec, profileId: currentProfile.id });
                await JobAlarmManager.scheduleFeePaymentReminder(rec);
                if (
                  [
                    'Applied',
                    'Payment Pending',
                    'Payment Completed',
                    'Admit Card Available',
                    'Exam Scheduled',
                    'Result Published',
                    'Rejected',
                    'Selected',
                  ].includes(rec.status)
                ) {
                  await NotificationScheduler.markJobAsApplied(rec.jobId, true);
                  await NotificationScheduler.runCycle();
                }
                await refreshJobHubStats();
                showToast(language === 'bn' ? '✅ আবেদন স্ট্যাটাস আপডেট হয়েছে' : '✅ Application tracker updated');
              }}
              onDeleteRecord={async (jobId) => {
                await ApplicationRepository.remove(jobId);
                await JobAlarmManager.clearFeePaymentReminder(jobId);
                await refreshJobHubStats();
                showToast(language === 'bn' ? 'ট্র্যাকার রেকর্ড সরানো হয়েছে' : 'Tracker record removed');
              }}
              onOpenJob={(jobId) => {
                setSelectedJobId(jobId);
                setActiveTab('circulars');
              }}
              onRefreshRecords={refreshJobHubStats}
            />
          )}

          {/* Profile Details */}
          {activeTab === 'personal' && (
            <PersonalInfoPage profile={currentProfile} onChange={updatePersonal} />
          )}
          {activeTab === 'family' && (
            <FamilyInfoPage profile={currentProfile} onChange={updatePersonal} />
          )}
          {activeTab === 'address' && (
            <AddressPage profile={currentProfile} onChange={updateAddress} />
          )}
          {activeTab === 'education' && (
            <EducationPage
              profile={currentProfile}
              onChangeSSC={updateSSC}
              onChangeHSC={updateHSC}
              onChangeGrad={updateGrad}
              onChangeMasters={updateMasters}
              onToggleGraduation={(has) => {
                setCurrentProfile((p) => ({ ...p, hasGraduation: has }));
                setHasUnsavedChanges(true);
              }}
              onToggleMasters={(has) => {
                setCurrentProfile((p) => ({ ...p, hasMasters: has }));
                setHasUnsavedChanges(true);
              }}
            />
          )}
          {activeTab === 'additional' && (
            <AdditionalQualPage
              profile={currentProfile}
              onChange={(quals) => {
                setCurrentProfile((p) => ({ ...p, additionalQualifications: quals }));
                setHasUnsavedChanges(true);
              }}
              onChangeCareerProfile={(careerProfile) => {
                setCurrentProfile((p) => ({ ...p, careerProfile }));
                setHasUnsavedChanges(true);
              }}
            />
          )}
          {activeTab === 'experience' && (
            <ExperiencePage
              profile={currentProfile}
              onChange={(jobs) => {
                setCurrentProfile((p) => ({ ...p, jobExperiences: jobs }));
                setHasUnsavedChanges(true);
              }}
              onToggleHasExperience={(has) => {
                setCurrentProfile((p) => ({ ...p, hasJobExperience: has }));
                setHasUnsavedChanges(true);
              }}
            />
          )}
          {activeTab === 'documents' && (
            <DocumentsPage
              profile={currentProfile}
              onChangeProfile={(p) => {
                setCurrentProfile(p);
                setHasUnsavedChanges(true);
              }}
              showToast={showToast}
            />
          )}
          {activeTab === 'cv_builder' && (
            <CvBuilderPage profile={currentProfile} initialJobId={selectedJobId} showToast={showToast} />
          )}
          {activeTab === 'credentials' && (
            <CredentialVaultPage showToast={showToast} />
          )}

          {/* Automation Engine */}
          {activeTab === 'autofill' && <SmartAutoFillPage />}
          {activeTab === 'mappings' && <SavedMappingsPage />}
          {activeTab === 'history' && (
            <ApplicationHistoryPage showToast={showToast} onNavigateTab={(tab) => setActiveTab(tab as any)} />
          )}

          {/* Preferences & System */}
          {activeTab === 'preferences' && (
            <PreferencesPage
              profile={currentProfile}
              onChangeSpecial={(s) => {
                setCurrentProfile((p) => ({ ...p, special: { ...p.special, ...s } }));
                setHasUnsavedChanges(true);
              }}
              onChangeReferences={(r) => {
                setCurrentProfile((p) => ({ ...p, references: r }));
                setHasUnsavedChanges(true);
              }}
            />
          )}
          {activeTab === 'backup' && firebaseBackupEnabled && (
            <CloudBackupSection
              onDataReset={refreshData}
              hasUnsavedChanges={hasUnsavedChanges}
              onSaveBeforeBackup={handleSave}
              onViewProfile={message => {
                if (message) showToast(message);
                localStorage.setItem('jobfill_onboarded', 'true');
                setShowOnboarding(false);
                setActiveTab('overview');
              }} />
          )}
          {activeTab === 'security' && (
            <SecurityPage
              showToast={showToast}
              hasUnsavedChanges={hasUnsavedChanges}
              onDataReset={refreshData}
              onLockVault={handleManualLock}
              onProtectionChanged={setIsVaultProtected}
            />
          )}
          {activeTab === 'settings' && (
            <SettingsPage showToast={showToast} onDataReset={refreshData} />
          )}
          {activeTab === 'help' && (
            <HelpSupportPage showToast={showToast} />
          )}
        </main>
      </div>

      {/* Onboarding Wizard Modal */}
      {showOnboarding && activeTab !== 'backup' && <OnboardingModal activeProfile={currentProfile}
        onSaved={refreshData} onRestore={firebaseBackupEnabled ? () => setActiveTab('backup') : undefined} />}

      {/* Floating Global Toast Notification */}
      {toast && (
        <div className="fixed bottom-6 right-6 z-50 bg-slate-900 text-white px-5 py-3 rounded-xl shadow-2xl flex items-center gap-2.5 text-xs font-bold border border-slate-700 animate-bounce">
          <span>🔔</span>
          <span>{toast}</span>
        </div>
      )}
    </div>
  );
};

const ProfileOwnerGate = firebaseBackupEnabled ? React.lazy(() => import('./components/ProfileOwnerGate')) : null;

export const DashboardApp: React.FC = () => {
  const content = (signedBackIn = false) => (
    <AppProvider loadProfiles={false}><DashboardContent signedBackIn={signedBackIn} /></AppProvider>
  );
  if (!ProfileOwnerGate) return content();
  return (
    <React.Suspense fallback={<p role="status" className="p-6">Loading JobFill BD…</p>}>
      <ProfileOwnerGate>{content}</ProfileOwnerGate>
    </React.Suspense>
  );
};
