/**
 * Sitzung: verbindet Anmeldung, lokale Speicherung und Synchronisierung.
 *
 * - Ohne Firebase-Konfiguration: lokaler Modus (Daten nur auf diesem Gerät).
 * - Angemeldet + E-Mail bestätigt: Daten liegen je Konto (lokaler Cache `prepmeup-u-{uid}`) und werden
 *   live mit Firestore synchronisiert – Smartphone und iPad sehen denselben Stand.
 * - Beim ersten Anmelden werden bisher lokal erfasste Daten ins Konto übernommen.
 * - Beim Abmelden wird der lokale Stand geleert; nach erneuter Anmeldung kommt alles aus dem Konto zurück.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { configureMedia, onMediaIssue, refreshPhotos } from '../media/photos';
import { migrateRecipePhotos, watchRecipePhotos } from '../media/recipePhotos';
import { useUi } from '../ui/uiStore';
import { onAuthStateChanged, User } from 'firebase/auth';
import { doc, onSnapshot, Unsubscribe } from 'firebase/firestore';
import { create } from 'zustand';
import { Invite, Member, planningInfoFrom } from '../domain/family';
import { initialState, useStore } from '../store/store';
import { familyInitial, FamilyMeta, useFamily } from '../store/family';
import { resolveLoginTheme, useDevice } from '../store/device';
import type { ThemeMode } from '../domain/types';
import { familyBindings, personalBindings } from './bindings';
import { SyncEngine, stableJson, SyncStatus } from './engine';
import { backendConfigured, getBackend } from './firebase';
import * as auth from './auth';
import * as fam from './familyService';

export type SessionMode = 'local' | 'checking' | 'signedOut' | 'unverified' | 'loading' | 'ready';

export interface SessionUser {
  uid: string;
  email: string;
  name: string;
  verified: boolean;
}

interface SessionState {
  mode: SessionMode;
  user?: SessionUser;
  sync: SyncStatus | 'off';
  invites: Invite[];
  error?: string;
  /** Hinweis nach dem Entfernen aus einer Familie o. Ä. */
  notice?: string;
}

export const useSession = create<SessionState>(() => ({
  mode: backendConfigured() ? 'checking' : 'local',
  sync: 'off',
  invites: [],
}));

const ANON_KEYS = { personal: 'prepmeup-v1', family: 'prepmeup-family-v1' };
const userKeys = (uid: string) => ({ personal: `prepmeup-u-${uid}`, family: `prepmeup-family-u-${uid}` });

let personalEngine: SyncEngine | undefined;
let familyEngine: SyncEngine | undefined;
let familyKey = '';
let unsubs: (() => void)[] = [];
let familyUnsubs: (() => void)[] = [];
let currentUid: string | undefined;

/** lokalen Speicher auf das Konto umstellen (bzw. zurück auf anonym) */
export async function switchStorage(uid: string | undefined): Promise<void> {
  const keys = uid ? userKeys(uid) : ANON_KEYS;
  const existing = uid ? await AsyncStorage.getItem(keys.personal) : null;
  if (!uid || existing) {
    // fremde Daten nie vermischen: zuerst leeren, dann den Stand dieses Kontos laden
    useStore.setState({ ...initialState() });
    useFamily.setState({ ...familyInitial() });
  }
  useStore.persist.setOptions({ name: keys.personal });
  useFamily.persist.setOptions({ name: keys.family });
  await useStore.persist.rehydrate();
  await useFamily.persist.rehydrate();
  if (uid && !existing) {
    // erste Anmeldung auf diesem Gerät: bisher lokal erfasste Daten übernehmen und speichern
    useStore.setState({ hydrated: true });
    useFamily.setState({ hydrated: true });
    await AsyncStorage.multiRemove([ANON_KEYS.personal, ANON_KEYS.family]);
  }
}

function stopFamily() {
  familyUnsubs.forEach((u) => u());
  familyUnsubs = [];
  familyEngine?.stop();
  familyEngine = undefined;
  familyKey = '';
}

function stopAll() {
  configureMedia(undefined);
  stopFamily();
  unsubs.forEach((u) => u());
  unsubs = [];
  personalEngine?.stop();
  personalEngine = undefined;
}

const isOrganizerMember = (m?: Member) => !!m && (m.role === 'admin' || m.role === 'coadmin') && m.status === 'active';

/** Planungsdaten (Regeln, Portionsfaktor) aus den Profilen ableiten – nur bei Änderung schreiben. */
export function refreshPlanning(): void {
  const f = useFamily.getState();
  if (!f.meta) return;
  const profile = useStore.getState().profile;
  const members = { ...f.members };
  let changed = false;
  const me = f.myMemberId ? members[f.myMemberId] : undefined;
  if (me) {
    const planning = planningInfoFrom(profile, me.share);
    const name = profile.name?.trim() || me.name;
    if (stableJson(planning) !== stableJson(me.planning) || name !== me.name) {
      members[me.id] = { ...me, planning, name };
      changed = true;
    }
  }
  if (isOrganizerMember(me)) {
    for (const [id, p] of Object.entries(f.childProfiles)) {
      const m = members[id];
      if (!m || m.role !== 'child') continue;
      const planning = planningInfoFrom(p, 'planning');
      if (stableJson(planning) !== stableJson(m.planning)) {
        members[id] = { ...m, planning };
        changed = true;
      }
    }
  }
  if (changed) useFamily.setState({ members });
}

/** lokale Hilfen, die auch ohne Konto laufen */
export function startLocalHelpers(): () => void {
  let last = '';
  const run = () => {
    const f = useFamily.getState();
    const key = stableJson([useStore.getState().profile, f.myMemberId && f.members[f.myMemberId]?.share, f.childProfiles]);
    if (key === last) return;
    last = key;
    refreshPlanning();
  };
  const a = useStore.subscribe(run);
  const b = useFamily.subscribe(run);
  run();
  // Rezeptfotos: Altbestand in den Medienspeicher übernehmen; Fehler beim Hochladen verständlich melden
  onMediaIssue((msg) => useUi.getState().showToast(msg));
  const migrate = () => void migrateRecipePhotos();
  if (useStore.persist.hasHydrated()) migrate();
  const c = useStore.persist.onFinishHydration(migrate);
  return () => {
    a();
    b();
    c();
  };
}

function startFamilyEngine(uid: string) {
  const b = getBackend();
  const f = useFamily.getState();
  if (!b || !f.meta) return;
  const me = f.myMemberId ? f.members[f.myMemberId] : undefined;
  const key = `${f.meta.id}|${isOrganizerMember(me)}`;
  if (key === familyKey && familyEngine) return;
  stopFamily();
  familyKey = key;
  const fid = f.meta.id;
  const engine = new SyncEngine(b.db, {
    uid,
    onStatus: (s) => useSession.setState({ sync: s }),
    onError: (e) => console.warn('[family-sync]', e),
  });
  familyEngine = engine;
  for (const bd of familyBindings(useFamily, { uid, fid, myProfile: () => useStore.getState().profile })) engine.bind(bd);
  familyUnsubs.push(useFamily.subscribe(() => engine.schedule()));
  familyUnsubs.push(useStore.subscribe((s, prev) => s.profile !== prev.profile && engine.schedule()));

  // Familiendokument (Name, Admins, Mitglieder) beobachten
  let lastRemote = '';
  const unsubMeta: Unsubscribe = onSnapshot(
    doc(b.db, 'families', fid),
    (snap) => {
      if (!snap.exists() || !(snap.data().memberUids as string[]).includes(uid)) {
        stopFamily();
        useFamily.getState().clear();
        useSession.setState({ notice: 'Du bist nicht mehr Mitglied dieser Familie. Deine persönlichen Daten bleiben erhalten.' });
        return;
      }
      const meta = { id: fid, ...(snap.data() as Omit<FamilyMeta, 'id'>) };
      lastRemote = stableJson(fam.metaDoc(meta));
      if (stableJson(fam.metaDoc(useFamily.getState().meta ?? meta)) !== lastRemote) useFamily.setState({ meta });
    },
    () => undefined,
  );
  familyUnsubs.push(unsubMeta);
  let t: ReturnType<typeof setTimeout> | undefined;
  familyUnsubs.push(
    useFamily.subscribe((s) => {
      // Rollenwechsel → Bindungen neu aufbauen
      const m = s.myMemberId ? s.members[s.myMemberId] : undefined;
      if (s.meta && `${s.meta.id}|${isOrganizerMember(m)}` !== familyKey) {
        const old = familyEngine;
        void (old ? old.flush() : Promise.resolve()).then(() => startFamilyEngine(uid));
        return;
      }
      if (!s.meta || !isOrganizerMember(m) || !lastRemote) return;
      if (stableJson(fam.metaDoc(s.meta)) === lastRemote) return;
      if (t) clearTimeout(t);
      const meta = s.meta;
      t = setTimeout(() => void fam.pushMeta(b.db, meta).catch((e) => console.warn('[family-meta]', e)), 300);
    }),
  );
}

/** Familie des Kontos suchen bzw. eine lokal angelegte Familie hochladen */
export async function connectFamily(user: SessionUser): Promise<void> {
  const b = getBackend();
  if (!b) return;
  const remote = await fam.findMyFamily(b.db, user.uid).catch(() => undefined);
  const local = useFamily.getState();
  if (remote) {
    if (local.meta?.id !== remote.id) useFamily.setState({ ...familyInitial() });
    useFamily.setState({ meta: remote, myMemberId: user.uid });
  } else if (local.meta && (local.meta.ownerUid === user.uid || local.meta.ownerUid === 'me' || local.meta.ownerUid === 'local')) {
    // lokal (ohne Konto) angelegte Familie ins Konto übernehmen
    const oldId = local.myMemberId ?? 'me';
    const meMember = local.members[oldId];
    const members = { ...local.members };
    delete members[oldId];
    const admin: Member = { ...(meMember ?? { role: 'admin', relation: 'self', status: 'active', share: 'planning', perms: { plan: true, shopping: true, recipes: true }, joinedAt: Date.now(), name: user.name }), id: user.uid, uid: user.uid, email: user.email, role: 'admin', name: user.name || meMember?.name || 'Ich' } as Member;
    members[user.uid] = admin;
    const meta: FamilyMeta = { ...local.meta, ownerUid: user.uid, adminUids: [user.uid], memberUids: [user.uid], updatedAt: Date.now() };
    await fam.createFamilyRemote(b.db, meta, admin);
    // Zuordnungen vom alten Platzhalter auf das Konto umschreiben
    const remap = (id?: string) => (id === oldId ? user.uid : id);
    const weeks = Object.fromEntries(
      Object.entries(local.weeks).map(([w, p]) => [
        w,
        {
          ...p,
          entries: p.entries.map((e) => ({
            ...e,
            people: e.people?.map((x) => remap(x)!),
            portions: e.portions ? Object.fromEntries(Object.entries(e.portions).map(([k, v]) => [remap(k)!, v])) : undefined,
            cook: remap(e.cook),
          })),
        },
      ]),
    );
    // Einladungen ohne Konto waren nur Platzhalter – jetzt als echte Einladungen anlegen
    const invites = Object.fromEntries(
      Object.values(local.invites).map((i) => {
        const inv = { ...i, familyId: meta.id, id: `${meta.id}__${i.email}`, invitedBy: user.uid, familyName: meta.name };
        return [inv.id, inv];
      }),
    );
    useFamily.setState({ meta, myMemberId: user.uid, members, weeks, invites });
  } else if (local.meta) {
    // nicht (mehr) Mitglied: lokale Kopie der Familiendaten entfernen
    useFamily.setState({ ...familyInitial() });
  }
  if (useFamily.getState().meta) startFamilyEngine(user.uid);
  const invites = await fam.myOpenInvites(b.db, user.email).catch(() => [] as Invite[]);
  useSession.setState({ invites: invites.filter((i) => i.familyId !== useFamily.getState().meta?.id) });
}

async function attach(u: User) {
  const b = getBackend();
  if (!b) return;
  const user: SessionUser = { uid: u.uid, email: u.email ?? '', name: u.displayName ?? '', verified: u.emailVerified };
  if (currentUid === u.uid && personalEngine) {
    useSession.setState({ user, mode: 'ready' });
    return;
  }
  stopAll();
  currentUid = u.uid;
  useSession.setState({ mode: 'loading', user, sync: 'connecting' });
  await switchStorage(u.uid);
  const engine = new SyncEngine(b.db, {
    uid: u.uid,
    onStatus: (s) => useSession.setState({ sync: s }),
    onError: (e) => console.warn('[sync]', e),
  });
  personalEngine = engine;
  for (const bd of personalBindings(useStore, u.uid)) engine.bind(bd);
  unsubs.push(useStore.subscribe(() => engine.schedule()));
  // Fotos im Konto speichern bzw. von dort nachladen (auch nach erneuter Anmeldung / auf neuen Geräten)
  configureMedia({ db: b.db, uid: u.uid, familyId: () => useFamily.getState().meta?.id });
  unsubs.push(watchRecipePhotos());
  await engine.whenReady();
  const s = useStore.getState();
  if (!s.profile.name && user.name) s.setProfile({ name: user.name });
  await applyLoginTheme();
  useSession.setState({ mode: 'ready' });
  await connectFamily(user).catch((e) => console.warn('[family]', e));
  refreshPhotos();
}

/**
 * Farbschema nach dem Login festlegen: Neuregistrierung übernimmt die Auswahl vom Startbildschirm,
 * bestehende Konten behalten ihr Profilschema – außer es wurde auf dem Login-Bildschirm bewusst neu gewählt.
 */
export async function applyLoginTheme(): Promise<ThemeMode> {
  if (!useDevice.persist.hasHydrated()) await useDevice.persist.rehydrate();
  const dev = useDevice.getState();
  const { profile, setProfile } = useStore.getState();
  const r = resolveLoginTheme({ deviceTheme: dev.theme, pendingPick: dev.pendingPick, profileTheme: profile.theme, onboarded: !!profile.onboarded });
  if (r.writeProfile) setProfile({ theme: r.theme });
  dev.mirrorTheme(r.theme);
  dev.clearPick();
  return r.theme;
}

/**
 * Farbschema auf Willkommens-, Login- oder Bestätigungsbildschirm wählen. Ist bereits ein Profil aktiv
 * (lokaler Modus oder angemeldet), wird es direkt dort gespeichert und synchronisiert; sonst merkt sich
 * das Gerät die bewusste Auswahl bis zum Login.
 */
export function chooseStartTheme(t: ThemeMode) {
  const mode = useSession.getState().mode;
  const dev = useDevice.getState();
  if (mode === 'local' || mode === 'ready') {
    useStore.getState().setProfile({ theme: t });
    dev.mirrorTheme(t);
    dev.clearPick();
  } else {
    dev.pickTheme(t);
  }
}

/** Einmalig beim App-Start aufrufen. */
export function initSession(): () => void {
  const stopLocal = startLocalHelpers();
  const b = getBackend();
  if (!b) {
    useSession.setState({ mode: 'local', sync: 'off' });
    return stopLocal;
  }
  const unsub = onAuthStateChanged(b.auth, (u) => {
    if (!u) {
      const wasSignedIn = !!currentUid;
      stopAll();
      currentUid = undefined;
      useSession.setState({ mode: 'signedOut', user: undefined, sync: 'off', invites: [] });
      if (wasSignedIn) void switchStorage(undefined);
      return;
    }
    if (!u.emailVerified) {
      useSession.setState({ mode: 'unverified', user: { uid: u.uid, email: u.email ?? '', name: u.displayName ?? '', verified: false } });
      return;
    }
    void attach(u).catch((e) => useSession.setState({ error: String(e), mode: 'ready' }));
  });
  return () => {
    unsub();
    stopLocal();
    stopAll();
  };
}

// ---------- Aktionen für die Oberfläche ----------

export async function checkVerified(): Promise<boolean> {
  const b = getBackend();
  const u = b?.auth.currentUser;
  if (!u) return false;
  const ok = await auth.refreshVerification(u);
  if (ok) await attach(u);
  return ok;
}

export async function signOutEverywhere(): Promise<void> {
  const b = getBackend();
  await personalEngine?.flush();
  await familyEngine?.flush();
  if (b) await auth.logout(b.auth);
}

export async function acceptInviteFlow(inv: Invite): Promise<void> {
  const b = getBackend();
  const u = useSession.getState().user;
  if (!b || !u) return;
  if (useFamily.getState().meta) throw new Error('Du bist bereits Mitglied einer Familie. Verlasse sie zuerst.');
  const member = await fam.acceptInvite(b.db, u, inv);
  useFamily.setState({ ...familyInitial(), meta: { id: inv.familyId, name: inv.familyName, ownerUid: '', adminUids: [], memberUids: [u.uid], createdAt: Date.now(), updatedAt: Date.now() }, myMemberId: member.id, members: { [member.id]: member } });
  useSession.setState({ invites: useSession.getState().invites.filter((i) => i.id !== inv.id) });
  startFamilyEngine(u.uid);
}

export async function declineInviteFlow(inv: Invite): Promise<void> {
  const b = getBackend();
  if (b) await fam.declineInvite(b.db, inv);
  useSession.setState({ invites: useSession.getState().invites.filter((i) => i.id !== inv.id) });
}

/** Familie verlassen (Admin: Rolle geht an Co-Admin) */
export async function leaveFamilyFlow(): Promise<void> {
  const b = getBackend();
  const f = useFamily.getState();
  const u = useSession.getState().user;
  if (b && u && f.meta) {
    const next = Object.values(f.members).find((m) => m.role === 'coadmin' && m.status === 'active' && m.uid !== u.uid);
    await familyEngine?.flush();
    stopFamily();
    await fam.leaveFamilyRemote(b.db, f.meta.id, u.uid, next);
  }
  useFamily.getState().clear();
}

/** Familie löschen (nur Admin) */
export async function deleteFamilyFlow(): Promise<void> {
  const b = getBackend();
  const f = useFamily.getState();
  if (b && f.meta && useSession.getState().user) {
    stopFamily();
    await fam.deleteFamilyRemote(b.db, f.meta.id);
  }
  useFamily.getState().clear();
}

/** Einladung anlegen (mit Konto: in der Datenbank; die E-Mail wird über die Mail-App verschickt) */
export async function inviteFlow(email: string, role: 'adult' | 'coadmin', relation: Member['relation']): Promise<Invite> {
  const u = useSession.getState().user;
  const inv = useFamily.getState().addInvite(email, role, relation, u?.uid ?? 'me');
  await familyEngine?.flush();
  return inv;
}

export function inviteMailto(inv: Invite, appUrl: string, fromName: string): string {
  const subject = `Einladung zu Prepmeup Family: ${inv.familyName}`;
  const body =
    `Hallo,\n\n${fromName} lädt dich in die Familie „${inv.familyName}“ bei Prepmeup ein – für gemeinsame Wochenpläne, ` +
    `Einkaufslisten und Meal Prep.\n\nSo geht's:\n1. Öffne ${appUrl}\n2. Registriere dich mit dieser E-Mail-Adresse (${inv.email}) oder melde dich an.\n` +
    `3. Nach der Bestätigung deiner E-Mail erscheint die Einladung – du entscheidest selbst, welche Daten du teilst.\n\nBis gleich!`;
  return `mailto:${encodeURIComponent(inv.email)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

/** Konto löschen: Familie verlassen bzw. (als einziges Mitglied) löschen, dann alle Daten und das Konto */
export async function deleteAccountFlow(password: string): Promise<void> {
  const b = getBackend();
  if (!b) {
    useStore.getState().resetAll();
    useFamily.getState().clear();
    return;
  }
  const uid = useSession.getState().user?.uid;
  await auth.deleteAccount(b.auth, b.db, password, async () => {
    const f = useFamily.getState();
    if (f.meta) {
      const others = Object.values(f.members).filter((m) => m.uid && m.uid !== uid && m.status === 'active');
      if (others.length === 0) await deleteFamilyFlow();
      else await leaveFamilyFlow();
    }
    stopAll();
  });
  if (uid) await AsyncStorage.multiRemove([userKeys(uid).personal, userKeys(uid).family]);
}

/** Datenexport (DSGVO Art. 20): alle eigenen Daten als JSON */
export function exportData(): string {
  const s = useStore.getState();
  const f = useFamily.getState();
  const u = useSession.getState().user;
  const me = f.myMemberId ? f.members[f.myMemberId] : undefined;
  return JSON.stringify(
    {
      exportedAt: new Date().toISOString(),
      app: 'Prepmeup',
      account: u ? { email: u.email, name: u.name } : undefined,
      profile: s.profile,
      consents: s.consents,
      recipes: Object.values(s.recipes),
      weeks: s.weeks,
      pantry: s.pantry,
      packs: s.packs,
      checked: s.checked,
      events: Object.values(s.events),
      sport: Object.values(s.sport),
      extras: s.extras,
      diary: Object.values(s.diary ?? {}).filter((e) => !e.deletedAt),
      products: Object.values(s.products ?? {}),
      ownFoods: Object.values(s.ownFoods ?? {}),
      ownAlts: Object.values(s.ownAlts ?? {}),
      tags: s.tags,
      family: f.meta
        ? {
            name: f.meta.name,
            myMembership: me,
            // Kinderprofile, die ich verwalte
            children: isOrganizerMember(me) ? Object.entries(f.childProfiles).map(([id, p]) => ({ id, name: f.members[id]?.name, profile: p })) : [],
            weeks: f.weeks,
            tasks: Object.values(f.tasks),
            recipes: Object.values(f.recipes),
            events: Object.values(f.events),
          }
        : undefined,
    },
    null,
    2,
  );
}

export const engines = () => ({ personal: personalEngine, family: familyEngine });

/** Familie anlegen (mit Konto: sofort in der Datenbank; ohne Konto: auf diesem Gerät) */
export async function createFamilyFlow(name: string): Promise<void> {
  const u = useSession.getState().user;
  const profile = useStore.getState().profile;
  useFamily.getState().createFamily(name, { uid: u?.uid ?? 'me', name: profile.name?.trim() || u?.name || 'Ich', email: u?.email });
  if (u && getBackend()) await connectFamily(u);
}
