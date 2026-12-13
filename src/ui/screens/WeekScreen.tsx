import { Ionicons } from '@expo/vector-icons';
import React, { useMemo } from 'react';
import { Image, Pressable, ScrollView, Text, View } from 'react-native';
import { DAY_LONG, DAY_SHORT, addDays, cookDayLabel, fmtDate, weekLabel, weekStartOf } from '../../domain/dates';
import { recipeNutrition } from '../../domain/nutrition';
import { dayBalance, suggestSupplement, supplementText } from '../../domain/planner';
import { mealTargets, proteinTarget } from '../../domain/protein';
import { weekShareText } from '../../domain/shareText';
import { PlanEntry, SLOTS, SLOT_LABEL, Slot, WeekPlan } from '../../domain/types';
import { fmtNum } from '../../domain/units';
import { useStore } from '../../store/store';
import { Button, Card, Chip, IconButton, Meter, Notice, Row, SectionTitle, Segmented, Stepper, Tag } from '../components';
import { useLayout, useViewedPlan } from '../hooks';
import { C, F, R, S, shadow } from '../theme';
import { shareText, useUi } from '../uiStore';
import { ProfileBasics } from './ProfileScreen';

export function WeekHeader() {
  const { week, plan, kind, hasDraft, hasAccepted } = useViewedPlan();
  const ui = useUi();
  const store = useStore();
  const recipes = store.recipes;
  const { tablet } = useLayout();
  const shift = (n: number) => {
    const w = weekStartOf(addDays(week, n * 7));
    store.ensureWeek(w);
    ui.setWeek(w);
  };
  return (
    <View style={{ gap: S.md }}>
      {!store.profile.onboarded && (
        <Card testID="onboarding">
          <SectionTitle title="Willkommen bei Prepmeup" sub="Richte kurz dein tägliches Proteinziel ein – der Wochenvorschlag richtet sich danach." />
          <ProfileBasics
            onDone={() => {
              store.setProfile({ onboarded: true });
              if (!store.weeks[week]?.accepted) store.proposeWeek(week);
              ui.setView('draft');
              ui.showToast('Proteinziel gespeichert – Vorschlag aktualisiert');
            }}
          />
        </Card>
      )}
      <Row style={{ justifyContent: 'space-between' }}>
        <View style={{ gap: 2, flexShrink: 1 }}>
          <Row gap={6}>
            <Ionicons name="sunny" size={18} color={C.pink} />
            <Text style={[F.small, { color: C.pink, fontWeight: '800' }]}>Prepmeup · Hello Sunshine!</Text>
          </Row>
          <Text style={F.title} accessibilityRole="header">
            Deine Woche
          </Text>
        </View>
        <Row gap={4}>
          <IconButton icon="chevron-back" label="Vorherige Woche" onPress={() => shift(-1)} bg={C.card} />
          <Text style={[F.h3, F.num]} testID="week-label">
            {weekLabel(week)}
          </Text>
          <IconButton icon="chevron-forward" label="Nächste Woche" onPress={() => shift(1)} bg={C.card} />
        </Row>
      </Row>
      <Row>
        <Button testID="action-add-meal" icon="add-circle" label="Mahlzeit hinzufügen" kind="accent" small onPress={() => ui.open({ type: 'picker', day: ui.day, slot: firstFreeSlot(plan, ui.day), mode: 'add' })} />
        <Button testID="action-import" icon="logo-instagram" label="Rezept importieren" kind="soft" small onPress={() => ui.open({ type: 'import' })} />
        <Button
          testID="action-shopping"
          icon="cart-outline"
          label="Einkaufsliste öffnen"
          kind="soft"
          small
          onPress={() => {
            ui.setTab('einkauf');
          }}
        />
      </Row>
      {kind === 'draft' ? (
        <View style={[{ backgroundColor: C.sea, borderRadius: R.lg, padding: S.lg, gap: S.md, overflow: 'hidden' }, shadow]} testID="draft-banner">
          <View pointerEvents="none" style={{ position: 'absolute', right: -34, top: -34, width: 110, height: 110, borderRadius: 55, backgroundColor: '#FFC7D7' }} />
          <View pointerEvents="none" style={{ position: 'absolute', right: 30, bottom: -60, width: 220, height: 90, borderRadius: 45, backgroundColor: '#1F9A9C' }} />
          <Row>
            <Ionicons name="sunny" size={22} color={C.pinkSoft} />
            <Text style={[F.h3, { color: C.white, flex: 1, marginRight: 64 }]}>Entwurf: automatischer Wochenvorschlag</Text>
          </Row>
          <Text style={[F.small, { color: '#E9FBF8' }]}>
            {hasAccepted
              ? 'Dein übernommener Plan bleibt gültig, bis du diesen Entwurf übernimmst.'
              : 'Passe Mahlzeiten an, fixiere Favoriten und übernimm den Plan, wenn er passt.'}
          </Text>
          <Row>
            <Button testID="accept-draft" icon="checkmark-circle" label="Plan übernehmen" kind="accent" small onPress={() => { store.acceptDraft(week); ui.setView('accepted'); ui.showToast('Wochenplan übernommen'); }} />
            <Button testID="propose-week" icon="refresh" label="Woche neu vorschlagen" kind="soft" small onPress={() => { store.proposeWeek(week); ui.setView('draft'); ui.showToast('Neuer Vorschlag – fixierte Mahlzeiten bleiben'); }} />
            {hasAccepted && <Button icon="trash-outline" label="Entwurf verwerfen" kind="ghost" small style={{ borderColor: '#7FCFCB' }} onPress={() => { store.discardDraft(week); ui.setView('accepted'); }} />}
          </Row>
        </View>
      ) : (
        <Row>
          <Tag label="Übernommener Plan" tone="coast" />
          <Button testID="propose-week" icon="refresh" label="Woche neu vorschlagen" kind="ghost" small onPress={() => { store.proposeWeek(week); ui.setView('draft'); ui.showToast('Neuer Entwurf erstellt – fixierte Mahlzeiten bleiben'); }} />
          {plan && <Button testID="share-week" icon="share-outline" label="Woche teilen" kind="ghost" small onPress={() => shareText('Wochenplan', weekShareText(plan, recipes, store.profile))} />}
        </Row>
      )}
      {hasDraft && hasAccepted && (
        <Segmented
          label="Ansicht"
          value={kind}
          onChange={(v) => ui.setView(v)}
          options={[
            { value: 'draft', label: 'Entwurf' },
            { value: 'accepted', label: 'Übernommen' },
          ]}
        />
      )}
      {kind === 'draft' && plan && (
        <Row>
          <Button testID="share-week" icon="share-outline" label="Woche teilen" kind="ghost" small onPress={() => shareText('Wochenplan', weekShareText(plan, recipes, store.profile))} />
        </Row>
      )}
      {!tablet && <DayStrip />}
    </View>
  );
}

const firstFreeSlot = (plan: WeekPlan | undefined, day: number): Slot =>
  SLOTS.find((s) => !plan?.entries.some((e) => e.day === day && e.slot === s)) ?? 'snack';

/** Tagesauswahl mit Proteinstatus – horizontal am Smartphone, als Liste auf dem iPad. */
export function DayStrip({ vertical }: { vertical?: boolean }) {
  const { plan, week } = useViewedPlan();
  const recipes = useStore((s) => s.recipes);
  const profile = useStore((s) => s.profile);
  const day = useUi((s) => s.day);
  const setDay = useUi((s) => s.setDay);
  const balances = useMemo(() => [0, 1, 2, 3, 4, 5, 6].map((d) => dayBalance(plan, d, recipes, profile)), [plan, recipes, profile]);
  const items = balances.map((b, d) => {
    const ok = b.nutr.protein >= b.target - 0.5;
    const sel = d === day;
    return (
      <Pressable
        key={d}
        testID={`day-${d}`}
        accessibilityRole="tab"
        aria-selected={sel}
        accessibilityLabel={`${DAY_LONG[d]}, ${b.mealCount} Mahlzeiten, Protein ${Math.round(b.nutr.protein)} von ${b.target} Gramm, ${ok ? 'Ziel erreicht' : 'Ziel nicht erreicht'}`}
        onPress={() => setDay(d)}
        style={[
          vertical ? { flexDirection: 'row', alignItems: 'center', gap: S.md, padding: S.md, borderRadius: R.md } : { width: 74, padding: S.sm, borderRadius: R.md, alignItems: 'center', gap: 4 },
          { backgroundColor: sel ? C.sea : C.card },
          !sel && { borderWidth: 1, borderColor: C.line },
        ]}
      >
        <View style={vertical ? { width: 48 } : { alignItems: 'center' }}>
          <Text style={[F.h3, { color: sel ? C.white : C.navy }]}>{DAY_SHORT[d]}</Text>
          <Text style={[F.tiny, { color: sel ? '#D8F6F2' : C.muted }]}>{fmtDate(addDays(week, d))}</Text>
        </View>
        {vertical ? (
          <View style={{ flex: 1, gap: 4 }}>
            <View style={{ height: 8, borderRadius: 4, backgroundColor: sel ? '#3E9BA0' : C.sandDeep, overflow: 'hidden' }}>
              <View style={{ width: `${Math.min(100, (b.nutr.protein / Math.max(1, b.target)) * 100)}%`, height: '100%', backgroundColor: ok ? (sel ? C.white : C.sea) : C.pink }} />
            </View>
            <Text style={[F.tiny, F.num, { color: sel ? C.white : C.navy }]}>
              {b.provisional ? 'ca. ' : ''}
              {Math.round(b.nutr.protein)}/{b.target} g Protein · {b.mealCount} Mahlz.
            </Text>
          </View>
        ) : (
          <Row gap={2} style={{ justifyContent: 'center' }}>
            <Ionicons name={ok ? 'checkmark-circle' : 'ellipse-outline'} size={14} color={sel ? C.white : ok ? C.sea : C.pink} />
            <Text style={[F.tiny, F.num, { color: sel ? C.white : C.navy, fontWeight: '700' }]}>{Math.round(b.nutr.protein)} g</Text>
          </Row>
        )}
        {vertical && <Ionicons name={ok ? 'checkmark-circle' : 'alert-circle-outline'} size={20} color={sel ? C.white : ok ? C.sea : C.pink} accessibilityLabel={ok ? 'Ziel erreicht' : 'Ziel offen'} />}
      </Pressable>
    );
  });
  if (vertical) return <View style={{ gap: S.sm }}>{items}</View>;
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: S.sm, paddingVertical: 2 }}>
      {items}
    </ScrollView>
  );
}

export function DayDetail() {
  const { plan, kind, week } = useViewedPlan();
  const ui = useUi();
  const store = useStore();
  const { recipes, profile, pantry } = store;
  const day = ui.day;
  const b = dayBalance(plan, day, recipes, profile);
  const MT = mealTargets(proteinTarget(profile).target, profile.mealShares);
  const sup = b.missingProtein >= 3 ? suggestSupplement(b.missingProtein, profile, pantry, plan, recipes) : undefined;
  return (
    <View style={{ gap: S.lg }}>
      <Card testID="day-balance">
        <SectionTitle title={`${DAY_LONG[day]}, ${fmtDate(addDays(week, day))}`} sub={kind === 'draft' ? 'Entwurf' : 'Übernommener Plan'} />
        <Meter testID="meter-protein" label="Protein" value={b.nutr.protein} goal={b.target} unit="g" planned provisional={b.provisional} />
        <Row style={{ alignItems: 'flex-start' }} gap={S.lg}>
          <View style={{ flex: 1, minWidth: 140 }}>
            <Meter label="Gemüse" value={b.nutr.veg} goal={b.vegGoal} unit="g" planned compact />
          </View>
          <View style={{ flex: 1, minWidth: 140 }}>
            <Meter label="Obst" value={b.nutr.fruit} goal={b.fruitGoal} unit="g" planned compact />
          </View>
        </Row>
        <Text style={F.tiny}>
          {fmtNum(b.nutr.kcal)} kcal geplant{b.estimated ? ' · enthält Schätzwerte (EL, TL, Stück)' : ''}
        </Text>
        {b.provisional && (
          <Notice tone="warn" icon="help-circle-outline" text={`Vorläufige Bilanz – es fehlen Werte: ${b.missingValues.slice(0, 4).join('; ')}${b.missingValues.length > 4 ? ' …' : ''}`} />
        )}
        {sup && (
          <Notice tone="pink" icon="add-circle-outline" text={`Noch ${fmtNum(b.missingProtein)} g Protein offen. Vorschlag: ${supplementText(sup)}.`} />
        )}
      </Card>
      {SLOTS.map((slot) => {
        const entries = plan?.entries.filter((e) => e.day === day && e.slot === slot) ?? [];
        return (
          <View key={slot} style={{ gap: S.sm }} testID={`slot-${slot}`}>
            <Row style={{ justifyContent: 'space-between' }}>
              <Text style={F.h3}>{SLOT_LABEL[slot]}</Text>
              <Text style={F.tiny}>
                Richtwert ≈ {MT[slot]} g · geplant {fmtNum(b.bySlot[slot].protein)} g
              </Text>
            </Row>
            {entries.map((e) => (
              <MealCard key={e.id} entry={e} />
            ))}
            <Pressable
              testID={`add-${slot}`}
              accessibilityRole="button"
              accessibilityLabel={`${SLOT_LABEL[slot]} hinzufügen`}
              onPress={() => ui.open({ type: 'picker', day, slot, mode: 'add' })}
              style={({ pressed }) => [
                { minHeight: 48, borderRadius: R.md, borderWidth: 1.5, borderStyle: 'dashed', borderColor: C.coastStrong, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 6 },
                pressed && { backgroundColor: C.coast },
              ]}
            >
              <Ionicons name="add" size={18} color={C.navy} />
              <Text style={[F.small, { color: C.navy, fontWeight: '600' }]}>{entries.length ? 'Weitere hinzufügen' : `${SLOT_LABEL[slot]} hinzufügen`}</Text>
            </Pressable>
          </View>
        );
      })}
      <MealPrepSection />
      <WeekTotals />
    </View>
  );
}

function MealCard({ entry }: { entry: PlanEntry }) {
  const { kind, week, plan } = useViewedPlan();
  const r = useStore((s) => s.recipes[entry.recipeId]);
  const setServings = useStore((s) => s.setServings);
  const togglePin = useStore((s) => s.togglePin);
  const ui = useUi();
  if (!r) return null;
  const n = recipeNutrition(r);
  const contribution = n.perServing.protein * entry.servings;
  const batch = entry.batchId ? plan?.batches.find((b) => b.id === entry.batchId) : undefined;
  return (
    <Card style={{ padding: S.md, gap: S.sm }} testID={`meal-${entry.day}-${entry.slot}`}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${r.title} öffnen`}
        onPress={() => ui.push({ name: 'recipe', id: r.id, servings: entry.servings })}
        style={{ flexDirection: 'row', gap: S.md, alignItems: 'center' }}
      >
        {r.photoUri ? (
          <Image source={{ uri: r.photoUri }} style={{ width: 56, height: 56, borderRadius: 14 }} accessibilityIgnoresInvertColors />
        ) : (
          <View style={{ width: 56, height: 56, borderRadius: 14, backgroundColor: C.coast, alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name="restaurant-outline" size={24} color={C.navy} />
          </View>
        )}
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={F.h3} numberOfLines={2} testID="meal-title">
            {r.title}
          </Text>
          <Text style={[F.small, F.num]} testID="meal-protein">
            {n.provisional ? 'ca. ' : ''}
            {fmtNum(contribution)} g Protein
            {entry.servings !== 1 ? ` (${fmtNum(entry.servings, 2)} × ${fmtNum(n.perServing.protein)} g)` : ` · ${fmtNum(n.perServing.protein)} g pro Portion`}
          </Text>
        </View>
      </Pressable>
      <Row style={{ justifyContent: 'space-between' }}>
        <Row gap={6}>
          {batch && <Tag label={`Meal Prep · gekocht ${cookDayLabel(batch.cookDay)}`} tone="sand" />}
          {entry.pinned && <Tag label="Fixiert" tone="pink" />}
          {n.provisional && <Tag label="Werte fehlen" tone="warn" />}
        </Row>
        <Row gap={4}>
          <Stepper testID={`servings-${entry.day}-${entry.slot}`} label="Portionen" value={entry.servings} step={0.5} min={0.5} onChange={(v) => setServings(week, kind, entry.id, v)} />
          <IconButton
            testID={`pin-${entry.day}-${entry.slot}`}
            icon={entry.pinned ? 'lock-closed' : 'lock-open-outline'}
            label={entry.pinned ? 'Fixierung lösen' : 'Mahlzeit fixieren'}
            onPress={() => togglePin(week, kind, entry.id)}
            color={entry.pinned ? C.pink : C.navy}
          />
          <IconButton testID={`more-${entry.day}-${entry.slot}`} icon="ellipsis-horizontal" label="Weitere Aktionen: tauschen, verschieben, kopieren, entfernen" onPress={() => ui.open({ type: 'entry', entryId: entry.id })} />
        </Row>
      </Row>
    </Card>
  );
}

function MealPrepSection() {
  const { plan } = useViewedPlan();
  const recipes = useStore((s) => s.recipes);
  const ui = useUi();
  return (
    <Card testID="mealprep">
      <SectionTitle
        title="Meal Prep"
        sub="Einmal kochen, an mehreren Tagen essen"
        right={<Button testID="plan-batch" icon="flame-outline" label="Charge planen" kind="soft" small onPress={() => ui.open({ type: 'batch' })} />}
      />
      {(plan?.batches ?? []).length === 0 && <Text style={F.small}>Noch keine Charge geplant.</Text>}
      {plan?.batches.map((b) => {
        const r = recipes[b.recipeId];
        if (!r) return null;
        const eaters = plan.entries.filter((e) => e.batchId === b.id).sort((a, z) => a.day - z.day);
        const assigned = eaters.reduce((s, e) => s + e.servings, 0);
        const free = b.totalServings - assigned;
        return (
          <Pressable key={b.id} accessibilityRole="button" accessibilityLabel={`Charge ${r.title} bearbeiten`} onPress={() => ui.open({ type: 'batch', batchId: b.id })} style={{ flexDirection: 'row', gap: S.md, alignItems: 'center', paddingVertical: 6 }}>
            <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: C.pinkSoft, alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons name="flame" size={20} color={C.pink} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={F.h3} numberOfLines={1}>
                {r.title}
              </Text>
              <Text style={F.small}>
                {cookDayLabel(b.cookDay)}: {fmtNum(b.totalServings, 1)} Portionen kochen → {eaters.map((e) => `${DAY_SHORT[e.day]} ${SLOT_LABEL[e.slot]}`).join(', ')}
                {free > 0.01 ? ` · ${fmtNum(free, 1)} übrig (z. B. einfrieren)` : ''}
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={C.muted} />
          </Pressable>
        );
      })}
    </Card>
  );
}

function WeekTotals() {
  const { plan } = useViewedPlan();
  const recipes = useStore((s) => s.recipes);
  const profile = useStore((s) => s.profile);
  const bs = [0, 1, 2, 3, 4, 5, 6].map((d) => dayBalance(plan, d, recipes, profile));
  const reached = bs.filter((b) => b.nutr.protein >= b.target - 0.5).length;
  const veg = bs.reduce((s, b) => s + b.nutr.veg, 0);
  const fruit = bs.reduce((s, b) => s + b.nutr.fruit, 0);
  return (
    <Card testID="week-totals">
      <SectionTitle title="Wochenübersicht" />
      <Row gap={S.lg} style={{ alignItems: 'flex-start' }}>
        <Stat big={`${reached}/7`} label="Tage mit erreichtem Proteinziel" />
        <Stat big={`${fmtNum(veg / 1000, 1)} kg`} label={`Gemüse geplant (Ziel ${fmtNum((profile.vegGoalG * 7) / 1000, 1)} kg)`} />
        <Stat big={`${fmtNum(fruit / 1000, 1)} kg`} label={`Obst geplant (Ziel ${fmtNum((profile.fruitGoalG * 7) / 1000, 2)} kg)`} />
      </Row>
    </Card>
  );
}

function Stat({ big, label }: { big: string; label: string }) {
  return (
    <View style={{ flex: 1, minWidth: 120, gap: 2 }}>
      <Text style={[F.title, F.num, { fontSize: 28 }]}>{big}</Text>
      <Text style={F.small}>{label}</Text>
    </View>
  );
}

export function WeekScreen() {
  const { tablet } = useLayout();
  if (tablet) {
    return (
      <View style={{ flex: 1, flexDirection: 'row' }}>
        <ScrollView style={{ width: 300, flexGrow: 0, borderRightWidth: 1, borderRightColor: C.line }} contentContainerStyle={{ padding: S.lg, gap: S.md }}>
          <Text style={F.h2}>Tage</Text>
          <DayStrip vertical />
        </ScrollView>
        <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: S.xl, gap: S.lg, maxWidth: 900 }}>
          <WeekHeader />
          <DayDetail />
        </ScrollView>
      </View>
    );
  }
  return (
    <ScrollView contentContainerStyle={{ padding: S.lg, gap: S.lg, paddingBottom: 32 }}>
      <WeekHeader />
      <DayDetail />
    </ScrollView>
  );
}

export { Chip };
