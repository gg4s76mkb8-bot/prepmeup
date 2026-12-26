import { Ionicons } from '@expo/vector-icons';
import React, { useMemo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { familyMealSources } from '../../domain/familyPlan';
import { ChoiceRow, choiceFor, choiceRows, initialSelection } from '../../domain/shopChoice';
import { IngredientSource, planSources } from '../../domain/shopping';
import { PlanEntry, Recipe, ShopChoice, WeekPlan } from '../../domain/types';
import { fmtNum } from '../../domain/units';
import { DAY_LONG } from '../../domain/dates';
import { useFamily } from '../../store/family';
import { PlanKind, useStore } from '../../store/store';
import { Button, Sheet } from '../components';
import { FoodThumb } from '../FoodThumb';
import { useAllRecipes, useFamilyCtx } from '../people';
import { C, F, FONT, R, S } from '../theme';
import { SheetState, useUi } from '../uiStore';

type Props = { s: Extract<SheetState, { type: 'shopChoice' }> };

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
  const [open, setOpen] = useState({ need: true, home: true });
  const need = rows.filter((r) => r.section === 'need');
  const home = rows.filter((r) => r.section === 'home');
  const count = rows.filter((r) => sel.has(r.key) && r.status !== 'stock').length;

  const recipe: Recipe | undefined = s.mode === 'week' ? undefined : recipes[targets[0]?.sources[0]?.recipeId ?? (s.mode === 'plan' ? s.entry.recipeId : '')];
  const entry = s.mode === 'plan' ? s.entry : s.mode === 'edit' ? plan.entries.find((x) => x.id === s.entryId) : undefined;
  const batch = only?.kind === 'batch' ? plan.batches.find((b) => b.id === only.id) : undefined;
  const portions = batch ? batch.totalServings : entry ? entry.servings * (entry.people?.length ? 1 : people) : 0;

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
    ui.showToast(s.mode === 'plan' ? `${recipe?.title ?? 'Rezept'} am ${DAY_LONG[s.entry.day]} eingeplant · ${n}` : count ? n : 'Einkaufsauswahl gespeichert');
  };

  const title = s.mode === 'week' ? 'Wocheneinkauf' : (recipe?.title ?? 'Rezept');
  const sub = s.mode === 'week' ? `${targets.length} ${targets.length === 1 ? 'Rezept' : 'Rezepte'}` : portions ? `${fmtNum(portions, 1)} ${portions === 1 ? 'Portion' : 'Portionen'}` : undefined;
  const label = count ? `${count} ${count === 1 ? 'Zutat' : 'Zutaten'} zur Einkaufsliste` : s.mode === 'plan' ? 'Ohne Einkauf einplanen' : 'Nichts einkaufen';

  return (
    <Sheet
      visible
      title="Was brauchst du noch?"
      onClose={ui.close}
      testID="shop-choice"
      footer={<Button testID="shop-choice-confirm" icon="cart-outline" label={label} kind="accent" big style={{ alignSelf: 'stretch', width: '100%' }} onPress={confirm} />}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: S.md }} testID="shop-choice-head">
        {recipe ? <FoodThumb recipe={recipe} size={56} radius={12} /> : (
          <View style={{ width: 56, height: 56, borderRadius: 12, backgroundColor: C.coast, alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name="calendar-outline" size={24} color={C.navy} />
          </View>
        )}
        <View style={{ flex: 1 }}>
          <Text style={[F.h3]} numberOfLines={2} testID="shop-choice-title">{title}</Text>
          {sub && <Text style={F.small}>{sub}</Text>}
        </View>
      </View>
      {need.length > 0 && <Section id="need" title="Das brauchst du" rows={need} open={open.need} onOpen={() => setOpen({ ...open, need: !open.need })} sel={sel} toggle={toggle} setAll={setAll} week={s.mode === 'week'} />}
      {home.length > 0 && <Section id="home" title="Das hast du vielleicht zu Hause" rows={home} open={open.home} onOpen={() => setOpen({ ...open, home: !open.home })} sel={sel} toggle={toggle} setAll={setAll} week={s.mode === 'week'} />}
      {!rows.length && <Text style={F.small}>Für dieses Rezept ist nichts einzukaufen.</Text>}
    </Sheet>
  );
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
export function planWithChoice(p: { week: string; scope?: 'me' | 'family'; kind: PlanKind; entry: PlanEntry; commit: (e: PlanEntry) => void }) {
  useUi.getState().open({ type: 'shopChoice', mode: 'plan', week: p.week, scope: p.scope ?? 'me', kind: p.kind, entry: p.entry, commit: p.commit });
}

