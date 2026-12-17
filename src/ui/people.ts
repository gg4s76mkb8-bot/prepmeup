/** Gemeinsame Hooks: wer sitzt am Tisch, welche Rezepte gibt es, ist eine Familie aktiv? */
import { useMemo } from 'react';
import { Diner } from '../domain/adaptation';
import { can, Family, Member } from '../domain/family';
import { ME, memberDiner, selfDiner } from '../domain/familyPlan';
import { computeNeeds } from '../domain/needs';
import { PersonTargets } from '../domain/balance';
import { Profile, Recipe } from '../domain/types';
import { rulesOf } from '../domain/rules';
import { familyOf, useFamily } from '../store/family';
import { useStore } from '../store/store';

export interface FamilyCtx {
  family?: Family;
  me?: Member;
  myId: string;
  organizer: boolean;
  active: boolean;
  /** Personen-ID → Tischgast (ich + Familienmitglieder) */
  diners: Record<string, Diner>;
  names: Record<string, string>;
  can: (a: Parameters<typeof can>[1], target?: Member) => boolean;
}

export function useFamilyCtx(): FamilyCtx {
  const meta = useFamily((s) => s.meta);
  const members = useFamily((s) => s.members);
  const childProfiles = useFamily((s) => s.childProfiles);
  const sharedProfiles = useFamily((s) => s.sharedProfiles);
  const myMemberId = useFamily((s) => s.myMemberId);
  const profile = useStore((s) => s.profile);
  return useMemo(() => {
    const family = familyOf({ meta, members, childProfiles });
    const myId = family ? (myMemberId ?? ME) : ME;
    const me = family?.members.find((m) => m.id === myId);
    const diners: Record<string, Diner> = { [myId]: selfDiner(profile, myId) };
    const names: Record<string, string> = { [myId]: profile.name?.trim() || 'Ich', [ME]: profile.name?.trim() || 'Ich' };
    for (const m of family?.members ?? []) {
      names[m.id] = m.name;
      if (m.id === myId || m.status !== 'active') continue;
      diners[m.id] = memberDiner({ ...m, sharedProfile: sharedProfiles[m.id] ?? m.sharedProfile });
    }
    return {
      family,
      me,
      myId,
      organizer: !!me && (me.role === 'admin' || me.role === 'coadmin'),
      active: !!family,
      diners,
      names,
      can: (a, t) => (family ? can(me, a, t) : true),
    };
  }, [meta, members, childProfiles, sharedProfiles, myMemberId, profile]);
}

/** Alle Rezepte: eigene + gemeinsame Familienrezepte */
export function useAllRecipes(): Record<string, Recipe> {
  const mine = useStore((s) => s.recipes);
  const fam = useFamily((s) => s.recipes);
  return useMemo(() => ({ ...mine, ...fam }), [mine, fam]);
}

export function targetsOf(p: Profile): PersonTargets {
  const n = computeNeeds(p);
  return {
    protein: p.manualProteinTarget ?? n.protein,
    kcal: n.child ? undefined : (p.manualKcal ?? n.kcal),
    carbs: n.child ? undefined : n.carbs,
    fat: n.child ? undefined : n.fat,
    fiber: p.fiberGoalG,
    veg: p.vegGoalG,
    fruit: p.fruitGoalG,
    tolerance: p.proteinTolerance,
  };
}

/** Verbindliche Regeln des eigenen Profils (inkl. Unverträglichkeiten und Präferenzen) */
export function useRules() {
  const profile = useStore((s) => s.profile);
  return useMemo(() => rulesOf(profile), [profile]);
}
