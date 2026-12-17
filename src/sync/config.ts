/**
 * Firebase-Konfiguration aus Umgebungsvariablen (EXPO_PUBLIC_* werden beim Build eingebettet).
 * Ohne Konfiguration läuft Prepmeup im lokalen Modus (Daten nur auf diesem Gerät).
 *
 * Hinweis: Die Web-API-Schlüssel von Firebase sind keine Geheimnisse – der Schutz der Daten erfolgt
 * über Firebase Authentication und die Firestore-Sicherheitsregeln (firestore.rules).
 */
export interface FirebaseConfig {
  apiKey: string;
  authDomain: string;
  projectId: string;
  appId: string;
  storageBucket?: string;
  messagingSenderId?: string;
}

export function readConfig(env: Record<string, string | undefined> = process.env): FirebaseConfig | undefined {
  // Expo ersetzt nur direkte Zugriffe auf process.env.EXPO_PUBLIC_* – daher explizit ausgeschrieben
  const apiKey = env === process.env ? process.env.EXPO_PUBLIC_FIREBASE_API_KEY : env.EXPO_PUBLIC_FIREBASE_API_KEY;
  const authDomain = env === process.env ? process.env.EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN : env.EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN;
  const projectId = env === process.env ? process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID : env.EXPO_PUBLIC_FIREBASE_PROJECT_ID;
  const appId = env === process.env ? process.env.EXPO_PUBLIC_FIREBASE_APP_ID : env.EXPO_PUBLIC_FIREBASE_APP_ID;
  const messagingSenderId = env === process.env ? process.env.EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID : env.EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID;
  if (!apiKey || !projectId || !appId) return undefined;
  // Eingabefehler tolerieren: Leerzeichen, Anführungszeichen, „https://“ und abschließender Schrägstrich
  const clean = (v: string | undefined) => v?.trim().replace(/^["']|["',]+$/g, '').trim() || undefined;
  const domain = clean(authDomain)?.replace(/^https?:\/\//i, '').replace(/\/+$/, '');
  const pid = clean(projectId)!;
  return { apiKey: clean(apiKey)!, authDomain: domain || `${pid}.firebaseapp.com`, projectId: pid, appId: clean(appId)!, messagingSenderId: clean(messagingSenderId) };
}

/** Emulator (nur Entwicklung/Tests), z. B. „127.0.0.1“ */
export const emulatorHost = (): string | undefined => process.env.EXPO_PUBLIC_FIREBASE_EMULATOR_HOST || undefined;
