import React, { useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { isCake } from '../../domain/cake';
import { DAY_SHORT, addDays, dayIndexToday, uid, weekStartOf } from '../../domain/dates';
import { batchFactor, batchServings, isBatch } from '../../domain/quantity';
import { PlanEntry, SLOTS, SLOT_LABEL, Slot, WeekPlan } from '../../domain/types';
import { useFamily } from '../../store/family';
import { PlanKind, useStore } from '../../store/store';
import { Button, Chip, Row, Sheet, Stepper } from '../components';
import { FoodThumb } from '../FoodThumb';
import { BatchToggle } from '../moments';
import { useAllRecipes, useFamilyCtx } from '../people';
import { C, F, FONT, S } from '../theme';
import { SheetState, useUi } from '../uiStore';
import { planWithChoice } from './ShopChoiceSheet';

/** die nächsten 14 Tage ab heute */
const DAYS = 14;

/**
 * Rezept aus der Rezeptansicht einplanen: Datum, Mahlzeit, Menge – danach öffnet automatisch die Einkaufsauswahl,
 * ein Button plant ein und aktualisiert die Einkaufsliste.
 */
export function PlanRecipeSheet({ s }: { s: Extract<SheetState, { type: 'planRecipe' }> }) {
  const ui = useUi();
  const store = useStore();
  const fam = useFamilyCtx();
  const recipes = useAllRecipes();
  const r = recipes[s.recipeId];
  const today = new Date();
  const [offset, setOffset] = useState(0);
  const [slot, setSlot] = useState<Slot>(r?.mealTypes.find((m) => SLOTS.includes(m)) ?? 'dinner');
  const batch = isBatch(r);
  const whole = batch || isCake(r);
  const [servings, setServings] = useState(r ? (batch ? batchServings(r, 1) : whole ? r.servings : 1) : 1);
  const canFamily = fam.active && fam.can('editPlan');
  const [scope, setScope] = useState<'me' | 'family'>('me');
  if (!r) return null;

  const date = new Date(today.getFullYear(), today.getMonth(), today.getDate() + offset);
  const week = weekStartOf(date);
  const day = dayIndexToday(date);

  const next = () => {
    const entry: PlanEntry = { id: uid('e'), day, slot, recipeId: r.id, servings, pinned: false };
    const confirmLabel = 'Einplanen & Einkaufsliste aktualisieren';
    if (scope === 'family') {
      const famWeek = useFamily.getState().weeks[week];
      const base: WeekPlan = famWeek ?? { weekStart: week, entries: [], batches: [], createdAt: Date.now(), auto: false };
      return planWithChoice({ week, scope: 'family', kind: 'accepted', entry, confirmLabel, commit: (e) => useFamily.getState().setWeek(week, { ...base, entries: [...base.entries, e] }) });
    }
    // im angezeigten Plan der Woche: übernommener Plan, sonst Entwurf
    const ws = store.weeks[week];
    const kind: PlanKind = ws?.accepted || !ws?.draft ? 'accepted' : 'draft';
    planWithChoice({ week, kind, entry, confirmLabel, commit: (e) => store.addPlanEntry(week, kind, e) });
  };

  const label = (i: number) => {
    const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() + i);
    return i === 0 ? 'Heute' : i === 1 ? 'Morgen' : `${DAY_SHORT[dayIndexToday(d)]} ${d.getDate()}.`;
  };
  const head = { fontFamily: FONT[700], color: C.navy };

  return (
    <Sheet
      visible
      title="Rezept einplanen"
      onClose={ui.close}
      testID="plan-recipe"
      footer={<Button testID="plan-recipe-next" icon="cart-outline" label="Weiter zur Einkaufsauswahl" kind="accent" big style={{ alignSelf: 'stretch', width: '100%' }} onPress={next} />}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: S.md }}>
        <FoodThumb recipe={r} size={56} radius={12} />
        <Text style={[F.h3, { flex: 1 }]} numberOfLines={2}>{r.title}</Text>
      </View>
      <View style={{ gap: S.sm }}>
        <Text style={[F.small, head]}>Wann?</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }} testID="plan-dates">
          {Array.from({ length: DAYS }, (_, i) => (
            <Chip key={i} testID={`plan-date-${i}`} label={label(i)} selected={offset === i} onPress={() => setOffset(i)} />
          ))}
        </ScrollView>
        <Text style={[F.tiny, { color: C.muted }]} testID="plan-date-text">
          {date.toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long' })}
          {week !== weekStartOf(today) ? ` · Woche ab ${addDays(week, 0).getDate()}.${addDays(week, 0).getMonth() + 1}.` : ''}
        </Text>
      </View>
      <View style={{ gap: S.sm }}>
        <Text style={[F.small, head]}>Mahlzeit</Text>
        <Row gap={6}>
          {SLOTS.map((sl) => (
            <Chip key={sl} testID={`plan-slot-${sl}`} label={SLOT_LABEL[sl]} selected={slot === sl} onPress={() => setSlot(sl)} />
          ))}
        </Row>
      </View>
      {batch ? (
        <View style={{ gap: S.sm }}>
          <Text style={[F.small, head]}>Rezeptmenge</Text>
          <BatchToggle testID="plan-factor" value={batchFactor(r, servings)} onChange={(f) => setServings(batchServings(r, f))} />
        </View>
      ) : (
        <Row style={{ justifyContent: 'space-between' }}>
          <Text style={[F.small, head]}>{whole ? 'Stücke' : 'Portionen'}</Text>
          <Stepper testID="plan-servings" label={whole ? 'Stücke' : 'Portionen'} value={servings} onChange={setServings} step={whole ? 1 : 0.5} min={whole ? 1 : 0.5} max={200} />
        </Row>
      )}
      {canFamily && (
        <Row gap={6}>
          <Chip testID="plan-scope-me" icon="person-outline" label="Mein Plan" selected={scope === 'me'} onPress={() => setScope('me')} />
          <Chip testID="plan-scope-family" icon="people-outline" label="Familienplan" selected={scope === 'family'} onPress={() => setScope('family')} />
        </Row>
      )}
      <Button testID="plan-recipe-mealprep" kind="ghost" small icon="layers-outline" label="Stattdessen als Meal Prep planen" onPress={() => ui.open({ type: 'batch', recipeId: r.id })} />
    </Sheet>
  );
}
