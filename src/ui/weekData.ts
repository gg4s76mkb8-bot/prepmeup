/** Wochendaten für Dashboard, Kalender, Einkauf und Vorbereitungsassistent. */
import { useMemo } from 'react';
import { ExtraIntake } from '../domain/balance';
import { CalendarInput } from '../domain/calendar';
import { occurrencesInWeek, personalIntake, PlanEvent } from '../domain/events';
import { Member, memberRules } from '../domain/family';
import { LunchboxConstraints, LunchboxDay, lunchboxWeek } from '../domain/kids';
import { sessionsInWeek } from '../domain/sport';
import { defaultRules } from '../domain/rules';
import { WeekPlan } from '../domain/types';
import { useFamily } from '../store/family';
import { activePlan, useStore } from '../store/store';
import { useAllRecipes, useFamilyCtx } from './people';

export function lunchboxConstraintsOf(m: Member, profileAge?: number): LunchboxConstraints {
  return {
    age: m.childProfile?.age ?? profileAge ?? 6,
    rules: memberRules(m) ?? defaultRules(),
    nutFree: m.institution?.nutFree ?? true,
    cooling: m.institution?.cooling ?? false,
    likes: m.likes,
    dislikes: m.dislikes,
    institutionRules: m.institution?.rules,
  };
}

export interface WeekData {
  week: string;
  personalPlan?: WeekPlan;
  familyPlan?: WeekPlan;
  events: PlanEvent[];
  extras: ExtraIntake[];
  sports: ReturnType<typeof sessionsInWeek>;
  lunchboxes: NonNullable<CalendarInput['lunchboxes']>;
  calendarInput: CalendarInput;
}

export function useWeekData(week: string): WeekData {
  const ws = useStore((s) => s.weeks[week]);
  const myEvents = useStore((s) => s.events);
  const sport = useStore((s) => s.sport);
  const storedExtras = useStore((s) => s.extras[week]);
  const famWeek = useFamily((s) => s.weeks[week]);
  const famEvents = useFamily((s) => s.events);
  const lunch = useFamily((s) => s.lunchboxes);
  const tasks = useFamily((s) => s.tasks);
  const recipes = useAllRecipes();
  const fam = useFamilyCtx();
  return useMemo(() => {
    const personalPlan = activePlan(ws);
    const events = [...Object.values(myEvents), ...Object.values(famEvents)];
    const extras: ExtraIntake[] = [...(storedExtras ?? [])];
    for (const ev of events) {
      if (ev.mode === 'forOthers') continue;
      for (const occ of occurrencesInWeek(ev, week)) {
        const x = personalIntake(ev, occ, recipes, fam.myId);
        if (x) extras.push(x);
      }
    }
    const sports = sessionsInWeek(Object.values(sport), week);
    const lunchboxes: NonNullable<CalendarInput['lunchboxes']> = [];
    for (const m of fam.family?.members ?? []) {
      const p = lunch[m.id];
      if (!p || m.role !== 'child') continue;
      const days: LunchboxDay[] = lunchboxWeek(p, week, lunchboxConstraintsOf(m));
      lunchboxes.push({ memberId: m.id, name: m.name, days, packAt: p.packAt });
    }
    const plan = famWeek ?? personalPlan;
    const calendarInput: CalendarInput = {
      weekStart: week,
      me: fam.myId,
      plan: famWeek && personalPlan ? { ...famWeek, entries: [...famWeek.entries, ...personalPlan.entries.map((e) => ({ ...e, people: e.people ?? [fam.myId] }))], batches: [...famWeek.batches, ...personalPlan.batches] } : plan,
      recipes,
      events,
      sports: sports.map((s) => ({ ...s, personId: s.personId === 'me' ? fam.myId : s.personId })),
      lunchboxes,
      tasks: Object.values(tasks),
      names: fam.names,
    };
    return { week, personalPlan, familyPlan: famWeek, events, extras, sports, lunchboxes, calendarInput };
  }, [ws, myEvents, sport, storedExtras, famWeek, famEvents, lunch, tasks, recipes, fam, week]);
}
