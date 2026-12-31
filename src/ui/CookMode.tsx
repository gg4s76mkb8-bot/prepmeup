/**
 * Geführter Kochmodus „Jetzt kochen“ – Vollbild ohne Navigation, immer nur ein Schritt.
 * Zutaten mit Mengen je Schritt (Portionen, Alternativen, Gruppen), Timer (parallel, mit Zeitstempel),
 * Bildschirm bleibt an, Fortschritt bleibt gespeichert, zum Schluss „Als gegessen eintragen“.
 */
import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Platform, Pressable, ScrollView, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { applyAlternatives } from '../domain/alternatives';
import { isCake } from '../domain/cake';
import { CookItem, CookStep, CookTimer, cookSteps, fmtClock, fmtMinutes, pauseTimer, remainingOf, resetTimer, resumable, setTimerMinutes, startTimer, tickTimer, timerFrom } from '../domain/cooking';
import { uid, ymd } from '../domain/dates';
import { recipeEntry, recipeUnit } from '../domain/diary';
import { scaleIngredients } from '../domain/nutrition';
import { BatchFactor, isBatch, scaleBatch } from '../domain/quantity';
import { SLOTS, SLOT_LABEL, Slot } from '../domain/types';
import { fmtNum } from '../domain/units';
import { useCooking } from '../store/cooking';
import { useStore } from '../store/store';
import { Button, Chip, Row, Stepper } from './components';
import { slotByTime } from './diary/Diary';
import { useAllRecipes } from './people';
import { AwakeState, useScreenAwake } from './screenAwake';
import { C, F, FONT, R, S } from './theme';
import { primeTimerSound, timerSignal } from './timerSignal';
import { useUi } from './uiStore';

export function CookMode() {
  const launch = useUi((s) => s.cook);
  const ui = useUi();
  const all = useAllRecipes();
  const r = launch ? all[launch.recipeId] : undefined;
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const wide = width >= 900 || (width > height && width >= 700);
  const big = width >= 700;

  // angezeigte Fassung: gewählte Menge, Alternativen (bei eigenen Rezepten bereits im Rezept gespeichert)
  const shown = useMemo(() => (r && launch?.picks?.length ? applyAlternatives(r, launch.picks) : r), [r, launch?.picks]);
  const ings = useMemo(() => {
    if (!shown || !r || !launch) return [];
    if (isCake(r)) return shown.ingredients;
    if (isBatch(r)) return scaleBatch(shown.ingredients, (launch.factor ?? 1) as BatchFactor);
    return scaleIngredients(shown, launch.servings);
  }, [shown, r, launch]);
  const steps = useMemo(() => (r && shown ? cookSteps(r, ings, shown.steps) : []), [r, shown, ings]);
  const total = steps.length;

  const session = useCooking((s) => (r ? s.sessions[r.id] : undefined));
  const begin = useCooking((s) => s.begin);
  const goto = useCooking((s) => s.goto);
  const setTimers = useCooking((s) => s.setTimers);
  const clear = useCooking((s) => s.clear);
  const started = useRef(false);
  useEffect(() => {
    if (!r || !launch || started.current) return;
    started.current = true;
    if (launch.fresh || !resumable(useCooking.getState().sessions[r.id], total, Date.now())) begin({ recipeId: r.id, servings: launch.servings, factor: launch.factor, total });
  }, [r, launch, total, begin]);

  const awake = useScreenAwake(!!launch);
  const [now, setNow] = useState(Date.now());
  const timers = session?.timers ?? [];
  const anyRunning = timers.some((t) => t.state === 'running');
  useEffect(() => {
    if (!anyRunning) return;
    const h = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(h);
  }, [anyRunning]);
  // abgelaufene Timer: markieren und Signal geben (auch nach App-Wechsel – Restzeit kommt aus dem Endzeitpunkt)
  useEffect(() => {
    if (!r || !timers.some((t) => t.state === 'running' && t.endsAt !== undefined && t.endsAt <= now)) return;
    setTimers(r.id, (ts) => ts.map((t) => tickTimer(t, now)));
    timerSignal();
  }, [now, timers, r, setTimers]);
  useEffect(() => {
    const onVisible = () => setNow(Date.now());
    if (Platform.OS === 'web' && typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', onVisible);
      return () => document.removeEventListener('visibilitychange', onVisible);
    }
  }, []);

  const step = Math.min(session?.step ?? 0, total);
  const finished = total > 0 && step >= total;
  const [listOpen, setListOpen] = useState(false);
  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const go = (to: number) => {
    if (!r) return;
    goto(r.id, to);
    setListOpen(false);
    scroll.current?.scrollTo({ y: 0, animated: false });
  };
  // Pfeiltasten (Tablet mit Tastatur, Browser)
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement | null)?.tagName === 'INPUT' || (e.target as HTMLElement | null)?.tagName === 'TEXTAREA') return;
      if (e.key === 'ArrowRight' && step < total) go(step + 1);
      if (e.key === 'ArrowLeft' && step > 0) go(step - 1);
      if (e.key === 'Escape') close();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const close = () => {
    ui.stopCooking();
    if (!finished && session && (step > 0 || timers.length)) ui.showToast('Kochfortschritt gespeichert');
  };
  if (!launch) return null;
  if (!r || !total) {
    return (
      <View testID="cook-mode" style={{ flex: 1, backgroundColor: C.sand, alignItems: 'center', justifyContent: 'center', padding: S.xl, gap: S.md }}>
        <Text style={F.h2}>Dieses Rezept hat noch keine Zubereitungsschritte.</Text>
        <Button testID="cook-close" label="Zurück zum Rezept" onPress={() => ui.stopCooking()} />
      </View>
    );
  }
  const cur: CookStep | undefined = finished ? undefined : steps[step];
  const done = new Set(session?.done ?? []);
  const elsewhere = timers.filter((t) => t.step !== step && t.state !== 'idle');

  return (
    <View testID="cook-mode" style={{ flex: 1, backgroundColor: C.sand, paddingTop: insets.top, paddingLeft: insets.left, paddingRight: insets.right }}>
      {/* Kopf: Rezeptname, Schließen, Schrittanzeige, Fortschritt */}
      <View style={{ paddingHorizontal: big ? S.xl : S.lg, paddingTop: S.md, gap: S.sm, maxWidth: 1100, width: '100%', alignSelf: 'center' }}>
        <Row gap={S.sm} style={{ flexWrap: 'nowrap', alignItems: 'center' }}>
          <Text testID="cook-recipe" numberOfLines={1} style={[F.small, { flex: 1, fontFamily: FONT[600], color: C.muted }]}>
            {r.title}
          </Text>
          <Pressable testID="cook-close" accessibilityRole="button" accessibilityLabel="Kochmodus schließen – Fortschritt bleibt gespeichert" onPress={close} hitSlop={10} style={({ pressed }) => ({ width: 44, height: 44, borderRadius: 22, backgroundColor: C.coast, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.7 : 1 })}>
            <Ionicons name="close" size={24} color={C.navy} />
          </Pressable>
        </Row>
        <Pressable testID="cook-counter" accessibilityRole="button" accessibilityLabel={finished ? 'Alle Schritte erledigt – Schrittliste öffnen' : `Schritt ${step + 1} von ${total} – Schrittliste öffnen`} onPress={() => setListOpen(!listOpen)} style={{ alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 32 }}>
          <Text style={[F.body, F.num, { fontFamily: FONT[700] }]}>{finished ? `${total} von ${total} Schritten` : `Schritt ${step + 1} von ${total}`}</Text>
          <Ionicons name={listOpen ? 'chevron-up' : 'chevron-down'} size={16} color={C.navy} />
        </Pressable>
        <View testID="cook-progress" style={{ flexDirection: 'row', gap: 4, alignItems: 'center' }}>
          {steps.map((s) => {
            const isCur = s.index === step;
            const isDone = done.has(s.index) || finished;
            return (
              <Pressable
                key={s.index}
                testID={`cook-seg-${s.index}`}
                accessibilityRole="button"
                accessibilityLabel={`Zu Schritt ${s.index + 1}: ${s.title}${isDone ? ' (erledigt)' : ''}`}
                accessibilityState={{ selected: isCur }}
                onPress={() => go(s.index)}
                hitSlop={{ top: 12, bottom: 12 }}
                style={{ flex: 1, height: isCur ? 8 : 5, borderRadius: 4, backgroundColor: isDone || isCur ? C.pink : C.sandDeep, opacity: isDone && !isCur ? 0.55 : 1 }}
              />
            );
          })}
        </View>
        {/* laufende Timer aus anderen Schritten */}
        {elsewhere.length > 0 && (
          <Row gap={6} testID="cook-running">
            {elsewhere.map((t) => (
              <Pressable key={t.id} testID={`cook-running-${t.id}`} accessibilityRole="button" accessibilityLabel={`${t.label}, Schritt ${t.step + 1}: ${t.state === 'done' ? 'abgelaufen' : fmtClock(remainingOf(t, now))}`} onPress={() => go(t.step)} style={{ flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 12, minHeight: 34, borderRadius: R.pill, backgroundColor: t.state === 'done' ? C.pink : C.card, borderWidth: 1, borderColor: t.state === 'done' ? C.pink : C.line }}>
                <Ionicons name={t.state === 'done' ? 'alarm' : 'timer-outline'} size={15} color={C.navy} />
                <Text style={[F.small, F.num, { color: C.navy, fontFamily: FONT[600] }]}>
                  {t.label} · {t.state === 'done' ? 'fertig' : fmtClock(remainingOf(t, now))}
                  {t.state === 'paused' ? ' (Pause)' : ''}
                </Text>
              </Pressable>
            ))}
          </Row>
        )}
      </View>

      {listOpen ? (
        <ScrollView testID="cook-step-list" contentContainerStyle={{ padding: big ? S.xl : S.lg, gap: 2, maxWidth: 900, width: '100%', alignSelf: 'center' }}>
          {steps.map((s) => (
            <Pressable key={s.index} testID={`cook-list-${s.index}`} accessibilityRole="button" onPress={() => go(s.index)} style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: S.md, minHeight: 56, paddingHorizontal: S.md, borderRadius: R.md, backgroundColor: s.index === step ? C.card : pressed ? C.sandDeep : 'transparent' })}>
              <View style={{ width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center', backgroundColor: done.has(s.index) ? C.pink : 'transparent', borderWidth: done.has(s.index) ? 0 : 1.5, borderColor: C.line }}>
                {done.has(s.index) ? <Ionicons name="checkmark" size={17} color={C.ink} /> : <Text style={[F.small, { color: C.navy, fontFamily: FONT[700] }]}>{s.index + 1}</Text>}
              </View>
              <Text style={[F.body, { flex: 1, fontFamily: s.index === step ? FONT[700] : FONT[500] }]}>{s.title}</Text>
            </Pressable>
          ))}
        </ScrollView>
      ) : finished ? (
        <Finish recipeId={r.id} servings={launch.servings} onBack={() => go(total - 1)} onDone={() => { clear(r.id); ui.stopCooking(); }} big={big} />
      ) : (
        <ScrollView ref={scroll} testID="cook-body" contentContainerStyle={{ paddingHorizontal: big ? S.xl : S.lg, paddingTop: S.xl, paddingBottom: S.xl, gap: S.xl, maxWidth: 1100, width: '100%', alignSelf: 'center', flexDirection: wide ? 'row' : 'column', alignItems: 'flex-start' }}>
          <View style={{ gap: S.md, flex: wide ? 1.25 : undefined, width: wide ? undefined : '100%' }}>
            <Text testID="cook-step-title" accessibilityRole="header" style={{ fontFamily: FONT[700], fontSize: big ? 36 : 29, lineHeight: big ? 42 : 35, color: C.navy, letterSpacing: -0.4 }}>
              {cur!.title}
            </Text>
            <Text testID="cook-step-text" style={{ fontFamily: FONT[400], fontSize: big ? 24 : 21, lineHeight: big ? 36 : 31, color: C.ink }}>
              {cur!.text}
            </Text>
            <AwakeHint state={awake} />
          </View>
          <View style={{ gap: S.lg, flex: wide ? 1 : undefined, width: wide ? undefined : '100%' }}>
            {cur!.items.length > 0 && <Items items={cur!.items} big={big} />}
            <Timers recipeId={r.id} step={cur!} timers={timers.filter((t) => t.step === step)} now={now} setNow={setNow} big={big} />
          </View>
        </ScrollView>
      )}

      {/* fest platzierte Navigation */}
      {!finished && !listOpen && (
        <View style={{ borderTopWidth: 1, borderTopColor: C.line, backgroundColor: C.card, paddingHorizontal: big ? S.xl : S.lg, paddingTop: S.md, paddingBottom: Math.max(insets.bottom, S.md) }}>
          <Row gap={S.md} style={{ flexWrap: 'nowrap', maxWidth: 1100, width: '100%', alignSelf: 'center' }}>
            <Button testID="cook-prev" big kind="outline" icon="arrow-back" label="Zurück" disabled={step === 0} onPress={() => go(step - 1)} style={{ flex: 1 }} />
            <Button testID="cook-next" big kind="accent" icon={step === total - 1 ? 'checkmark' : 'arrow-forward'} label={step === total - 1 ? 'Fertig' : 'Weiter'} onPress={() => go(step + 1)} style={{ flex: 1.4 }} />
          </Row>
        </View>
      )}
    </View>
  );
}

function AwakeHint({ state }: { state: AwakeState }) {
  if (state === 'pending') return null;
  const ok = state === 'on';
  return (
    <Row gap={6} testID={ok ? 'cook-awake-on' : 'cook-awake-hint'} style={{ alignItems: 'center', flexWrap: 'nowrap' }}>
      <Ionicons name={ok ? 'sunny-outline' : 'information-circle-outline'} size={15} color={C.muted} />
      <Text style={[F.tiny, { flexShrink: 1 }]}>{ok ? 'Bildschirm bleibt beim Kochen an' : 'Dieses Gerät kann den Bildschirm hier nicht wach halten – tippe ab und zu aufs Display oder verlängere kurz die automatische Sperre.'}</Text>
    </Row>
  );
}

function Items({ items, big }: { items: CookItem[]; big: boolean }) {
  const size = big ? 20 : 18;
  return (
    <View testID="cook-items" style={{ gap: S.sm, backgroundColor: C.card, borderRadius: R.lg, padding: S.lg }}>
      <Text style={[F.eyebrow, { color: C.muted }]}>Das brauchst du jetzt</Text>
      {items.map((i, k) => (
        <Row key={i.id} testID={`cook-item-${k}`} gap={S.md} style={{ flexWrap: 'nowrap', alignItems: 'baseline', paddingVertical: 4, borderTopWidth: k ? 1 : 0, borderTopColor: C.line }}>
          {i.amount ? (
            <Text style={{ fontFamily: FONT[700], fontSize: size, lineHeight: size + 8, color: C.navy, minWidth: big ? 120 : 96 }} accessibilityLabel={`${i.amount}${i.detail ? ` ${i.detail}` : ''}`}>
              {i.amount}
            </Text>
          ) : null}
          <Text style={{ flex: 1, fontFamily: FONT[500], fontSize: size, lineHeight: size + 8, color: i.kind === 'ref' ? C.muted : C.navy }}>
            {i.name}
            {i.note ? <Text style={{ color: C.muted, fontSize: size - 3 }}>{` (${i.note})`}</Text> : null}
            {i.detail ? <Text style={{ color: C.muted, fontSize: size - 3 }}>{`  ${i.detail}`}</Text> : null}
          </Text>
        </Row>
      ))}
    </View>
  );
}

function Timers({ recipeId, step, timers, now, setNow, big }: { recipeId: string; step: CookStep; timers: CookTimer[]; now: number; setNow: (n: number) => void; big: boolean }) {
  const setTimers = useCooking((s) => s.setTimers);
  // Vorschläge aus dem Text plus eigene Timer dieses Schrittes
  const specIds = step.timers.map((sp) => timerFrom(sp, step.index).id);
  const list: CookTimer[] = [...step.timers.map((sp) => timers.find((t) => t.id === timerFrom(sp, step.index).id) ?? timerFrom(sp, step.index)), ...timers.filter((t) => !specIds.includes(t.id))];
  const upsert = (t: CookTimer) => {
    setNow(Date.now());
    setTimers(recipeId, (ts) => (ts.some((x) => x.id === t.id) ? ts.map((x) => (x.id === t.id ? t : x)) : [...ts, t]));
  };
  const remove = (id: string) => setTimers(recipeId, (ts) => ts.filter((x) => x.id !== id));
  return (
    <View style={{ gap: S.md }} testID="cook-timers">
      {list.map((t) => {
        const left = remainingOf(t, now);
        const isDone = t.state === 'done';
        const own = !specIds.includes(t.id);
        const min = t.durationMs / 60000;
        return (
          <View key={t.id} testID={`cook-timer-${t.id}`} style={{ gap: S.sm, borderRadius: R.lg, padding: S.lg, backgroundColor: isDone ? C.pinkSoft : C.card, borderWidth: isDone ? 2 : 1, borderColor: isDone ? C.pink : C.line }}>
            <Row gap={S.sm} style={{ flexWrap: 'nowrap', alignItems: 'center' }}>
              <Ionicons name={isDone ? 'alarm' : 'timer-outline'} size={big ? 30 : 26} color={C.navy} />
              <Text testID={`cook-clock-${t.id}`} style={[F.num, { fontFamily: FONT[700], fontSize: big ? 44 : 38, lineHeight: big ? 50 : 44, color: C.navy }]} accessibilityLiveRegion={isDone ? 'assertive' : 'none'}>
                {isDone ? 'Zeit ist um!' : fmtClock(left)}
              </Text>
            </Row>
            <Text style={[F.small, { color: C.muted }]}>
              {t.label} · {fmtMinutes(min)}
              {t.state === 'paused' ? ' · pausiert' : ''}
            </Text>
            {/* Zeitspanne („20–25 Minuten“): Zeit wählen */}
            {t.options && t.state !== 'running' && !isDone && (
              <Row gap={6}>
                {t.options.map((o) => (
                  <Chip key={o} testID={`cook-opt-${t.id}-${o}`} label={fmtMinutes(o)} selected={Math.abs(o - min) < 1e-6} onPress={() => upsert(setTimerMinutes(t, o, Date.now()))} />
                ))}
              </Row>
            )}
            <Row gap={S.sm}>
              {t.state === 'idle' || isDone ? (
                <Button testID={`cook-timer-start-${t.id}`} kind="accent" icon="play" label={isDone ? 'Neu starten' : 'Timer starten'} onPress={() => { primeTimerSound(); upsert(startTimer(t, Date.now())); }} />
              ) : t.state === 'running' ? (
                <Button testID={`cook-timer-pause-${t.id}`} kind="soft" icon="pause" label="Pausieren" onPress={() => upsert(pauseTimer(t, Date.now()))} />
              ) : (
                <Button testID={`cook-timer-resume-${t.id}`} kind="accent" icon="play" label="Fortsetzen" onPress={() => { primeTimerSound(); upsert(startTimer(t, Date.now())); }} />
              )}
              {t.state !== 'idle' && <Button testID={`cook-timer-reset-${t.id}`} kind="ghost" icon="refresh" label="Zurücksetzen" onPress={() => upsert(resetTimer(t))} />}
              {t.state !== 'running' && !isDone && (
                <>
                  <Button testID={`cook-timer-minus-${t.id}`} kind="ghost" small label="−1 Min." onPress={() => upsert(setTimerMinutes(t, Math.max(1, min - 1), Date.now()))} a11y={`${t.label}: eine Minute weniger`} />
                  <Button testID={`cook-timer-plus-${t.id}`} kind="ghost" small label="+1 Min." onPress={() => upsert(setTimerMinutes(t, min + 1, Date.now()))} a11y={`${t.label}: eine Minute mehr`} />
                </>
              )}
              {own && <Button testID={`cook-timer-remove-${t.id}`} kind="ghost" small icon="trash-outline" label="Entfernen" onPress={() => remove(t.id)} />}
            </Row>
          </View>
        );
      })}
      <Pressable
        testID="cook-timer-add"
        accessibilityRole="button"
        onPress={() => upsert({ id: uid('t'), step: step.index, label: 'Eigener Timer', durationMs: 5 * 60000, remainingMs: 5 * 60000, state: 'idle' })}
        style={{ flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44, alignSelf: 'flex-start' }}
      >
        <Ionicons name="add" size={18} color={C.navy} />
        <Text style={[F.small, { color: C.navy, fontFamily: FONT[600] }]}>{list.length ? 'Weiteren Timer hinzufügen' : 'Timer hinzufügen'}</Text>
      </Pressable>
    </View>
  );
}

function Finish({ recipeId, servings, onBack, onDone, big }: { recipeId: string; servings: number; onBack: () => void; onDone: () => void; big: boolean }) {
  const r = useAllRecipes()[recipeId];
  const addDiary = useStore((s) => s.addDiary);
  const ui = useUi();
  const [eat, setEat] = useState(false);
  const [amount, setAmount] = useState(1);
  const [slot, setSlot] = useState<Slot>(slotByTime());
  const [logged, setLogged] = useState<string | undefined>();
  if (!r) return null;
  const unit = recipeUnit(r);
  const word = (n: number) => (unit === 'piece' ? 'Stück' : n === 1 ? 'Portion' : 'Portionen');
  return (
    <ScrollView testID="cook-finish" contentContainerStyle={{ flexGrow: 1, alignItems: 'center', justifyContent: 'center', padding: big ? S.xl : S.lg, gap: S.lg, maxWidth: 640, width: '100%', alignSelf: 'center' }}>
      <View style={{ width: 84, height: 84, borderRadius: 42, backgroundColor: C.pink, alignItems: 'center', justifyContent: 'center' }}>
        <Ionicons name="restaurant" size={40} color={C.ink} />
      </View>
      <Text accessibilityRole="header" style={{ fontFamily: FONT[700], fontSize: big ? 40 : 34, color: C.navy, textAlign: 'center' }}>
        Guten Appetit!
      </Text>
      <Text style={[F.body, { fontSize: 19, textAlign: 'center', color: C.muted }]}>Dein Rezept ist fertig.</Text>
      {logged ? (
        <Row gap={6} testID="cook-logged" style={{ alignItems: 'center' }}>
          <Ionicons name="checkmark-circle" size={20} color={C.navy} />
          <Text style={[F.body, { fontFamily: FONT[600] }]}>{logged}</Text>
        </Row>
      ) : eat ? (
        <View testID="cook-eat" style={{ gap: S.md, width: '100%', backgroundColor: C.card, borderRadius: R.lg, padding: S.lg }}>
          <Text style={F.h2}>Wie viel hast du gegessen?</Text>
          <Text style={F.small}>Gekocht hast du {fmtNum(servings, 1)} {word(servings)}. Eingetragen wird nur, was du selbst gegessen hast.</Text>
          <Stepper testID="cook-eat-amount" label="Gegessen" value={amount} onChange={setAmount} step={0.5} min={0.5} max={Math.max(1, servings)} format={(v) => `${fmtNum(v, 1)} ${word(v)}`} />
          <Row gap={6}>
            {SLOTS.map((s) => (
              <Chip key={s} testID={`cook-eat-slot-${s}`} label={SLOT_LABEL[s]} selected={slot === s} onPress={() => setSlot(s)} />
            ))}
          </Row>
          <Button
            testID="cook-eat-save"
            kind="accent"
            big
            icon="checkmark"
            label="Eintragen"
            onPress={() => {
              addDiary(recipeEntry(r, amount, slot, ymd(new Date()), uid('diary')));
              setLogged(`${fmtNum(amount, 1)} ${word(amount)} im Ernährungstagebuch eingetragen`);
              ui.showToast('Im Ernährungstagebuch eingetragen');
            }}
          />
        </View>
      ) : (
        <Button testID="cook-eat-open" kind="accent" big icon="checkmark-done-outline" label="Als gegessen eintragen" onPress={() => setEat(true)} style={{ alignSelf: 'stretch' }} />
      )}
      <Button testID="cook-finish-back" kind="outline" big icon="book-outline" label="Zum Rezept zurückkehren" onPress={onDone} style={{ alignSelf: 'stretch' }} />
      <Pressable testID="cook-finish-prev" accessibilityRole="button" onPress={onBack} style={{ minHeight: 40, justifyContent: 'center' }}>
        <Text style={[F.small, { textDecorationLine: 'underline' }]}>Zum letzten Schritt</Text>
      </Pressable>
    </ScrollView>
  );
}

/**
 * „▶ Jetzt kochen“ über der Zutatenliste. Übernimmt Menge und gewählte Alternativen.
 * Gibt es einen begonnenen Kochvorgang, wird „Weiterkochen“ oder „Von vorne beginnen“ angeboten.
 */
export function CookButton({ recipeId, servings, factor, picks, steps }: { recipeId: string; servings: number; factor?: number; picks?: CookLaunchPicks; steps: string[] }) {
  const start = useUi((s) => s.startCooking);
  const session = useCooking((s) => s.sessions[recipeId]);
  const total = steps.map((s) => s.trim()).filter(Boolean).length;
  const [ask, setAsk] = useState(false);
  if (!total) return null;
  const go = (fresh: boolean) => {
    setAsk(false);
    start({ recipeId, servings, factor, picks: picks?.length ? picks : undefined, fresh });
  };
  const open = resumable(session, total, Date.now());
  if (ask && open) {
    return (
      <View testID="cook-resume" style={{ gap: S.sm, backgroundColor: C.card, borderRadius: R.lg, borderWidth: 1, borderColor: C.line, padding: S.md }}>
        <Text style={[F.body, { fontFamily: FONT[600] }]}>Du warst bei Schritt {Math.min(session.step + 1, total)} von {total}.</Text>
        <Row gap={S.sm}>
          <Button testID="cook-resume-continue" kind="accent" icon="play" label="Weiterkochen" onPress={() => go(false)} />
          <Button testID="cook-resume-restart" kind="outline" icon="refresh" label="Von vorne beginnen" onPress={() => go(true)} />
        </Row>
      </View>
    );
  }
  return (
    <Pressable
      testID="cook-start"
      accessibilityRole="button"
      accessibilityLabel={open ? `Jetzt kochen – begonnen bei Schritt ${session.step + 1} von ${total}` : 'Jetzt kochen – Schritt für Schritt'}
      onPress={() => (open ? setAsk(true) : go(true))}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: S.sm, alignSelf: 'flex-start', minHeight: 48, paddingLeft: 6, paddingRight: 18, borderRadius: R.pill, backgroundColor: C.navy, opacity: pressed ? 0.85 : 1 })}
    >
      <View style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: C.pink, alignItems: 'center', justifyContent: 'center' }}>
        <Ionicons name="play" size={17} color={C.ink} style={{ marginLeft: 2 }} />
      </View>
      <Text style={{ fontFamily: FONT[700], fontSize: 16, color: C.white }}>{open ? 'Weiterkochen' : 'Jetzt kochen'}</Text>
      {open && <Text style={[F.tiny, { color: C.white, opacity: 0.8 }]}>Schritt {Math.min(session.step + 1, total)}/{total}</Text>}
    </Pressable>
  );
}
type CookLaunchPicks = NonNullable<import('./uiStore').CookLaunch['picks']>;
