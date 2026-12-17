/** Firebase-Initialisierung für iOS/Android – Anmeldung bleibt über AsyncStorage erhalten. */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { FirebaseApp, getApps, initializeApp } from 'firebase/app';
import { Auth, connectAuthEmulator, getAuth, initializeAuth } from 'firebase/auth';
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
  let auth: Auth;
  try {
    // getReactNativePersistence ist nur im React-Native-Build von firebase/auth enthalten
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { getReactNativePersistence } = require('firebase/auth') as { getReactNativePersistence?: (s: unknown) => never };
    auth = getReactNativePersistence ? initializeAuth(app, { persistence: getReactNativePersistence(AsyncStorage) }) : getAuth(app);
  } catch {
    auth = getAuth(app);
  }
  auth.languageCode = 'de';
  let db: Firestore;
  try {
    // lange Verbindungen sind in RN zuverlässiger als WebChannel-Streaming
    db = initializeFirestore(app, { ignoreUndefinedProperties: true, experimentalAutoDetectLongPolling: true });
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
