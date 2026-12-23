import { initializeApp, type FirebaseApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type Auth,
  type User,
} from 'firebase/auth';
import {
  doc,
  getFirestore,
  onSnapshot,
  setDoc,
  type Firestore,
  type Unsubscribe,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import type { UserProgress } from '../types';

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

let app: FirebaseApp | null = null;
let auth: Auth | null = null;
let db: Firestore | null = null;
let initialized = false;

export function isFirebaseConfigured(): boolean {
  return Boolean(firebaseConfig?.apiKey && firebaseConfig?.appId);
}

export function initFirebaseClient(): { auth: Auth | null; db: Firestore | null } {
  if (initialized) return { auth, db };
  initialized = true;

  if (!firebaseConfig?.apiKey || !firebaseConfig?.appId) {
    return { auth: null, db: null };
  }

  app = initializeApp(firebaseConfig);
  auth = getAuth(app);
  db = firebaseConfig.firestoreDatabaseId
    ? getFirestore(app, firebaseConfig.firestoreDatabaseId)
    : getFirestore(app);
  return { auth, db };
}

export function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null) {
  const u = auth?.currentUser;
  const errInfo = {
    error: error instanceof Error ? error.message : String(error),
    operationType,
    path,
    authInfo: {
      userId: u?.uid ?? null,
      email: u?.email ?? null,
      emailVerified: u?.emailVerified ?? null,
    },
  };
  console.error('Firestore Error:', JSON.stringify(errInfo));
}

export async function signInWithGooglePopup(): Promise<{ user: User | null; needsStandaloneWindow?: boolean; error?: string }> {
  const { auth: a } = initFirebaseClient();
  if (!a) return { user: null, error: 'Firebase not configured yet.' };

  if (typeof window !== 'undefined' && window.location.hostname === '127.0.0.1') {
    const u = new URL(window.location.href);
    u.hostname = 'localhost';
    window.location.replace(u.toString());
    return { user: null };
  }

  try {
    const provider = new GoogleAuthProvider();
    const cred = await signInWithPopup(a, provider);
    return { user: cred.user };
  } catch (err: any) {
    const code = err?.code || '';
    if (
      code === 'auth/popup-blocked' ||
      code === 'auth/popup-closed-by-user' ||
      code === 'auth/cancelled-popup-request' ||
      code === 'auth/unauthorized-domain'
    ) {
      return { user: null, needsStandaloneWindow: true, error: code };
    }
    return { user: null, error: err?.message || String(err) };
  }
}

export async function signOutUser(): Promise<void> {
  if (!auth) return;
  await signOut(auth);
}

export function subscribeAuth(cb: (user: User | null) => void): Unsubscribe {
  const { auth: a } = initFirebaseClient();
  if (!a) {
    cb(null);
    return () => {};
  }
  return onAuthStateChanged(a, cb);
}

export function subscribeUserProgress(
  uid: string,
  onData: (progress: UserProgress | null) => void
): Unsubscribe {
  const { db: firestore } = initFirebaseClient();
  if (!firestore) return () => {};
  const path = `learnerProgress/${uid}`;
  return onSnapshot(
    doc(firestore, 'learnerProgress', uid),
    (snap) => {
      if (snap.exists()) {
        onData(snap.data() as UserProgress);
      } else {
        onData(null);
      }
    },
    (err) => handleFirestoreError(err, OperationType.GET, path)
  );
}

export async function saveUserProgressCloud(uid: string, progress: UserProgress): Promise<void> {
  const { db: firestore } = initFirebaseClient();
  if (!firestore) return;
  const path = `learnerProgress/${uid}`;
  try {
    await setDoc(
      doc(firestore, 'learnerProgress', uid),
      {
        ownerId: uid,
        readStories: progress.readStories.slice(0, 1000),
        completedExercises: progress.completedExercises.slice(0, 1000),
        lastStoryId: progress.lastStoryId || '',
        lastLevelId: progress.lastLevelId || '',
        savedWords: progress.savedWords.slice(0, 2000),
        updatedAt: Date.now(),
      },
      { merge: true }
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}
