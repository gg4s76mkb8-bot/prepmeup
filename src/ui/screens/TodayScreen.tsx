/**
 * Startseite „Heute“ – persönliches Dashboard: Begrüßung, Tag auf einen Blick, „Heute genießen“
 * (nächste Mahlzeit), Tagesziele, „Gut vorbereitet“ und ein kompakter Schnellzugriff.
 * Alle Werte stammen aus den gespeicherten Plänen, Einkaufslisten, Ereignissen und Meal-Prep-Planungen.
 * Ohne Wochenplan: emotionaler Einstieg „Mehr Zeit für die schönen Dinge.“
 * Bei aktiver Familie zusätzlich die Familienansicht.
 */
import { BrandImage, Claim } from '../brand';
import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { personDay, suggestForGap } from '../../domain/balance';
import { buildCalendar } from '../../domain/calendar';
import { CalIcon } from '../CalIcon';
import { addDays, dayIndexToday, DAY_LONG, weekStartOf } from '../../domain/dates';
import { occurrencesInWeek } from '../../domain/events';
import { mealPrepPlan } from '../../domain/mealprep';
import { recommendedSettings, needsRecalcReasons } from '../../domain/needs';
import { add, recipeNutrition } from '../../domain/nutrition';
import { allPhotos } from '../../domain/photos';
import { entryIntake } from '../../domain/quantity';
import { checkRecipe } from '../../domain/rules';
import { sportAdvice } from '../../domain/sport';
import { greeting, inDays, nextMeal } from '../../domain/today';
import { dayHeading } from '../../domain/weekOverview';
import { mealPrepOk } from '../../domain/recipeFilter';
import { PlanEntry, Recipe, SLOT_LABEL, Slot } from '../../domain/types';
import { fmtNum } from '../../domain/units';
import { useFamily } from '../../store/family';
import { activePlan, currentWeekStart, useStore } from '../../store/store';
import { acceptInviteFlow, declineInviteFlow, useSession } from '../../sync/session';
import { FoodThumb } from '../FoodThumb';
import { PhotoChain } from '../RecipePhoto';
import { Ring } from '../recipeParts';
import { Button, Card, Chip, IconName, Meter, Notice, Row, SectionTitle, Segmented, Sheet } from '../components';
import { useLayout } from '../hooks';
import { targetsOf, useAllRecipes, useFamilyCtx, useRules } from '../people';
import { C, F, FONT, R, S } from '../theme';
import { useUi } from '../uiStore';
import { useWeekData } from '../weekData';
import { useOpenPurchases } from '../todayData';

const SLOT_ICON: Record<Slot, IconName> = { breakfast: 'cafe-outline', lunch: 'restaurant-outline', dinner: 'moon-outline', snack: 'nutrition-outline' };
const card = { backgroundColor: C.card, borderRadius: R.lg, borderWidth: 1, borderColor: C.line } as const;

/** Uhrzeit, die sich jede Minute aktualisiert (Begrüßung, nächste Mahlzeit). */
function useNow() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(t);
  }, []);
  return now;
}

function Invites() {
  const invites = useSession((s) => s.invites);
  const ui = useUi();
  if (!invites.length) return null;
  return (
    <>
      {invites.map((inv) => (
        <Notice key={inv.id} tone="pink" icon="people-outline" text={`Einladung in die Familie „${inv.familyName}“. Du entscheidest danach selbst, welche Daten du teilst.`}>
          <Row>
            <Button small kind="primary" label="Annehmen" testID="invite-accept" onPress={() => acceptInviteFlow(inv).then(() => ui.showToast('Willkommen in der Familie!')).catch((e) => ui.showToast(e.message))} />
            <Button small kind="ghost" label="Ablehnen" onPress={() => void declineInviteFlow(inv)} />
          </Row>
        </Notice>
      ))}
    </>
  );
}

export function RecalcOffer() {
  const profile = useStore((s) => s.profile);
  const setProfile = useStore((s) => s.setProfile);
  const reasons = needsRecalcReasons(profile);
  if (!reasons.length) return null;
  return (
    <Notice tone="pink" icon="calculator-outline" text={`Deine Angaben haben sich geändert (${reasons.join(', ')}). Sollen Protein- und Energiebedarf neu berechnet werden?`}>
      <Row>
        <Button small kind="primary" label="Neu berechnen" testID="recalc-yes" onPress={() => setProfile(recommendedSettings(profile))} />
        <Button small kind="ghost" label="Werte behalten" onPress={() => setProfile({ needsBasis: { weightKg: profile.weightKg, activityLevel: profile.activityLevel, goal: profile.goal, age: profile.age } })} />
      </Row>
    </Notice>
  );
}

type MyMeal = { e: PlanEntry; family: boolean; r?: Recipe; eaten: boolean };

export function TodayScreen() {
  const ui = useUi();
  const store = useStore();
  const profile = store.profile;
  const pantry = store.pantry;
  const patchEntry = store.patchEntry;
  const famPatch = useFamily((s) => s.patchEntry);
  const completeTask = useFamily((s) => s.completeTask);
  const notice = useSession((s) => s.notice);
  const session = useSession();
  const recipes = useAllRecipes();
  const fam = useFamilyCtx();
  const { tablet } = useLayout();
  const now = useNow();
  const week = currentWeekStart();
  const day = dayIndexToday();
  const data = useWeekData(week);
  const scope = fam.active ? ui.scope : 'me';
  const targets = useMemo(() => targetsOf(profile), [profile]);
  const me = fam.diners[fam.myId];
  const firstName = profile.name?.trim() || session.user?.name?.split(' ')[0] || '';

  // persönliche Tagesbilanz: eigener Plan (Person „me“) + Familienplan (eigene Mitglieds-ID)
  const myDay = useMemo(() => {
    const a = personDay(data.personalPlan, day, { ...me, id: 'me' }, recipes, targets, data.extras.filter((x) => x.personId === fam.myId).map((x) => ({ ...x, personId: 'me' })));
    const b = data.familyPlan ? personDay(data.familyPlan, day, me, recipes, targets) : undefined;
    return { planned: b ? add(a.planned, b.planned) : a.planned, eaten: b ? add(a.eaten, b.eaten) : a.eaten, estimated: a.estimated || !!b?.estimated, meals: a.plannedMeals + (b?.plannedMeals ?? 0) };
  }, [data, day, me, recipes, targets, fam.myId]);

  const myMeals: MyMeal[] = useMemo(() => {
    const out: MyMeal[] = [];
    for (const e of data.personalPlan?.entries ?? []) if (e.day === day) out.push({ e, family: false, r: recipes[e.recipeId], eaten: !!e.eaten?.me });
    for (const e of data.familyPlan?.entries ?? []) if (e.day === day && (e.people ?? []).includes(fam.myId)) out.push({ e, family: true, r: recipes[e.recipeId], eaten: !!e.eaten?.[fam.myId] });
    const order: Slot[] = ['breakfast', 'lunch', 'snack', 'dinner'];
    return out.sort((a, b) => order.indexOf(a.e.slot) - order.indexOf(b.e.slot));
  }, [data, day, fam.myId, recipes]);

  const hasWeekPlan = !!(data.personalPlan?.entries.length || data.familyPlan?.entries.length);

  const toggleEaten = (x: MyMeal) => {
    const key = x.family ? fam.myId : 'me';
    const eaten = { ...(x.e.eaten ?? {}), [key]: !x.e.eaten?.[key] };
    if (x.family) famPatch(week, x.e.id, { eaten });
    else patchEntry(week, useStore.getState().weeks[week]?.accepted ? 'accepted' : 'draft', x.e.id, { eaten });
  };

  return (
    <ScrollView contentContainerStyle={{ padding: tablet ? S.xl : S.lg, gap: S.lg, maxWidth: 980, width: '100%', alignSelf: 'center', paddingBottom: 60 }} testID="today-screen">
      <Row style={{ justifyContent: 'space-between', flexWrap: 'nowrap', alignItems: 'flex-start' }}>
        <View style={{ gap: 4, flexShrink: 1 }}>
          <Text style={F.eyebrow} testID="today-date">
            {dayHeading(week, day, DAY_LONG)}
          </Text>
          <Text style={F.title} accessibilityRole="header" testID="today-greeting">
            {greeting(firstName, now.getHours())}
          </Text>
          <Claim variant="subtle" align="left" sub={false} />
        </View>
        <Pressable
          testID="today-avatar"
          accessibilityRole="button"
          accessibilityLabel="Profil öffnen"
          onPress={() => ui.setTab('profil')}
          style={({ pressed }) => [{ width: 48, height: 48, borderRadius: 24, backgroundColor: C.card, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: C.line }, pressed && { opacity: 0.75 }]}
        >
          <Text style={{ fontFamily: FONT[700], fontSize: 19, color: C.navy }}>{(firstName[0] ?? 'P').toUpperCase()}</Text>
        </Pressable>
      </Row>
      {fam.active && (
        <Segmented
          label="Ansicht"
          value={scope}
          onChange={ui.setScope}
          options={[
            { value: 'me', label: 'Persönlich' },
            { value: 'family', label: `Familie ${fam.family?.name ?? ''}`.trim() },
          ]}
        />
      )}
      <Invites />
      {notice && <Notice text={notice} />}
      <RecalcOffer />

      {scope === 'family' ? (
        <FamilyToday day={day} week={week} calendar={buildCalendar(data.calendarInput)} onComplete={(id) => completeTask(id, fam.myId)} />
      ) : !hasWeekPlan ? (
        <Welcome />
      ) : (
        <>
          <Glance meals={myMeals} week={week} day={day} />
          <EnjoyToday meals={myMeals} now={now} onToggle={toggleEaten} week={week} day={day} />
          {myDay.meals > 0 && <DayGoals planned={myDay.planned} eaten={myDay.eaten} estimated={myDay.estimated} targets={targets} day={day} pantry={pantry} me={me} />}
          <Prepared week={week} day={day} />
        </>
      )}
      <QuickBar />
    </ScrollView>
  );
}

// ───────────────────────── Dein Tag auf einen Blick ─────────────────────────

function Glance({ meals, week, day }: { meals: MyMeal[]; week: string; day: number }) {
  const ui = useUi();
  const store = useStore();
  const shop = useOpenPurchases(week);
  const plan = activePlan(store.weeks[week]);
  const mp = useMemo(() => mealPrepPlan(plan, store.recipes, store.profile), [plan, store.recipes, store.profile]);
  const today = shop.find((s) => s.day === day);
  const prepToday = mp.sessions.find((s) => s.cookDay === day);
  const cookMin = meals.filter((m) => !m.e.batchId && !m.eaten).reduce((a, m) => a + (m.r?.minutes ?? 0), 0);
  const stats: { testID: string; icon: IconName; value: string; label: string; onPress: () => void }[] = [];
  const openDay = () => {
    ui.setWeek(week);
    ui.setDay(day);
    ui.setTab('woche');
  };
  if (meals.length) stats.push({ testID: 'glance-meals', icon: 'restaurant-outline', value: String(meals.length), label: meals.length === 1 ? 'Mahlzeit' : 'Mahlzeiten', onPress: openDay });
  if (today?.count) stats.push({ testID: 'glance-shop', icon: 'bag-handle-outline', value: String(today.count), label: today.count === 1 ? 'Artikel' : 'Artikel', onPress: () => { ui.setWeek(week); ui.setTab('einkauf'); } });
  if (prepToday?.minutes) stats.push({ testID: 'glance-prep', icon: 'timer-outline', value: String(prepToday.minutes), label: 'Min. Meal Prep', onPress: () => ui.push({ name: 'prep' }) });
  else if (cookMin) stats.push({ testID: 'glance-cook', icon: 'timer-outline', value: String(cookMin), label: 'Min. kochen', onPress: openDay });
  if (!stats.length) return null;
  return (
    <View testID="today-glance" style={{ backgroundColor: C.navy, borderRadius: R.lg, paddingVertical: S.md, paddingHorizontal: S.lg, gap: S.sm }}>
      <Text style={[F.h3, { color: C.white }]}>Dein Tag auf einen Blick</Text>
      <View style={{ flexDirection: 'row' }}>
        {stats.slice(0, 3).map((s, i) => (
          <Pressable
            key={s.testID}
            testID={s.testID}
            accessibilityRole="button"
            accessibilityLabel={`${s.value} ${s.label} – öffnen`}
            onPress={s.onPress}
            style={({ pressed }) => [{ flex: 1, minWidth: 0, gap: 1, paddingVertical: 4, paddingLeft: i ? 12 : 0, borderLeftWidth: i ? 1 : 0, borderLeftColor: 'rgba(255,255,255,0.18)' }, pressed && { opacity: 0.75 }]}
          >
            <Row gap={6} style={{ flexWrap: 'nowrap' }}>
              <Ionicons name={s.icon} size={20} color={C.pink} />
              <Text style={[F.h2, F.num, { color: C.white, fontSize: 21, lineHeight: 26 }]} numberOfLines={1}>
                {s.value}
              </Text>
            </Row>
            <Text style={[F.tiny, { color: '#D5DEE8' }]} numberOfLines={1}>
              {s.label}
            </Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

// ───────────────────────── Heute genießen ─────────────────────────

function HeroPhoto({ r }: { r: Recipe }) {
  const uris = allPhotos(r);
  const fallback = (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: C.sandDeep }}>
      <FoodThumb recipe={{ ...r, photoUri: undefined, photoCandidates: undefined }} size={130} radius={65} />
    </View>
  );
  return (
    <View style={{ width: '100%', aspectRatio: 16 / 9, maxHeight: 260, backgroundColor: C.sandDeep }}>
      {uris.length ? <PhotoChain uris={uris} style={{ width: '100%', height: '100%' }} cover label={`Foto: ${r.title}`} fallback={fallback} /> : fallback}
    </View>
  );
}

function EnjoyToday({ meals, now, onToggle, week, day }: { meals: MyMeal[]; now: Date; onToggle: (m: MyMeal) => void; week: string; day: number }) {
  const ui = useUi();
  const rules = useRules();
  const [open, setOpen] = useState(false);
  const next = nextMeal(meals.filter((m) => m.r).map((m) => ({ ...m, slot: m.e.slot })), now.getHours() * 60 + now.getMinutes());
  const toPlan = () => {
    ui.setWeek(week);
    ui.setDay(day);
    ui.setTab('woche');
  };
  const r = next?.r;
  const protein = next && r ? entryIntake(next.e, r).nutr.protein : 0;
  const chk = r ? checkRecipe(r, rules) : undefined;
  return (
    <View style={{ gap: S.sm }} testID="today-enjoy">
      <Row style={{ justifyContent: 'space-between', flexWrap: 'nowrap' }}>
        <Text style={F.h2} accessibilityRole="header">
          Heute genießen
        </Text>
        <Pressable testID="today-to-plan" accessibilityRole="button" onPress={toPlan} hitSlop={8} style={{ flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 36 }}>
          <Text style={[F.small, { color: C.navy, fontFamily: FONT[700] }]}>Zum Plan</Text>
          <Ionicons name="chevron-forward" size={16} color={C.navy} />
        </Pressable>
      </Row>
      {next && r ? (
        <Pressable
          testID="today-next"
          accessibilityRole="button"
          accessibilityLabel={`Als Nächstes: ${SLOT_LABEL[next.e.slot]} – ${r.title} öffnen`}
          onPress={() => ui.push({ name: 'recipe', id: r.id, servings: next.e.servings })}
          style={({ pressed }) => [card, { overflow: 'hidden' }, pressed && { opacity: 0.9 }]}
        >
          <View>
            <HeroPhoto r={r} />
            <View style={{ position: 'absolute', top: S.md, left: S.md, paddingHorizontal: 10, paddingVertical: 4, borderRadius: R.pill, backgroundColor: C.pinkSoft }}>
              <Text style={[F.tiny, { color: C.ink, fontFamily: FONT[700] }]}>Als Nächstes</Text>
            </View>
          </View>
          <Row style={{ padding: S.md, paddingLeft: S.lg, flexWrap: 'nowrap' }} gap={S.md}>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={F.eyebrow}>
                {SLOT_LABEL[next.e.slot]}
                {next.family ? ' · Familie' : ''}
              </Text>
              <Text style={[F.h2, { fontSize: 21 }]} numberOfLines={2} testID="today-next-title">
                {r.title}
              </Text>
              <Row gap={6}>
                {r.minutes ? (
                  <Row gap={4}>
                    <Ionicons name="time-outline" size={15} color={C.muted} />
                    <Text style={[F.small, F.num]}>{r.minutes} Min.</Text>
                  </Row>
                ) : null}
                <Text style={[F.small, F.num]}>
                  {r.minutes ? '· ' : ''}
                  {recipeNutrition(r).provisional ? 'ca. ' : ''}
                  {fmtNum(protein)} g Protein
                </Text>
              </Row>
              {chk && chk.status !== 'ok' && (
                <View testID="today-next-check" style={{ alignSelf: 'flex-start', marginTop: 4, flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 3, borderRadius: R.pill, backgroundColor: chk.status === 'blocked' ? C.pinkDeep : C.warnBg }}>
                  <Ionicons name="warning" size={12} color={chk.status === 'blocked' ? C.white : C.warnInk} />
                  <Text style={{ fontSize: 12, fontFamily: FONT[700], color: chk.status === 'blocked' ? C.white : C.warnInk }}>{chk.status === 'blocked' ? 'Passt nicht zu deinen Verträglichkeiten' : 'Verträglichkeit prüfen'}</Text>
                </View>
              )}
            </View>
            <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: C.pink, alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons name="chevron-forward" size={22} color={C.ink} />
            </View>
          </Row>
        </Pressable>
      ) : (
        <Pressable testID="today-none" accessibilityRole="button" onPress={toPlan} style={({ pressed }) => [card, { padding: S.md, flexDirection: 'row', alignItems: 'center', gap: S.md }, pressed && { opacity: 0.8 }]}>
          <Ionicons name={meals.length ? 'checkmark-circle-outline' : 'calendar-outline'} size={22} color={C.navy} />
          <Text style={[F.body, { flex: 1 }]}>{meals.length ? 'Alles für heute genossen – schön!' : 'Für heute ist noch nichts geplant.'}</Text>
          <Text style={[F.small, { color: C.navy, fontFamily: FONT[700] }]}>{meals.length ? 'Plan' : 'Tag planen'}</Text>
        </Pressable>
      )}
      {meals.length > 0 && (
        <View style={[card, { paddingHorizontal: S.md }]}>
          <Pressable testID="today-all-toggle" accessibilityRole="button" aria-expanded={open} onPress={() => setOpen(!open)} style={{ flexDirection: 'row', alignItems: 'center', gap: S.md, minHeight: 50 }}>
            <Ionicons name="layers-outline" size={20} color={C.navy} />
            <Text style={[F.body, { flex: 1, fontFamily: FONT[600] }]} numberOfLines={1}>
              Alle heutigen Mahlzeiten
            </Text>
            <Text style={[F.tiny, F.num]} accessibilityLabel={`${meals.filter((m) => m.eaten).length} von ${meals.length} gegessen`}>
              {meals.filter((m) => m.eaten).length}/{meals.length}
            </Text>
            <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={18} color={C.navy} />
          </Pressable>
          {open && (
            <View testID="today-meals" style={{ paddingBottom: S.sm }}>
              {meals.map((m) => (
                <Row key={m.e.id} gap={S.md} style={{ flexWrap: 'nowrap', minHeight: 52, borderTopWidth: 1, borderTopColor: C.line }}>
                  <Ionicons name={SLOT_ICON[m.e.slot]} size={18} color={C.muted} />
                  <Pressable accessibilityRole="button" onPress={() => m.r && ui.push({ name: 'recipe', id: m.r.id, servings: m.e.servings })} style={{ flex: 1, paddingVertical: 6 }}>
                    <Text style={F.tiny}>
                      {SLOT_LABEL[m.e.slot]}
                      {m.family ? ' · Familie' : ''}
                    </Text>
                    <Text style={[F.small, { color: C.navy, fontFamily: FONT[600] }, m.eaten && { textDecorationLine: 'line-through', color: C.muted }]} numberOfLines={1}>
                      {m.r?.title ?? 'Rezept fehlt'}
                    </Text>
                  </Pressable>
                  <Chip label={m.eaten ? 'gegessen' : 'gegessen?'} selected={m.eaten} onPress={() => onToggle(m)} testID={`eaten-${m.e.slot}`} />
                </Row>
              ))}
              <Text style={[F.tiny, { paddingTop: 4 }]}>Abhaken, was du gegessen hast – geplant und gegessen bleiben getrennt.</Text>
            </View>
          )}
        </View>
      )}
    </View>
  );
}

// ───────────────────────── Deine Tagesziele ─────────────────────────

type N = ReturnType<typeof add>;

function DayGoals({ planned, eaten, estimated, targets, day, pantry, me }: { planned: N; eaten: N; estimated: boolean; targets: ReturnType<typeof targetsOf>; day: number; pantry: ReturnType<typeof useStore.getState>['pantry']; me: ReturnType<typeof useFamilyCtx>['diners'][string] }) {
  const profile = useStore((s) => s.profile);
  const recipes = useAllRecipes();
  const data = useWeekData(currentWeekStart());
  const [open, setOpen] = useState(false);
  const rings = [
    { k: 'protein', label: 'Protein', v: planned.protein, goal: targets.protein ?? 0, color: C.navy },
    { k: 'veg', label: 'Gemüse', v: planned.veg, goal: profile.vegGoalG, color: C.sage },
    { k: 'fruit', label: 'Obst', v: planned.fruit, goal: profile.fruitGoalG, color: C.pink },
  ].filter((x) => x.goal > 0);
  const gap = targets.protein ? Math.round(targets.protein - planned.protein) : 0;
  const suggestions = useMemo(() => (open && gap >= 3 ? suggestForGap(gap, day, data.personalPlan, { ...me, id: 'me' }, recipes, pantry).slice(0, 3) : []), [open, gap, day, data.personalPlan, me, recipes, pantry]);
  const ate = eaten.protein > 0 || eaten.veg > 0 || eaten.fruit > 0;
  return (
    <View testID="today-balance" style={[card, { padding: S.md, gap: S.sm }]}>
      <Pressable testID="today-goals-toggle" accessibilityRole="button" aria-expanded={open} onPress={() => setOpen(!open)} style={{ gap: S.md }}>
        <Row style={{ justifyContent: 'space-between', flexWrap: 'nowrap' }}>
          <View style={{ flexShrink: 1 }}>
            <Text style={F.h3}>Deine Tagesziele</Text>
            <Text style={F.tiny} testID="today-goals-kind">
              Geplant{estimated ? ', teils geschätzt' : ''}
              {ate ? ` · gegessen: ${fmtNum(eaten.protein)} g Protein` : ''}
            </Text>
          </View>
          <Ionicons name={open ? 'chevron-up' : 'chevron-forward'} size={18} color={C.navy} />
        </Row>
        <View style={{ flexDirection: 'row', justifyContent: 'space-around' }}>
          {rings.map((x) => {
            const pct = x.goal ? (x.v / x.goal) * 100 : 0;
            return (
              <View key={x.k} style={{ alignItems: 'center', gap: 2, flex: 1 }} testID={`today-ring-${x.k}`}>
                <Ring pct={pct} size={78} stroke={7} color={x.color} label={`${Math.round(pct)} %`} sub="" />
                <Text style={[F.small, { color: C.navy, fontFamily: FONT[700] }]}>{x.label}</Text>
                <Text style={[F.tiny, F.num]}>
                  {fmtNum(x.v)} / {fmtNum(x.goal)} g
                </Text>
              </View>
            );
          })}
        </View>
      </Pressable>
      {open && (
        <View testID="today-goals-detail" style={{ gap: S.sm, borderTopWidth: 1, borderTopColor: C.line, paddingTop: S.md }}>
          {targets.protein ? <Meter label="Protein" value={planned.protein} goal={targets.protein} unit="g" planned provisional={estimated} compact /> : null}
          {targets.kcal ? <Meter label="Energie" value={planned.kcal} goal={targets.kcal} unit="kcal" planned compact /> : null}
          <Meter label="Ballaststoffe" value={planned.fiber} goal={profile.fiberGoalG} unit="g" planned compact />
          <Text style={[F.tiny, F.num]}>
            Gegessen bisher: {fmtNum(eaten.protein)} g Protein · {fmtNum(eaten.kcal)} kcal · {fmtNum(eaten.veg)} g Gemüse · {fmtNum(eaten.fruit)} g Obst
          </Text>
          {suggestions.length > 0 && (
            <View style={{ gap: 4 }}>
              <Text style={[F.small, { color: C.navy, fontFamily: FONT[700] }]}>Für {gap} g mehr Protein</Text>
              {suggestions.map((s, i) => (
                <Text key={i} style={F.small}>
                  • {s.text}
                </Text>
              ))}
            </View>
          )}
        </View>
      )}
    </View>
  );
}

// ───────────────────────── Gut vorbereitet ─────────────────────────

interface PrepRow {
  testID: string;
  icon: IconName;
  title: string;
  sub: string;
  tone: 'pink' | 'coast';
  onPress: () => void;
}

function Prepared({ week, day }: { week: string; day: number }) {
  const ui = useUi();
  const store = useStore();
  const recipes = useAllRecipes();
  const famEvents = useFamily((s) => s.events);
  const data = useWeekData(week);
  const shop = useOpenPurchases(week);
  const nextWeek = weekStartOf(addDays(week, 7));
  const plan = activePlan(store.weeks[week]);
  const nextPlan = activePlan(store.weeks[nextWeek]);
  const mp = useMemo(() => mealPrepPlan(plan, store.recipes, store.profile), [plan, store.recipes, store.profile]);
  const mpNext = useMemo(() => mealPrepPlan(nextPlan, store.recipes, store.profile), [nextPlan, store.recipes, store.profile]);
  const advice = useMemo(() => sportAdvice(day, data.sports.map((s) => ({ ...s, personId: 'me' })), store.profile, { id: 'me' } as never, Object.values(recipes)), [day, data.sports, store.profile, recipes]);

  const rows: PrepRow[] = [];
  // Meal Prep heute → hervorgehobene Karte
  // Sonntag: das Meal Prep für die kommende Woche steht im Plan der nächsten Woche (Tag -1)
  const prepToday = mp.sessions.find((s) => s.cookDay === day) ?? (day === 6 ? mpNext.sessions.find((s) => s.cookDay < 0) : undefined);
  // Einkauf: heute, sonst morgen
  const shopToday = shop.find((s) => s.day === day && s.count > 0);
  const shopTomorrow = !shopToday ? shop.find((s) => s.day === day + 1 && s.count > 0) : undefined;
  const sh = shopToday ?? shopTomorrow;
  if (sh) {
    const forPrep = sh.prep.length ? `für das Meal Prep am ${sh.prep.map((d) => (d >= 7 ? DAY_LONG[d - 7] : d < 0 ? 'Sonntag' : DAY_LONG[d])).join(' und ')}` : sh.day === day ? 'für die nächsten Tage' : 'für die nächsten Tage';
    rows.push({ testID: 'prep-shop', icon: 'cart-outline', title: shopToday ? 'Heute einkaufen' : 'Morgen einkaufen', sub: `${sh.count} Artikel · ${forPrep}`, tone: 'pink', onPress: () => { ui.setWeek(week); ui.setTab('einkauf'); } });
  }
  // nächstes Meal Prep (nicht heute)
  if (!prepToday) {
    const upcoming = mp.sessions.filter((s) => s.cookDay > day).map((s) => ({ s, inD: s.cookDay - day }));
    // Sonntag vor der nächsten Woche (cookDay -1) zählt als heute + (7 - day - 1)
    if (day < 6) for (const s of mpNext.sessions) if (s.cookDay < 0) upcoming.push({ s, inD: 6 - day });
    const nx = upcoming.sort((a, b) => a.inD - b.inD)[0];
    if (nx && nx.inD <= 6) {
      const dayName = nx.s.cookDay < 0 ? 'Sonntag' : DAY_LONG[nx.s.cookDay];
      rows.push({
        testID: 'prep-mealprep',
        icon: 'flame-outline',
        title: 'Dein nächstes Meal Prep',
        sub: [nx.inD === 1 ? 'Morgen' : dayName, `${nx.s.tasks.length} ${nx.s.tasks.length === 1 ? 'Rezept' : 'Rezepte'}`, nx.s.minutes ? `ca. ${nx.s.minutes} Min.` : ''].filter(Boolean).join(' · '),
        tone: 'coast',
        onPress: () => ui.push({ name: 'prep' }),
      });
    }
  }
  // nächstes Ereignis in den kommenden 7 Tagen
  const evs = [week, nextWeek]
    .flatMap((w, wi) => data.events.flatMap((ev) => occurrencesInWeek(ev, w).map((o) => ({ ev, inD: o.day + wi * 7 - day }))))
    .filter((x) => x.inD >= 0 && x.inD <= 7)
    .sort((a, b) => a.inD - b.inD);
  if (evs[0]) {
    const { ev, inD: d } = evs[0];
    const n = ev.recipes.length;
    rows.push({
      testID: 'prep-event',
      icon: 'gift-outline',
      title: ev.title,
      sub: `${inDays(d)} · ${n ? `${n} ${n === 1 ? 'Rezept' : 'Rezepte'} geplant` : 'noch keine Rezepte geplant'}`,
      tone: 'pink',
      onPress: () => ui.open({ type: 'event', eventId: ev.id, scope: famEvents[ev.id] ? 'family' : 'me' }),
    });
  }
  // Training heute
  if (advice.training) {
    const tip = advice.post?.text ?? advice.pre?.text;
    rows.push({ testID: 'prep-sport', icon: 'barbell-outline', title: 'Training heute', sub: tip ? tip : `Protein je Mahlzeit ca. ${advice.proteinPerMeal} g`, tone: 'coast', onPress: () => ui.push({ name: 'sport' }) });
  }

  return (
    <View style={{ gap: S.sm }} testID="today-prepared">
      <Row style={{ justifyContent: 'space-between', flexWrap: 'nowrap' }}>
        <Text style={F.h2} accessibilityRole="header">
          Gut vorbereitet
        </Text>
        <Pressable testID="open-prep" accessibilityRole="button" onPress={() => ui.push({ name: 'prep' })} hitSlop={8} style={{ flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 36 }}>
          <Text style={[F.small, { color: C.navy, fontFamily: FONT[700] }]}>Vorbereitung</Text>
          <Ionicons name="chevron-forward" size={16} color={C.navy} />
        </Pressable>
      </Row>
      {prepToday && (
        <View testID="prep-today" style={[card, { padding: S.md, gap: S.sm }]}>
          <Row gap={S.md} style={{ flexWrap: 'nowrap' }}>
            <View style={{ width: 44, height: 44, borderRadius: R.sm, backgroundColor: C.pinkSoft, alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons name="flame-outline" size={22} color={C.navy} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={F.h3}>Heute ist Meal Prep</Text>
              <Text style={F.tiny}>
                {prepToday.tasks.length} {prepToday.tasks.length === 1 ? 'Rezept' : 'Rezepte'} · {prepToday.minutesText}
              </Text>
            </View>
          </Row>
          <Text style={F.small} numberOfLines={2}>
            {prepToday.tasks.map((t) => t.recipe.title).join(' · ')}
          </Text>
          <Button testID="prep-start" icon="play-outline" label="Meal Prep starten" kind="accent" onPress={() => ui.push({ name: 'prep' })} />
        </View>
      )}
      {rows.length > 0 && (
        <View style={{ gap: S.sm }}>
          {rows.map((r) => (
            <Pressable key={r.testID} testID={r.testID} accessibilityRole="button" onPress={r.onPress} style={({ pressed }) => [card, { flexDirection: 'row', alignItems: 'center', gap: S.md, padding: S.sm, paddingRight: S.md }, pressed && { opacity: 0.8 }]}>
              <View style={{ width: 44, height: 44, borderRadius: R.sm, backgroundColor: r.tone === 'pink' ? C.pinkSoft : C.coast, alignItems: 'center', justifyContent: 'center' }}>
                <Ionicons name={r.icon} size={21} color={C.navy} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={F.h3} numberOfLines={1}>
                  {r.title}
                </Text>
                <Text style={F.tiny} numberOfLines={2}>
                  {r.sub}
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={C.navy} />
            </Pressable>
          ))}
        </View>
      )}
      {!prepToday && !rows.length && <Text style={F.small}>Gerade steht nichts an – genieß den Tag.</Text>}
    </View>
  );
}

// ───────────────────────── Leere Startseite ─────────────────────────

function InspoCard({ testID, icon, label, recipe, onPress }: { testID: string; icon: IconName; label: string; recipe?: Recipe; onPress: () => void }) {
  return (
    <Pressable testID={testID} accessibilityRole="button" onPress={onPress} style={({ pressed }) => [card, { flex: 1, overflow: 'hidden' }, pressed && { opacity: 0.85 }]}>
      <View style={{ width: '100%', aspectRatio: 4 / 3, maxHeight: 200, backgroundColor: C.sandDeep, alignItems: 'center', justifyContent: 'center' }}>
        {recipe && allPhotos(recipe).length ? (
          <PhotoChain uris={allPhotos(recipe)} style={{ width: '100%', height: '100%' }} cover label={`Foto: ${recipe.title}`} fallback={<Ionicons name={icon} size={36} color={C.navy} />} />
        ) : (
          <Ionicons name={icon} size={36} color={C.navy} />
        )}
      </View>
      <Row gap={6} style={{ padding: S.md, flexWrap: 'nowrap' }}>
        <Ionicons name={icon} size={18} color={C.navy} />
        <Text style={[F.small, { color: C.navy, fontFamily: FONT[700], textDecorationLine: 'underline' }]}>{label}</Text>
      </Row>
    </Pressable>
  );
}

function Welcome() {
  const ui = useUi();
  const store = useStore();
  const recipes = Object.values(store.recipes);
  const week = currentWeekStart();
  const withPhoto = (f: (r: Recipe) => boolean) => recipes.find((r) => f(r) && allPhotos(r).length > 0);
  const plan = () => {
    if (!recipes.length) return ui.open({ type: 'generator' });
    store.ensureWeek(week);
    store.proposeWeek(week);
    ui.setWeek(week);
    ui.setView('draft');
    ui.setTab('woche');
    ui.showToast('Dein Wochenentwurf ist bereit – passe an, was du magst');
  };
  const browse = (q: Partial<ReturnType<typeof useUi.getState>['recipeQuery']>) => {
    ui.setRecipeQuery(q);
    ui.setTab('rezepte');
  };
  return (
    <View style={{ gap: S.lg }} testID="today-welcome">
      <View style={[card, { overflow: 'hidden' }]}>
        <BrandImage />
        <View style={{ padding: S.lg, gap: S.sm }}>
          <Text style={[F.h2, { fontSize: 23, lineHeight: 29 }]}>Mehr Zeit für die schönen Dinge.</Text>
          <Text style={F.small}>Plane deine Lieblingsgerichte und mach dir deinen Alltag ein bisschen leichter.</Text>
          <Button testID="today-plan-week" icon="calendar-outline" label="Meine Woche planen" kind="accent" onPress={plan} style={{ marginTop: S.sm }} />
          <Pressable testID="today-discover" accessibilityRole="button" onPress={() => browse({ view: 'all', cat: 'all' })} style={{ alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 40 }}>
            <Ionicons name="book-outline" size={18} color={C.navy} />
            <Text style={[F.small, { color: C.navy, fontFamily: FONT[700], textDecorationLine: 'underline' }]}>Rezepte entdecken</Text>
          </Pressable>
        </View>
      </View>
      <View style={{ gap: S.sm }}>
        <Text style={F.h2}>Lass dich inspirieren</Text>
        <View style={{ flexDirection: 'row', gap: S.md }}>
          <InspoCard testID="inspo-mealprep" icon="flame-outline" label="Meal Prep" recipe={withPhoto(mealPrepOk)} onPress={() => browse({ view: 'all', cat: 'all', filters: ['mealPrep'] })} />
          <InspoCard testID="inspo-moments" icon="sparkles-outline" label="Genussmomente" recipe={withPhoto((r) => !!(r.moments?.occasions.length || r.moments?.types.length))} onPress={() => browse({ view: 'moments' })} />
        </View>
      </View>
    </View>
  );
}

// ───────────────────────── Schnellzugriff ─────────────────────────

function QuickBar() {
  const ui = useUi();
  const [inspo, setInspo] = useState(false);
  const items: { testID: string; icon: IconName; label: string; onPress: () => void }[] = [
    { testID: 'open-calendar', icon: 'calendar-number-outline', label: 'Kalender', onPress: () => ui.push({ name: 'calendar' }) },
    { testID: 'open-events', icon: 'gift-outline', label: 'Events', onPress: () => ui.push({ name: 'events' }) },
    { testID: 'open-sport', icon: 'barbell-outline', label: 'Sport', onPress: () => ui.push({ name: 'sport' }) },
    { testID: 'open-inspiration', icon: 'sparkles-outline', label: 'Inspiration', onPress: () => setInspo(true) },
  ];
  const go = (fn: () => void) => {
    setInspo(false);
    setTimeout(fn, 350);
  };
  return (
    <View testID="today-quick" style={[card, { flexDirection: 'row', paddingVertical: S.sm }]}>
      {items.map((it) => (
        <Pressable key={it.testID} testID={it.testID} accessibilityRole="button" accessibilityLabel={it.label} onPress={it.onPress} style={({ pressed }) => [{ flex: 1, alignItems: 'center', gap: 4, paddingVertical: 6 }, pressed && { opacity: 0.7 }]}>
          <View style={{ width: 42, height: 42, borderRadius: 21, backgroundColor: C.coast, alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name={it.icon} size={20} color={C.navy} />
          </View>
          <Text style={[F.tiny, { color: C.navy, fontFamily: FONT[600] }]}>{it.label}</Text>
        </Pressable>
      ))}
      {inspo && (
        <Sheet visible title="Inspiration" onClose={() => setInspo(false)} testID="inspiration-sheet">
          <View style={{ gap: 2 }}>
            {[
              { testID: 'inspo-generate', icon: 'sparkles-outline' as IconName, label: 'Rezepte erzeugen', sub: 'Passend zu deinem Profil – gespeichert erst nach Bestätigung', fn: () => ui.open({ type: 'generator' }) },
              { testID: 'inspo-fit', icon: 'thumbs-up-outline' as IconName, label: 'Rezeptvorschläge für dich', sub: 'Rezepte, die zu deinen Zielen und Verträglichkeiten passen', fn: () => { ui.setRecipeQuery({ view: 'all', cat: 'all', fit: true }); ui.setTab('rezepte'); } },
              { testID: 'inspo-moments-sheet', icon: 'heart-outline' as IconName, label: 'Genussmomente', sub: 'Für Anlässe, Feiern und besondere Tage', fn: () => { ui.setRecipeQuery({ view: 'moments' }); ui.setTab('rezepte'); } },
              { testID: 'inspo-prep', icon: 'timer-outline' as IconName, label: 'Vorbereitung', sub: 'Meal Prep, Einkäufe und Aufgaben der Woche', fn: () => ui.push({ name: 'prep' }) },
            ].map((o) => (
              <Pressable key={o.testID} testID={o.testID} accessibilityRole="button" onPress={() => go(o.fn)} style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: S.md, minHeight: 58, paddingVertical: 6 }, pressed && { opacity: 0.7 }]}>
                <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: C.coast, alignItems: 'center', justifyContent: 'center' }}>
                  <Ionicons name={o.icon} size={19} color={C.navy} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[F.body, { fontFamily: FONT[600] }]}>{o.label}</Text>
                  <Text style={F.tiny}>{o.sub}</Text>
                </View>
                <Ionicons name="chevron-forward" size={18} color={C.muted} />
              </Pressable>
            ))}
          </View>
        </Sheet>
      )}
    </View>
  );
}

function FamilyToday({ day, calendar, onComplete }: { day: number; week: string; calendar: ReturnType<typeof buildCalendar>; onComplete: (id: string) => void }) {
  const fam = useFamilyCtx();
  const tasks = useFamily((s) => s.tasks);
  const recipes = useAllRecipes();
  const ui = useUi();
  const today = calendar.filter((i) => i.day === day);
  const open = Object.values(tasks).filter((t) => !t.done || t.day === day);
  return (
    <>
      <Card testID="family-today">
        <SectionTitle title={`Familie heute · ${DAY_LONG[day]}`} right={<Button small kind="soft" label="Familienplan" onPress={() => ui.setTab('woche')} />} />
        {today.length === 0 && <Text style={F.small}>Für heute ist noch nichts eingetragen.</Text>}
        {today.map((i) => (
          <Row key={i.id} gap={S.md} style={{ flexWrap: 'nowrap', alignItems: 'flex-start' }}>
            <View style={{ width: 22, paddingTop: 1, alignItems: 'center' }}>
              <CalIcon kind={i.kind} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[F.body, { fontFamily: FONT[700], textDecorationLine: i.done ? 'line-through' : 'none' }]}>{i.title}</Text>
              {i.subtitle ? <Text style={F.tiny}>{i.subtitle}</Text> : null}
            </View>
          </Row>
        ))}
      </Card>
      <Card testID="family-tasks">
        <SectionTitle title="Aufgaben" sub="Wer kocht, wer kauft ein, wer packt die Brotdose?" right={<Button small kind="soft" label="Familie" onPress={() => ui.setTab('familie')} />} />
        {open.length === 0 && <Text style={F.small}>Keine offenen Aufgaben.</Text>}
        {open.map((t) => (
          <Pressable key={t.id} accessibilityRole="checkbox" aria-checked={t.done} onPress={() => fam.can('completeTask') && onComplete(t.id)} style={{ flexDirection: 'row', gap: 10, alignItems: 'center', minHeight: 44 }}>
            <Ionicons name={t.done ? 'checkbox' : 'square-outline'} size={24} color={C.navy} />
            <View style={{ flex: 1 }}>
              <Text style={[F.body, { textDecorationLine: t.done ? 'line-through' : 'none' }]}>{t.title}</Text>
              <Text style={F.tiny}>
                {t.day !== undefined ? DAY_LONG[t.day] : 'ohne Termin'}
                {t.assignee ? ` · ${fam.names[t.assignee] ?? 'zugewiesen'}` : ' · noch niemand zuständig'}
                {t.done && t.doneBy ? ` · erledigt von ${fam.names[t.doneBy] ?? ''}` : ''}
              </Text>
            </View>
          </Pressable>
        ))}
      </Card>
      {Object.keys(recipes).length > 0 && <Text style={F.tiny}>Tipp: Im Wochenplan „Für die gesamte Familie“ wählen, um gemeinsame Gerichte mit individuellen Portionen zu planen.</Text>}
    </>
  );
}

