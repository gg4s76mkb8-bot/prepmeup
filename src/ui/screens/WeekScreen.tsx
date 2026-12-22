import { useRules } from '../people';
import { portionWord } from '../../domain/cake';
import { useFamily } from '../../store/family';
import { AudiencePicker, FamilyWeekView } from './FamilyWeek';
import { Ionicons } from '@expo/vector-icons';
import React, { useMemo } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { DAY_LONG, DAY_SHORT, addDays, cookDayLabel, fmtDate, weekLabel, weekStartOf } from '../../domain/dates';
import { recipeNutrition } from '../../domain/nutrition';
import { dayBalance, dayHints, microGaps, planHints, suggestSupplement, supplementText, weekSummary } from '../../domain/planner';
import { mealPrepPlan } from '../../domain/mealprep';
import { MICROS, MICRO_LABEL } from '../../domain/references';
import { checkRecipe } from '../../domain/rules';
import { FoodThumb } from '../FoodThumb';
import { energyEstimate, mealTargets, proteinTarget } from '../../domain/protein';
import { weekShareText } from '../../domain/shareText';
import { PlanEntry, SLOTS, SLOT_LABEL, Slot, WeekPlan } from '../../domain/types';
import { fmtNum } from '../../domain/units';
import { useStore } from '../../store/store';
import { Button, Card, Chip, IconButton, Meter, Notice, Row, SectionTitle, Segmented, Stepper, Tag } from '../components';
import { useLayout, useViewedPlan } from '../hooks';
import { C, F, R, S, shadow, FONT } from '../theme';
import { shareText, useUi } from '../uiStore';
import { BriefPreset, ProfileBasics } from './ProfileScreen';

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
      )}
      <Row style={{ justifyContent: 'space-between' }}>
        <View style={{ gap: 2, flexShrink: 1 }}>
          <Row gap={6}>
            <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: C.pink }} />
            <Text style={F.eyebrow}>Prepmeup · Wochenplan</Text>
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
        <Button testID="action-import" icon="link-outline" label="Rezept importieren" kind="soft" small onPress={() => ui.open({ type: 'import' })} />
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
        <Button testID="action-print" icon="print-outline" label="Drucken" kind="soft" small a11y="Druckansicht DIN A4 öffnen" onPress={() => ui.open({ type: 'print' })} />
      </Row>
      <AudiencePicker />
      <RuleBadges />
      {kind === 'draft' ? (
        <View style={[{ backgroundColor: C.navy, borderRadius: R.lg, padding: S.xl, gap: S.md, overflow: 'hidden' }, shadow]} testID="draft-banner">
          <View pointerEvents="none" style={{ position: 'absolute', right: -40, top: -40, width: 130, height: 130, borderRadius: 65, backgroundColor: C.pink }} />
          <View pointerEvents="none" style={{ position: 'absolute', right: 70, top: 40, width: 26, height: 26, borderRadius: 13, borderWidth: 3, borderColor: C.pink }} />
          <Text style={[F.eyebrow, { color: '#C9D4E0' }]}>Entwurf</Text>
          <Text style={[F.h2, { color: C.white, marginRight: 90 }]}>Dein automatischer Wochenvorschlag</Text>
          <Text style={[F.small, { color: '#E3E9F0' }]}>
            {hasAccepted
              ? 'Dein übernommener Plan bleibt gültig, bis du diesen Entwurf übernimmst.'
              : 'Passe Mahlzeiten an, fixiere Favoriten und übernimm den Plan, wenn er passt.'}
          </Text>
          <Row>
            <Button testID="accept-draft" icon="checkmark-circle" label="Plan übernehmen" kind="accent" small onPress={() => { store.acceptDraft(week); ui.setView('accepted'); ui.showToast('Wochenplan übernommen'); }} />
            <Button testID="propose-week" icon="refresh" label="Woche neu vorschlagen" kind="soft" small onPress={() => { store.proposeWeek(week); ui.setView('draft'); ui.showToast('Neuer Vorschlag – fixierte Mahlzeiten bleiben'); }} />
            {hasAccepted && <Button icon="trash-outline" label="Entwurf verwerfen" kind="soft" small onPress={() => { store.discardDraft(week); ui.setView('accepted'); }} />}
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
      <PlanHints />
      {!tablet && <DayStrip />}
    </View>
  );
}

/** Aktive Regeln als Badges – Text + Symbol */
function RuleBadges() {
  const rules = useRules();
  const ui = useUi();
  const items: string[] = [];
  if (rules.strictGluten) items.push(rules.celiac ? 'Glutenfrei · Zöliakie' : 'Glutenfrei');
  if (rules.histamine !== 'off') items.push(rules.histamine === 'strict' ? 'Histaminarm (streng)' : 'Histaminarm');
  if (rules.noPork) items.push('Ohne Schwein');
  if (rules.blocked.length) items.push(`${rules.blocked.length} gesperrt`);
  if (!items.length) return null;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`Aktive Ernährungsregeln: ${items.join(', ')}. Im Profil ändern`} onPress={() => ui.setTab('profil')} testID="rule-badges">
      <Row gap={6}>
        <Ionicons name="shield-checkmark" size={16} color={C.navy} />
        {items.map((i) => (
          <Tag key={i} label={i} tone="coast" />
        ))}
      </Row>
    </Pressable>
  );
}

/** Sichtbare Hinweise zum Plan: Ausschlüsse, leere Mahlzeiten, unerreichbare Ziele. */
function PlanHints() {
  const { plan, kind } = useViewedPlan();
  const recipes = useStore((s) => s.recipes);
  const profile = useStore((s) => s.profile);
  const hints = useMemo(() => planHints(plan, recipes, profile, kind), [plan, recipes, profile, kind]);
  if (!hints.length) return null;
  return (
    <View testID="plan-hints" style={{ gap: S.sm }}>
      {hints.map((h) => (
        <Notice key={h} tone="warn" icon="alert-circle-outline" text={h} />
      ))}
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
    const ok = b.mealCount > 0 && b.protein.status !== 'below';
    const sel = d === day;
    return (
      <Pressable
        key={d}
        testID={`day-${d}`}
        accessibilityRole="tab"
        aria-selected={sel}
        accessibilityLabel={`${DAY_LONG[d]}, ${b.mealCount} Mahlzeiten, Protein ${Math.round(b.nutr.protein)} von ${b.target} Gramm, ${b.protein.text}`}
        onPress={() => setDay(d)}
        style={[
          vertical ? { flexDirection: 'row', alignItems: 'center', gap: S.md, padding: S.md, borderRadius: R.md } : { width: 74, padding: S.sm, borderRadius: R.md, alignItems: 'center', gap: 4 },
          { backgroundColor: sel ? C.navy : C.card },
          !sel && { borderWidth: 1, borderColor: C.line },
          sel && { borderBottomWidth: 4, borderBottomColor: C.pink },
        ]}
      >
        <View style={vertical ? { width: 48 } : { alignItems: 'center' }}>
          <Text style={[F.h3, { color: sel ? C.white : C.navy }]}>{DAY_SHORT[d]}</Text>
          <Text style={[F.tiny, { color: sel ? '#D5DEE8' : C.muted }]}>{fmtDate(addDays(week, d))}</Text>
        </View>
        {vertical ? (
          <View style={{ flex: 1, gap: 4 }}>
            <View style={{ height: 8, borderRadius: 4, backgroundColor: sel ? C.navySoft : C.sandDeep, overflow: 'hidden' }}>
              <View style={{ width: `${Math.min(100, (b.nutr.protein / Math.max(1, b.target)) * 100)}%`, height: '100%', backgroundColor: ok ? (sel ? C.white : C.navy) : C.pink }} />
            </View>
            <Text style={[F.tiny, F.num, { color: sel ? C.white : C.navy }]}>
              {b.provisional ? 'ca. ' : ''}
              {Math.round(b.nutr.protein)}/{b.target} g Protein · {b.mealCount} Mahlz.
            </Text>
          </View>
        ) : (
          <Row gap={2} style={{ justifyContent: 'center' }}>
            <Ionicons name={ok ? 'checkmark-circle' : 'ellipse-outline'} size={14} color={sel ? C.white : ok ? C.navy : C.ink} />
            <Text style={[F.tiny, F.num, { color: sel ? C.white : C.navy, fontFamily: FONT[700] }]}>{Math.round(b.nutr.protein)} g</Text>
          </Row>
        )}
        {vertical && <Ionicons name={ok ? 'checkmark-circle' : 'alert-circle-outline'} size={20} color={sel ? C.white : ok ? C.navy : C.ink} accessibilityLabel={ok ? 'Ziel erreicht' : 'Ziel offen'} />}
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
        {b.mealCount > 0 && (
          <Row gap={6} testID="protein-deviation">
            <Ionicons name={b.protein.status === 'within' ? 'checkmark-circle' : b.protein.status === 'below' ? 'arrow-down-circle-outline' : 'arrow-up-circle-outline'} size={16} color={C.navy} />
            <Text style={[F.small, { color: C.navy, fontFamily: FONT[600] }]}>Abweichung: {b.protein.text}</Text>
          </Row>
        )}
        <Row style={{ alignItems: 'flex-start' }} gap={S.lg}>
          <View style={{ flex: 1, minWidth: 140 }}>
            <Meter label="Gemüse" value={b.nutr.veg} goal={b.vegGoal} unit="g" planned compact testID="meter-veg" />
          </View>
          <View style={{ flex: 1, minWidth: 140 }}>
            <Meter label="Obst" value={b.nutr.fruit} goal={b.fruitGoal} unit="g" planned compact testID="meter-fruit" />
          </View>
          <View style={{ flex: 1, minWidth: 140 }}>
            <Meter label="Ballaststoffe" value={b.nutr.fiber} goal={b.fiberGoal} unit="g" planned compact testID="meter-fiber" />
          </View>
        </Row>
        <Text style={[F.tiny, F.num]} testID="macros">
          {fmtNum(b.nutr.kcal)} kcal{b.kcalTarget ? ` von ca. ${fmtNum(b.kcalTarget)} kcal (Schätzung)` : ''} · Fett {fmtNum(b.nutr.fat)} g · Kohlenhydrate {fmtNum(b.nutr.carbs)} g
          {b.estimated ? ' · enthält Schätzwerte (EL, TL, Stück)' : ''}
          {b.unknown.length && !b.provisional ? ' · einzelne Werte unbekannt (Mindestwerte)' : ''}
        </Text>
        {b.provisional && (
          <Notice tone="warn" icon="help-circle-outline" text={`Vorläufige Bilanz – es fehlen Werte: ${b.missingValues.slice(0, 4).join('; ')}${b.missingValues.length > 4 ? ' …' : ''}`} />
        )}
        {dayHints(b)
          .filter((h) => !h.startsWith('Nährwerte unvollständig') && !h.startsWith('Protein:'))
          .map((h) => (
            <Notice key={h} tone="warn" icon="alert-circle-outline" text={h} />
          ))}
        {b.mealCount > 0 && <MicroRow have={b.micro} gaps={microGaps(b)} />}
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
              <Text style={[F.small, { color: C.navy, fontFamily: FONT[600] }]}>{entries.length ? 'Weitere hinzufügen' : `${SLOT_LABEL[slot]} hinzufügen`}</Text>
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
  const rules = useRules();
  const ui = useUi();
  if (!r) return null;
  const n = recipeNutrition(r);
  const contribution = n.perServing.protein * entry.servings;
  const chk = checkRecipe(r, rules);
  const batch = entry.batchId ? plan?.batches.find((b) => b.id === entry.batchId) : undefined;
  return (
    <Card style={{ padding: S.md, gap: S.sm }} testID={`meal-${entry.day}-${entry.slot}`}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${r.title} öffnen`}
        onPress={() => ui.push({ name: 'recipe', id: r.id, servings: entry.servings })}
        style={{ flexDirection: 'row', gap: S.md, alignItems: 'center' }}
      >
        <FoodThumb recipe={r} size={64} />
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={F.h3} numberOfLines={2} testID="meal-title">
            {r.title}
          </Text>
          <Text style={[F.small, F.num]} testID="meal-protein">
            {n.provisional ? 'ca. ' : ''}
            {fmtNum(contribution)} g Protein
            {entry.servings !== 1 ? ` (${fmtNum(entry.servings, 2)} × ${fmtNum(n.perServing.protein)} g)` : ` · ${fmtNum(n.perServing.protein)} g pro ${portionWord(r)}`}
          </Text>
        </View>
      </Pressable>
      <Row style={{ justifyContent: 'space-between' }}>
        <Row gap={6}>
          {batch && <Tag label={`Meal Prep · gekocht ${cookDayLabel(batch.cookDay)}`} tone="sand" />}
          {entry.pinned && <Tag label="Fixiert" tone="pink" />}
          {n.provisional && <Tag label="Werte fehlen" tone="warn" />}
          {chk.status !== 'ok' && <Tag label={chk.status === 'blocked' ? '⚠ passt nicht zum Profil' : '⚠ bitte prüfen'} tone="warn" />}
        </Row>
        <Row gap={4}>
          <Stepper testID={`servings-${entry.day}-${entry.slot}`} label="Portionen" value={entry.servings} step={0.5} min={0.5} onChange={(v) => setServings(week, kind, entry.id, v)} />
          <IconButton
            testID={`pin-${entry.day}-${entry.slot}`}
            icon={entry.pinned ? 'lock-closed' : 'lock-open-outline'}
            label={entry.pinned ? 'Fixierung lösen' : 'Mahlzeit fixieren'}
            onPress={() => togglePin(week, kind, entry.id)}
            color={entry.pinned ? C.pinkDeep : C.navy}
          />
          <IconButton testID={`more-${entry.day}-${entry.slot}`} icon="ellipsis-horizontal" label="Weitere Aktionen: tauschen, verschieben, kopieren, entfernen" onPress={() => ui.open({ type: 'entry', entryId: entry.id })} />
        </Row>
      </Row>
    </Card>
  );
}

function MicroRow({ have, gaps }: { have: string[]; gaps: { key: string; label: string; sources: string }[] }) {
  const [open, setOpen] = React.useState(false);
  const covered = MICROS.filter((m) => have.includes(m));
  return (
    <View style={{ gap: 6 }} testID="micro-row">
      <Text style={[F.small, { color: C.navy, fontFamily: FONT[700] }]}>Mikronährstoff-Quellen heute</Text>
      <Row gap={6}>
        {covered.map((m) => (
          <Tag key={m} label={`✓ ${MICRO_LABEL[m]}`} tone="coast" />
        ))}
        {gaps.length > 0 && (
          <Pressable accessibilityRole="button" aria-expanded={open} onPress={() => setOpen(!open)} style={{ minHeight: 32, justifyContent: 'center' }}>
            <Text style={[F.tiny, { color: C.navy, textDecorationLine: 'underline' }]}>
              {open ? 'Weniger' : `${gaps.length} ohne eingeplante Quelle`}
            </Text>
          </Pressable>
        )}
      </Row>
      {open &&
        gaps.map((g) => (
          <Text key={g.key} style={F.tiny}>
            ○ {g.label}: z. B. {g.sources}
          </Text>
        ))}
    </View>
  );
}

function MealPrepSection() {
  const { plan } = useViewedPlan();
  const recipes = useStore((s) => s.recipes);
  const profile = useStore((s) => s.profile);
  const ui = useUi();
  const [showSafety, setShowSafety] = React.useState(false);
  const mp = useMemo(() => mealPrepPlan(plan, recipes, profile), [plan, recipes, profile]);
  return (
    <Card testID="mealprep">
      <SectionTitle
        title="Meal Prep"
        sub="Einmal kochen, beschriftet lagern, sicher genießen"
        right={<Button testID="plan-batch" icon="flame-outline" label="Charge planen" kind="soft" small onPress={() => ui.open({ type: 'batch' })} />}
      />
      {(plan?.batches ?? []).length === 0 && <Text style={F.small}>Noch keine Charge geplant.</Text>}
      {mp.sessions.map((sess) => (
        <View key={sess.cookDay} style={{ gap: S.sm }} testID={`prep-session-${sess.cookDay}`}>
          <Row gap={6}>
            <Ionicons name="time-outline" size={16} color={C.navy} />
            <Text style={[F.small, { color: C.navy, fontFamily: FONT[700] }]}>
              {sess.title} · {sess.minutesText}
            </Text>
          </Row>
          {sess.tasks.map((t) => {
            const b = plan!.batches.find((x) => x.id === t.batchId)!;
            const assigned = t.labels.reduce((a, l) => a + l.servings, 0);
            const free = t.totalServings - assigned;
            return (
              <Pressable key={t.batchId} accessibilityRole="button" accessibilityLabel={`Charge ${t.recipe.title} bearbeiten`} onPress={() => ui.open({ type: 'batch', batchId: b.id })} style={{ flexDirection: 'row', gap: S.md, alignItems: 'flex-start', paddingVertical: 6 }}>
                <FoodThumb recipe={t.recipe} size={52} />
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={F.h3} numberOfLines={1}>
                    {t.recipe.title}
                  </Text>
                  <Text style={F.small}>
                    {cookDayLabel(b.cookDay)}: {fmtNum(t.totalServings, 1)} Portionen kochen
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
      {mp.fresh.length > 0 && (
        <Text style={F.tiny}>
          Frisch zubereiten: {mp.fresh.map((f) => `${DAY_SHORT[f.day]} ${f.recipe.title}`).join(' · ')}
        </Text>
      )}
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
    </Card>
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
    <Card testID="week-totals">
      <SectionTitle title="Wochenwerte" sub={`Durchschnitt über ${sum.plannedDays} geplante Tage · Toleranz ±${profile.proteinTolerance} g`} />
      <Row gap={S.lg} style={{ alignItems: 'flex-start' }}>
        <Stat big={`${fmtNum(sum.avg.protein)} g`} label={`Protein/Tag – ${sum.protein.text}`} />
        <Stat big={`${sum.daysProteinOk}/${n}`} label="Tage im Proteinziel" />
        <Stat big={`${fmtNum(sum.avg.veg)} g`} label={`Gemüse/Tag (Ziel ${fmtNum(profile.vegGoalG)} g) · ${sum.daysVegOk}/${n} Tage`} />
      </Row>
      <Row gap={S.lg} style={{ alignItems: 'flex-start' }}>
        <Stat big={`${fmtNum(sum.avg.fruit)} g`} label={`Obst/Tag (Ziel ${fmtNum(profile.fruitGoalG)} g)`} />
        <Stat big={`${fmtNum(sum.avg.fiber)} g`} label={`Ballaststoffe/Tag (ca. ${fmtNum(profile.fiberGoalG)} g)`} />
        <Stat big={`${fmtNum(sum.avg.kcal)}`} label={`kcal/Tag${energy ? ` (Schätzung ${fmtNum(energy.target)})` : ''}`} />
      </Row>
      <Text style={F.tiny}>
        Mikronährstoff-Quellen eingeplant: {MICROS.map((m) => `${MICRO_LABEL[m]} ${sum.microDays[m]}/${n}`).join(' · ')}
      </Text>
    </Card>
  );
}

function Stat({ big, label }: { big: string; label: string }) {
  return (
    <View style={{ flex: 1, minWidth: 120, gap: 2 }}>
      <Text style={[F.title, F.num, { fontSize: 26, lineHeight: 32 }]}>{big}</Text>
      <Text style={F.small}>{label}</Text>
    </View>
  );
}

export function WeekScreen() {
  const { tablet } = useLayout();
  const audience = useUi((s) => s.audience);
  const familyActive = useFamily((s) => !!s.meta);
  if (familyActive && audience !== 'me') {
    return (
      <ScrollView contentContainerStyle={{ padding: tablet ? S.xl : S.lg, gap: S.lg, paddingBottom: 48, maxWidth: 980 }}>
        <FamilyWeekView />
      </ScrollView>
    );
  }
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
