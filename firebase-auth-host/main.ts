import { FirebaseError, initializeApp } from 'firebase/app';
import { browserPopupRedirectResolver, FacebookAuthProvider, GoogleAuthProvider, initializeAuth, inMemoryPersistence, RecaptchaVerifier, signInWithPhoneNumber, signInWithPopup, signOut } from 'firebase/auth';
import { firebaseConfig } from '../src/cloud/firebase-config';
import './style.css';

const params = new URLSearchParams(location.hash.slice(1));
const extension = params.get('extension') ?? '';
const state = params.get('state') ?? '';
const method = params.get('provider');
const button = document.querySelector<HTMLButtonElement>('#continue')!;
const status = document.querySelector<HTMLElement>('#status')!;
const phone = document.querySelector<HTMLInputElement>('#phone')!;
// The fragment is untrusted. Only send credentials to extension IDs approved by the publisher.
const extensionIds = new Set<string>(
  (
    import.meta.env.VITE_JOBFILL_AUTH_EXTENSION_IDS ||
    'adgeglniobppokbfgoddfnlhadbgbmmj,codkfdlmgahpbdhadkblabeihgkjnjda'
  )
    .split(',').map((id: string) => id.trim()).filter((id: string) => /^[a-p]{32}$/.test(id))
);

if ((method !== 'google' && method !== 'facebook' && method !== 'phone') || !extensionIds.has(extension) ||
  !/^[a-f0-9-]{36}$/.test(state) || !globalThis.chrome?.runtime?.sendMessage) {
  status.textContent = 'Open this sign-in page from the JobFill BD extension.';
} else {
  const auth = initializeAuth(initializeApp(firebaseConfig), {
    persistence: inMemoryPersistence,
    popupRedirectResolver: browserPopupRedirectResolver,
  });
  let verifier: RecaptchaVerifier | undefined;
  if (method === 'phone') {
    document.querySelector<HTMLElement>('#phone-field')!.hidden = false;
    button.textContent = 'Send verification code';
  } else {
    button.textContent = method === 'google' ? 'Continue with Google' : 'Continue with Facebook';
  }
  button.hidden = false;
  button.addEventListener('click', async () => {
    button.disabled = true;
    status.textContent = '';
    try {
      let credential: string | null | undefined;
      if (method === 'phone') {
        const number = phone.value.trim();
        if (!/^\+[1-9]\d{7,14}$/.test(number)) {
          status.textContent = 'Enter a valid phone number with its country code.';
          button.disabled = false;
          return;
        }
        verifier ??= new RecaptchaVerifier(auth, button, { size: 'invisible' });
        credential = (await signInWithPhoneNumber(auth, number, verifier)).verificationId;
      } else {
        let provider: GoogleAuthProvider | FacebookAuthProvider;
        if (method === 'google') {
          const gp = new GoogleAuthProvider();
          gp.addScope('email');
          gp.addScope('profile');
          gp.setCustomParameters({ prompt: 'select_account' });
          provider = gp;
        } else {
          const fp = new FacebookAuthProvider();
          fp.addScope('email');
          fp.addScope('public_profile');
          provider = fp;
        }
        const result = await signInWithPopup(auth, provider);
        credential = method === 'google'
          ? GoogleAuthProvider.credentialFromResult(result)?.idToken
          : FacebookAuthProvider.credentialFromResult(result)?.accessToken;
        await signOut(auth);
      }
      if (!credential) throw new Error('Missing sign-in credential');
      const answer = await chrome.runtime.sendMessage(extension, { credential, state, provider: method });
      if (!answer?.ok) throw new Error('Extension did not accept the sign-in response');
      status.textContent = method === 'phone' ? 'Enter your SMS code in JobFill BD.' : 'Signed in. Return to JobFill BD.';
    } catch (error) {
      const code = error instanceof FirebaseError ? error.code : '';
      verifier?.clear();
      verifier = undefined;
      if (code === 'auth/operation-not-allowed' && method === 'facebook') {
        status.textContent = 'Facebook sign-in is not yet enabled in Firebase Console -> Authentication -> Sign-in method (chatapp-cad47).';
      } else if (code === 'auth/popup-blocked') {
        status.textContent = 'Sign-in popup was blocked by your browser. Allow popups for this page and try again.';
      } else if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        status.textContent = 'Sign-in popup was closed before completing. Click Continue to try again.';
      } else if (code === 'auth/account-exists-with-different-credential') {
        status.textContent = 'An account already exists with the same email using a different sign-in method. Sign in with that method first, then link Facebook/Google inside JobFill BD.';
      } else {
        status.textContent = code ? `Sign-in could not be completed (${code}). Try again.` : 'Reopen sign-in from JobFill BD and try again.';
      }
      button.disabled = false;
    }
  });
}
