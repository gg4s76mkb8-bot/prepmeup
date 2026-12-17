/** Firebase-Initialisierung (Web/Node). Native Variante: firebase.native.ts */
import { FirebaseApp, getApps, initializeApp } from 'firebase/app';
import { Auth, browserLocalPersistence, connectAuthEmulator, getAuth, setPersistence } from 'firebase/auth';
import { connectFirestoreEmulator, Firestore, initializeFirestore, getFirestore } from 'firebase/firestore';
import { emulatorHost, readConfig } from './config';

export interface Backend {
  app: FirebaseApp;
  auth: Auth;
  db: Firestore;
}

let backend: Backend | undefined;
let tried = false;

export function getBackend(): Backend | undefined {
  if (tried) return backend;
  tried = true;
  const cfg = readConfig();
  if (!cfg) return undefined;
  const app = getApps()[0] ?? initializeApp(cfg);
  const auth = getAuth(app);
  auth.languageCode = 'de';
  if (typeof window !== 'undefined') void setPersistence(auth, browserLocalPersistence).catch(() => undefined);
  let db: Firestore;
  try {
    db = initializeFirestore(app, { ignoreUndefinedProperties: true });
  } catch {
    db = getFirestore(app);
  }
  const host = emulatorHost();
  if (host) {
    connectAuthEmulator(auth, `http://${host}:9099`, { disableWarnings: true });
    connectFirestoreEmulator(db, host, 8080);
  }
  backend = { app, auth, db };
  return backend;
}

export const backendConfigured = () => !!readConfig();
