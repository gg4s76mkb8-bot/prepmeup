/**
 * Smart Recipe Adaptation: Basisrezept + persönliche Portionen, Austauschzutaten, Ergänzungen,
 * getrennte Zubereitung und Teilungsstelle je Person. Varianten bleiben mit dem Basisrezept verknüpft.
 */
import { Ionicons } from '@expo/vector-icons';
import React, { useMemo, useState } from 'react';
import { Text, View } from 'react-native';
import { AltSuggestion, alternativesFor } from '../../domain/alternatives';
import { AltWheel } from '../recipeParts';
import { adaptRecipe, CHANGE_LABEL, COMPONENT_LABEL, Component, variantFrom } from '../../domain/adaptation';
import { uid } from '../../domain/dates';
import { SUITABILITY_ICON, SUITABILITY_LABEL } from '../../domain/suitability';
import { RecipeVariant, SLOT_LABEL, SLOTS, Slot, VariantChange } from '../../domain/types';
import { fmtAmount, fmtIngredientLine, fmtNum, noFixedAmount } from '../../domain/units';
import { useFamily } from '../../store/family';
import { useStore } from '../../store/store';
import { Button, Card, Chip, Field, Notice, Row, Sheet } from '../components';
import { useAllRecipes, useFamilyCtx } from '../people';
import { C, F, FONT, R, S } from '../theme';
import { SheetState, useUi } from '../uiStore';

type Overrides = Record<string, Record<number, { status?: VariantChange['status']; amount?: number }>>;

export function AdaptSheet({ s }: { s: Extract<SheetState, { type: 'adapt' }> }) {
  const ui = useUi();
  const fam = useFamilyCtx();
  const recipes = useAllRecipes();
  const famRecipes = useFamily((st) => st.recipes);
  const upsertFam = useFamily((st) => st.upsertRecipe);
  const saveVariant = useStore((st) => st.saveVariant);
  const deleteVariant = useStore((st) => st.deleteVariant);
  const recipe = recipes[s.recipeId];
  const [people, setPeople] = useState<string[]>(Object.keys(fam.diners));
  const [slot, setSlot] = useState<Slot>(s.slot ?? recipe?.mealTypes.find((m) => m !== 'snack') ?? 'lunch');
  const [over, setOver] = useState<Overrides>({});
  const [wheelOpen, setWheelOpen] = useState<string | undefined>();
  const a = useMemo(() => (recipe ? adaptRecipe(recipe, people.map((id) => fam.diners[id]).filter(Boolean), slot) : undefined), [recipe, people, slot, fam.diners]);
  if (!recipe || !a) return null;
  const isFamilyRecipe = !!famRecipes[recipe.id];

  const store = (v: RecipeVariant | undefined, personId: string) => {
    if (isFamilyRecipe) {
      const variants = [...(recipe.variants ?? []).filter((x) => x.personId !== personId), ...(v ? [v] : [])];
      upsertFam({ ...recipe, variants });
    } else if (v) saveVariant(recipe.id, v);
    else {
      const old = recipe.variants?.find((x) => x.personId === personId);
      if (old) deleteVariant(recipe.id, old.id);
    }
  };

  return (
    <Sheet visible title={`Anpassen: ${recipe.title}`} onClose={ui.close} testID="adapt-sheet">
      <Text style={F.small}>Ein Basisgericht für alle – mit individuellen Portionen, Austauschzutaten und Ergänzungen. Gespeicherte Varianten bleiben mit dem Basisrezept verknüpft; Nährwerte, Einkaufsliste und Meal Prep werden neu berechnet.</Text>
      {Object.keys(fam.diners).length > 1 && (
        <View style={{ gap: S.sm }}>
          <Text style={F.h3}>Wer isst mit?</Text>
          <Row>
            {Object.values(fam.diners).map((d) => (
              <Chip key={d.id} label={d.name} selected={people.includes(d.id)} onPress={() => setPeople(people.includes(d.id) ? people.filter((x) => x !== d.id) : [...people, d.id])} />
            ))}
          </Row>
        </View>
      )}
      <Row>
        {SLOTS.map((sl) => (
          <Chip key={sl} label={SLOT_LABEL[sl]} selected={slot === sl} onPress={() => setSlot(sl)} />
        ))}
      </Row>
      <Notice tone={a.status === 'suitable' && !a.allergyCaution ? 'coast' : 'warn'} icon={a.allergyCaution ? 'alert-circle-outline' : 'people-outline'} text={a.label} />

      {a.people.map((p) => {
        const ov = over[p.diner.id] ?? {};
        const changes = p.changes.map((c, i) => ({ ...c, ...(ov[i]?.status ? { status: ov[i].status! } : {}), ...(ov[i]?.amount !== undefined ? { amount: ov[i].amount } : {}) }));
        const saved = recipe.variants?.find((v) => v.personId === p.diner.id);
        const setC = (i: number, x: { status?: VariantChange['status']; amount?: number }) => setOver({ ...over, [p.diner.id]: { ...ov, [i]: { ...ov[i], ...x } } });
        return (
          <Card key={p.diner.id} testID="adapt-person">
            <Row style={{ justifyContent: 'space-between' }}>
              <Row gap={6}>
                <Ionicons name={SUITABILITY_ICON[p.status] as React.ComponentProps<typeof Ionicons>['name']} size={20} color={C.navy} />
                <Text style={F.h3}>{p.diner.name}</Text>
              </Row>
              <Text style={[F.small, { fontFamily: FONT[700], color: C.navy }]}>{SUITABILITY_LABEL[p.status]}</Text>
            </Row>
            <Text style={F.small}>
              Portion: {(Object.keys(p.factors) as Component[])
                .filter((k) => k !== 'other')
                .map((k) => `${COMPONENT_LABEL[k]} ×${fmtNum(p.factors[k], 2)}`)
                .join(' · ')}
            </Text>
            <Text style={F.small}>
              {p.estimated ? 'ca. ' : ''}
              {fmtNum(p.nutrition.protein)} g Protein · {fmtNum(p.nutrition.kcal)} kcal · {fmtNum(p.nutrition.veg)} g Gemüse
              {p.mealProteinTarget ? ` (Ziel dieser Mahlzeit ~${fmtNum(p.mealProteinTarget)} g Protein)` : ''}
            </Text>
            {changes.length > 0 && (
              <View style={{ gap: 6 }}>
                {changes.map((c, i) => (
                  <View key={i} style={{ padding: S.sm, borderRadius: R.md, backgroundColor: c.status === 'rejected' ? C.sandDeep : C.sand, gap: 4 }}>
                    <Text style={[F.small, { color: C.navy, fontFamily: FONT[700], textDecorationLine: c.status === 'rejected' ? 'line-through' : 'none' }]}>
                      {CHANGE_LABEL[c.kind]}
                      {c.name ? `: ${c.name}` : ''}
                      {c.amount !== undefined ? ` ${fmtNum(c.amount)} ${c.unit ?? ''}` : ''}
                      {c.factor !== undefined ? ` ×${fmtNum(c.factor, 2)}` : ''}
                    </Text>
                    <Text style={F.tiny}>{c.reason}</Text>
                    {c.kind === 'swap' && c.ingredientId && c.status !== 'rejected' && (() => {
                      const orig = recipe.ingredients.find((x) => x.id === c.ingredientId);
                      const alts = orig && p.diner.rules ? alternativesFor(orig, p.diner.rules) : [];
                      if (!orig || alts.length < 2) return null;
                      const key = `${p.diner.id}:${i}`;
                      const sug: AltSuggestion = { ingredientId: orig.id, from: orig.name, reason: c.reason, level: 'block', options: [{ name: orig.name, amount: orig.amount, unit: orig.unit, original: true }, ...alts], best: Math.max(1, alts.findIndex((a) => a.foodId === c.foodId) + 1) };
                      return wheelOpen === key ? (
                        <AltWheel
                          s={sug}
                          testID={`adapt-wheel-${p.diner.id}-${i}`}
                          initial={c.foodId}
                          onConfirm={(o) => {
                            const next = changes.map((x, k) => (k === i ? (o.original ? { ...x, status: 'rejected' as const } : { ...x, foodId: o.foodId, name: o.name, status: 'accepted' as const }) : x));
                            const v = variantFrom({ ...p, changes: next }, saved?.id ?? uid('v'));
                            v.changes = next.filter((x) => x.kind !== 'portion');
                            store(v, p.diner.id);
                            setOver({ ...over, [p.diner.id]: {} });
                            setWheelOpen(undefined);
                            ui.showToast(`${p.diner.name}: ${o.original ? orig.name : o.name} übernommen`);
                          }}
                        />
                      ) : (
                        <Button testID={`adapt-alt-${p.diner.id}-${i}`} small kind="soft" icon="swap-vertical-outline" label="Andere Alternative wählen" onPress={() => setWheelOpen(key)} />
                      );
                    })()}
                    {c.kind !== 'portion' && (
                      <Row>
                        <Chip label="Übernehmen" selected={c.status !== 'rejected'} onPress={() => setC(i, { status: 'accepted' })} />
                        <Chip label="Ablehnen" selected={c.status === 'rejected'} onPress={() => setC(i, { status: 'rejected' })} />
                        {(c.kind === 'add' || c.kind === 'side' || c.kind === 'swap') && c.amount !== undefined && (
                          <Field label="Menge" value={String(ov[i]?.amount ?? c.amount)} onChangeText={(v) => setC(i, { amount: Number(v.replace(',', '.')) || 0, status: 'accepted' })} keyboardType="decimal-pad" style={{ width: 110 }} />
                        )}
                      </Row>
                    )}
                  </View>
                ))}
              </View>
            )}
            {p.split && (
              <Row style={{ flexWrap: 'nowrap', alignItems: 'flex-start' }}>
                <Ionicons name="git-branch-outline" size={18} color={C.navy} />
                <Text style={[F.small, { flex: 1, color: C.navy }]}>{p.split.text}</Text>
              </Row>
            )}
            {p.reasons.map((r) => (
              <Text key={r} style={F.tiny}>
                • {r}
              </Text>
            ))}
            {p.check.notes.map((n) => (
              <Text key={n} style={F.tiny}>
                • {n}
              </Text>
            ))}
            <Row>
              <Button
                small
                testID="adapt-save"
                kind="accent"
                icon="bookmark-outline"
                label={saved ? 'Variante aktualisieren' : 'Als Variante speichern'}
                onPress={() => {
                  const v = variantFrom({ ...p, changes }, saved?.id ?? uid('v'));
                  v.changes = changes.filter((c) => c.kind !== 'portion');
                  store(v, p.diner.id);
                  ui.showToast(`Variante für ${p.diner.name} gespeichert`);
                }}
              />
              {saved && <Button small kind="ghost" label="Variante verwerfen" onPress={() => store(undefined, p.diner.id)} />}
            </Row>
          </Card>
        );
      })}
      <Card>
        <Text style={F.h3}>Gesamtmenge für alle</Text>
        <Text style={F.small}>{a.totalIngredients.map((i) => (noFixedAmount(i.unit) ? fmtIngredientLine(i) : `${i.amount !== undefined ? `${fmtAmount(i.amount, i.unit, i.rangeMin)} ` : ''}${i.name}`)).join(' · ')}</Text>
      </Card>
    </Sheet>
  );
}
