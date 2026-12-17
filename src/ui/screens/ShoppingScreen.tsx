import { rulesOf } from '../../domain/rules';
import { Ionicons } from '@expo/vector-icons';
import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { DAY_SHORT, weekLabel } from '../../domain/dates';
import { eventSources, occurrencesInWeek } from '../../domain/events';
import { familyMealSources } from '../../domain/familyPlan';
import { useFamily } from '../../store/family';
import { useAllRecipes, useFamilyCtx } from '../people';
import { useWeekData } from '../weekData';
import { AISLES, FOODS, FOOD_BY_ID, normalizeName } from '../../domain/foods';
import { IngredientSource, ShoppingItem, bringExportText, filterSources, planSources, buildShoppingList, effectivePack, itemQtyText, leftoverHints } from '../../domain/shopping';
import { GLUTEN_NOTE, CELIAC_NOTE } from '../../domain/rules';
import { PantryItem, Unit } from '../../domain/types';
import { fmtNum, fmtQty } from '../../domain/units';
import { useStore } from '../../store/store';
import { Button, Card, Chip, Empty, Field, IconButton, Notice, Row, SectionTitle, Segmented, Tag } from '../components';
import { useLayout, useShoppingPlan } from '../hooks';
import { C, F, R, S, FONT } from '../theme';
import { shareText, useUi } from '../uiStore';
import { FoodDot } from '../FoodDot';

const PANTRY_UNITS: Unit[] = ['g', 'kg', 'ml', 'l', 'Stück', 'Päckchen', 'Packung', 'Dose', 'Glas', 'Becher'];
const toNum = (s: string) => {
  const n = Number(s.trim().replace(',', '.'));
  return s.trim() && Number.isFinite(n) && n >= 0 ? n : undefined;
};

/** Optional gerundete Einkaufsmenge (Packungen) */
function roundedText(it: ShoppingItem) {
  return it.lines
    .filter((l) => l.toBuy > 1e-6 && l.buy !== undefined && l.pack)
    .map((l) => `${l.packs} × ${fmtQty(l.pack!.amount, l.pack!.unit)}`)
    .join(' + ');
}
/** Exakter Bedarf nach Abzug des Vorrats */
const exactText = (it: ShoppingItem) => itemQtyText(it, 'toBuy');

/** Vorrat abhängig vom Bereich: persönlich oder Familienvorrat (synchronisiert). */
interface PantryApi {
  items: PantryItem[];
  set: (p: PantryItem) => void;
  remove: (key: string) => void;
  family: boolean;
}

function usePantryApi(family: boolean): PantryApi {
  const mine = useStore((s) => s.pantry);
  const setMine = useStore((s) => s.setPantry);
  const removeMine = useStore((s) => s.removePantry);
  const famPantry = useFamily((s) => s.pantry);
  const setFam = useFamily((s) => s.setPantry);
  const removeFam = useFamily((s) => s.removePantry);
  return useMemo(
    () => (family ? { items: Object.values(famPantry), set: setFam, remove: removeFam, family } : { items: mine, set: setMine, remove: removeMine, family }),
    [family, famPantry, mine, setFam, removeFam, setMine, removeMine],
  );
}

type SourceFilter = { kind: 'all' } | { kind: 'person'; id: string } | { kind: 'event'; id: string };

export function ShoppingScreen() {
  const { plan: personalPlan, isDraft, week } = useShoppingPlan();
  const store = useStore();
  const ui = useUi();
  const { tablet } = useLayout();
  const fam = useFamilyCtx();
  const recipes = useAllRecipes();
  const data = useWeekData(week);
  const famChecked = useFamily((s) => s.checked[week]);
  const toggleFam = useFamily((s) => s.toggleChecked);
  const famPlan = data.familyPlan;
  const [scope, setScope] = useState<'me' | 'family'>(fam.active && famPlan ? 'family' : 'me');
  const family = fam.active && scope === 'family';
  const pantryApi = usePantryApi(family);
  const [tab, setTab] = useState<'list' | 'pantry'>('list');
  const [openKey, setOpenKey] = useState<string | null>(null);
  const [filter, setFilter] = useState<SourceFilter>({ kind: 'all' });
  const people = store.profile.people ?? 1;

  // Alle Quellen der Woche: Mahlzeiten, Meal-Prep-Chargen, Events, Brotdosen
  const allSources = useMemo(() => {
    const out: IngredientSource[] = [];
    if (family && famPlan) {
      out.push(...familyMealSources(famPlan, recipes, fam.diners));
      out.push(...planSources({ ...famPlan, entries: famPlan.entries.filter((e) => !e.people?.length) }, recipes, people));
    } else if (personalPlan) {
      out.push(...planSources(personalPlan, recipes, people).map((src) => ({ ...src, people: src.people.length ? src.people : [fam.myId] })));
    }
    for (const ev of data.events) {
      const mine = ev.responsible === fam.myId || ev.responsible === 'me' || !ev.responsible;
      if (!family && !mine) continue;
      for (const occ of occurrencesInWeek(ev, week)) out.push(...eventSources(ev, occ.date, occ.day, recipes));
    }
    if (family) {
      for (const lb of data.lunchboxes) {
        for (const d of lb.days) {
          out.push({
            id: `lunch:${lb.memberId}:${d.day}`,
            kind: 'lunchbox',
            label: `Brotdose ${lb.name} (${DAY_SHORT[d.day]})`,
            ingredients: d.items.map((it, i) => ({ id: `${lb.memberId}${d.day}${i}`, name: it.name, foodId: it.foodId, amount: it.grams, unit: 'g' as Unit })),
            people: [lb.memberId],
          });
        }
      }
    }
    return out;
  }, [family, famPlan, personalPlan, recipes, fam, people, data, week]);

  const sources = useMemo(
    () => (filter.kind === 'person' ? filterSources(allSources, { personId: filter.id }) : filter.kind === 'event' ? filterSources(allSources, { eventId: filter.id }) : allSources),
    [allSources, filter],
  );
  const plan = family ? famPlan : personalPlan;
  const items = useMemo(() => (sources.length ? buildShoppingList(undefined, recipes, pantryApi.items, store.packs, people, sources) : []), [sources, recipes, pantryApi.items, store.packs, people]);
  const rules = rulesOf(store.profile);
  const checked = (family ? famChecked : store.checked[week]) ?? {};
  const toggle = (key: string, sig: string) => (family ? toggleFam(week, key, sig) : store.toggleChecked(week, key, sig));
  const plannedIds = useMemo(() => new Set(plan?.entries.map((e) => e.recipeId) ?? []), [plan]);
  const hints = useMemo(() => leftoverHints(items, Object.values(recipes), plannedIds), [items, recipes, plannedIds]);
  const toBuy = items.filter((i) => i.needsPurchase);
  const covered = items.filter((i) => !i.basic && !i.needsPurchase);
  const basics = items.filter((i) => i.basic);
  const doneCount = toBuy.filter((i) => checked[i.key] === i.sig).length;
  const personIds = useMemo(() => [...new Set(allSources.flatMap((x) => x.people))].filter((id) => fam.names[id] || id === fam.myId), [allSources, fam]);
  const eventIds = useMemo(() => [...new Set(allSources.map((x) => x.eventId).filter(Boolean) as string[])], [allSources]);
  const eventTitle = (id: string) => data.events.find((e) => e.id === id)?.title ?? 'Event';
  const shopper = family && famPlan?.shopper ? fam.names[famPlan.shopper] : undefined;

  const listText = () => {
    const out = [`🛒 Einkaufsliste ${weekLabel(week)}`, ''];
    for (const aisle of AISLES) {
      const its = toBuy.filter((i) => i.aisle === aisle);
      if (!its.length) continue;
      out.push(aisle.toUpperCase());
      for (const i of its) {
        const r = roundedText(i);
        out.push(`${checked[i.key] === i.sig ? '☑' : '☐'} ${i.name}: ${exactText(i) || 'Menge prüfen'}${r ? ` (gerundet: ${r})` : ''}`);
      }
      out.push('');
    }
    if (basics.length) out.push(`Vorrat prüfen: ${basics.map((b) => b.name).join(', ')}`, '');
    out.push('Geteilt mit Prepmeup');
    return out.join('\n');
  };

  return (
    <ScrollView contentContainerStyle={{ padding: tablet ? S.xl : S.lg, gap: S.lg, paddingBottom: 48, maxWidth: 980, width: '100%', alignSelf: 'center' }} keyboardShouldPersistTaps="handled">
      <Row style={{ justifyContent: 'space-between' }}>
        <View style={{ flexShrink: 1 }}>
          <Text style={F.title} accessibilityRole="header">
            Einkauf
          </Text>
          <Text style={F.small}>Woche {weekLabel(week)}</Text>
        </View>
        {items.length > 0 && (
          <Row gap={6}>
            <Button testID="share-list" icon="share-outline" label="Liste teilen" kind="soft" small onPress={() => shareText('Einkaufsliste', listText())} />
            <Button
              testID="bring-export"
              icon="copy-outline"
              label="Bring!-Export"
              kind="soft"
              small
              a11y="Bring!-Export: Liste als kopierbaren Text anzeigen"
              onPress={() =>
                ui.open({
                  type: 'share',
                  title: 'Bring!-Export',
                  text: bringExportText(items, { skip: new Set(toBuy.filter((i) => checked[i.key] === i.sig).map((i) => i.key)) }),
                  hint: 'Eine Zutat mit Gesamtmenge pro Zeile, ohne Duplikate. Text kopieren und in Bring! in eine Liste einfügen – es gibt keine direkte Synchronisierung.',
                })
              }
            />
            <Button testID="print-open" icon="print-outline" label="Drucken" kind="soft" small a11y="Druckansicht DIN A4 öffnen" onPress={() => ui.open({ type: 'print' })} />
          </Row>
        )}
      </Row>
      {fam.active && (
        <Segmented
          label="Liste"
          value={scope}
          onChange={(v) => { setScope(v); setFilter({ kind: 'all' }); }}
          options={[
            { value: 'me', label: 'Meine Liste' },
            { value: 'family', label: 'Familienliste' },
          ]}
        />
      )}
      {family && <Notice icon="sync-outline" text={`Gemeinsame Liste: Mengen aller Familienmitglieder werden zusammengeführt und summiert; Haken und Vorrat werden live geteilt.${shopper ? ` Einkauf: ${shopper}${famPlan?.shopDay !== undefined ? ` am ${DAY_SHORT[famPlan.shopDay]}` : ''}.` : ''}`} />}
      {!family && people > 1 && <Notice icon="people-outline" text={`Mengen für ${people} Personen.`} />}
      {(personIds.length > 1 || eventIds.length > 0) && tab === 'list' && (
        <View style={{ gap: 6 }} testID="shop-filter">
          <Text style={F.eyebrow}>Filtern</Text>
          <Row gap={6}>
            <Chip label="Alles" selected={filter.kind === 'all'} onPress={() => setFilter({ kind: 'all' })} />
            {personIds.length > 1 && personIds.map((id) => (
              <Chip key={id} icon="person-outline" label={fam.names[id] ?? 'Ich'} selected={filter.kind === 'person' && filter.id === id} onPress={() => setFilter({ kind: 'person', id })} />
            ))}
            {eventIds.map((id) => (
              <Chip key={id} icon="calendar-outline" label={eventTitle(id)} selected={filter.kind === 'event' && filter.id === id} onPress={() => setFilter({ kind: 'event', id })} />
            ))}
          </Row>
        </View>
      )}
      {!family && isDraft && <Notice icon="information-circle-outline" text="Basiert auf dem Wochenentwurf. Sobald du einen Plan übernimmst, gilt dieser." />}
      <Segmented
        label="Bereich"
        value={tab}
        onChange={setTab}
        options={[
          { value: 'list', label: 'Einkaufsliste' },
          { value: 'pantry', label: `${family ? 'Familienvorrat' : 'Vorrat'} (${pantryApi.items.length})` },
        ]}
      />
      {tab === 'pantry' ? (
        <PantryEditor api={pantryApi} />
      ) : items.length === 0 ? (
        <Empty icon="cart-outline" title="Noch nichts zu kaufen" text="Plane Mahlzeiten in der Woche – die Einkaufsliste entsteht automatisch." action={<Button label="Zur Woche" onPress={() => ui.setTab('woche')} />} />
      ) : (
        <>
          <Row gap={S.lg} style={{ alignItems: 'flex-start' }}>
            <Big n={toBuy.length - doneCount} label="noch zu kaufen" accent />
            <Big n={doneCount} label="abgehakt" />
            <Big n={covered.length} label="aus Vorrat gedeckt" />
          </Row>
          {AISLES.map((aisle) => {
            const its = toBuy.filter((i) => i.aisle === aisle);
            if (!its.length) return null;
            return (
              <View key={aisle} style={{ gap: S.sm }}>
                <Text style={F.h3} accessibilityRole="header">
                  {aisle}
                </Text>
                {its.map((it) => (
                  <ItemRow key={it.key} it={it} done={checked[it.key] === it.sig} open={openKey === it.key} onOpen={() => setOpenKey(openKey === it.key ? null : it.key)} onToggle={() => toggle(it.key, it.sig)} pantryApi={pantryApi} names={fam.names} />
                ))}
              </View>
            );
          })}
          {covered.length > 0 && (
            <View style={{ gap: S.sm }}>
              <Text style={F.h3}>Schon vorhanden</Text>
              {covered.map((it) => (
                <ItemRow key={it.key} it={it} done open={openKey === it.key} onOpen={() => setOpenKey(openKey === it.key ? null : it.key)} covered pantryApi={pantryApi} names={fam.names} />
              ))}
            </View>
          )}
          {rules?.strictGluten && (
            <Notice tone="pink" icon="shield-checkmark-outline" text={`${GLUTEN_NOTE}${rules.celiac ? ' ' + CELIAC_NOTE : ''}`} />
          )}
          {basics.length > 0 && (
            <Card>
              <SectionTitle title="Gewürze & Basics" sub="Mengen sind klein – bitte nur Vorrat prüfen." />
              <Text style={F.body}>{basics.map((b) => b.name).join(', ')}</Text>
            </Card>
          )}
          {hints.length > 0 && (
            <Card testID="leftovers">
              <SectionTitle title="Reste clever verwerten" sub="Voraussichtliche Reste aus Packungen und Vorrat" />
              {hints.map((h) => (
                <View key={h.key} style={{ gap: 6, borderTopWidth: 1, borderTopColor: C.line, paddingTop: S.sm }}>
                  <Text style={F.body}>{h.text}</Text>
                  <Row gap={6}>
                    {h.recipes.map((r) => (
                      <Chip key={r.id} label={`${r.title} (${r.uses})`} icon="restaurant-outline" onPress={() => { ui.setTab('rezepte'); ui.selectRecipe(r.id); if (!tablet) ui.push({ name: 'recipe', id: r.id }); }} />
                    ))}
                  </Row>
                </View>
              ))}
            </Card>
          )}
        </>
      )}
    </ScrollView>
  );
}

function Big({ n, label, accent }: { n: number; label: string; accent?: boolean }) {
  return (
    <View style={{ flex: 1, minWidth: 90 }}>
      <Text style={[F.title, F.num, accent && { color: C.navy, textDecorationLine: 'underline', textDecorationColor: C.pink }]}>{n}</Text>
      <Text style={F.small}>{label}</Text>
    </View>
  );
}

function ItemRow({ it, done, open, onOpen, onToggle, covered, pantryApi, names }: { it: ShoppingItem; done: boolean; open: boolean; onOpen: () => void; onToggle?: () => void; covered?: boolean; pantryApi: PantryApi; names: Record<string, string> }) {
  const store = useStore();
  const pantry = pantryApi.items.find((p) => p.foodKey === it.key);
  const food = FOOD_BY_ID[it.key];
  const pack = effectivePack(it.key, food, store.packs);
  const [have, setHave] = useState(pantry ? String(pantry.amount).replace('.', ',') : '');
  const [haveUnit, setHaveUnit] = useState<Unit>(pantry?.unit ?? ((it.lines[0]?.unit as Unit) === 'Stück' ? 'Stück' : (it.lines[0]?.unit as Unit) ?? 'g'));
  const [packAmt, setPackAmt] = useState(pack ? String(pack.amount) : '');
  const [packUnit, setPackUnit] = useState<Unit>(pack?.unit ?? 'g');
  return (
    <View testID={`shop-${it.key}`} style={{ backgroundColor: C.card, borderRadius: R.md, borderWidth: 1, borderColor: C.line, overflow: 'hidden' }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: S.sm, padding: S.sm }}>
        {onToggle ? (
          <Pressable
            testID={`check-${it.key}`}
            accessibilityRole="checkbox"
            aria-checked={done}
            accessibilityLabel={`${it.name} ${done ? 'abgehakt' : 'nicht abgehakt'}`}
            onPress={onToggle}
            style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}
          >
            <Ionicons name={done ? 'checkbox' : 'square-outline'} size={28} color={done ? C.navy : C.muted} />
          </Pressable>
        ) : (
          <View style={{ width: 44, alignItems: 'center' }}>
            <Ionicons name="home-outline" size={22} color={C.navy} accessibilityLabel="Im Vorrat" />
          </View>
        )}
        <FoodDot foodId={food?.id} name={it.name} />
        <Pressable onPress={onOpen} accessibilityRole="button" accessibilityLabel={`${it.name} Details, Vorrat und Packungsgröße`} style={{ flex: 1, gap: 2, minHeight: 44, justifyContent: 'center' }}>
          <Row style={{ justifyContent: 'space-between' }}>
            <Text style={[F.h3, { flex: 1 }, done && !covered && { textDecorationLine: 'line-through', color: C.muted }]} numberOfLines={2}>
              {it.name}
            </Text>
            <Text style={[F.body, F.num, { fontFamily: FONT[800] }]} testID={`buy-${it.key}`}>
              {covered ? 'vorhanden' : exactText(it) || 'Menge prüfen'}
            </Text>
          </Row>
          {!covered && roundedText(it) ? (
            <Text style={[F.tiny, F.num, { color: C.navy }]} testID={`rounded-${it.key}`}>
              Optional gerundet: {roundedText(it)}
            </Text>
          ) : null}
          {it.lines.map((l) => (
            <Text key={l.unit} style={[F.tiny, F.num]}>
              Bedarf exakt {fmtQty(l.need, l.unit)} · Vorrat {fmtQty(l.have, l.unit)} · kaufen {fmtQty(l.toBuy, l.unit)}
              {l.leftover > 0.5 ? ` · Rest ≈ ${fmtQty(l.leftover, l.unit)}` : ''}
            </Text>
          ))}
          <Row gap={6}>
            {it.amountMissing && <Tag label="Menge im Rezept unklar" tone="warn" />}
            {it.fromOpenPack && <Tag label="Angebrochene Packung" tone="pink" />}
          </Row>
        </Pressable>
        <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={18} color={C.muted} />
      </View>
      {open && (
        <View style={{ padding: S.md, gap: S.md, backgroundColor: C.sand }}>
          <View style={{ gap: 2 }} testID={`sources-${it.key}`}>
            <Text style={[F.small, { fontFamily: FONT[700], color: C.navy }]}>Herkunft</Text>
            {(it.sources.length ? it.sources : it.usedIn.map((u) => ({ id: u, label: u, people: [] as string[], kind: 'meal' as const }))).map((src) => (
              <Text key={src.id} style={F.tiny}>
                • {src.label}
                {src.people.length ? ` – ${src.people.map((p) => names[p] ?? (p === 'me' ? 'Ich' : '')).filter(Boolean).join(', ')}` : ''}
              </Text>
            ))}
          </View>
          <Text style={[F.small, { fontFamily: FONT[700], color: C.navy }]}>{pantryApi.family ? 'Familienvorrat' : 'Vorrat'}</Text>
          <Row>
            <TextInput testID={`have-${it.key}`} value={have} onChangeText={setHave} keyboardType="decimal-pad" placeholder="0" accessibilityLabel={`Vorrat ${it.name}`} style={inp} />
            {PANTRY_UNITS.map((u) => (
              <Chip key={u} label={u} selected={haveUnit === u} onPress={() => setHaveUnit(u)} />
            ))}
          </Row>
          <Row>
            <Chip label="Packung ist geöffnet" selected={!!pantry?.opened} onPress={() => pantryApi.set({ foodKey: it.key, name: it.name, amount: toNum(have) ?? pantry?.amount ?? 0, unit: haveUnit, opened: !pantry?.opened })} />
            <Button
              testID={`save-have-${it.key}`}
              label="Vorrat speichern"
              small
              onPress={() => {
                const a = toNum(have);
                if (a === undefined || a === 0) pantryApi.remove(it.key);
                else pantryApi.set({ foodKey: it.key, name: it.name, amount: a, unit: haveUnit, opened: pantry?.opened ?? false });
              }}
            />
          </Row>
          <Text style={[F.small, { fontFamily: FONT[700], color: C.navy }]}>Packungsgröße (optional)</Text>
          <Row>
            <TextInput value={packAmt} onChangeText={setPackAmt} keyboardType="decimal-pad" placeholder="z. B. 500" accessibilityLabel={`Packungsgröße ${it.name}`} style={inp} />
            {PANTRY_UNITS.map((u) => (
              <Chip key={u} label={u} selected={packUnit === u} onPress={() => setPackUnit(u)} />
            ))}
          </Row>
          <Row>
            <Button label="Packung speichern" small kind="soft" onPress={() => { const a = toNum(packAmt); store.setPack(it.key, a ? { amount: a, unit: packUnit } : null); }} />
            <Button label="Ohne Packungsgröße" small kind="ghost" onPress={() => { setPackAmt(''); store.setPack(it.key, null); }} />
          </Row>
        </View>
      )}
    </View>
  );
}

function PantryEditor({ api }: { api: PantryApi }) {
  const [q, setQ] = useState('');
  const [amount, setAmount] = useState('');
  const [unit, setUnit] = useState<Unit>('g');
  const [opened, setOpened] = useState(false);
  const [sel, setSel] = useState<string | undefined>();
  const matches = useMemo(() => {
    const n = normalizeName(q);
    if (!n) return [];
    return FOODS.filter((f) => !f.generic && (normalizeName(f.name).includes(n) || f.aliases.some((a) => a.includes(n)))).slice(0, 8);
  }, [q]);
  return (
    <View style={{ gap: S.lg }}>
      <Notice text="Vorräte werden von der Einkaufsliste abgezogen. Geöffnete Packungen bevorzugt der Wochenvorschlag, damit sie aufgebraucht werden." />
      <Card>
        <SectionTitle title="Vorrat hinzufügen" />
        <Field label="Lebensmittel" value={q} onChangeText={(v) => { setQ(v); setSel(undefined); }} placeholder="z. B. Skyr, Haferflocken" testID="pantry-search" />
        <Row gap={6}>
          {matches.map((f) => (
            <Chip key={f.id} label={f.name} selected={sel === f.id} onPress={() => { setSel(f.id); setQ(f.name); if (f.pack) setUnit(f.pack.unit); }} />
          ))}
        </Row>
        <Row>
          <TextInput value={amount} onChangeText={setAmount} keyboardType="decimal-pad" placeholder="Menge" accessibilityLabel="Menge" style={inp} testID="pantry-amount" />
          {PANTRY_UNITS.map((u) => (
            <Chip key={u} label={u} selected={unit === u} onPress={() => setUnit(u)} />
          ))}
        </Row>
        <Row>
          <Chip label="Packung ist geöffnet" selected={opened} onPress={() => setOpened(!opened)} />
          <Button
            testID="pantry-add"
            icon="add"
            label="Hinzufügen"
            small
            disabled={!q.trim() || toNum(amount) === undefined}
            onPress={() => {
              const key = sel ?? 'name:' + normalizeName(q);
              api.set({ foodKey: key, name: sel ? FOOD_BY_ID[sel].name : q.trim(), amount: toNum(amount)!, unit, opened });
              setQ('');
              setAmount('');
              setSel(undefined);
              setOpened(false);
            }}
          />
        </Row>
      </Card>
      {api.family && <Notice icon="people-outline" text="Familienvorrat: für alle Mitglieder sichtbar und wird von der Familienliste abgezogen." />}
      {api.items.length === 0 ? (
        <Empty icon="home-outline" title="Vorrat ist leer" text="Trage ein, was du schon zu Hause hast – das spart Einkäufe und Reste." />
      ) : (
        api.items
          .slice()
          .sort((a, b) => a.name.localeCompare(b.name, 'de'))
          .map((p) => (
            <Row key={p.foodKey} style={{ backgroundColor: C.card, padding: S.md, borderRadius: R.md, justifyContent: 'space-between' }}>
              <View style={{ flex: 1 }}>
                <Text style={F.h3}>{p.name}</Text>
                <Text style={[F.small, F.num]}>
                  {fmtNum(p.amount, 2)} {p.unit}
                  {p.opened ? ' · geöffnet' : ''}
                </Text>
              </View>
              <Chip label="Geöffnet" selected={p.opened} onPress={() => api.set({ ...p, opened: !p.opened })} />
              <IconButton icon="trash-outline" label={`${p.name} aus Vorrat entfernen`} onPress={() => api.remove(p.foodKey)} />
            </Row>
          ))
      )}
    </View>
  );
}

const inp = {
  width: 96,
  minHeight: 44,
  borderRadius: R.sm,
  borderWidth: 1.5,
  borderColor: C.line,
  backgroundColor: C.white,
  paddingHorizontal: 10,
  fontSize: 16,
  color: C.navy,
} as const;
