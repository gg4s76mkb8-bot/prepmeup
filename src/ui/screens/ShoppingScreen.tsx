import { rulesOf } from '../../domain/rules';
import { ITEMS_DOC, decodeItems, guessAisle, visibleIn } from '../../domain/shopItems';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { AddItemSheet, ItemRow, PantryApi, WARM, toNum, totalText } from '../ShopParts';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { DAY_SHORT, addDays, weekLabel, weekStartOf } from '../../domain/dates';
import { dayLabel } from '../../domain/freshness';
import { eventSources, occurrencesInWeek } from '../../domain/events';
import { familyMealSources } from '../../domain/familyPlan';
import { useFamily } from '../../store/family';
import { useAllRecipes, useFamilyCtx } from '../people';
import { useWeekData } from '../weekData';
import { AISLES, FOODS, FOOD_BY_ID, matchFood, normalizeName } from '../../domain/foods';
import { BASIC_SUGGESTIONS, suggestionOn } from '../../domain/kitchenBasics';
import { carryKey, dropCarried, firstShopDay, shopItemSources, IngredientSource, ItemPart, PREP_SHOP_KEY, ShoppingItem, bringExportText, filterSources, groupByTrip, prepShopOverrides, usesText, planSources, buildShoppingList, leftoverHints, weekShoppingSources } from '../../domain/shopping';
import { fridgeDays } from '../../domain/mealprep';
import { PantryItem, ShopItem, Unit, WeekPlan } from '../../domain/types';
import { fmtNum } from '../../domain/units';
import { useStore } from '../../store/store';
import { Button, Card, Chip, Empty, Field, IconButton, IconName, Notice, Row, SectionTitle } from '../components';
import { useLayout, useShoppingPlan } from '../hooks';
import { C, F, FONT, R, S } from '../theme';
import { DropMenu, MenuItem } from '../DropMenu';
import { LineTabs } from '../LineTabs';
import { shareText, useUi } from '../uiStore';
import { addRecipeToList } from '../sheets/ShopChoiceSheet';

const VIEW_KEY = 'prepmeup-shop-view';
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

/** Meine Einkaufstage: kompakte Tages-Chips (Ansicht nach Einkaufstag) */
function ShopDays({ days, onChange }: { days: number[]; onChange: (d: number[]) => void }) {
  return (
    <View testID="shop-days" style={{ gap: 6 }}>
      <Text style={[F.tiny, { color: C.muted }]}>{days.length ? 'Meine Einkaufstage' : 'Meine Einkaufstage – ohne Auswahl steht alles sofort auf der Liste'}</Text>
      <Row gap={6}>
        {DAY_SHORT.map((d, i) => (
          <Chip key={d} testID={`shop-day-${i}`} label={d} selected={days.includes(i)} onPress={() => onChange(days.includes(i) ? days.filter((x) => x !== i) : [...days, i].sort((a, b) => a - b))} />
        ))}
      </Row>
    </View>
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
  const [showCovered, setShowCovered] = useState(false);
  const [hintsOpen, setHintsOpen] = useState(false);
  const [doneOpen, setDoneOpen] = useState(false);
  const [draftName, setDraftName] = useState('');
  // zuletzt gewählte Sortierung merken (nur auf diesem Gerät)
  useEffect(() => {
    AsyncStorage.getItem(VIEW_KEY).then((v) => (v === 'day' || v === 'aisle') && setView(v)).catch(() => undefined);
  }, []);
  const chooseView = (v: 'aisle' | 'day') => {
    setView(v);
    setOpenKey(null);
    AsyncStorage.setItem(VIEW_KEY, v).catch(() => undefined);
  };
  const [shopEdit, setShopEdit] = useState<number | null>(null);
  const [editing, setEditing] = useState<ShopItem | 'new' | null>(null);
  const shopItems = useShopItems(family);
  const visible = useMemo(() => shopItems.all.filter((m) => visibleIn(m, week)), [shopItems.all, week]);
  const manual = useMemo(() => visible.filter((m) => !m.recipe), [visible]);
  /** direkt aus Rezepten hinzugefügt (ohne Wochenplan) */
  const recipeItems = useMemo(() => visible.filter((m) => m.recipe), [visible]);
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
  // Meine Einkaufstage (persönlich) bzw. Einkaufstag des Familienplans; heute: kein Einkauf in der Vergangenheit
  const thisWeek = weekStartOf(new Date());
  const today = week === thisWeek ? (new Date().getDay() + 6) % 7 : undefined;
  const shopDays = family ? undefined : store.profile.shopDays;
  const nextShop = family ? nextData.familyPlan?.shopDay : nextData.personalPlan?.shopDay;
  const ownShop = family ? famPlan?.shopDay : personalPlan?.shopDay;
  const planPart = useMemo(() => {
    const of = (p: WeekPlan | undefined, fp: WeekPlan | undefined, prepShop: Record<number, number>): IngredientSource[] => {
      if (family && fp) return [...familyMealSources(fp, recipes, fam.diners), ...planSources(fp, recipes, people, { prepShop, onlyUnassigned: true })];
      if (!family && p) return planSources(p, recipes, people, { prepShop }).map((src) => ({ ...src, people: src.people.length ? src.people : [fam.myId] }));
      return [];
    };
    // Rezepte der Folgewoche vor deren erstem Einkaufstag werden schon in dieser Woche eingekauft
    return weekShoppingSources(dropCarried(of(personalPlan, famPlan, overNow), checkedNow), of(nextData.personalPlan, nextData.familyPlan, overNext), {
      nextFirstShop: firstShopDay(shopDays, nextShop),
      ownFirstShop: week > thisWeek ? firstShopDay(shopDays, ownShop) : undefined,
    });
  }, [family, famPlan, personalPlan, nextData, recipes, fam, people, overNow, overNext, checkedNow, shopDays, nextShop, ownShop, week, thisWeek]);
  const fromNextIds = useMemo(() => new Set(planPart.fromNext.map((x) => x.id)), [planPart]);
  /** Einkaufstag für ein Meal Prep ändern (Tag in dieser Woche; undefined = automatisch Vortag) */
  const setPrepShop = (prepDay: number, shopDay?: number) => {
    const set = family ? setFamChecked : store.setChecked;
    set(week, PREP_SHOP_KEY + prepDay, shopDay === undefined ? undefined : String(shopDay));
    set(nextWeek, PREP_SHOP_KEY + (prepDay - 7), shopDay === undefined ? undefined : String(shopDay - 7));
  };

  const allSources = useMemo(() => {
    const out: IngredientSource[] = [...planPart.sources, ...shopItemSources(recipeItems, recipes)];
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
  }, [family, planPart, recipes, fam, data, week, recipeItems]);

  const sources = useMemo(
    () => (filter.kind === 'person' ? filterSources(allSources, { personId: filter.id }) : filter.kind === 'event' ? filterSources(allSources, { eventId: filter.id }) : allSources),
    [allSources, filter],
  );
  const plan = family ? famPlan : personalPlan;
  const rules = rulesOf(store.profile);
  const histamine = rules.histamine !== 'off';
  const shopManual = filter.kind === 'all' ? manual : [];
  const items = useMemo(
    () => (sources.length || shopManual.length ? buildShoppingList(undefined, recipes, pantryApi.items, store.packs, people, sources, { shopDay: plan?.shopDay, histamine, manual: shopManual, keepDays: fridgeDays(store.profile), basics: store.profile.kitchenBasics, shopDays, today }) : []),
    [sources, recipes, pantryApi.items, store.packs, people, plan?.shopDay, histamine, shopManual, store.profile.kitchenBasics, shopDays, today],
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
    // Rezepte der Folgewoche: als schon eingekauft vermerken (nach dem Wochenwechsel nicht erneut auf der Liste)
    for (const src of it.sources) if (fromNextIds.has(src.id)) setChecked(nextWeek, carryKey(src.id, it.key), all ? '1' : undefined);
    // direkt hinzugefügte Rezepte: erledigt, sobald alle ihre Zutaten abgehakt sind
    for (const ri of recipeItems) {
      if (!it.sources.some((x) => x.id === ri.id)) continue;
      const done = items.filter((x) => x.needsPurchase && x.sources.some((y) => y.id === ri.id)).every((x) => (x.key === it.key ? all : x.parts.every((p) => checked[p.key] === p.sig)));
      if (!!ri.done !== done) shopItems.save({ ...ri, done: done || undefined, doneWeek: done ? week : undefined });
    }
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
    setDraftName('');
  };
  /** Schnell hinzufügen: nur der Name, Kategorie automatisch */
  const quickAdd = (name: string) => {
    const now = Date.now();
    shopItems.save({ id: `si${now.toString(36)}${Math.random().toString(36).slice(2, 6)}`, name, aisle: guessAisle(name), week, createdAt: now, updatedAt: now });
  };
  const plannedIds = useMemo(() => new Set(plan?.entries.map((e) => e.recipeId) ?? []), [plan]);
  const hints = useMemo(() => leftoverHints(items, Object.values(recipes), plannedIds), [items, recipes, plannedIds]);
  const toBuy = items.filter((i) => i.needsPurchase);
  const covered = items.filter((i) => !i.basic && !i.needsPurchase && !i.skipped);
  // in der Einkaufsauswahl abgewählt: diesmal zu Hause (kein Vorratsbestand)
  const skipped = items.filter((i) => i.skipped && !i.needsPurchase);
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
    if (basics.length) out.push(`Vermutlich zu Hause: ${basics.map((b) => b.name).join(', ')}`, '');
    out.push('Geteilt mit Prepmeup');
    return out.join('\n');
  };

  // Abhaken verschiebt Artikel in „Erledigt“; Ansicht nach Einkaufstag: je Einkauf
  const openItems = toBuy.filter((i) => !itemDone(i));
  const doneItems = toBuy.filter(itemDone);
  const trips = useMemo(() => groupByTrip(toBuy), [toBuy]);
  const total = toBuy.length;
  const allDone = total > 0 && doneCount === total;
  const prevPrepDays = [...new Set(planPart.movedToPrev.map((x) => x.prepDay ?? -1))].map((d) => `${DAY_SHORT[(d + 7) % 7]}.`).join(', ');
  const hasHints = (!family && isDraft) || planPart.movedToPrev.length > 0 || family || (!family && people > 1) || basics.length > 0 || skipped.length > 0 || hints.length > 0;
  const shift = (n: number) => {
    const w = weekStartOf(addDays(week, n * 7));
    store.ensureWeek(w);
    ui.setWeek(w);
    setOpenKey(null);
  };
  const menuItems: MenuItem[] = [
    { testID: 'share-list', icon: 'share-outline', label: 'Liste teilen', onPress: () => shareText('Einkaufsliste', listText()) },
    {
      testID: 'bring-export',
      icon: 'copy-outline',
      label: 'An Bring! übertragen',
      onPress: () =>
        ui.open({
          type: 'share',
          title: 'Bring!-Export',
          text: bringExportText(items, { skip: new Set(toBuy.filter(itemDone).map((i) => i.key)) }),
          hint: 'Eine Zutat mit Gesamtmenge pro Zeile, ohne Duplikate. Text kopieren und in Bring! in eine Liste einfügen – es gibt keine direkte Synchronisierung.',
        }),
    },
    { testID: 'print-open', icon: 'print-outline', label: 'Drucken', onPress: () => ui.open({ type: 'print' }) },
    { testID: 'pdf-open', icon: 'document-outline', label: 'Als PDF exportieren', onPress: () => ui.open({ type: 'print' }) },
  ];
  const row = (it: ShoppingItem, i: number, part?: ItemPart) => {
    const key = part ? part.key : it.key;
    return (
      <View key={key} style={i > 0 ? { borderTopWidth: 1, borderTopColor: C.line, marginHorizontal: S.md } : { marginHorizontal: S.md }}>
        <View style={{ marginHorizontal: -S.md }}>
          <ItemRow {...rowProps(it)} part={part} flat open={openKey === key} onOpen={() => setOpenKey(openKey === key ? null : key)} />
        </View>
      </View>
    );
  };

  return (
    <ScrollView contentContainerStyle={{ padding: tablet ? S.xl : S.lg, gap: S.md, paddingBottom: 48, maxWidth: 980, width: '100%', alignSelf: 'center' }} keyboardShouldPersistTaps="handled">
      {/* 1. Überschrift + Menü */}
      <Row style={{ justifyContent: 'space-between', alignItems: 'flex-end', flexWrap: 'nowrap' }}>
        <View style={{ gap: 2, flexShrink: 1 }}>
          <Text style={F.eyebrow}>Prepmeup · Einkauf</Text>
          <Text style={F.title} accessibilityRole="header">
            Einkaufsliste
          </Text>
        </View>
        <DropMenu testID="sl-menu" label="Weitere Aktionen: teilen, an Bring! übertragen, drucken, PDF" items={menuItems} />
      </Row>
      {/* 2. Kalenderwoche */}
      <View testID="sl-week" style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <IconButton testID="sl-week-prev" icon="chevron-back" label="Vorherige Einkaufswoche" onPress={() => shift(-1)} />
        <Text testID="sl-week-label" style={[F.h3, F.num, { fontFamily: FONT[600], textAlign: 'center' }]}>
          {weekLabel(week)}
        </Text>
        <IconButton testID="sl-week-next" icon="chevron-forward" label="Nächste Einkaufswoche" onPress={() => shift(1)} />
      </View>
      {fam.active && (
        <PillToggle
          label="Liste"
          value={scope}
          onChange={(v) => { setScope(v); setFilter({ kind: 'all' }); }}
          options={[
            { value: 'me', label: 'Meine Liste' },
            { value: 'family', label: 'Familienliste' },
          ]}
        />
      )}
      {/* 3. Tabs */}
      <LineTabs
        label="Bereich"
        value={tab}
        onChange={setTab}
        options={[
          { value: 'list', label: 'Einkaufsliste', testID: 'sl-tab-list' },
          { value: 'pantry', label: `${family ? 'Familienvorrat' : 'Vorrat'} (${pantryApi.items.length})`, testID: 'sl-tab-pantry' },
        ]}
      />
      {tab === 'pantry' ? (
        <View style={{ gap: S.lg }}>
          <KitchenBasics />
          <PantryEditor api={pantryApi} />
        </View>
      ) : items.length === 0 ? (
        <>
          <View testID="sl-empty" style={{ alignItems: 'center', gap: S.sm, paddingVertical: S.xl }}>
            <Ionicons name="basket-outline" size={34} color={C.navy} accessibilityElementsHidden />
            <Text style={[F.h3, { textAlign: 'center' }]}>Deine Einkaufsliste wartet auf dich.</Text>
            <Row gap={8} style={{ justifyContent: 'center' }}>
              <Button testID="add-item" icon="add" label="Artikel hinzufügen" small onPress={() => setEditing('new')} />
              <Button testID="sl-plan-week" icon="calendar-outline" label="Woche planen" small kind="soft" onPress={() => ui.setTab('woche')} />
            </Row>
          </View>
          {planPart.movedToPrev.length > 0 && <PrevWeekHint days={prevPrepDays} onGo={() => ui.setWeek(prevWeek)} />}
        </>
      ) : (
        <>
          {/* 4. Fortschritt */}
          <Pressable
            testID="sl-progress"
            accessibilityRole="button"
            aria-expanded={showCovered}
            accessibilityLabel={`${total - doneCount} Artikel offen, ${doneCount} von ${total} erledigt. Antippen: was schon im Vorrat ist`}
            onPress={() => setShowCovered(!showCovered)}
            style={{ gap: 8, paddingTop: 2 }}
          >
            {allDone ? (
              <Text testID="sl-all-done" style={[F.body, { fontFamily: FONT[600] }]}>Alles erledigt. Zeit zum Genießen!</Text>
            ) : (
              <Row style={{ justifyContent: 'space-between', flexWrap: 'nowrap' }}>
                <Text style={[F.body, F.num, { fontFamily: FONT[600] }]}>{total - doneCount} Artikel offen</Text>
                <Text style={[F.small, F.num, { color: C.muted }]}>
                  {doneCount} von {total} erledigt
                </Text>
              </Row>
            )}
            <View style={{ height: 5, borderRadius: 3, backgroundColor: C.line, overflow: 'hidden' }}>
              <View testID="sl-progress-bar" style={{ width: `${total ? Math.round((doneCount / total) * 100) : 0}%`, height: '100%', backgroundColor: C.pink, borderRadius: 3 }} />
            </View>
          </Pressable>
          {showCovered && (
            <View testID="sl-covered" style={{ gap: 4 }}>
              <Text style={[F.small, { color: C.muted }]}>
                {covered.length ? `Aus dem Vorrat gedeckt: ${covered.length} Artikel` : 'Noch nichts aus dem Vorrat gedeckt – Vorräte trägst du unter „Vorrat“ ein.'}
              </Text>
              {covered.length > 0 && (
                <View style={card}>
                  {covered.map((it, i) => (
                    <View key={it.key} style={i > 0 ? { borderTopWidth: 1, borderTopColor: C.line } : undefined}>
                      <ItemRow {...rowProps(it)} onToggle={undefined} covered flat open={openKey === it.key} onOpen={() => setOpenKey(openKey === it.key ? null : it.key)} />
                    </View>
                  ))}
                </View>
              )}
            </View>
          )}
          {/* 5. Schnell hinzufügen */}
          <QuickAdd onAdd={quickAdd} onMore={(name) => { setDraftName(name); setEditing('new'); }} />
          {recipeItems.length > 0 && (
            <View testID="sl-recipes" style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}>
              <Text style={[F.tiny, { color: C.muted }]}>Ohne Wochenplan:</Text>
              {recipeItems.map((ri) => (
                <View key={ri.id} style={{ flexDirection: 'row', alignItems: 'center' }}>
                  <Chip testID={`sl-recipe-${ri.id}`} icon="restaurant-outline" label={`${ri.recipe!.title} · ${fmtNum(ri.recipe!.servings, 1)}`} onPress={() => addRecipeToList(ri.recipe!.recipeId, family ? 'family' : 'me', ri.id)} />
                  <IconButton testID={`sl-recipe-remove-${ri.id}`} icon="close" size={16} color={C.muted} label={`${ri.recipe!.title} von der Einkaufsliste entfernen`} onPress={() => shopItems.remove(ri.id)} />
                </View>
              ))}
            </View>
          )}
          {/* Filter nach Person/Event */}
          {(personIds.length > 1 || eventIds.length > 0) && (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} testID="shop-filter" contentContainerStyle={{ gap: 6 }}>
              <Chip label="Alles" selected={filter.kind === 'all'} onPress={() => setFilter({ kind: 'all' })} />
              {personIds.length > 1 && personIds.map((pid) => (
                <Chip key={pid} icon="person-outline" label={fam.names[pid] ?? 'Ich'} selected={filter.kind === 'person' && filter.id === pid} onPress={() => setFilter({ kind: 'person', id: pid })} />
              ))}
              {eventIds.map((eid) => (
                <Chip key={eid} icon="calendar-outline" label={eventTitle(eid)} selected={filter.kind === 'event' && filter.id === eid} onPress={() => setFilter({ kind: 'event', id: eid })} />
              ))}
            </ScrollView>
          )}
          {/* 6. Planungshinweise + Sortierung */}
          <Row style={{ justifyContent: hasHints ? 'space-between' : 'flex-end', flexWrap: 'nowrap', alignItems: 'center' }}>
            {hasHints && (
              <Pressable testID="sl-hints-toggle" accessibilityRole="button" aria-expanded={hintsOpen} onPress={() => setHintsOpen(!hintsOpen)} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44 }}>
                <Ionicons name="information-circle-outline" size={18} color={C.muted} accessibilityElementsHidden />
                <Text style={[F.small, { color: C.muted }]}>Planungshinweise</Text>
                <Ionicons name={hintsOpen ? 'chevron-up' : 'chevron-down'} size={15} color={C.muted} accessibilityElementsHidden />
              </Pressable>
            )}
            <DropMenu
              testID="view-toggle"
              label={`Sortierung: ${view === 'aisle' ? 'Kategorie' : 'Einkaufstag'}`}
              trigger={view === 'aisle' ? 'Kategorie' : 'Einkaufstag'}
              selected={view === 'aisle' ? 'view-aisle' : 'view-day'}
              items={[
                { testID: 'view-aisle', icon: 'grid-outline', label: 'Kategorie', onPress: () => chooseView('aisle') },
                { testID: 'view-day', icon: 'cart-outline', label: 'Einkaufstag', onPress: () => chooseView('day') },
              ]}
            />
          </Row>
          {hintsOpen && hasHints && (
            <View testID="sl-hints" style={[card, { padding: S.md, gap: S.sm }]}>
              {!family && isDraft && <HintText icon="information-circle-outline" text="Basiert auf dem Wochenentwurf. Sobald du einen Plan übernimmst, gilt dieser." />}
              {family && <HintText icon="sync-outline" text={`Gemeinsame Liste: Mengen aller Familienmitglieder werden zusammengeführt; Haken und Vorrat werden live geteilt.${shopper ? ` Einkauf: ${shopper}${famPlan?.shopDay !== undefined ? ` am ${DAY_SHORT[famPlan.shopDay]}` : ''}.` : ''}`} />}
              {!family && people > 1 && <HintText icon="people-outline" text={`Mengen für ${people} Personen.`} />}
              {planPart.movedToPrev.length > 0 && <PrevWeekHint days={prevPrepDays} onGo={() => ui.setWeek(prevWeek)} />}
              {basics.length > 0 && <HintText testID="sl-basics" icon="home-outline" text={`Vermutlich zu Hause – nicht auf der Liste: ${basics.map((b) => b.name).join(', ')}`} />}
              {skipped.length > 0 && <HintText testID="sl-skipped" icon="checkmark-done-outline" text={`Diesmal zu Hause (abgewählt): ${skipped.map((b) => b.name).join(', ')}`} />}
              {hints.length > 0 && (
                <View testID="leftovers" style={{ gap: 6 }}>
                  <HintText icon="leaf-outline" text="Reste clever verwerten" strong />
                  {hints.map((h) => (
                    <View key={h.key} style={{ gap: 6 }}>
                      <Text style={[F.small, { color: C.navy }]}>{h.text}</Text>
                      {h.recipes.map((r) => (
                        <Text key={r.id} accessibilityRole="link" onPress={() => ui.openRecipe(r.id, { force: true })} style={[F.small, { color: C.navy, fontFamily: FONT[600], textDecorationLine: 'underline' }]}>
                          {r.title} ({r.uses})
                        </Text>
                      ))}
                    </View>
                  ))}
                </View>
              )}
            </View>
          )}
          {view === 'day' && !family && <ShopDays days={store.profile.shopDays ?? []} onChange={(d) => store.setProfile({ shopDays: d.length ? d : undefined })} />}
          {/* 7. Einkaufsliste */}
          {allDone && (
            <Text testID="sl-all-done-note" style={[F.body, { color: C.muted, textAlign: 'center', paddingVertical: S.md }]}>
              Alles erledigt. Mehr Zeit für die schönen Dinge.
            </Text>
          )}
          {view === 'aisle'
            ? AISLE_GROUPS.map((g) => {
                const its = openItems.filter((i) => g.aisles.includes(i.aisle));
                if (!its.length) return null;
                return (
                  <View key={g.title} style={{ gap: 8 }} testID={`aisle-${g.title}`}>
                    <Text style={[F.h3, { marginTop: 4 }]} accessibilityRole="header">
                      {g.title}
                    </Text>
                    <View style={card}>{its.map((it, i) => row(it, i))}</View>
                  </View>
                );
              })
            : trips.map((g) => {
                const rows = g.rows.filter(({ part }) => !isDone([part]));
                return (
                  <View key={g.day} style={{ gap: 8 }} testID={`trip-${g.day}`}>
                    <Row gap={8} style={{ alignItems: 'center', flexWrap: 'nowrap', marginTop: 4 }}>
                      <Ionicons name="cart-outline" size={18} color={C.navy} accessibilityElementsHidden />
                      <Text style={[F.h3, { flex: 1 }]} accessibilityRole="header">
                        {g.title}
                      </Text>
                    </Row>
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
                    {rows.length > 0 ? (
                      <View style={card}>{rows.map(({ it, part }, i) => row(it, i, part))}</View>
                    ) : (
                      <Text style={[F.small, { color: C.muted }]}>Alles für diesen Einkauf erledigt.</Text>
                    )}
                  </View>
                );
              })}
          {/* 8. Erledigt */}
          {(view === 'aisle' ? doneItems.length : trips.some((g) => g.rows.some(({ part }) => isDone([part])))) ? (
            <View style={{ gap: 8 }}>
              <Pressable testID="sl-done-toggle" accessibilityRole="button" aria-expanded={doneOpen} onPress={() => setDoneOpen(!doneOpen)} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44 }}>
                <Text style={[F.h3, { color: C.muted }]}>
                  Erledigt ({view === 'aisle' ? doneItems.length : trips.reduce((n, g) => n + g.rows.filter(({ part }) => isDone([part])).length, 0)})
                </Text>
                <Ionicons name={doneOpen ? 'chevron-up' : 'chevron-down'} size={18} color={C.muted} accessibilityElementsHidden />
              </Pressable>
              {doneOpen && (
                <View style={card} testID="sl-done">
                  {view === 'aisle'
                    ? doneItems.map((it, i) => row(it, i))
                    : trips.flatMap((g) => g.rows.filter(({ part }) => isDone([part]))).map(({ it, part }, i) => row(it, i, part))}
                </View>
              )}
            </View>
          ) : null}
        </>
      )}
      <AddItemSheet visible={editing !== null} initial={editing && editing !== 'new' ? editing : undefined} startName={draftName || undefined} previous={previousNames} onSave={saveItem} onClose={() => { setEditing(null); setDraftName(''); }} />
    </ScrollView>
  );
}

/** Anzeige-Gruppen der Einkaufskategorien (Haushalt und Hygiene gemeinsam) */
const AISLE_GROUPS: { title: string; aisles: string[] }[] = (() => {
  const out: { title: string; aisles: string[] }[] = [];
  for (const a of AISLES) {
    if (a === 'Drogerie & Hygiene') continue;
    if (a === 'Haushalt') out.push({ title: 'Haushalt & Hygiene', aisles: ['Haushalt', 'Drogerie & Hygiene'] });
    else out.push({ title: a, aisles: [a] });
  }
  return out;
})();

const card = { backgroundColor: C.card, borderRadius: 20, overflow: 'hidden' } as const;

function HintText({ icon, text, strong, testID }: { icon: IconName; text: string; strong?: boolean; testID?: string }) {
  return (
    <Row testID={testID} gap={8} style={{ alignItems: 'flex-start', flexWrap: 'nowrap' }}>
      <Ionicons name={icon} size={16} color={C.navy} style={{ marginTop: 2 }} accessibilityElementsHidden />
      <Text style={[F.small, { flex: 1, color: C.navy }, strong && { fontFamily: FONT[700] }]}>{text}</Text>
    </Row>
  );
}

function PrevWeekHint({ days, onGo }: { days: string; onGo: () => void }) {
  return (
    <Row gap={8} testID="prep-in-prev-week" style={{ alignItems: 'center' }}>
      <MaterialCommunityIcons name="pot-steam-outline" size={16} color={WARM} accessibilityElementsHidden />
      <Text style={[F.small, { flex: 1, color: C.navy }]}>Einkauf fürs Meal Prep am {days} steht in der Liste der Vorwoche.</Text>
      <Button testID="go-prev-week" small kind="soft" label="Zur Vorwoche" onPress={onGo} />
    </Row>
  );
}

/** „+ Artikel hinzufügen“: antippen → Eingabe; Eingabetaste fügt hinzu (Kategorie automatisch), „Details“ öffnet Menge/Einheit/Tag */
function QuickAdd({ onAdd, onMore }: { onAdd: (name: string) => void; onMore: (name: string) => void }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const add = () => {
    if (!name.trim()) return;
    onAdd(name.trim());
    setName('');
  };
  if (!open)
    return (
      <Pressable testID="add-item" accessibilityRole="button" accessibilityLabel="Eigenen Artikel zur Einkaufsliste hinzufügen" onPress={() => setOpen(true)} style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 52, paddingHorizontal: S.md, borderRadius: 18, backgroundColor: C.card }, pressed && { opacity: 0.8 }]}>
        <Ionicons name="add" size={22} color={C.navy} accessibilityElementsHidden />
        <Text style={[F.body, { color: C.muted }]}>Artikel hinzufügen</Text>
      </Pressable>
    );
  return (
    <View testID="quick-add" style={{ flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 52, paddingLeft: S.md, paddingRight: 6, borderRadius: 18, backgroundColor: C.card, borderWidth: 1.5, borderColor: C.pink }}>
      <Ionicons name="add" size={22} color={C.navy} accessibilityElementsHidden />
      <TextInput
        testID="quick-add-input"
        value={name}
        onChangeText={setName}
        autoFocus
        placeholder="z. B. Taschentücher"
        placeholderTextColor={C.placeholder}
        accessibilityLabel="Artikelname"
        returnKeyType="done"
        blurOnSubmit={false}
        onSubmitEditing={add}
        style={{ flex: 1, minHeight: 44, fontSize: 16, fontFamily: FONT[500], color: C.navy, outlineStyle: 'none' } as object}
      />
      <Pressable testID="quick-add-more" accessibilityRole="button" accessibilityLabel="Menge, Kategorie und Einkaufstag angeben" onPress={() => { onMore(name.trim()); setName(''); setOpen(false); }} style={{ minHeight: 40, paddingHorizontal: 10, justifyContent: 'center' }}>
        <Text style={[F.small, { color: C.navy, fontFamily: FONT[600] }]}>Details</Text>
      </Pressable>
      <IconButton testID="quick-add-ok" icon={name.trim() ? 'checkmark' : 'close'} label={name.trim() ? 'Artikel hinzufügen' : 'Eingabe schließen'} onPress={() => (name.trim() ? add() : setOpen(false))} />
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

/**
 * „Meine Küchenbasics“: Was normalerweise zu Hause ist. Wird in der Einkaufsauswahl als „vielleicht zu Hause“
 * vorgeschlagen (nicht vorausgewählt) – erzeugt aber keinen Vorratsbestand. Im Nutzerkonto gespeichert.
 */
function KitchenBasics() {
  const prefs = useStore((st) => st.profile.kitchenBasics) ?? {};
  const setProfile = useStore((st) => st.setProfile);
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const set = (keys: string[], on: boolean) => {
    const next = { ...prefs };
    for (const k of keys) next[k] = on;
    setProfile({ kitchenBasics: next });
  };
  const sugKeys = new Set(BASIC_SUGGESTIONS.flatMap((x) => x.keys));
  // eigene Einträge: so angezeigt, wie eingegeben (zusätzlich gilt das erkannte Lebensmittel, z. B. Sojasauce ⇒ Tamari)
  const own = Object.entries(prefs).filter(([k, v]) => v && k.startsWith('name:')).map(([k]) => k);
  const ownName = (k: string) => k.replace(/^name:/, '').replace(/^./, (c) => c.toUpperCase());
  const foodOfName = (k: string) => matchFood(ownName(k))?.id;
  const on = BASIC_SUGGESTIONS.filter((x) => suggestionOn(x, prefs)).length + own.length;
  const add = () => {
    const n = name.trim();
    if (!n) return;
    const f = matchFood(n)?.id;
    set([`name:${normalizeName(n)}`, ...(f && !sugKeys.has(f) ? [f] : [])], true);
    setName('');
  };
  return (
    <View testID="kitchen-basics" style={{ backgroundColor: C.card, borderRadius: R.lg, paddingHorizontal: S.md }}>
      <Pressable testID="kitchen-basics-toggle" accessibilityRole="button" aria-expanded={open} onPress={() => setOpen(!open)} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 52 }}>
        <Ionicons name="home-outline" size={19} color={C.navy} accessibilityElementsHidden />
        <Text style={[F.body, { flex: 1, fontFamily: FONT[700], color: C.navy }]}>Meine Küchenbasics ({on})</Text>
        <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={18} color={C.navy} accessibilityElementsHidden />
      </Pressable>
      {open && (
        <View style={{ gap: S.sm, paddingBottom: S.md }}>
          <Text style={[F.small, { color: C.muted }]}>Hast du normalerweise zu Hause – beim Einplanen nur auf Wunsch auf die Einkaufsliste.</Text>
          <Row gap={6}>
            {BASIC_SUGGESTIONS.map((x) => {
              const sel = suggestionOn(x, prefs);
              return <Chip key={x.name} testID={`basic-${x.keys[0]}`} label={x.name} selected={sel} onPress={() => set(x.keys, !sel)} />;
            })}
            {own.map((k) => (
              <Chip key={k} testID={`basic-${k}`} label={`${ownName(k)} ✕`} selected onPress={() => { const f = foodOfName(k); set([k, ...(f && !sugKeys.has(f) ? [f] : [])], false); }} />
            ))}
          </Row>
          <Row gap={8} style={{ flexWrap: 'nowrap' }}>
            <TextInput value={name} onChangeText={setName} onSubmitEditing={add} placeholder="Weiteres, z. B. Sojasauce" accessibilityLabel="Küchenbasic hinzufügen" style={[inp, { flex: 1 }]} testID="kitchen-basics-input" />
            <IconButton testID="kitchen-basics-add" icon="add" label="Küchenbasic hinzufügen" onPress={add} />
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
