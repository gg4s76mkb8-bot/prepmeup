/** Ereignisse und Anlässe: Liste und Editor (inkl. Rezeptauswahl und Rezeptgenerierung). */
import { batchFactor, batchServings, isBatch } from '../../domain/quantity';
import { eventSources } from '../../domain/events';
import { choiceFor, choiceRows, initialSelection } from '../../domain/shopChoice';
import { ChoiceSections } from '../sheets/ShopChoiceSheet';
import { fmtQty } from '../../domain/units';
import { BatchToggle } from '../moments';
import { Ionicons } from '@expo/vector-icons';
import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { CATEGORIES } from '../../domain/catalog';
import { uid, ymd } from '../../domain/dates';
import {
  costEstimate,
  EVENT_CATEGORIES,
  EVENT_CATEGORY_BY_ID,
  EVENT_MODE_LABEL,
  eventPortions,
  eventRules,
  EventMode,
  newEvent,
  PlanEvent,
  rankEventRecipes,
  RECURRENCE_LABEL,
  Recurrence,
} from '../../domain/events';
import { ALLERGEN_LABEL, Allergen } from '../../domain/foods';
import { generateSuggestions, Template, TEMPLATES_FOR } from '../../domain/generator';
import { SUITABILITY_LABEL } from '../../domain/suitability';
import { Recipe, SLOT_LABEL, SLOTS, Slot } from '../../domain/types';
import { fmtNum } from '../../domain/units';
import { useFamily } from '../../store/family';
import { useStore } from '../../store/store';
import { Button, Card, Chip, Empty, Field, IconName, Notice, Row, SectionTitle, Segmented, Sheet, Stepper } from '../components';
import { parseGermanDate } from './Onboarding';
import { useAllRecipes, useFamilyCtx } from '../people';
import { C, F, FONT, R, S } from '../theme';
import { confirmAction, SheetState, useUi } from '../uiStore';

const toGerman = (iso?: string) => (iso ? iso.split('-').reverse().join('.') : '');

function Toggle({ label, on, onPress, testID }: { label: string; on: boolean; onPress: () => void; testID?: string }) {
  return (
    <Pressable testID={testID} accessibilityRole="checkbox" aria-checked={on} onPress={onPress} style={{ flexDirection: 'row', gap: 10, alignItems: 'center', minHeight: 44 }}>
      <Ionicons name={on ? 'checkbox' : 'square-outline'} size={24} color={C.navy} />
      <Text style={[F.small, { color: C.navy, flex: 1 }]}>{label}</Text>
    </Pressable>
  );
}

export function EventsScreen() {
  const ui = useUi();
  const mine = useStore((s) => s.events);
  const famEvents = useFamily((s) => s.events);
  const fam = useFamilyCtx();
  const list = [...Object.values(mine).map((e) => ({ e, scope: 'me' as const })), ...Object.values(famEvents).map((e) => ({ e, scope: 'family' as const }))].sort((a, b) => a.e.date.localeCompare(b.e.date));
  return (
    <ScrollView contentContainerStyle={{ padding: S.lg, gap: S.md, maxWidth: 980, width: '100%', alignSelf: 'center', paddingBottom: 60 }} testID="events-screen">
      <SectionTitle title="Ereignisse & Anlässe" sub="Geburtstage, Grillabende, Kitafrühstück, Wettkämpfe … einmalig oder wiederkehrend." right={<Button testID="event-add" icon="add" label="Neu" kind="accent" onPress={() => ui.open({ type: 'event', scope: fam.active ? 'family' : 'me' })} />} />
      {list.length === 0 && <Empty icon="gift-outline" title="Noch keine Ereignisse" text="Plane Essen für Anlässe – mit Anforderungen der Gäste, Budget, Transport und Vorbereitungszeit." />}
      {list.map(({ e, scope }) => {
        const cat = EVENT_CATEGORY_BY_ID[e.category];
        return (
          <Pressable key={e.id} accessibilityRole="button" onPress={() => ui.open({ type: 'event', eventId: e.id, scope })} testID="event-item">
            <Card style={{ flexDirection: 'row', alignItems: 'center', gap: S.md }}>
              <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: C.coast, alignItems: 'center', justifyContent: 'center' }}>
                <Ionicons name={cat.icon as IconName} size={22} color={C.navy} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={F.h3}>{e.title}</Text>
                <Text style={F.tiny}>
                  {toGerman(e.date)}
                  {e.time ? ` · ${e.time}` : ''} · {RECURRENCE_LABEL[e.recurrence]} · {e.adults + e.children} Personen · {scope === 'family' ? 'Familie' : 'persönlich'}
                </Text>
                <Text style={F.tiny}>{e.recipes.length ? `${e.recipes.length} Rezept(e) ausgewählt` : 'noch keine Rezepte'}</Text>
              </View>
              <Ionicons name="chevron-forward" size={20} color={C.navy} />
            </Card>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

export function EventSheet({ s }: { s: Extract<SheetState, { type: 'event' }> }) {
  const ui = useUi();
  const fam = useFamilyCtx();
  const mine = useStore((st) => st.events);
  const famEvents = useFamily((st) => st.events);
  const upsertMine = useStore((st) => st.upsertEvent);
  const deleteMine = useStore((st) => st.deleteEvent);
  const upsertFam = useFamily((st) => st.upsertEvent);
  const deleteFam = useFamily((st) => st.deleteEvent);
  const upsertRecipe = useStore((st) => st.upsertRecipe);
  const pantry = useStore((st) => st.pantry);
  const recipes = useAllRecipes();
  const existing = s.eventId ? (s.scope === 'family' ? famEvents[s.eventId] : mine[s.eventId]) : undefined;
  const [scope, setScope] = useState<'me' | 'family'>(existing ? s.scope : fam.active ? s.scope : 'me');
  const [ev, setEv] = useState<PlanEvent>(() => existing ?? newEvent({ id: uid('ev'), date: s.date ?? ymd(new Date()), createdBy: fam.myId }));
  const [dateText, setDateText] = useState(toGerman(ev.date));
  const [untilText, setUntilText] = useState(toGerman(ev.until));
  const [likes, setLikes] = useState(ev.req.likes.join(', '));
  const [wishes, setWishes] = useState(ev.req.wishes.join(', '));
  const [blockText, setBlockText] = useState('');
  const [genSeed, setGenSeed] = useState(0);
  const [showGen, setShowGen] = useState(false);
  const up = (p: Partial<PlanEvent>) => setEv((cur) => ({ ...cur, ...p }));
  const must = ev.req.must;
  const setMust = (m: Partial<PlanEvent['req']['must']>) => up({ req: { ...ev.req, must: { ...must, ...m } } });
  const canEdit = scope === 'me' || fam.can('editPlan');

  const rules = useMemo(() => eventRules(ev, []), [ev]);
  const ranked = useMemo(() => rankEventRecipes(Object.values(recipes), ev, rules, { pantry }).slice(0, 8), [recipes, ev, rules, pantry]);
  const templates: Template[] = useMemo(() => {
    const foods = ev.foodTypes.length ? ev.foodTypes : EVENT_CATEGORY_BY_ID[ev.category].foods;
    const t = [...new Set(foods.flatMap((f) => TEMPLATES_FOR[f] ?? []))];
    return t.length ? t : ['finger', 'salad'];
  }, [ev.foodTypes, ev.category]);
  const generated: Recipe[] = useMemo(
    () => (showGen ? generateSuggestions(templates, rules, 3, { servings: Math.max(2, Math.round(eventPortions(ev))), seed: `${ev.id}|${genSeed}`, noCooling: ev.transport && !ev.cooling }) : []),
    [showGen, templates, rules, ev, genSeed],
  );

  // Rezeptmenge (Salat, Dip, Platte): Originalmenge statt Portionen pro Gast
  const addRecipe = (r: Recipe) => up({ recipes: [...ev.recipes.filter((x) => x.recipeId !== r.id), { recipeId: r.id, servings: isBatch(r) ? batchServings(r, 1) : eventPortions(ev) }] });
  // gemeinsame Event-Einkaufsliste über alle gewählten Rezepte
  // gemeinsame Einkaufsauswahl über alle gewählten Rezepte (wie beim Einplanen)
  const evSources = useMemo(() => eventSources(ev, ev.date, 0, recipes), [ev, recipes]);
  const store = useStore();
  const choice = useMemo(() => choiceRows(evSources, { pantry, packs: store.packs, basics: store.profile.kitchenBasics, recipes }), [evSources, pantry, store.packs, store.profile.kitchenBasics, recipes]);
  const evSel = useMemo(() => initialSelection(choice, ev.shop ? [ev.shop] : []), [choice, ev.shop]);
  const setEvSel = (n: Set<string>) => up({ shop: choiceFor(evSources.flatMap((x) => x.ingredients), choice, n) });
  const evCount = choice.filter((x) => evSel.has(x.key) && x.status !== 'stock').length;

  const importParticipants = () => {
    const ps = ev.participants.map((id) => fam.diners[id]?.rules).filter(Boolean);
    const merged = eventRules(ev, ps as NonNullable<(typeof ps)[number]>[]);
    setMust({
      allergies: merged.allergies ?? [],
      glutenFree: merged.strictGluten,
      celiac: merged.celiac,
      histamine: merged.histamine !== 'off',
      lactoseFree: !!merged.lactose,
      noPork: merged.noPork,
      diet: merged.diet ?? 'omni',
      blocked: merged.blocked,
    });
    ui.showToast('Anforderungen übernommen');
  };

  const save = () => {
    const date = parseGermanDate(dateText) ?? ev.date;
    const final: PlanEvent = {
      ...ev,
      date,
      until: untilText.trim() ? parseGermanDate(untilText) : undefined,
      req: { ...ev.req, likes: likes.split(',').map((x) => x.trim()).filter(Boolean), wishes: wishes.split(',').map((x) => x.trim()).filter(Boolean) },
    };
    if (existing && existing.familyId && scope === 'me') deleteFam(existing.id);
    if (existing && !existing.familyId && scope === 'family') deleteMine(existing.id);
    if (scope === 'family') upsertFam(final);
    else upsertMine(final);
    ui.close();
    ui.showToast('Ereignis gespeichert');
  };

  const cost = ev.recipes.reduce((sum, er) => sum + (recipes[er.recipeId] ? (costEstimate(recipes[er.recipeId], er.servings) ?? 0) : 0), 0);

  return (
    <Sheet
      visible
      title={existing ? 'Ereignis bearbeiten' : 'Neues Ereignis'}
      onClose={ui.close}
      testID="event-sheet"
      footer={
        <>
          {existing && canEdit && (
            <Button
              kind="ghost"
              icon="trash-outline"
              label="Löschen"
              onPress={async () => {
                if (!(await confirmAction('Ereignis löschen?', ev.title, 'Löschen'))) return;
                if (s.scope === 'family') deleteFam(ev.id);
                else deleteMine(ev.id);
                ui.close();
              }}
            />
          )}
          <Button testID="event-save" label="Speichern" icon="checkmark" disabled={!canEdit || !ev.title.trim() || !parseGermanDate(dateText)} onPress={save} style={{ flex: 1 }} />
        </>
      }
    >
      {fam.active && (
        <Segmented
          label="Gehört zu"
          value={scope}
          onChange={setScope}
          options={[
            { value: 'me', label: 'Persönlich' },
            { value: 'family', label: 'Familie' },
          ]}
        />
      )}
      <View style={{ gap: S.sm }}>
        <Text style={F.h3}>Kategorie</Text>
        <Row>
          {EVENT_CATEGORIES.map((c) => (
            <Chip key={c.id} testID={`evcat-${c.id}`} label={c.label} icon={c.icon as IconName} selected={ev.category === c.id} onPress={() => up({ category: c.id, title: ev.title === 'Neues Ereignis' || EVENT_CATEGORIES.some((x) => x.label === ev.title) ? c.label : ev.title, ...(c.id === 'babyshower' && !must.pregnancy ? { req: { ...ev.req, must: { ...must, pregnancy: true } } } : {}) })} />
          ))}
        </Row>
      </View>
      <Field testID="event-title" label="Name" value={ev.title} onChangeText={(title) => up({ title })} />
      <Row style={{ alignItems: 'flex-start' }}>
        <Field testID="event-date" label="Datum" placeholder="TT.MM.JJJJ" value={dateText} onChangeText={setDateText} style={{ flex: 1, minWidth: 140 }} />
        <Field label="Uhrzeit (optional)" placeholder="HH:MM" value={ev.time ?? ''} onChangeText={(t) => up({ time: /^\d{1,2}:\d{2}$/.test(t) ? t.padStart(5, '0') : t || undefined })} style={{ flex: 1, minWidth: 120 }} />
      </Row>
      <View style={{ gap: S.sm }}>
        <Text style={F.h3}>Wiederholung</Text>
        <Row>
          {(Object.keys(RECURRENCE_LABEL) as Recurrence[]).map((r) => (
            <Chip key={r} label={RECURRENCE_LABEL[r]} selected={ev.recurrence === r} onPress={() => up({ recurrence: r })} />
          ))}
        </Row>
        {ev.recurrence !== 'none' && <Field label="Endet am (optional)" placeholder="TT.MM.JJJJ" value={untilText} onChangeText={setUntilText} />}
      </View>
      <Row>
        <View style={{ gap: 4 }}>
          <Text style={F.small}>Erwachsene</Text>
          <Stepper label="Erwachsene" value={ev.adults} onChange={(adults) => up({ adults })} step={1} min={0} max={200} />
        </View>
        <View style={{ gap: 4 }}>
          <Text style={F.small}>Kinder</Text>
          <Stepper label="Kinder" value={ev.children} onChange={(children) => up({ children })} step={1} min={0} max={200} />
        </View>
      </Row>
      <View style={{ gap: S.sm }}>
        <Text style={F.h3}>Gewünschte Speisearten</Text>
        <Row>
          {CATEGORIES.map((c) => (
            <Chip key={c} label={c} selected={ev.foodTypes.includes(c)} onPress={() => up({ foodTypes: ev.foodTypes.includes(c) ? ev.foodTypes.filter((x) => x !== c) : [...ev.foodTypes, c] })} />
          ))}
        </Row>
      </View>
      <Field label="Gastgeber/in (optional)" value={ev.host ?? ''} onChangeText={(host) => up({ host: host || undefined })} />
      {fam.active && (
        <View style={{ gap: S.sm }}>
          <Text style={F.h3}>Teilnehmende aus der Familie</Text>
          <Row>
            {Object.values(fam.diners).map((d) => (
              <Chip key={d.id} label={d.name} selected={ev.participants.includes(d.id)} onPress={() => up({ participants: ev.participants.includes(d.id) ? ev.participants.filter((x) => x !== d.id) : [...ev.participants, d.id] })} />
            ))}
          </Row>
          {ev.participants.length > 0 && <Button small kind="soft" icon="download-outline" label="Anforderungen der Teilnehmenden übernehmen" onPress={importParticipants} />}
        </View>
      )}
      <Card style={{ gap: S.sm }}>
        <Text style={F.h3}>Anforderungen dieses Anlasses</Text>
        <Text style={F.tiny}>Werden getrennt vom persönlichen Profil gespeichert. Zwingend = ausgeschlossen, Vorlieben und Wünsche = Bonus.</Text>
        <Text style={[F.small, { fontFamily: FONT[700], color: C.navy }]}>Zwingend</Text>
        <Row>
          {(Object.keys(ALLERGEN_LABEL) as Allergen[]).map((a) => (
            <Chip key={a} label={`ohne ${ALLERGEN_LABEL[a]}`} selected={must.allergies.includes(a)} onPress={() => setMust({ allergies: must.allergies.includes(a) ? must.allergies.filter((x) => x !== a) : [...must.allergies, a] })} />
          ))}
        </Row>
        <Toggle label="Glutenfrei" on={must.glutenFree} onPress={() => setMust({ glutenFree: !must.glutenFree })} />
        <Toggle label="Zöliakie (inkl. Kreuzkontamination)" on={must.celiac} onPress={() => setMust({ celiac: !must.celiac })} />
        <Toggle label="Histaminarm" on={must.histamine} onPress={() => setMust({ histamine: !must.histamine })} />
        <Toggle label="Laktosefrei" on={must.lactoseFree} onPress={() => setMust({ lactoseFree: !must.lactoseFree })} />
        <Toggle label="Ohne Schweinefleisch" on={must.noPork} onPress={() => setMust({ noPork: !must.noPork })} />
        <Toggle testID="event-pregnancy" label="Schwangerschaftstauglich (z. B. Babyparty)" on={!!must.pregnancy} onPress={() => setMust({ pregnancy: !must.pregnancy })} />
        <Segmented
          label="Ernährungsform"
          value={must.diet}
          onChange={(diet) => setMust({ diet })}
          options={[
            { value: 'omni', label: 'alles' },
            { value: 'pescetarian', label: 'pesc.' },
            { value: 'vegetarian', label: 'veget.' },
            { value: 'vegan', label: 'vegan' },
          ]}
        />
        <Row style={{ alignItems: 'flex-end', flexWrap: 'nowrap' }}>
          <Field label="Zutat ausschließen" value={blockText} onChangeText={setBlockText} style={{ flex: 1 }} />
          <Button
            small
            kind="soft"
            label="Hinzufügen"
            disabled={!blockText.trim()}
            onPress={() => {
              setMust({ blocked: [...must.blocked, { key: `name:${blockText.trim().toLowerCase()}`, name: blockText.trim() }] });
              setBlockText('');
            }}
          />
        </Row>
        {must.blocked.length > 0 && (
          <Row>
            {must.blocked.map((b) => (
              <Chip key={b.key} label={`ohne ${b.name} ✕`} onPress={() => setMust({ blocked: must.blocked.filter((x) => x.key !== b.key) })} />
            ))}
          </Row>
        )}
        <Field label="Vorlieben (kommagetrennt)" value={likes} onChangeText={setLikes} placeholder="z. B. Erdbeeren, Hähnchen" />
        <Field label="Wünsche (kommagetrennt)" value={wishes} onChangeText={setWishes} placeholder="z. B. etwas Süßes, vegetarische Option" />
      </Card>
      <Row style={{ alignItems: 'flex-start' }}>
        <Field label="Budget (€, optional)" value={ev.budgetEUR ? String(ev.budgetEUR) : ''} onChangeText={(v) => up({ budgetEUR: Number(v.replace(',', '.')) || undefined })} keyboardType="decimal-pad" style={{ flex: 1, minWidth: 120 }} />
        <Field label="Max. Zubereitungszeit (Min.)" value={ev.maxMinutes ? String(ev.maxMinutes) : ''} onChangeText={(v) => up({ maxMinutes: Number(v) || undefined })} keyboardType="number-pad" style={{ flex: 1, minWidth: 120 }} />
      </Row>
      <Toggle label="Muss transportiert werden" on={ev.transport} onPress={() => up({ transport: !ev.transport })} />
      <Toggle label="Kühlung vorhanden" on={ev.cooling} onPress={() => up({ cooling: !ev.cooling })} />
      <Row>
        <Text style={F.small}>Vorbereitung (Tage vorher)</Text>
        <Stepper label="Vorbereitung Tage vorher" value={ev.prepDaysBefore} onChange={(prepDaysBefore) => up({ prepDaysBefore })} step={1} min={0} max={6} />
      </Row>
      {fam.active && (
        <View style={{ gap: S.sm }}>
          <Text style={F.h3}>Verantwortlich</Text>
          <Row>
            {(fam.family?.members ?? []).filter((m) => m.role !== 'child').map((m) => (
              <Chip key={m.id} label={m.name} selected={ev.responsible === m.id} onPress={() => up({ responsible: ev.responsible === m.id ? undefined : m.id })} />
            ))}
          </Row>
        </View>
      )}
      <View style={{ gap: S.sm }}>
        <Text style={F.h3}>Wie zählt das Essen für mich?</Text>
        {(Object.keys(EVENT_MODE_LABEL) as EventMode[]).map((m) => (
          <Chip key={m} label={EVENT_MODE_LABEL[m]} selected={ev.mode === m} onPress={() => up({ mode: m })} />
        ))}
        {ev.mode === 'replace' && (
          <Row>
            {SLOTS.map((sl: Slot) => (
              <Chip key={sl} label={SLOT_LABEL[sl]} selected={ev.slot === sl} onPress={() => up({ slot: sl })} />
            ))}
          </Row>
        )}
        {ev.mode !== 'forOthers' && (
          <Row>
            <Text style={F.small}>Meine Portion</Text>
            <Stepper label="Meine Portion" value={ev.myPortion} onChange={(myPortion) => up({ myPortion })} step={0.25} min={0} max={4} />
          </Row>
        )}
        <Text style={F.tiny}>In deine Bilanz fließt nur deine eigene Portion; auf die Einkaufsliste kommt die gesamte Menge für alle Gäste.</Text>
      </View>

      <Card style={{ gap: S.sm }}>
        <SectionTitle title="Rezepte" sub={`${fmtNum(eventPortions(ev))} Portionen für ${ev.adults + ev.children} Personen${cost ? ` · ca. ${fmtNum(cost)} €` : ''}`} />
        {ev.recipes.map((er) => {
          const r = recipes[er.recipeId];
          const setSv = (v: number) => up({ recipes: ev.recipes.map((x) => (x.recipeId === er.recipeId ? { ...x, servings: v } : x)) });
          return (
            <Row key={er.recipeId} style={{ flexWrap: 'wrap' }} testID={`event-recipe-${er.recipeId}`}>
              <Text style={[F.body, { flex: 1, minWidth: 140, fontFamily: FONT[700] }]}>{r?.title ?? 'Rezept fehlt'}</Text>
              {r && isBatch(r) ? (
                <BatchToggle testID={`event-factor-${er.recipeId}`} value={batchFactor(r, er.servings)} onChange={(f) => setSv(batchServings(r, f))} />
              ) : (
                <Stepper label="Portionen" value={er.servings} onChange={setSv} step={1} min={1} max={200} />
              )}
              <Button small kind="ghost" label="Entfernen" onPress={() => up({ recipes: ev.recipes.filter((x) => x.recipeId !== er.recipeId) })} />
            </Row>
          );
        })}
        {choice.length > 0 && (
          <View testID="event-shopping" style={{ gap: S.sm }}>
            <Row gap={8} style={{ flexWrap: 'nowrap' }}>
              <Ionicons name="cart-outline" size={18} color={C.navy} />
              <Text style={[F.h3, { flex: 1 }]}>Was brauchst du noch?</Text>
              <Text style={F.tiny} testID="event-shopping-count">{evCount} {evCount === 1 ? 'Zutat' : 'Zutaten'}</Text>
            </Row>
            <ChoiceSections rows={choice} sel={evSel} setSel={setEvSel} week={ev.recipes.length > 1} />
            <Text style={F.tiny}>Nach dem Speichern steht die Auswahl in der Woche des Ereignisses auf deiner Einkaufsliste – dort nach diesem Ereignis filterbar.</Text>
          </View>
        )}
        <Text style={F.h3}>Vorschläge aus deiner Sammlung</Text>
        {ranked.length === 0 && <Text style={F.small}>Keine passenden Rezepte in der Sammlung – erzeuge neue Vorschläge.</Text>}
        {ranked.map((x) => (
          <View key={x.recipe.id} style={{ padding: S.sm, borderRadius: R.md, backgroundColor: C.sand, gap: 4 }}>
            <Row style={{ flexWrap: 'nowrap' }}>
              <Text style={[F.body, { flex: 1, fontFamily: FONT[700] }]}>{x.recipe.title}</Text>
              <Button small kind={ev.recipes.some((r) => r.recipeId === x.recipe.id) ? 'soft' : 'accent'} label={ev.recipes.some((r) => r.recipeId === x.recipe.id) ? 'Gewählt' : 'Wählen'} onPress={() => addRecipe(x.recipe)} />
            </Row>
            <Text style={F.tiny}>
              {SUITABILITY_LABEL[x.status]}
              {x.costEUR ? ` · ca. ${fmtNum(x.costEUR)} €` : ''} · {x.reasons.join(' · ')}
            </Text>
          </View>
        ))}
        <Button kind="soft" icon="sparkles-outline" label={showGen ? 'Andere neue Vorschläge' : 'Neue Rezepte erzeugen'} onPress={() => (showGen ? setGenSeed(genSeed + 1) : setShowGen(true))} testID="event-generate" />
        {generated.map((r) => (
          <View key={r.id} style={{ padding: S.sm, borderRadius: R.md, borderWidth: 1, borderColor: C.line, gap: 4 }}>
            <Text style={[F.body, { fontFamily: FONT[700] }]}>{r.title}</Text>
            <Text style={F.tiny}>{r.ingredients.map((i) => i.name).join(', ')}</Text>
            <Button
              small
              kind="accent"
              label="Speichern & wählen"
              onPress={() => {
                upsertRecipe(r);
                addRecipe(r);
                ui.showToast(`„${r.title}“ gespeichert`);
              }}
            />
          </View>
        ))}
      </Card>
      {must.histamine && <Notice tone="warn" icon="alert-circle-outline" text="Histaminarm: Speisen frisch zubereiten, nicht mehrere Tage im Kühlschrank lagern, beim Transport kühlen. Verträglichkeit kann nicht garantiert werden." />}
    </Sheet>
  );
}
