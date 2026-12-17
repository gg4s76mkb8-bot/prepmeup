/**
 * Prepmeup Family – Mitglieder, Rollen, Berechtigungen und Datenschutz.
 *
 * Grundsätze:
 *  - Der Familienadministrator sieht NICHT automatisch die Gesundheitsdaten anderer Erwachsener.
 *    Erwachsene entscheiden selbst, was sie freigeben (nichts / nur Planungsdaten / alles).
 *  - Kinder haben kein eigenes Konto; ihre Profile verwalten berechtigte Erwachsene.
 *  - Persönliche und gemeinsame Daten werden getrennt gespeichert.
 */
import { childPortionFactor, computeNeeds } from './needs';
import { rulesOf } from './rules';
import { DietRules, Profile } from './types';

export type Role = 'admin' | 'coadmin' | 'adult' | 'child';
export type Relation = 'self' | 'partner' | 'spouse' | 'child' | 'household';
export type ShareLevel = 'none' | 'planning' | 'full';

export const ROLE_LABEL: Record<Role, string> = {
  admin: 'Familienadministrator',
  coadmin: 'Co-Administrator',
  adult: 'Erwachsenes Mitglied',
  child: 'Kind',
};
export const RELATION_LABEL: Record<Relation, string> = {
  self: 'Ich',
  partner: 'Partner/Partnerin',
  spouse: 'Ehemann/Ehefrau',
  child: 'Kind',
  household: 'Weiteres Haushaltsmitglied',
};
export const SHARE_LABEL: Record<ShareLevel, string> = {
  none: 'Nichts freigeben',
  planning: 'Nur Planungsdaten (Ausschlüsse, Portionsgröße)',
  full: 'Vollständiges Ernährungsprofil',
};
export const SHARE_TEXT: Record<ShareLevel, string> = {
  none: 'Die Familie sieht nur deinen Namen. Gemeinsame Gerichte können für dich nicht geprüft werden.',
  planning: 'Die Familie sieht, was du nicht essen darfst/möchtest, und deinen Portionsfaktor – nicht Gewicht, Alter oder Diagnosen.',
  full: 'Berechtigte Familienmitglieder sehen dein vollständiges Ernährungsprofil inklusive Zielen und Bedarf.',
};

export interface MemberPerms {
  /** Wochenpläne bearbeiten */
  plan: boolean;
  /** Einkaufsliste bearbeiten (abhaken dürfen alle Erwachsenen) */
  shopping: boolean;
  /** gemeinsame Rezepte bearbeiten */
  recipes: boolean;
}

/** Was die Familie für die Planung von einem Mitglied erfährt. */
export interface PlanningInfo {
  rules: DietRules;
  /** Portionsfaktor relativ zu einer Standardportion */
  portion: number;
  /** Bedarf (nur bei Freigabe „full“ oder bei Kindern) */
  protein?: number;
  kcal?: number;
  child: boolean;
  ageGroup?: string;
}

export interface Member {
  id: string;
  /** Konto-ID (nur Erwachsene mit Login) */
  uid?: string;
  name: string;
  role: Role;
  relation: Relation;
  email?: string;
  status: 'active' | 'invited';
  share: ShareLevel;
  perms: MemberPerms;
  /** Kinder: vollständiges Profil, verwaltet von berechtigten Erwachsenen */
  childProfile?: Profile;
  /** Kinder: Vorlieben für Brotdose & Co. (Schlüssel foodKeyOf) */
  likes?: string[];
  dislikes?: string[];
  /** Kinder: Einrichtung (Schule/Kita) */
  institution?: { kind: 'kita' | 'school'; nutFree: boolean; cooling: boolean; rules?: string; days: number[] };
  /** freigegebene Planungsdaten (von der Person selbst geschrieben) */
  planning?: PlanningInfo;
  /** vollständiges Profil – nur wenn share = 'full' */
  sharedProfile?: Profile;
  joinedAt: number;
}

export interface Family {
  id: string;
  name: string;
  ownerUid: string;
  members: Member[];
  createdAt: number;
  updatedAt: number;
}

export interface Invite {
  id: string;
  familyId: string;
  familyName: string;
  email: string;
  role: Exclude<Role, 'child'>;
  relation: Relation;
  invitedBy: string;
  createdAt: number;
  status: 'open' | 'accepted' | 'declined' | 'revoked';
}

export const DEFAULT_PERMS: Record<Role, MemberPerms> = {
  admin: { plan: true, shopping: true, recipes: true },
  coadmin: { plan: true, shopping: true, recipes: true },
  adult: { plan: true, shopping: true, recipes: true },
  child: { plan: false, shopping: false, recipes: false },
};

export type Action =
  | 'manageMembers'
  | 'invite'
  | 'setRole'
  | 'removeMember'
  | 'editPlan'
  | 'editShopping'
  | 'checkShopping'
  | 'editRecipes'
  | 'suggestMeal'
  | 'manageChild'
  | 'editTasks'
  | 'completeTask'
  | 'deleteFamily';

const isOrganizer = (m: Member) => m.role === 'admin' || m.role === 'coadmin';

/** Rechteprüfung – dieselbe Logik spiegeln die Firestore-Regeln auf Datenbankebene. */
export function can(actor: Member | undefined, action: Action, target?: Member): boolean {
  if (!actor || actor.status !== 'active' || actor.role === 'child') return false;
  switch (action) {
    case 'manageMembers':
    case 'invite':
    case 'manageChild':
      return isOrganizer(actor);
    case 'setRole':
      // nur der Administrator vergibt/entzieht die Co-Administration; der Admin selbst bleibt Admin
      return actor.role === 'admin' && !!target && target.role !== 'admin' && target.role !== 'child';
    case 'removeMember':
      if (!target || target.role === 'admin') return false;
      if (target.id === actor.id) return true; // Familie verlassen
      return actor.role === 'admin' || (actor.role === 'coadmin' && target.role !== 'coadmin');
    case 'deleteFamily':
      return actor.role === 'admin';
    case 'editPlan':
      return isOrganizer(actor) || actor.perms.plan;
    case 'editShopping':
      return isOrganizer(actor) || actor.perms.shopping;
    case 'checkShopping':
    case 'suggestMeal':
    case 'completeTask':
      return true;
    case 'editRecipes':
      return isOrganizer(actor) || actor.perms.recipes;
    case 'editTasks':
      return isOrganizer(actor) || actor.perms.plan;
  }
}

/** Darf `viewer` das vollständige Profil von `target` sehen? Der Admin NICHT automatisch. */
export function canViewHealth(viewer: Member | undefined, target: Member): boolean {
  if (!viewer) return false;
  if (viewer.id === target.id) return true;
  if (target.role === 'child') return viewer.status === 'active' && isOrganizer(viewer);
  return target.share === 'full' && viewer.status === 'active' && viewer.role !== 'child';
}

/** Planungsdaten, die ein Erwachsener freigibt (nie Gewicht/Alter/Diagnose als Klartext). */
export function planningInfoFrom(p: Profile, share: ShareLevel): PlanningInfo | undefined {
  if (share === 'none') return undefined;
  const n = computeNeeds(p);
  const child = p.age < 18;
  return {
    rules: rulesOf(p),
    portion: portionFactorOf(p),
    protein: share === 'full' || child ? n.protein : undefined,
    kcal: share === 'full' || child ? n.kcal : undefined,
    child,
    ageGroup: child ? ageGroupOf(p.age) : undefined,
  };
}

export const ageGroupOf = (age: number) =>
  age < 1 ? 'unter 1 Jahr' : age < 4 ? '1–3 Jahre' : age < 7 ? '4–6 Jahre' : age < 10 ? '7–9 Jahre' : age < 13 ? '10–12 Jahre' : age < 15 ? '13–14 Jahre' : age < 18 ? '15–17 Jahre' : 'erwachsen';

/** Referenzportion: Energie 2000 kcal (Erwachsene). Kinder nach altersgerechter Tabelle. */
export function portionFactorOf(p: Profile): number {
  if (p.age < 18) return childPortionFactor(p.age);
  const n = computeNeeds(p);
  return Math.round(Math.min(1.8, Math.max(0.6, n.kcal / 2000)) * 20) / 20;
}

/** Profil eines Mitglieds, soweit für `viewer` sichtbar – sonst undefined. */
export function visibleProfile(viewer: Member | undefined, target: Member): Profile | undefined {
  if (target.role === 'child') return canViewHealth(viewer, target) ? target.childProfile : undefined;
  return canViewHealth(viewer, target) ? target.sharedProfile : undefined;
}

/** Planungsregeln eines Mitglieds (Kinder: aus dem Kinderprofil). */
export function memberRules(m: Member): DietRules | undefined {
  if (m.role === 'child' && m.childProfile) return rulesOf(m.childProfile);
  return m.planning?.rules;
}

export function memberPortion(m: Member): number {
  if (m.role === 'child' && m.childProfile) return portionFactorOf(m.childProfile);
  return m.planning?.portion ?? 1;
}

/** Proteinziel für Portionen – nur wenn freigegeben. */
export function memberProtein(m: Member): number | undefined {
  if (m.role === 'child' && m.childProfile) return computeNeeds(m.childProfile).protein;
  return m.planning?.protein;
}

export const organizers = (f: Family) => f.members.filter(isOrganizer);
export const adults = (f: Family) => f.members.filter((m) => m.role !== 'child');
export const children = (f: Family) => f.members.filter((m) => m.role === 'child');

/** Mitglied entfernen/verlassen – der Admin kann erst gehen, wenn er die Rolle übertragen hat. */
export function leaveCheck(f: Family, memberId: string): { ok: boolean; reason?: string } {
  const m = f.members.find((x) => x.id === memberId);
  if (!m) return { ok: false, reason: 'Mitglied nicht gefunden' };
  if (m.role === 'admin') {
    const next = f.members.find((x) => x.role === 'coadmin' && x.status === 'active');
    return next
      ? { ok: true, reason: `${next.name} übernimmt die Administration.` }
      : { ok: false, reason: 'Übertrage zuerst die Administration an einen Co-Administrator oder lösche die Familie.' };
  }
  return { ok: true };
}

/** Übergibt beim Verlassen die Admin-Rolle an den ersten Co-Administrator. */
export function removeMember(f: Family, memberId: string): Family {
  const m = f.members.find((x) => x.id === memberId);
  let members = f.members.filter((x) => x.id !== memberId);
  let ownerUid = f.ownerUid;
  if (m?.role === 'admin') {
    const next = members.find((x) => x.role === 'coadmin' && x.status === 'active');
    if (next) {
      members = members.map((x) => (x.id === next.id ? { ...x, role: 'admin' as Role } : x));
      ownerUid = next.uid ?? ownerUid;
    }
  }
  return { ...f, members, ownerUid, updatedAt: Date.now() };
}

export const normalizeEmail = (e: string) => e.trim().toLowerCase();
export const validEmail = (e: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e.trim());
