import { initializeApp } from 'firebase/app';
import { indexedDBLocalPersistence, initializeAuth } from 'firebase/auth/web-extension';
import { getFirestore } from 'firebase/firestore/lite';
import { firebaseConfig } from './firebase-config';

const firebaseApp = initializeApp(firebaseConfig);
export const firebaseAuth = initializeAuth(firebaseApp, { persistence: indexedDBLocalPersistence });
export const firebaseFirestore = getFirestore(firebaseApp);
