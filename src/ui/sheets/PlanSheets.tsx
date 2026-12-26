import { rulesOf } from '../../domain/rules';
import { portionWord } from '../../domain/cake';
import { Ionicons } from '@expo/vector-icons';
import React, { useMemo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { DAY_LONG, DAY_SHORT, cookDayLabel, uid } from '../../domain/dates';
import { planWithChoice } from './ShopChoiceSheet';
import { recipeNutrition } from '../../domain/nutrition';
import { BatchFactor, batchFactor, batchServings, entryIntake, isBatch } from '../../domain/quantity';
import { BatchToggle } from '../moments';
import { dayBalance, plannable } from '../../domain/planner';
import { mealTargets, proteinTarget } from '../../domain/protein';
import { Recipe, SLOTS, SLOT_LABEL, Slot } from '../../domain/types';
import { fmtNum } from '../../domain/units';
import { useStore } from '../../store/store';
import { RecipeCheck, checkRecipe } from '../../domain/rules';
import { FoodThumb } from '../FoodThumb';
import { fridgeDays } from '../../domain/mealprep';
import { Button, Chip, Field, Notice, Row, Sheet, Stepper, Tag } from '../components';
import { useViewedPlan } from '../hooks';
import { C, F, R, S, FONT } from '../theme';
import { SheetState, useUi } from '../uiStore';

function RecipeRow({ r, servings, onPress, best, testID, check }: { r: Recipe; servings: number; onPress: () => void; best?: boolean; testID?: string; check?: RecipeCheck }) {
  const n = recipeNutrition(r);
  const blocked = check?.status === 'blocked';
  const reason = check && check.status !== 'ok' ? check.issues.filter((i) => i.level !== 'info').map((i) => i.text).slice(0, 2).join('; ') : '';
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={`${r.title}, ${fmtNum(n.perServing.protein)} Gramm Protein pro ${portionWord(r)}${blocked ? `, ausgeschlossen: ${reason}` : ', auswählen'}`}
      aria-disabled={blocked}
      disabled={blocked}
      onPress={onPress}
      style={({ pressed }) => [{ backgroundColor: pressed ? C.coast : C.card, borderRadius: R.md, padding: S.sm, flexDirection: 'row', gap: S.md, borderWidth: 1, borderColor: best ? C.pink : C.line, opacity: blocked ? 0.6 : 1 }]}
    >
      <FoodThumb recipe={r} size={60} />
      <View style={{ flex: 1, gap: 4 }}>
      <Row style={{ justifyContent: 'space-between' }}>
        <Text style={[F.h3, { flex: 1 }]} numberOfLines={2}>
          {r.title}
        </Text>
        {best && <Tag label="Passt gut" tone="pink" />}
        {r.favorite && <Ionicons name="heart" size={16} color={C.pinkDeep} accessibilityLabel="Favorit" />}
      </Row>
      <Text style={[F.small, F.num]}>
        {n.provisional ? 'ca. ' : ''}
        {fmtNum(n.perServing.protein)} g Protein pro {portionWord(r)}
        {servings !== 1 ? ` · Beitrag bei ${fmtNum(servings, 2)} Port.: ${fmtNum(n.perServing.protein * servings)} g` : ''}
        {' · '}
        {fmtNum(n.perServing.veg + n.perServing.fruit)} g Obst/Gemüse
      </Text>
      <Row gap={6}>
        {r.tags.slice(0, 4).map((t) => (
          <Tag key={t} label={t} />
        ))}
        {n.provisional && <Tag label="Werte fehlen" tone="warn" />}
        {check?.status === 'review' && <Tag label="⚠ bitte prüfen" tone="warn" />}
        {blocked && <Tag label="✕ ausgeschlossen" tone="warn" />}
      </Row>
      {reason ? <Text style={[F.tiny, { color: C.ink }]}>{reason}</Text> : null}
      </View>
    </Pressable>
  );
}

export function PickerSheet({ s }: { s: Extract<SheetState, { type: 'picker' }> }) {
  const ui = useUi();
  const store = useStore();
  const { plan, kind, week } = useViewedPlan();
  const [q, setQ] = useState('');
  const [all, setAll] = useState(false);
  const [slot, setSlot] = useState<Slot>(s.slot);
  const [day, setDay] = useState(s.day);
  const swapEntry = s.entryId ? plan?.entries.find((e) => e.id === s.entryId) : undefined;
  const [servings, setServings] = useState(swapEntry?.servings ?? 1);
  const b = dayBalance(plan, day, store.recipes, store.profile);
  const target = proteinTarget(store.profile).target;
  const slotTarget = mealTargets(target, store.profile.mealShares)[slot];
  const currentProtein = swapEntry ? recipeNutrition(store.recipes[swapEntry.recipeId]).perServing.protein * swapEntry.servings : 0;
  const need = Math.max(slotTarget, b.missingProtein + currentProtein);
  const list = useMemo(() => {
    const ql = q.trim().toLowerCase();
    return Object.values(store.recipes)
      .filter((r) => plannable(r) && (all || r.mealTypes.includes(slot)))
      .filter((r) => !ql || r.title.toLowerCase().includes(ql) || r.ingredients.some((i) => i.name.toLowerCase().includes(ql)))
      .map((r) => {
        const check = checkRecipe(r, rulesOf(store.profile));
        const rank = check.status === 'ok' ? 0 : check.status === 'review' ? 1000 : 2000;
        return { r, check, fit: rank + Math.abs(recipeNutrition(r).perServing.protein * servings - need) - (r.favorite ? 3 : 0) };
      })
      .sort((a, z) => a.fit - z.fit);
  }, [store.recipes, rulesOf(store.profile), q, all, slot, servings, need]);

  const choose = (r: Recipe) => {
    if (s.mode === 'swap' && s.entryId) {
      store.swapEntry(week, kind, s.entryId, r.id);
      store.setServings(week, kind, s.entryId, servings);
      // neue Zutaten: Standardauswahl
      store.patchEntry(week, kind, s.entryId, { shop: undefined });
      ui.showToast(`Getauscht: ${r.title}`);
    } else {
      // Rezeptmenge (Salat, Dip, Platte): Originalmenge – Verzehrmenge in g optional im Eintrag
      // erst die Einkaufsauswahl bestätigen, dann einplanen
      const entry = { id: uid('e'), day, slot, recipeId: r.id, servings: isBatch(r) ? batchServings(r, 1) : servings, pinned: false };
      return planWithChoice({ week, kind, entry, commit: (e) => store.addPlanEntry(week, kind, e) });
    }
    ui.close();
  };

  return (
    <Sheet visible title={s.mode === 'swap' ? 'Mahlzeit austauschen' : 'Mahlzeit hinzufügen'} onClose={ui.close} testID="picker-sheet">
      {s.mode === 'add' && (
        <View style={{ gap: S.sm }}>
          <Text style={[F.small, { fontFamily: FONT[700], color: C.navy }]}>Tag</Text>
          <Row gap={6}>
            {DAY_SHORT.map((d, i) => (
              <Chip key={d} label={d} selected={day === i} onPress={() => setDay(i)} />
            ))}
          </Row>
          <Text style={[F.small, { fontFamily: FONT[700], color: C.navy }]}>Mahlzeit</Text>
          <Row gap={6}>
            {SLOTS.map((sl) => (
              <Chip key={sl} testID={`pick-slot-${sl}`} label={SLOT_LABEL[sl]} selected={slot === sl} onPress={() => setSlot(sl)} />
            ))}
          </Row>
        </View>
      )}
      <Notice
        icon="barbell-outline"
        text={`${DAY_LONG[day]}: ${fmtNum(b.nutr.protein)} von ${b.target} g Protein geplant${b.missingProtein > 0 ? `, es fehlen ${fmtNum(b.missingProtein)} g` : ' – Ziel erreicht'}. Richtwert ${SLOT_LABEL[slot]}: ≈ ${slotTarget} g.`}
      />
      <Row style={{ justifyContent: 'space-between' }}>
        <Text style={[F.h3]}>Portionen</Text>
        <Stepper testID="picker-servings" label="Portionen" value={servings} onChange={setServings} step={0.5} min={0.5} />
      </Row>
      <Field label="Suchen" placeholder="Rezept oder Zutat" value={q} onChangeText={setQ} testID="picker-search" />
      <Chip label={all ? 'Alle Rezepte' : `Nur passend für ${SLOT_LABEL[slot]}`} selected={all} onPress={() => setAll(!all)} icon="options-outline" />
      {list.length === 0 && <Text style={F.small}>Keine passenden Rezepte. Lege ein neues Rezept an oder zeige alle Rezepte.</Text>}
      {list.map(({ r, check }, i) => (
        <RecipeRow key={r.id} r={r} check={check} servings={servings} best={i < 2 && !q && check.status === 'ok'} onPress={() => choose(r)} testID={`pick-${r.id}`} />
      ))}
    </Sheet>
  );
}

export function EntrySheet({ s }: { s: Extract<SheetState, { type: 'entry' }> }) {
  const ui = useUi();
  const store = useStore();
  const { plan, kind, week } = useViewedPlan();
  const e = plan?.entries.find((x) => x.id === s.entryId);
  const [day, setDay] = useState(e?.day ?? 0);
  const [slot, setSlot] = useState<Slot>(e?.slot ?? 'lunch');
  if (!e) return null;
  const r = store.recipes[e.recipeId];
  const n = r ? recipeNutrition(r) : undefined;
  const batch = e.batchId ? plan?.batches.find((b) => b.id === e.batchId) : undefined;
  return (
    <Sheet visible title={r?.title ?? 'Mahlzeit'} onClose={ui.close} testID="entry-sheet">
      <Text style={F.small}>
        {DAY_LONG[e.day]} · {SLOT_LABEL[e.slot]}
        {r && !isBatch(r) ? ` · ${fmtNum(n?.perServing.protein ?? 0)} g Protein pro ${portionWord(store.recipes[e.recipeId])}` : ''}
      </Text>
      {r && isBatch(r) ? (
        <View style={{ gap: S.sm }} testID="entry-batch">
          <Text style={F.h3}>Rezeptmenge</Text>
          <BatchToggle testID="entry-factor" value={batchFactor(r, e.servings)} onChange={(f: BatchFactor) => store.setServings(week, kind, e.id, batchServings(r, f))} />
          <Text style={F.tiny}>Für Einkauf und Vorbereitung. In deine Ziele fließt nur deine eigene Verzehrmenge ein.</Text>
          <Field
            label="Meine Verzehrmenge in g (optional)"
            placeholder="z. B. 250"
            keyboardType="number-pad"
            value={e.eatGrams ? String(e.eatGrams) : ''}
            onChangeText={(v) => store.setEatGrams(week, kind, e.id, Number(v.replace(/[^0-9]/g, '')) || undefined)}
            testID="entry-grams"
          />
          <Text style={[F.small, F.num]} testID="entry-intake">
            {(() => {
              const x = entryIntake(e, r);
              return x.unknown ? (e.eatGrams ? 'Nährwerte pro 100 g nicht berechenbar – zählt nicht für deine Ziele.' : 'Ohne Verzehrmenge zählt dieser Salat nicht für deine Ziele.') : `Beitrag: ${fmtNum(x.nutr.protein)} g Protein · ${fmtNum(x.nutr.kcal)} kcal`;
            })()}
          </Text>
        </View>
      ) : (
        <>
          <Row style={{ justifyContent: 'space-between' }}>
            <Text style={F.h3}>Portionen</Text>
            <Stepper testID="entry-servings" label="Portionen" value={e.servings} onChange={(v) => store.setServings(week, kind, e.id, v)} />
          </Row>
          <Text style={[F.small, F.num]}>Beitrag: {fmtNum((n?.perServing.protein ?? 0) * e.servings)} g Protein</Text>
        </>
      )}
      {batch && <Notice icon="flame-outline" text={`Teil einer Meal-Prep-Charge (${cookDayLabel(batch.cookDay)} gekocht). Beim Verschieben bleibt die Zuordnung erhalten.`} />}
      <Row>
        <Button icon="swap-horizontal" label="Austauschen" kind="soft" onPress={() => ui.open({ type: 'picker', day: e.day, slot: e.slot, mode: 'swap', entryId: e.id })} testID="entry-swap" />
        <Button testID="entry-pin" icon={e.pinned ? 'lock-closed' : 'lock-open-outline'} label={e.pinned ? 'Fixierung lösen' : 'Fixieren'} kind="soft" onPress={() => store.togglePin(week, kind, e.id)} />
        <Button icon="book-outline" label="Rezept ansehen" kind="ghost" onPress={() => { ui.close(); ui.push({ name: 'recipe', id: e.recipeId, servings: e.servings }); }} />
        <Button testID="entry-shop" icon="cart-outline" label="Einkaufsauswahl bearbeiten" kind="soft" onPress={() => ui.open({ type: 'shopChoice', mode: 'edit', week, scope: 'me', kind, entryId: e.id })} />
      </Row>
      <View style={{ gap: S.sm, backgroundColor: C.card, padding: S.md, borderRadius: R.md }}>
        <Text style={F.h3}>Verschieben oder kopieren nach</Text>
        <Row gap={6}>
          {DAY_SHORT.map((d, i) => (
            <Chip key={d} label={d} selected={day === i} onPress={() => setDay(i)} />
          ))}
        </Row>
        <Row gap={6}>
          {SLOTS.map((sl) => (
            <Chip key={sl} label={SLOT_LABEL[sl]} selected={slot === sl} onPress={() => setSlot(sl)} />
          ))}
        </Row>
        {batch && day <= batch.cookDay && <Notice tone="warn" text="Dieser Tag liegt vor dem Kochtag der Charge." />}
        <Row>
          <Button icon="arrow-forward" label="Verschieben" kind="primary" small onPress={() => { store.moveEntry(week, kind, e.id, day, slot); ui.showToast(`Verschoben auf ${DAY_LONG[day]}`); ui.close(); }} testID="entry-move" />
          <Button icon="copy-outline" label="Kopieren" kind="soft" small onPress={() => { store.copyEntry(week, kind, e.id, day, slot); ui.showToast(`Kopiert auf ${DAY_LONG[day]}`); ui.close(); }} testID="entry-copy" />
        </Row>
      </View>
      <Button icon="trash-outline" label="Aus dem Plan entfernen" kind="danger" onPress={() => { store.removeEntry(week, kind, e.id); ui.close(); ui.showToast('Mahlzeit entfernt'); }} testID="entry-remove" />
    </Sheet>
  );
}

export function BatchSheet({ s }: { s: Extract<SheetState, { type: 'batch' }> }) {
  const ui = useUi();
  const store = useStore();
  const { plan, kind, week } = useViewedPlan();
  const existing = s.batchId ? plan?.batches.find((b) => b.id === s.batchId) : undefined;
  const existingEntries = existing ? plan!.entries.filter((e) => e.batchId === existing.id) : [];
  const [recipeId, setRecipeId] = useState<string | undefined>(existing?.recipeId ?? s.recipeId);
  const recipe = recipeId ? store.recipes[recipeId] : undefined;
  const [cookDay, setCookDay] = useState(existing?.cookDay ?? -1);
  const [total, setTotal] = useState(existing?.totalServings ?? recipe?.servings ?? 4);
  const [assign, setAssign] = useState<{ day: number; slot: Slot; servings: number }[]>(
    existingEntries.length ? existingEntries.map((e) => ({ day: e.day, slot: e.slot, servings: e.servings })) : [],
  );
  const [slot, setSlot] = useState<Slot>('lunch');
  const [q, setQ] = useState('');
  const assigned = assign.reduce((a, x) => a + x.servings, 0);
  const candidates = Object.values(store.recipes)
    .filter(plannable)
    .filter((r) => !q || r.title.toLowerCase().includes(q.toLowerCase()))
    .sort((a, z) => Number(z.tags.includes('Meal Prep')) - Number(a.tags.includes('Meal Prep')) || a.title.localeCompare(z.title, 'de'));
  const toggleDay = (d: number) =>
    setAssign((cur) => (cur.some((a) => a.day === d && a.slot === slot) ? cur.filter((a) => !(a.day === d && a.slot === slot)) : [...cur, { day: d, slot, servings: 1 }].sort((a, z) => a.day - z.day)));
  const keep = fridgeDays(store.profile);
  const late = assign.filter((a) => a.day > cookDay + keep);
  const n = recipe ? recipeNutrition(recipe) : undefined;
  // Rezeptmenge (Salat, Dip, Platte): Original oder doppelt kochen, auf die Tage verteilt
  const batchR = isBatch(recipe);
  const share = (list: typeof assign) => (batchR && list.length ? list.map((a) => ({ ...a, servings: Math.round((total / list.length) * 100) / 100 })) : list);
  const occupiedOther = assign.filter((a) => plan?.entries.some((e) => e.day === a.day && e.slot === a.slot && e.batchId !== existing?.id));

  return (
    <Sheet
      visible
      title={existing ? 'Meal-Prep-Charge bearbeiten' : 'Meal-Prep-Charge planen'}
      onClose={ui.close}
      testID="batch-sheet"
      footer={
        <>
          <Button
            testID="batch-save"
            icon="checkmark"
            label="Charge speichern"
            disabled={!recipe || assign.length === 0}
            onPress={() => {
              store.saveBatch(week, kind, { id: existing?.id, recipeId: recipeId!, cookDay, totalServings: batchR ? total : Math.max(total, assigned) }, share(assign));
              ui.close();
              ui.showToast('Meal Prep eingeplant');
            }}
          />
          {existing && (
            <Button icon="trash-outline" label="Charge auflösen" kind="danger" onPress={() => { store.deleteBatch(week, kind, existing.id); ui.close(); }} />
          )}
        </>
      }
    >
      {!recipe ? (
        <>
          <Text style={F.h3}>1. Rezept wählen</Text>
          <Field label="Suchen" value={q} onChangeText={setQ} placeholder="z. B. Dal" testID="batch-search" />
          {candidates.map((r) => (
            <RecipeRow key={r.id} r={r} check={checkRecipe(r, rulesOf(store.profile))} servings={1} onPress={() => { setRecipeId(r.id); setTotal(r.servings); }} testID={`batch-pick-${r.id}`} />
          ))}
        </>
      ) : (
        <>
          <Row style={{ justifyContent: 'space-between' }}>
            <Text style={[F.h3, { flex: 1 }]}>{recipe.title}</Text>
            {!existing && <Button label="Anderes Rezept" kind="ghost" small onPress={() => setRecipeId(undefined)} />}
          </Row>
          <View style={{ gap: S.sm }}>
            <Text style={F.h3}>Kochtag</Text>
            <Row gap={6}>
              <Chip label="So (Vorwoche)" selected={cookDay === -1} onPress={() => setCookDay(-1)} testID="cook--1" />
              {DAY_SHORT.map((d, i) => (
                <Chip key={d} label={d} selected={cookDay === i} onPress={() => setCookDay(i)} testID={`cook-${i}`} />
              ))}
            </Row>
          </View>
          {batchR ? (
            <View style={{ gap: S.sm }} testID="batch-amount">
              <Text style={F.h3}>Rezeptmenge kochen</Text>
              <BatchToggle testID="batch-factor" value={batchFactor(recipe, total)} onChange={(f) => setTotal(batchServings(recipe, f))} />
              <Text style={F.tiny}>Eingekauft wird einmal für die gesamte Menge. Deine Verzehrmenge in g trägst du im Wochenplan ein.</Text>
            </View>
          ) : (
          <Row style={{ justifyContent: 'space-between' }}>
            <View style={{ flex: 1 }}>
              <Text style={F.h3}>Portionen kochen</Text>
              <Text style={F.tiny}>Eingekauft wird einmal für die gesamte Kochmenge.</Text>
            </View>
            <Stepper testID="batch-total" label="Portionen kochen" value={total} onChange={setTotal} step={1} min={1} />
          </Row>
          )}
          <View style={{ gap: S.sm }}>
            <Text style={F.h3}>Essen an diesen Tagen</Text>
            <Row gap={6}>
              {(['lunch', 'dinner', 'breakfast', 'snack'] as Slot[]).map((sl) => (
                <Chip key={sl} label={SLOT_LABEL[sl]} selected={slot === sl} onPress={() => setSlot(sl)} testID={`batch-slot-${sl}`} />
              ))}
            </Row>
            <Row gap={6}>
              {DAY_SHORT.map((d, i) => (
                <Chip key={d} testID={`batch-day-${i}`} label={d} selected={assign.some((a) => a.day === i && a.slot === slot)} onPress={() => toggleDay(i)} />
              ))}
            </Row>
          </View>
          {!batchR && assign.map((a, idx) => (
            <Row key={`${a.day}-${a.slot}`} style={{ justifyContent: 'space-between', backgroundColor: C.card, padding: S.sm, paddingLeft: S.md, borderRadius: R.md }}>
              <View style={{ flex: 1 }}>
                <Text style={F.h3}>
                  {DAY_LONG[a.day]} · {SLOT_LABEL[a.slot]}
                </Text>
                <Text style={[F.tiny, F.num]}>{fmtNum((n?.perServing.protein ?? 0) * a.servings)} g Protein</Text>
              </View>
              <Stepper label={`Portionen ${DAY_LONG[a.day]}`} value={a.servings} onChange={(v) => setAssign((cur) => cur.map((x, j) => (j === idx ? { ...x, servings: v } : x)))} />
            </Row>
          ))}
          {!batchR && <Notice
            icon="calculator-outline"
            text={`${cookDayLabel(cookDay)}: ${fmtNum(Math.max(total, assigned), 1)} Portionen kochen · ${fmtNum(assigned, 1)} eingeplant${total - assigned > 0 ? ` · ${fmtNum(total - assigned, 1)} übrig (einfrieren oder später einplanen)` : ''}${assigned > total ? ' · Kochmenge wird auf die eingeplanten Portionen erhöht' : ''}`}
          />}
          {occupiedOther.length > 0 && <Notice tone="warn" text={`Ersetzt bestehende Mahlzeiten: ${occupiedOther.map((a) => `${DAY_SHORT[a.day]} ${SLOT_LABEL[a.slot]}`).join(', ')}`} />}
          {assign.some((a) => a.day <= cookDay) && <Notice tone="warn" text="Mindestens ein Tag liegt vor oder auf dem Kochtag." />}
          {late.length > 0 && (
            <Notice tone="warn" icon="snow-outline" text={`Nicht tagelang im Kühlschrank lagern: Portionen später als ${keep === 1 ? 'einen Tag' : 'zwei Tage'} nach dem Kochen direkt nach dem Abkühlen einfrieren und im Kühlschrank auftauen.${keep === 1 ? ' Histaminarm: Einfrieren entfernt kein bereits gebildetes Histamin.' : ''}`} />
          )}
        </>
      )}
    </Sheet>
  );
}
