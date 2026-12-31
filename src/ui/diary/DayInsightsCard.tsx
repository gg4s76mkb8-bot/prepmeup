/**
 * „Dein Tag“ – Empfehlungen aus gegessenen und noch geplanten Mahlzeiten, gemessen an den eigenen Profilzielen.
 * Gegessen und geplant werden getrennt gezeigt; Vorschläge passen zu Unverträglichkeiten und Ernährungsform.
 */
import { Ionicons } from '@expo/vector-icons';
import React, { useMemo } from 'react';
import { Text, View } from 'react-native';
import { dayInsights, ideasFor, Insight, PlannedMeal } from '../../domain/dayInsights';
import { DiaryEntry, daySum, extraSum, isLive, planDiaryId } from '../../domain/diary';
import { bodyGoalsOf } from '../../domain/goals';
import { recipeNutrition } from '../../domain/nutrition';
import { checkRecipe } from '../../domain/rules';
import { useStore } from '../../store/store';
import type { IconName } from '../components';
import { targetsOf, useAllRecipes, useRules } from '../people';
import { C, F, FONT, R, S } from '../theme';
import type { DiaryMeal } from './Diary';

const ICON: Record<Insight['tone'], IconName> = { done: 'checkmark-circle-outline', plan: 'calendar-outline', gap: 'trending-up-outline', tip: 'bulb-outline' };
const fmt = (v: number) => Math.round(v).toLocaleString('de-DE');

export function DayInsightsCard({ entries, meals, week }: { entries: DiaryEntry[]; meals: DiaryMeal[]; week: string }) {
  const profile = useStore((s) => s.profile);
  const diary = useStore((s) => s.diary);
  const recipes = useAllRecipes();
  const rules = useRules();
  const data = useMemo(() => {
    const sum = daySum(entries);
    const ex = extraSum(entries);
    let veg = ex.values.veg ?? 0;
    let fruit = ex.values.fruit ?? 0;
    for (const e of entries) {
      const r = e.kind === 'recipe' && e.recipeId ? recipes[e.recipeId] : undefined;
      if (!r) continue;
      const ps = recipeNutrition(r).perServing;
      veg += ps.veg * e.amount;
      fruit += ps.fruit * e.amount;
    }
    const planned: PlannedMeal[] = meals
      .filter((m) => m.r && !m.eaten && !isLive(diary[planDiaryId(week, m.e.id)]))
      .map((m) => {
        const ps = recipeNutrition(m.r!).perServing;
        const k = m.e.servings || 1;
        return { title: m.r!.title, slot: m.e.slot, protein: ps.protein * k, kcal: ps.kcal * k, veg: ps.veg * k, fruit: ps.fruit * k };
      });
    const t = targetsOf(profile);
    const body = bodyGoalsOf(profile);
    const goals = { protein: t.protein, kcal: t.kcal, veg: t.veg, fruit: t.fruit, muscle: body.includes('muscle') || body.includes('gain') };
    const omegaKnown = entries.filter((e) => e.extra?.omega3 !== undefined).length;
    const eaten = { protein: sum.total.protein, kcal: sum.total.kcal, veg, fruit, omega3: ex.values.omega3 };
    const list = dayInsights(eaten, planned, goals, new Date().getHours(), entries.length, omegaKnown);
    const plannedSum = planned.reduce((a, p) => ({ protein: a.protein + p.protein, kcal: a.kcal + p.kcal }), { protein: 0, kcal: 0 });
    return { list, eaten, planned, plannedSum };
  }, [entries, meals, diary, week, recipes, profile]);
  const proteinGap = data.list.find((i) => i.key === 'protein' && i.tone === 'gap')?.gap;
  const recipeIdeas = useMemo(() => {
    if (!proteinGap) return [];
    const today = new Set(meals.map((m) => m.r?.id));
    return Object.values(recipes)
      .filter((r) => !r.isIdea && !today.has(r.id) && checkRecipe(r, rules).status === 'ok')
      .map((r) => ({ r, p: recipeNutrition(r).perServing.protein }))
      .filter((x) => x.p >= Math.min(proteinGap, 35) * 0.7)
      .sort((a, b) => b.p - a.p)
      .slice(0, 2);
  }, [proteinGap, recipes, rules, meals]);
  // erst, wenn heute schon etwas erfasst ist – sonst bleibt der Bereich ruhig
  if (!entries.length) return null;
  if (!data.list.length) return null;
  return (
    <View testID="day-insights" style={{ backgroundColor: C.card, borderRadius: R.lg, borderWidth: 1, borderColor: C.line, padding: S.md, gap: S.sm }}>
      <Text style={F.h3}>Dein Tag</Text>
      <Text style={[F.tiny, F.num]} testID="day-insights-split">
        Gegessen: ca. {fmt(data.eaten.protein)} g Protein · {fmt(data.eaten.kcal)} kcal
        {data.planned.length ? ` · noch geplant: ca. ${fmt(data.plannedSum.protein)} g Protein · ${fmt(data.plannedSum.kcal)} kcal` : ''}
      </Text>
      {data.list.map((i) => {
        const ideas = i.tone === 'gap' || i.tone === 'tip' ? ideasFor(i.key, rules) : [];
        return (
          <View key={i.key} style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start' }} testID={`day-insight-${i.key}`}>
            <Ionicons name={ICON[i.tone]} size={20} color={i.tone === 'done' ? C.sage : C.navy} style={{ marginTop: 1 }} />
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={[F.small, { color: C.ink }]}>{i.text}</Text>
              {ideas.length > 0 && (
                <Text style={F.tiny} testID={`day-insight-${i.key}-ideas`}>
                  Passt zu dir: {ideas.join(', ')}
                </Text>
              )}
              {i.key === 'protein' && recipeIdeas.length > 0 && (
                <Text style={[F.tiny, { fontFamily: FONT[600] }]} testID="day-insight-recipes">
                  Aus deinen Rezepten: {recipeIdeas.map((x) => `${x.r.title} (ca. ${fmt(x.p)} g)`).join(', ')}
                </Text>
              )}
            </View>
          </View>
        );
      })}
      <Text style={[F.tiny, { color: C.muted }]}>Richtwerte aus deinem Profil · erfasste Werte sind Schätzungen.</Text>
    </View>
  );
}
