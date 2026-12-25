// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import FirebaseBackupPanel from '../../src/dashboard/components/FirebaseBackupPanel';

const mock = vi.hoisted(() => ({
  signInProvider: vi.fn(),
  authUser: null as null | Record<string, unknown>,
  hasSaved: vi.fn(async () => true),
}));

vi.mock('../../src/cloud/firebase-client', () => ({
  firebaseAuth: {
    get currentUser() {
      return mock.authUser;
    },
  },
  firebaseFirestore: {},
}));

vi.mock('firebase/auth/web-extension', () => ({
  onAuthStateChanged: (_auth: unknown, cb: (user: unknown) => void) => {
    cb(mock.authUser);
    return () => {};
  },
  createUserWithEmailAndPassword: vi.fn(),
  sendEmailVerification: vi.fn(),
  sendPasswordResetEmail: vi.fn(),
  signInWithEmailAndPassword: vi.fn(),
  signOut: vi.fn(),
}));

vi.mock('../../src/cloud/firebase-auth-flow', () => ({
  cancelHostedFirebaseAuth: vi.fn(),
  signInWithFirebaseProvider: mock.signInProvider,
  linkFirebaseProvider: vi.fn(),
  linkFirebaseEmailPassword: vi.fn(),
  startFirebasePhoneVerification: vi.fn(),
  signInWithFirebasePhoneCode: vi.fn(),
}));

vi.mock('../../src/cloud/firebase-config', () => ({
  firebaseBackupStatusKey: 'jobfill_firebase_backup_status',
  firebaseFacebookEnabled: true,
  firebasePhoneSmsEnabled: false,
}));

vi.mock('../../src/cloud/firebase-profile-backup', () => ({
  enableFirebaseProfileBackup: vi.fn(),
  enableFirebaseFileBackup: vi.fn(),
  hasSavedFirebaseProfiles: mock.hasSaved,
  signOutOfProfileBackup: vi.fn(),
  stopFirebaseProfileBackup: vi.fn(),
  syncFirebaseBackupNow: vi.fn(),
  verifyFirebaseProfileBackup: vi.fn(),
}));

describe('FirebaseBackupPanel Google, Facebook, Gmail UI', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    vi.clearAllMocks();
    mock.authUser = null;
    (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    vi.stubGlobal('chrome', {
      storage: {
        local: { get: vi.fn(async () => ({})) },
        onChanged: { addListener: vi.fn(), removeListener: vi.fn() },
      },
    });
  });

  afterEach(async () => {
    await act(async () => {
      root.unmount();
    });
    container.remove();
    vi.unstubAllGlobals();
  });

  it('renders Google, Facebook, and Gmail/Email login & signup options when signed out', async () => {
    await act(async () => {
      root.render(<FirebaseBackupPanel onDataReset={() => {}} />);
    });

    const buttons = Array.from(container.querySelectorAll('button'));
    const googleBtn = buttons.find((b) => /Continue with Google/i.test(b.textContent || ''));
    const fbBtn = buttons.find((b) => /Continue with Facebook/i.test(b.textContent || ''));
    const emailSubmit = buttons.find((b) => /Sign in with Email/i.test(b.textContent || ''));
    const signUpTab = buttons.find((b) => (b.textContent || '').trim() === 'Sign Up');

    expect(googleBtn).toBeTruthy();
    expect(fbBtn).toBeTruthy();
    expect(emailSubmit).toBeTruthy();
    expect(signUpTab).toBeTruthy();
    expect(container.textContent).toContain('সতর্কতা: Sign In ও Cloud Backup চালু না করলে আনইনস্টল হলে সব ডেটা হারিয়ে যাবে!');

    await act(async () => {
      signUpTab!.click();
    });
    expect(
      Array.from(container.querySelectorAll('button')).some((b) => /Create Email Account/i.test(b.textContent || ''))
    ).toBe(true);

    await act(async () => {
      fbBtn!.click();
    });
    expect(mock.signInProvider).toHaveBeenCalledWith('facebook');
  });

  it('shows provider linking options, existing backup prompt, and checks Include encrypted files/CVs by default for new backups', async () => {
    mock.authUser = {
      uid: 'google-user-1',
      email: 'applicant@example.com',
      emailVerified: true,
      providerData: [{ providerId: 'google.com' }],
    };
    mock.hasSaved.mockResolvedValueOnce(false);

    await act(async () => {
      root.render(<FirebaseBackupPanel onDataReset={() => {}} />);
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(container.textContent).toContain('Signed in as applicant@example.com');
    const buttons = Array.from(container.querySelectorAll('button'));
    expect(buttons.some((b) => /Link Facebook/i.test(b.textContent || ''))).toBe(true);
    expect(buttons.some((b) => /Link Gmail\/Password/i.test(b.textContent || ''))).toBe(true);

    const fileCheckbox = container.querySelector('input[type="checkbox"]') as HTMLInputElement | null;
    expect(fileCheckbox?.checked).toBe(true);

    await act(async () => {
      root.unmount();
    });
    root = createRoot(container);
    mock.hasSaved.mockResolvedValueOnce(true);
    await act(async () => {
      root.render(<FirebaseBackupPanel onDataReset={() => {}} />);
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(container.textContent).toContain('আগের ব্যাকআপ পাওয়া গেছে!');
  });
});
