import { rulesOf } from '../../domain/rules';
import { ITEMS_DOC, decodeItems, visibleIn } from '../../domain/shopItems';
import { AddItemSheet, ItemRow, PantryApi, WARM, toNum, totalText } from '../ShopParts';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { DAY_SHORT, addDays, weekLabel, weekStartOf } from '../../domain/dates';
import { dayLabel } from '../../domain/freshness';
import { eventSources, occurrencesInWeek } from '../../domain/events';
import { familyMealSources } from '../../domain/familyPlan';
import { useFamily } from '../../store/family';
import { useAllRecipes, useFamilyCtx } from '../people';
import { useWeekData } from '../weekData';
import { AISLES, FOODS, FOOD_BY_ID, normalizeName } from '../../domain/foods';
import { IngredientSource, ItemPart, PREP_SHOP_KEY, ShoppingItem, bringExportText, filterSources, groupByTrip, prepShopOverrides, usesText, planSources, buildShoppingList, leftoverHints, weekShoppingSources } from '../../domain/shopping';
import { fridgeDays } from '../../domain/mealprep';
import { GLUTEN_NOTE, CELIAC_NOTE } from '../../domain/rules';
import { PantryItem, ShopItem, Unit, WeekPlan } from '../../domain/types';
import { fmtNum } from '../../domain/units';
import { useStore } from '../../store/store';
import { Button, Card, Chip, Empty, Field, IconButton, Notice, Row, SectionTitle, Segmented } from '../components';
import { useLayout, useShoppingPlan } from '../hooks';
import { C, F, FONT, R, S } from '../theme';
import { shareText, useUi } from '../uiStore';

const PANTRY_UNITS: Unit[] = ['g', 'kg', 'ml', 'l', 'Stück', 'Päckchen', 'Packung', 'Dose', 'Glas', 'Becher'];

/** Eigene Artikel: persönlich oder in der Familienliste (synchronisiert, je Artikel ein Feld). */
function useShopItems(family: boolean) {
  const mineRaw = useStore((s) => s.checked[ITEMS_DOC]);
  const famRaw = useFamily((s) => s.checked[ITEMS_DOC]);
  const setMine = useStore((s) => s.setChecked);
  const setFam = useFamily((s) => s.setChecked);
  const raw = family ? famRaw : mineRaw;
  const set = family ? setFam : setMine;
  const all = useMemo(() => decodeItems(raw), [raw]);
  return useMemo(
    () => ({
      all,
      save: (it: ShopItem) => set(ITEMS_DOC, it.id, JSON.stringify({ ...it, updatedAt: Date.now() })),
      remove: (id: string) => set(ITEMS_DOC, id, undefined),
    }),
    [all, set],
  );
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
  const setFamChecked = useFamily((s) => s.setChecked);
  const famPlan = data.familyPlan;
  const [scope, setScope] = useState<'me' | 'family'>(fam.active && famPlan ? 'family' : 'me');
  const family = fam.active && scope === 'family';
  const pantryApi = usePantryApi(family);
  const [tab, setTab] = useState<'list' | 'pantry'>('list');
  const [openKey, setOpenKey] = useState<string | null>(null);
  const [filter, setFilter] = useState<SourceFilter>({ kind: 'all' });
  const [view, setView] = useState<'aisle' | 'day'>('aisle');
  const [shopEdit, setShopEdit] = useState<number | null>(null);
  const [editing, setEditing] = useState<ShopItem | 'new' | null>(null);
  const shopItems = useShopItems(family);
  const manual = useMemo(() => shopItems.all.filter((m) => visibleIn(m, week)), [shopItems.all, week]);
  const people = store.profile.people ?? 1;

  // Alle Quellen der Woche: Mahlzeiten, Meal-Prep-Chargen, Events, Brotdosen
  // Meal Prep: Einkauf am Vortag (oder eigener Tag); Meal Preps der Folgewoche, deren Einkauf in diese Woche fällt, kommen hierher
  const nextWeek = weekStartOf(addDays(week, 7));
  const prevWeek = weekStartOf(addDays(week, -7));
  const nextData = useWeekData(nextWeek);
  const famCheckedNext = useFamily((s) => s.checked[nextWeek]);
  const myCheckedNext = useStore((s) => s.checked[nextWeek]);
  const checkedNow = (family ? famChecked : store.checked[week]) ?? {};
  const checkedNext = (family ? famCheckedNext : myCheckedNext) ?? {};
  const overNow = useMemo(() => prepShopOverrides(checkedNow), [checkedNow]);
  const overNext = useMemo(() => prepShopOverrides(checkedNext), [checkedNext]);
  const planPart = useMemo(() => {
    const of = (p: WeekPlan | undefined, fp: WeekPlan | undefined, prepShop: Record<number, number>): IngredientSource[] => {
      if (family && fp) return [...familyMealSources(fp, recipes, fam.diners), ...planSources(fp, recipes, people, { prepShop, onlyUnassigned: true })];
      if (!family && p) return planSources(p, recipes, people, { prepShop }).map((src) => ({ ...src, people: src.people.length ? src.people : [fam.myId] }));
      return [];
    };
    return weekShoppingSources(of(personalPlan, famPlan, overNow), of(nextData.personalPlan, nextData.familyPlan, overNext));
  }, [family, famPlan, personalPlan, nextData, recipes, fam, people, overNow, overNext]);
  /** Einkaufstag für ein Meal Prep ändern (Tag in dieser Woche; undefined = automatisch Vortag) */
  const setPrepShop = (prepDay: number, shopDay?: number) => {
    const set = family ? setFamChecked : store.setChecked;
    set(week, PREP_SHOP_KEY + prepDay, shopDay === undefined ? undefined : String(shopDay));
    set(nextWeek, PREP_SHOP_KEY + (prepDay - 7), shopDay === undefined ? undefined : String(shopDay - 7));
  };

  const allSources = useMemo(() => {
    const out: IngredientSource[] = [...planPart.sources];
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
            recipeTitle: `Brotdose ${lb.name}`,
            day: d.day,
            ingredients: d.items.map((it, i) => ({ id: `${lb.memberId}${d.day}${i}`, name: it.name, foodId: it.foodId, amount: it.grams, unit: 'g' as Unit })),
            people: [lb.memberId],
          });
        }
      }
    }
    return out;
  }, [family, planPart, recipes, fam, data, week]);

  const sources = useMemo(
    () => (filter.kind === 'person' ? filterSources(allSources, { personId: filter.id }) : filter.kind === 'event' ? filterSources(allSources, { eventId: filter.id }) : allSources),
    [allSources, filter],
  );
  const plan = family ? famPlan : personalPlan;
  const rules = rulesOf(store.profile);
  const histamine = rules.histamine !== 'off';
  const shopManual = filter.kind === 'all' ? manual : [];
  const items = useMemo(
    () => (sources.length || shopManual.length ? buildShoppingList(undefined, recipes, pantryApi.items, store.packs, people, sources, { shopDay: plan?.shopDay, histamine, manual: shopManual, keepDays: fridgeDays(store.profile) }) : []),
    [sources, recipes, pantryApi.items, store.packs, people, plan?.shopDay, histamine, shopManual],
  );
  const checked = checkedNow;
  const setChecked = family ? setFamChecked : store.setChecked;
  const isDone = (parts: ItemPart[]) => parts.length > 0 && parts.every((p) => checked[p.key] === p.sig);
  const itemDone = (it: ShoppingItem) => isDone(it.parts);
  /** Abhaken: einzelne Einkäufe oder den ganzen Artikel; eigene Artikel gelten als erledigt, wenn alles abgehakt ist */
  const toggleParts = (it: ShoppingItem, parts: ItemPart[]) => {
    const on = !isDone(parts);
    const next = { ...checked };
    for (const p of parts) {
      setChecked(week, p.key, on ? p.sig : undefined);
      if (on) next[p.key] = p.sig;
      else delete next[p.key];
    }
    const all = it.parts.every((p) => next[p.key] === p.sig);
    for (const m of it.manual) if (!!m.done !== all) shopItems.save({ ...m, done: all || undefined, doneWeek: all ? week : undefined });
  };
  const openRecipe = (id: string) => ui.openRecipe(id, { force: true });
  const rowProps = (it: ShoppingItem) => ({
    it,
    isDone,
    onToggle: (parts: ItemPart[]) => toggleParts(it, parts),
    pantryApi,
    names: fam.names,
    openRecipe,
    onEditManual: (m: ShopItem) => setEditing(m),
    onDeleteManual: (m: ShopItem) => shopItems.remove(m.id),
  });
  const previousNames = useMemo(() => [...new Set(shopItems.all.map((m) => m.name))], [shopItems.all]);
  const saveItem = (v: Pick<ShopItem, 'name' | 'amount' | 'unit' | 'aisle' | 'day'>) => {
    const now = Date.now();
    if (editing && editing !== 'new') shopItems.save({ ...editing, ...v });
    else shopItems.save({ id: `si${now.toString(36)}${Math.random().toString(36).slice(2, 6)}`, ...v, week, createdAt: now, updatedAt: now });
    setEditing(null);
  };
  const plannedIds = useMemo(() => new Set(plan?.entries.map((e) => e.recipeId) ?? []), [plan]);
  const hints = useMemo(() => leftoverHints(items, Object.values(recipes), plannedIds), [items, recipes, plannedIds]);
  const toBuy = items.filter((i) => i.needsPurchase);
  const covered = items.filter((i) => !i.basic && !i.needsPurchase);
  const basics = items.filter((i) => i.basic);
  const doneCount = toBuy.filter(itemDone).length;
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
        const t = totalText(i);
        out.push(`${itemDone(i) ? '☑' : '☐'} ${i.name}${t ? `: ${t}` : ''}`);
        const u = usesText(i.uses);
        if (u) out.push(`   ${u}`);
        if (i.prepHint) out.push(`   🍲 ${i.prepHint}`);
        if (i.hint) out.push(`   ⏱ ${i.hint}`);
      }
      out.push('');
    }
    if (basics.length) out.push(`Vorrat prüfen: ${basics.map((b) => b.name).join(', ')}`, '');
    out.push('Geteilt mit Prepmeup');
    return out.join('\n');
  };

  return (
    <ScrollView contentContainerStyle={{ padding: tablet ? S.xl : S.lg, gap: S.lg, paddingBottom: 48, maxWidth: 980, width: '100%', alignSelf: 'center' }} keyboardShouldPersistTaps="handled">
      <View style={{ gap: S.sm }}>
        <Row style={{ justifyContent: 'space-between', alignItems: 'center', flexWrap: 'nowrap' }}>
          <View style={{ flexShrink: 1 }}>
            <Text style={F.title} accessibilityRole="header">
              Einkaufsliste
            </Text>
            <Text style={F.small}>Woche {weekLabel(week)}</Text>
          </View>
          {tab === 'list' && <Button testID="add-item" icon="add" label="Artikel" kind="primary" a11y="Eigenen Artikel zur Einkaufsliste hinzufügen" onPress={() => setEditing('new')} />}
        </Row>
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
                  text: bringExportText(items, { skip: new Set(toBuy.filter(itemDone).map((i) => i.key)) }),
                  hint: 'Eine Zutat mit Gesamtmenge pro Zeile, ohne Duplikate. Text kopieren und in Bring! in eine Liste einfügen – es gibt keine direkte Synchronisierung.',
                })
              }
            />
            <Button testID="print-open" icon="print-outline" label="Drucken" kind="soft" small a11y="Druckansicht DIN A4 öffnen" onPress={() => ui.open({ type: 'print' })} />
          </Row>
        )}
      </View>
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
      ) : (
        <>
          {planPart.movedToPrev.length > 0 && (
            <Row gap={8} testID="prep-in-prev-week" style={{ alignItems: 'center' }}>
              <MaterialCommunityIcons name="pot-steam-outline" size={18} color={WARM} accessibilityElementsHidden />
              <Text style={[F.small, { flex: 1, color: C.navy }]}>
                Einkauf fürs Meal Prep am {[...new Set(planPart.movedToPrev.map((x) => x.prepDay ?? -1))].map((d) => `${DAY_SHORT[(d + 7) % 7]}.`).join(', ')} steht in der Liste der Vorwoche.
              </Text>
              <Button testID="go-prev-week" small kind="soft" label="Zur Vorwoche" onPress={() => ui.setWeek(prevWeek)} />
            </Row>
          )}
          {items.length === 0 ? (
            <Empty icon="cart-outline" title="Noch nichts zu kaufen" text="Plane Mahlzeiten in der Woche – die Einkaufsliste entsteht automatisch." action={<Button label="Zur Woche" onPress={() => ui.setTab('woche')} />} />
          ) : (
            <>
          <Row gap={S.lg} style={{ alignItems: 'flex-start' }}>
            <Big n={toBuy.length - doneCount} label="Noch zu kaufen" />
            <Big n={doneCount} label="Abgehakt" />
            <Big n={covered.length} label="Aus Vorrat" />
          </Row>
          <View testID="view-toggle">
            <PillToggle
              label="Ansicht"
              value={view}
              onChange={(v) => { setView(v); setOpenKey(null); }}
              options={[
                { value: 'aisle', label: 'Nach Kategorie' },
                { value: 'day', label: 'Nach Einkaufstag' },
              ]}
            />
          </View>
          {view === 'aisle'
            ? AISLES.map((aisle) => {
                const its = toBuy.filter((i) => i.aisle === aisle);
                if (!its.length) return null;
                return (
                  <View key={aisle} style={{ gap: 6 }}>
                    <Text style={F.h3} accessibilityRole="header">
                      {aisle}
                    </Text>
                    {its.map((it) => (
                      <ItemRow key={it.key} {...rowProps(it)} open={openKey === it.key} onOpen={() => setOpenKey(openKey === it.key ? null : it.key)} />
                    ))}
                  </View>
                );
              })
            : groupByTrip(toBuy).map((g) => (
                <View key={g.day} style={{ gap: 6 }} testID={`trip-${g.day}`}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <Ionicons name="cart-outline" size={20} color={C.navy} accessibilityElementsHidden />
                    <Text style={[F.h3, { flex: 1 }]} accessibilityRole="header">
                      {g.title}
                    </Text>
                  </View>
                  {g.sub && (
                    <View style={{ gap: 4 }}>
                      <Text style={[F.small, { color: C.navy }]} testID={`trip-sub-${g.day}`}>
                        {g.sub}
                        {'  '}
                        <Text testID={`prep-shop-change-${g.day}`} accessibilityRole="button" onPress={() => setShopEdit(shopEdit === g.day ? null : g.day)} style={{ color: C.navy, textDecorationLine: 'underline', fontFamily: FONT[600] }}>
                          Einkaufstag ändern
                        </Text>
                      </Text>
                      {shopEdit === g.day &&
                        g.prep.map((pd) => (
                          <Row key={pd} gap={6} testID={`prep-shop-days-${pd}`}>
                            {g.prep.length > 1 && <Text style={[F.small, { color: C.navy }]}>Meal Prep {dayLabel(pd)}:</Text>}
                            {[6, 5, 4, 3, 2, 1, 0].map((back) => pd - back).map((d) => (
                              <Chip key={d} testID={`prep-shop-${pd}-${d}`} label={dayLabel(d)} selected={g.day === d} onPress={() => { setPrepShop(pd, d === pd - 1 ? undefined : d); setShopEdit(null); }} />
                            ))}
                          </Row>
                        ))}
                    </View>
                  )}
                  {g.rows.map(({ it, part }) => (
                    <ItemRow key={part.key} {...rowProps(it)} part={part} open={openKey === part.key} onOpen={() => setOpenKey(openKey === part.key ? null : part.key)} />
                  ))}
                </View>
              ))}
          {covered.length > 0 && (
            <View style={{ gap: 6 }}>
              <Text style={F.h3}>Schon vorhanden</Text>
              {covered.map((it) => (
                <ItemRow key={it.key} {...rowProps(it)} onToggle={undefined} covered open={openKey === it.key} onOpen={() => setOpenKey(openKey === it.key ? null : it.key)} />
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
                      <Chip key={r.id} label={`${r.title} (${r.uses})`} icon="restaurant-outline" onPress={() => ui.openRecipe(r.id, { force: true })} />
                    ))}
                  </Row>
                </View>
              ))}
            </Card>
          )}
            </>
          )}
        </>
      )}
      <AddItemSheet visible={editing !== null} initial={editing && editing !== 'new' ? editing : undefined} previous={previousNames} onSave={saveItem} onClose={() => setEditing(null)} />
    </ScrollView>
  );
}

function Big({ n, label }: { n: number; label: string }) {
  return (
    <View style={{ flex: 1, minWidth: 90, gap: 2 }}>
      <Text style={[F.title, F.num, { color: C.navy }]}>{n}</Text>
      <Text style={[F.small, { color: C.navy }]}>{label}</Text>
    </View>
  );
}

/** Dezenter Umschalter: gewählt als helle Pille, sonst nur Text */
function PillToggle<T extends string>({ options, value, onChange, label }: { options: { value: T; label: string }[]; value: T; onChange: (v: T) => void; label: string }) {
  return (
    <View style={{ flexDirection: 'row', gap: 4, alignItems: 'center' }} accessibilityRole="tablist" accessibilityLabel={label}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Pressable
            key={o.value}
            accessibilityRole="tab"
            aria-selected={on}
            onPress={() => onChange(o.value)}
            style={{ minHeight: 40, paddingHorizontal: 18, justifyContent: 'center', borderRadius: R.pill, backgroundColor: on ? C.card : 'transparent', borderWidth: on ? 1 : 0, borderColor: C.line }}
          >
            <Text style={{ fontFamily: on ? FONT[600] : FONT[500], fontSize: 15, color: on ? C.ink : C.muted }}>{o.label}</Text>
          </Pressable>
        );
      })}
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
