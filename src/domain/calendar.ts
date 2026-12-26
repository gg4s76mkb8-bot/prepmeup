/**
 * Zentraler intelligenter Wochenkalender und Vorbereitungsassistent.
 *
 * Führt persönliche Mahlzeiten, Familienmahlzeiten, Rezeptvarianten, Schule/Kita, Sport, Events,
 * Meal-Prep- und Einkaufstermine zusammen und erzeugt daraus einen gemeinsamen Vorbereitungsplan.
 */
import { DAY_SHORT } from './dates';
import { PlanEvent, occurrencesInWeek, EVENT_CATEGORY_BY_ID } from './events';
import { FOOD_BY_ID, foodKeyOf, foodOfKey } from './foods';
import { FamilyTask } from './familyPlan';
import { LunchboxDay } from './kids';
import { MEALPREP_SAFETY, HISTAMINE_PREP_NOTE } from './mealprep';
import { SportSession, SPORT_BY_ID, sessionsInWeek, INTENSITY_LABEL } from './sport';
import { Recipe, SLOT_LABEL, SLOTS, Slot, WeekPlan } from './types';
import { fmtNum } from './units';

export type CalKind = 'meal' | 'family' | 'variant' | 'school' | 'sport' | 'event' | 'prep' | 'shop';
/** Ionicons-Namen – in der UI ausschließlich über <CalIcon> (src/ui/CalIcon.tsx) darstellen, nie als Text. */
export const CAL_ICON: Record<CalKind, string> = {
  meal: 'restaurant-outline',
  family: 'people-outline',
  variant: 'git-branch-outline',
  school: 'school-outline',
  sport: 'barbell-outline',
  event: 'calendar-outline',
  prep: 'timer-outline',
  shop: 'cart-outline',
};
export const CAL_LABEL: Record<CalKind, string> = {
  meal: 'Mahlzeit',
  family: 'Familienmahlzeit',
  variant: 'Rezeptvariante',
  school: 'Schule & Kita',
  sport: 'Sport',
  event: 'Event',
  prep: 'Vorbereitung',
  shop: 'Einkauf',
};

export type CalView = 'personal' | 'family' | 'events' | 'sport' | 'school' | 'all' | `member:${string}`;
export const CAL_VIEWS: { id: CalView; label: string }[] = [
  { id: 'all', label: 'Gesamt' },
  { id: 'personal', label: 'Persönlich' },
  { id: 'family', label: 'Familie' },
  { id: 'events', label: 'Events' },
  { id: 'sport', label: 'Sport' },
  { id: 'school', label: 'Schule & Kita' },
];

export interface CalItem {
  id: string;
  day: number;
  time?: string;
  slot?: Slot;
  kind: CalKind;
  title: string;
  subtitle?: string;
  people: string[];
  ref?: string;
  done?: boolean;
}

export interface CalendarInput {
  weekStart: string;
  me: string;
  plan?: WeekPlan;
  recipes: Record<string, Recipe>;
  events?: PlanEvent[];
  sports?: SportSession[];
  lunchboxes?: { memberId: string; name: string; days: LunchboxDay[]; packAt: 'evening' | 'morning' }[];
  tasks?: FamilyTask[];
  names?: Record<string, string>;
}

export function buildCalendar(input: CalendarInput): CalItem[] {
  const out: CalItem[] = [];
  const nm = (id: string) => input.names?.[id] ?? (id === input.me ? 'Ich' : id);
  const plan = input.plan;
  for (const e of plan?.entries ?? []) {
    const r = input.recipes[e.recipeId];
    if (!r) continue;
    const people = e.people?.length ? e.people : [input.me];
    const fam = people.length > 1 || (people.length === 1 && people[0] !== input.me);
    const hasVariant = !!e.variantFor && Object.keys(e.variantFor).length > 0;
    out.push({
      id: `m:${e.id}`,
      day: e.day,
      slot: e.slot,
      kind: hasVariant ? 'variant' : fam ? 'family' : 'meal',
      title: r.title,
      subtitle: `${SLOT_LABEL[e.slot]}${fam ? ` · ${people.map(nm).join(', ')}` : ''}${e.cook ? ` · kocht: ${nm(e.cook)}` : ''}`,
      people,
      ref: e.id,
    });
  }
  for (const b of plan?.batches ?? []) {
    const r = input.recipes[b.recipeId];
    if (!r) continue;
    out.push({ id: `p:${b.id}`, day: Math.max(0, b.cookDay), kind: 'prep', title: `Meal Prep: ${r.title}`, subtitle: `${fmtNum(b.totalServings)} Portionen${b.cookDay < 0 ? ' · Sonntag Vorwoche' : ''}`, people: [input.me], ref: b.id });
  }
  if (plan?.shopDay !== undefined) {
    out.push({ id: `s:${plan.weekStart}`, day: plan.shopDay, kind: 'shop', title: 'Wocheneinkauf', subtitle: plan.shopper ? `kauft ein: ${nm(plan.shopper)}` : undefined, people: plan.shopper ? [plan.shopper] : [input.me] });
  }
  for (const ev of input.events ?? []) {
    for (const o of occurrencesInWeek(ev, input.weekStart)) {
      out.push({
        id: `e:${ev.id}:${o.date}`,
        day: o.day,
        time: ev.time,
        slot: ev.mode === 'replace' ? ev.slot : undefined,
        kind: 'event',
        title: ev.title,
        subtitle: `${EVENT_CATEGORY_BY_ID[ev.category].label} · ${ev.adults + ev.children} Personen${ev.responsible ? ` · zuständig: ${nm(ev.responsible)}` : ''}`,
        people: ev.participants.length ? ev.participants : [input.me],
        ref: ev.id,
      });
      if (ev.prepDaysBefore > 0 && ev.recipes.length) {
        const pd = o.day - ev.prepDaysBefore;
        if (pd >= 0)
          out.push({ id: `ep:${ev.id}:${o.date}`, day: pd, kind: 'prep', title: `Vorbereiten: ${ev.title}`, subtitle: ev.recipes.map((x) => input.recipes[x.recipeId]?.title).filter(Boolean).join(', '), people: ev.responsible ? [ev.responsible] : [input.me], ref: ev.id });
      }
    }
  }
  for (const s of sessionsInWeek(input.sports ?? [], input.weekStart)) {
    out.push({ id: `sp:${s.id}:${s.on}`, day: s.day, time: s.time, kind: 'sport', title: SPORT_BY_ID[s.sport]?.label ?? s.sport, subtitle: `${s.minutes} Min. · ${INTENSITY_LABEL[s.intensity]}`, people: [s.personId], ref: s.id });
  }
  for (const lb of input.lunchboxes ?? []) {
    for (const d of lb.days) {
      out.push({ id: `lb:${lb.memberId}:${d.day}`, day: d.day, time: '07:30', kind: 'school', title: `Brotdose ${lb.name}`, subtitle: d.items.map((i) => i.name).join(', '), people: [lb.memberId] });
      const packDay = lb.packAt === 'evening' ? d.day - 1 : d.day;
      if (packDay >= 0) out.push({ id: `lbp:${lb.memberId}:${d.day}`, day: packDay, time: lb.packAt === 'evening' ? '20:00' : '07:00', kind: 'prep', title: `Brotdose packen (${lb.name})`, people: [lb.memberId] });
    }
  }
  for (const t of input.tasks ?? []) {
    if (t.kind === 'cook' || t.day === undefined) continue;
    if (out.some((x) => x.id === `s:${plan?.weekStart}` && t.kind === 'shop')) continue;
    out.push({ id: `t:${t.id}`, day: t.day, kind: t.kind === 'shop' ? 'shop' : 'prep', title: t.title, subtitle: t.assignee ? `zuständig: ${nm(t.assignee)}` : undefined, people: t.assignee ? [t.assignee] : [], done: t.done, ref: t.id });
  }
  const slotOrder = (i: CalItem) => (i.time ? i.time : i.slot ? ['08:00', '12:30', '18:30', '15:30'][SLOTS.indexOf(i.slot)] : '23:00');
  return out.sort((a, b) => a.day - b.day || slotOrder(a).localeCompare(slotOrder(b)));
}

export function filterCalendar(items: CalItem[], view: CalView, me: string): CalItem[] {
  switch (view) {
    case 'all':
      return items;
    case 'personal':
      return items.filter((i) => i.people.includes(me) && i.kind !== 'school');
    case 'family':
      return items.filter((i) => i.kind === 'family' || i.kind === 'variant' || i.kind === 'shop' || i.kind === 'school' || i.people.length > 1);
    case 'events':
      return items.filter((i) => i.kind === 'event' || i.id.startsWith('ep:'));
    case 'sport':
      return items.filter((i) => i.kind === 'sport');
    case 'school':
      return items.filter((i) => i.kind === 'school' || i.id.startsWith('lbp:'));
    default: {
      const id = view.slice(7);
      return items.filter((i) => i.people.includes(id));
    }
  }
}

// ---------- Vorbereitungsassistent ----------

export interface PrepStep {
  id: string;
  day: number;
  title: string;
  detail: string;
  kind: 'shared' | 'batch' | 'fresh' | 'freeze' | 'event' | 'lunchbox';
  assignee?: string;
  minutes?: number;
}

export interface PrepAssistant {
  steps: PrepStep[];
  safety: string[];
  histamine: boolean;
  notes: string[];
}

const FREEZABLE_CATS = ['Suppe & Curry', 'Kuchen & Gebäck'];
const isFreezable = (r: Recipe) => r.occasion?.freezable ?? (FREEZABLE_CATS.includes(r.category) || /einfrier/i.test(r.storage ?? ''));

/**
 * Gemeinsamer Vorbereitungsplan für die Woche:
 *  - Zutaten, die in mehreren Rezepten vorkommen, gemeinsam vorbereiten,
 *  - Frisch zuzubereitendes von Einfrierbarem trennen,
 *  - Event-Speisen und Brotdosen rechtzeitig einplanen,
 *  - Aufgaben reihum auf Erwachsene verteilen,
 *  - Histamin: keine mehrtägige Kühlschranklagerung, stattdessen frisch oder sofort einfrieren.
 */
export function prepAssistant(input: CalendarInput & { histamine: boolean; adults: string[] }): PrepAssistant {
  const steps: PrepStep[] = [];
  const plan = input.plan;
  const notes: string[] = [];
  const fridge = input.histamine ? 1 : 2;
  // 1) gemeinsame Zutaten (Gemüse waschen/schneiden, Getreide vorkochen)
  const byKey = new Map<string, { name: string; uses: { day: number; title: string }[] }>();
  for (const e of plan?.entries ?? []) {
    const r = input.recipes[e.recipeId];
    if (!r) continue;
    for (const ing of r.ingredients) {
      const f = ing.foodId ? FOOD_BY_ID[ing.foodId] : undefined;
      if (!f || !['veg', 'grain', 'legume'].includes(f.kind)) continue;
      const k = foodKeyOf(ing);
      const cur = byKey.get(k) ?? { name: f.name, uses: [] };
      if (!cur.uses.some((u) => u.title === r.title && u.day === e.day)) cur.uses.push({ day: e.day, title: r.title });
      byKey.set(k, cur);
    }
  }
  for (const [k, v] of byKey) {
    const titles = [...new Set(v.uses.map((u) => u.title))];
    if (titles.length < 2) continue;
    const days = [...new Set(v.uses.map((u) => u.day))].sort((a, b) => a - b);
    // nur innerhalb der Kühlschrankfrist gemeinsam vorbereiten
    const first = days[0];
    const within = days.filter((d) => d - first <= fridge);
    if (within.length < 2 && titles.length < 2) continue;
    const f = foodOfKey(k);
    steps.push({
      id: `shared:${k}`,
      day: Math.max(0, first - (f?.kind === 'grain' ? 0 : 0)),
      title: `${v.name} gemeinsam vorbereiten`,
      detail: `für ${titles.join(', ')} (${within.map((d) => DAY_SHORT[d]).join(', ')})${days.length > within.length ? ` – für ${days.filter((d) => !within.includes(d)).map((d) => DAY_SHORT[d]).join(', ')} frisch vorbereiten` : ''}`,
      kind: 'shared',
    });
  }
  // 2) Chargen: Kühlschrank vs. Tiefkühler
  for (const b of plan?.batches ?? []) {
    const r = input.recipes[b.recipeId];
    if (!r) continue;
    const eDays = (plan?.entries ?? []).filter((e) => e.batchId === b.id).map((e) => e.day);
    const late = eDays.filter((d) => d - b.cookDay > fridge);
    steps.push({
      id: `batch:${b.id}`,
      day: Math.max(0, b.cookDay),
      title: `${r.title} vorkochen (${fmtNum(b.totalServings)} Portionen)`,
      detail: late.length
        ? isFreezable(r)
          ? `Portionen für ${late.map((d) => DAY_SHORT[d]).join(', ')} direkt nach dem Abkühlen einfrieren.`
          : `Für ${late.map((d) => DAY_SHORT[d]).join(', ')} lieber frisch kochen – nicht gut einfrierbar.`
        : `Gekühlt lagern und innerhalb von ${fridge} Tag(en) essen.`,
      kind: late.length ? 'freeze' : 'batch',
      minutes: r.minutes,
    });
  }
  // 3) frische Mahlzeiten
  for (const e of plan?.entries ?? []) {
    if (e.batchId) continue;
    const r = input.recipes[e.recipeId];
    if (!r) continue;
    if (e.slot === 'dinner' || input.histamine)
      steps.push({ id: `fresh:${e.id}`, day: e.day, title: `${r.title} frisch zubereiten`, detail: SLOT_LABEL[e.slot], kind: 'fresh', assignee: e.cook, minutes: r.minutes });
  }
  // 4) Events
  for (const ev of input.events ?? []) {
    for (const o of occurrencesInWeek(ev, input.weekStart)) {
      for (const er of ev.recipes) {
        const r = input.recipes[er.recipeId];
        if (!r) continue;
        const cake = r.category === 'Kuchen & Gebäck';
        const perish = r.ingredients.some((i) => (i.foodId ? FOOD_BY_ID[i.foodId]?.perishable : false));
        let before = ev.prepDaysBefore;
        if (input.histamine && perish) before = 0;
        if (cake && before === 0 && !input.histamine) before = 1;
        const day = Math.max(0, o.day - before);
        steps.push({
          id: `event:${ev.id}:${o.date}:${r.id}`,
          day,
          title: `${r.title} für „${ev.title}“ (${fmtNum(er.servings)} Portionen)`,
          detail: before > 0 ? `${before} Tag(e) vorher zubereiten${perish ? ', gekühlt lagern' : ''}${ev.transport ? ', transportsicher verpacken' : ''}` : `am ${DAY_SHORT[o.day]} frisch zubereiten${ev.transport ? ', transportsicher verpacken' : ''}`,
          kind: 'event',
          assignee: ev.responsible,
          minutes: r.minutes,
        });
      }
    }
  }
  // 5) Brotdosen
  for (const lb of input.lunchboxes ?? []) {
    for (const d of lb.days) {
      const day = lb.packAt === 'evening' ? Math.max(0, d.day - 1) : d.day;
      steps.push({ id: `lunch:${lb.memberId}:${d.day}`, day, title: `Brotdose für ${lb.name} packen`, detail: `${lb.packAt === 'evening' ? 'am Vorabend, gekühlt lagern' : 'morgens frisch'}: ${d.items.map((i) => i.name).join(', ')}`, kind: 'lunchbox' });
    }
  }
  // 6) Aufgaben verteilen (reihum, vorhandene Zuständigkeiten bleiben)
  let i = 0;
  for (const s of steps.sort((a, b) => a.day - b.day)) {
    if (!s.assignee && input.adults.length > 1 && s.kind !== 'fresh') s.assignee = input.adults[i++ % input.adults.length];
  }
  if (input.histamine) notes.push(HISTAMINE_PREP_NOTE, 'Histaminarm: Vorgekochtes höchstens bis zum Folgetag im Kühlschrank – alles Spätere direkt einfrieren oder frisch kochen.');
  notes.push('Keine pauschale mehrtägige Kühlschranklagerung: Prepmeup plant Vorgekochtes nur innerhalb der Frist ein, spätere Portionen werden eingefroren.');
  return { steps, safety: MEALPREP_SAFETY, histamine: input.histamine, notes };
}
