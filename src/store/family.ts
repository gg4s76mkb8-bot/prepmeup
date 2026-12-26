/**
 * Familienbereich („Prepmeup Family“) – gemeinsam genutzte Daten.
 *
 * Persönliche Daten (eigenes Profil, eigene Rezepte, eigene Pläne) liegen im persönlichen Store;
 * hier liegen nur Daten, die alle Familienmitglieder sehen: Mitglieder (ohne Gesundheitsdaten),
 * gemeinsamer Kalender/Wochenplan, Einkaufsliste, Aufgaben, gemeinsame Rezepte, Ereignisse,
 * Brotdosen und Vorrat. Vollständige Profile liegen getrennt (profiles) und sind nur für
 * Berechtigte lesbar: Kinderprofile für Organisatoren, Erwachsenenprofile nur nach eigener Freigabe.
 */
import { normRecipeUnits } from '../domain/units';
import { normalizePhotos } from '../domain/photos';
import { withCurrentAge } from '../domain/person';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { uid } from '../domain/dates';
import { DEFAULT_PERMS, Family, Invite, Member, MemberPerms, normalizeEmail, Relation, removeMember as removeFromFamily, Role, ShareLevel } from '../domain/family';
import type { FamilyTask } from '../domain/familyPlan';
import type { PlanEvent } from '../domain/events';
import type { LunchboxPlan } from '../domain/kids';
import { PantryItem, PlanEntry, Profile, Recipe, WeekPlan } from '../domain/types';
import { pruneOrphans } from '../domain/integrity';
import { normalizeCake, normalizeCakes } from '../domain/cake';

export interface FamilyMeta {
  id: string;
  name: string;
  ownerUid: string;
  adminUids: string[];
  memberUids: string[];
  createdAt: number;
  updatedAt: number;
}

export interface FamilyState {
  meta?: FamilyMeta;
  /** eigene Mitglieds-ID in dieser Familie */
  myMemberId?: string;
  members: Record<string, Member>;
  /** Kinderprofile (nur Organisatoren) */
  childProfiles: Record<string, Profile>;
  /** freigegebene Profile Erwachsener (share = full) */
  sharedProfiles: Record<string, Profile>;
  weeks: Record<string, WeekPlan>;
  checked: Record<string, Record<string, string>>;
  tasks: Record<string, FamilyTask>;
  recipes: Record<string, Recipe>;
  events: Record<string, PlanEvent>;
  lunchboxes: Record<string, LunchboxPlan>;
  pantry: Record<string, PantryItem>;
  invites: Record<string, Invite>;
  hydrated: boolean;

  /** lokale Familie anlegen (ohne Konto: nur auf diesem Gerät) */
  createFamily: (name: string, me: { uid: string; name: string; email?: string }) => string;
  setMeta: (m: Partial<FamilyMeta>) => void;
  upsertMember: (m: Member) => void;
  addChild: (name: string, profile: Profile, extra?: Partial<Member>) => string;
  setChildProfile: (memberId: string, p: Profile) => void;
  setRole: (memberId: string, role: Exclude<Role, 'child' | 'admin'>) => void;
  setPerms: (memberId: string, perms: Partial<MemberPerms>) => void;
  setShare: (memberId: string, share: ShareLevel) => void;
  removeMember: (memberId: string) => void;
  addInvite: (email: string, role: Exclude<Role, 'child' | 'admin'>, relation: Relation, invitedBy: string) => Invite;
  revokeInvite: (id: string) => void;

  setWeek: (w: string, plan: WeekPlan | undefined) => void;
  patchEntry: (w: string, id: string, patch: Partial<PlanEntry>) => void;
  toggleChecked: (w: string, key: string, sig: string) => void;
  /** Feld im Haken-Bereich setzen oder löschen (eigene Einkaufsartikel) */
  setChecked: (w: string, key: string, value?: string) => void;
  upsertTask: (t: FamilyTask) => void;
  setTasks: (ts: FamilyTask[]) => void;
  completeTask: (id: string, by: string, done?: boolean) => void;
  deleteTask: (id: string) => void;
  upsertRecipe: (r: Recipe) => void;
  deleteRecipe: (id: string) => void;
  upsertEvent: (e: PlanEvent) => void;
  deleteEvent: (id: string) => void;
  setLunchbox: (p: LunchboxPlan) => void;
  setPantry: (item: PantryItem) => void;
  removePantry: (key: string) => void;
  /** Familie verlassen / gelöscht: alle Familiendaten auf diesem Gerät entfernen */
  clear: () => void;
}

export const familyInitial = () => ({
  meta: undefined as FamilyMeta | undefined,
  myMemberId: undefined as string | undefined,
  members: {} as Record<string, Member>,
  childProfiles: {} as Record<string, Profile>,
  sharedProfiles: {} as Record<string, Profile>,
  weeks: {} as Record<string, WeekPlan>,
  checked: {} as Record<string, Record<string, string>>,
  tasks: {} as Record<string, FamilyTask>,
  recipes: {} as Record<string, Recipe>,
  events: {} as Record<string, PlanEvent>,
  lunchboxes: {} as Record<string, LunchboxPlan>,
  pantry: {} as Record<string, PantryItem>,
  invites: {} as Record<string, Invite>,
});

const without = <T,>(o: Record<string, T>, k: string) => {
  const { [k]: _, ...rest } = o;
  return rest;
};

export const inviteId = (familyId: string, email: string) => `${familyId}__${normalizeEmail(email)}`;

export const useFamily = create<FamilyState>()(
  persist(
    (set, get) => ({
      ...familyInitial(),
      hydrated: false,

      createFamily: (name, me) => {
        const id = uid('f');
        const memberId = me.uid;
        const now = Date.now();
        const member: Member = {
          id: memberId,
          uid: me.uid,
          name: me.name || 'Ich',
          role: 'admin',
          relation: 'self',
          email: me.email,
          status: 'active',
          share: 'planning',
          perms: { ...DEFAULT_PERMS.admin },
          joinedAt: now,
        };
        set({
          ...familyInitial(),
          meta: { id, name: name.trim() || 'Meine Familie', ownerUid: me.uid, adminUids: [me.uid], memberUids: [me.uid], createdAt: now, updatedAt: now },
          myMemberId: memberId,
          members: { [memberId]: member },
        });
        return id;
      },
      setMeta: (m) => set((s) => (s.meta ? { meta: { ...s.meta, ...m, updatedAt: Date.now() } } : {})),
      upsertMember: (m) => set((s) => ({ members: { ...s.members, [m.id]: m } })),
      addChild: (name, profile, extra = {}) => {
        const id = uid('k');
        const m: Member = {
          id,
          name: name.trim() || 'Kind',
          role: 'child',
          relation: 'child',
          status: 'active',
          share: 'planning',
          perms: { ...DEFAULT_PERMS.child },
          joinedAt: Date.now(),
          ...extra,
        };
        set((s) => ({ members: { ...s.members, [id]: m }, childProfiles: { ...s.childProfiles, [id]: { ...profile, name: m.name } } }));
        return id;
      },
      setChildProfile: (memberId, p) => set((s) => ({ childProfiles: { ...s.childProfiles, [memberId]: p } })),
      setRole: (memberId, role) =>
        set((s) => {
          const m = s.members[memberId];
          if (!m || !s.meta || m.role === 'admin' || m.role === 'child') return {};
          const adminUids = role === 'coadmin' ? [...new Set([...s.meta.adminUids, ...(m.uid ? [m.uid] : [])])] : s.meta.adminUids.filter((u) => u !== m.uid);
          return { members: { ...s.members, [memberId]: { ...m, role } }, meta: { ...s.meta, adminUids, updatedAt: Date.now() } };
        }),
      setPerms: (memberId, perms) =>
        set((s) => (s.members[memberId] ? { members: { ...s.members, [memberId]: { ...s.members[memberId], perms: { ...s.members[memberId].perms, ...perms } } } } : {})),
      setShare: (memberId, share) =>
        set((s) => (s.members[memberId] ? { members: { ...s.members, [memberId]: { ...s.members[memberId], share } } } : {})),
      removeMember: (memberId) =>
        set((s) => {
          const m = s.members[memberId];
          if (!m || !s.meta) return {};
          const fam: Family = { id: s.meta.id, name: s.meta.name, ownerUid: s.meta.ownerUid, members: Object.values(s.members), createdAt: s.meta.createdAt, updatedAt: s.meta.updatedAt };
          const next = removeFromFamily(fam, memberId);
          const members = Object.fromEntries(next.members.map((x) => [x.id, x]));
          const adminUids = next.members.filter((x) => (x.role === 'admin' || x.role === 'coadmin') && x.uid).map((x) => x.uid!) as string[];
          const memberUids = next.members.filter((x) => x.uid && x.status === 'active').map((x) => x.uid!) as string[];
          // Kind entfernen: Profil, Brotdosen und Zuordnungen in Plänen löschen
          const weeks = Object.fromEntries(
            Object.entries(s.weeks).map(([w, p]) => [
              w,
              {
                ...p,
                entries: p.entries.map((e) => ({
                  ...e,
                  people: e.people?.filter((x) => x !== memberId),
                  portions: e.portions ? without(e.portions, memberId) : undefined,
                  cook: e.cook === memberId ? undefined : e.cook,
                })),
              },
            ]),
          );
          return {
            members,
            meta: { ...s.meta, ownerUid: next.ownerUid, adminUids, memberUids, updatedAt: Date.now() },
            childProfiles: without(s.childProfiles, memberId),
            sharedProfiles: without(s.sharedProfiles, memberId),
            lunchboxes: without(s.lunchboxes, memberId),
            weeks,
            tasks: Object.fromEntries(Object.entries(s.tasks).map(([id, t]) => [id, t.assignee === memberId ? { ...t, assignee: undefined } : t])),
          };
        }),
      addInvite: (email, role, relation, invitedBy) => {
        const s = get();
        const e = normalizeEmail(email);
        const inv: Invite = {
          id: inviteId(s.meta?.id ?? 'local', e),
          familyId: s.meta?.id ?? 'local',
          familyName: s.meta?.name ?? 'Familie',
          email: e,
          role,
          relation,
          invitedBy,
          createdAt: Date.now(),
          status: 'open',
        };
        // Platzhalter-Mitglied (Status „eingeladen“) – wird beim Beitritt durch das echte Konto ersetzt
        const placeholder: Member = {
          id: `inv_${e}`,
          name: e.split('@')[0],
          role,
          relation,
          email: e,
          status: 'invited',
          share: 'none',
          perms: { ...DEFAULT_PERMS[role] },
          joinedAt: Date.now(),
        };
        set((st) => ({ invites: { ...st.invites, [inv.id]: inv }, members: { ...st.members, [placeholder.id]: placeholder } }));
        return inv;
      },
      revokeInvite: (id) =>
        set((s) => {
          const inv = s.invites[id];
          return { invites: without(s.invites, id), members: inv ? without(s.members, `inv_${inv.email}`) : s.members };
        }),

      setWeek: (w, plan) => set((s) => ({ weeks: plan ? { ...s.weeks, [w]: { ...plan, weekStart: w } } : without(s.weeks, w) })),
      patchEntry: (w, id, patch) =>
        set((s) => {
          const p = s.weeks[w];
          if (!p) return {};
          return { weeks: { ...s.weeks, [w]: { ...p, entries: p.entries.map((e) => (e.id === id ? { ...e, ...patch } : e)) } } };
        }),
      setChecked: (w, key, value) =>
        set((s) => {
          const cur = { ...(s.checked[w] ?? {}) };
          if (value === undefined) delete cur[key];
          else cur[key] = value;
          return { checked: { ...s.checked, [w]: cur } };
        }),
      toggleChecked: (w, key, sig) =>
        set((s) => {
          const cur = { ...(s.checked[w] ?? {}) };
          if (cur[key] === sig) delete cur[key];
          else cur[key] = sig;
          return { checked: { ...s.checked, [w]: cur } };
        }),
      upsertTask: (t) => set((s) => ({ tasks: { ...s.tasks, [t.id]: t } })),
      setTasks: (ts) => set({ tasks: Object.fromEntries(ts.map((t) => [t.id, t])) }),
      completeTask: (id, by, done) =>
        set((s) => {
          const t = s.tasks[id];
          if (!t) return {};
          const d = done ?? !t.done;
          return { tasks: { ...s.tasks, [id]: { ...t, done: d, doneBy: d ? by : undefined, doneAt: d ? Date.now() : undefined } } };
        }),
      deleteTask: (id) => set((s) => ({ tasks: without(s.tasks, id) })),
      upsertRecipe: (r) => set((s) => ({ recipes: { ...s.recipes, [r.id]: { ...normRecipeUnits(normalizePhotos(normalizeCake(r))), familyId: s.meta?.id, updatedAt: Date.now() } } })),
      deleteRecipe: (id) =>
        set((s) => {
          const recipes = without(s.recipes, id);
          const ws = Object.fromEntries(Object.entries(s.weeks).map(([w, p]) => [w, { accepted: p }]));
          const pr = pruneOrphans(ws, s.checked, recipes);
          const weeks = Object.fromEntries(Object.entries(pr.weeks).flatMap(([w, st]) => (st.accepted ? [[w, st.accepted]] : [])));
          return { recipes, weeks, checked: pr.checked };
        }),
      upsertEvent: (e) => set((s) => ({ events: { ...s.events, [e.id]: { ...e, familyId: s.meta?.id, updatedAt: Date.now() } } })),
      deleteEvent: (id) => set((s) => ({ events: without(s.events, id) })),
      setLunchbox: (p) => set((s) => ({ lunchboxes: { ...s.lunchboxes, [p.memberId]: p } })),
      setPantry: (item) => set((s) => ({ pantry: { ...s.pantry, [item.foodKey]: item } })),
      removePantry: (key) => set((s) => ({ pantry: without(s.pantry, key) })),
      clear: () => set({ ...familyInitial() }),
    }),
    {
      name: 'prepmeup-family-v1',
      version: 2,
      migrate: (persisted) => {
        const st = (persisted ?? {}) as Partial<FamilyState>;
        // Kuchen: fest 12 Stücke (auch bei bisher abweichender Portionszahl)
        if (st.recipes) st.recipes = normalizeCakes(st.recipes);
        return st as FamilyState;
      },
      storage: createJSONStorage(() => AsyncStorage),
      partialize: ({ hydrated: _h, ...rest }) =>
        Object.fromEntries(Object.entries(rest).filter(([, v]) => typeof v !== 'function')) as Partial<FamilyState>,
      onRehydrateStorage: () => () => {
        useFamily.setState({ hydrated: true });
      },
    },
  ),
);

/** Familie aktiv? (mindestens ein weiteres Mitglied oder eingeladene Person) */
export const familyActive = (s: Pick<FamilyState, 'meta' | 'members'>) => !!s.meta;

/** Familie als Domänenobjekt (für Rechteprüfung & Planung) */
export function familyOf(s: Pick<FamilyState, 'meta' | 'members' | 'childProfiles'>): Family | undefined {
  if (!s.meta) return undefined;
  return {
    id: s.meta.id,
    name: s.meta.name,
    ownerUid: s.meta.ownerUid,
    members: Object.values(s.members)
      .map((m) => {
        if (m.role !== 'child') return m;
        const cp = s.childProfiles[m.id] ?? m.childProfile;
        // Kinderalter immer aktuell aus dem Geburtsdatum
        return { ...m, childProfile: cp ? withCurrentAge(cp) : cp };
      })
      .sort((a, b) => a.joinedAt - b.joinedAt),
    createdAt: s.meta.createdAt,
    updatedAt: s.meta.updatedAt,
  };
}
