/**
 * Daten für die Startseite „Heute“ – aus denselben Funktionen wie Einkaufsliste und Meal Prep,
 * damit die Zahlen übereinstimmen (persönliche Liste).
 */
import { useMemo } from 'react';
import { addDays, weekStartOf } from '../domain/dates';
import { eventSources, occurrencesInWeek } from '../domain/events';
import { fridgeDays } from '../domain/mealprep';
import { rulesOf } from '../domain/rules';
import { ITEMS_DOC, decodeItems, visibleIn } from '../domain/shopItems';
import { IngredientSource, buildShoppingList, dropCarried, firstShopDay, planSources, prepShopOverrides, shopItemSources, weekShoppingSources } from '../domain/shopping';
import { WeekPlan } from '../domain/types';
import { activePlan, useStore } from '../store/store';
import { useAllRecipes, useFamilyCtx } from './people';
import { useWeekData } from './weekData';

export interface ShopDay {
  day: number;
  /** offene Artikel, die an diesem Tag gekauft werden */
  count: number;
  /** Meal-Prep-Tage, für die eingekauft wird */
  prep: number[];
}

/** Offene Einkäufe je Tag der Woche (nicht abgehakt, ohne Vorrat/Basics). */
export function useOpenPurchases(week: string): ShopDay[] {
  const store = useStore();
  const recipes = useAllRecipes();
  const fam = useFamilyCtx();
  const data = useWeekData(week);
  const nextWeek = weekStartOf(addDays(week, 7));
  const nextPlan = activePlan(store.weeks[nextWeek]);
  const plan = activePlan(store.weeks[week]);
  const checked = store.checked[week];
  const checkedNext = store.checked[nextWeek];
  const people = store.profile.people ?? 1;
  return useMemo(() => {
    const of = (p: WeekPlan | undefined, prepShop: Record<number, number>): IngredientSource[] =>
      p ? planSources(p, recipes, people, { prepShop }).map((src) => ({ ...src, people: src.people.length ? src.people : [fam.myId] })) : [];
    // wie die Einkaufsliste: Einkaufstage, Rezepte der Folgewoche, schon Gekauftes, Einkäufe ohne Wochenplan
    const shopDays = store.profile.shopDays;
    const thisWeek = weekStartOf(new Date());
    const part = weekShoppingSources(dropCarried(of(plan, prepShopOverrides(checked)), checked), of(nextPlan, prepShopOverrides(checkedNext)), {
      nextFirstShop: firstShopDay(shopDays, nextPlan?.shopDay),
      ownFirstShop: week > thisWeek ? firstShopDay(shopDays, plan?.shopDay) : undefined,
    });
    const sources = [...part.sources];
    for (const ev of data.events) {
      const mine = ev.responsible === fam.myId || ev.responsible === 'me' || !ev.responsible;
      if (!mine) continue;
      for (const occ of occurrencesInWeek(ev, week)) sources.push(...eventSources(ev, occ.date, occ.day, recipes));
    }
    const manual = decodeItems(store.checked[ITEMS_DOC]).filter((m) => visibleIn(m, week));
    sources.push(...shopItemSources(manual, recipes));
    if (!sources.length && !manual.length) return [];
    const items = buildShoppingList(undefined, recipes, store.pantry, store.packs, people, sources, {
      shopDays,
      today: week === thisWeek ? (new Date().getDay() + 6) % 7 : undefined,
      shopDay: plan?.shopDay,
      histamine: rulesOf(store.profile).histamine !== 'off',
      manual,
              basics: store.profile.kitchenBasics,
      keepDays: fridgeDays(store.profile),
    });
    const by = new Map<number, ShopDay>();
    for (const it of items) {
      if (!it.needsPurchase || it.basic) continue;
      for (const p of it.parts) {
        if (checked?.[p.key] === p.sig) continue;
        const d = by.get(p.day) ?? { day: p.day, count: 0, prep: [] };
        d.count++;
        for (const x of p.prep ?? []) if (!d.prep.includes(x)) d.prep.push(x);
        by.set(p.day, d);
      }
    }
    return [...by.values()].sort((a, b) => a.day - b.day);
  }, [plan, nextPlan, checked, checkedNext, recipes, people, fam.myId, data.events, store.checked, store.pantry, store.packs, store.profile, week]);
}
