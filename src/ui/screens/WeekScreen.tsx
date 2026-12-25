/**
 * Reiter „Woche“ – der Wochenplan steht im Mittelpunkt:
 *   1. „Deine Woche“ + Drei-Punkte-Menü   2. Kalenderwoche   3. sieben Wochentage
 *   4. Wochenziele (Protein, Gemüse, Obst – geplant)   5. gebündelte Hinweise + Verträglichkeiten
 *   6. Mahlzeiten des gewählten Tags   7. Schnellzugriff Einkaufsliste
 * Alle bisherigen Funktionen bleiben erreichbar (Menü, Mahlzeit-Menü, ausklappbare Details).
 */
import { amountText, entryIntake, isBatch } from '../../domain/quantity';
import { useRules } from '../people';
import { portionWord } from '../../domain/cake';
import { useFamily } from '../../store/family';
import { AudiencePicker, FamilyWeekView } from './FamilyWeek';
import { Ionicons } from '@expo/vector-icons';
import React, { useMemo, useRef, useState } from 'react';
import { Modal, Platform, Pressable, ScrollView, Text, View, useWindowDimensions } from 'react-native';
import { DAY_LONG, DAY_SHORT, addDays, cookDayLabel, dayIndexToday, fmtDate, weekStartOf } from '../../domain/dates';
import { recipeNutrition } from '../../domain/nutrition';
import { dayBalance, dayHints, microGaps, poolInfo, suggestSupplement, supplementText, weekSummary } from '../../domain/planner';
import { mealPrepPlan } from '../../domain/mealprep';
import { MICROS, MICRO_LABEL } from '../../domain/references';
import { checkRecipe } from '../../domain/rules';
import { FoodThumb } from '../FoodThumb';
import { energyEstimate } from '../../domain/protein';
import { weekShareText } from '../../domain/shareText';
import { GoalValue, ISSUE_GROUP_LABEL, IssueAction, IssueGroup, PlanIssue, dayHeading, excludedRecipes, lowMeatInfo, planIssues, weekGoals, weekRangeLabel } from '../../domain/weekOverview';
import { PlanEntry, SLOTS, SLOT_LABEL, Slot, WeekPlan } from '../../domain/types';
import { fmtNum } from '../../domain/units';
import { useStore } from '../../store/store';
import { Button, Card, Chip, IconButton, IconName, Meter, Notice, Row, Segmented, Tag } from '../components';
import { useLayout, useViewedPlan } from '../hooks';
import { C, F, R, S, shadow, FONT } from '../theme';
import { shareText, useUi } from '../uiStore';
import { BriefPreset, ProfileBasics } from './ProfileScreen';

const firstFreeSlot = (plan: WeekPlan | undefined, day: number): Slot =>
  SLOTS.find((s) => !plan?.entries.some((e) => e.day === day && e.slot === s)) ?? 'snack';

/** Aktion erst nach dem Schließen des Menüs ausführen (iOS kann nicht zwei Modals gleichzeitig zeigen). */
const afterMenu = (fn: () => void) => (Platform.OS === 'ios' ? setTimeout(fn, 350) : fn());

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
  const { width } = useWindowDimensions();
  const ref = useRef<React.ComponentRef<typeof View>>(null);
  const [pos, setPos] = useState<{ top: number; right: number } | undefined>();
  const items: MenuItem[] = [
    { testID: 'menu-add-meal', icon: 'add-circle-outline', label: 'Mahlzeit hinzufügen', onPress: () => ui.open({ type: 'picker', day: ui.day, slot: firstFreeSlot(plan, ui.day), mode: 'add' }) },
    { testID: 'action-import', icon: 'link-outline', label: 'Rezept importieren', onPress: () => ui.open({ type: 'import' }) },
    {
      testID: 'menu-propose-week',
      icon: 'refresh',
      label: 'Woche neu vorschlagen',
      onPress: () => {
        store.proposeWeek(week);
        ui.setView('draft');
        ui.showToast('Neuer Entwurf erstellt – fixierte Mahlzeiten bleiben');
      },
    },
    { testID: 'plan-batch', icon: 'flame-outline', label: 'Meal Prep planen', onPress: () => ui.open({ type: 'batch' }) },
    ...(plan ? [{ testID: 'share-week', icon: 'share-outline' as IconName, label: 'Woche teilen', onPress: () => shareText('Wochenplan', weekShareText(plan, store.recipes, store.profile)) }] : []),
    { testID: 'action-print', icon: 'print-outline', label: 'Drucken (A4)', onPress: () => ui.open({ type: 'print' }) },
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
      <IconButton testID="week-menu" icon="ellipsis-horizontal" label="Weitere Aktionen: importieren, neu vorschlagen, teilen, drucken" onPress={show} bg={C.card} />
      <Modal visible={!!pos} transparent animationType="fade" statusBarTranslucent onRequestClose={() => setPos(undefined)}>
        <Pressable style={{ flex: 1, backgroundColor: 'rgba(19,38,58,0.14)' }} onPress={() => setPos(undefined)} accessibilityLabel="Menü schließen" testID="week-menu-backdrop">
          {pos && (
            <View
              testID="week-menu-list"
              accessibilityRole="menu"
              style={[{ position: 'absolute', top: pos.top, right: pos.right, minWidth: 250, backgroundColor: C.card, borderRadius: R.md, paddingVertical: 6, borderWidth: 1, borderColor: C.line }, shadow]}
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

function WeekTop({ mode, setMode }: { mode: 'day' | 'week'; setMode?: (m: 'day' | 'week') => void }) {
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
        <Text style={[F.h2, F.num, { flexShrink: 1, textAlign: 'center' }]} testID="week-label" numberOfLines={1}>
          {weekRangeLabel(week)}
        </Text>
        <IconButton icon="chevron-forward" label="Nächste Woche" onPress={() => shift(1)} />
      </Row>
      <DayStrip />
      {setMode && (
        <View testID="week-mode" style={{ alignSelf: 'center', width: 340, maxWidth: '100%' }}>
          <Segmented
            label="Ansicht"
            value={mode}
            onChange={setMode}
            options={[
              { value: 'day', label: 'Tag' },
              { value: 'week', label: 'Ganze Woche' },
            ]}
          />
        </View>
      )}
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
              { flex: 1, minWidth: 0, alignItems: 'center', gap: 3, paddingTop: 10, paddingBottom: 9, borderRadius: R.md, backgroundColor: sel ? C.navy : C.card },
              !sel && d === today && { borderWidth: 1.5, borderColor: C.pink },
              pressed && !sel && { backgroundColor: C.coast },
            ]}
          >
            <Text style={[F.small, { color: sel ? '#D5DEE8' : C.muted, fontFamily: FONT[600] }]}>{DAY_SHORT[d]}</Text>
            <Text style={[F.h2, F.num, { color: sel ? C.white : C.navy, fontSize: 19, lineHeight: 24 }]}>{date}</Text>
            <View
              style={{
                width: 7,
                height: 7,
                borderRadius: 4,
                backgroundColor: ok ? (sel ? C.pink : C.sage) : 'transparent',
                borderWidth: ok || !planned ? 0 : 1.5,
                borderColor: sel ? C.white : C.coastStrong,
              }}
            />
          </Pressable>
        );
      })}
    </View>
  );
}

// ───────────────────────── Wochenziele ─────────────────────────

function GoalBar({ label, g, color, testID }: { label: string; g: GoalValue; color: string; testID: string }) {
  const pct = Math.round(g.pct * 100);
  return (
    <View
      style={{ flexDirection: 'row', alignItems: 'center', gap: S.md }}
      testID={testID}
      accessible
      accessibilityLabel={`${label}: ${pct} Prozent des Wochenziels geplant (${fmtNum(g.value)} von ${fmtNum(g.goal)} g)`}
    >
      <Text style={[F.body, { width: 76 }]}>{label}</Text>
      <View style={{ flex: 1, height: 8, borderRadius: 4, backgroundColor: C.sandDeep, overflow: 'hidden' }}>
        <View style={{ width: `${Math.min(100, pct)}%`, height: '100%', borderRadius: 4, backgroundColor: color }} />
      </View>
      <Text style={[F.small, F.num, { width: 46, textAlign: 'right', color: C.navy }]}>{pct} %</Text>
    </View>
  );
}

function GoalsCard({ open, setOpen }: { open: boolean; setOpen: (v: boolean) => void }) {
  const { plan } = useViewedPlan();
  const recipes = useStore((s) => s.recipes);
  const profile = useStore((s) => s.profile);
  const g = useMemo(() => weekGoals(plan, recipes, profile), [plan, recipes, profile]);
  return (
    <Card testID="goals-week" style={{ gap: S.md }}>
      <Pressable accessibilityRole="button" aria-expanded={open} accessibilityLabel={`Deine Wochenziele – ${open ? 'Details ausblenden' : 'Details anzeigen'}`} onPress={() => setOpen(!open)} testID="week-goals" style={{ gap: S.md }}>
        <Row style={{ justifyContent: 'space-between', flexWrap: 'nowrap' }}>
          <View style={{ flexShrink: 1 }}>
            <Text style={F.h2}>Deine Wochenziele</Text>
            <Text style={F.tiny}>Geplante Werte, noch nicht gegessen{g.provisional ? ' · teils geschätzt' : ''}</Text>
          </View>
          <Ionicons name={open ? 'chevron-down' : 'chevron-forward'} size={20} color={C.navy} />
        </Row>
        <GoalBar label="Protein" g={g.protein} color={C.navy} testID="goal-bar-protein" />
        <GoalBar label="Gemüse" g={g.veg} color={C.sage} testID="goal-bar-veg" />
        <GoalBar label="Obst" g={g.fruit} color={C.pink} testID="goal-bar-fruit" />
        <Text style={[F.small, { color: C.navy }]} testID="goal-message">
          {g.message}
        </Text>
      </Pressable>
      {open && <GoalsDetail />}
    </Card>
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

// ───────────────────────── Hinweise & Verträglichkeiten ─────────────────────────

function useIssueAction(openRules: () => void, openGoals: () => void) {
  const ui = useUi();
  const store = useStore();
  const { week } = useViewedPlan();
  return (a: IssueAction) => {
    switch (a.kind) {
      case 'swap':
        return ui.open({ type: 'picker', day: a.day, slot: a.slot, mode: 'swap', entryId: a.entryId });
      case 'recipe':
        return ui.push({ name: 'recipe', id: a.recipeId });
      case 'rules':
        return openRules();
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

function IssuesCard({ openRules, openGoals }: { openRules: () => void; openGoals: () => void }) {
  const { plan, kind } = useViewedPlan();
  const recipes = useStore((s) => s.recipes);
  const profile = useStore((s) => s.profile);
  const [open, setOpen] = useState(false);
  const issues = useMemo(() => planIssues(plan, recipes, profile, kind), [plan, recipes, profile, kind]);
  const act = useIssueAction(openRules, openGoals);
  if (!issues.length) return null;
  const safety = issues.some((i) => i.safety);
  const conflicts = issues.filter((i) => i.id.startsWith('conflict-')).length;
  const n = issues.length;
  const groups = (['tolerance', 'missing', 'goals'] as IssueGroup[]).map((g) => [g, issues.filter((i) => i.group === g)] as const).filter(([, l]) => l.length);
  return (
    <Card testID="plan-hints" style={[{ gap: S.md, paddingVertical: S.md }, safety && { borderLeftWidth: 4, borderLeftColor: C.pink }]}>
      <Pressable accessibilityRole="button" aria-expanded={open} onPress={() => setOpen(!open)} testID="plan-hints-toggle" style={{ flexDirection: 'row', alignItems: 'center', gap: S.md, minHeight: 44 }}>
        <Ionicons name={safety ? 'warning-outline' : 'information-circle-outline'} size={22} color={safety ? C.pinkDeep : C.navy} />
        <View style={{ flex: 1 }}>
          <Text style={F.h3}>{safety ? 'Bitte Verträglichkeit prüfen' : 'Dein Plan braucht noch etwas Feinschliff'}</Text>
          <Text style={F.small} testID="plan-hints-count">
            {conflicts ? `${conflicts} ${conflicts === 1 ? 'Rezept' : 'Rezepte'} prüfen` : `${n} ${n === 1 ? 'Punkt' : 'Punkte'} prüfen`}
            {conflicts && n > conflicts ? ` · ${n - conflicts} weitere ${n - conflicts === 1 ? 'Hinweis' : 'Hinweise'}` : ''}
          </Text>
        </View>
        <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={20} color={C.navy} />
      </Pressable>
      {open &&
        groups.map(([g, list]) => (
          <View key={g} style={{ gap: S.sm }} testID={`hints-${g}`}>
            <Text style={F.eyebrow}>{ISSUE_GROUP_LABEL[g]}</Text>
            {list.map((i) => (
              <IssueRow key={i.id} issue={i} onAction={act} />
            ))}
          </View>
        ))}
    </Card>
  );
}

function IssueRow({ issue, onAction }: { issue: PlanIssue; onAction: (a: IssueAction) => void }) {
  return (
    <View style={{ gap: 6, flexDirection: 'row' }} testID={`hint-${issue.id}`}>
      <Ionicons name={issue.safety ? 'warning' : 'ellipse'} size={issue.safety ? 16 : 6} color={issue.safety ? C.pinkDeep : C.coastStrong} style={{ marginTop: issue.safety ? 2 : 8 }} />
      <View style={{ flex: 1, gap: 6 }}>
        <Text style={[F.small, { color: issue.safety ? C.ink : C.navy }, issue.safety && { fontFamily: FONT[600] }]}>{issue.text}</Text>
        {issue.actions.length > 0 && (
          <Row gap={6}>
            {issue.actions.map((a) => (
              <Pressable
                key={a.label}
                accessibilityRole="button"
                onPress={() => onAction(a)}
                testID={`hint-action-${issue.id}-${a.kind}`}
                style={({ pressed }) => [{ minHeight: 34, paddingHorizontal: 12, borderRadius: R.pill, backgroundColor: C.coast, justifyContent: 'center' }, pressed && { opacity: 0.7 }]}
              >
                <Text style={[F.tiny, { color: C.navy, fontFamily: FONT[700] }]}>{a.label}</Text>
              </Pressable>
            ))}
          </Row>
        )}
      </View>
    </View>
  );
}

/** „Deine Verträglichkeiten“ – kompakt; beim Antippen aktive Regeln und ausgeschlossene Rezepte. */
function RulesRow({ open, setOpen }: { open: boolean; setOpen: (v: boolean) => void }) {
  const rules = useRules();
  const ui = useUi();
  const recipes = useStore((s) => s.recipes);
  const profile = useStore((s) => s.profile);
  const items: string[] = [];
  if (rules.strictGluten) items.push(rules.celiac ? 'Glutenfrei · Zöliakie' : 'Glutenfrei');
  if (rules.histamine !== 'off') items.push(rules.histamine === 'strict' ? 'Histaminarm (streng)' : 'Histaminarm');
  if (rules.noPork) items.push('Ohne Schwein');
  if (rules.preferPlantDairy) items.push('Pflanzliche Milchalternativen');
  if (rules.lowSugar) items.push('Wenig Zucker');
  const excluded = useMemo(() => (open ? excludedRecipes(Object.values(recipes), profile) : []), [open, recipes, profile]);
  if (!items.length && !rules.blocked.length) return null;
  const n = items.length + (rules.blocked.length ? 1 : 0);
  return (
    <View style={{ gap: S.sm }}>
      <Pressable
        accessibilityRole="button"
        aria-expanded={open}
        accessibilityLabel={`Deine Verträglichkeiten: ${[...items, rules.blocked.length ? `${rules.blocked.length} gesperrte Zutaten` : ''].filter(Boolean).join(', ')}`}
        onPress={() => setOpen(!open)}
        testID="rule-badges"
        style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: S.sm, minHeight: 44, paddingHorizontal: S.md, borderRadius: R.pill, backgroundColor: C.card, alignSelf: 'flex-start' }, pressed && { opacity: 0.75 }]}
      >
        <Ionicons name="shield-checkmark-outline" size={18} color={C.navy} />
        <Text style={[F.small, { color: C.navy, fontFamily: FONT[700] }]}>Deine Verträglichkeiten</Text>
        <Text style={[F.tiny, F.num]}>{n} aktiv</Text>
        <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={16} color={C.navy} />
      </Pressable>
      {open && (
        <Card testID="rules-detail" style={{ gap: S.sm, padding: S.md }}>
          <Row gap={6}>
            {items.map((i) => (
              <Tag key={i} label={i} tone="coast" />
            ))}
            {rules.blocked.map((b) => (
              <Tag key={b.key} label={`Gesperrt: ${b.name}`} tone="warn" />
            ))}
          </Row>
          {excluded.length > 0 ? (
            <View style={{ gap: 4 }} testID="rules-excluded">
              <Text style={[F.tiny, { color: C.navy, fontFamily: FONT[700] }]}>Nicht automatisch eingeplant ({excluded.length})</Text>
              {excluded.slice(0, 12).map((x) => (
                <Pressable key={x.recipe.id} accessibilityRole="button" onPress={() => ui.push({ name: 'recipe', id: x.recipe.id })} style={{ minHeight: 32, justifyContent: 'center' }}>
                  <Text style={F.tiny}>
                    <Text style={{ color: C.navy, fontFamily: FONT[700] }}>{x.status === 'blocked' ? '⛔ ' : '? '}{x.recipe.title}</Text> – {x.reason}
                  </Text>
                </Pressable>
              ))}
              {excluded.length > 12 && <Text style={F.tiny}>… und {excluded.length - 12} weitere</Text>}
            </View>
          ) : (
            <Text style={F.tiny}>Alle Rezepte passen zu deinen Verträglichkeiten.</Text>
          )}
          <Pressable accessibilityRole="button" onPress={() => ui.setTab('profil')} style={{ minHeight: 36, justifyContent: 'center', alignSelf: 'flex-start' }} testID="rules-edit">
            <Text style={[F.small, { color: C.navy, fontFamily: FONT[700], textDecorationLine: 'underline' }]}>Im Profil ändern</Text>
          </Pressable>
        </Card>
      )}
    </View>
  );
}

// ───────────────────────── Entwurfsleiste ─────────────────────────

function DraftBar() {
  const { week, kind, hasDraft, hasAccepted } = useViewedPlan();
  const ui = useUi();
  const store = useStore();
  if (!hasDraft) return null;
  if (kind === 'accepted')
    return (
      <Card testID="draft-waiting" style={{ padding: S.md, flexDirection: 'row', alignItems: 'center', gap: S.md }}>
        <Ionicons name="sparkles-outline" size={20} color={C.navy} />
        <Text style={[F.small, { flex: 1, color: C.navy }]}>Ein neuer Wochenentwurf wartet auf dich.</Text>
        <Button label="Ansehen" kind="soft" small onPress={() => ui.setView('draft')} testID="show-draft" />
      </Card>
    );
  return (
    <Card testID="draft-banner" style={{ padding: S.md, gap: S.sm }}>
      <Row style={{ flexWrap: 'nowrap' }} gap={S.md}>
        <View style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: C.pinkSoft, alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name="sparkles" size={18} color={C.pinkDeep} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={F.h3}>Dein Wochenentwurf ist bereit.</Text>
          <Text style={F.tiny}>{hasAccepted ? 'Bis zur Übernahme gilt dein bisheriger Plan.' : 'Passe an, was du magst – fixierte Mahlzeiten bleiben.'}</Text>
        </View>
      </Row>
      <Row gap={S.sm}>
        <Button testID="accept-draft" label="Plan übernehmen" kind="primary" small style={{ flexGrow: 1, paddingHorizontal: 12 }} onPress={() => { store.acceptDraft(week); ui.setView('accepted'); ui.showToast('Wochenplan übernommen'); }} />
        <Button testID="propose-week" label="Neu vorschlagen" kind="soft" small style={{ flexGrow: 1, paddingHorizontal: 12 }} onPress={() => { store.proposeWeek(week); ui.setView('draft'); ui.showToast('Neuer Vorschlag – fixierte Mahlzeiten bleiben'); }} />
        {hasAccepted && (
          <Pressable accessibilityRole="button" onPress={() => ui.setView('accepted')} style={{ minHeight: 40, justifyContent: 'center', paddingHorizontal: 4 }} testID="show-accepted">
            <Text style={[F.tiny, { color: C.navy, textDecorationLine: 'underline' }]}>Bisherigen Plan ansehen</Text>
          </Pressable>
        )}
      </Row>
    </Card>
  );
}

// ───────────────────────── Mahlzeiten des Tags ─────────────────────────

function DayPlan({ columns = 1 }: { columns?: number }) {
  const { plan, week } = useViewedPlan();
  const ui = useUi();
  const recipes = useStore((s) => s.recipes);
  const profile = useStore((s) => s.profile);
  const day = ui.day;
  const b = dayBalance(plan, day, recipes, profile);
  const pool = useMemo(() => poolInfo(Object.values(recipes), profile), [recipes, profile]);
  const tiles: React.ReactNode[] = [];
  for (const slot of SLOTS) {
    const entries = plan?.entries.filter((e) => e.day === day && e.slot === slot) ?? [];
    if (entries.length) for (const e of entries) tiles.push(<MealTile key={e.id} entry={e} />);
    else tiles.push(<EmptySlot key={slot} day={day} slot={slot} noRecipe={pool.bySlot[slot] === 0} />);
  }
  return (
    <View style={{ gap: S.md }} testID="day-plan">
      <Row style={{ justifyContent: 'space-between', flexWrap: 'nowrap' }}>
        <View style={{ flexShrink: 1 }}>
          <Text style={F.h2} accessibilityRole="header" testID="day-title">
            {dayHeading(week, day, DAY_LONG)}
          </Text>
          <Text style={[F.tiny, F.num]} testID="day-summary">
            {b.mealCount ? `${b.mealCount} ${b.mealCount === 1 ? 'Mahlzeit' : 'Mahlzeiten'} · ${b.provisional ? 'ca. ' : ''}${fmtNum(b.nutr.protein)} von ${b.target} g Protein geplant` : 'Noch nichts geplant'}
          </Text>
        </View>
        <Pressable
          testID="action-add-meal"
          accessibilityRole="button"
          accessibilityLabel={`Mahlzeit am ${DAY_LONG[day]} hinzufügen`}
          onPress={() => ui.open({ type: 'picker', day, slot: firstFreeSlot(plan, day), mode: 'add' })}
          hitSlop={6}
          style={({ pressed }) => [{ width: 44, height: 44, borderRadius: 22, backgroundColor: C.pink, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.8 : 1 }]}
        >
          <Ionicons name="add" size={24} color={C.ink} />
        </Pressable>
      </Row>
      {columns > 1 ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: S.md }}>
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

const SLOT_ICON: Record<Slot, IconName> = { breakfast: 'cafe-outline', lunch: 'restaurant-outline', dinner: 'moon-outline', snack: 'nutrition-outline' };

function MealTile({ entry }: { entry: PlanEntry }) {
  const { plan } = useViewedPlan();
  const r = useStore((s) => s.recipes[entry.recipeId]);
  const rules = useRules();
  const ui = useUi();
  if (!r) return null;
  const n = recipeNutrition(r);
  // Rezeptmenge (Salat, Dip, Platte): nur die eigene Verzehrmenge zählt
  const intake = entryIntake(entry, r);
  const contribution = intake.nutr.protein;
  const chk = checkRecipe(r, rules);
  const batch = entry.batchId ? plan?.batches.find((b) => b.id === entry.batchId) : undefined;
  const prepDay = batch ? (batch.cookDay < 0 ? 'So.' : `${DAY_SHORT[batch.cookDay]}.`) : undefined;
  return (
    <Card style={{ padding: S.md, flexDirection: 'row', alignItems: 'center', gap: S.md }} testID={`meal-${entry.day}-${entry.slot}`}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${SLOT_LABEL[entry.slot]}: ${r.title} öffnen`}
        onPress={() => ui.push({ name: 'recipe', id: r.id, servings: entry.servings })}
        style={{ flex: 1, flexDirection: 'row', gap: S.md, alignItems: 'center' }}
      >
        <FoodThumb recipe={r} size={64} radius={R.md - 2} />
        <View style={{ flex: 1, gap: 1 }}>
          <Text style={F.tiny}>{SLOT_LABEL[entry.slot]}</Text>
          <Text style={F.h3} numberOfLines={2} testID="meal-title">
            {r.title}
          </Text>
          <Text style={[F.small, F.num]} testID="meal-protein">
            {isBatch(r) ? (intake.unknown ? 'Verzehrmenge offen' : `${fmtNum(contribution)} g Protein · ${fmtNum(entry.eatGrams ?? 0)} g`) : `${n.provisional ? 'ca. ' : ''}${fmtNum(contribution)} g Protein`}
            {isBatch(r) ? ` · ${amountText(r, entry.servings)}` : entry.servings !== 1 ? ` · ${fmtNum(entry.servings, 2)} ${entry.servings === 1 ? portionWord(r) : 'Portionen'}` : ''}
          </Text>
          {(batch || entry.pinned || chk.status !== 'ok') && (
            <Row gap={10} style={{ marginTop: 3 }}>
              {chk.status !== 'ok' && <Tag label={chk.status === 'blocked' ? '⚠ passt nicht zu deinen Verträglichkeiten' : '⚠ bitte prüfen'} tone="warn" />}
              {batch && (
                <Row gap={4} testID={`mealprep-${entry.day}-${entry.slot}`}>
                  <Ionicons name="flame-outline" size={14} color={C.navy} />
                  <Text style={[F.tiny, { color: C.navy, fontFamily: FONT[600] }]} accessibilityLabel={`Meal Prep: gekocht ${cookDayLabel(batch.cookDay)}`}>
                    Meal Prep: {prepDay}
                  </Text>
                </Row>
              )}
              {entry.pinned && (
                <Row gap={4}>
                  <Ionicons name="lock-closed" size={13} color={C.navy} />
                  <Text style={[F.tiny, { color: C.navy, fontFamily: FONT[600] }]}>Fixiert</Text>
                </Row>
              )}
            </Row>
          )}
        </View>
      </Pressable>
      <IconButton testID={`more-${entry.day}-${entry.slot}`} icon="ellipsis-horizontal" label={`${r.title}: Portionen, fixieren, tauschen, verschieben, kopieren, entfernen`} onPress={() => ui.open({ type: 'entry', entryId: entry.id })} />
    </Card>
  );
}

function EmptySlot({ day, slot, noRecipe }: { day: number; slot: Slot; noRecipe: boolean }) {
  const ui = useUi();
  const box = { minHeight: 56, borderRadius: R.md, borderWidth: 1.5, borderStyle: 'dashed' as const, borderColor: C.coastStrong, paddingHorizontal: S.md };
  if (noRecipe)
    return (
      <View testID={`add-${slot}`} style={[box, { paddingVertical: S.sm, gap: 6, justifyContent: 'center' }]}>
        <Row gap={6}>
          <Ionicons name={SLOT_ICON[slot]} size={18} color={C.navy} />
          <Text style={[F.small, { color: C.navy, fontFamily: FONT[600] }]}>Dein {SLOT_LABEL[slot]} ist noch offen.</Text>
        </Row>
        <Row gap={6}>
          <Chip label="Rezept finden" icon="search-outline" onPress={() => ui.open({ type: 'picker', day, slot, mode: 'add' })} testID={`find-${slot}`} />
          <Chip label="Importieren" icon="link-outline" onPress={() => ui.open({ type: 'import' })} />
        </Row>
      </View>
    );
  return (
    <Pressable
      testID={`add-${slot}`}
      accessibilityRole="button"
      accessibilityLabel={`${SLOT_LABEL[slot]} hinzufügen`}
      onPress={() => ui.open({ type: 'picker', day, slot, mode: 'add' })}
      style={({ pressed }) => [box, { flexDirection: 'row', alignItems: 'center', gap: 8 }, pressed && { backgroundColor: C.coast }]}
    >
      <Ionicons name="add" size={20} color={C.navy} />
      <Text style={[F.body, { color: C.navy, fontFamily: FONT[600] }]}>{SLOT_LABEL[slot]} hinzufügen</Text>
    </Pressable>
  );
}

/** iPad: mehrere Tage nebeneinander. Antippen eines Tags öffnet die Tagesansicht. */
function WeekGrid({ columns, onPickDay }: { columns: number; onPickDay: () => void }) {
  const { plan, week } = useViewedPlan();
  const ui = useUi();
  const recipes = useStore((s) => s.recipes);
  return (
    <View testID="week-grid" style={{ flexDirection: 'row', flexWrap: 'wrap', gap: S.sm }}>
      {[0, 1, 2, 3, 4, 5, 6].map((d) => (
        <View key={d} style={{ flexBasis: `${100 / columns - 1.5}%`, flexGrow: 1, backgroundColor: C.card, borderRadius: R.md, padding: S.sm, gap: 6 }} testID={`grid-day-${d}`}>
          <Pressable accessibilityRole="button" accessibilityLabel={`${DAY_LONG[d]} öffnen`} onPress={() => { ui.setDay(d); onPickDay(); }} style={{ minHeight: 36, justifyContent: 'center' }}>
            <Text style={[F.h3, d === ui.day && { color: C.pinkDeep }]}>
              {DAY_SHORT[d]} {addDays(week, d).getDate()}.
            </Text>
          </Pressable>
          {SLOTS.map((slot) => {
            const es = plan?.entries.filter((e) => e.day === d && e.slot === slot) ?? [];
            if (!es.length)
              return (
                <Pressable key={slot} accessibilityRole="button" accessibilityLabel={`${SLOT_LABEL[slot]} am ${DAY_LONG[d]} hinzufügen`} onPress={() => ui.open({ type: 'picker', day: d, slot, mode: 'add' })} style={{ minHeight: 34, borderRadius: R.sm, borderWidth: 1, borderStyle: 'dashed', borderColor: C.coastStrong, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 4 }}>
                  <Ionicons name="add" size={14} color={C.muted} />
                  <Text style={F.tiny}>{SLOT_LABEL[slot]}</Text>
                </Pressable>
              );
            return es.map((e) => {
              const r = recipes[e.recipeId];
              if (!r) return null;
              return (
                <Pressable key={e.id} accessibilityRole="button" accessibilityLabel={`${SLOT_LABEL[slot]}: ${r.title}`} onPress={() => ui.push({ name: 'recipe', id: r.id, servings: e.servings })} style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }} testID={`grid-meal-${d}-${slot}`}>
                  <FoodThumb recipe={r} size={34} radius={9} />
                  <Text style={[F.tiny, { color: C.navy, flex: 1 }]} numberOfLines={2}>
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

// ───────────────────────── Meal Prep & Einkauf ─────────────────────────

function MealPrepSection() {
  const { plan } = useViewedPlan();
  const recipes = useStore((s) => s.recipes);
  const profile = useStore((s) => s.profile);
  const ui = useUi();
  const [open, setOpen] = useState(false);
  const [showSafety, setShowSafety] = useState(false);
  const mp = useMemo(() => mealPrepPlan(plan, recipes, profile), [plan, recipes, profile]);
  const batches = plan?.batches ?? [];
  const summary = batches.length
    ? mp.sessions.map((s) => `${s.title} · ${s.minutesText}`).join(' · ')
    : 'Einmal kochen, mehrfach genießen';
  return (
    <Card testID="mealprep" style={{ gap: S.sm, paddingVertical: S.md }}>
      <Pressable accessibilityRole="button" aria-expanded={open} onPress={() => setOpen(!open)} testID="mealprep-toggle" style={{ flexDirection: 'row', alignItems: 'center', gap: S.md, minHeight: 44 }}>
        <Ionicons name="flame-outline" size={22} color={C.navy} />
        <View style={{ flex: 1 }}>
          <Text style={F.h3}>Meal Prep{batches.length ? ` · ${batches.length} ${batches.length === 1 ? 'Charge' : 'Chargen'}` : ''}</Text>
          <Text style={F.tiny} numberOfLines={2}>
            {summary}
          </Text>
        </View>
        <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={20} color={C.navy} />
      </Pressable>
      {open && (
        <View style={{ gap: S.sm }}>
          {mp.sessions.map((sess) => (
            <View key={sess.cookDay} style={{ gap: S.sm }} testID={`prep-session-${sess.cookDay}`}>
              {sess.tasks.map((t) => {
                const b = plan!.batches.find((x) => x.id === t.batchId)!;
                const assigned = t.labels.reduce((a, l) => a + l.servings, 0);
                const free = t.totalServings - assigned;
                return (
                  <Pressable key={t.batchId} accessibilityRole="button" accessibilityLabel={`Charge ${t.recipe.title} bearbeiten`} onPress={() => ui.open({ type: 'batch', batchId: b.id })} style={{ flexDirection: 'row', gap: S.md, alignItems: 'flex-start', paddingVertical: 4 }}>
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
            <Button testID="plan-batch-inline" icon="add" label="Charge planen" kind="soft" small onPress={() => ui.open({ type: 'batch' })} />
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
    </Card>
  );
}

function ShoppingButton() {
  const ui = useUi();
  return <Button testID="action-shopping" icon="cart-outline" label="Zur Einkaufsliste" kind="primary" big onPress={() => ui.setTab('einkauf')} />;
}

function Onboarding() {
  const store = useStore();
  const ui = useUi();
  const { week } = useViewedPlan();
  if (store.profile.onboarded) return null;
  return (
    <Card testID="onboarding">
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
    </Card>
  );
}

// ───────────────────────── Bildschirm ─────────────────────────

export function WeekScreen() {
  const { tablet } = useLayout();
  const audience = useUi((s) => s.audience);
  const familyActive = useFamily((s) => !!s.meta);
  const [goalsOpen, setGoalsOpen] = useState(false);
  const [rulesOpen, setRulesOpen] = useState(false);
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
  const gridCols = inner >= 860 ? 7 : inner >= 560 ? 4 : 2;
  const goals = <GoalsCard open={goalsOpen} setOpen={setGoalsOpen} />;
  const hints = (
    <View style={{ gap: S.md }}>
      <RulesRow open={rulesOpen} setOpen={setRulesOpen} />
      <IssuesCard openRules={() => setRulesOpen(true)} openGoals={() => setGoalsOpen(true)} />
    </View>
  );
  return (
    <ScrollView onLayout={(e) => setCw(e.nativeEvent.layout.width)} contentContainerStyle={{ padding: pad, gap: S.lg, paddingBottom: 40, maxWidth: tablet ? 1120 : undefined }} testID="week-screen">
      <Onboarding />
      <WeekTop mode={mode} setMode={tablet ? setMode : undefined} />
      <AudiencePicker />
      {twoCol ? (
        <View style={{ flexDirection: 'row', gap: S.lg, alignItems: 'flex-start' }}>
          <View style={{ flex: 1 }}>{goals}</View>
          <View style={{ flex: 1 }}>{hints}</View>
        </View>
      ) : (
        <>
          {goals}
          {hints}
        </>
      )}
      <DraftBar />
      {tablet && mode === 'week' ? <WeekGrid columns={gridCols} onPickDay={() => setMode('day')} /> : <DayPlan columns={twoCol ? 2 : 1} />}
      <ShoppingButton />
      <MealPrepSection />
    </ScrollView>
  );
}

export { Chip };
