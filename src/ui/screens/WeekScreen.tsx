/**
 * Reiter „Woche“ – erst planen, dann optimieren:
 *   1. „Deine Woche“ + Drei-Punkte-Menü   2. Kalenderwoche   3. sieben Wochentage
 *   4. kompakte Wochenziele (geplant)     5. Tagesansicht / Wochenübersicht
 *   6. Mahlzeiten   7. Meal Prep   8. Wochenentwurf   9. Planungshinweise   10. Einkaufsliste
 * Alle bisherigen Funktionen bleiben erreichbar – über Menü, Mahlzeit-Menü und Bottom Sheets.
 * Verträglichkeitskonflikte stehen direkt an der betroffenen Mahlzeit.
 */
import { amountText, batchServings, entryIntake, isBatch } from '../../domain/quantity';
import { useRules } from '../people';
import { portionWord } from '../../domain/cake';
import { useFamily } from '../../store/family';
import { AudiencePicker, FamilyWeekView } from './FamilyWeek';
import { Ionicons } from '@expo/vector-icons';
import React, { useMemo, useRef, useState } from 'react';
import { Modal, Platform, Pressable, ScrollView, Text, View, useWindowDimensions } from 'react-native';
import { create } from 'zustand';
import { DAY_LONG, DAY_SHORT, addDays, cookDayLabel, dayIndexToday, fmtDate, uid, weekStartOf } from '../../domain/dates';
import { planWithChoice } from '../sheets/ShopChoiceSheet';
import { recipeNutrition } from '../../domain/nutrition';
import { dayBalance, dayHints, microGaps, plannable, poolInfo, suggestSupplement, supplementText, weekSummary } from '../../domain/planner';
import { mealPrepPlan } from '../../domain/mealprep';
import { MICROS, MICRO_LABEL } from '../../domain/references';
import { RecipeCheck, checkRecipe, rulesOf } from '../../domain/rules';
import { FoodThumb } from '../FoodThumb';
import { energyEstimate, mealTargets, proteinTarget } from '../../domain/protein';
import { weekShareText } from '../../domain/shareText';
import { GoalValue, IssueAction, PlanIssue, dayHeading, excludedRecipes, lowMeatInfo, planIssues, weekGoals, weekRangeLabel } from '../../domain/weekOverview';
import { PlanEntry, Recipe, SLOTS, SLOT_LABEL, Slot, WeekPlan } from '../../domain/types';
import { fmtNum } from '../../domain/units';
import { useStore } from '../../store/store';
import { Button, Chip, IconButton, IconName, Meter, Notice, Row, Segmented, Sheet, Tag } from '../components';
import { useLayout, useViewedPlan } from '../hooks';
import { C, F, R, S, shadow, FONT } from '../theme';
import { shareText, useUi } from '../uiStore';
import { BriefPreset, ProfileBasics } from './ProfileScreen';

const firstFreeSlot = (plan: WeekPlan | undefined, day: number): Slot =>
  SLOTS.find((s) => !plan?.entries.some((e) => e.day === day && e.slot === s)) ?? 'snack';

/** Aktion erst nach dem Schließen des Menüs ausführen (iOS kann nicht zwei Modals gleichzeitig zeigen). */
const afterMenu = (fn: () => void) => (Platform.OS === 'ios' ? setTimeout(fn, 350) : fn());

/** Ruhige, flache Karte ohne Schatten – für Mahlzeiten und kompakte Zeilen. */
const flat = { backgroundColor: C.card, borderRadius: R.md, borderWidth: 1, borderColor: C.line } as const;

const SLOT_ICON: Record<Slot, IconName> = { breakfast: 'cafe-outline', lunch: 'restaurant-outline', dinner: 'moon-outline', snack: 'nutrition-outline' };

// ───────────────────────── Bottom Sheets der Wochenseite ─────────────────────────

type WeekSheet = { type: 'slot'; day: number; slot: Slot } | { type: 'check'; entryId: string } | { type: 'draft' } | { type: 'rules' };

const useWeekSheet = create<{ sheet?: WeekSheet; open: (s: WeekSheet) => void; close: () => void }>((set) => ({
  sheet: undefined,
  open: (sheet) => set({ sheet }),
  close: () => set({ sheet: undefined }),
}));

/** Erst das eigene Sheet schließen, dann die Aktion (öffnet ggf. ein anderes Sheet). */
const thenDo = (fn: () => void) => {
  useWeekSheet.getState().close();
  afterMenu(fn);
};

// ───────────────────────── Kopf: Titel, Menü, Kalenderwoche, Wochentage ─────────────────────────

interface MenuItem {
  testID: string;
  icon: IconName;
  label: string;
  onPress: () => void;
  danger?: boolean;
}

function WeekMenu() {
  const { week, plan, kind, hasDraft, hasAccepted } = useViewedPlan();
  const ui = useUi();
  const store = useStore();
  const openSheet = useWeekSheet((s) => s.open);
  const { width } = useWindowDimensions();
  const ref = useRef<React.ComponentRef<typeof View>>(null);
  const [pos, setPos] = useState<{ top: number; right: number } | undefined>();
  const items: MenuItem[] = [
    {
      testID: 'menu-propose-week',
      icon: 'sparkles-outline',
      label: hasDraft || hasAccepted ? 'Woche neu vorschlagen' : 'Woche automatisch planen',
      onPress: () => {
        store.proposeWeek(week);
        ui.setView('draft');
        ui.showToast('Neuer Entwurf erstellt – fixierte Mahlzeiten bleiben');
      },
    },
    { testID: 'menu-add-meal', icon: 'add-circle-outline', label: 'Mahlzeit hinzufügen', onPress: () => ui.open({ type: 'picker', day: ui.day, slot: firstFreeSlot(plan, ui.day), mode: 'add' }) },
    { testID: 'action-import', icon: 'link-outline', label: 'Rezept importieren', onPress: () => ui.open({ type: 'import' }) },
    { testID: 'plan-batch', icon: 'flame-outline', label: 'Meal Prep planen', onPress: () => ui.open({ type: 'batch' }) },
    { testID: 'menu-rules', icon: 'shield-checkmark-outline', label: 'Verträglichkeiten ansehen', onPress: () => openSheet({ type: 'rules' }) },
    ...(plan ? [{ testID: 'share-week', icon: 'share-outline' as IconName, label: 'Woche teilen', onPress: () => shareText('Wochenplan', weekShareText(plan, store.recipes, store.profile)) }] : []),
    { testID: 'action-print', icon: 'print-outline', label: 'Wochenplan drucken (A4)', onPress: () => ui.open({ type: 'print' }) },
    ...(kind === 'draft' && hasDraft && hasAccepted
      ? [{ testID: 'discard-draft', icon: 'trash-outline' as IconName, label: 'Entwurf verwerfen', danger: true, onPress: () => { store.discardDraft(week); ui.setView('accepted'); ui.showToast('Entwurf verworfen'); } }]
      : []),
  ];
  const show = () => {
    const el = ref.current;
    if (!el) return;
    el.measureInWindow((x: number, y: number, w: number, h: number) => setPos({ top: y + h + 6, right: Math.max(8, width - x - w) }));
  };
  return (
    <View ref={ref} collapsable={false}>
      <IconButton testID="week-menu" icon="ellipsis-horizontal" label="Weitere Aktionen: automatisch planen, importieren, Verträglichkeiten, teilen, drucken" onPress={show} bg={C.card} />
      <Modal visible={!!pos} transparent animationType="fade" statusBarTranslucent onRequestClose={() => setPos(undefined)}>
        <Pressable style={{ flex: 1, backgroundColor: 'rgba(19,38,58,0.14)' }} onPress={() => setPos(undefined)} accessibilityLabel="Menü schließen" testID="week-menu-backdrop">
          {pos && (
            <View
              testID="week-menu-list"
              accessibilityRole="menu"
              style={[{ position: 'absolute', top: pos.top, right: pos.right, minWidth: 260, backgroundColor: C.card, borderRadius: R.md, paddingVertical: 6, borderWidth: 1, borderColor: C.line }, shadow]}
            >
              {items.map((it) => (
                <Pressable
                  key={it.testID}
                  testID={it.testID}
                  accessibilityRole="menuitem"
                  onPress={() => {
                    setPos(undefined);
                    afterMenu(it.onPress);
                  }}
                  style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 46, paddingHorizontal: 16 }, pressed && { backgroundColor: C.coast }]}
                >
                  <Ionicons name={it.icon} size={20} color={it.danger ? C.pinkDeep : C.navy} />
                  <Text style={[F.body, { fontFamily: FONT[600] }]}>{it.label}</Text>
                </Pressable>
              ))}
            </View>
          )}
        </Pressable>
      </Modal>
    </View>
  );
}

function WeekTop() {
  const { week } = useViewedPlan();
  const ui = useUi();
  const store = useStore();
  const shift = (n: number) => {
    const w = weekStartOf(addDays(week, n * 7));
    store.ensureWeek(w);
    ui.setWeek(w);
  };
  return (
    <View style={{ gap: S.md }}>
      <Row style={{ justifyContent: 'space-between', flexWrap: 'nowrap' }}>
        <View style={{ gap: 2, flexShrink: 1 }}>
          <Text style={F.eyebrow}>Prepmeup · Wochenplan</Text>
          <Text style={[F.title, { fontSize: 32, lineHeight: 38 }]} accessibilityRole="header">
            Deine Woche
          </Text>
        </View>
        <WeekMenu />
      </Row>
      <Row style={{ justifyContent: 'space-between', flexWrap: 'nowrap' }}>
        <IconButton icon="chevron-back" label="Vorherige Woche" onPress={() => shift(-1)} />
        <Text style={[F.h3, F.num, { flexShrink: 1, textAlign: 'center' }]} testID="week-label" numberOfLines={1}>
          {weekRangeLabel(week)}
        </Text>
        <IconButton icon="chevron-forward" label="Nächste Woche" onPress={() => shift(1)} />
      </Row>
      <DayStrip />
    </View>
  );
}

/** Sieben Wochentage nebeneinander: Kürzel, Datum, Planungsstatus (Punkt + Bedienhilfe-Text). */
export function DayStrip() {
  const { plan, week } = useViewedPlan();
  const recipes = useStore((s) => s.recipes);
  const profile = useStore((s) => s.profile);
  const day = useUi((s) => s.day);
  const setDay = useUi((s) => s.setDay);
  const balances = useMemo(() => [0, 1, 2, 3, 4, 5, 6].map((d) => dayBalance(plan, d, recipes, profile)), [plan, recipes, profile]);
  const today = weekStartOf(new Date()) === week ? dayIndexToday() : -1;
  return (
    <View style={{ flexDirection: 'row', gap: 6 }} accessibilityRole="tablist" testID="day-strip">
      {balances.map((b, d) => {
        const sel = d === day;
        const planned = b.mealCount > 0;
        const ok = planned && b.protein.status !== 'below';
        const date = addDays(week, d).getDate();
        const status = !planned ? 'noch nichts geplant' : ok ? 'gut geplant' : 'noch offen';
        return (
          <Pressable
            key={d}
            testID={`day-${d}`}
            accessibilityRole="tab"
            aria-selected={sel}
            data-status={!planned ? 'empty' : ok ? 'ok' : 'open'}
            accessibilityLabel={`${DAY_LONG[d]}, ${fmtDate(addDays(week, d))}${d === today ? ', heute' : ''}: ${b.mealCount} Mahlzeiten, ${status}`}
            onPress={() => setDay(d)}
            style={({ pressed }) => [
              { flex: 1, minWidth: 0, alignItems: 'center', gap: 2, paddingTop: 9, paddingBottom: 8, borderRadius: R.md, backgroundColor: sel ? C.navy : C.card },
              !sel && d === today && { borderWidth: 1.5, borderColor: C.pink },
              pressed && !sel && { backgroundColor: C.coast },
            ]}
          >
            <Text style={[F.tiny, { color: sel ? '#D5DEE8' : C.muted, fontFamily: FONT[600] }]}>{DAY_SHORT[d]}</Text>
            <Text style={[F.h2, F.num, { color: sel ? C.white : C.navy, fontSize: 19, lineHeight: 24 }]}>{date}</Text>
            <View
              style={{
                width: 6,
                height: 6,
                borderRadius: 3,
                backgroundColor: ok ? (sel ? C.pink : C.sage) : planned ? (sel ? C.white : C.coastStrong) : 'transparent',
              }}
            />
          </Pressable>
        );
      })}
    </View>
  );
}

// ───────────────────────── Wochenziele (kompakt) ─────────────────────────

function GoalCell({ label, icon, g, color, testID }: { label: string; icon: IconName; g: GoalValue; color: string; testID: string }) {
  const pct = Math.round(g.pct * 100);
  return (
    <View
      style={{ flex: 1, minWidth: 0, gap: 4 }}
      testID={testID}
      accessible
      accessibilityLabel={`${label}: ${pct} Prozent des Wochenziels geplant (${fmtNum(g.value)} von ${fmtNum(g.goal)} g)`}
    >
      <Row gap={5} style={{ flexWrap: 'nowrap' }}>
        <Ionicons name={icon} size={15} color={color} />
        <Text style={[F.tiny, { color: C.navy, flexShrink: 1 }]} numberOfLines={1}>
          {label}
        </Text>
      </Row>
      <Text style={[F.h2, F.num, { fontSize: 22, lineHeight: 26 }]}>{pct} %</Text>
      <View style={{ height: 5, borderRadius: 3, backgroundColor: C.sandDeep, overflow: 'hidden' }}>
        <View style={{ width: `${Math.min(100, pct)}%`, height: '100%', borderRadius: 3, backgroundColor: color }} />
      </View>
    </View>
  );
}

function GoalsCard({ open, setOpen }: { open: boolean; setOpen: (v: boolean) => void }) {
  const { plan } = useViewedPlan();
  const recipes = useStore((s) => s.recipes);
  const profile = useStore((s) => s.profile);
  const g = useMemo(() => weekGoals(plan, recipes, profile), [plan, recipes, profile]);
  return (
    <View testID="goals-week" style={[flat, { padding: S.md, gap: S.md }]}>
      <Pressable
        accessibilityRole="button"
        aria-expanded={open}
        accessibilityLabel={`Deine Wochenziele, geplante Werte – ${open ? 'Details ausblenden' : 'Details anzeigen'}`}
        onPress={() => setOpen(!open)}
        testID="week-goals"
        style={{ gap: S.sm }}
      >
        <Row style={{ justifyContent: 'space-between', flexWrap: 'nowrap' }}>
          <Text style={[F.small, { color: C.navy, fontFamily: FONT[700], flexShrink: 1 }]} numberOfLines={1}>
            Wochenziele <Text style={[F.tiny, { fontFamily: FONT[500] }]}>· geplant{g.provisional ? ', teils geschätzt' : ''}</Text>
          </Text>
          <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={18} color={C.navy} />
        </Row>
        <View style={{ flexDirection: 'row', gap: S.md }}>
          <GoalCell label="Protein" icon="barbell-outline" g={g.protein} color={C.navy} testID="goal-bar-protein" />
          <GoalCell label="Gemüse" icon="leaf-outline" g={g.veg} color={C.sage} testID="goal-bar-veg" />
          <GoalCell label="Obst" icon="nutrition-outline" g={g.fruit} color={C.pink} testID="goal-bar-fruit" />
        </View>
      </Pressable>
      {open && (
        <View style={{ gap: S.md }}>
          <Text style={[F.tiny, { color: C.navy }]} testID="goal-message">
            Geplante Werte – noch nicht gegessen. {g.message}
          </Text>
          <GoalsDetail />
        </View>
      )}
    </View>
  );
}

/** Details beim Antippen: Tagesbilanz des gewählten Tags und Wochenwerte. */
function GoalsDetail() {
  const { plan, week } = useViewedPlan();
  const store = useStore();
  const { recipes, profile, pantry } = store;
  const day = useUi((s) => s.day);
  const b = dayBalance(plan, day, recipes, profile);
  const sup = b.missingProtein >= 3 ? suggestSupplement(b.missingProtein, profile, pantry, plan, recipes) : undefined;
  const meatInfo = lowMeatInfo(plan, recipes, profile);
  return (
    <View testID="goals-detail" style={{ gap: S.md, borderTopWidth: 1, borderTopColor: C.line, paddingTop: S.md }}>
      <View testID="day-balance" style={{ gap: S.sm }}>
        <Text style={F.h3}>
          {DAY_LONG[day]}, {fmtDate(addDays(week, day))}
        </Text>
        <Meter testID="meter-protein" label="Protein" value={b.nutr.protein} goal={b.target} unit="g" planned provisional={b.provisional} compact />
        <Meter label="Gemüse" value={b.nutr.veg} goal={b.vegGoal} unit="g" planned compact testID="meter-veg" />
        <Meter label="Obst" value={b.nutr.fruit} goal={b.fruitGoal} unit="g" planned compact testID="meter-fruit" />
        <Meter label="Ballaststoffe" value={b.nutr.fiber} goal={b.fiberGoal} unit="g" planned compact testID="meter-fiber" />
        {b.mealCount > 0 && (
          <Text style={[F.tiny, { color: C.navy }]} testID="protein-deviation">
            Protein: {b.protein.text}
          </Text>
        )}
        <Text style={[F.tiny, F.num]} testID="macros">
          {fmtNum(b.nutr.kcal)} kcal{b.kcalTarget ? ` von ca. ${fmtNum(b.kcalTarget)} kcal (Schätzung)` : ''} · Fett {fmtNum(b.nutr.fat)} g · Kohlenhydrate {fmtNum(b.nutr.carbs)} g
          {b.estimated ? ' · enthält Schätzwerte (EL, TL, Stück)' : ''}
          {b.unknown.length && !b.provisional ? ' · einzelne Werte unbekannt (Mindestwerte)' : ''}
        </Text>
        {b.provisional && <Text style={F.tiny}>Vorläufig – es fehlen Werte: {b.missingValues.slice(0, 3).join('; ')}{b.missingValues.length > 3 ? ' …' : ''}</Text>}
        {dayHints(b)
          .filter((h) => !h.startsWith('Nährwerte unvollständig') && !h.startsWith('Protein:'))
          .map((h) => (
            <Text key={h} style={F.tiny}>
              • {h}
            </Text>
          ))}
        {b.mealCount > 0 && <MicroRow have={b.micro} gaps={microGaps(b)} />}
        {sup && <Notice tone="pink" icon="add-circle-outline" text={`Noch ${fmtNum(b.missingProtein)} g Protein offen. Vorschlag: ${supplementText(sup)}.`} testID="supplement" />}
      </View>
      <WeekTotals />
      {meatInfo && <Text style={F.tiny}>{meatInfo}</Text>}
    </View>
  );
}

function MicroRow({ have, gaps }: { have: string[]; gaps: { key: string; label: string; sources: string }[] }) {
  const [open, setOpen] = React.useState(false);
  const covered = MICROS.filter((m) => have.includes(m));
  return (
    <View style={{ gap: 6 }} testID="micro-row">
      <Text style={[F.tiny, { color: C.navy, fontFamily: FONT[700] }]}>Mikronährstoff-Quellen</Text>
      <Text style={F.tiny}>
        {covered.length ? covered.map((m) => `✓ ${MICRO_LABEL[m]}`).join('  ') : 'Noch keine Quelle eingeplant'}
        {gaps.length > 0 && (
          <Text accessibilityRole="button" aria-expanded={open} onPress={() => setOpen(!open)} style={{ color: C.navy, textDecorationLine: 'underline' }}>
            {'  '}
            {open ? 'Weniger' : `${gaps.length} ohne Quelle`}
          </Text>
        )}
      </Text>
      {open &&
        gaps.map((g) => (
          <Text key={g.key} style={F.tiny}>
            ○ {g.label}: z. B. {g.sources}
          </Text>
        ))}
    </View>
  );
}

function WeekTotals() {
  const { plan } = useViewedPlan();
  const recipes = useStore((s) => s.recipes);
  const profile = useStore((s) => s.profile);
  const sum = useMemo(() => weekSummary(plan, recipes, profile), [plan, recipes, profile]);
  const energy = energyEstimate(profile);
  const n = Math.max(1, sum.plannedDays);
  return (
    <View testID="week-totals" style={{ gap: S.sm }}>
      <Text style={F.h3}>Wochenschnitt pro Tag</Text>
      <Text style={F.tiny}>{sum.plannedDays} geplante Tage · Toleranz ±{profile.proteinTolerance} g</Text>
      <Row gap={S.lg} style={{ alignItems: 'flex-start' }}>
        <Stat big={`${fmtNum(sum.avg.protein)} g`} label={`Protein – ${sum.protein.text}`} />
        <Stat big={`${sum.daysProteinOk}/${n}`} label="Tage im Proteinziel" />
        <Stat big={`${fmtNum(sum.avg.veg)} g`} label={`Gemüse (Ziel ${fmtNum(profile.vegGoalG)} g)`} />
        <Stat big={`${fmtNum(sum.avg.fruit)} g`} label={`Obst (Ziel ${fmtNum(profile.fruitGoalG)} g)`} />
        <Stat big={`${fmtNum(sum.avg.fiber)} g`} label={`Ballaststoffe (ca. ${fmtNum(profile.fiberGoalG)} g)`} />
        <Stat big={`${fmtNum(sum.avg.kcal)}`} label={`kcal${energy ? ` (Schätzung ${fmtNum(energy.target)})` : ''}`} />
      </Row>
      <Text style={F.tiny}>Mikronährstoff-Quellen: {MICROS.map((m) => `${MICRO_LABEL[m]} ${sum.microDays[m]}/${n}`).join(' · ')}</Text>
    </View>
  );
}

function Stat({ big, label }: { big: string; label: string }) {
  return (
    <View style={{ flexGrow: 1, flexBasis: 110, gap: 0 }}>
      <Text style={[F.h2, F.num]}>{big}</Text>
      <Text style={F.tiny}>{label}</Text>
    </View>
  );
}

// ───────────────────────── Mahlzeiten des Tags ─────────────────────────

function DayPlan({ columns = 1 }: { columns?: number }) {
  const { plan, week, kind } = useViewedPlan();
  const ui = useUi();
  const recipes = useStore((s) => s.recipes);
  const profile = useStore((s) => s.profile);
  const day = ui.day;
  const b = dayBalance(plan, day, recipes, profile);
  const pool = useMemo(() => poolInfo(Object.values(recipes), profile), [recipes, profile]);
  const tiles: React.ReactNode[] = [];
  let filled = 0;
  for (const slot of SLOTS) {
    const entries = plan?.entries.filter((e) => e.day === day && e.slot === slot) ?? [];
    if (entries.length) {
      filled++;
      for (const e of entries) tiles.push(<MealTile key={e.id} entry={e} />);
    } else tiles.push(<EmptySlot key={slot} day={day} slot={slot} noRecipe={pool.bySlot[slot] === 0} />);
  }
  const draft = kind === 'draft' && !!plan;
  return (
    <View style={{ gap: S.md }} testID="day-plan">
      <View>
        <Row style={{ justifyContent: 'space-between', flexWrap: 'nowrap' }}>
          <Text style={[F.h2, { flexShrink: 1 }]} accessibilityRole="header" testID="day-title">
            {dayHeading(week, day, DAY_LONG)}
          </Text>
          {draft && (
            <View testID="draft-status" style={{ paddingHorizontal: 10, paddingVertical: 3, borderRadius: R.pill, backgroundColor: C.pinkSoft }} accessibilityLabel="Status: Entwurf, noch nicht übernommen">
              <Text style={[F.tiny, { color: C.ink, fontFamily: FONT[700] }]}>Entwurf</Text>
            </View>
          )}
        </Row>
        <Text style={[F.tiny, F.num]} testID="day-summary">
          {b.mealCount
            ? `${filled} von ${SLOTS.length} Mahlzeiten geplant · ${b.provisional ? 'ca. ' : ''}${fmtNum(b.nutr.protein)} von ${b.target} g Protein`
            : 'Gestalte deinen Tag'}
        </Text>
      </View>
      {columns > 1 ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: S.sm }}>
          {tiles.map((t, i) => (
            <View key={i} style={{ flexBasis: `${100 / columns - 2}%`, flexGrow: 1 }}>
              {t}
            </View>
          ))}
        </View>
      ) : (
        <View style={{ gap: S.sm }}>{tiles}</View>
      )}
    </View>
  );
}

/** Zutaten mit Konflikt oder unklarer Verträglichkeit (je Zutat einmal). */
const checkCount = (chk: RecipeCheck) => new Set(chk.issues.filter((i) => i.level !== 'info').map((i) => i.ingredientId ?? i.text)).size;

function MealTile({ entry }: { entry: PlanEntry }) {
  const { plan } = useViewedPlan();
  const r = useStore((s) => s.recipes[entry.recipeId]);
  const rules = useRules();
  const ui = useUi();
  const openSheet = useWeekSheet((s) => s.open);
  if (!r) return null;
  const n = recipeNutrition(r);
  // Rezeptmenge (Salat, Dip, Platte): nur die eigene Verzehrmenge zählt
  const intake = entryIntake(entry, r);
  const contribution = intake.nutr.protein;
  const chk = checkRecipe(r, rules);
  const batch = entry.batchId ? plan?.batches.find((b) => b.id === entry.batchId) : undefined;
  const prepDay = batch ? (batch.cookDay < 0 ? 'So.' : `${DAY_SHORT[batch.cookDay]}.`) : undefined;
  const nCheck = checkCount(chk);
  const meta = [
    isBatch(r) ? (intake.unknown ? 'Verzehrmenge offen' : `${fmtNum(contribution)} g Protein · ${fmtNum(entry.eatGrams ?? 0)} g`) : `${n.provisional ? 'ca. ' : ''}${fmtNum(contribution)} g Protein`,
    isBatch(r) ? amountText(r, entry.servings) : entry.servings !== 1 ? `${fmtNum(entry.servings, 2)} ${entry.servings === 1 ? portionWord(r) : 'Portionen'}` : '',
    r.minutes ? `${r.minutes} Min.` : '',
  ].filter(Boolean);
  return (
    <View style={[flat, { padding: S.sm, paddingRight: 4, flexDirection: 'row', alignItems: 'center', gap: S.md }]} testID={`meal-${entry.day}-${entry.slot}`}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${SLOT_LABEL[entry.slot]}: ${r.title} öffnen`}
        onPress={() => ui.push({ name: 'recipe', id: r.id, servings: entry.servings })}
        style={{ flex: 1, flexDirection: 'row', gap: S.md, alignItems: 'center' }}
      >
        <FoodThumb recipe={r} size={72} radius={R.sm} />
        <View style={{ flex: 1, gap: 1 }}>
          <Text style={F.tiny}>{SLOT_LABEL[entry.slot]}</Text>
          <Text style={F.h3} numberOfLines={2} testID="meal-title">
            {r.title}
          </Text>
          <Text style={[F.tiny, F.num]} testID="meal-protein" numberOfLines={2}>
            {meta.join(' · ')}
          </Text>
          {chk.status !== 'ok' && (
            <Pressable
              testID={`meal-check-${entry.day}-${entry.slot}`}
              accessibilityRole="button"
              accessibilityLabel={`${r.title}: ${chk.status === 'blocked' ? 'passt nicht zu deinen Verträglichkeiten' : 'Verträglichkeit unklar'} – ${nCheck} ${nCheck === 1 ? 'Zutat' : 'Zutaten'} prüfen`}
              onPress={() => openSheet({ type: 'check', entryId: entry.id })}
              hitSlop={4}
              style={({ pressed }) => [
                { alignSelf: 'flex-start', marginTop: 3, flexDirection: 'row', alignItems: 'center', gap: 3, paddingHorizontal: 7, paddingVertical: 3, borderRadius: R.pill, backgroundColor: chk.status === 'blocked' ? C.pinkDeep : C.warnBg },
                pressed && { opacity: 0.8 },
              ]}
            >
              <Ionicons name="warning" size={12} color={chk.status === 'blocked' ? C.white : C.warnInk} />
              <Text style={{ fontSize: 11, lineHeight: 14, fontFamily: FONT[700], color: chk.status === 'blocked' ? C.white : C.warnInk }}>
                {nCheck || 1} {nCheck === 1 || !nCheck ? 'Zutat' : 'Zutaten'} prüfen
              </Text>
            </Pressable>
          )}
          {(batch || entry.pinned) && (
            <Row gap={10} style={{ marginTop: 2 }}>
              {batch && (
                <Row gap={4} testID={`mealprep-${entry.day}-${entry.slot}`}>
                  <Ionicons name="flame-outline" size={13} color={C.navy} />
                  <Text style={[F.tiny, { color: C.navy, fontFamily: FONT[600] }]} accessibilityLabel={`Meal Prep: gekocht ${cookDayLabel(batch.cookDay)}`}>
                    Meal Prep {prepDay}
                  </Text>
                </Row>
              )}
              {entry.pinned && (
                <Row gap={4}>
                  <Ionicons name="lock-closed" size={12} color={C.navy} />
                  <Text style={[F.tiny, { color: C.navy, fontFamily: FONT[600] }]}>Fixiert</Text>
                </Row>
              )}
            </Row>
          )}
        </View>
      </Pressable>
      <IconButton testID={`more-${entry.day}-${entry.slot}`} icon="ellipsis-horizontal" label={`${r.title}: Portionen, fixieren, tauschen, verschieben, kopieren, entfernen`} onPress={() => ui.open({ type: 'entry', entryId: entry.id })} />
    </View>
  );
}

function EmptySlot({ day, slot, noRecipe }: { day: number; slot: Slot; noRecipe: boolean }) {
  const openSheet = useWeekSheet((s) => s.open);
  return (
    <Pressable
      testID={`add-${slot}`}
      accessibilityRole="button"
      accessibilityLabel={`${SLOT_LABEL[slot]} am ${DAY_LONG[day]}: noch offen – hinzufügen`}
      onPress={() => openSheet({ type: 'slot', day, slot })}
      style={({ pressed }) => [flat, { flexDirection: 'row', alignItems: 'center', gap: S.md, padding: S.sm, paddingRight: S.md }, pressed && { backgroundColor: C.coast }]}
    >
      <View style={{ width: 44, height: 44, borderRadius: R.sm, backgroundColor: C.sand, alignItems: 'center', justifyContent: 'center' }}>
        <Ionicons name={SLOT_ICON[slot]} size={20} color={C.navy} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={F.h3}>{SLOT_LABEL[slot]}</Text>
        <Text style={F.tiny}>{noRecipe ? 'Noch offen · noch kein passendes Rezept' : 'Noch offen'}</Text>
      </View>
      <Ionicons name="add" size={24} color={C.navy} />
    </Pressable>
  );
}

/** Bestes freigegebenes Rezept für Tag und Mahlzeit (Protein passend zum Mahlzeitenziel, ohne Wiederholung am Tag). */
function suggestFor(plan: WeekPlan | undefined, day: number, slot: Slot): Recipe | undefined {
  const { recipes, profile } = useStore.getState();
  const rules = rulesOf(profile);
  const need = mealTargets(proteinTarget(profile).target, profile.mealShares)[slot];
  const usedToday = new Set(plan?.entries.filter((e) => e.day === day).map((e) => e.recipeId));
  return Object.values(recipes)
    .filter((r) => plannable(r) && r.mealTypes.includes(slot) && !usedToday.has(r.id) && checkRecipe(r, rules).status === 'ok')
    .map((r) => ({ r, fit: Math.abs(recipeNutrition(r).perServing.protein - need) - (r.favorite ? 3 : 0) }))
    .sort((a, z) => a.fit - z.fit)[0]?.r;
}

function SheetOption({ testID, icon, label, sub, onPress }: { testID: string; icon: IconName; label: string; sub?: string; onPress: () => void }) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: S.md, minHeight: 56, paddingVertical: 6 }, pressed && { opacity: 0.7 }]}
    >
      <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: C.coast, alignItems: 'center', justifyContent: 'center' }}>
        <Ionicons name={icon} size={19} color={C.navy} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={[F.body, { fontFamily: FONT[600] }]}>{label}</Text>
        {sub && <Text style={F.tiny}>{sub}</Text>}
      </View>
      <Ionicons name="chevron-forward" size={18} color={C.muted} />
    </Pressable>
  );
}

function SlotSheet({ day, slot }: { day: number; slot: Slot }) {
  const ui = useUi();
  const store = useStore();
  const { plan, week, kind } = useViewedPlan();
  const close = useWeekSheet((s) => s.close);
  const suggest = () => {
    const r = suggestFor(plan, day, slot);
    if (!r) return thenDo(() => ui.open({ type: 'picker', day, slot, mode: 'add' }));
    close();
    const entry = { id: uid('e'), day, slot, recipeId: r.id, servings: isBatch(r) ? batchServings(r, 1) : 1, pinned: false };
    thenDo(() => planWithChoice({ week, kind, entry, commit: (e) => store.addPlanEntry(week, kind, e) }));
  };
  return (
    <Sheet visible title={`${SLOT_LABEL[slot]} · ${DAY_LONG[day]}`} onClose={close} testID="slot-sheet">
      <View style={{ gap: 2 }}>
        <SheetOption testID="slot-pick" icon="book-outline" label="Aus meinen Rezepten wählen" sub="Passend sortiert nach deinem Proteinziel" onPress={() => thenDo(() => ui.open({ type: 'picker', day, slot, mode: 'add' }))} />
        <SheetOption testID="slot-suggest" icon="sparkles-outline" label="Passendes Rezept vorschlagen" sub="Nur Rezepte, die zu deinen Verträglichkeiten passen" onPress={suggest} />
        <SheetOption testID="slot-import" icon="link-outline" label="Rezept importieren" sub="Wird danach direkt hier eingeplant" onPress={() => thenDo(() => ui.open({ type: 'import', planFor: { day, slot } }))} />
        <SheetOption testID="slot-new" icon="create-outline" label="Neues Rezept erstellen" sub="Wird danach direkt hier eingeplant" onPress={() => thenDo(() => ui.open({ type: 'editor', planFor: { day, slot } }))} />
      </View>
    </Sheet>
  );
}

function CheckSheet({ entryId }: { entryId: string }) {
  const { plan } = useViewedPlan();
  const ui = useUi();
  const rules = useRules();
  const close = useWeekSheet((s) => s.close);
  const entry = plan?.entries.find((e) => e.id === entryId);
  const r = useStore((s) => (entry ? s.recipes[entry.recipeId] : undefined));
  if (!entry || !r) return null;
  const chk = checkRecipe(r, rules);
  const list = chk.issues.filter((i) => i.level !== 'info');
  return (
    <Sheet visible title="Zutaten prüfen" onClose={close} testID="check-sheet">
      <View style={{ gap: S.sm }}>
        <Text style={F.h3}>{r.title}</Text>
        <Text style={F.small}>{chk.status === 'blocked' ? 'Passt nicht zu deinen Verträglichkeiten.' : 'Die Verträglichkeit ist unklar – bitte prüfen.'}</Text>
      </View>
      <View style={{ gap: S.sm }} testID="check-list">
        {list.map((i, k) => (
          <Row key={k} gap={S.sm} style={{ alignItems: 'flex-start', flexWrap: 'nowrap' }}>
            <Ionicons name={i.level === 'block' ? 'close-circle' : 'help-circle-outline'} size={18} color={i.level === 'block' ? C.pinkDeep : C.warnInk} style={{ marginTop: 1 }} />
            <Text style={[F.small, { flex: 1, color: C.ink }]}>
              {i.ingredient ? <Text style={{ fontFamily: FONT[700] }}>{i.ingredient}: </Text> : null}
              {i.ingredient && i.text.startsWith(`${i.ingredient}: `) ? i.text.slice(i.ingredient.length + 2) : i.text}
            </Text>
          </Row>
        ))}
      </View>
      <View style={{ gap: S.sm }}>
        <Button testID="check-swap" icon="swap-horizontal" label="Passende Alternative finden" kind="primary" onPress={() => thenDo(() => ui.open({ type: 'picker', day: entry.day, slot: entry.slot, mode: 'swap', entryId: entry.id }))} />
        <Button testID="check-open" icon="list-outline" label="Rezept und Zutaten ansehen" kind="soft" onPress={() => thenDo(() => ui.push({ name: 'recipe', id: r.id, servings: entry.servings }))} />
      </View>
    </Sheet>
  );
}

/** Aktive Verträglichkeiten und Rezepte, die deshalb nicht automatisch eingeplant werden. */
function RulesSheet() {
  const rules = useRules();
  const ui = useUi();
  const recipes = useStore((s) => s.recipes);
  const profile = useStore((s) => s.profile);
  const close = useWeekSheet((s) => s.close);
  const items: string[] = [];
  if (rules.strictGluten) items.push(rules.celiac ? 'Glutenfrei · Zöliakie' : 'Glutenfrei');
  if (rules.histamine !== 'off') items.push(rules.histamine === 'strict' ? 'Histaminarm (streng)' : 'Histaminarm');
  if (rules.noPork) items.push('Ohne Schwein');
  if (rules.preferPlantDairy) items.push('Pflanzliche Milchalternativen');
  if (rules.lowSugar) items.push('Wenig Zucker');
  const excluded = useMemo(() => excludedRecipes(Object.values(recipes), profile), [recipes, profile]);
  return (
    <Sheet visible title="Deine Verträglichkeiten" onClose={close} testID="rules-sheet">
      <View testID="rules-detail" style={{ gap: S.md }}>
        {items.length || rules.blocked.length ? (
          <Row gap={6}>
            {items.map((i) => (
              <Tag key={i} label={i} tone="coast" />
            ))}
            {rules.blocked.map((b) => (
              <Tag key={b.key} label={`Gesperrt: ${b.name}`} tone="warn" />
            ))}
          </Row>
        ) : (
          <Text style={F.small}>Keine Verträglichkeiten hinterlegt.</Text>
        )}
        {excluded.length > 0 ? (
          <View style={{ gap: 4 }} testID="rules-excluded">
            <Text style={[F.small, { color: C.navy, fontFamily: FONT[700] }]}>Nicht automatisch eingeplant ({excluded.length})</Text>
            {excluded.slice(0, 20).map((x) => (
              <Pressable key={x.recipe.id} accessibilityRole="button" onPress={() => thenDo(() => ui.push({ name: 'recipe', id: x.recipe.id }))} style={{ minHeight: 34, justifyContent: 'center' }}>
                <Text style={F.tiny}>
                  <Text style={{ color: C.navy, fontFamily: FONT[700] }}>{x.status === 'blocked' ? '⛔ ' : '? '}{x.recipe.title}</Text> – {x.reason}
                </Text>
              </Pressable>
            ))}
            {excluded.length > 20 && <Text style={F.tiny}>… und {excluded.length - 20} weitere</Text>}
          </View>
        ) : (
          <Text style={F.tiny}>Alle Rezepte passen zu deinen Verträglichkeiten.</Text>
        )}
        <Text style={F.tiny}>Die Ausschlussregeln bleiben bestehen und werden bei jeder Planung angewendet.</Text>
        <Button testID="rules-edit" label="Im Profil ändern" kind="soft" small onPress={() => thenDo(() => ui.setTab('profil'))} />
      </View>
    </Sheet>
  );
}

// ───────────────────────── Wochenübersicht ─────────────────────────

/** Smartphone: sieben Tage kompakt untereinander. iPad: Kalender mit Tagesspalten. Antippen öffnet den Tag. */
function WeekOverview({ columns, onPickDay }: { columns: number; onPickDay: () => void }) {
  const { plan, week } = useViewedPlan();
  const ui = useUi();
  const recipes = useStore((s) => s.recipes);
  const rules = useRules();
  const pick = (d: number) => {
    ui.setDay(d);
    onPickDay();
  };
  if (columns === 1)
    return (
      <View testID="week-grid" style={[flat, { paddingHorizontal: S.md }]}>
        {[0, 1, 2, 3, 4, 5, 6].map((d) => {
          const es = SLOTS.flatMap((sl) => plan?.entries.filter((e) => e.day === d && e.slot === sl) ?? []);
          const open = SLOTS.filter((sl) => !es.some((e) => e.slot === sl)).length;
          return (
            <Pressable
              key={d}
              testID={`grid-day-${d}`}
              accessibilityRole="button"
              accessibilityLabel={`${DAY_LONG[d]} öffnen: ${es.length} Mahlzeiten, ${open} offen`}
              onPress={() => pick(d)}
              style={({ pressed }) => [{ flexDirection: 'row', gap: S.md, paddingVertical: S.md, borderTopWidth: d ? 1 : 0, borderTopColor: C.line, alignItems: 'center' }, pressed && { opacity: 0.7 }]}
            >
              <View style={{ width: 38, alignItems: 'center' }}>
                <Text style={[F.tiny, { fontFamily: FONT[600] }, d === ui.day && { color: C.pinkDeep }]}>{DAY_SHORT[d]}</Text>
                <Text style={[F.h3, F.num, d === ui.day && { color: C.pinkDeep }]}>{addDays(week, d).getDate()}</Text>
              </View>
              <View style={{ flex: 1, gap: 4 }}>
                {es.length ? (
                  es.map((e) => {
                    const r = recipes[e.recipeId];
                    if (!r) return null;
                    const warn = checkRecipe(r, rules).status !== 'ok';
                    return (
                      <Row key={e.id} gap={8} style={{ flexWrap: 'nowrap' }} testID={`grid-meal-${d}-${e.slot}`}>
                        <Ionicons name={SLOT_ICON[e.slot]} size={14} color={C.muted} />
                        <Text style={[F.small, { color: C.navy, flex: 1 }]} numberOfLines={1}>
                          {r.title}
                        </Text>
                        {warn && <Ionicons name="warning" size={13} color={C.warnInk} accessibilityLabel="Verträglichkeit prüfen" />}
                      </Row>
                    );
                  })
                ) : (
                  <Text style={F.small}>Noch nichts geplant</Text>
                )}
                {es.length > 0 && open > 0 && <Text style={F.tiny}>{open} {open === 1 ? 'Mahlzeit' : 'Mahlzeiten'} offen</Text>}
              </View>
              <Ionicons name="chevron-forward" size={18} color={C.muted} />
            </Pressable>
          );
        })}
      </View>
    );
  return (
    <View testID="week-grid" style={{ flexDirection: 'row', flexWrap: 'wrap', gap: S.sm }}>
      {[0, 1, 2, 3, 4, 5, 6].map((d) => (
        <View key={d} style={[flat, { flexBasis: `${100 / columns - 1.5}%`, flexGrow: 1, padding: S.sm, gap: 6 }]} testID={`grid-day-${d}`}>
          <Pressable accessibilityRole="button" accessibilityLabel={`${DAY_LONG[d]} öffnen`} onPress={() => pick(d)} style={{ minHeight: 36, justifyContent: 'center' }}>
            <Text style={[F.h3, d === ui.day && { color: C.pinkDeep }]}>
              {DAY_SHORT[d]} {addDays(week, d).getDate()}.
            </Text>
          </Pressable>
          {SLOTS.map((slot) => {
            const es = plan?.entries.filter((e) => e.day === d && e.slot === slot) ?? [];
            if (!es.length)
              return (
                <Pressable key={slot} accessibilityRole="button" accessibilityLabel={`${SLOT_LABEL[slot]} am ${DAY_LONG[d]} hinzufügen`} onPress={() => useWeekSheet.getState().open({ type: 'slot', day: d, slot })} style={{ minHeight: 34, borderRadius: R.sm, backgroundColor: C.sand, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 4 }}>
                  <Ionicons name="add" size={14} color={C.muted} />
                  <Text style={F.tiny}>{SLOT_LABEL[slot]}</Text>
                </Pressable>
              );
            return es.map((e) => {
              const r = recipes[e.recipeId];
              if (!r) return null;
              return (
                <Pressable key={e.id} accessibilityRole="button" accessibilityLabel={`${SLOT_LABEL[slot]}: ${r.title}`} onPress={() => ui.push({ name: 'recipe', id: r.id, servings: e.servings })} style={{ flexDirection: columns >= 7 ? 'column' : 'row', gap: 4, alignItems: columns >= 7 ? 'flex-start' : 'center' }} testID={`grid-meal-${d}-${slot}`}>
                  <FoodThumb recipe={r} size={columns >= 7 ? 40 : 34} radius={9} />
                  <Text style={[F.tiny, { color: C.navy, flex: columns >= 7 ? undefined : 1 }]} numberOfLines={columns >= 7 ? 3 : 2}>
                    {r.title}
                  </Text>
                </Pressable>
              );
            });
          })}
        </View>
      ))}
    </View>
  );
}

// ───────────────────────── Meal Prep ─────────────────────────

function MealPrepSection() {
  const { plan } = useViewedPlan();
  const recipes = useStore((s) => s.recipes);
  const profile = useStore((s) => s.profile);
  const ui = useUi();
  const [open, setOpen] = useState(false);
  const [showSafety, setShowSafety] = useState(false);
  const mp = useMemo(() => mealPrepPlan(plan, recipes, profile), [plan, recipes, profile]);
  const n = mp.sessions.length;
  const mins = mp.sessions.reduce((a, s) => a + (s.minutes ?? 0), 0);
  const summary = n
    ? [n === 1 ? cookDayLabel(mp.sessions[0].cookDay) : mp.sessions.map((s) => (s.cookDay < 0 ? 'So. (Vorwoche)' : `${DAY_SHORT[s.cookDay]}.`)).join(', '), mins ? `${mins} Min.` : '', `${n} ${n === 1 ? 'Kochsession' : 'Kochsessions'}`].filter(Boolean).join(' · ')
    : 'Einmal kochen, mehrfach genießen';
  return (
    <View testID="mealprep" style={[flat, { paddingHorizontal: S.md, paddingVertical: S.sm, gap: S.sm }]}>
      <Pressable accessibilityRole="button" aria-expanded={open} onPress={() => setOpen(!open)} testID="mealprep-toggle" style={{ flexDirection: 'row', alignItems: 'center', gap: S.md, minHeight: 48 }}>
        <Ionicons name="flame-outline" size={21} color={C.navy} />
        <View style={{ flex: 1 }}>
          <Text style={F.h3}>Meal Prep</Text>
          <Text style={F.tiny} numberOfLines={1} testID="mealprep-summary">
            {summary}
          </Text>
        </View>
        <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={18} color={C.navy} />
      </Pressable>
      {open && (
        <View style={{ gap: S.sm, paddingBottom: S.sm }}>
          {mp.sessions.map((sess) => (
            <View key={sess.cookDay} style={{ gap: S.sm }} testID={`prep-session-${sess.cookDay}`}>
              <Text style={[F.tiny, { color: C.navy, fontFamily: FONT[700] }]}>
                Kochsession {cookDayLabel(sess.cookDay)} · {sess.minutesText}
              </Text>
              {sess.tasks.map((t) => {
                const b = plan!.batches.find((x) => x.id === t.batchId)!;
                const assigned = t.labels.reduce((a, l) => a + l.servings, 0);
                const free = t.totalServings - assigned;
                return (
                  <Pressable key={t.batchId} accessibilityRole="button" accessibilityLabel={`Meal Prep ${t.recipe.title} bearbeiten`} onPress={() => ui.open({ type: 'batch', batchId: b.id })} style={{ flexDirection: 'row', gap: S.md, alignItems: 'flex-start', paddingVertical: 4 }}>
                    <FoodThumb recipe={t.recipe} size={48} />
                    <View style={{ flex: 1, gap: 2 }}>
                      <Text style={F.h3} numberOfLines={1}>
                        {t.recipe.title}
                      </Text>
                      <Text style={F.tiny}>
                        {cookDayLabel(b.cookDay)}: {isBatch(t.recipe) ? amountText(t.recipe, t.totalServings) : `${fmtNum(t.totalServings, 1)} Portionen`} kochen
                        {free > 0.01 ? ` · ${fmtNum(free, 1)} übrig (einfrieren)` : ''}
                      </Text>
                      {t.labels.map((l) => (
                        <Row key={l.text} gap={6}>
                          <Ionicons name={l.storage === 'Tiefkühler' ? 'snow-outline' : 'thermometer-outline'} size={14} color={C.navy} />
                          <Text style={[F.tiny, { flex: 1 }]}>
                            {l.text} – {l.storage}: {l.hint}
                          </Text>
                        </Row>
                      ))}
                    </View>
                    <Ionicons name="chevron-forward" size={18} color={C.muted} />
                  </Pressable>
                );
              })}
            </View>
          ))}
          {mp.fresh.length > 0 && <Text style={F.tiny}>Frisch zubereiten: {mp.fresh.map((f) => `${DAY_SHORT[f.day]} ${f.recipe.title}`).join(' · ')}</Text>}
          <Row>
            <Button testID="plan-batch-inline" icon="add" label="Kochsession planen" kind="soft" small onPress={() => ui.open({ type: 'batch' })} />
          </Row>
          <Pressable accessibilityRole="button" aria-expanded={showSafety} onPress={() => setShowSafety(!showSafety)} testID="safety-toggle" style={{ flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44 }}>
            <Ionicons name="shield-checkmark-outline" size={18} color={C.navy} />
            <Text style={[F.small, { color: C.navy, fontFamily: FONT[700], flex: 1 }]}>Lebensmittelsicherheit & Lagerung</Text>
            <Ionicons name={showSafety ? 'chevron-up' : 'chevron-down'} size={18} color={C.navy} />
          </Pressable>
          {showSafety && (
            <View style={{ gap: 4 }} testID="safety-rules">
              {mp.safety.map((x) => (
                <Text key={x} style={F.small}>
                  • {x}
                </Text>
              ))}
              {mp.histamineNote && <Notice tone="warn" icon="medkit-outline" text={mp.histamineNote} />}
            </View>
          )}
        </View>
      )}
    </View>
  );
}

// ───────────────────────── Wochenentwurf ─────────────────────────

/** Kompakte Zeile – Übernehmen, Neu vorschlagen, Bearbeiten im Bottom Sheet. Ein Entwurf wird nie automatisch übernommen. */
function DraftRow() {
  const { kind, hasDraft } = useViewedPlan();
  const ui = useUi();
  const openSheet = useWeekSheet((s) => s.open);
  if (!hasDraft) return null;
  const waiting = kind === 'accepted';
  return (
    <Pressable
      testID={waiting ? 'draft-waiting' : 'draft-row'}
      accessibilityRole="button"
      accessibilityLabel={waiting ? 'Ein neuer Wochenentwurf wartet – ansehen' : 'Wochenentwurf bearbeiten: übernehmen, neu vorschlagen'}
      onPress={() => (waiting ? ui.setView('draft') : openSheet({ type: 'draft' }))}
      style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: S.md, minHeight: 48, paddingHorizontal: 4 }, pressed && { opacity: 0.7 }]}
    >
      <Ionicons name="sparkles-outline" size={20} color={C.navy} />
      <Text style={[F.body, { flex: 1, fontFamily: FONT[600] }]} numberOfLines={1}>
        {waiting ? 'Neuer Wochenentwurf wartet' : 'Wochenentwurf bearbeiten'}
      </Text>
      <Ionicons name="chevron-forward" size={18} color={C.navy} />
    </Pressable>
  );
}

function DraftSheet() {
  const { week, hasAccepted } = useViewedPlan();
  const ui = useUi();
  const store = useStore();
  const close = useWeekSheet((s) => s.close);
  return (
    <Sheet visible title="Dein Wochenentwurf" onClose={close} testID="draft-banner">
      <Text style={F.small}>
        {hasAccepted ? 'Bis zur Übernahme gilt dein bisheriger Plan.' : 'Der Entwurf ist noch nicht übernommen.'} Fixierte Mahlzeiten bleiben bei einem neuen Vorschlag erhalten.
      </Text>
      <View style={{ gap: 2 }}>
        <SheetOption testID="accept-draft" icon="checkmark-circle-outline" label="Plan übernehmen" sub="Wird zu deinem Wochenplan und zur Einkaufsliste" onPress={() => { store.acceptDraft(week); ui.setView('accepted'); close(); thenDo(() => ui.open({ type: 'shopChoice', mode: 'week', week, scope: 'me', kind: 'accepted' })); }} />
        <SheetOption testID="propose-week" icon="refresh" label="Woche neu vorschlagen" sub="Fixierte Mahlzeiten bleiben" onPress={() => { store.proposeWeek(week); ui.setView('draft'); close(); ui.showToast('Neuer Vorschlag – fixierte Mahlzeiten bleiben'); }} />
        <SheetOption testID="draft-edit" icon="create-outline" label="Entwurf bearbeiten" sub="Mahlzeiten antippen, tauschen oder fixieren" onPress={close} />
        {hasAccepted && <SheetOption testID="show-accepted" icon="calendar-outline" label="Bisherigen Plan ansehen" onPress={() => { ui.setView('accepted'); close(); }} />}
        {hasAccepted && <SheetOption testID="discard-draft-sheet" icon="trash-outline" label="Entwurf verwerfen" onPress={() => { store.discardDraft(week); ui.setView('accepted'); close(); ui.showToast('Entwurf verworfen'); }} />}
      </View>
    </Sheet>
  );
}

// ───────────────────────── Planungshinweise ─────────────────────────

type HintGroup = 'conflict' | 'unclear' | 'tolerance' | 'missing' | 'goals';
const HINT_LABEL: Record<HintGroup, string> = {
  conflict: 'Unverträglichkeiten',
  unclear: 'Unklare Zutaten',
  tolerance: 'Verträglichkeiten',
  missing: 'Offene Mahlzeiten',
  goals: 'Optionale Empfehlungen',
};

/** Hinweise gruppieren; offene Mahlzeiten zu einer Meldung zusammenfassen (stehen schon im Tag). */
function groupHints(issues: PlanIssue[]): { group: HintGroup; list: PlanIssue[] }[] {
  const missing = issues.filter((i) => i.group === 'missing');
  const merged: PlanIssue[] = missing.length
    ? [
        {
          id: 'missing',
          group: 'missing',
          text: `Für ${missing.map((m) => SLOT_LABEL[m.id.replace('missing-', '') as Slot]).join(', ')} gibt es noch kein passendes Rezept.`,
          actions: missing[0].actions,
        },
      ]
    : [];
  const of = (i: PlanIssue): HintGroup => (i.id.startsWith('conflict-') ? (i.safety ? 'conflict' : 'unclear') : i.group === 'tolerance' ? 'tolerance' : i.group === 'missing' ? 'missing' : 'goals');
  const all = [...issues.filter((i) => i.group !== 'missing'), ...merged];
  return (['conflict', 'unclear', 'tolerance', 'missing', 'goals'] as HintGroup[]).map((group) => ({ group, list: all.filter((i) => of(i) === group) })).filter((g) => g.list.length);
}

function useIssueAction(openGoals: () => void) {
  const ui = useUi();
  const store = useStore();
  const openSheet = useWeekSheet((s) => s.open);
  const { week } = useViewedPlan();
  return (a: IssueAction) => {
    switch (a.kind) {
      case 'swap':
        return ui.open({ type: 'picker', day: a.day, slot: a.slot, mode: 'swap', entryId: a.entryId });
      case 'recipe':
        return ui.push({ name: 'recipe', id: a.recipeId });
      case 'rules':
        return openSheet({ type: 'rules' });
      case 'import':
        return ui.open({ type: 'import' });
      case 'new':
        return ui.open({ type: 'editor' });
      case 'find':
        return ui.open({ type: 'picker', day: a.day, slot: a.slot, mode: 'add' });
      case 'propose':
        store.proposeWeek(week);
        ui.setView('draft');
        return ui.showToast('Neuer Entwurf erstellt – fixierte Mahlzeiten bleiben');
      case 'day':
        ui.setDay(a.day);
        return openGoals();
    }
  };
}

function HintsRow({ openGoals }: { openGoals: () => void }) {
  const { plan, kind } = useViewedPlan();
  const recipes = useStore((s) => s.recipes);
  const profile = useStore((s) => s.profile);
  const [open, setOpen] = useState(false);
  const issues = useMemo(() => planIssues(plan, recipes, profile, kind), [plan, recipes, profile, kind]);
  const groups = useMemo(() => groupHints(issues), [issues]);
  const act = useIssueAction(openGoals);
  if (!groups.length) return null;
  const safety = issues.some((i) => i.safety);
  const conflicts = issues.filter((i) => i.id.startsWith('conflict-')).length;
  const n = groups.reduce((a, g) => a + g.list.length, 0);
  const count = conflicts ? `${conflicts} ${conflicts === 1 ? 'Rezept' : 'Rezepte'} prüfen` : `${n} ${n === 1 ? 'Hinweis' : 'Hinweise'}`;
  return (
    <View testID="plan-hints" style={{ gap: S.sm }}>
      <Pressable
        accessibilityRole="button"
        aria-expanded={open}
        onPress={() => setOpen(!open)}
        testID="plan-hints-toggle"
        style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: S.md, minHeight: 48, paddingHorizontal: 4 }, pressed && { opacity: 0.7 }]}
      >
        <Ionicons name={safety ? 'warning-outline' : 'information-circle-outline'} size={20} color={safety ? C.pinkDeep : C.navy} />
        <Text style={[F.body, { flex: 1, color: C.navy }]} testID="plan-hints-count" numberOfLines={1}>
          <Text style={{ fontFamily: FONT[600] }}>Planungshinweise</Text> · {count}
        </Text>
        <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={18} color={C.navy} />
      </Pressable>
      {open && (
        <View style={[flat, { padding: S.md, gap: S.md }]}>
          {groups.map(({ group, list }) => (
            <View key={group} style={{ gap: S.sm }} testID={`hints-${group}`}>
              <Text style={F.eyebrow}>{HINT_LABEL[group]}</Text>
              {list.map((i) => (
                <IssueRow key={i.id} issue={i} onAction={act} />
              ))}
            </View>
          ))}
        </View>
      )}
    </View>
  );
}

function IssueRow({ issue, onAction }: { issue: PlanIssue; onAction: (a: IssueAction) => void }) {
  return (
    <View style={{ gap: 4, flexDirection: 'row' }} testID={`hint-${issue.id}`}>
      <Ionicons name={issue.safety ? 'warning' : 'ellipse'} size={issue.safety ? 15 : 5} color={issue.safety ? C.pinkDeep : C.coastStrong} style={{ marginTop: issue.safety ? 2 : 8, width: 15 }} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={[F.small, { color: issue.safety ? C.ink : C.navy }, issue.safety && { fontFamily: FONT[600] }]}>{issue.text}</Text>
        {issue.actions.length > 0 && (
          <Row gap={S.md}>
            {issue.actions.map((a) => (
              <Pressable key={a.label} accessibilityRole="button" onPress={() => onAction(a)} testID={`hint-action-${issue.id}-${a.kind}`} style={{ minHeight: 32, justifyContent: 'center' }} hitSlop={4}>
                <Text style={[F.tiny, { color: C.navy, fontFamily: FONT[700], textDecorationLine: 'underline' }]}>{a.label}</Text>
              </Pressable>
            ))}
          </Row>
        )}
      </View>
    </View>
  );
}

// ───────────────────────── Einkauf & Einstieg ─────────────────────────

function ShoppingButton() {
  const ui = useUi();
  return <Button testID="action-shopping" icon="cart-outline" label="Zur Einkaufsliste" kind="primary" onPress={() => ui.setTab('einkauf')} />;
}

function Onboarding() {
  const store = useStore();
  const ui = useUi();
  const { week } = useViewedPlan();
  if (store.profile.onboarded) return null;
  return (
    <View testID="onboarding" style={[flat, { padding: S.lg, gap: S.md }]}>
      <Text style={F.h2}>Willkommen bei Prepmeup</Text>
      <Text style={F.small}>Richte kurz dein tägliches Proteinziel ein – der Wochenvorschlag richtet sich danach.</Text>
      <BriefPreset onApplied={() => ui.showToast('Beispielprofil übernommen – 140 g Protein bei 70 kg')} />
      <ProfileBasics
        onDone={() => {
          store.setProfile({ onboarded: true });
          if (!store.weeks[week]?.accepted) store.proposeWeek(week);
          ui.setView('draft');
          ui.showToast('Proteinziel gespeichert – Vorschlag aktualisiert');
        }}
      />
    </View>
  );
}

function WeekSheets() {
  const sheet = useWeekSheet((s) => s.sheet);
  if (!sheet) return null;
  switch (sheet.type) {
    case 'slot':
      return <SlotSheet day={sheet.day} slot={sheet.slot} />;
    case 'check':
      return <CheckSheet entryId={sheet.entryId} />;
    case 'draft':
      return <DraftSheet />;
    case 'rules':
      return <RulesSheet />;
  }
}

// ───────────────────────── Bildschirm ─────────────────────────

export function WeekScreen() {
  const { tablet } = useLayout();
  const audience = useUi((s) => s.audience);
  const familyActive = useFamily((s) => !!s.meta);
  const [goalsOpen, setGoalsOpen] = useState(false);
  const [mode, setMode] = useState<'day' | 'week'>('day');
  const [cw, setCw] = useState(0);
  if (familyActive && audience !== 'me') {
    return (
      <ScrollView contentContainerStyle={{ padding: tablet ? S.xl : S.lg, gap: S.lg, paddingBottom: 48, maxWidth: 980 }}>
        <FamilyWeekView />
      </ScrollView>
    );
  }
  const pad = tablet ? S.xl : S.lg;
  const inner = Math.max(0, cw - 2 * pad);
  const twoCol = tablet && inner >= 720;
  const gridCols = !tablet ? 1 : inner >= 860 ? 7 : inner >= 560 ? 4 : 1;
  return (
    <ScrollView onLayout={(e) => setCw(e.nativeEvent.layout.width)} contentContainerStyle={{ padding: pad, gap: S.md, paddingBottom: 40, maxWidth: tablet ? 1120 : undefined }} testID="week-screen">
      <Onboarding />
      <WeekTop />
      <AudiencePicker />
      <GoalsCard open={goalsOpen} setOpen={setGoalsOpen} />
      <View testID="week-mode" style={{ alignSelf: 'stretch', maxWidth: 420, width: '100%' }}>
        <Segmented
          label="Ansicht"
          value={mode}
          onChange={setMode}
          options={[
            { value: 'day', label: 'Tagesansicht' },
            { value: 'week', label: 'Wochenübersicht' },
          ]}
        />
      </View>
      {mode === 'week' ? <WeekOverview columns={gridCols} onPickDay={() => setMode('day')} /> : <DayPlan columns={twoCol ? 2 : 1} />}
      <MealPrepSection />
      <View>
        <DraftRow />
        <HintsRow openGoals={() => setGoalsOpen(true)} />
      </View>
      <ShoppingButton />
      <WeekSheets />
    </ScrollView>
  );
}

export { Chip };
