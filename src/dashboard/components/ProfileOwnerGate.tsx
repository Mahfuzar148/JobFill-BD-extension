import { useEffect, useState, useRef, type ReactNode } from 'react';
import { onAuthStateChanged } from 'firebase/auth/web-extension';
import { firebaseAuth } from '../../cloud/firebase-client';
import { firebaseProfileOwnerKey, firebaseBackupStatusKey } from '../../cloud/firebase-config';
import { profileOwner } from '../../cloud/firebase-profile-access';
import { lockVault } from '../../services/storage';
import FirebaseBackupPanel from './FirebaseBackupPanel';

export default function ProfileOwnerGate({ children }: { children: (signedBackIn: boolean) => ReactNode }) {
  const signedBackIn = useRef(false);
  const [access, setAccess] = useState<'pending' | 'open' | 'locked' | 'error'>('pending');
  useEffect(() => {
    let generation = 0;
    const refresh = async () => {
      const current = ++generation;
      try {
        const owner = await profileOwner();
        if (generation !== current) return;
        if (owner && firebaseAuth.currentUser?.uid !== owner) {
          signedBackIn.current = true;
          lockVault();
          setAccess('locked');
        } else {
          setAccess('open');
        }
      } catch {
        if (generation === current) setAccess('error');
      }
    };
    const unsubscribe = onAuthStateChanged(firebaseAuth, refresh, () => setAccess('error'));
    const changed: Parameters<typeof chrome.storage.onChanged.addListener>[0] = (changes, area) => {
      if (area === 'local' && (changes[firebaseProfileOwnerKey] || changes[firebaseBackupStatusKey])) void refresh();
    };
    chrome.storage.onChanged.addListener(changed);
    return () => {
      generation++;
      unsubscribe();
      chrome.storage.onChanged.removeListener(changed);
    };
  }, []);

  if (access === 'open') return <>{children(signedBackIn.current)}</>;
  if (access === 'pending') return <p role="status" className="p-6">Checking profile access…</p>;
  return (
    <main className="mx-auto max-w-xl space-y-3 p-6">
      <h1 className="text-xl font-bold">JobFill BD · প্রোফাইল লক করা আছে</h1>
      {access === 'error' ? (
        <button onClick={() => window.location.reload()}>Could not check profile access. Try again.</button>
      ) : (
        <>
          <p className="text-sm">এই ব্রাউজারে আগের প্রোফাইল দেখতে তার মালিকের অ্যাকাউন্টে সাইন ইন করুন। অন্য অ্যাকাউন্টের জন্য আলাদা Chrome প্রোফাইল ব্যবহার করুন।</p>
          <FirebaseBackupPanel ownerLocked onDataReset={() => {}} />
        </>
      )}
    </main>
  );
}
