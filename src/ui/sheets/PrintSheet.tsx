import React, { useState } from 'react';
import { Text } from 'react-native';
import { PRINT_PAGES, PrintPage, printHtml } from '../../domain/print';
import { buildShoppingList } from '../../domain/shopping';
import { ITEMS_DOC, decodeItems, visibleIn } from '../../domain/shopItems';
import { rulesOf } from '../../domain/rules';
import { useStore } from '../../store/store';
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
            const items = buildShoppingList(plan, store.recipes, store.pantry, store.packs, store.profile.people ?? 1, undefined, {
              shopDay: plan.shopDay,
              histamine: rulesOf(store.profile).histamine !== 'off',
              manual,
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
