import {
  EmailAuthProvider,
  FacebookAuthProvider,
  GoogleAuthProvider,
  linkWithCredential,
  signInWithCredential,
} from 'firebase/auth/web-extension';
import { firebaseAuth } from './firebase-client';
import { firebaseAuthHost } from './firebase-config';

type Provider = 'google' | 'facebook' | 'phone';

let activeAuthCancel: (() => void) | null = null;

/** Cancel any currently pending hosted Google/Facebook/Phone sign-in tab cleanly. */
export function cancelHostedFirebaseAuth() {
  activeAuthCancel?.();
  activeAuthCancel = null;
}

function getHostedCredential(provider: Provider): Promise<string> {
  activeAuthCancel?.();
  const state = crypto.randomUUID();
  const url = new URL(firebaseAuthHost);
  url.hash = new URLSearchParams({ provider, state, extension: chrome.runtime.id }).toString();

  return new Promise((resolve, reject) => {
    let tabId: number | undefined;
    let settled = false;
    const timeout = setTimeout(() => finish(new Error('The sign-in request expired. Open it again.')), 5 * 60_000);

    function finish(error?: Error, credential?: string) {
      if (settled) return;
      settled = true;
      activeAuthCancel = null;
      clearTimeout(timeout);
      chrome.runtime.onMessageExternal.removeListener(onMessage);
      chrome.tabs.onRemoved.removeListener(onTabClosed);
      if (error) reject(error);
      else if (credential) resolve(credential);
    }

    activeAuthCancel = () => {
      if (tabId !== undefined) void chrome.tabs.remove(tabId).catch(() => {});
      finish(new Error('Sign-in cancelled.'));
    };

    function onTabClosed(closedId: number) {
      if (closedId === tabId) finish(new Error('The sign-in tab was closed.'));
    }

    function onMessage(message: unknown, sender: chrome.runtime.MessageSender, respond: (value: unknown) => void) {
      if (tabId === undefined || sender.tab?.id !== tabId || sender.frameId !== 0 || sender.origin !== firebaseAuthHost ||
        !message || typeof message !== 'object' || !('state' in message) || message.state !== state ||
        !('provider' in message) || message.provider !== provider || !('credential' in message) ||
        typeof message.credential !== 'string' || !message.credential || message.credential.length > 16_384) return;

      respond({ ok: true });
      finish(undefined, message.credential);
      void chrome.tabs.remove(tabId).catch(() => {});
    }

    chrome.runtime.onMessageExternal.addListener(onMessage);
    chrome.tabs.onRemoved.addListener(onTabClosed);
    void chrome.tabs.create({ url: url.href }).then((tab) => {
      tabId = tab.id;
      if (tabId === undefined) finish(new Error('The sign-in tab could not be opened.'));
    }, (error: Error) => finish(error));
  });
}

export async function signInWithFirebaseProvider(provider: Exclude<Provider, 'phone'>) {
  const token = await getHostedCredential(provider);
  const credential = provider === 'google' ? GoogleAuthProvider.credential(token) : FacebookAuthProvider.credential(token);
  if (firebaseAuth.currentUser) throw new Error('An account is already signed in.');
  return signInWithCredential(firebaseAuth, credential);
}

/** Link an additional OAuth provider (Google or Facebook) to the currently signed-in account. */
export async function linkFirebaseProvider(provider: Exclude<Provider, 'phone'>) {
  const user = firebaseAuth.currentUser;
  if (!user) throw new Error('Sign in first before linking another provider.');
  const token = await getHostedCredential(provider);
  const credential = provider === 'google' ? GoogleAuthProvider.credential(token) : FacebookAuthProvider.credential(token);
  return linkWithCredential(user, credential);
}

/** Link email + password login to an existing Google or Facebook account so all methods share one backup. */
export async function linkFirebaseEmailPassword(email: string, password: string) {
  const user = firebaseAuth.currentUser;
  if (!user) throw new Error('Sign in first before linking email login.');
  const credential = EmailAuthProvider.credential(email.trim(), password);
  return linkWithCredential(user, credential);
}

export async function startFirebasePhoneVerification() {
  return getHostedCredential('phone');
}

export async function signInWithFirebasePhoneCode(verificationId: string, code: string) {
  if (firebaseAuth.currentUser) throw new Error('An account is already signed in.');
  const { PhoneAuthProvider } = await import('firebase/auth');
  return signInWithCredential(firebaseAuth, PhoneAuthProvider.credential(verificationId, code));
}
