/**
 * Zuordnung lokaler Daten zu Firestore-Sammlungen.
 *
 *   users/{uid}/state/{profile|kitchen|consents}   persönliches Profil, Vorrat, Packungen, Einwilligungen
 *   users/{uid}/recipes|weeks|checked|events|sport|extras|diary|products|ownfoods|ownalts
 *
 *   families/{fid}                                  Name, Admins, Mitglieder (Konto-IDs)
 *   families/{fid}/members/{memberId}               Rolle, Rechte, Planungsdaten – ohne Gesundheitsprofil
 *   families/{fid}/profiles/{memberId}              vollständige Profile: Kinder (nur Organisatoren),
 *                                                   Erwachsene nur nach eigener Freigabe („full“)
 *   families/{fid}/weeks|checked|tasks|recipes|events|lunchboxes|pantry
 *   invites/{fid}__{email}                          Einladungen
 */
import { stableJson } from './engine';
import { isDurableUri } from '../media/uri';
import { normalizeCakes } from '../domain/cake';
import { where } from 'firebase/firestore';
import type { AppState } from '../store/store';
import type { FamilyState } from '../store/family';
import { Binding, Change } from './engine';
import { can, Member } from '../domain/family';
import type { Profile, Recipe } from '../domain/types';

export interface StoreLike<S> {
  getState: () => S;
  setState: (partial: Partial<S>) => void;
}

export type PersonalSlices = Pick<
  AppState,
  'recipes' | 'tags' | 'profile' | 'weeks' | 'pantry' | 'packs' | 'checked' | 'regen' | 'events' | 'sport' | 'extras' | 'consents' | 'diary' | 'products' | 'ownFoods' | 'ownAlts'
>;

export type FamilySlices = Pick<
  FamilyState,
  | 'meta'
  | 'myMemberId'
  | 'members'
  | 'childProfiles'
  | 'sharedProfiles'
  | 'weeks'
  | 'checked'
  | 'tasks'
  | 'recipes'
  | 'events'
  | 'lunchboxes'
  | 'pantry'
  | 'invites'
>;

function mergeRecord<T>(cur: Record<string, T>, changes: Change<T>[], keepLocal?: (local: T, remote: T) => T): Record<string, T> {
  const next = { ...cur };
  for (const c of changes) {
    if (c.value === undefined) delete next[c.id];
    else next[c.id] = keepLocal && cur[c.id] !== undefined ? keepLocal(cur[c.id], c.value) : c.value;
  }
  return next;
}

/** Bindung für einen Record-Slice (Dokument-ID = Schlüssel) */
function recordBinding<S, K extends keyof S>(
  store: StoreLike<S>,
  path: string,
  key: K,
  extra: Partial<Binding<unknown>> = {},
): Binding<unknown> {
  return {
    path,
    select: () => (store.getState()[key] ?? {}) as Record<string, unknown>,
    apply: (changes) => store.setState({ [key]: mergeRecord(store.getState()[key] as Record<string, unknown>, changes) } as unknown as Partial<S>),
    ...extra,
  };
}

/**
 * Fotos: synchronisiert wird die dauerhafte Referenz (`media:<id>` aus dem Medienspeicher oder https).
 * Temporäre Gerätepfade (blob:, file:) sind anderswo ungültig und werden nicht übertragen.
 */
export const encodeRecipe = (r: Recipe): Recipe => (r.photoUri && !isDurableUri(r.photoUri) ? { ...r, photoUri: undefined } : r);
/**
 * Ein Foto geht durch eine Fernänderung nur verloren, wenn es dort bewusst entfernt wurde
 * (photoRemovedAt). Ältere App-Versionen entfernen beim Speichern Foto-Verweise, die sie nicht kennen –
 * das gilt nicht als Löschen.
 */
export const keepPhoto = (local: Recipe, remote: Recipe): Recipe => {
  if (remote.photoUri || !local.photoUri) return remote;
  if (remote.photoRemovedAt && remote.photoRemovedAt >= (local.photoRemovedAt ?? 0) && (local.updatedAt ?? 0) <= remote.photoRemovedAt) return remote;
  return { ...remote, photoUri: local.photoUri, photoRemovedAt: local.photoRemovedAt };
};
/** Fernfassung ohne Foto (ältere App-Version) ist gleichwertig – nicht erneut hochladen (kein Hin und Her) */
const samePhotoless = (local: Recipe, remote: Recipe) => !!local.photoUri && !remote.photoUri && !remote.photoRemovedAt && stableJson({ ...local, photoUri: undefined }) === stableJson({ ...remote, photoUri: undefined });

function recipeBinding<S>(store: StoreLike<S>, path: string, key: keyof S, writable?: () => boolean): Binding<Recipe> {
  return {
    path,
    encode: encodeRecipe,
    equivalent: samePhotoless,
    select: () => (store.getState()[key] ?? {}) as Record<string, Recipe>,
    apply: (changes) =>
      // Kuchen aus älteren Geräten/Versionen: fest 12 Stücke
      store.setState({ [key]: normalizeCakes(mergeRecord(store.getState()[key] as Record<string, Recipe>, changes, keepPhoto)) } as unknown as Partial<S>),
    writable: writable ? () => writable() : undefined,
  };
}

export function personalBindings(store: StoreLike<PersonalSlices>, uid: string): Binding<any>[] {
  const base = `users/${uid}`;
  const state: Binding<unknown> = {
    path: `${base}/state`,
    select: () => {
      const s = store.getState();
      return {
        profile: s.profile,
        kitchen: { tags: s.tags, pantry: s.pantry, packs: s.packs, regen: s.regen },
        consents: s.consents,
      };
    },
    apply: (changes) => {
      const patch: Partial<PersonalSlices> = {};
      for (const c of changes) {
        if (c.value === undefined) continue; // Kernzustand wird nie per Fernlöschung geleert
        if (c.id === 'profile') patch.profile = c.value as Profile;
        if (c.id === 'consents') patch.consents = c.value as PersonalSlices['consents'];
        if (c.id === 'kitchen') {
          const k = c.value as Pick<PersonalSlices, 'tags' | 'pantry' | 'packs' | 'regen'>;
          Object.assign(patch, { tags: k.tags ?? [], pantry: k.pantry ?? [], packs: k.packs ?? {}, regen: k.regen ?? {} });
        }
      }
      store.setState(patch);
    },
    writable: (_id, v) => v !== undefined,
  };
  return [
    state,
    recipeBinding(store, `${base}/recipes`, 'recipes'),
    recordBinding(store, `${base}/weeks`, 'weeks'),
    { ...recordBinding(store, `${base}/checked`, 'checked'), mode: 'map' },
    recordBinding(store, `${base}/events`, 'events'),
    recordBinding(store, `${base}/sport`, 'sport'),
    recordBinding(store, `${base}/extras`, 'extras'),
    // Ernährungstagebuch und Produktkatalog (Dokument-ID = Eintrags-ID bzw. Barcode)
    recordBinding(store, `${base}/diary`, 'diary'),
    recordBinding(store, `${base}/products`, 'products'),
    // eigene Zutaten und Zutatenalternativen
    recordBinding(store, `${base}/ownfoods`, 'ownFoods'),
    recordBinding(store, `${base}/ownalts`, 'ownAlts'),
  ];
}

export interface FamilyContext {
  uid: string;
  fid: string;
  /** eigenes Profil (für die freiwillige Freigabe „full“) */
  myProfile: () => Profile | undefined;
}

const me = (s: FamilySlices): Member | undefined => (s.myMemberId ? s.members[s.myMemberId] : undefined);
const organizer = (s: FamilySlices) => {
  const m = me(s);
  return !!m && (m.role === 'admin' || m.role === 'coadmin') && m.status === 'active';
};

/** Mitgliedseintrag ohne Gesundheitsprofil (das liegt getrennt in profiles/) */
export const encodeMember = (m: Member): Member => {
  const { childProfile: _c, sharedProfile: _s, ...rest } = m;
  return rest;
};

export function familyBindings(store: StoreLike<FamilySlices>, ctx: FamilyContext): Binding<any>[] {
  const base = `families/${ctx.fid}`;
  const s0 = store.getState();
  const isOrg = organizer(s0);
  const allowed = (action: Parameters<typeof can>[1]) => () => can(me(store.getState()), action);

  const members: Binding<Member> = {
    path: `${base}/members`,
    encode: encodeMember,
    fields: (_id, m) => ({
      uid: m.uid ?? null,
      role: m.role,
      status: m.status,
      email: m.email ?? null,
      perms: { plan: !!m.perms.plan, shopping: !!m.perms.shopping, recipes: !!m.perms.recipes },
    }),
    select: () => store.getState().members,
    apply: (changes) => {
      const cur = store.getState().members;
      store.setState({ members: mergeRecord(cur, changes) });
    },
    writable: (id) => organizer(store.getState()) || id === store.getState().myMemberId,
  };

  const out: Binding<any>[] = [members];

  if (isOrg) {
    out.push({
      path: `${base}/profiles`,
      constraints: [where('kind', '==', 'child')],
      fields: () => ({ kind: 'child', share: 'none', ownerUid: null }),
      select: () => store.getState().childProfiles,
      apply: (changes) => store.setState({ childProfiles: mergeRecord(store.getState().childProfiles, changes) }),
      writable: () => organizer(store.getState()),
    } satisfies Binding<Profile>);
  }
  // freigegebene Profile anderer Erwachsener – nur lesen
  out.push({
    path: `${base}/profiles`,
    constraints: [where('share', '==', 'full')],
    readOnly: true,
    select: () => store.getState().sharedProfiles,
    apply: (changes) => store.setState({ sharedProfiles: mergeRecord(store.getState().sharedProfiles, changes) }),
  } satisfies Binding<Profile>);
  // eigenes Profil freigeben (nur wenn die Person selbst „full“ wählt)
  out.push({
    path: `${base}/profiles`,
    constraints: [where('ownerUid', '==', ctx.uid)],
    fields: () => ({ kind: 'adult', share: 'full', ownerUid: ctx.uid }),
    select: () => {
      const s = store.getState();
      const m = me(s);
      const p = ctx.myProfile();
      return m && m.share === 'full' && p ? { [m.id]: p } : {};
    },
    apply: () => undefined,
  } satisfies Binding<Profile>);

  out.push(
    recordBinding(store, `${base}/weeks`, 'weeks', { writable: allowed('editPlan') }),
    { ...recordBinding(store, `${base}/checked`, 'checked'), mode: 'map', writable: allowed('checkShopping') },
    recordBinding(store, `${base}/tasks`, 'tasks', { writable: allowed('completeTask') }),
    recipeBinding(store, `${base}/recipes`, 'recipes', allowed('editRecipes')),
    recordBinding(store, `${base}/events`, 'events', { writable: allowed('editPlan') }),
    recordBinding(store, `${base}/lunchboxes`, 'lunchboxes', { writable: allowed('manageChild') }),
    recordBinding(store, `${base}/pantry`, 'pantry', { writable: allowed('editShopping') }),
  );

  if (isOrg) {
    out.push({
      path: 'invites',
      constraints: [where('familyId', '==', ctx.fid)],
      fields: (_id: string, inv: FamilySlices['invites'][string]) => ({
        familyId: inv.familyId,
        familyName: inv.familyName,
        email: inv.email,
        role: inv.role,
        relation: inv.relation,
        status: inv.status,
        invitedBy: inv.invitedBy,
      }),
      select: () => store.getState().invites,
      apply: (changes) => store.setState({ invites: mergeRecord(store.getState().invites, changes) }),
      writable: () => organizer(store.getState()),
    });
  }
  return out;
}
