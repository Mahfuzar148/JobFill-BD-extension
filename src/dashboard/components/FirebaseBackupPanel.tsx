import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { CloudUpload } from 'lucide-react';
import {
  createUserWithEmailAndPassword, onAuthStateChanged, sendEmailVerification, sendPasswordResetEmail,
  signInWithEmailAndPassword, signOut,
} from 'firebase/auth/web-extension';
import type { User } from 'firebase/auth/web-extension';
import { firebaseAuth } from '../../cloud/firebase-client';
import { signInWithFirebasePhoneCode, signInWithFirebaseProvider, startFirebasePhoneVerification } from '../../cloud/firebase-auth-flow';
import { firebaseBackupStatusKey, firebaseFacebookEnabled, firebasePhoneSmsEnabled } from '../../cloud/firebase-config';
import { enableFirebaseFileBackup, enableFirebaseProfileBackup, hasSavedFirebaseProfiles, signOutOfProfileBackup, stopFirebaseProfileBackup, verifyFirebaseProfileBackup } from '../../cloud/firebase-profile-backup';
import type { FirebaseBackupStatus } from '../../cloud/firebase-profile-backup';

const buttonClass = 'rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50';
const inputClass = 'w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900';

function failureMessage(error: unknown) {
  const code = (error as { code?: string } | null)?.code;
  switch (code) {
    case 'auth/invalid-credential': return 'Check your email and password and try again.';
    case 'auth/email-already-in-use': return 'An account already uses this email. Sign in or reset its password.';
    case 'auth/weak-password': return 'Choose a stronger password.';
    case 'auth/credential-already-in-use': return 'This provider already belongs to a different account. Sign in using the method linked to your backup.';
    case 'auth/too-many-requests': return 'Too many attempts. Wait a few minutes and try again.';
    case 'permission-denied': return 'Firebase denied access. Check your account verification and the Firestore rules.';
    case 'unavailable': return 'The cloud backup service is temporarily unavailable. Try again when connected.';
    default: return error instanceof Error ? error.message : 'The Firebase request could not be completed.';
  }
}

export default function FirebaseBackupPanel({ onDataReset, hasUnsavedChanges, ownerLocked = false, onViewProfile }: {
  onDataReset: () => void | Promise<void>; hasUnsavedChanges?: boolean; ownerLocked?: boolean;
  onViewProfile?: (message?: string) => void;
}) {
  const [user, setUser] = useState<User | null>(null);
  const [ready, setReady] = useState(false);
  const [emailVerified, setEmailVerified] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [passphrase, setPassphrase] = useState('');
  const [includeFiles, setIncludeFiles] = useState(false);
  const [phoneVerificationId, setPhoneVerificationId] = useState('');
  const [phoneCode, setPhoneCode] = useState('');
  const [status, setStatus] = useState<FirebaseBackupStatus>();
  const [busy, setBusy] = useState(false);
  const [mode, setMode] = useState<'sign-in' | 'register'>('sign-in');
  const [message, setMessage] = useState('');
  const [remote, setRemote] = useState<'checking' | 'exists' | 'new' | 'offline'>('checking');

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(firebaseAuth, (current) => {
      setUser(current);
      setEmailVerified(current?.emailVerified === true);
      setReady(true);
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
    };
  }, []);

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setMessage('');
    try {
      await action();
    } catch (error) {
      setMessage(failureMessage(error));
    } finally {
      setBusy(false);
    }
  };

  const submitEmail = (event: FormEvent) => {
    event.preventDefault();
    void run(async () => {
      if (mode === 'register') {
        const result = await createUserWithEmailAndPassword(firebaseAuth, email.trim(), password);
        setPassword('');
        await sendEmailVerification(result.user);
        setMessage('Check your inbox for the email verification link.');
      } else {
        await signInWithEmailAndPassword(firebaseAuth, email.trim(), password);
      }
      setPassword('');
    });
  };

  const needsVerification = user?.providerData.some((provider) => provider.providerId === 'password') && !emailVerified;
  const accountStatus = status?.uid === user?.uid ? status : undefined;
  const verify = async () => {
    const result = await verifyFirebaseProfileBackup();
    const files = result.files ? ` Verified ${result.files.documents} file(s) and ${result.files.cvs} saved CV(s).` : '';
    const size = result.payloadBytes >= 1048576
      ? (result.payloadBytes / 1048576).toFixed(2) + ' MiB' : Math.ceil(result.payloadBytes / 1024) + ' KiB';
    setMessage(`Verified ${result.total} saved profile(s) against Firestore.${files} ${result.filled}টি পূরণ করা প্রোফাইলের সেভ করা তথ্য মিলেছে। এনক্রিপ্ট করা ডেটা ${size} (মেটাডেটা ও ইনডেক্স বাদে)।`);
  };
  useEffect(() => {
    if (!user || needsVerification || ownerLocked || accountStatus) return;
    let cancelled = false;
    setRemote('checking');
    void hasSavedFirebaseProfiles(user.uid).then(found => {
      if (!cancelled) setRemote(found ? 'exists' : 'new');
    }, () => {
      if (!cancelled) setRemote('offline');
    });
    return () => { cancelled = true; };
  }, [user, needsVerification, ownerLocked, accountStatus]);
  const problems = {
    conflict: 'A backup from another device is newer. Restore it with your passphrase to resume.',
    locked: 'Unlock the local profile vault and open the dashboard to resume.',
    retry: 'Backup is pending. JobFill BD will retry when connected.',
    size: 'This profile backup exceeds the supported cloud document size.',
  };

  return (
    <section className="space-y-4 rounded-xl border border-emerald-200 bg-white p-5 text-slate-900 shadow-sm">
      <h3 className="flex items-center gap-2 text-lg font-bold text-slate-900">
        <CloudUpload className="h-5 w-5 text-emerald-700" />
        Profile Cloud Backup (প্রোফাইল ব্যাকআপ)
      </h3>
      {!ownerLocked && <p className="max-w-xl text-sm text-slate-600">ব্যাকআপ চালু করলে সব প্রোফাইল এনক্রিপ্ট করে সেভ হবে। ফাইল ব্যাকআপ চালু থাকলে ছবি, স্বাক্ষর, পরিচয়পত্র, সনদ ও সেভ করা সিভিও ফিরে আসবে। পুনরায় ইনস্টল করলে একই অ্যাকাউন্ট ও ব্যাকআপ পাসফ্রেজ লাগবে।</p>}
      {!ready && <p role="status" className="text-sm">Checking your sign-in…</p>}
      {ready && !user && (
        <>
          <div className="max-w-md space-y-2">
            <button className="w-full rounded-lg bg-emerald-700 px-4 py-3 text-sm font-bold text-white hover:bg-emerald-800 disabled:opacity-50" type="button" disabled={busy} onClick={() => void run(async () => { await signInWithFirebaseProvider('google'); })}>Continue with Google</button>
            {firebaseFacebookEnabled && <button className={buttonClass} type="button" disabled={busy} onClick={() => void run(async () => { await signInWithFirebaseProvider('facebook'); })}>Continue with Facebook</button>}
            {firebasePhoneSmsEnabled && <button className={buttonClass} type="button" disabled={busy} onClick={() => void run(async () => {
              setPhoneVerificationId(await startFirebasePhoneVerification());
            })}>Continue with phone</button>}
            <p className="text-center text-xs text-slate-500">or use email and password</p>
          </div>
          <form className="max-w-md space-y-2" onSubmit={submitEmail}>
            <label className="block text-xs font-semibold">Email<input className={inputClass} type="email" autoComplete="email" required value={email} onChange={(event) => setEmail(event.target.value)} /></label>
            <label className="block text-xs font-semibold">Password<input className={inputClass} type="password" autoComplete={mode === 'register' ? 'new-password' : 'current-password'} required value={password} onChange={(event) => setPassword(event.target.value)} /></label>
            <div className="flex flex-wrap gap-2">
              <button className={buttonClass} type="submit" disabled={busy}>{mode === 'sign-in' ? 'Sign in with email' : 'Create account'}</button>
              <button className={buttonClass} type="button" disabled={busy} onClick={() => setMode(mode === 'sign-in' ? 'register' : 'sign-in')}>
                {mode === 'sign-in' ? 'Create an account' : 'Use existing account'}
              </button>
              {mode === 'sign-in' && <button className={buttonClass} type="button" disabled={busy || !email.trim()} onClick={() => void run(async () => {
                await sendPasswordResetEmail(firebaseAuth, email.trim());
                setMessage('If the account exists, a password reset email will arrive shortly.');
              })}>Reset password</button>}
            </div>
          </form>
          {firebasePhoneSmsEnabled && phoneVerificationId && <form className="flex max-w-sm gap-2" onSubmit={(event) => {
            event.preventDefault();
            void run(async () => {
              await signInWithFirebasePhoneCode(phoneVerificationId, phoneCode.trim());
              setPhoneCode('');
              setPhoneVerificationId('');
            });
          }}>
            <input className={inputClass} aria-label="SMS verification code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" required value={phoneCode} onChange={(event) => setPhoneCode(event.target.value)} />
            <button className={buttonClass} type="submit" disabled={busy}>Verify SMS</button>
          </form>}
        </>
      )}
      {ownerLocked && user && (
        <div className="space-y-3">
          <p role="alert" className="text-sm text-amber-800">This account cannot access the saved profiles in this browser.</p>
          <button className={buttonClass} disabled={busy} onClick={() => void run(() => signOut(firebaseAuth))}>Use another account</button>
        </div>
      )}
      {!ownerLocked && user && (
        <div className="space-y-3">
          <p className="text-xs font-semibold text-slate-800">Signed in as {user.email || user.displayName || 'your account'}</p>
          {!needsVerification && onViewProfile && (accountStatus || remote === 'new') &&
            <button className={buttonClass} type="button" disabled={busy} onClick={() => onViewProfile()}>
              আমার প্রোফাইল দেখুন · View my profile
            </button>}
          {needsVerification ? (
            <div className="space-y-2 text-xs text-amber-900">
              <p>Verify your email to use cloud backup.</p>
              <div className="flex flex-wrap gap-2">
                <button className={buttonClass} type="button" disabled={busy} onClick={() => void run(async () => {
                  await sendEmailVerification(user);
                  setMessage('Verification email sent.');
                })}>Send verification email</button>
                <button className={buttonClass} type="button" disabled={busy} onClick={() => void run(async () => {
                  await user.reload();
                  await user.getIdToken(true);
                  setEmailVerified(user.emailVerified);
                  if (!user.emailVerified) setMessage('Open the link in your verification email first.');
                })}>Check verification</button>
              </div>
            </div>
          ) : (
            <form className="max-w-lg space-y-2" onSubmit={(event) => {
              event.preventDefault();
              if (hasUnsavedChanges) return;
              void run(async () => {
                const result = await enableFirebaseProfileBackup(passphrase, includeFiles);
                setMessage(result);
                setPassphrase('');
                await onDataReset();
                onViewProfile?.(result);
              });
            }}>
              {accountStatus && <p className="text-xs text-emerald-900">{accountStatus.problem ? problems[accountStatus.problem] : `Automatic backup enabled${accountStatus.updatedAt ? ` · Last backup ${new Date(accountStatus.updatedAt).toLocaleString()}` : ''}`}</p>}
              {!accountStatus && remote === 'exists' && <p className="rounded-lg bg-emerald-50 p-3 text-sm font-semibold text-emerald-900">আগের ব্যাকআপ পাওয়া গেছে। আগের পাসফ্রেজ দিলেই আপনার সেভ করা তথ্য ফিরে আসবে।</p>}
              {!accountStatus && remote === 'new' && <p className="text-sm text-slate-700">এই অ্যাকাউন্টে এখনো ব্যাকআপ নেই। আগের ব্যাকআপ খুঁজলে সঠিক অ্যাকাউন্টে সাইন ইন করেছেন কি না দেখে নিন।</p>}
              {!accountStatus && remote === 'offline' && <p role="alert" className="text-sm text-amber-800">Could not check for a previous backup. Reconnect and try again.</p>}
              {accountStatus?.files && <p className="rounded-lg bg-emerald-50 p-3 text-sm font-semibold text-emerald-900">
                Encrypted file backup · {accountStatus.files.documents} file(s) · {accountStatus.files.cvs} saved CV(s)
              </p>}
              {!accountStatus && remote === 'new' && <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={includeFiles} onChange={e => setIncludeFiles(e.target.checked)} />
                Include encrypted files and CVs
              </label>}
              {(!accountStatus || accountStatus.problem) && <>
              <label className="block text-xs font-semibold">Backup passphrase<input className={inputClass} type="password" autoComplete="off" minLength={12} required value={passphrase} onChange={(event) => setPassphrase(event.target.value)} /></label>
              <p className="text-xs text-slate-600">পাসফ্রেজ অন্তত ১২ অক্ষরের হতে হবে। এটি Firebase-এ পাঠানো হয় না। হারিয়ে ফেললে আগের ব্যাকআপ খোলা যাবে না।</p>
              </>}
              {hasUnsavedChanges && <p role="alert" className="text-xs text-amber-800">Save your profile changes before restoring or enabling backup.</p>}
              <div className="flex flex-wrap gap-2">
                {(!accountStatus || accountStatus.problem) && <button className={buttonClass} disabled={busy || hasUnsavedChanges || passphrase.trim().length < 12} type="submit">{remote === 'exists' || accountStatus ? 'Restore my profiles' : 'Restore or enable automatic backup'}</button>}
                {accountStatus && !accountStatus.files && !accountStatus.problem && <button
                  className="rounded-lg bg-emerald-700 px-4 py-2 text-xs font-bold text-white disabled:opacity-50"
                  disabled={busy || hasUnsavedChanges} type="button" onClick={() => void run(async () => {
                    await enableFirebaseFileBackup();
                    await verify();
                  })}>Back up files &amp; CVs</button>}
                {accountStatus && <button className={buttonClass} disabled={busy || hasUnsavedChanges} type="button" onClick={() => void run(verify)}>Check backup</button>}
              </div>
            </form>
          )}
          <div className="flex flex-wrap gap-2">
            <button className={buttonClass} type="button" disabled={busy} onClick={() => void run(async () => {
              await signOutOfProfileBackup();
              setEmail('');
              setPassword('');
              setPassphrase('');
            })}>Sign out</button>
            {!needsVerification && <button className={buttonClass} type="button" disabled={busy} onClick={() => {
              if (window.confirm('Delete the cloud profile backup for this account? A local profile is still available on this device.')) {
                void run(async () => {
                  await stopFirebaseProfileBackup(true);
                  setMessage('Cloud backup deleted.');
                });
              }
            }}>Delete cloud backup</button>}
          </div>
        </div>
      )}
      {busy && user && <p role="status" className="text-xs text-slate-700">কাজ চলছে। শেষ হওয়া পর্যন্ত এই ট্যাব খোলা রাখুন।</p>}
      {message && <p role="status" className="text-xs text-slate-700">{message}</p>}
    </section>
  );
}
