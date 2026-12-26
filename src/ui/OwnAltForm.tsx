/**
 * „+ Eigene Alternative hinzufügen“ unter dem Auswahlrad.
 * Kompakt: erst ein Eingabefeld mit Vorschlägen aus der Lebensmitteldatenbank; neue Zutaten werden mit
 * Menge, Einheit, Nährwerten und Eigenschaften angelegt. Bekanntes wird ergänzt, Unklares bleibt unklar.
 */
import { Ionicons } from '@expo/vector-icons';
import React, { useMemo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { AltOption, convertTo } from '../domain/alternatives';
import { FOOD_BY_ID, Food } from '../domain/foods';
import { altSourceKey, basePer100, deriveProps, guessBase, MACRO_LABEL, MacroKey, OwnFood, ownAltId, ownFoodId, searchFoods, toFood, Tri } from '../domain/ownAlts';
import { checkIngredient, ingredientFood } from '../domain/rules';
import { dietProps } from '../domain/swaps';
import { Ingredient, Unit } from '../domain/types';
import { TO_TASTE, fmtNum, noFixedAmount, normUnit } from '../domain/units';
import { useStore } from '../store/store';
import { Button, Chip, Field, Row } from './components';
import { useRules } from './people';
import { C, F, FONT, R, S } from './theme';

const num = (s: string): number | undefined => {
  const t = s.trim().replace(',', '.');
  if (!t) return undefined;
  const n = parseFloat(t);
  return isFinite(n) && n >= 0 ? n : undefined;
};
const txt = (v?: number) => (v === undefined ? '' : String(Math.round(v * 10) / 10).replace('.', ','));
const UNITS: Unit[] = ['g', 'ml', 'Stück', 'EL', 'TL', TO_TASTE];
const PROPS: { key: keyof OwnFood['props']; label: string }[] = [
  { key: 'glutenFree', label: 'Glutenfrei' },
  { key: 'lactoseFree', label: 'Laktosefrei' },
  { key: 'vegan', label: 'Vegan' },
];

const propsText = (f: Food) => {
  const p = dietProps({ name: f.name, foodId: f.id });
  return [p.vegan, p.gluten, p.lactose].filter(Boolean).join(' · ');
};

export function OwnAltButton({ ing, onDone, testID, open, setOpen }: { ing: Ingredient; onDone: (o: AltOption) => void; testID: string; open: boolean; setOpen: (v: boolean) => void }) {
  if (!open)
    return (
      <Pressable
        testID={`${testID}-own`}
        accessibilityRole="button"
        onPress={() => setOpen(true)}
        hitSlop={6}
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: 6,
          alignSelf: 'center',
          minHeight: 40,
        }}
      >
        <Ionicons name="add" size={18} color={C.navy} />
        <Text style={[F.small, { color: C.navy, fontFamily: FONT[700] }]}>Eigene Alternative hinzufügen</Text>
      </Pressable>
    );
  return <OwnAltForm ing={ing} testID={testID} onCancel={() => setOpen(false)} onDone={onDone} />;
}

function OwnAltForm({ ing, onDone, onCancel, testID }: { ing: Ingredient; onDone: (o: AltOption) => void; onCancel: () => void; testID: string }) {
  const rules = useRules();
  const saveOwnAlt = useStore((s) => s.saveOwnAlt);
  const from = ingredientFood(ing);
  const [q, setQ] = useState('');
  /** gewählte vorhandene Zutat oder neue (id undefined) */
  const [picked, setPicked] = useState<{ food?: Food; name: string } | undefined>();
  const [amount, setAmount] = useState(txt(ing.amount));
  const [unit, setUnit] = useState<Unit>(normUnit(ing.unit));
  const [base, setBase] = useState<Food | undefined>();
  const [vals, setVals] = useState<Record<MacroKey, string>>({
    protein: '',
    kcal: '',
    carbs: '',
    fat: '',
    fiber: '',
  });
  const [props, setProps] = useState<OwnFood['props']>({});
  const [note, setNote] = useState('');
  const hits = useMemo(() => searchFoods(q).filter((f) => f.id !== from?.id), [q, from?.id]);
  const exact = hits.some((f) => f.name.toLowerCase() === q.trim().toLowerCase());

  const chooseNew = (name: string) => {
    const b = guessBase(name, from);
    setBase(b);
    const p = basePer100(b);
    setVals({
      protein: txt(p.protein),
      kcal: txt(p.kcal),
      carbs: txt(p.carbs),
      fat: txt(p.fat),
      fiber: txt(p.fiber),
    });
    setProps(deriveProps(name, b));
    setPicked({ name: name.trim() });
  };
  const clearBase = () => {
    setBase(undefined);
    setVals({ protein: '', kcal: '', carbs: '', fat: '', fiber: '' });
    setProps(deriveProps(picked?.name ?? '', undefined));
  };

  const draft: OwnFood | undefined =
    picked && !picked.food
      ? {
          id: ownFoodId(picked.name),
          name: picked.name,
          baseId: base?.id,
          per100: Object.fromEntries((Object.keys(vals) as MacroKey[]).flatMap((k) => (num(vals[k]) !== undefined ? [[k, num(vals[k])]] : []))),
          props,
          updatedAt: Date.now(),
        }
      : undefined;
  // Verträglichkeit mit deinem Profil – für neue Zutaten aus dem Entwurf berechnet
  const check = useMemo(() => {
    if (!picked) return [];
    const food = picked.food ?? (draft ? toFood(draft) : undefined);
    if (!food) return [];
    const had = FOOD_BY_ID[food.id];
    if (!picked.food) FOOD_BY_ID[food.id] = food;
    try {
      return checkIngredient({ id: 'x', name: food.name, foodId: food.id, amount: 100, unit: 'g' }, rules).filter((x) => x.level !== 'info');
    } finally {
      if (!picked.food) {
        if (had) FOOD_BY_ID[food.id] = had;
        else delete FOOD_BY_ID[food.id];
      }
    }
  }, [picked, draft && JSON.stringify(draft.per100), draft && JSON.stringify(draft.props), base, rules]); // eslint-disable-line react-hooks/exhaustive-deps

  const save = () => {
    if (!picked) return;
    const foodId = picked.food?.id ?? draft!.id;
    const a = noFixedAmount(unit) ? undefined : num(amount);
    const from = altSourceKey(ing);
    const ratio = a !== undefined && ing.amount ? Math.round((a / ing.amount) * 1000) / 1000 : undefined;
    const now = Date.now();
    saveOwnAlt(
      {
        id: ownAltId(from, foodId),
        from,
        foodId,
        ratio: ratio !== undefined && ratio !== 1 ? ratio : undefined,
        unit: unit !== normUnit(ing.unit) ? unit : undefined,
        note: note.trim() || undefined,
        createdAt: now,
        updatedAt: now,
      },
      draft,
    );
    onDone(convertTo(ing, foodId));
  };

  if (!picked)
    return (
      <View style={{ gap: S.sm }} testID={`${testID}-own-form`}>
        <Field label="Eigene Alternative" placeholder={`statt ${ing.name}, z. B. ${ing.name} laktosefrei`} value={q} onChangeText={setQ} autoFocus testID={`${testID}-own-input`} />
        {hits.map((f) => (
          <Pressable
            key={f.id}
            testID={`${testID}-own-hit-${f.id}`}
            accessibilityRole="button"
            onPress={() => setPicked({ food: f, name: f.name })}
            style={({ pressed }) => [
              {
                flexDirection: 'row',
                alignItems: 'center',
                gap: S.sm,
                paddingVertical: 8,
                borderBottomWidth: 1,
                borderBottomColor: C.line,
              },
              pressed && { opacity: 0.75 },
            ]}
          >
            <Ionicons name={f.own ? 'person-outline' : 'leaf-outline'} size={16} color={C.navy} />
            <View style={{ flex: 1 }}>
              <Text style={[F.body, { fontFamily: FONT[600] }]}>{f.name}</Text>
              <Text style={F.tiny}>
                {f.own ? 'Eigene Zutat' : 'Lebensmitteldatenbank'} · {f.unknownMacros?.includes('protein') ? 'Protein unbekannt' : `${fmtNum(f.protein, 1)} g Protein/100 g`}
                {propsText(f) ? ` · ${propsText(f)}` : ''}
              </Text>
            </View>
          </Pressable>
        ))}
        {q.trim().length > 1 && !exact && (
          <Pressable
            testID={`${testID}-own-create`}
            accessibilityRole="button"
            onPress={() => chooseNew(q)}
            style={({ pressed }) => [
              {
                flexDirection: 'row',
                alignItems: 'center',
                gap: S.sm,
                paddingVertical: 8,
              },
              pressed && { opacity: 0.75 },
            ]}
          >
            <Ionicons name="add-circle-outline" size={18} color={C.navy} />
            <Text style={[F.body, { flex: 1, color: C.navy, fontFamily: FONT[700] }]}>„{q.trim()}“ als neue Zutat anlegen</Text>
          </Pressable>
        )}
        <Button small kind="ghost" label="Abbrechen" onPress={onCancel} testID={`${testID}-own-cancel`} />
      </View>
    );

  return (
    <View
      style={{
        gap: S.md,
        backgroundColor: C.card,
        borderRadius: R.md,
        padding: S.md,
        borderWidth: 1,
        borderColor: C.line,
      }}
      testID={`${testID}-own-form`}
    >
      <View>
        <Text style={F.eyebrow}>Statt {ing.name}</Text>
        <Text style={F.h3} testID={`${testID}-own-name`}>
          {picked.name}
        </Text>
      </View>
      <View style={{ gap: 6 }}>
        {!noFixedAmount(unit) && (
          <Field style={{ maxWidth: 200 }} label={`Menge (Original: ${noFixedAmount(ing.unit) ? TO_TASTE : `${txt(ing.amount) || '–'} ${ing.unit}`})`} value={amount} onChangeText={setAmount} keyboardType="decimal-pad" testID={`${testID}-own-amount`} />
        )}
        <Row gap={6}>
          {[...new Set([normUnit(ing.unit), ...UNITS])].slice(0, 6).map((u) => (
            <Chip key={u} label={u} selected={unit === u} onPress={() => setUnit(u)} testID={`${testID}-own-unit-${u}`} />
          ))}
        </Row>
      </View>
      {!picked.food && (
        <>
          {base ? (
            <Row gap={6} testID={`${testID}-own-base`}>
              <Text style={[F.tiny, { flex: 1 }]}>Bekannte Angaben übernommen von {base.name} (Histamin, Allergene) – Werte bitte prüfen.</Text>
              <Pressable accessibilityRole="button" onPress={clearBase} testID={`${testID}-own-base-clear`} hitSlop={6}>
                <Text
                  style={[
                    F.tiny,
                    {
                      color: C.navy,
                      fontFamily: FONT[700],
                      textDecorationLine: 'underline',
                    },
                  ]}
                >
                  Nicht übernehmen
                </Text>
              </Pressable>
            </Row>
          ) : (
            <Text style={F.tiny}>Leere Werte gelten als unbekannt.</Text>
          )}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: S.sm }}>
            {(['protein', 'kcal', 'carbs', 'fat'] as MacroKey[]).map((k) => (
              <Field
                key={k}
                style={{ flexBasis: '45%', flexGrow: 1 }}
                label={`${MACRO_LABEL[k]} je 100 g${k === 'kcal' ? ' (kcal)' : ' (g)'}`}
                value={vals[k]}
                onChangeText={(v) => setVals({ ...vals, [k]: v })}
                keyboardType="decimal-pad"
                placeholder="unbekannt"
                testID={`${testID}-own-${k}`}
              />
            ))}
          </View>
          <View style={{ gap: 6 }} testID={`${testID}-own-props`}>
            {PROPS.map(({ key, label }) => (
              <Row key={key} gap={6} style={{ flexWrap: 'wrap' }}>
                <Text style={[F.small, { width: 96, color: C.navy, fontFamily: FONT[600] }]}>{label}</Text>
                {([true, false, undefined] as Tri[]).map((v) => (
                  <Chip
                    key={String(v)}
                    label={v === true ? 'Ja' : v === false ? 'Nein' : 'Unklar'}
                    selected={props[key] === v}
                    onPress={() => setProps({ ...props, [key]: v })}
                    testID={`${testID}-own-${key}-${v === true ? 'yes' : v === false ? 'no' : 'unclear'}`}
                  />
                ))}
              </Row>
            ))}
          </View>
        </>
      )}
      <View testID={`${testID}-own-check`} style={{ gap: 2 }}>
        {check.length ? (
          check.slice(0, 3).map((x) => (
            <Row key={x.text} gap={6} style={{ flexWrap: 'nowrap', alignItems: 'flex-start' }}>
              <Ionicons name={x.level === 'block' ? 'close-circle-outline' : 'help-circle-outline'} size={15} color={x.level === 'block' ? C.pinkDeep : C.navy} style={{ marginTop: 2 }} />
              <Text style={[F.tiny, { flex: 1 }]}>{x.text}</Text>
            </Row>
          ))
        ) : (
          <Row gap={6}>
            <Ionicons name="checkmark-circle-outline" size={15} color={C.navy} />
            <Text style={F.tiny}>Passt zu deinem Profil</Text>
          </Row>
        )}
      </View>
      <Field label="Hinweis zur Zubereitung (optional)" value={note} onChangeText={setNote} testID={`${testID}-own-note`} />
      <Row gap={S.sm}>
        <Button small kind="accent" icon="checkmark" label="Übernehmen und merken" onPress={save} disabled={!picked.name || (!noFixedAmount(unit) && !!amount.trim() && num(amount) === undefined)} testID={`${testID}-own-save`} />
        <Button small kind="ghost" label="Abbrechen" onPress={onCancel} testID={`${testID}-own-cancel`} />
      </Row>
    </View>
  );
}
