/**
 * Vollständige Nährwerte ganz unten in der Rezeptansicht: standardmäßig eingeklappt,
 * Auswahl pro Portion/Stück · gesamt · pro 100 g, schlichte Liste mit feinen Trennlinien.
 */
import React, { useMemo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { isCake } from '../domain/cake';
import { BASIS_LABEL, defaultBasis, NutrientBasis, nutrientTable } from '../domain/nutrientTable';
import { NUTR_LABEL } from '../domain/nutrition';
import { Recipe } from '../domain/types';
import { fmtNum } from '../domain/units';
import { Fold } from './recipeForm';
import { C, F, FONT, R } from './theme';

const fmt = (v: number, unit: string) => {
  if (unit === 'kcal' || v >= 100) return fmtNum(v, 0);
  if (v > 0 && v < 0.05) return '< 0,1';
  return fmtNum(v, 1);
};

/** `recipe`: wie angezeigt – Zutaten skaliert, Alternativen angewendet, `servings` = Portionen bzw. Stücke */
export function NutrientFold({ recipe, testID = 'nutrition-more' }: { recipe: Recipe; testID?: string }) {
  const cake = isCake(recipe);
  const [open, setOpen] = useState(false);
  const [basis, setBasis] = useState<NutrientBasis>(() => defaultBasis(recipe));
  const t = useMemo(() => nutrientTable(recipe, basis), [recipe, basis]);
  const b = t.bases.includes(basis) ? basis : t.bases[0];
  const n = t.rows;
  const kcal = n[0];
  const src = t.fromSource;
  return (
    <Fold testID={testID} title="Nährwerte" right={open ? undefined : kcal.value !== undefined ? `${kcal.approx ? 'ca. ' : ''}${fmt(kcal.value, 'kcal')} kcal · ${BASIS_LABEL(b, cake).toLowerCase()}` : undefined} open={open} onToggle={() => setOpen(!open)}>
      <View testID={`${testID}-basis`} accessibilityRole="radiogroup" style={{ flexDirection: 'row', borderRadius: R.pill, borderWidth: 1, borderColor: C.line, padding: 3, alignSelf: 'flex-start', maxWidth: '100%' }}>
        {t.bases.map((x) => (
          <Pressable
            key={x}
            testID={`nut-basis-${x}`}
            accessibilityRole="radio"
            aria-checked={x === b}
            onPress={() => setBasis(x)}
            style={({ pressed }) => ({ paddingHorizontal: 12, minHeight: 32, justifyContent: 'center', borderRadius: R.pill, backgroundColor: x === b ? C.pink : 'transparent', opacity: pressed ? 0.75 : 1 })}
          >
            <Text style={{ fontFamily: FONT[600], fontSize: 13, color: C.navy }} numberOfLines={1}>
              {BASIS_LABEL(x, cake)}
            </Text>
          </Pressable>
        ))}
      </View>
      <View testID={`${testID}-list`}>
        {n.map((r, i) => (
          <View
            key={r.key}
            testID={`nut-row-${r.key}`}
            accessible
            accessibilityLabel={`${r.label}: ${r.value === undefined ? 'keine Daten' : `${r.approx ? 'circa ' : ''}${fmt(r.value, r.unit)} ${r.unit}`}`}
            style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, paddingVertical: 9, borderTopWidth: i ? 1 : 0, borderTopColor: C.line }}
          >
            <Text style={[F.small, { color: r.key === 'satFat' ? C.muted : C.ink, paddingLeft: r.key === 'satFat' ? 12 : 0, flexShrink: 1 }]}>{r.label}</Text>
            <Text style={[F.small, F.num, { color: r.value === undefined ? C.muted : C.navy, fontFamily: FONT[600] }]} testID={`nut-row-${r.key}-value`}>
              {r.value === undefined ? '–' : `${r.approx ? 'ca. ' : ''}${fmt(r.value, r.unit)} ${r.unit}`}
            </Text>
          </View>
        ))}
      </View>
      {(t.gaps.length > 0 || src.length > 0 || (b === 'per100' && t.grams)) && (
        <Text style={F.tiny} testID="nutrition-note">
          {[
            b === 'per100' && t.grams ? `Gesamtgewicht ca. ${fmtNum(t.grams, 0)} g` : '',
            src.length ? `${src.map((k) => NUTR_LABEL[k]).join(', ')} laut Rezeptvorlage` : '',
            t.gaps.length ? `keine Daten für: ${t.gaps.join(', ')}` : '',
          ]
            .filter(Boolean)
            .join(' · ')}
        </Text>
      )}
    </Fold>
  );
}
