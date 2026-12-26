import { Ionicons } from '@expo/vector-icons';
import React, { useMemo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { familyMealSources } from '../../domain/familyPlan';
import { ChoiceRow, choiceFor, choiceRows, initialSelection } from '../../domain/shopChoice';
import { IngredientSource, planSources, shopItemSources } from '../../domain/shopping';
import { ITEMS_DOC, decodeItems } from '../../domain/shopItems';
import { PlanEntry, Recipe, ShopChoice, ShopItem, WeekPlan } from '../../domain/types';
import { fmtNum } from '../../domain/units';
import { isCake, portionWord } from '../../domain/cake';
import { DAY_LONG, DAY_SHORT, addDays, fmtDate, weekStartOf } from '../../domain/dates';
import { useFamily } from '../../store/family';
import { PlanKind, useStore } from '../../store/store';
import { Button, Sheet, Stepper } from '../components';
import { FoodThumb } from '../FoodThumb';
import { useAllRecipes, useFamilyCtx } from '../people';
import { C, F, FONT, R, S } from '../theme';
import { SheetState, useUi } from '../uiStore';

type Props = { s: Extract<SheetState, { type: 'shopChoice' }> };
type PlanProps = { s: Exclude<Props['s'], { mode: 'recipe' }> };

/** Zielobjekte einer Auswahl: Mahlzeiten oder Meal-Prep-Chargen und ihre Einkaufsquellen */
interface Target {
  kind: 'entry' | 'batch';
  id: string;
  shop?: ShopChoice;
  sources: IngredientSource[];
}

const belongs = (src: IngredientSource, id: string) => src.id === id || src.id.startsWith(`${id}:`);

function targetsOf(plan: WeekPlan, sources: IngredientSource[], only?: { kind: 'entry' | 'batch'; id: string }): Target[] {
  const out: Target[] = [];
  for (const b of plan.batches) if (!only || (only.kind === 'batch' && only.id === b.id)) out.push({ kind: 'batch', id: b.id, shop: b.shop, sources: sources.filter((x) => belongs(x, b.id)) });
  for (const e of plan.entries) {
    if (e.batchId && plan.batches.some((b) => b.id === e.batchId)) continue;
    if (!only || (only.kind === 'entry' && only.id === e.id)) out.push({ kind: 'entry', id: e.id, shop: e.shop, sources: sources.filter((x) => belongs(x, e.id)) });
  }
  return out.filter((t) => t.sources.length);
}

/**
 * „Was brauchst du noch?“ – kompakte Zutatenauswahl beim Einplanen, nachträglich oder für die ganze Woche.
 * Reguläre Zutaten sind vorausgewählt, Küchenbasics nicht; tatsächlich Vorrätiges wird angezeigt, aber nicht gekauft.
 */
export function ShopChoiceSheet({ s }: Props) {
  return s.mode === 'recipe' ? <RecipeChoice s={s} /> : <PlanChoice s={s} />;
}

function PlanChoice({ s }: PlanProps) {
  const ui = useUi();
  const store = useStore();
  const recipes = useAllRecipes();
  const fam = useFamilyCtx();
  const family = s.scope === 'family';
  const famWeek = useFamily((st) => st.weeks[s.week]);
  const famPantry = useFamily((st) => st.pantry);
  const setFamWeek = useFamily((st) => st.setWeek);
  const people = store.profile.people ?? 1;
  const stored: WeekPlan | undefined = family ? famWeek : store.weeks[s.week]?.[s.kind];
  const empty: WeekPlan = { weekStart: s.week, entries: [], batches: [], createdAt: Date.now(), auto: false };
  // beim Einplanen: der neue Eintrag zählt schon mit (für Vorrat und Mengen)
  const plan: WeekPlan = s.mode === 'plan' ? { ...(stored ?? empty), entries: [...(stored ?? empty).entries, s.entry] } : (stored ?? empty);
  const sources = useMemo(
    () => (family ? [...familyMealSources(plan, recipes, fam.diners), ...planSources(plan, recipes, people, { onlyUnassigned: true })] : planSources(plan, recipes, people)),
    [plan, recipes, fam.diners, people, family], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const only = useMemo((): { kind: 'entry' | 'batch'; id: string } | undefined => {
    if (s.mode === 'plan') return { kind: 'entry', id: s.entry.id };
    if (s.mode === 'edit') {
      const e = plan.entries.find((x) => x.id === s.entryId);
      return e?.batchId && plan.batches.some((b) => b.id === e.batchId) ? { kind: 'batch', id: e.batchId } : { kind: 'entry', id: s.entryId };
    }
    return undefined;
  }, [s, plan]);
  const targets = useMemo(() => targetsOf(plan, sources, only), [plan, sources, only]);
  const mine = useMemo(() => targets.flatMap((t) => t.sources), [targets]);
  const pantry = family ? Object.values(famPantry) : store.pantry;
  const rows = useMemo(
    () => choiceRows(mine, { pantry, packs: store.packs, basics: store.profile.kitchenBasics, others: sources.filter((x) => !mine.includes(x)), recipes }),
    [mine, pantry, store.packs, store.profile.kitchenBasics, sources, recipes],
  );
  const [sel, setSel] = useState(() => initialSelection(rows, s.mode === 'plan' ? [] : targets.map((t) => t.shop)));
  const count = rows.filter((r) => sel.has(r.key) && r.status !== 'stock').length;

  const recipe: Recipe | undefined = s.mode === 'week' ? undefined : recipes[targets[0]?.sources[0]?.recipeId ?? (s.mode === 'plan' ? s.entry.recipeId : '')];
  const entry = s.mode === 'plan' ? s.entry : s.mode === 'edit' ? plan.entries.find((x) => x.id === s.entryId) : undefined;
  const batch = only?.kind === 'batch' ? plan.batches.find((b) => b.id === only.id) : undefined;
  const portions = batch ? batch.totalServings : entry ? entry.servings * (entry.people?.length ? 1 : people) : 0;

  const confirm = () => {
    const ingOf = (t: Target) => t.sources.flatMap((x) => x.ingredients);
    const shopOf = (t: Target) => choiceFor(ingOf(t), rows, sel);
    if (s.mode === 'plan') {
      const t = targets[0];
      s.commit({ ...s.entry, shop: t ? shopOf(t) : undefined });
    } else if (family && famWeek) {
      const by = new Map(targets.map((t) => [t.id, shopOf(t)]));
      setFamWeek(s.week, {
        ...famWeek,
        entries: famWeek.entries.map((e) => (by.has(e.id) ? { ...e, shop: by.get(e.id) } : e)),
        batches: famWeek.batches.map((b) => (by.has(b.id) ? { ...b, shop: by.get(b.id) } : b)),
      });
    } else {
      for (const t of targets) {
        if (t.kind === 'batch') store.patchBatch(s.week, s.kind, t.id, { shop: shopOf(t) });
        else store.patchEntry(s.week, s.kind, t.id, { shop: shopOf(t) });
      }
    }
    ui.close();
    const n = count ? `${count} ${count === 1 ? 'Zutat' : 'Zutaten'} auf der Einkaufsliste` : 'ohne Einkauf';
    const when = s.mode === 'plan' ? (s.week === weekStartOf(new Date()) ? `am ${DAY_LONG[s.entry.day]}` : `am ${DAY_LONG[s.entry.day]}, ${fmtDate(addDays(s.week, s.entry.day))}`) : '';
    ui.showToast(s.mode === 'plan' ? `${recipe?.title ?? 'Rezept'} ${when} eingeplant · ${n}` : count ? n : 'Einkaufsauswahl gespeichert');
  };

  const title = s.mode === 'week' ? 'Wocheneinkauf' : (recipe?.title ?? 'Rezept');
  const sub = s.mode === 'week' ? `${targets.length} ${targets.length === 1 ? 'Rezept' : 'Rezepte'}` : portions ? `${fmtNum(portions, 1)} ${portionWord(recipe, portions)}` : undefined;
  const nText = `${count} ${count === 1 ? 'Zutat' : 'Zutaten'}`;
  const label = s.mode === 'plan' ? (count ? s.confirmLabel ?? 'Einplanen & Einkaufsliste aktualisieren' : 'Ohne Einkauf einplanen') : count ? `${nText} zur Einkaufsliste` : 'Nichts einkaufen';
  const when = s.mode === 'plan' ? `${DAY_SHORT[s.entry.day]}, ${fmtDate(addDays(s.week, s.entry.day))}` : undefined;

  return (
    <Sheet
      visible
      title="Was brauchst du noch?"
      onClose={ui.close}
      testID="shop-choice"
      footer={<ChoiceFooter label={label} note={s.mode === 'plan' && count ? `${nText} ${count === 1 ? 'kommt' : 'kommen'} auf die Einkaufsliste` : undefined} onPress={confirm} />}
    >
      <ChoiceHead recipe={recipe} title={title} sub={[when, sub].filter(Boolean).join(' · ') || undefined} />
      <ChoiceSections rows={rows} sel={sel} setSel={setSel} week={s.mode === 'week'} />
    </Sheet>
  );
}

function ChoiceFooter({ label, note, onPress }: { label: string; note?: string; onPress: () => void }) {
  return (
    <View style={{ gap: 6, alignSelf: 'stretch', width: '100%', flexGrow: 1 }}>
      {note && <Text style={[F.tiny, { color: C.muted, textAlign: 'center' }]} testID="shop-choice-count">{note}</Text>}
      {/* lange Beschriftung („Einplanen & Einkaufsliste aktualisieren“) ohne Symbol, damit sie auch auf kleinen Geräten passt */}
      <Button testID="shop-choice-confirm" icon={label.length > 28 ? undefined : 'cart-outline'} label={label} kind="accent" big={label.length <= 28} style={{ alignSelf: 'stretch', width: '100%', minHeight: 56, borderRadius: 18 }} onPress={onPress} />
    </View>
  );
}

function ChoiceHead({ recipe, title, sub, right }: { recipe?: Recipe; title: string; sub?: string; right?: React.ReactNode }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: S.md }} testID="shop-choice-head">
      {recipe ? <FoodThumb recipe={recipe} size={56} radius={12} /> : (
        <View style={{ width: 56, height: 56, borderRadius: 12, backgroundColor: C.coast, alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name="calendar-outline" size={24} color={C.navy} />
        </View>
      )}
      <View style={{ flex: 1 }}>
        <Text style={[F.h3]} numberOfLines={2} testID="shop-choice-title">{title}</Text>
        {sub && <Text style={F.small} testID="shop-choice-sub">{sub}</Text>}
      </View>
      {right}
    </View>
  );
}

/** Die beiden Bereiche „Das brauchst du“ und „Das hast du vielleicht zu Hause“ – auch im Ereignis-Blatt verwendet */
export function ChoiceSections({ rows, sel, setSel, week }: { rows: ChoiceRow[]; sel: Set<string>; setSel: (s: Set<string>) => void; week?: boolean }) {
  const [open, setOpen] = useState({ need: true, home: true });
  const need = rows.filter((r) => r.section === 'need');
  const home = rows.filter((r) => r.section === 'home');
  const toggle = (k: string) => {
    const n = new Set(sel);
    if (n.has(k)) n.delete(k);
    else n.add(k);
    setSel(n);
  };
  const setAll = (list: ChoiceRow[], on: boolean) => {
    const n = new Set(sel);
    for (const r of list) if (r.status !== 'stock') (on ? n.add(r.key) : n.delete(r.key));
    setSel(n);
  };
  return (
    <>
      {need.length > 0 && <Section id="need" title="Das brauchst du" rows={need} open={open.need} onOpen={() => setOpen({ ...open, need: !open.need })} sel={sel} toggle={toggle} setAll={setAll} week={!!week} />}
      {home.length > 0 && <Section id="home" title="Das hast du vielleicht zu Hause" rows={home} open={open.home} onOpen={() => setOpen({ ...open, home: !open.home })} sel={sel} toggle={toggle} setAll={setAll} week={!!week} />}
      {!rows.length && <Text style={F.small}>Für dieses Rezept ist nichts einzukaufen.</Text>}
    </>
  );
}

/** Zutaten direkt zur Einkaufsliste – ohne das Rezept einzuplanen (z. B. Kuchen, Dip, Mädelsabend) */
function RecipeChoice({ s }: { s: Extract<Props['s'], { mode: 'recipe' }> }) {
  const ui = useUi();
  const store = useStore();
  const recipes = useAllRecipes();
  const family = s.scope === 'family';
  const famRaw = useFamily((st) => st.checked[ITEMS_DOC]);
  const famPantry = useFamily((st) => st.pantry);
  const mineRaw = store.checked[ITEMS_DOC];
  const existing = s.itemId ? decodeItems(family ? famRaw : mineRaw).find((x) => x.id === s.itemId) : undefined;
  const r = recipes[s.recipeId];
  const [servings, setServings] = useState(existing?.recipe?.servings ?? r?.servings ?? 4);
  const item: ShopItem = existing ?? { id: `si${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, name: r?.title ?? 'Rezept', week: weekStartOf(new Date()), createdAt: Date.now(), updatedAt: Date.now() };
  const withServings: ShopItem = { ...item, recipe: { recipeId: s.recipeId, title: r?.title ?? '', servings, shop: existing?.recipe?.shop } };
  const sources = useMemo(() => shopItemSources([withServings], recipes), [servings, recipes]); // eslint-disable-line react-hooks/exhaustive-deps
  const pantry = family ? Object.values(famPantry) : store.pantry;
  const rows = useMemo(() => choiceRows(sources, { pantry, packs: store.packs, basics: store.profile.kitchenBasics, recipes }), [sources, pantry, store.packs, store.profile.kitchenBasics, recipes]);
  const [sel, setSel] = useState(() => initialSelection(rows, existing?.recipe?.shop ? [existing.recipe.shop] : []));
  if (!r) return null;
  const count = rows.filter((x) => sel.has(x.key) && x.status !== 'stock').length;
  const nText = `${count} ${count === 1 ? 'Zutat' : 'Zutaten'}`;
  const confirm = () => {
    const shop = choiceFor(sources.flatMap((x) => x.ingredients), rows, sel);
    saveShopItem(family, { ...withServings, recipe: { ...withServings.recipe!, shop }, done: undefined, doneWeek: undefined });
    ui.close();
    ui.showToast(count ? `${nText} für ${r.title} auf der Einkaufsliste` : `${r.title}: nichts einzukaufen`);
  };
  return (
    <Sheet visible title="Was brauchst du noch?" onClose={ui.close} testID="shop-choice" footer={<ChoiceFooter label={count ? `${nText} zur Einkaufsliste` : 'Nichts einkaufen'} onPress={confirm} />}>
      <ChoiceHead recipe={r} title={r.title} sub={`Ohne Wochenplan · ${fmtNum(servings, 1)} ${portionWord(r, servings)}`} right={<Stepper testID="shop-choice-servings" label={isCake(r) ? 'Stücke' : 'Portionen'} value={servings} onChange={setServings} step={1} min={1} max={200} />} />
      <ChoiceSections rows={rows} sel={sel} setSel={setSel} />
    </Sheet>
  );
}

/** Einkauf speichern – persönlich oder in der Familienliste (je Artikel ein Feld, synchronisiert) */
export function saveShopItem(family: boolean, it: ShopItem) {
  const set = family ? useFamily.getState().setChecked : useStore.getState().setChecked;
  set(ITEMS_DOC, it.id, JSON.stringify({ ...it, updatedAt: Date.now() }));
}

/** Einkaufswagen in der Rezeptansicht: Auswahl öffnen, dann direkt auf die Einkaufsliste */
export function addRecipeToList(recipeId: string, scope: 'me' | 'family' = 'me', itemId?: string) {
  useUi.getState().open({ type: 'shopChoice', mode: 'recipe', recipeId, scope, itemId });
}

function Section({ id, title, rows, open, onOpen, sel, toggle, setAll, week }: { id: 'need' | 'home'; title: string; rows: ChoiceRow[]; open: boolean; onOpen: () => void; sel: Set<string>; toggle: (k: string) => void; setAll: (rows: ChoiceRow[], on: boolean) => void; week: boolean }) {
  const pick = rows.filter((r) => r.status !== 'stock');
  const allOn = pick.length > 0 && pick.every((r) => sel.has(r.key));
  return (
    <View testID={`shop-choice-${id}`} style={{ backgroundColor: C.card, borderRadius: R.lg, padding: 6 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: id === 'need' ? C.pinkSoft : C.coast, borderRadius: R.md, paddingHorizontal: 12, minHeight: 46 }}>
        <Pressable testID={`shop-choice-${id}-toggle`} accessibilityRole="button" aria-expanded={open} onPress={onOpen} style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 46 }}>
          <Ionicons name={id === 'need' ? 'cart-outline' : 'home-outline'} size={20} color={C.navy} />
          <Text style={{ fontSize: 16, lineHeight: 21, fontFamily: FONT[700], color: C.navy, flex: 1, paddingVertical: 6 }}>
            {title} ({rows.length})
          </Text>
          <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={18} color={C.navy} />
        </Pressable>
      </View>
      {open && pick.length > 1 && (
        <Pressable testID={`shop-choice-${id}-all`} accessibilityRole="button" onPress={() => setAll(pick, !allOn)} hitSlop={6} style={{ alignSelf: 'flex-end', paddingHorizontal: 10, minHeight: 32, justifyContent: 'center' }}>
          <Text style={[F.tiny, { color: C.muted, textDecorationLine: 'underline' }]}>{allOn ? 'Auswahl aufheben' : 'Alle auswählen'}</Text>
        </Pressable>
      )}
      {open &&
        rows.map((r, i) => {
          const on = sel.has(r.key) && r.status !== 'stock';
          const stock = r.status === 'stock';
          const note = r.status === 'partial' ? r.stockText : stock ? r.stockText : week && r.usedIn.length > 1 ? r.usedIn.join(', ') : undefined;
          return (
            <Pressable
              key={r.key}
              testID={`shop-row-${r.key}`}
              accessibilityRole="checkbox"
              aria-checked={on}
              aria-disabled={stock}
              accessibilityLabel={`${r.amount ? `${r.amount} ` : ''}${r.name}${stock ? ', im Vorrat' : ''}`}
              disabled={stock}
              onPress={() => toggle(r.key)}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48, paddingHorizontal: 10, paddingVertical: 6, borderTopWidth: i ? 1 : 0, borderTopColor: C.line }}
            >
              {stock ? (
                <View style={{ width: 24, height: 24, alignItems: 'center', justifyContent: 'center' }}>
                  <Ionicons name="home" size={17} color={C.muted} />
                </View>
              ) : (
                <View style={{ width: 24, height: 24, borderRadius: 6, borderWidth: 1.5, borderColor: on ? C.pink : C.coastStrong, backgroundColor: on ? C.pink : C.white, alignItems: 'center', justifyContent: 'center' }}>
                  {on && <Ionicons name="checkmark" size={17} color={C.ink} />}
                </View>
              )}
              {!!r.amount && <Text style={[F.body, F.num, { fontFamily: FONT[700], minWidth: 72, color: C.navy }]}>{r.amount}</Text>}
              <View style={{ flex: 1 }}>
                <Text style={[F.body, { color: C.navy }]}>{r.name}</Text>
                {note && <Text style={[F.tiny, { color: C.muted }]} testID={`shop-row-note-${r.key}`}>{note}</Text>}
              </View>
            </Pressable>
          );
        })}
    </View>
  );
}

/** Eintrag mit Einkaufsauswahl einplanen (öffnet die Auswahl; erst die Bestätigung plant ein) */
export function planWithChoice(p: { week: string; scope?: 'me' | 'family'; kind: PlanKind; entry: PlanEntry; commit: (e: PlanEntry) => void; confirmLabel?: string }) {
  useUi.getState().open({ type: 'shopChoice', mode: 'plan', week: p.week, scope: p.scope ?? 'me', kind: p.kind, entry: p.entry, commit: p.commit, confirmLabel: p.confirmLabel });
}

