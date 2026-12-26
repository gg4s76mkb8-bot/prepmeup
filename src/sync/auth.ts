/**
 * Konto-Funktionen: Registrierung (Vorname, E-Mail, Passwort), E-Mail-Bestätigung, Anmeldung,
 * Passwort zurücksetzen, Abmelden, Konto löschen, Datenexport.
 *
 * Passwörter verlassen das Gerät nur verschlüsselt (TLS) zu Firebase Authentication und werden dort
 * gehasht gespeichert (scrypt) – Prepmeup selbst speichert nie ein Passwort.
 */
import {
  Auth,
  createUserWithEmailAndPassword,
  deleteUser,
  EmailAuthProvider,
  reauthenticateWithCredential,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut,
  updateProfile,
  User,
} from 'firebase/auth';
import { collection, deleteDoc, doc, Firestore, getDocs } from 'firebase/firestore';
import { normalizeEmail, validEmail } from '../domain/family';

export const USER_COLLECTIONS = ['state', 'recipes', 'weeks', 'checked', 'events', 'sport', 'extras', 'diary', 'products', 'ownfoods', 'ownalts'] as const;

export interface PasswordCheck {
  ok: boolean;
  problems: string[];
}

/** Passwortrichtlinie: mind. 8 Zeichen, Buchstabe und Ziffer, nicht gleich der E-Mail. */
export function checkPassword(pw: string, email = ''): PasswordCheck {
  const problems: string[] = [];
  if (pw.length < 8) problems.push('mindestens 8 Zeichen');
  if (!/[A-Za-zÄÖÜäöüß]/.test(pw)) problems.push('mindestens ein Buchstabe');
  if (!/\d/.test(pw)) problems.push('mindestens eine Ziffer');
  if (email && pw.toLowerCase() === normalizeEmail(email)) problems.push('nicht die E-Mail-Adresse');
  return { ok: problems.length === 0, problems };
}

export interface RegisterInput {
  firstName: string;
  email: string;
  password: string;
  acceptPrivacy: boolean;
  acceptHealth: boolean;
}

export function validateRegistration(i: RegisterInput): string[] {
  const errs: string[] = [];
  if (!i.firstName.trim()) errs.push('Bitte gib deinen Vornamen ein.');
  if (!validEmail(i.email)) errs.push('Bitte gib eine gültige E-Mail-Adresse ein.');
  const pw = checkPassword(i.password, i.email);
  if (!pw.ok) errs.push(`Passwort: ${pw.problems.join(', ')}.`);
  if (!i.acceptPrivacy) errs.push('Bitte stimme der Datenschutzerklärung zu.');
  if (!i.acceptHealth) errs.push('Für Unverträglichkeiten und Bedarfswerte brauchen wir deine ausdrückliche Einwilligung (Gesundheitsdaten).');
  return errs;
}

/** Fehlermeldungen von Firebase verständlich auf Deutsch */
export const INVITE_ONLY_TEXT =
  'Die Registrierung ist nur auf Einladung möglich. Bitte wende dich an die Person, die dir Prepmeup empfohlen hat – sie legt dein Konto an. Danach kannst du dich hier anmelden und über „Passwort vergessen?“ ein eigenes Passwort festlegen.';

export function authErrorText(e: unknown): string {
  const code = (e as { code?: string })?.code ?? '';
  const map: Record<string, string> = {
    'auth/email-already-in-use': 'Für diese E-Mail-Adresse gibt es bereits ein Konto. Melde dich an oder setze dein Passwort zurück.',
    'auth/invalid-email': 'Die E-Mail-Adresse ist ungültig.',
    'auth/weak-password': 'Das Passwort ist zu schwach (mindestens 8 Zeichen, Buchstabe und Ziffer).',
    'auth/password-does-not-meet-requirements': 'Das Passwort erfüllt die Anforderungen nicht.',
    'auth/invalid-credential': 'E-Mail oder Passwort ist falsch.',
    'auth/wrong-password': 'E-Mail oder Passwort ist falsch.',
    'auth/user-not-found': 'E-Mail oder Passwort ist falsch.',
    'auth/user-disabled': 'Dieses Konto ist deaktiviert.',
    'auth/too-many-requests': 'Zu viele Versuche. Bitte warte kurz und versuche es erneut.',
    'auth/network-request-failed': 'Keine Verbindung. Bitte prüfe deine Internetverbindung.',
    'auth/requires-recent-login': 'Bitte melde dich aus Sicherheitsgründen erneut an.',
    'auth/missing-password': 'Bitte gib dein Passwort ein.',
    // Registrierung in Firebase abgeschaltet (Authentication → Settings → Nutzeraktionen): nur auf Einladung
    'auth/admin-restricted-operation': INVITE_ONLY_TEXT,
  };
  return map[code] ?? 'Das hat leider nicht geklappt. Bitte versuche es erneut.';
}

export async function register(auth: Auth, i: RegisterInput): Promise<User> {
  const errs = validateRegistration(i);
  if (errs.length) throw Object.assign(new Error(errs.join(' ')), { code: 'prepmeup/validation', messages: errs });
  const cred = await createUserWithEmailAndPassword(auth, normalizeEmail(i.email), i.password);
  await updateProfile(cred.user, { displayName: i.firstName.trim() });
  auth.languageCode = 'de';
  await sendEmailVerification(cred.user);
  return cred.user;
}

export type LoginResult = { user: User; verified: boolean };

export async function login(auth: Auth, email: string, password: string): Promise<LoginResult> {
  const cred = await signInWithEmailAndPassword(auth, normalizeEmail(email), password);
  return { user: cred.user, verified: cred.user.emailVerified };
}

/** Nach Klick auf den Bestätigungslink: Status neu laden und Token erneuern (für die Datenbankregeln). */
export async function refreshVerification(user: User): Promise<boolean> {
  await user.reload();
  if (user.emailVerified) await user.getIdToken(true);
  return user.emailVerified;
}

export const resendVerification = (user: User) => sendEmailVerification(user);

export async function resetPassword(auth: Auth, email: string): Promise<void> {
  if (!validEmail(email)) throw Object.assign(new Error('Ungültige E-Mail'), { code: 'auth/invalid-email' });
  auth.languageCode = 'de';
  try {
    await sendPasswordResetEmail(auth, normalizeEmail(email));
  } catch (e) {
    // keine Auskunft, ob ein Konto existiert (Schutz vor Konto-Ausspähung)
    if ((e as { code?: string }).code !== 'auth/user-not-found') throw e;
  }
}

export const logout = (auth: Auth) => signOut(auth);

/** Alle persönlichen Daten in Firestore löschen. */
export async function deleteUserData(db: Firestore, uid: string): Promise<number> {
  let n = 0;
  for (const c of USER_COLLECTIONS) {
    const snap = await getDocs(collection(db, 'users', uid, c));
    await Promise.all(snap.docs.map((d) => deleteDoc(d.ref)));
    n += snap.size;
  }
  await deleteDoc(doc(db, 'users', uid)).catch(() => undefined);
  return n;
}

/**
 * Konto endgültig löschen: erneute Anmeldung, Familie verlassen (über leaveFamily des Aufrufers),
 * persönliche Daten löschen, Konto löschen.
 */
export async function deleteAccount(
  auth: Auth,
  db: Firestore,
  password: string,
  beforeDelete?: (uid: string) => Promise<void>,
): Promise<void> {
  const user = auth.currentUser;
  if (!user?.email) throw Object.assign(new Error('Nicht angemeldet'), { code: 'auth/requires-recent-login' });
  await reauthenticateWithCredential(user, EmailAuthProvider.credential(user.email, password));
  if (beforeDelete) await beforeDelete(user.uid);
  await deleteUserData(db, user.uid);
  await deleteUser(user);
}
