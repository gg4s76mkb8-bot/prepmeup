/**
 * Integrationstests gegen die Firebase-Emulatoren:
 * Registrierung, E-Mail-Bestätigung, Anmeldung, Passwort-Reset, Persistenz nach erneutem Anmelden,
 * Synchronisierung zwischen zwei Geräten, Zugriffsregeln (fremde Profile, Admin vs. Erwachsene,
 * Kinderprofile), Einladungen, Rollen, Live-Abhaken der Einkaufsliste, Familie verlassen, Konto löschen.
 */
import { deleteApp, FirebaseApp, initializeApp } from 'firebase/app';
import { applyActionCode, Auth, connectAuthEmulator, getAuth, signOut } from 'firebase/auth';
import { collection, connectFirestoreEmulator, doc, Firestore, getDoc, getDocs, initializeFirestore, setDoc, updateDoc, arrayUnion } from 'firebase/firestore';
import { createStore, StoreApi } from 'zustand/vanilla';
import * as A from '../auth';
import { familyBindings, FamilySlices, personalBindings, PersonalSlices } from '../bindings';
import { SyncEngine } from '../engine';
import * as F from '../familyService';
import { DEFAULT_PERMS, Invite, Member } from '../../domain/family';
import { defaultRules } from '../../domain/rules';
import type { Profile, Recipe, ThemeMode } from '../../domain/types';
import { resolveLoginTheme } from '../../store/device';

const PROJECT = 'demo-prepmeup';
const HOST = '127.0.0.1';
const cfg = { apiKey: 'demo-key', authDomain: `${PROJECT}.firebaseapp.com`, projectId: PROJECT, appId: '1:1:web:1' };

interface Client {
  app: FirebaseApp;
  auth: Auth;
  db: Firestore;
}
const clients: Client[] = [];
let n = 0;
function client(): Client {
  const app = initializeApp(cfg, `c${n++}`);
  const auth = getAuth(app);
  connectAuthEmulator(auth, `http://${HOST}:9099`, { disableWarnings: true });
  const db = initializeFirestore(app, { ignoreUndefinedProperties: true });
  connectFirestoreEmulator(db, HOST, 8080);
  const c = { app, auth, db };
  clients.push(c);
  return c;
}

async function oobCodes(): Promise<{ email: string; requestType: string; oobCode: string }[]> {
  const r = await fetch(`http://${HOST}:9099/emulator/v1/projects/${PROJECT}/oobCodes`);
  return ((await r.json()) as { oobCodes: { email: string; requestType: string; oobCode: string }[] }).oobCodes;
}

async function verify(c: Client, email: string) {
  const codes = (await oobCodes()).filter((o) => o.email === email && o.requestType === 'VERIFY_EMAIL');
  await applyActionCode(c.auth, codes[codes.length - 1].oobCode);
  return A.refreshVerification(c.auth.currentUser!);
}

async function account(name: string, email: string): Promise<Client> {
  const c = client();
  await A.register(c.auth, { firstName: name, email, password: 'Sicher123', acceptPrivacy: true, acceptHealth: true });
  await verify(c, email);
  return c;
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function until(fn: () => boolean | Promise<boolean>, ms = 8000) {
  const t = Date.now();
  while (Date.now() - t < ms) {
    if (await fn()) return;
    await wait(100);
  }
  throw new Error('Zeitüberschreitung');
}
const denied = async (p: Promise<unknown>) => {
  await expect(p).rejects.toMatchObject({ code: 'permission-denied' });
};

const profile = (over: Partial<Profile> = {}): Profile => ({
  sex: 'female',
  age: 35,
  weightKg: 70,
  heightCm: 185,
  condition: 'none',
  proteinFactor: 2,
  proteinTolerance: 10,
  activity: 1.6,
  vegGoalG: 600,
  fruitGoalG: 250,
  fiberGoalG: 30,
  people: 1,
  mealShares: { breakfast: 25, lunch: 35, dinner: 30, snack: 10 },
  dietFilters: [],
  rules: defaultRules(),
  onboarded: true,
  ...over,
});

const personalStore = (): StoreApi<PersonalSlices> =>
  createStore<PersonalSlices>(() => ({
    recipes: {},
    tags: [],
    profile: profile({ onboarded: false }),
    weeks: {},
    pantry: [],
    packs: {},
    checked: {},
    regen: {},
    events: {},
    sport: {},
    extras: {},
    diary: {},
    products: {},
    ownFoods: {},
    ownAlts: {},
    consents: {},
  }));

const familyStore = (over: Partial<FamilySlices> = {}): StoreApi<FamilySlices> =>
  createStore<FamilySlices>(() => ({
    meta: undefined,
    myMemberId: undefined,
    members: {},
    childProfiles: {},
    sharedProfiles: {},
    weeks: {},
    checked: {},
    tasks: {},
    recipes: {},
    events: {},
    lunchboxes: {},
    pantry: {},
    invites: {},
    ...over,
  }));

function syncPersonal(c: Client, store: StoreApi<PersonalSlices>) {
  const e = new SyncEngine(c.db, { uid: c.auth.currentUser!.uid, debounceMs: 50 });
  for (const b of personalBindings(store, c.auth.currentUser!.uid)) e.bind(b);
  store.subscribe(() => e.schedule());
  return e;
}
function syncFamily(c: Client, store: StoreApi<FamilySlices>, myProfile?: () => Profile) {
  const s = store.getState();
  const e = new SyncEngine(c.db, { uid: c.auth.currentUser!.uid, debounceMs: 50 });
  for (const b of familyBindings(store, { uid: c.auth.currentUser!.uid, fid: s.meta!.id, myProfile: myProfile ?? (() => undefined) })) e.bind(b);
  store.subscribe(() => e.schedule());
  return e;
}

const recipe = (id: string, title: string): Recipe => ({
  id,
  title,
  servings: 2,
  minutes: 20,
  category: 'Hauptgericht',
  mealTypes: ['lunch'],
  tags: [],
  ingredients: [{ id: 'i1', name: 'Reis', amount: 150, unit: 'g', foodId: 'reis' }],
  steps: ['Kochen'],
  favorite: false,
  createdAt: 1,
  updatedAt: 1,
});

beforeAll(async () => {
  await fetch(`http://${HOST}:8080/emulator/v1/projects/${PROJECT}/databases/(default)/documents`, { method: 'DELETE' });
  await fetch(`http://${HOST}:9099/emulator/v1/projects/${PROJECT}/accounts`, { method: 'DELETE' });
});

afterAll(async () => {
  for (const c of clients) await deleteApp(c.app).catch(() => undefined);
});

describe('Registrierung & Anmeldung', () => {
  test('Validierung: Vorname, E-Mail, Passwortrichtlinie, Einwilligungen', () => {
    const errs = A.validateRegistration({ firstName: '', email: 'x', password: 'kurz', acceptPrivacy: false, acceptHealth: false });
    expect(errs).toHaveLength(5);
    expect(A.checkPassword('Sicher123').ok).toBe(true);
    expect(A.checkPassword('nurbuchstaben').problems).toContain('mindestens eine Ziffer');
  });

  test('Registrierung → Bestätigungs-Mail → unbestätigt kein Datenzugriff → nach Bestätigung Zugriff', async () => {
    const c = client();
    const user = await A.register(c.auth, { firstName: 'Lena', email: 'Lena@Example.com', password: 'Sicher123', acceptPrivacy: true, acceptHealth: true });
    expect(user.displayName).toBe('Lena');
    expect(user.email).toBe('lena@example.com');
    expect(user.emailVerified).toBe(false);
    expect((await oobCodes()).some((o) => o.email === 'lena@example.com' && o.requestType === 'VERIFY_EMAIL')).toBe(true);
    await denied(setDoc(doc(c.db, 'users', user.uid, 'state', 'profile'), { v: '{}' }));
    expect(await verify(c, 'lena@example.com')).toBe(true);
    await setDoc(doc(c.db, 'users', user.uid, 'state', 'profile'), { v: '{}' });
    await A.logout(c.auth);
    expect(c.auth.currentUser).toBeNull();
  });

  test('doppelte E-Mail, falsches Passwort, Passwort zurücksetzen', async () => {
    const c = client();
    await expect(A.register(c.auth, { firstName: 'X', email: 'lena@example.com', password: 'Sicher123', acceptPrivacy: true, acceptHealth: true })).rejects.toMatchObject({
      code: 'auth/email-already-in-use',
    });
    await expect(A.login(c.auth, 'lena@example.com', 'Falsch123')).rejects.toBeTruthy();
    await A.resetPassword(c.auth, 'lena@example.com');
    await A.resetPassword(c.auth, 'gibtsnicht@example.com'); // keine Auskunft über Konten
    expect((await oobCodes()).some((o) => o.email === 'lena@example.com' && o.requestType === 'PASSWORD_RESET')).toBe(true);
    const r = await A.login(c.auth, 'LENA@example.com ', 'Sicher123');
    expect(r.verified).toBe(true);
    expect(A.authErrorText({ code: 'auth/invalid-credential' })).toMatch(/falsch/);
  });
});

describe('Persistenz & Sync zwischen Geräten', () => {
  test('Profil, Rezepte und Pläne bleiben nach Ab-/Anmeldung erhalten und erscheinen auf dem iPad', async () => {
    const phone = await account('Mara', 'mara@example.com');
    const uid = phone.auth.currentUser!.uid;
    const s1 = personalStore();
    const e1 = syncPersonal(phone, s1);
    await e1.whenReady();
    s1.setState({
      profile: profile({
        name: 'Mara',
        birthDate: '1990-03-14',
        age: 36,
        goal: 'recomp',
        bodyGoals: ['muscle', 'maintain', 'healthy'],
        lifeGoals: ['family', 'mealprep'],
        prefs: ['highProtein', 'lowMeat', 'lowSugar'],
        meatMealsPerWeek: 2,
        heightCm: 176,
        weightKg: 70.5,
        intolerances: ['histamine'],
        theme: 'harbor',
      }),
      recipes: {
        r1: {
          ...recipe('r1', 'Reis-Bowl'),
          photoUri: 'file:///lokal.jpg',
          ingredients: [...recipe('r1', 'Reis-Bowl').ingredients, { id: 'bp', name: 'Backpulver', amount: 0.5, unit: 'Päckchen', unitSize: { amount: 16, unit: 'g' }, foodId: 'backpulver' }],
        },
      },
      weeks: { '2026-12-14': { accepted: { weekStart: '2026-12-14', entries: [{ id: 'e1', day: 0, slot: 'lunch', recipeId: 'r1', servings: 1, pinned: false }], batches: [], createdAt: 1, auto: false } } },
      sport: { s1: { id: 's1', personId: 'me', sport: 'strength', date: '2026-12-15', minutes: 60, intensity: 'moderate', goal: 'strength', recurrence: 'weekly', updatedAt: 1 } },
    });
    await e1.flush();

    // zweites Gerät (iPad), gleiches Konto
    const ipad = client();
    await A.login(ipad.auth, 'mara@example.com', 'Sicher123');
    const s2 = personalStore();
    const e2 = syncPersonal(ipad, s2);
    await e2.whenReady();
    expect(s2.getState().profile.name).toBe('Mara');
    expect(s2.getState().profile.theme).toBe('harbor');
    expect(s2.getState().profile.prefs).toEqual(['highProtein', 'lowMeat', 'lowSugar']);
    expect(s2.getState().profile.meatMealsPerWeek).toBe(2);
    expect(s2.getState().profile.weightKg).toBe(70.5);
    expect(s2.getState().profile.intolerances).toEqual(['histamine']);
    expect(s2.getState().profile.bodyGoals).toEqual(['muscle', 'maintain', 'healthy']);
    expect(s2.getState().profile.lifeGoals).toEqual(['family', 'mealprep']);
    expect(s2.getState().profile.birthDate).toBe('1990-03-14');
    const bp = s2.getState().recipes.r1.ingredients.find((i) => i.id === 'bp')!;
    expect(bp.unit).toBe('Päckchen');
    expect(bp.amount).toBe(0.5);
    expect(bp.unitSize).toEqual({ amount: 16, unit: 'g' });
    expect(s2.getState().recipes.r1.title).toBe('Reis-Bowl');
    expect(s2.getState().recipes.r1.photoUri).toBeUndefined(); // lokale Fotos bleiben auf dem Gerät
    expect(s2.getState().weeks['2026-12-14'].accepted?.entries).toHaveLength(1);
    expect(s2.getState().sport.s1.recurrence).toBe('weekly');

    // Änderung am iPad erscheint live am Smartphone (lokales Foto bleibt dort erhalten)
    s2.setState({ profile: { ...s2.getState().profile, weightKg: 72 }, recipes: { r1: { ...s2.getState().recipes.r1, favorite: true } } });
    await e2.flush();
    await until(() => s1.getState().profile.weightKg === 72 && s1.getState().recipes.r1.favorite);
    expect(s1.getState().recipes.r1.photoUri).toBe('file:///lokal.jpg');

    // Löschen eines Rezepts wird übertragen
    s1.setState({ recipes: {} });
    await e1.flush();
    await until(() => !s2.getState().recipes.r1);

    // Abmelden und neu anmelden: alles kommt aus dem Konto zurück
    e1.stop();
    e2.stop();
    await signOut(phone.auth);
    await A.login(phone.auth, 'mara@example.com', 'Sicher123');
    const s3 = personalStore();
    const e3 = syncPersonal(phone, s3);
    await e3.whenReady();
    expect(s3.getState().profile.weightKg).toBe(72);
    expect(s3.getState().profile.goal).toBe('recomp');
    expect(Object.keys(s3.getState().recipes)).toHaveLength(0);
    e3.stop();
    expect(uid).toBe(phone.auth.currentUser!.uid);
  });

  test('Farbschema vom Startbildschirm: Registrierung übernimmt es, Login lädt das Profilschema, Neuauswahl gewinnt', async () => {
    // Login-Logik wie in session.attach, auf einem Gerät mit eigener Startbildschirm-Auswahl
    const login = (s: StoreApi<PersonalSlices>, device: { theme: ThemeMode; pendingPick: boolean }) => {
      const p = s.getState().profile;
      const r = resolveLoginTheme({ deviceTheme: device.theme, pendingPick: device.pendingPick, profileTheme: p.theme, onboarded: !!p.onboarded });
      if (r.writeProfile) s.setState({ profile: { ...p, theme: r.theme } });
      return r.theme;
    };
    // Registrierung auf dem Smartphone mit „Harbor Blue“ auf dem Startbildschirm
    const phone = await account('Lio', 'lio@example.com');
    const s1 = personalStore();
    const e1 = syncPersonal(phone, s1);
    await e1.whenReady();
    expect(login(s1, { theme: 'harbor', pendingPick: true })).toBe('harbor');
    s1.setState({ profile: { ...s1.getState().profile, onboarded: true } });
    await e1.flush();

    // iPad (Gerät steht noch auf Candy, keine bewusste Wahl): Profilschema wird geladen
    const ipad = client();
    await A.login(ipad.auth, 'lio@example.com', 'Sicher123');
    const s2 = personalStore();
    const e2 = syncPersonal(ipad, s2);
    await e2.whenReady();
    expect(login(s2, { theme: 'candy', pendingPick: false })).toBe('harbor');

    // bewusste Neuauswahl „Candy Pink“ auf dem Login-Bildschirm des iPads → Profil und Smartphone folgen
    e2.stop();
    const s3 = personalStore();
    const e3 = syncPersonal(ipad, s3);
    await e3.whenReady();
    expect(login(s3, { theme: 'candy', pendingPick: true })).toBe('candy');
    await e3.flush();
    await until(() => s1.getState().profile.theme === 'candy');
    e1.stop();
    e3.stop();
  });

  test('Ernährungstagebuch: gespeichertes Produkt und Einträge erscheinen auf dem zweiten Gerät', async () => {
    const phone = await account('Lina', 'lina@example.com');
    const s1 = personalStore();
    const e1 = syncPersonal(phone, s1);
    await e1.whenReady();
    const joghurt = { id: '04012345678901', barcode: '04012345678901', name: 'Skyr Natur', brand: 'Hof', source: 'manual' as const, unit: 'g' as const, per100: { kcal: 63, protein: 11, carbs: 4, fat: 0.2 }, packageSize: 450, manual: ['protein' as const], updatedAt: 1 };
    const entry = { id: 'd1', date: '2026-12-26', slot: 'breakfast' as const, kind: 'product' as const, label: 'Skyr Natur', amount: 150, unit: 'g' as const, productId: joghurt.id, nutr: { kcal: 94.5, protein: 16.5, carbs: 6, fat: 0.3 }, basis: joghurt.per100, createdAt: 1, updatedAt: 1 };
    s1.setState({ products: { [joghurt.id]: joghurt }, diary: { d1: entry } });
    await e1.flush();

    const ipad = client();
    await A.login(ipad.auth, 'lina@example.com', 'Sicher123');
    const s2 = personalStore();
    const e2 = syncPersonal(ipad, s2);
    await e2.whenReady();
    // Barcode bleibt Text mit führender Null, Werte und Korrekturen bleiben erhalten
    expect(s2.getState().products['04012345678901']).toMatchObject({ name: 'Skyr Natur', per100: { protein: 11 }, manual: ['protein'] });
    expect(s2.getState().diary.d1.nutr.protein).toBe(16.5);
    // Korrektur am Produkt auf dem iPad: der frühere Eintrag behält seine Werte
    s2.setState({ products: { ...s2.getState().products, [joghurt.id]: { ...joghurt, per100: { ...joghurt.per100, protein: 10 }, updatedAt: 2 } } });
    await e2.flush();
    await until(() => s1.getState().products[joghurt.id]?.per100.protein === 10);
    expect(s1.getState().diary.d1.nutr.protein).toBe(16.5);
    // Löschen eines Eintrags kommt auf dem anderen Gerät an
    s1.setState({ diary: {} });
    await e1.flush();
    await until(() => s2.getState().diary.d1 === undefined);
    e1.stop();
    e2.stop();
  });

  test('Ernährungstagebuch: gelöschte Einträge kommen nach Neustart oder auf einem anderen Gerät nicht zurück', async () => {
    const phone = await account('Mareike', 'mareike-tb@example.com');
    const s1 = personalStore();
    const e1 = syncPersonal(phone, s1);
    await e1.whenReady();
    const entry = { id: 'd2', date: '2026-12-27', slot: 'snack' as const, kind: 'recipe' as const, label: 'Himbeerkuchen', amount: 1, unit: 'piece' as const, recipeId: 'r_kuchen', plan: { week: '2026-12-21', entryId: 'e7' }, nutr: { kcal: 280, protein: 5 }, basis: { kcal: 280, protein: 5 }, createdAt: 1, updatedAt: 1 };
    s1.setState({ diary: { d2: entry } });
    await e1.flush();
    const ipad = client();
    await A.login(ipad.auth, 'mareike-tb@example.com', 'Sicher123');
    const s2 = personalStore();
    const e2 = syncPersonal(ipad, s2);
    await e2.whenReady();
    expect(s2.getState().diary.d2?.deletedAt).toBeUndefined();
    // Löschen, App wird geschlossen, bevor der Abgleich lief
    e1.stop();
    s1.setState({ diary: { d2: { ...entry, deletedAt: 50, updatedAt: 50 } } });
    // Neustart mit dem gespeicherten Gerätestand: der ältere Serverstand bringt den Eintrag nicht zurück
    const s3 = personalStore();
    s3.setState({ diary: s1.getState().diary });
    const e3 = syncPersonal(phone, s3);
    await e3.whenReady();
    await e3.flush();
    expect(s3.getState().diary.d2.deletedAt).toBe(50);
    await until(() => s2.getState().diary.d2?.deletedAt === 50);
    // Rückgängig auf dem iPad: Eintrag mit allen Werten wieder da, auch auf dem Smartphone
    const { deletedAt: _x, ...restored } = s2.getState().diary.d2;
    s2.setState({ diary: { d2: { ...restored, updatedAt: 60 } } });
    await e2.flush();
    await until(() => s3.getState().diary.d2?.deletedAt === undefined && s3.getState().diary.d2?.nutr.kcal === 280);
    e2.stop();
    e3.stop();
  });

  test('Eigene Zutatenalternativen werden dauerhaft gespeichert und auf dem zweiten Gerät angeboten', async () => {
    const phone = await account('Jule', 'jule@example.com');
    const s1 = personalStore();
    const e1 = syncPersonal(phone, s1);
    await e1.whenReady();
    const food = { id: 'own_feta_laktosefrei', name: 'Feta laktosefrei', baseId: 'feta', per100: { protein: 16, kcal: 260 }, props: { lactoseFree: true, glutenFree: true, vegan: false }, updatedAt: 1 };
    const alt = { id: 'feta>own_feta_laktosefrei', from: 'feta', foodId: food.id, ratio: 0.75, createdAt: 1, updatedAt: 1 };
    s1.setState({ ownFoods: { [food.id]: food }, ownAlts: { [alt.id]: alt } });
    await e1.flush();
    const ipad = client();
    await A.login(ipad.auth, 'jule@example.com', 'Sicher123');
    const s2 = personalStore();
    const e2 = syncPersonal(ipad, s2);
    await e2.whenReady();
    expect(s2.getState().ownFoods[food.id]).toMatchObject({ name: 'Feta laktosefrei', baseId: 'feta', props: { lactoseFree: true } });
    expect(s2.getState().ownFoods[food.id].per100.carbs).toBeUndefined();
    expect(s2.getState().ownAlts[alt.id]).toMatchObject({ from: 'feta', ratio: 0.75 });
    // Entfernen auf dem iPad kommt am Smartphone an
    s2.setState({ ownAlts: {} });
    await e2.flush();
    await until(() => s1.getState().ownAlts[alt.id] === undefined);
    e1.stop();
    e2.stop();
  });

  test('kein Zugriff auf fremde Profile', async () => {
    const a = await account('Anna', 'anna@example.com');
    const b = await account('Ben', 'ben@example.com');
    const ua = a.auth.currentUser!.uid;
    await setDoc(doc(a.db, 'users', ua, 'state', 'profile'), { v: JSON.stringify(profile({ name: 'Anna' })) });
    await denied(getDoc(doc(b.db, 'users', ua, 'state', 'profile')));
    await denied(getDocs(collection(b.db, 'users', ua, 'recipes')));
    await denied(setDoc(doc(b.db, 'users', ua, 'recipes', 'x'), { v: '{}' }));
    await denied(getDocs(collection(b.db, 'users', ua, 'products')));
    await denied(getDocs(collection(b.db, 'users', ua, 'diary')));
    await denied(getDocs(collection(b.db, 'users', ua, 'ownalts')));
  });
});

describe('Familie: Rollen, Einladungen, Datenschutz, Live-Sync', () => {
  let admin: Client;
  let partner: Client;
  let outsider: Client;
  let fid: string;
  let fa: StoreApi<FamilySlices>;
  let fb: StoreApi<FamilySlices>;
  let ea: SyncEngine;
  let eb: SyncEngine;
  let invite: Invite;
  const childId = 'k_mia';

  beforeAll(async () => {
    admin = await account('Julia', 'julia@example.com');
    partner = await account('Tom', 'tom@example.com');
    outsider = await account('Eve', 'eve@example.com');
  });

  test('Admin legt Familie an, Kind ohne Login, Einladung per E-Mail', async () => {
    const uid = admin.auth.currentUser!.uid;
    fid = 'f_test';
    const now = Date.now();
    const me: Member = { id: uid, uid, name: 'Julia', role: 'admin', relation: 'self', email: 'julia@example.com', status: 'active', share: 'planning', perms: { ...DEFAULT_PERMS.admin }, joinedAt: now };
    const meta = { id: fid, name: 'Familie Sommer', ownerUid: uid, adminUids: [uid], memberUids: [uid], createdAt: now, updatedAt: now };
    await F.createFamilyRemote(admin.db, meta, me);
    const child: Member = { id: childId, name: 'Mia', role: 'child', relation: 'child', status: 'active', share: 'planning', perms: { ...DEFAULT_PERMS.child }, joinedAt: now + 1 };
    invite = { id: `${fid}__tom@example.com`, familyId: fid, familyName: 'Familie Sommer', email: 'tom@example.com', role: 'adult', relation: 'partner', invitedBy: uid, createdAt: now, status: 'open' };
    fa = familyStore({
      meta,
      myMemberId: uid,
      members: { [uid]: me, [childId]: child },
      childProfiles: { [childId]: profile({ name: 'Mia', age: 6, weightKg: 21, heightCm: 118, intolerances: ['nutAllergy'] }) },
      invites: { [invite.id]: invite },
    });
    ea = syncFamily(admin, fa);
    await ea.whenReady();
    await ea.flush();
    const snap = await getDoc(doc(admin.db, 'families', fid, 'profiles', childId));
    expect(snap.data()?.kind).toBe('child');
  });

  test('Außenstehende sehen nichts und können nicht beitreten', async () => {
    await denied(getDoc(doc(outsider.db, 'families', fid)));
    await denied(getDocs(collection(outsider.db, 'families', fid, 'members')));
    await denied(updateDoc(doc(outsider.db, 'families', fid), { memberUids: arrayUnion(outsider.auth.currentUser!.uid) }));
    await denied(getDoc(doc(outsider.db, 'invites', invite.id)));
    expect(await F.myOpenInvites(outsider.db, 'eve@example.com')).toHaveLength(0);
  });

  test('Partner findet Einladung und tritt mit der eingeladenen Rolle bei', async () => {
    const list = await F.myOpenInvites(partner.db, 'tom@example.com');
    expect(list.map((i) => i.familyName)).toEqual(['Familie Sommer']);
    // eigene Rolle hochstufen ist nicht möglich
    await expect(F.acceptInvite(partner.db, { uid: partner.auth.currentUser!.uid, email: 'tom@example.com', name: 'Tom' }, { ...list[0], role: 'coadmin' })).rejects.toBeTruthy();
    const m = await F.acceptInvite(partner.db, { uid: partner.auth.currentUser!.uid, email: 'tom@example.com', name: 'Tom' }, list[0]);
    expect(m.role).toBe('adult');
    const fam = await F.findMyFamily(partner.db, partner.auth.currentUser!.uid);
    expect(fam?.id).toBe(fid);
    expect((await getDoc(doc(admin.db, 'invites', invite.id))).data()?.status).toBe('accepted');
    // Einladung nicht doppelt verwendbar: zweiter Beitritt eines anderen Kontos scheitert
    await denied(updateDoc(doc(outsider.db, 'families', fid), { memberUids: arrayUnion(outsider.auth.currentUser!.uid) }));
  });

  test('Datenschutz: Kinderprofil nur für Organisatoren, Admin sieht Partnerprofil nur nach Freigabe', async () => {
    const tom = partner.auth.currentUser!.uid;
    fb = familyStore({ meta: (await F.findMyFamily(partner.db, tom))!, myMemberId: tom });
    let tomProfile = profile({ name: 'Tom', sex: 'male', weightKg: 85, intolerances: ['lactose'] });
    eb = syncFamily(partner, fb, () => tomProfile);
    await eb.whenReady();
    await until(() => !!fb.getState().members[childId] && !!fb.getState().members[tom]);
    // Partner sieht Mitglieder (inkl. Planungsdaten), aber kein Kinderprofil
    await denied(getDoc(doc(partner.db, 'families', fid, 'profiles', childId)));
    expect(fb.getState().childProfiles[childId]).toBeUndefined();
    // Partner darf Rolle/Rechte nicht selbst ändern
    const myDoc = doc(partner.db, 'families', fid, 'members', tom);
    await denied(updateDoc(myDoc, { role: 'coadmin' }));
    await denied(updateDoc(myDoc, { perms: { plan: true, shopping: true, recipes: true, extra: true } }));
    // ohne Freigabe kann der Admin Toms Profil nicht lesen
    await denied(getDoc(doc(admin.db, 'families', fid, 'profiles', tom)));
    // Tom gibt sein Profil frei → Admin sieht es
    fb.setState({ members: { ...fb.getState().members, [tom]: { ...fb.getState().members[tom], share: 'full' } } });
    await eb.flush();
    const shared = await getDoc(doc(admin.db, 'families', fid, 'profiles', tom));
    expect(JSON.parse(shared.data()!.v).name).toBe('Tom');
    // Freigabe zurückziehen → Profil wird gelöscht
    fb.setState({ members: { ...fb.getState().members, [tom]: { ...fb.getState().members[tom], share: 'planning' } } });
    tomProfile = { ...tomProfile };
    await eb.flush();
    await until(async () => !(await getDoc(doc(admin.db, 'families', fid, 'profiles', tom)).catch(() => ({ exists: () => false }))).exists());
    // fremdes Profil schreiben/als Kind tarnen geht nicht
    await denied(setDoc(doc(partner.db, 'families', fid, 'profiles', childId), { v: '{}', kind: 'child', share: 'none', ownerUid: null }));
  });

  test('Einkaufsliste: gleichzeitiges Abhaken auf zwei Geräten wird live zusammengeführt', async () => {
    const w = '2026-12-14';
    fa.setState({ checked: { [w]: { ...(fa.getState().checked[w] ?? {}), 'food:reis': '300g' } } });
    fb.setState({ checked: { [w]: { ...(fb.getState().checked[w] ?? {}), 'food:brokkoli': '500g' } } });
    await Promise.all([ea.flush(), eb.flush()]);
    await until(() => fa.getState().checked[w]?.['food:brokkoli'] === '500g' && fb.getState().checked[w]?.['food:reis'] === '300g');
    // Papa hakt im Laden ab, Mama sieht es
    fb.setState({ checked: { [w]: { ...fb.getState().checked[w], 'food:milch_lf': '1l' } } });
    await eb.flush();
    await until(() => fa.getState().checked[w]?.['food:milch_lf'] === '1l');
    // Haken entfernen
    const { ['food:reis']: _r, ...rest } = fa.getState().checked[w];
    fa.setState({ checked: { [w]: rest } });
    await ea.flush();
    await until(() => fb.getState().checked[w]?.['food:reis'] === undefined);
  });

  test('Einkaufsliste: eigene Artikel – hinzufügen, bearbeiten, abhaken und löschen auf zwei Geräten', async () => {
    const D = '_items';
    const item = (o: Record<string, unknown>) => JSON.stringify({ week: '2026-12-14', createdAt: 1, updatedAt: 1, ...o });
    fa.setState({ checked: { ...fa.getState().checked, [D]: { ...(fa.getState().checked[D] ?? {}), k1: item({ id: 'k1', name: 'Klopapier', aisle: 'Haushalt' }) } } });
    fb.setState({ checked: { ...fb.getState().checked, [D]: { ...(fb.getState().checked[D] ?? {}), z1: item({ id: 'z1', name: 'Zahnpasta', aisle: 'Drogerie & Hygiene' }) } } });
    await Promise.all([ea.flush(), eb.flush()]);
    await until(() => !!fa.getState().checked[D]?.z1 && !!fb.getState().checked[D]?.k1);
    // Bearbeiten (Menge) und Abhaken auf dem anderen Gerät
    fb.setState({ checked: { ...fb.getState().checked, [D]: { ...fb.getState().checked[D], k1: item({ id: 'k1', name: 'Klopapier', aisle: 'Haushalt', amount: 2, unit: 'Packung', done: true, doneWeek: '2026-12-14' }) } } });
    await eb.flush();
    await until(() => JSON.parse(fa.getState().checked[D]?.k1 ?? '{}').amount === 2);
    expect(JSON.parse(fa.getState().checked[D].k1).done).toBe(true);
    // Löschen
    const { z1: _z, ...rest } = fa.getState().checked[D];
    fa.setState({ checked: { ...fa.getState().checked, [D]: rest } });
    await ea.flush();
    await until(() => fb.getState().checked[D]?.z1 === undefined);
  });

  test('Rechte: Wochenplan nur mit Planungsrecht; Aufgaben erledigen dürfen alle', async () => {
    const tom = partner.auth.currentUser!.uid;
    // Admin entzieht Tom das Planungsrecht
    fa.setState({ members: { ...fa.getState().members, [tom]: { ...fa.getState().members[tom], perms: { plan: false, shopping: true, recipes: true } } } });
    await ea.flush();
    await until(() => fb.getState().members[tom]?.perms.plan === false);
    await denied(setDoc(doc(partner.db, 'families', fid, 'weeks', 'x'), { v: '{}' }));
    fa.setState({ tasks: { t1: { id: 't1', title: 'Wocheneinkauf', kind: 'shop', done: false } } });
    await ea.flush();
    await until(() => !!fb.getState().tasks.t1);
    fb.setState({ tasks: { t1: { ...fb.getState().tasks.t1, done: true, doneBy: tom } } });
    await eb.flush();
    await until(() => fa.getState().tasks.t1?.done === true);
  });

  test('Familie verlassen; Admin kann nicht ohne Nachfolge gehen', async () => {
    await expect(F.leaveFamilyRemote(admin.db, fid, admin.auth.currentUser!.uid)).rejects.toMatchObject({ code: 'prepmeup/needs-admin' });
    eb.stop();
    await F.leaveFamilyRemote(partner.db, fid, partner.auth.currentUser!.uid);
    expect(await F.findMyFamily(partner.db, partner.auth.currentUser!.uid)).toBeUndefined();
    await denied(getDocs(collection(partner.db, 'families', fid, 'members')));
    ea.stop();
    await F.deleteFamilyRemote(admin.db, fid);
    expect(await F.findMyFamily(admin.db, admin.auth.currentUser!.uid)).toBeUndefined();
  });
});

describe('Konto löschen', () => {
  test('löscht alle persönlichen Daten und das Konto', async () => {
    const c = await account('Tina', 'tina@example.com');
    const uid = c.auth.currentUser!.uid;
    await setDoc(doc(c.db, 'users', uid, 'recipes', 'r1'), { v: '{}' });
    await expect(A.deleteAccount(c.auth, c.db, 'Falsch999')).rejects.toBeTruthy();
    await A.deleteAccount(c.auth, c.db, 'Sicher123');
    expect(c.auth.currentUser).toBeNull();
    const again = client();
    await expect(A.login(again.auth, 'tina@example.com', 'Sicher123')).rejects.toBeTruthy();
  });
});
