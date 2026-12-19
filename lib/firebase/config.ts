'use client';

import { getApp, getApps, initializeApp } from 'firebase/app';
import {
  GoogleAuthProvider,
  getAuth,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import { doc, getDocFromServer, getFirestore } from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

export const DRIVE_SCOPES = [
  'https://www.googleapis.com/auth/drive',
  'https://www.googleapis.com/auth/drive.activity',
  'https://www.googleapis.com/auth/drive.activity.readonly',
  'https://www.googleapis.com/auth/drive.appdata',
  'https://www.googleapis.com/auth/drive.apps.readonly',
  'https://www.googleapis.com/auth/drive.file',
  'https://www.googleapis.com/auth/drive.install',
  'https://www.googleapis.com/auth/drive.meet.readonly',
  'https://www.googleapis.com/auth/drive.metadata',
  'https://www.googleapis.com/auth/drive.metadata.readonly',
  'https://www.googleapis.com/auth/drive.photos.readonly',
  'https://www.googleapis.com/auth/drive.readonly',
  'https://www.googleapis.com/auth/drive.scripts',
] as const;

const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);

// Always bind explicitly to the provisioned Enterprise database ID.
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);

export const googleProvider = new GoogleAuthProvider();
for (const scope of DRIVE_SCOPES) {
  googleProvider.addScope(scope);
}
googleProvider.setCustomParameters({
  prompt: 'select_account',
});

// Strict in-memory Google OAuth access token cache (never persisted to localStorage/sessionStorage).
let memoryAccessToken: string | null = null;
let connectionChecked = false;

export function getAccessToken(): string | null {
  return memoryAccessToken;
}

export function clearAccessToken(): void {
  memoryAccessToken = null;
}

export function subscribeAuth(callback: (user: User | null) => void): () => void {
  return onAuthStateChanged(auth, (user) => {
    if (!user) {
      memoryAccessToken = null;
    }
    callback(user);
  });
}

export async function signInWithGoogleDrive(): Promise<{
  user: User;
  accessToken: string | null;
}> {
  const result = await signInWithPopup(auth, googleProvider);
  const credential = GoogleAuthProvider.credentialFromResult(result);
  memoryAccessToken = credential?.accessToken ?? null;
  return {
    user: result.user,
    accessToken: memoryAccessToken,
  };
}

export async function signOutStudio(): Promise<void> {
  memoryAccessToken = null;
  await signOut(auth);
}

/**
 * Startup connectivity validation against Firestore.
 * Safe to invoke multiple times; executes at most once in the browser.
 */
export async function testFirestoreConnection(): Promise<boolean> {
  if (typeof window === 'undefined' || connectionChecked) return true;
  connectionChecked = true;
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration: Firestore client is offline.');
      return false;
    }
    // Permission denied on /test/connection is expected under default-deny rules and confirms connectivity.
    return true;
  }
}
