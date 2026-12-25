import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import {
  AlertTriangle,
  ArrowRightLeft,
  CheckCircle2,
  CloudUpload,
  Clock,
  Download,
  Eye,
  EyeOff,
  FileCheck2,
  Link2,
  Lock,
  LogOut,
  Mail,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut,
} from 'firebase/auth/web-extension';
import type { User } from 'firebase/auth/web-extension';
import { firebaseAuth } from '../../cloud/firebase-client';
import {
  cancelHostedFirebaseAuth,
  linkFirebaseEmailPassword,
  linkFirebaseProvider,
  signInWithFirebasePhoneCode,
  signInWithFirebaseProvider,
  startFirebasePhoneVerification,
} from '../../cloud/firebase-auth-flow';
import {
  firebaseBackupStatusKey,
  firebaseFacebookEnabled,
  firebasePhoneSmsEnabled,
} from '../../cloud/firebase-config';
import {
  enableFirebaseFileBackup,
  enableFirebaseProfileBackup,
  hasSavedFirebaseProfiles,
  signOutOfProfileBackup,
  stopFirebaseProfileBackup,
  syncFirebaseBackupNow,
  verifyFirebaseProfileBackup,
} from '../../cloud/firebase-profile-backup';
import type { FirebaseBackupStatus } from '../../cloud/firebase-profile-backup';

const secondaryBtn =
  'inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 shadow-xs transition hover:bg-slate-50 hover:border-slate-400 disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer';
const inputClass =
  'w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20';

function GoogleLogo() {
  return (
    <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#EA4335"
        d="M12 10.2v3.9h5.5c-.2 1.3-1.5 3.9-5.5 3.9-3.3 0-6-2.7-6-6s2.7-6 6-6c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.7 3.4 14.6 2.5 12 2.5 6.8 2.5 2.5 6.8 2.5 12s4.3 9.5 9.5 9.5c5.5 0 9.1-3.8 9.1-9.2 0-.6-.1-1.1-.2-1.6H12z"
      />
      <path
        fill="#34A853"
        d="M3.6 7.4l3.2 2.3C7.7 7.6 9.7 6.2 12 6.2c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.7 3.4 14.6 2.5 12 2.5 8.3 2.5 5.1 4.6 3.6 7.4z"
      />
      <path
        fill="#FBBC05"
        d="M12 21.5c2.5 0 4.6-.8 6.1-2.3l-2.8-2.3c-.8.5-1.9.9-3.3.9-2.5 0-4.7-1.7-5.5-4.1l-3.2 2.5c1.5 3.1 4.8 5.3 8.7 5.3z"
      />
      <path
        fill="#4285F4"
        d="M21.1 12.3c0-.6-.1-1.1-.2-1.6H12v3.9h5.5c-.3 1.3-1.1 2.4-2.2 3.1l2.8 2.3c1.7-1.5 3-3.9 3-7.7z"
      />
    </svg>
  );
}

function FacebookLogo() {
  return (
    <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="currentColor"
        d="M22 12.06C22 6.5 17.52 2 12 2S2 6.5 2 12.06c0 5.02 3.66 9.18 8.44 9.94v-7.03H7.9v-2.91h2.54V9.84c0-2.52 1.49-3.91 3.78-3.91 1.1 0 2.24.2 2.24.2v2.47h-1.26c-1.24 0-1.63.78-1.63 1.57v1.89h2.78l-.44 2.91h-2.34V22C18.34 21.24 22 17.08 22 12.06z"
      />
    </svg>
  );
}

function failureMessage(error: unknown) {
  const code = (error as { code?: string } | null)?.code;
  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'ইমেইল বা পাসওয়ার্ড সঠিক নয়। আবার যাচাই করে চেষ্টা করুন।';
    case 'auth/invalid-email':
      return 'সঠিক Gmail বা ইমেইল ঠিকানা লিখুন।';
    case 'auth/email-already-in-use':
      return 'এই ইমেইলে আগেই অ্যাকাউন্ট আছে। Sign In ট্যাবে গিয়ে লগইন করুন অথবা Reset password চাপুন।';
    case 'auth/weak-password':
      return 'অন্তত ৬ অক্ষরের শক্তিশালী পাসওয়ার্ড দিন।';
    case 'auth/credential-already-in-use':
      return 'এই Google/Facebook অ্যাকাউন্টটি অন্য একটি JobFill BD অ্যাকাউন্টের সাথে যুক্ত আছে। সেই পদ্ধতি দিয়ে লগইন করুন।';
    case 'auth/provider-already-linked':
      return 'এই সাইন-ইন পদ্ধতিটি ইতিমধ্যেই আপনার অ্যাকাউন্টের সাথে যুক্ত আছে।';
    case 'auth/account-exists-with-different-credential':
      return 'একই ইমেইলে আগে অন্য পদ্ধতিতে (Google বা Email) অ্যাকাউন্ট খোলা আছে। আগে সেই পদ্ধতিতে Sign In করে অ্যাকাউন্ট লিংক করুন।';
    case 'auth/operation-not-allowed':
      return 'Firebase Console (chatapp-cad47) -> Authentication -> Sign-in method থেকে Facebook প্রোভাইডারটি Enable করতে হবে।';
    case 'auth/popup-blocked':
      return 'ব্রাউজার পপআপ ব্লক করেছে। পপআপ Allow করে আবার চেষ্টা করুন।';
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
      return 'লগইন সম্পন্ন করার আগেই পপআপ বন্ধ হয়েছে। আবার চেষ্টা করুন।';
    case 'auth/network-request-failed':
      return 'ইন্টারনেট সংযোগ পাওয়া যায়নি। নেটওয়ার্ক যাচাই করে আবার চেষ্টা করুন।';
    case 'auth/requires-recent-login':
      return 'নিরাপত্তার জন্য একবার Sign out করে পুনরায় লগইন করুন।';
    case 'auth/too-many-requests':
      return 'অনেকবার চেষ্টা করা হয়েছে। কয়েক মিনিট পর আবার চেষ্টা করুন।';
    case 'permission-denied':
      return 'Firebase অনুমতি দেয়নি। আপনার ইমেইল ভেরিফাই করা আছে কি না এবং Firestore rules যাচাই করুন।';
    case 'unavailable':
      return 'ক্লাউড ব্যাকআপ সার্ভিস সাময়িকভাবে পাওয়া যাচ্ছে না। পরে আবার চেষ্টা করুন।';
    default:
      return error instanceof Error ? error.message : 'Firebase অনুরোধটি সম্পন্ন করা যায়নি।';
  }
}

export default function FirebaseBackupPanel({
  onDataReset,
  hasUnsavedChanges,
  onSaveBeforeBackup,
  ownerLocked = false,
  onViewProfile,
}: {
  onDataReset: () => void | Promise<void>;
  hasUnsavedChanges?: boolean;
  onSaveBeforeBackup?: () => void | Promise<void>;
  ownerLocked?: boolean;
  onViewProfile?: (message?: string) => void;
}) {
  const [user, setUser] = useState<User | null>(null);
  const [ready, setReady] = useState(false);
  const [emailVerified, setEmailVerified] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [passphrase, setPassphrase] = useState('');
  const [showPassphrase, setShowPassphrase] = useState(false);
  const [includeFiles, setIncludeFiles] = useState(true);
  const [linkEmail, setLinkEmail] = useState('');
  const [linkPassword, setLinkPassword] = useState('');
  const [showLinkEmailForm, setShowLinkEmailForm] = useState(false);
  const [showSwitchAccount, setShowSwitchAccount] = useState(false);
  const [phoneVerificationId, setPhoneVerificationId] = useState('');
  const [phoneCode, setPhoneCode] = useState('');
  const [status, setStatus] = useState<FirebaseBackupStatus>();
  const [busyLabel, setBusyLabel] = useState<string>('');
  const [awaitingOAuth, setAwaitingOAuth] = useState(false);
  const [mode, setMode] = useState<'sign-in' | 'register'>('sign-in');
  const [message, setMessage] = useState('');
  const [remote, setRemote] = useState<'checking' | 'exists' | 'new' | 'offline'>('checking');

  const busy = Boolean(busyLabel);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(firebaseAuth, (current) => {
      setUser(current);
      setEmailVerified(current?.emailVerified === true);
      setReady(true);
      if (!current) setShowSwitchAccount(false);
    });
    const readStatus = async () => {
      const data = await chrome.storage.local.get(firebaseBackupStatusKey);
      setStatus(data[firebaseBackupStatusKey]);
    };
    void readStatus();
    const listener: Parameters<typeof chrome.storage.onChanged.addListener>[0] = (changes, area) => {
      if (area === 'local' && changes[firebaseBackupStatusKey]) void readStatus();
    };
    chrome.storage.onChanged.addListener(listener);
    return () => {
      unsubscribe();
      chrome.storage.onChanged.removeListener(listener);
      cancelHostedFirebaseAuth();
    };
  }, []);

  const run = async (action: () => Promise<void>, label = 'কাজ চলছে, একটু অপেক্ষা করুন…', isOAuth = false) => {
    setBusyLabel(label);
    setAwaitingOAuth(isOAuth);
    setMessage('');
    try {
      await action();
    } catch (error) {
      setMessage(failureMessage(error));
    } finally {
      setBusyLabel('');
      setAwaitingOAuth(false);
    }
  };

  const submitEmail = (event: FormEvent) => {
    event.preventDefault();
    void run(async () => {
      if (mode === 'register') {
        if (firebaseAuth.currentUser) {
          await signOutOfProfileBackup();
        }
        const result = await createUserWithEmailAndPassword(firebaseAuth, email.trim(), password);
        setPassword('');
        setShowSwitchAccount(false);
        await sendEmailVerification(result.user);
        setMessage('অ্যাকাউন্ট তৈরি হয়েছে! আপনার Gmail ইনবক্সে যাওয়া ভেরিফিকেশন লিংকে ক্লিক করে Check verification চাপুন।');
      } else {
        if (firebaseAuth.currentUser) {
          await signOutOfProfileBackup();
        }
        await signInWithEmailAndPassword(firebaseAuth, email.trim(), password);
        setShowSwitchAccount(false);
      }
      setPassword('');
    }, mode === 'register' ? 'ইমেইল অ্যাকাউন্ট তৈরি হচ্ছে…' : 'অ্যাকাউন্টে সাইন ইন হচ্ছে…');
  };

  const handleSocialAuth = (provider: 'google' | 'facebook') => {
    const label =
      provider === 'google'
        ? 'খোলা ট্যাবে Google দিয়ে সাইন ইন সম্পন্ন করুন…'
        : 'খোলা ট্যাবে Facebook দিয়ে সাইন ইন সম্পন্ন করুন…';
    void run(
      async () => {
        if (firebaseAuth.currentUser) {
          await signOutOfProfileBackup();
        }
        await signInWithFirebaseProvider(provider);
        setShowSwitchAccount(false);
      },
      label,
      true
    );
  };

  const linkedProviders = new Set((user?.providerData || []).map((p) => p.providerId));
  const hasGoogle = linkedProviders.has('google.com');
  const hasFacebook = linkedProviders.has('facebook.com');
  const hasPassword = linkedProviders.has('password');
  const needsVerification = hasPassword && !hasGoogle && !hasFacebook && !emailVerified;
  const accountStatus = status?.uid === user?.uid ? status : undefined;
  const isProtected = Boolean(accountStatus && !accountStatus.problem);

  const verify = async () => {
    const result = await verifyFirebaseProfileBackup();
    const files = result.files ? ` Verified ${result.files.documents} file(s) and ${result.files.cvs} saved CV(s).` : '';
    const size =
      result.payloadBytes >= 1048576
        ? (result.payloadBytes / 1048576).toFixed(2) + ' MiB'
        : Math.ceil(result.payloadBytes / 1024) + ' KiB';
    setMessage(
      `সফলভাবে যাচাই হয়েছে: ${result.total}টি প্রোফাইল (${result.filled}টি পূরণ করা)।${files} এনক্রিপ্ট করা ক্লাউড ডেটা ${size}।`
    );
  };

  useEffect(() => {
    if (!user || needsVerification || ownerLocked || accountStatus) return;
    let cancelled = false;
    setRemote('checking');
    void hasSavedFirebaseProfiles(user.uid).then(
      (found) => {
        if (!cancelled) setRemote(found ? 'exists' : 'new');
      },
      () => {
        if (!cancelled) setRemote('offline');
      }
    );
    return () => {
      cancelled = true;
    };
  }, [user, needsVerification, ownerLocked, accountStatus]);

  const downloadRecoveryCard = () => {
    if (!user) return;
    const providers = Array.from(linkedProviders).join(', ') || 'email';
    const content = [
      'JobFill BD — Cloud Backup Recovery Summary',
      '==========================================',
      `Account Email : ${user.email || '(not set)'}`,
      `Display Name  : ${user.displayName || '(not set)'}`,
      `Firebase UID  : ${user.uid}`,
      `Login Methods : ${providers}`,
      `Backup Status : ${accountStatus ? 'Active' : 'Pending'}`,
      `Last Synced   : ${accountStatus?.updatedAt ? new Date(accountStatus.updatedAt).toISOString() : 'N/A'}`,
      `Files Synced  : ${accountStatus?.files ? `${accountStatus.files.documents} doc(s), ${accountStatus.files.cvs} CV(s)` : 'Profiles only'}`,
      '',
      'Note: Your secret backup passphrase is NEVER saved in this file or on Firebase.',
      'After reinstalling JobFill BD, sign in with one of the Login Methods above and enter your passphrase to restore all profiles, photos, signatures, certificates, CVs, bookmarks & tracker data.',
    ].join('\n');
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `jobfill-bd-recovery-${user.uid.slice(0, 8)}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const problems = {
    conflict: 'অন্য ডিভাইসের একটি ব্যাকআপ নতুন। রিস্টোর করতে আপনার পাসফ্রেজ দিন।',
    locked: 'লোকাল ভল্ট আনলক করে আবার চেষ্টা করুন।',
    retry: 'ব্যাকআপ পেন্ডিং আছে। ইন্টারনেট পেলে স্বয়ংক্রিয়ভাবে সিঙ্ক হবে।',
    size: 'প্রোফাইল ব্যাকআপের সাইজ অনুমোদিত সীমা অতিক্রম করেছে।',
  };

  const authBox = (
    <div className="grid gap-5 lg:grid-cols-12">
      {/* Left: Social / Quick Auth */}
      <div className="lg:col-span-5 flex flex-col justify-between space-y-4 rounded-2xl border border-slate-200 bg-gradient-to-b from-slate-50 to-white p-5 shadow-xs">
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
              Quick Sign In / Sign Up
            </span>
            <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
              Instant
            </span>
          </div>
          <p className="text-xs text-slate-600 leading-relaxed">
            এক ক্লিকেই আপনার Google, Facebook বা অন্যান্য অ্যাকাউন্ট দিয়ে সাইন ইন / সাইন আপ করুন:
          </p>

          <button
            className="flex w-full items-center justify-center gap-2.5 rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm font-bold text-slate-800 shadow-xs transition hover:bg-slate-50 hover:border-slate-400 disabled:opacity-50 cursor-pointer"
            type="button"
            disabled={busy}
            onClick={() => handleSocialAuth('google')}
          >
            <GoogleLogo />
            <span>Continue with Google</span>
          </button>

          {firebaseFacebookEnabled && (
            <button
              className="flex w-full items-center justify-center gap-2.5 rounded-xl bg-[#1877F2] px-4 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-[#166FE5] disabled:opacity-50 cursor-pointer"
              type="button"
              disabled={busy}
              onClick={() => handleSocialAuth('facebook')}
            >
              <FacebookLogo />
              <span>Continue with Facebook</span>
            </button>
          )}

          {firebasePhoneSmsEnabled && (
            <button
              className={secondaryBtn + ' w-full py-2.5'}
              type="button"
              disabled={busy}
              onClick={() =>
                void run(
                  async () => {
                    setPhoneVerificationId(await startFirebasePhoneVerification());
                  },
                  'ফোন ভেরিফিকেশন পেজ খোলা হয়েছে…',
                  true
                )
              }
            >
              Continue with Phone SMS
            </button>
          )}

          {firebasePhoneSmsEnabled && phoneVerificationId && (
            <form
              className="flex gap-2 pt-1"
              onSubmit={(event) => {
                event.preventDefault();
                void run(async () => {
                  await signInWithFirebasePhoneCode(phoneVerificationId, phoneCode.trim());
                  setPhoneCode('');
                  setPhoneVerificationId('');
                  setShowSwitchAccount(false);
                }, 'SMS কোড যাচাই হচ্ছে…');
              }}
            >
              <input
                className={inputClass}
                aria-label="SMS verification code"
                inputMode="numeric"
                autoComplete="one-time-code"
                pattern="[0-9]{6}"
                placeholder="6-digit SMS code"
                required
                value={phoneCode}
                onChange={(event) => setPhoneCode(event.target.value)}
              />
              <button className={secondaryBtn} type="submit" disabled={busy}>
                Verify
              </button>
            </form>
          )}
        </div>

        <div className="rounded-xl border border-emerald-200/80 bg-emerald-50/70 p-3 text-[11px] text-emerald-900 space-y-1">
          <div className="font-bold flex items-center gap-1.5">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-700" />
            <span>Sign In করলে যা যা সেভ থাকবে:</span>
          </div>
          <p className="leading-relaxed text-emerald-800">
            সব প্রোফাইল, পাসপোর্ট ছবি, স্বাক্ষর, এনআইডি, সনদপত্র, সিভি, বুকমার্ক ও আবেদন ট্র্যাকার। আনইনস্টল হলেও সব তথ্য ফিরে পাবেন!
          </p>
        </div>
      </div>

      {/* Right: Email / Password Sign In & Sign Up */}
      <form
        className="lg:col-span-7 flex flex-col justify-between space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs"
        onSubmit={submitEmail}
      >
        <div className="space-y-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <div className="flex items-center gap-2">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700">
                {mode === 'register' ? <UserPlus className="h-4 w-4" /> : <Mail className="h-4 w-4" />}
              </div>
              <div>
                <h4 className="text-sm font-bold text-slate-900">
                  {mode === 'register' ? 'Create Account (Sign Up)' : 'Sign In with Gmail / Other Email'}
                </h4>
                <p className="text-[11px] text-slate-500">
                  {mode === 'register'
                    ? 'নতুন অ্যাকাউন্ট তৈরি করে আপনার ডেটা সুরক্ষিত রাখুন'
                    : 'আগের Gmail / ইমেইল দিয়ে লগইন করে তথ্য ফিরিয়ে আনুন'}
                </p>
              </div>
            </div>

            <div className="inline-flex rounded-xl bg-slate-100 p-1 text-xs font-bold">
              <button
                type="button"
                className={`rounded-lg px-3 py-1.5 transition cursor-pointer ${
                  mode === 'sign-in' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500 hover:text-slate-800'
                }`}
                onClick={() => setMode('sign-in')}
              >
                Sign In
              </button>
              <button
                type="button"
                className={`rounded-lg px-3 py-1.5 transition cursor-pointer ${
                  mode === 'register' ? 'bg-white text-emerald-800 shadow-xs' : 'text-slate-500 hover:text-slate-800'
                }`}
                onClick={() => setMode('register')}
              >
                Sign Up
              </button>
            </div>
          </div>

          <div className="grid gap-3">
            <label className="block text-xs font-semibold text-slate-700">
              Gmail বা যেকোনো ইমেইল (Email Address)
              <input
                className={inputClass + ' mt-1.5'}
                type="email"
                autoComplete="email"
                placeholder="example@gmail.com"
                required
                value={email}
                onChange={(event) => setEmail(event.target.value)}
              />
            </label>
            <label className="block text-xs font-semibold text-slate-700">
              পাসওয়ার্ড (Password)
              <input
                className={inputClass + ' mt-1.5'}
                type="password"
                autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
                placeholder="কমপক্ষে ৬ অক্ষরের পাসওয়ার্ড দিন"
                required
                value={password}
                onChange={(event) => setPassword(event.target.value)}
              />
            </label>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
          <div className="flex flex-wrap gap-2">
            <button
              className="inline-flex items-center gap-2 rounded-xl bg-emerald-700 px-5 py-2.5 text-xs font-bold text-white shadow-sm transition hover:bg-emerald-800 disabled:opacity-50 cursor-pointer"
              type="submit"
              disabled={busy}
            >
              {mode === 'sign-in' ? 'Sign in with Email' : 'Create Email Account'}
            </button>
            {mode === 'sign-in' && (
              <button
                className={secondaryBtn}
                type="button"
                disabled={busy || !email.trim()}
                onClick={() =>
                  void run(async () => {
                    await sendPasswordResetEmail(firebaseAuth, email.trim());
                    setMessage('পাসওয়ার্ড রিসেট লিংক পাঠানো হয়েছে (যদি এই ইমেইলে অ্যাকাউন্ট থাকে)।');
                  }, 'পাসওয়ার্ড রিসেট ইমেইল পাঠানো হচ্ছে…')
                }
              >
                Reset password
              </button>
            )}
          </div>
          {showSwitchAccount && user && (
            <button
              type="button"
              className="text-xs font-semibold text-slate-500 hover:text-slate-800 cursor-pointer"
              onClick={() => setShowSwitchAccount(false)}
            >
              Close
            </button>
          )}
        </div>
      </form>
    </div>
  );

  const initials = (user?.displayName || user?.email || 'JB').trim().slice(0, 2).toUpperCase();

  return (
    <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white text-slate-900 shadow-sm">
      {/* Top Hero Header */}
      <div
        className={`px-6 py-5 border-b ${
          isProtected
            ? 'bg-gradient-to-r from-emerald-900 via-emerald-800 to-teal-800 text-white border-emerald-700'
            : 'bg-gradient-to-r from-slate-900 via-slate-800 to-emerald-950 text-white border-slate-800'
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-white/15 backdrop-blur-xs">
              <CloudUpload className="h-6 w-6 text-emerald-200" />
            </div>
            <div>
              <h3 className="text-lg font-extrabold tracking-tight text-white">
                JobFill BD Account &amp; Cloud Sync
              </h3>
              <p className="text-xs text-emerald-100/90">
                Google, Facebook বা Gmail দিয়ে Sign In / Sign Up করে আপনার সব তথ্য চিরস্থায়ীভাবে নিরাপদ রাখুন
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {isProtected ? (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-400/20 border border-emerald-300/40 px-3.5 py-1.5 text-xs font-bold text-emerald-100">
                <CheckCircle2 className="h-4 w-4 text-emerald-300" />
                Cloud Backup Active
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-400/20 border border-amber-300/40 px-3.5 py-1.5 text-xs font-bold text-amber-100">
                <ShieldAlert className="h-4 w-4 text-amber-300" />
                {user ? 'Backup Not Activated' : 'Not Signed In'}
              </span>
            )}
          </div>
        </div>
      </div>

      <div className="p-6 space-y-5">
        {/* Explicit Uninstall Data Loss Warning Banner when NOT protected */}
        {!ownerLocked && !isProtected && (
          <div className="flex items-start gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-amber-950 shadow-xs">
            <AlertTriangle className="h-5 w-5 shrink-0 text-amber-600 mt-0.5" />
            <div className="space-y-1 text-xs leading-relaxed">
              <div className="font-extrabold text-amber-900 text-sm">
                সতর্কতা: Sign In ও Cloud Backup চালু না করলে আনইনস্টল হলে সব ডেটা হারিয়ে যাবে!
              </div>
              <p>
                এখন আপনার তথ্য কেবল এই ব্রাউজারে লোকাল হিসেবে আছে। কোনো কারণে এক্সটেনশন <strong>Uninstall</strong> করলে, ব্রাউজার রিসেট হলে বা নতুন পিসিতে গেলে সব প্রোফাইল, ছবি, স্বাক্ষর ও সিভি মুছে যাবে। নিচ থেকে <strong>Google / Facebook / Gmail</strong> দিয়ে Sign In বা Sign Up করে ব্যাকআপ চালু করলে সব তথ্য নিরাপদ থাকবে এবং পুনরায় লগইন করলেই ফিরে আসবে।
              </p>
            </div>
          </div>
        )}

        {/* Active Protection Banner when synced */}
        {!ownerLocked && isProtected && (
          <div className="flex items-start gap-3 rounded-2xl border border-emerald-200 bg-emerald-50/80 p-4 text-emerald-950">
            <ShieldCheck className="h-5 w-5 shrink-0 text-emerald-700 mt-0.5" />
            <div className="text-xs leading-relaxed">
              <span className="font-bold text-emerald-900">আপনার ডেটা ক্লাউডে নিরাপদে সেভ করা হচ্ছে:</span> কোনো কারণে এক্সটেনশন আনইনস্টল হয়ে গেলেও এই একই অ্যাকাউন্টে (Google / Facebook / Gmail) পুনরায় Sign In করে পাসফ্রেজ দিলে আপনার সব প্রোফাইল, ছবি, স্বাক্ষর, সনদ, সিভি, বুকমার্ক ও আবেদন ট্র্যাকার সাথে সাথে ফিরে আসবে।
            </div>
          </div>
        )}

        {!ready && (
          <p role="status" className="text-sm text-slate-600">
            Checking your sign-in…
          </p>
        )}

        {/* Signed out: Full Sign In / Sign Up UI */}
        {ready && !user && authBox}

        {/* Owner Locked Warning */}
        {ownerLocked && user && (
          <div className="space-y-3 rounded-2xl border border-amber-200 bg-amber-50 p-4">
            <p role="alert" className="text-sm font-medium text-amber-900">
              এই অ্যাকাউন্টটি এই ব্রাউজারের সেভ করা প্রোফাইল খুলতে পারবে না। প্রোফাইলের মালিকের অ্যাকাউন্ট দিয়ে Sign In করুন অথবা নতুন Chrome প্রোফাইল ব্যবহার করুন।
            </p>
            <button
              className={secondaryBtn}
              disabled={busy}
              onClick={() => void run(() => signOut(firebaseAuth), 'অ্যাকাউন্ট পরিবর্তন করা হচ্ছে…')}
            >
              Use another account
            </button>
          </div>
        )}

        {/* Signed In Account Console */}
        {!ownerLocked && user && (
          <div className="space-y-5">
            {/* Account Profile Card */}
            <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-slate-50/80 p-4">
              <div className="flex items-center gap-3.5 min-w-0">
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-emerald-600 to-teal-700 text-sm font-black text-white shadow-sm">
                  {initials}
                </div>
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="truncate text-sm font-bold text-slate-900">
                      Signed in as {user.email || user.displayName || 'your account'}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                    <span className="text-slate-500 font-medium">Linked login:</span>
                    {hasGoogle && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 font-bold text-emerald-800">
                        Google ✓
                      </span>
                    )}
                    {hasFacebook && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-blue-100 px-2.5 py-0.5 font-bold text-blue-800">
                        Facebook ✓
                      </span>
                    )}
                    {hasPassword && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-slate-200 px-2.5 py-0.5 font-bold text-slate-800">
                        Email {emailVerified ? '✓' : '(Unverified)'}
                      </span>
                    )}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {!needsVerification && onViewProfile && (accountStatus || remote === 'new') && (
                  <button
                    className={secondaryBtn}
                    type="button"
                    disabled={busy}
                    onClick={() => onViewProfile()}
                  >
                    আমার প্রোফাইল দেখুন · View profile
                  </button>
                )}
                <button
                  className={secondaryBtn}
                  type="button"
                  disabled={busy}
                  onClick={() => setShowSwitchAccount((v) => !v)}
                >
                  <ArrowRightLeft className="h-3.5 w-3.5 text-slate-600" />
                  <span>{showSwitchAccount ? 'Hide Sign In / Sign Up' : 'Switch / Sign Up Account'}</span>
                </button>
              </div>
            </div>

            {/* Optional Expandable Switch Account / Sign Up Panel */}
            {showSwitchAccount && (
              <div className="space-y-2 rounded-2xl border border-emerald-200 bg-emerald-50/30 p-4">
                <div className="text-xs font-bold text-slate-700">
                  অন্য Google, Facebook বা Gmail অ্যাকাউন্টে Sign In / Sign Up করুন:
                </div>
                {authBox}
              </div>
            )}

            {/* 3-Column Metrics Strip when backup is active */}
            {accountStatus && (
              <div className="grid gap-3 sm:grid-cols-3">
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-3.5">
                  <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-emerald-700">
                    <Lock className="h-3.5 w-3.5" />
                    <span>Sync Status</span>
                  </div>
                  <div className="mt-1 text-xs font-extrabold text-slate-900">
                    {accountStatus.problem ? problems[accountStatus.problem] : 'Automatic backup enabled'}
                  </div>
                </div>

                <div className="rounded-xl border border-slate-200 bg-white p-3.5">
                  <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    <FileCheck2 className="h-3.5 w-3.5 text-emerald-700" />
                    <span>Encrypted Files &amp; CVs</span>
                  </div>
                  <div className="mt-1 text-xs font-extrabold text-slate-900">
                    {accountStatus.files
                      ? `${accountStatus.files.documents} file(s) · ${accountStatus.files.cvs} saved CV(s)`
                      : 'Profiles only (files not yet enabled)'}
                  </div>
                </div>

                <div className="rounded-xl border border-slate-200 bg-white p-3.5">
                  <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    <Clock className="h-3.5 w-3.5 text-emerald-700" />
                    <span>Last Backup</span>
                  </div>
                  <div className="mt-1 text-xs font-extrabold text-slate-900">
                    {accountStatus.updatedAt ? new Date(accountStatus.updatedAt).toLocaleString() : 'Just synced'}
                  </div>
                </div>
              </div>
            )}

            {/* Email Verification Gate or Backup Activation / Controls */}
            {needsVerification ? (
              <div className="space-y-2.5 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-950">
                <p className="font-bold">
                  ব্যাকআপ চালু বা পুনরুদ্ধার করতে আপনার ইমেইল ভেরিফাই করুন। (Verify your email to use cloud backup.)
                </p>
                <div className="flex flex-wrap gap-2">
                  <button
                    className={secondaryBtn}
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      void run(async () => {
                        await sendEmailVerification(user);
                        setMessage('Verification email sent.');
                      }, 'ভেরিফিকেশন ইমেইল পাঠানো হচ্ছে…')
                    }
                  >
                    Send verification email
                  </button>
                  <button
                    className="rounded-xl bg-amber-700 px-4 py-2 text-xs font-bold text-white hover:bg-amber-800 disabled:opacity-50 cursor-pointer"
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      void run(async () => {
                        await user.reload();
                        await user.getIdToken(true);
                        setEmailVerified(user.emailVerified);
                        if (!user.emailVerified) setMessage('আপনার ইনবক্সে যাওয়া লিংকটি আগে ওপেন করে ভেরিফাই করুন।');
                      }, 'ইমেইল ভেরিফিকেশন যাচাই হচ্ছে…')
                    }
                  >
                    Check verification
                  </button>
                </div>
              </div>
            ) : (
              <form
                className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4"
                onSubmit={(event) => {
                  event.preventDefault();
                  if (hasUnsavedChanges) return;
                  void run(async () => {
                    const result = await enableFirebaseProfileBackup(passphrase, includeFiles);
                    setMessage(result);
                    setPassphrase('');
                    await onDataReset();
                    onViewProfile?.(result);
                  }, 'প্রোফাইল ও ফাইল এনক্রিপ্ট করে সিঙ্ক করা হচ্ছে…');
                }}
              >
                {!accountStatus && remote === 'exists' && (
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 text-sm font-semibold text-emerald-900">
                    আগের ব্যাকআপ পাওয়া গেছে! নিচে আপনার আগের পাসফ্রেজ দিলেই সব প্রোফাইল, ছবি, স্বাক্ষর, সনদ, সিভি ও আবেদন ট্র্যাকার ফিরে আসবে।
                  </div>
                )}
                {!accountStatus && remote === 'new' && (
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs text-slate-700 leading-relaxed">
                    <strong>শেষ ধাপ:</strong> অটো-ব্যাকআপ চালু করতে নিচে একটি ১২+ অক্ষরের গোপন পাসফ্রেজ দিন। ভবিষ্যতে আনইনস্টল হলে এই অ্যাকাউন্ট + পাসফ্রেজ দিয়েই সব তথ্য ফিরে পাবেন।
                  </div>
                )}
                {!accountStatus && remote === 'offline' && (
                  <p role="alert" className="text-sm font-medium text-amber-800">
                    আগের ব্যাকআপ যাচাই করা যায়নি। ইন্টারনেট সংযোগ পরীক্ষা করে আবার চেষ্টা করুন।
                  </p>
                )}

                {!accountStatus && remote === 'new' && (
                  <label className="flex items-center gap-2.5 rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-xs font-semibold text-slate-800 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={includeFiles}
                      onChange={(e) => setIncludeFiles(e.target.checked)}
                      className="h-4 w-4 rounded accent-emerald-700"
                    />
                    <span>
                      Include encrypted photos, signatures, certificates &amp; CVs (প্রস্তাবিত — আনইনস্টল হলেও ফাইল ফিরবে)
                    </span>
                  </label>
                )}

                {(!accountStatus || accountStatus.problem) && (
                  <div className="max-w-lg space-y-1.5">
                    <label className="block text-xs font-bold text-slate-800">
                      Backup passphrase (কমপক্ষে ১২ অক্ষর)
                      <div className="relative mt-1.5">
                        <input
                          className={inputClass + ' pr-10'}
                          type={showPassphrase ? 'text' : 'password'}
                          autoComplete="off"
                          minLength={12}
                          required
                          placeholder="কমপক্ষে ১২ অক্ষরের একটি শক্তিশালী পাসফ্রেজ লিখুন"
                          value={passphrase}
                          onChange={(event) => setPassphrase(event.target.value)}
                        />
                        <button
                          type="button"
                          aria-label={showPassphrase ? 'Hide passphrase' : 'Show passphrase'}
                          onClick={() => setShowPassphrase((v) => !v)}
                          className="absolute right-3 top-2.5 text-slate-400 hover:text-slate-700 cursor-pointer"
                        >
                          {showPassphrase ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                        </button>
                      </div>
                    </label>
                    <p className="text-[11px] text-slate-500">
                      পাসফ্রেজ অন্তত ১২ অক্ষরের হতে হবে। এটি Firebase-এ পাঠানো হয় না। হারিয়ে ফেললে আগের ব্যাকআপ খোলা যাবে না।
                    </p>
                  </div>
                )}

                {hasUnsavedChanges && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                    <span className="font-medium">ব্যাকআপ বা রিস্টোর করার আগে আপনার লোকাল পরিবর্তনগুলো সেভ করুন।</span>
                    {onSaveBeforeBackup && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          void run(async () => {
                            await onSaveBeforeBackup();
                          }, 'লোকাল পরিবর্তন সেভ হচ্ছে…')
                        }
                        className="rounded-lg bg-amber-700 px-3.5 py-1.5 font-bold text-white hover:bg-amber-800 cursor-pointer"
                      >
                        Save Changes Now
                      </button>
                    )}
                  </div>
                )}

                {/* Primary & Backup Controls */}
                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <div className="flex flex-wrap gap-2">
                    {(!accountStatus || accountStatus.problem) && (
                      <button
                        className="inline-flex items-center gap-2 rounded-xl bg-emerald-700 px-5 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-emerald-800 disabled:opacity-50 cursor-pointer"
                        disabled={busy || hasUnsavedChanges || passphrase.trim().length < 12}
                        type="submit"
                      >
                        <CloudUpload className="h-4 w-4" />
                        <span>
                          {remote === 'exists' || accountStatus
                            ? 'Restore my profiles'
                            : 'Restore or enable automatic backup'}
                        </span>
                      </button>
                    )}
                    {accountStatus && !accountStatus.problem && (
                      <button
                        className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-emerald-800 disabled:opacity-50 cursor-pointer"
                        disabled={busy || hasUnsavedChanges}
                        type="button"
                        onClick={() =>
                          void run(async () => {
                            await syncFirebaseBackupNow();
                            await verify();
                          }, 'ক্লাউডে ডেটা সিঙ্ক ও যাচাই করা হচ্ছে…')
                        }
                      >
                        <RefreshCw className="h-3.5 w-3.5" />
                        <span>Sync Now</span>
                      </button>
                    )}
                    {accountStatus && !accountStatus.files && !accountStatus.problem && (
                      <button
                        className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2 text-xs font-bold text-white disabled:opacity-50 cursor-pointer"
                        disabled={busy || hasUnsavedChanges}
                        type="button"
                        onClick={() =>
                          void run(async () => {
                            await enableFirebaseFileBackup();
                            await verify();
                          }, 'ফাইল ও সিভি এনক্রিপ্ট করে আপলোড হচ্ছে…')
                        }
                      >
                        Back up files &amp; CVs
                      </button>
                    )}
                    {accountStatus && (
                      <button
                        className={secondaryBtn}
                        disabled={busy || hasUnsavedChanges}
                        type="button"
                        onClick={() => void run(verify, 'ক্লাউড ব্যাকআপ যাচাই হচ্ছে…')}
                      >
                        <ShieldCheck className="h-3.5 w-3.5 text-emerald-700" />
                        <span>Check backup</span>
                      </button>
                    )}
                    <button
                      className={secondaryBtn}
                      disabled={busy}
                      type="button"
                      onClick={downloadRecoveryCard}
                    >
                      <Download className="h-3.5 w-3.5 text-slate-600" />
                      <span>Save Recovery Info</span>
                    </button>
                  </div>
                </div>
              </form>
            )}

            {/* Link Extra Providers + Sign Out / Delete */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-slate-50/60 p-4">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-bold text-slate-600 mr-1">লিংক করুন (একই ডেটা পেতে):</span>
                {!hasGoogle && (
                  <button
                    className={secondaryBtn}
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      void run(
                        async () => {
                          await linkFirebaseProvider('google');
                          setMessage('Google অ্যাকাউন্ট সফলভাবে যুক্ত হয়েছে!');
                        },
                        'খোলা ট্যাবে Google অ্যাকাউন্ট লিংক সম্পন্ন করুন…',
                        true
                      )
                    }
                  >
                    <GoogleLogo />
                    <span>Link Google</span>
                  </button>
                )}
                {firebaseFacebookEnabled && !hasFacebook && (
                  <button
                    className={secondaryBtn}
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      void run(
                        async () => {
                          await linkFirebaseProvider('facebook');
                          setMessage('Facebook অ্যাকাউন্ট সফলভাবে যুক্ত হয়েছে!');
                        },
                        'খোলা ট্যাবে Facebook অ্যাকাউন্ট লিংক সম্পন্ন করুন…',
                        true
                      )
                    }
                  >
                    <Link2 className="h-3.5 w-3.5 text-[#1877F2]" />
                    <span>Link Facebook</span>
                  </button>
                )}
                {!hasPassword && (
                  <button
                    className={secondaryBtn}
                    type="button"
                    disabled={busy}
                    onClick={() => setShowLinkEmailForm((v) => !v)}
                  >
                    <Mail className="h-3.5 w-3.5 text-slate-600" />
                    <span>Link Gmail/Password</span>
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  className={secondaryBtn}
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    void run(async () => {
                      await signOutOfProfileBackup();
                      setEmail('');
                      setPassword('');
                      setPassphrase('');
                    }, 'সাইন আউট করা হচ্ছে…')
                  }
                >
                  <LogOut className="h-3.5 w-3.5 text-slate-600" />
                  <span>Sign out</span>
                </button>
                {!needsVerification && (
                  <button
                    className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-white px-3.5 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-50 cursor-pointer"
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      if (
                        window.confirm(
                          'Delete the cloud profile backup for this account? A local profile is still available on this device.'
                        )
                      ) {
                        void run(async () => {
                          await stopFirebaseProfileBackup(true);
                          setMessage('Cloud backup deleted.');
                        }, 'ক্লাউড ব্যাকআপ মুছে ফেলা হচ্ছে…');
                      }
                    }}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>Delete cloud backup</span>
                  </button>
                )}
              </div>
            </div>

            {showLinkEmailForm && !hasPassword && (
              <form
                className="flex flex-wrap items-end gap-2.5 rounded-2xl border border-slate-200 bg-slate-50 p-4"
                onSubmit={(e) => {
                  e.preventDefault();
                  void run(async () => {
                    const res = await linkFirebaseEmailPassword(linkEmail, linkPassword);
                    await sendEmailVerification(res.user);
                    setLinkEmail('');
                    setLinkPassword('');
                    setShowLinkEmailForm(false);
                    setMessage('Email লগইন যুক্ত হয়েছে এবং ভেরিফিকেশন ইমেইল পাঠানো হয়েছে।');
                  }, 'Email লগইন যুক্ত হচ্ছে…');
                }}
              >
                <label className="flex-1 min-w-[180px] text-xs font-semibold">
                  Email
                  <input
                    className={inputClass + ' mt-1'}
                    type="email"
                    required
                    value={linkEmail}
                    onChange={(e) => setLinkEmail(e.target.value)}
                  />
                </label>
                <label className="flex-1 min-w-[160px] text-xs font-semibold">
                  Password (min 6)
                  <input
                    className={inputClass + ' mt-1'}
                    type="password"
                    minLength={6}
                    required
                    value={linkPassword}
                    onChange={(e) => setLinkPassword(e.target.value)}
                  />
                </label>
                <button className={secondaryBtn} type="submit" disabled={busy}>
                  Save Email Login
                </button>
              </form>
            )}
          </div>
        )}

        {/* Active Progress Bar with Cancel Option for OAuth */}
        {busy && (
          <div
            role="status"
            className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-semibold text-emerald-900"
          >
            <div className="flex items-center gap-2">
              <RefreshCw className="h-4 w-4 animate-spin text-emerald-700" />
              <span>{busyLabel}</span>
            </div>
            {awaitingOAuth && (
              <button
                type="button"
                onClick={() => cancelHostedFirebaseAuth()}
                className="inline-flex items-center gap-1 rounded-lg border border-emerald-300 bg-white px-2.5 py-1 text-[11px] font-bold text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <X className="h-3 w-3" />
                <span>Cancel</span>
              </button>
            )}
          </div>
        )}

        {message && (
          <p role="status" className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-xs font-semibold text-slate-800">
            {message}
          </p>
        )}

        {/* Free Firebase Spark-Plan Services Overview */}
        <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 text-[11px] text-slate-600 space-y-2.5">
          <div className="flex items-center gap-1.5 font-bold text-slate-800">
            <Sparkles className="h-3.5 w-3.5 text-emerald-700" />
            <span>Active Free Firebase Services (Spark Plan · কোনো মাসিক খরচ নেই)</span>
          </div>
          <div className="grid gap-2.5 sm:grid-cols-3">
            <div className="rounded-xl bg-white p-3 border border-slate-200/80 shadow-2xs">
              <div className="font-bold text-slate-800 flex items-center gap-1.5 mb-0.5">
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
                <span>Authentication</span>
              </div>
              <div>Google, Facebook ও Gmail/Email Sign In / Sign Up + Account Linking</div>
            </div>
            <div className="rounded-xl bg-white p-3 border border-slate-200/80 shadow-2xs">
              <div className="font-bold text-slate-800 flex items-center gap-1.5 mb-0.5">
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
                <span>Cloud Firestore (Free Tier)</span>
              </div>
              <div>AES-GCM প্রোফাইল, ছবি/স্বাক্ষর/সিভি, বুকমার্ক ও ট্র্যাকার সিঙ্ক</div>
            </div>
            <div className="rounded-xl bg-white p-3 border border-slate-200/80 shadow-2xs">
              <div className="font-bold text-slate-800 flex items-center gap-1.5 mb-0.5">
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
                <span>Firebase Hosting</span>
              </div>
              <div>নিরাপদ OAuth পপআপ ব্রিজ (jobfill-bd-auth-cad47.web.app)</div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
