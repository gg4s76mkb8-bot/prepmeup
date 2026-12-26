/** Neue Rezepte erzeugen – passend zu Profil bzw. ausgewählten Personen; gespeichert wird erst nach Bestätigung. */
import React, { useMemo, useState } from 'react';
import { Text, View } from 'react-native';
import { eventRules, newEvent } from '../../domain/events';
import { generateSuggestions, Template, TEMPLATE_LABEL } from '../../domain/generator';
import { recipeNutrition } from '../../domain/nutrition';
import { DietRules, Recipe } from '../../domain/types';
import { fmtAmount, fmtIngredientLine, fmtNum, noFixedAmount } from '../../domain/units';
import { useFamily } from '../../store/family';
import { useStore } from '../../store/store';
import { Button, Card, Chip, Notice, Row, Sheet, Stepper } from '../components';
import { useFamilyCtx } from '../people';
import { F, FONT, S } from '../theme';
import { SheetState, useUi } from '../uiStore';

/** strengste Kombination der Regeln aller Personen */
export function combinedRules(list: (DietRules | undefined)[]): DietRules {
  return eventRules(newEvent({ id: 'x', date: '2026-01-01' }), list.filter((r): r is DietRules => !!r));
}

export function GeneratorSheet({ s }: { s: Extract<SheetState, { type: 'generator' }> }) {
  const ui = useUi();
  const fam = useFamilyCtx();
  const upsert = useStore((st) => st.upsertRecipe);
  const upsertFam = useFamily((st) => st.upsertRecipe);
  const pantry = useStore((st) => st.pantry);
  const [templates, setTemplates] = useState<Template[]>((s.templates as Template[]) ?? ['bowl', 'pan']);
  const [people, setPeople] = useState<string[]>([fam.myId]);
  const [servings, setServings] = useState(2);
  const [seed, setSeed] = useState(0);
  const [saved, setSaved] = useState<string[]>([]);
  const scope = s.scope === 'family' && fam.active && fam.can('editRecipes') ? 'family' : 'me';
  const rules = useMemo(() => combinedRules(people.map((id) => fam.diners[id]?.rules)), [people, fam.diners]);
  const unknown = people.filter((id) => !fam.diners[id]?.rules);
  const suggestions: Recipe[] = useMemo(
    () => (templates.length ? generateSuggestions(templates, rules, 3, { servings, seed: `${seed}`, prefer: pantry.map((p) => p.foodKey) }) : []),
    [templates, rules, servings, seed, pantry],
  );
  const save = (r: Recipe) => {
    if (scope === 'family') upsertFam(r);
    else upsert(r);
    setSaved((x) => [...x, r.id]);
    ui.showToast(`„${r.title}“ gespeichert`);
  };
  return (
    <Sheet visible title="Rezepte erzeugen" onClose={ui.close} testID="generator-sheet">
      <Text style={F.small}>Prepmeup stellt Rezepte aus geprüften Bausteinen zusammen – nur mit Zutaten, die zu den Ausschlüssen und Unverträglichkeiten passen. Gespeichert wird erst, wenn du bestätigst.</Text>
      <View style={{ gap: S.sm }}>
        <Text style={F.h3}>Art</Text>
        <Row>
          {(Object.keys(TEMPLATE_LABEL) as Template[]).map((t) => (
            <Chip key={t} testID={`gen-${t}`} label={TEMPLATE_LABEL[t]} selected={templates.includes(t)} onPress={() => setTemplates(templates.includes(t) ? templates.filter((x) => x !== t) : [...templates, t])} />
          ))}
        </Row>
      </View>
      {fam.active && (
        <View style={{ gap: S.sm }}>
          <Text style={F.h3}>Für wen?</Text>
          <Row>
            {Object.values(fam.diners).map((d) => (
              <Chip key={d.id} label={d.name} selected={people.includes(d.id)} onPress={() => setPeople(people.includes(d.id) ? people.filter((x) => x !== d.id) : [...people, d.id])} />
            ))}
          </Row>
          {unknown.length > 0 && <Notice tone="warn" text={`Für ${unknown.map((id) => fam.names[id]).join(', ')} sind keine Anforderungen freigegeben – Verträglichkeit nicht ausreichend bekannt.`} />}
        </View>
      )}
      <Row>
        <Text style={F.h3}>Portionen</Text>
        <Stepper label="Portionen" value={servings} onChange={setServings} step={1} min={1} max={24} />
      </Row>
      {templates.length === 0 && <Notice text="Wähle mindestens eine Art aus." />}
      {templates.length > 0 && suggestions.length === 0 && <Notice tone="warn" text="Mit diesen Einschränkungen lässt sich gerade kein Rezept zusammenstellen. Wähle eine andere Art." />}
      {suggestions.map((r) => {
        const n = recipeNutrition(r).perServing;
        const done = saved.includes(r.id);
        return (
          <Card key={r.id} testID="gen-suggestion">
            <Text style={F.h3}>{r.title}</Text>
            <Text style={F.tiny}>
              {r.minutes} Min. · je Portion {fmtNum(n.protein)} g Protein · {fmtNum(n.kcal)} kcal
            </Text>
            <Text style={F.small}>{r.ingredients.map((i) => (noFixedAmount(i.unit) ? fmtIngredientLine(i) : `${i.amount !== undefined ? `${fmtAmount(i.amount, i.unit, i.rangeMin)} ` : ''}${i.name}`)).join(' · ')}</Text>
            {r.steps.map((st, i) => (
              <Text key={i} style={F.tiny}>
                {i + 1}. {st}
              </Text>
            ))}
            <Button testID="gen-save" kind={done ? 'soft' : 'accent'} icon={done ? 'checkmark' : 'bookmark-outline'} label={done ? 'Gespeichert' : scope === 'family' ? 'In Familienrezepten speichern' : 'Speichern'} disabled={done} onPress={() => save(r)} />
          </Card>
        );
      })}
      <Button testID="gen-more" kind="soft" icon="refresh-outline" label="Andere Vorschläge" onPress={() => setSeed(seed + 1)} />
      <Text style={[F.tiny, { fontFamily: FONT[500] }]}>Nährwerte sind Schätzungen aus der Lebensmitteldatenbank.</Text>
    </Sheet>
  );
}
