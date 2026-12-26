/**
 * Familien-Wochenplanung: für wen geplant wird (ich + Partner, ganze Familie, Auswahl), Abwesenheiten,
 * gemeinsame Basisgerichte mit individuellen Portionen, Koch- und Einkaufszuständigkeit, Vorschläge.
 */
import { Ionicons } from '@expo/vector-icons';
import React, { useMemo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { adaptRecipe } from '../../domain/adaptation';
import { planningWeights } from '../../domain/goals';
import { addDays, DAY_LONG, DAY_SHORT, fmtDate, uid, weekLabel, weekStartOf } from '../../domain/dates';
import { planWithChoice } from '../sheets/ShopChoiceSheet';
import { Audience, AUDIENCE_LABEL, audiencePeople, generateFamilyWeek, portionSummary, scoreForTable, tasksFromPlan } from '../../domain/familyPlan';
import { SUITABILITY_ICON, SUITABILITY_LABEL } from '../../domain/suitability';
import { PlanEntry, Recipe, SLOT_LABEL, SLOTS, Slot, WeekPlan } from '../../domain/types';
import { useFamily } from '../../store/family';
import { useStore } from '../../store/store';
import { Button, Card, Chip, IconButton, IconName, Notice, Row, SectionTitle } from '../components';
import { useAllRecipes, useFamilyCtx } from '../people';
import { C, F, FONT, R, S } from '../theme';
import { useUi } from '../uiStore';

/** Kompakt: eine Zeile „Planen für · …“ – die Auswahl klappt erst beim Antippen auf. */
export function AudiencePicker() {
  const ui = useUi();
  const fam = useFamilyCtx();
  const [open, setOpen] = useState(false);
  if (!fam.active) return null;
  return (
    <View style={{ gap: S.sm }} testID="audience-picker">
      <Pressable
        testID="audience-toggle"
        accessibilityRole="button"
        aria-expanded={open}
        accessibilityLabel={`Planen für: ${AUDIENCE_LABEL[ui.audience]} – ändern`}
        onPress={() => setOpen(!open)}
        style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: S.sm, minHeight: 40, alignSelf: 'flex-start', paddingHorizontal: S.md, borderRadius: R.pill, backgroundColor: C.card, borderWidth: 1, borderColor: C.line }, pressed && { opacity: 0.75 }]}
      >
        <Ionicons name="people-outline" size={17} color={C.navy} />
        <Text style={[F.small, { color: C.navy }]}>
          Planen für · <Text style={{ fontFamily: FONT[700] }}>{AUDIENCE_LABEL[ui.audience]}</Text>
        </Text>
        <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={16} color={C.navy} />
      </Pressable>
      {open && (
        <Row>
          {(Object.keys(AUDIENCE_LABEL) as Audience[]).map((a) => (
            <Chip
              key={a}
              testID={`audience-${a}`}
              label={AUDIENCE_LABEL[a]}
              selected={ui.audience === a}
              onPress={() => {
                ui.setAudience(a, a === 'custom' && !ui.custom.length ? [fam.myId] : undefined);
                if (a !== 'custom') setOpen(false);
              }}
            />
          ))}
        </Row>
      )}
      {ui.audience === 'custom' && (
        <Row>
          {(fam.family?.members ?? []).filter((m) => m.status === 'active').map((m) => (
            <Chip key={m.id} label={m.name} selected={ui.custom.includes(m.id)} onPress={() => ui.setAudience('custom', ui.custom.includes(m.id) ? ui.custom.filter((x) => x !== m.id) : [...ui.custom, m.id])} />
          ))}
        </Row>
      )}
    </View>
  );
}

export function FamilyWeekView() {
  const ui = useUi();
  const fam = useFamilyCtx();
  const recipes = useAllRecipes();
  const pantry = useStore((s) => s.pantry);
  const myProfile = useStore((s) => s.profile);
  const week = ui.week;
  const plan = useFamily((s) => s.weeks[week]);
  const setWeek = useFamily((s) => s.setWeek);
  const patchEntry = useFamily((s) => s.patchEntry);
  const tasks = useFamily((s) => s.tasks);
  const setTasks = useFamily((s) => s.setTasks);
  const upsertTask = useFamily((s) => s.upsertTask);
  const deleteTask = useFamily((s) => s.deleteTask);
  const [seed, setSeed] = useState(0);
  const [adding, setAdding] = useState<{ day: number; slot: Slot } | undefined>();
  const people = useMemo(() => audiencePeople(ui.audience, fam.family, fam.myId, ui.custom).filter((id) => fam.diners[id]), [ui.audience, ui.custom, fam]);
  const diners = people.map((id) => fam.diners[id]);
  const canPlan = fam.can('editPlan');
  const adults = (fam.family?.members ?? []).filter((m) => m.role !== 'child' && m.status === 'active');
  const suggestions = Object.values(tasks).filter((t) => t.ref?.startsWith('suggest:') && !t.done);
  const unknown = diners.filter((d) => !d.rules);

  const save = (p: WeekPlan) => {
    setWeek(week, p);
    setTasks(tasksFromPlan(p, recipes, Object.values(tasks)));
  };
  const base: WeekPlan = plan ?? { weekStart: week, entries: [], batches: [], createdAt: Date.now(), auto: false, people };
  const absent = base.absent ?? {};
  const toggleAbsent = (pid: string, day: number) => {
    const keys = SLOTS.map((sl) => `${day}:${sl}`);
    const cur = absent[pid] ?? [];
    const all = keys.every((k) => cur.includes(k));
    const next = all ? cur.filter((k) => !keys.includes(k)) : [...new Set([...cur, ...keys])];
    save({ ...base, absent: { ...absent, [pid]: next } });
  };
  const propose = () => {
    const p = generateFamilyWeek({ recipes: Object.values(recipes), diners, weekStart: week, pantry, absent, base: plan, seed: String(seed), weights: planningWeights(myProfile) });
    setSeed(seed + 1);
    save({ ...p, shopper: plan?.shopper, shopDay: plan?.shopDay });
    ui.showToast('Familienwoche vorgeschlagen');
  };
  const addEntry = (r: Recipe, day: number, slot: Slot) => {
    const present = diners.filter((d) => !absent[d.id]?.includes(`${day}:${slot}`));
    const sc = scoreForTable(r, present, slot);
    const e: PlanEntry = { id: uid('e'), day, slot, recipeId: r.id, servings: Object.values(sc.portions).reduce((a, b) => a + b, 0), pinned: true, people: present.map((d) => d.id), portions: sc.portions };
    if (canPlan) {
      setAdding(undefined);
      return planWithChoice({ week, scope: 'family', kind: 'accepted', entry: e, commit: (x) => save({ ...base, entries: [...base.entries, x] }) });
    }
    else {
      upsertTask({ id: uid('t'), title: `Vorschlag: ${r.title} am ${DAY_LONG[day]} (${SLOT_LABEL[slot]})`, kind: 'other', day, done: false, ref: `suggest:${r.id}:${day}:${slot}`, assignee: fam.myId });
      ui.showToast('Vorschlag gesendet');
    }
    setAdding(undefined);
  };

  const ranked = useMemo(() => {
    if (!adding) return [];
    return Object.values(recipes)
      .filter((r) => !r.isIdea && r.ingredients.length && r.mealTypes.includes(adding.slot))
      .map((r) => ({ r, sc: scoreForTable(r, diners, adding.slot) }))
      .filter((x) => x.sc.score !== -Infinity)
      .sort((a, b) => b.sc.score - a.sc.score)
      .slice(0, 8);
  }, [adding, recipes, diners]);

  return (
    <View style={{ gap: S.lg }} testID="family-week">
      <Row style={{ justifyContent: 'space-between' }}>
        <View>
          <Text style={F.eyebrow}>Familienplan · {fam.family?.name}</Text>
          <Text style={F.title} accessibilityRole="header">
            Unsere Woche
          </Text>
        </View>
        <Row gap={4}>
          <IconButton icon="chevron-back" label="Vorherige Woche" onPress={() => ui.setWeek(weekStartOf(addDays(week, -7)))} bg={C.card} />
          <Text style={[F.h3, F.num]}>{weekLabel(week)}</Text>
          <IconButton icon="chevron-forward" label="Nächste Woche" onPress={() => ui.setWeek(weekStartOf(addDays(week, 7)))} bg={C.card} />
        </Row>
      </Row>
      <AudiencePicker />
      {unknown.length > 0 && <Notice tone="warn" text={`Keine Ernährungsangaben freigegeben: ${unknown.map((d) => d.name).join(', ')} – Gerichte werden für diese Personen als „Verträglichkeit nicht ausreichend bekannt“ markiert.`} />}
      {!canPlan && <Notice text="Du kannst Gerichte vorschlagen; Planende übernehmen sie in den Familienplan." />}
      {canPlan && (
        <Row>
          <Button testID="family-propose" kind="accent" icon="sparkles-outline" label={plan ? 'Neu vorschlagen' : 'Familienwoche vorschlagen'} onPress={propose} disabled={!Object.keys(recipes).length} />
          {plan && <Button kind="ghost" icon="trash-outline" label="Plan leeren" onPress={() => save({ ...base, entries: [] })} />}
        </Row>
      )}
      {!Object.keys(recipes).length && <Notice text="Noch keine Rezepte vorhanden – lege Rezepte an oder erzeuge welche, damit ein Familienplan vorgeschlagen werden kann." />}

      {canPlan && suggestions.length > 0 && (
        <Card>
          <SectionTitle title="Vorschläge aus der Familie" />
          {suggestions.map((t) => {
            const [, rid, d, sl] = (t.ref ?? '').split(':');
            const r = recipes[rid];
            return (
              <Row key={t.id} style={{ flexWrap: 'nowrap' }}>
                <Text style={[F.small, { flex: 1 }]}>
                  {t.title} · von {fam.names[t.assignee ?? ''] ?? '–'}
                </Text>
                <Button small kind="accent" label="Übernehmen" disabled={!r} onPress={() => { if (r) addEntry(r, Number(d), sl as Slot); deleteTask(t.id); }} />
                <Button small kind="ghost" label="Ablehnen" onPress={() => deleteTask(t.id)} />
              </Row>
            );
          })}
        </Card>
      )}

      <Card>
        <SectionTitle title="Einkauf & Abwesenheiten" />
        <Text style={F.small}>Wer kauft ein und wann?</Text>
        <Row>
          {adults.map((m) => (
            <Chip key={m.id} label={m.name} selected={base.shopper === m.id} onPress={() => canPlan && save({ ...base, shopper: base.shopper === m.id ? undefined : m.id, shopDay: base.shopDay ?? 5 })} />
          ))}
        </Row>
        <Row>
          {DAY_SHORT.map((d, i) => (
            <Chip key={d} label={d} selected={base.shopDay === i} onPress={() => canPlan && save({ ...base, shopDay: i })} />
          ))}
        </Row>
        <Text style={F.small}>Abwesend (ganzer Tag) – tippen zum Umschalten:</Text>
        {diners.map((d) => (
          <Row key={d.id}>
            <Text style={[F.small, { width: 90, color: C.navy, fontFamily: FONT[700] }]}>{d.name}</Text>
            {DAY_SHORT.map((ds, i) => {
              const off = SLOTS.every((sl) => absent[d.id]?.includes(`${i}:${sl}`));
              return <Chip key={ds} label={off ? `${ds} ✕` : ds} selected={off} onPress={() => canPlan && toggleAbsent(d.id, i)} />;
            })}
          </Row>
        ))}
      </Card>

      {[0, 1, 2, 3, 4, 5, 6].map((day) => (
        <Card key={day} style={{ gap: S.sm }} testID={`family-day-${day}`}>
          <Text style={F.h3}>
            {DAY_LONG[day]} · {fmtDate(addDays(week, day))}
          </Text>
          {SLOTS.map((slot) => {
            const es = base.entries.filter((e) => e.day === day && e.slot === slot);
            return (
              <View key={slot} style={{ gap: 4 }}>
                <Row style={{ justifyContent: 'space-between' }}>
                  <Text style={F.eyebrow}>{SLOT_LABEL[slot]}</Text>
                  <Pressable accessibilityRole="button" accessibilityLabel={`${SLOT_LABEL[slot]} am ${DAY_LONG[day]} hinzufügen`} onPress={() => setAdding(adding?.day === day && adding.slot === slot ? undefined : { day, slot })} hitSlop={8}>
                    <Ionicons name={adding?.day === day && adding.slot === slot ? 'close-circle-outline' : 'add-circle-outline'} size={22} color={C.navy} />
                  </Pressable>
                </Row>
                {es.map((e) => {
                  const r = recipes[e.recipeId];
                  if (!r) return null;
                  const present = (e.people ?? []).map((id) => fam.diners[id]).filter(Boolean).map((d) => (e.portions?.[d.id] ? { ...d, portion: e.portions[d.id] } : d));
                  const a = adaptRecipe(r, present, e.slot);
                  return (
                    <View key={e.id} style={{ padding: S.sm, borderRadius: R.md, backgroundColor: C.sand, gap: 4 }} testID="family-entry">
                      <Pressable accessibilityRole="button" onPress={() => ui.push({ name: 'recipe', id: r.id })}>
                        <Row gap={6} style={{ flexWrap: 'nowrap' }}>
                          <Ionicons name={SUITABILITY_ICON[a.status] as IconName} size={18} color={C.navy} accessibilityLabel={SUITABILITY_LABEL[a.status]} />
                          <Text style={[F.body, { fontFamily: FONT[700], flex: 1 }]}>{r.title}</Text>
                        </Row>
                      </Pressable>
                      <Text style={F.tiny}>{a.label}</Text>
                      <Text style={F.tiny}>{portionSummary(e, r, fam.diners)}</Text>
                      <Row>
                        <Text style={F.tiny}>Kocht:</Text>
                        {adults.map((m) => (
                          <Chip key={m.id} label={m.name} selected={e.cook === m.id} onPress={() => { if (!canPlan) return; patchEntry(week, e.id, { cook: e.cook === m.id ? undefined : m.id }); const p = useFamily.getState().weeks[week]; if (p) setTasks(tasksFromPlan(p, recipes, Object.values(useFamily.getState().tasks))); }} />
                        ))}
                      </Row>
                      <Row>
                        <Button small kind="soft" icon="people-outline" label="Anpassen" onPress={() => ui.open({ type: 'adapt', recipeId: r.id, slot: e.slot })} />
                        {canPlan && <Button small kind="ghost" label="Entfernen" onPress={() => save({ ...base, entries: base.entries.filter((x) => x.id !== e.id) })} />}
                      </Row>
                    </View>
                  );
                })}
                {adding?.day === day && adding.slot === slot && (
                  <View style={{ gap: 4 }}>
                    {ranked.length === 0 && <Text style={F.tiny}>Keine passenden Rezepte für diese Mahlzeit.</Text>}
                    {ranked.map(({ r, sc }) => (
                      <Pressable key={r.id} accessibilityRole="button" onPress={() => addEntry(r, day, slot)} style={{ padding: S.sm, borderRadius: R.md, borderWidth: 1, borderColor: C.line }}>
                        <Row gap={6} style={{ flexWrap: 'nowrap' }}>
                          <Ionicons name={SUITABILITY_ICON[sc.status] as IconName} size={16} color={C.navy} accessibilityLabel={SUITABILITY_LABEL[sc.status]} />
                          <Text style={[F.small, { flex: 1 }]}>{r.title}</Text>
                        </Row>
                      </Pressable>
                    ))}
                  </View>
                )}
              </View>
            );
          })}
        </Card>
      ))}
    </View>
  );
}
