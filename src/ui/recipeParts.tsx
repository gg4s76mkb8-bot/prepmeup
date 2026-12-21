/**
 * Bausteine für Rezeptimport und Rezeptdetail: Kategorie-Tags, Profilstatus, Nährwertfokus
 * und das Auswahlrädchen für Zutatenalternativen. Minimalistisch, textreduziert, Details auf Abruf.
 */
import { Ionicons } from '@expo/vector-icons';
import React, { useMemo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { AltOption, AltSuggestion, PROFILE_STATUS_ICON, PROFILE_STATUS_LABEL, ProfileStatus, ProfileVerdict } from '../domain/alternatives';
import { CAT_CRITERIA, CatId, CatResult, cardCategories } from '../domain/classify';
import { MICRO_REF, MicroKey } from '../domain/micros';
import { recipeMicros, recipeNutrition } from '../domain/nutrition';
import { Recipe } from '../domain/types';
import { fmtAmount, fmtNum } from '../domain/units';
import { Button, Card, Row, Stepper } from './components';
import { C, F, FONT, R, S } from './theme';
import { Wheel, WheelGroup } from './Wheel';

type IconName = React.ComponentProps<typeof Ionicons>['name'];

// ---------- Kategorie-Tags ----------

/** Kleine, dezente Tags; unklare Eigenschaften mit „?“ */
export function CatTag({ c, small }: { c: CatResult; small?: boolean }) {
  const yes = c.state === 'yes';
  return (
    <View
      testID={`cat-${c.id}`}
      accessibilityLabel={`${c.label}: ${yes ? 'ja' : c.state === 'no' ? 'nein' : 'nicht eindeutig überprüfbar'}`}
      style={{
        borderRadius: R.pill,
        paddingHorizontal: small ? 7 : 9,
        paddingVertical: small ? 2 : 3,
        backgroundColor: yes ? C.coast : 'transparent',
        borderWidth: yes ? 0 : 1,
        borderColor: C.line,
        borderStyle: c.state === 'unclear' ? 'dashed' : 'solid',
      }}
    >
      <Text style={{ fontFamily: FONT[700], fontSize: small ? 11 : 12, color: yes ? C.navy : C.muted, textDecorationLine: c.state === 'no' ? 'line-through' : 'none' }}>
        {c.label.replace('*', '')}
        {c.state === 'unclear' ? ' ?' : ''}
        {c.manual ? ' ✎' : ''}
      </Text>
    </View>
  );
}

export function CatTags({ cats, max = 4, small, testID }: { cats: CatResult[]; max?: number; small?: boolean; testID?: string }) {
  const shown = cardCategories(cats);
  if (!shown.length) return null;
  return (
    <Row gap={4} testID={testID}>
      {shown.slice(0, max).map((c) => (
        <CatTag key={c.id} c={c} small={small} />
      ))}
      {shown.length > max && <Text style={[F.tiny, { alignSelf: 'center' }]}>+{shown.length - max}</Text>}
    </Row>
  );
}

/** Alle Kategorien mit Kriterien – zum Prüfen und Korrigieren (ausklappbar). */
export function CategoryPanel({ cats, onOverride, testID = 'cat-panel' }: { cats: CatResult[]; onOverride?: (id: CatId, v: boolean | undefined) => void; testID?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <View style={{ gap: S.xs }} testID={testID}>
      <Row style={{ justifyContent: 'space-between', flexWrap: 'nowrap' }}>
        <Row gap={4} style={{ flex: 1 }}>
          {cats
            .filter((c) => c.state !== 'no')
            .map((c) => (
              <CatTag key={c.id} c={c} />
            ))}
        </Row>
        <Pressable testID={`${testID}-toggle`} accessibilityRole="button" accessibilityLabel={open ? 'Kategorien ausblenden' : 'Kategorien prüfen'} onPress={() => setOpen(!open)} hitSlop={10}>
          <Ionicons name={open ? 'chevron-up-circle-outline' : 'information-circle-outline'} size={22} color={C.navy} />
        </Pressable>
      </Row>
      {open && (
        <View style={{ gap: 8, paddingTop: 4 }}>
          {cats.map((c) => (
            <View key={c.id} style={{ gap: 2 }}>
              <Row style={{ justifyContent: 'space-between', flexWrap: 'nowrap' }} gap={6}>
                <Ionicons name={c.state === 'yes' ? 'checkmark-circle' : c.state === 'no' ? 'close-circle-outline' : 'help-circle-outline'} size={16} color={C.navy} />
                <Text style={[F.small, { flex: 1, fontFamily: FONT[700], color: C.navy }]}>{c.label}</Text>
                {onOverride && (
                  <Row gap={4}>
                    {(['yes', 'no'] as const).map((v) => (
                      <Pressable
                        key={v}
                        testID={`cat-set-${c.id}-${v}`}
                        accessibilityRole="button"
                        accessibilityState={{ selected: c.manual && c.state === v }}
                        onPress={() => onOverride(c.id, c.manual && c.state === v ? undefined : v === 'yes')}
                        style={{ paddingHorizontal: 8, paddingVertical: 2, borderRadius: R.pill, backgroundColor: c.manual && c.state === v ? C.navy : C.sandDeep }}
                      >
                        <Text style={{ fontFamily: FONT[700], fontSize: 11, color: c.manual && c.state === v ? C.white : C.navy }}>{v === 'yes' ? 'Ja' : 'Nein'}</Text>
                      </Pressable>
                    ))}
                  </Row>
                )}
              </Row>
              <Text style={[F.tiny, { paddingLeft: 22 }]}>{c.why}</Text>
            </View>
          ))}
          <Text style={F.tiny}>Automatisch aus Zutaten, Mengen und Nährwerten erkannt – nicht aus dem Rezeptnamen. {CAT_CRITERIA.histamineLow}</Text>
        </View>
      )}
    </View>
  );
}

// ---------- Profilstatus ----------

export function StatusPill({ status, testID = 'profile-status' }: { status: ProfileStatus; testID?: string }) {
  const good = status === 'fits';
  const bad = status === 'unsuitable';
  return (
    <View
      testID={testID}
      {...{ dataSet: { status } }}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start', borderRadius: R.pill, paddingHorizontal: 9, paddingVertical: 4, backgroundColor: good ? C.coast : bad ? C.warnBg : C.pinkSoft }}
    >
      <Ionicons name={PROFILE_STATUS_ICON[status] as IconName} size={15} color={good ? C.navy : C.ink} />
      <Text style={{ fontFamily: FONT[700], fontSize: 12, color: good ? C.navy : C.ink }}>{PROFILE_STATUS_LABEL[status]}</Text>
    </View>
  );
}

/** Status + immer sichtbare Sicherheitshinweise; Details hinter dem Info-Symbol. */
export function StatusBlock({ verdict, details, testID = 'status-block' }: { verdict: ProfileVerdict; details?: React.ReactNode; testID?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <View style={{ gap: 6 }} testID={testID}>
      <Row style={{ justifyContent: 'space-between', flexWrap: 'nowrap' }}>
        <StatusPill status={verdict.status} />
        {(details || verdict.open.length > 0) && (
          <Pressable testID={`${testID}-info`} accessibilityRole="button" accessibilityLabel={open ? 'Details ausblenden' : 'Details zur Verträglichkeit'} onPress={() => setOpen(!open)} hitSlop={10}>
            <Ionicons name={open ? 'chevron-up-circle-outline' : 'information-circle-outline'} size={22} color={C.navy} />
          </Pressable>
        )}
      </Row>
      {verdict.safety.map((x) => (
        <Row key={x} gap={6} style={{ flexWrap: 'nowrap', alignItems: 'flex-start' }}>
          <Ionicons name="alert-circle" size={15} color={C.ink} style={{ marginTop: 1 }} />
          <Text style={[F.tiny, { flex: 1, color: C.ink, fontFamily: FONT[600] }]}>{x}</Text>
        </Row>
      ))}
      {open && (
        <View style={{ gap: 4 }} testID={`${testID}-details`}>
          {verdict.open.map((x) => (
            <Text key={x.text} style={F.tiny}>
              • {x.text}
            </Text>
          ))}
          {details}
        </View>
      )}
    </View>
  );
}

// ---------- Zutatenalternativen ----------

const optLabel = (o: AltOption) => `${o.name}${o.original ? ' (Original)' : ''}`;
const optKey = (o: AltOption) => o.foodId ?? 'orig';

/** Auswahlrädchen: Originalzutat + Alternativen; Übernahme per Bestätigungsbutton. */
export function AltWheel({ s, initial, onConfirm, testID }: { s: AltSuggestion; initial?: string; onConfirm: (o: AltOption) => void; testID: string }) {
  const [v, setV] = useState<string>(initial ?? optKey(s.options[s.best] ?? s.options[0]));
  const sel = s.options.find((o) => optKey(o) === v) ?? s.options[0];
  return (
    <View style={{ gap: S.sm }}>
      <WheelGroup title={`Statt ${s.from}`} stretch testID={`${testID}-group`}>
        <Wheel
          testID={testID}
          label={`Alternative für ${s.from}`}
          items={s.options.map((o) => ({ value: optKey(o), label: optLabel(o) }))}
          value={v}
          onChange={setV}
          width="100%"
          fontSize={16}
        />
      </WheelGroup>
      <Text style={[F.small, F.num]} testID={`${testID}-amount`}>
        {sel.amount !== undefined ? `${fmtAmount(sel.amount, sel.unit)} ` : ''}
        {sel.name}
        {sel.extra ? ` + ${fmtAmount(sel.extra.amount, sel.extra.unit)} ${sel.extra.name}` : ''}
      </Text>
      {sel.note && <Text style={F.tiny}>{sel.note}</Text>}
      <Button testID={`${testID}-confirm`} small kind="accent" icon="checkmark" label="Übernehmen" onPress={() => onConfirm(sel)} />
    </View>
  );
}

export type Picks = Record<string, AltOption>;

/** Liste der Zutaten mit Alternativen – je Zeile ein ausklappbares Rädchen. */
export function AlternativesPanel({ suggestions, picks, onPick, testID = 'alts' }: { suggestions: AltSuggestion[]; picks: Picks; onPick: (ingredientId: string, o: AltOption | undefined) => void; testID?: string }) {
  const [open, setOpen] = useState<string | undefined>();
  if (!suggestions.length) return null;
  return (
    <View style={{ gap: S.sm }} testID={testID}>
      <Text style={F.h3}>Alternativen</Text>
      {suggestions.map((s) => {
        const p = picks[s.ingredientId];
        return (
          <View key={s.ingredientId} style={{ gap: S.sm, padding: S.sm, borderRadius: R.md, backgroundColor: C.sand }}>
            <Pressable
              testID={`${testID}-${s.ingredientId}`}
              accessibilityRole="button"
              accessibilityLabel={`${s.from}, ${s.reason}${p ? `, ersetzt durch ${p.name}` : ''}. Alternative wählen`}
              onPress={() => setOpen(open === s.ingredientId ? undefined : s.ingredientId)}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}
            >
              <Ionicons name={p ? 'swap-horizontal' : 'alert-circle-outline'} size={18} color={C.navy} />
              <View style={{ flex: 1 }}>
                <Text style={[F.small, { fontFamily: FONT[700], color: C.navy, textDecorationLine: p ? 'line-through' : 'none' }]}>{s.from}</Text>
                {p ? <Text style={[F.small, { color: C.navy }]}>→ {p.name}</Text> : <Text style={F.tiny}>{s.reason}</Text>}
              </View>
              <Ionicons name={open === s.ingredientId ? 'chevron-up' : 'chevron-down'} size={18} color={C.navy} />
            </Pressable>
            {open === s.ingredientId && (
              <AltWheel
                s={s}
                testID={`${testID}-wheel-${s.ingredientId}`}
                initial={p ? optKey(p) : undefined}
                onConfirm={(o) => {
                  onPick(s.ingredientId, o.original ? undefined : o);
                  setOpen(undefined);
                }}
              />
            )}
          </View>
        );
      })}
    </View>
  );
}

// ---------- Nährwerte ----------

const n1 = (v: number) => (v >= 10 ? fmtNum(v) : fmtNum(v, 1));

function Tile({ label, value, unit, pct, approx, testID }: { label: string; value: number | undefined; unit: string; pct?: number; approx?: 'est' | 'min'; testID: string }) {
  return (
    <View testID={testID} style={{ flexGrow: 1, flexBasis: '30%', minWidth: 96, backgroundColor: C.sand, borderRadius: R.md, paddingVertical: 10, paddingHorizontal: 12, gap: 2 }}>
      <Text style={[F.tiny, { color: C.muted }]}>{label}</Text>
      <Text style={[F.num, { fontFamily: FONT[800], fontSize: 18, color: C.navy }]}>
        {value === undefined ? '–' : `${approx === 'min' ? '≥ ' : approx === 'est' ? '≈ ' : ''}${n1(value)}`}
        <Text style={{ fontFamily: FONT[600], fontSize: 12 }}> {unit}</Text>
      </Text>
      {pct !== undefined && value !== undefined && (
        <Text style={[F.tiny, F.num]} accessibilityLabel={`${Math.round(pct)} Prozent des Tagesbedarfs`}>
          {Math.round(pct)} %
        </Text>
      )}
    </View>
  );
}

/**
 * Nährwerte pro Portion: Protein groß, darunter Kalorien, Eisen, Magnesium, Vitamin C, Omega-3 und
 * Gemüse. Weitere Werte ausklappbar. Geschätzte Werte „≈“, unvollständige „≥“, fehlende „–“ (nie 0).
 */
export function NutritionFocus({ recipe, servings, onServings, need, testID = 'nutrition-card' }: { recipe: Recipe; servings?: number; onServings?: (n: number) => void; need?: { protein: number; kcal: number }; testID?: string }) {
  const [more, setMore] = useState(false);
  const [pctOn, setPctOn] = useState(false);
  const n = useMemo(() => recipeNutrition(recipe), [recipe]);
  const m = useMemo(() => recipeMicros(recipe), [recipe]);
  const ps = n.perServing;
  const empty = recipe.ingredients.length === 0;
  const macroApprox = (k: 'kcal' | 'protein'): 'est' | 'min' => (n.provisional || n.unknown.includes(k) ? 'min' : 'est');
  const microVal = (k: MicroKey) => (empty || (m.gaps.length === recipe.ingredients.length && recipe.ingredients.length > 0) ? undefined : m.perServing[k]);
  const microApprox: 'est' | 'min' = m.gaps.length ? 'min' : 'est';
  const pct = (k: MicroKey) => (pctOn && MICRO_REF[k] ? ((m.perServing[k] ?? 0) / MICRO_REF[k]!) * 100 : undefined);
  const k = servings ?? recipe.servings;
  return (
    <Card testID={testID} style={{ gap: S.md }}>
      <Row style={{ justifyContent: 'space-between' }}>
        <Text style={F.h3}>Pro Portion</Text>
        {onServings && <Stepper testID="detail-servings" label="Portionen" value={k} onChange={onServings} step={1} min={1} format={(v) => `${fmtNum(v, 1)} Port.`} />}
      </Row>
      <Row style={{ alignItems: 'flex-end', justifyContent: 'space-between' }}>
        <View>
          <Text style={[F.num, { fontFamily: FONT[800], fontSize: 44, lineHeight: 48, color: C.navy }]} testID="protein-per-serving">
            {empty ? '–' : `${n.provisional ? '≥ ' : ''}${fmtNum(ps.protein)} g`}
          </Text>
          <Text style={[F.small, { fontFamily: FONT[700], color: C.navy }]}>Protein{pctOn && need?.protein && !empty ? ` · ${Math.round((ps.protein / need.protein) * 100)} % deines Tagesbedarfs` : ''}</Text>
        </View>
        {need && (
          <Pressable testID="pct-toggle" accessibilityRole="switch" aria-checked={pctOn} onPress={() => setPctOn(!pctOn)} style={{ paddingHorizontal: 10, paddingVertical: 5, borderRadius: R.pill, backgroundColor: pctOn ? C.navy : C.sandDeep }}>
            <Text style={{ fontFamily: FONT[700], fontSize: 12, color: pctOn ? C.white : C.navy }}>% Tagesbedarf</Text>
          </Pressable>
        )}
      </Row>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        <Tile testID="nut-kcal" label="Kalorien" value={empty ? undefined : ps.kcal} unit="kcal" approx={macroApprox('kcal')} pct={pctOn && need?.kcal ? (ps.kcal / need.kcal) * 100 : undefined} />
        <Tile testID="nut-iron" label="Eisen" value={microVal('iron')} unit="mg" approx={microApprox} pct={pct('iron')} />
        <Tile testID="nut-magnesium" label="Magnesium" value={microVal('magnesium')} unit="mg" approx={microApprox} pct={pct('magnesium')} />
        <Tile testID="nut-vitc" label="Vitamin C" value={microVal('vitC')} unit="mg" approx={microApprox} pct={pct('vitC')} />
        <Tile testID="nut-omega3" label="Omega-3" value={microVal('omega3')} unit="g" approx={microApprox} pct={pct('omega3')} />
        <Tile testID="nut-veg" label="Gemüse" value={empty ? undefined : ps.veg} unit="g" approx={n.provisional ? 'min' : 'est'} />
      </View>
      <Pressable testID="more-nutrients" accessibilityRole="button" accessibilityState={{ expanded: more }} onPress={() => setMore(!more)} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
        <Ionicons name={more ? 'chevron-up' : 'chevron-down'} size={16} color={C.navy} />
        <Text style={[F.small, { fontFamily: FONT[700], color: C.navy }]}>Weitere Nährwerte</Text>
      </Pressable>
      {more && (
        <View style={{ gap: 4 }} testID="more-nutrients-list">
          <Text style={[F.small, F.num]} testID="macros-per-serving">
            Kohlenhydrate {fmtNum(ps.carbs)} g · Fett {fmtNum(ps.fat)} g · Ballaststoffe {fmtNum(ps.fiber, 1)} g · Zucker {microVal('sugar') === undefined ? '–' : `${n1(m.perServing.sugar)} g`}
          </Text>
          <Text style={[F.small, F.num]}>
            Calcium {microVal('calcium') === undefined ? '–' : `${fmtNum(m.perServing.calcium)} mg`} · Zink {microVal('zinc') === undefined ? '–' : `${n1(m.perServing.zinc)} mg`} · Obst {fmtNum(ps.fruit)} g
          </Text>
          <Text style={[F.small, F.num]} testID="protein-total">
            Für {fmtNum(k, 1)} Portionen: {fmtNum(ps.protein * k)} g Protein · {fmtNum(ps.kcal * k)} kcal
          </Text>
        </View>
      )}
      <Text style={F.tiny} testID="nutrition-note">
        {n.manualProtein ? 'Protein manuell festgelegt. ' : ''}≈ geschätzt (Richtwerte BLS/USDA){m.gaps.length || n.provisional ? ` · ≥ unvollständig, Daten fehlen für: ${[...new Set([...n.missing.map((x) => x.name), ...m.gaps])].join(', ')}` : ''} · – keine Daten
      </Text>
    </Card>
  );
}
