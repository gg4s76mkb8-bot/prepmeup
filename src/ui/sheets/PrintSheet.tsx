import React, { useState } from 'react';
import { Text } from 'react-native';
import { PRINT_PAGES, PrintPage, printHtml } from '../../domain/print';
import { buildShoppingList, dropCarried, firstShopDay, planSources, prepShopOverrides, shopItemSources, weekShoppingSources } from '../../domain/shopping';
import { addDays, weekStartOf } from '../../domain/dates';
import { fridgeDays } from '../../domain/mealprep';
import { ITEMS_DOC, decodeItems, visibleIn } from '../../domain/shopItems';
import { rulesOf } from '../../domain/rules';
import { activePlan, useStore } from '../../store/store';
import { Button, Chip, Notice, Row, Sheet } from '../components';
import { useShoppingPlan } from '../hooks';
import { F } from '../theme';
import { printDocument, useUi } from '../uiStore';

/** Druckfähige DIN-A4-Seiten: Wochenübersicht für den Kühlschrank, Rezepte, Einkaufsliste und Meal Prep. */
export function PrintSheet() {
  const ui = useUi();
  const store = useStore();
  const { plan } = useShoppingPlan();
  const [pages, setPages] = useState<PrintPage[]>(['week', 'recipes', 'shopping', 'mealprep']);
  const toggle = (p: PrintPage) => setPages((cur) => (cur.includes(p) ? cur.filter((x) => x !== p) : [...cur, p]));
  return (
    <Sheet
      visible
      title="Drucken (DIN A4)"
      onClose={ui.close}
      testID="print-sheet"
      footer={
        <Button
          testID="print-go"
          icon="print-outline"
          label="Druckansicht öffnen"
          disabled={!plan || pages.length === 0}
          onPress={async () => {
            if (!plan) return;
            const manual = decodeItems(store.checked[ITEMS_DOC]).filter((m) => visibleIn(m, plan.weekStart) && !m.done);
            // wie in der App: Meal Prep wird vor dem Kochtag eingekauft, auch wochenübergreifend
            const people = store.profile.people ?? 1;
            const next = weekStartOf(addDays(plan.weekStart, 7));
            const nextPlan = activePlan(store.weeks[next]);
            // wie in der App: Einkaufstage, Rezepte der Folgewoche, schon Gekauftes, Einkäufe ohne Wochenplan
            const shopDays = store.profile.shopDays;
            const thisWeek = weekStartOf(new Date());
            const { sources } = weekShoppingSources(
              dropCarried(planSources(plan, store.recipes, people, { prepShop: prepShopOverrides(store.checked[plan.weekStart]) }), store.checked[plan.weekStart]),
              nextPlan ? planSources(nextPlan, store.recipes, people, { prepShop: prepShopOverrides(store.checked[next]) }) : [],
              { nextFirstShop: firstShopDay(shopDays, nextPlan?.shopDay), ownFirstShop: plan.weekStart > thisWeek ? firstShopDay(shopDays, plan.shopDay) : undefined },
            );
            sources.push(...shopItemSources(manual, store.recipes));
            const items = buildShoppingList(undefined, store.recipes, store.pantry, store.packs, people, sources, {
              shopDays,
              today: plan.weekStart === thisWeek ? (new Date().getDay() + 6) % 7 : undefined,
              keepDays: fridgeDays(store.profile),
              shopDay: plan.shopDay,
              histamine: rulesOf(store.profile).histamine !== 'off',
              manual,
              basics: store.profile.kitchenBasics,
            });
            const order = PRINT_PAGES.map((p) => p.id).filter((p) => pages.includes(p));
            const ok = await printDocument(printHtml(order, plan, store.recipes, store.profile, items));
            ui.showToast(ok ? 'Druckdialog geöffnet – auch „Als PDF sichern“ ist möglich' : 'Drucken ist auf diesem Gerät nicht verfügbar');
          }}
        />
      }
    >
      <Text style={F.small}>Wähle die Seiten. Die Wochenübersicht ist für den Kühlschrank im Querformat gestaltet.</Text>
      <Row>
        {PRINT_PAGES.map((p) => (
          <Chip key={p.id} testID={`print-${p.id}`} label={p.label} selected={pages.includes(p.id)} onPress={() => toggle(p.id)} />
        ))}
      </Row>
      {!plan && <Notice tone="warn" icon="alert-circle-outline" text="Für diese Woche gibt es noch keinen Plan." />}
    </Sheet>
  );
}
