/**
 * Menge und Einheit ergänzen oder korrigieren – gemeinsam für alle Importe (Bring!, Link, Screenshot, Text)
 * und den Rezepteditor. Einheiten kommen aus der zentralen Liste (UNIT_GROUPS), passende zuerst.
 * Vorschläge sind unverbindlich und werden nur mit „Übernehmen“ gespeichert.
 */
import { Ionicons } from '@expo/vector-icons';
import React, { useMemo, useState } from 'react';
import { Platform, Pressable, Text, TextInput, View } from 'react-native';
import { suggestAmount } from '../domain/amountSuggest';
import { Unit } from '../domain/types';
import { TO_TASTE, UNIT_GROUPS, fmtAmount, fmtNum, noFixedAmount, normUnit, parseQty, qtyText, unitLabel } from '../domain/units';
import { Button, Chip, Row } from './components';
import { C, F, FONT, R, S } from './theme';

/** gedämpftes Braun für „Menge fehlt“ (Kontrast ≥ 4,5 : 1 auf hellen Karten) */
const MISSING = '#8A5A3C';

/** Einheiten-Auswahl: „Passend“ zuerst, darunter alle Einheiten der zentralen Liste. */
export function UnitPanel({ value, preferred, onPick, testID, chipID }: { value?: Unit; preferred: Unit[]; onPick: (u: Unit) => void; testID?: string; chipID: (u: Unit) => string }) {
  return (
    <View style={{ gap: 6 }} testID={testID}>
      <View style={{ gap: 4 }}>
        <Text style={F.tiny}>Passend</Text>
        <Row gap={6}>
          {preferred.map((u) => (
            <Chip key={`p-${u}`} testID={chipID(u)} label={u} selected={value === u} onPress={() => onPick(u)} />
          ))}
        </Row>
      </View>
      {UNIT_GROUPS.map((g) => {
        const rest = g.units.filter((u) => !preferred.includes(u));
        if (!rest.length) return null;
        return (
          <View key={g.label} style={{ gap: 4 }}>
            <Text style={F.tiny}>{g.label}</Text>
            <Row gap={6}>
              {rest.map((u) => (
                <Chip key={u} testID={chipID(u)} label={u} selected={value === u} onPress={() => onPick(u)} />
              ))}
            </Row>
          </View>
        );
      })}
    </View>
  );
}

const field = { minHeight: 48, borderRadius: R.pill, borderWidth: 1.5, borderColor: C.line, backgroundColor: C.white, paddingHorizontal: 18 } as const;

export interface IngEditIds {
  editor: string;
  name: string;
  amount: string;
  unit: string;
  units: string;
  unitChip: (u: Unit) => string;
  suggestion: string;
  suggestionText: string;
  accept: string;
  totaste: string;
  save: string;
  remove: string;
  toSteps: string;
}
const importIds = (tid: string): IngEditIds => ({
  editor: `import-amount-editor-${tid}`,
  name: `import-amount-name-${tid}`,
  amount: `import-amount-input-${tid}`,
  unit: `import-amount-unit-${tid}`,
  units: `import-amount-units-${tid}`,
  unitChip: (u) => `import-amount-unit-${tid}-${u}`,
  suggestion: `import-amount-suggestion-${tid}`,
  suggestionText: `import-amount-suggestion-text-${tid}`,
  accept: `import-amount-accept-${tid}`,
  totaste: `import-amount-totaste-${tid}`,
  save: `import-amount-save-${tid}`,
  remove: `import-amount-remove-${tid}`,
  toSteps: `import-amount-to-steps-${tid}`,
});

/**
 * Bearbeitung genau einer Zutat – Menge, Einheit und Name unabhängig voneinander, „nach Gefühl“ ohne Zahl,
 * unverbindlicher Vorschlag bei fehlender Menge, „Zur Zubereitung verschieben“ und „Zutat löschen“.
 * Gemeinsam für alle Importe und den Rezepteditor.
 *
 * `live`: jede Änderung wird sofort übernommen (Editor) – „Fertig“ klappt nur zu.
 */
export function AmountFixCard({
  ing,
  servings,
  text,
  missing,
  autoFocus,
  tid,
  ids: idsIn,
  onSave,
  live,
  onRemove,
  onCancel,
  onMoveToSteps,
  children,
}: {
  ing: { name: string; foodId?: string; amount?: number; unit: Unit; rangeMin?: number };
  servings?: number;
  /** Rezepttext (Zubereitung) für bessere Vorschläge */
  text?: string;
  missing: boolean;
  autoFocus?: boolean;
  /** Suffix für Test-IDs, z. B. die Zutaten-ID */
  tid: string;
  ids?: Partial<IngEditIds>;
  /** Menge, Einheit und Zutatenname – jeweils unabhängig geändert (der Name nur, wenn er bearbeitet wurde); klappt zu */
  onSave: (amount: number | undefined, unit: Unit, name?: string, rangeMin?: number) => void;
  /** sofortige Übernahme jeder Änderung (Rezepteditor) */
  live?: (p: { amount?: number; rangeMin?: number; amountText: string; unit?: Unit; name: string }) => void;
  onRemove?: () => void;
  onCancel?: () => void;
  onMoveToSteps?: () => void;
  /** weitere Zutateneinstellungen (z. B. Packungsgröße, Glutenfrei-Bestätigung) */
  children?: React.ReactNode;
}) {
  const ids = { ...importIds(tid), ...idsIn };
  // Zutatenname unabhängig von Menge und Einheit korrigierbar (z. B. „1Ei“ ⇒ „Ei“)
  const [name, setName] = useState(ing.name);
  const nameOut = name.trim() && name.trim() !== ing.name ? name.trim() : undefined;
  const sug = useMemo(() => suggestAmount({ name: name.trim() || ing.name, foodId: nameOut ? undefined : ing.foodId }, { servings, text }), [name, ing.name, ing.foodId, servings, text]); // eslint-disable-line react-hooks/exhaustive-deps
  // Spannen („2–3“) bleiben als Spanne bearbeitbar
  const [amountText, setAmountText] = useState(qtyText(ing.amount, normUnit(ing.unit), ing.rangeMin));
  const [unit, setUnit] = useState<Unit | undefined>(missing && !live ? undefined : normUnit(ing.unit));
  const [open, setOpen] = useState(false);
  const qty = parseQty(amountText);
  const value = qty.amount;
  const toTaste = noFixedAmount(unit ?? '');
  const valid = !!name.trim() && !!unit && (toTaste || (value !== undefined && value > 0));
  const stillMissing = !toTaste && (value === undefined || !unit);
  const save = () => {
    if (live) return onCancel?.();
    if (valid) onSave(toTaste ? undefined : value, unit!, nameOut, toTaste ? undefined : qty.rangeMin);
  };
  const push = (p: { amountText?: string; unit?: Unit; name?: string }) => {
    const at = p.amountText ?? amountText;
    const u = p.unit ?? unit;
    const q = parseQty(at);
    live?.({ amountText: noFixedAmount(u ?? '') ? '' : at, amount: noFixedAmount(u ?? '') ? undefined : q.amount, rangeMin: noFixedAmount(u ?? '') ? undefined : q.rangeMin, unit: u, name: p.name ?? name });
  };
  const pick = (amount: number | undefined, u: Unit) => {
    if (live) {
      const at = amount === undefined ? (noFixedAmount(u) ? '' : amountText) : fmtNum(amount, 2);
      setUnit(u);
      setAmountText(at);
      push({ amountText: at, unit: u });
      if (amount !== undefined || noFixedAmount(u)) onCancel?.();
      return;
    }
    if (amount !== undefined || noFixedAmount(u)) onSave(amount, u, nameOut);
    else setUnit(u);
  };
  const preferred = sug.units.slice(0, 5);
  const sugText = sug.amount !== undefined ? fmtAmount(sug.amount, sug.unit) : `Einheit: ${sug.unit}`;
  const showSug = live ? stillMissing : missing;
  return (
    <View testID={ids.editor} style={{ gap: S.md, padding: S.md, borderRadius: R.md, backgroundColor: C.sand }}>
      <TextInput
        testID={ids.name}
        value={name}
        onChangeText={(v) => {
          const n = v.replace(/\n+/g, ' ');
          setName(n);
          push({ name: n });
        }}
        multiline
        blurOnSubmit
        placeholder="Zutat"
        placeholderTextColor={C.placeholder}
        accessibilityLabel="Zutatenname"
        style={[F.h3, { padding: 0, paddingVertical: 4, borderBottomWidth: 1, borderBottomColor: C.line }]}
      />
      <Row gap={S.md} style={{ flexWrap: 'nowrap', alignItems: 'flex-start' }}>
        {/* „nach Gefühl“: kein Zahlenfeld */}
        {!toTaste && (
          <View style={{ flex: 1, gap: 6 }}>
            <Text style={[F.small, { fontFamily: FONT[600] }]}>Menge</Text>
            <TextInput
              testID={ids.amount}
              value={amountText}
              onChangeText={(v) => {
                setAmountText(v);
                push({ amountText: v });
              }}
              autoFocus={autoFocus}
              keyboardType={Platform.OS === 'ios' ? 'numbers-and-punctuation' : 'decimal-pad'}
              placeholder="Menge"
              placeholderTextColor={C.placeholder}
              accessibilityLabel={`Menge für ${name || ing.name}`}
              onSubmitEditing={save}
              style={[field, { fontSize: 17, color: C.navy, fontFamily: FONT[700] }]}
            />
          </View>
        )}
        <View style={{ flex: 1, gap: 6 }}>
          <Text style={[F.small, { fontFamily: FONT[600] }]}>Einheit</Text>
          <Pressable
            testID={ids.unit}
            accessibilityRole="button"
            aria-expanded={open}
            accessibilityLabel={`Einheit für ${name || ing.name}: ${unit ?? 'auswählen'}`}
            onPress={() => setOpen(!open)}
            style={[field, { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }]}
          >
            <Text style={[F.body, { color: unit ? C.navy : C.placeholder, fontFamily: unit ? FONT[700] : FONT[500] }]} numberOfLines={1}>
              {unit ? unitLabel(unit, value) : 'Auswählen'}
            </Text>
            <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={18} color={C.muted} />
          </Pressable>
        </View>
      </Row>
      {open && (
        <UnitPanel
          testID={ids.units}
          value={unit}
          preferred={preferred}
          chipID={ids.unitChip}
          onPick={(u) => {
            setUnit(u);
            if (noFixedAmount(u)) setAmountText('');
            push({ unit: u, amountText: noFixedAmount(u) ? '' : undefined });
            setOpen(false);
          }}
        />
      )}
      {showSug && (
        <View testID={ids.suggestion} style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: S.sm, padding: S.md, borderRadius: R.md, backgroundColor: C.card }}>
          <Ionicons name="sparkles-outline" size={18} color={C.navy} />
          <View style={{ flex: 1, minWidth: 120 }}>
            <Text style={F.tiny}>
              <Text style={{ color: MISSING, fontFamily: FONT[600] }}>Menge fehlt</Text> · {sug.source === 'text' ? 'Vorschlag aus dem Rezepttext' : 'Intelligenter Vorschlag'}
            </Text>
            <Text style={[F.h3, F.num]} testID={ids.suggestionText}>
              {sugText}
            </Text>
          </View>
          {sug.toTaste && !toTaste && (
            <Pressable
              testID={ids.totaste}
              accessibilityRole="button"
              accessibilityLabel={`${name || ing.name}: nach Gefühl übernehmen`}
              onPress={() => name.trim() && pick(undefined, TO_TASTE)}
              style={({ pressed }) => [chipBtn, pressed && { opacity: 0.7 }]}
            >
              <Text style={[F.small, { color: C.ink, fontFamily: FONT[700] }]}>Nach Gefühl</Text>
            </Pressable>
          )}
          <Pressable
            testID={ids.accept}
            accessibilityRole="button"
            accessibilityLabel={`Vorschlag ${sugText} übernehmen`}
            onPress={() => pick(sug.amount, sug.unit)}
            style={({ pressed }) => [chipBtn, pressed && { opacity: 0.7 }]}
          >
            <Text style={[F.small, { color: C.ink, fontFamily: FONT[700] }]}>{sug.amount !== undefined ? 'Übernehmen' : 'Einheit übernehmen'}</Text>
          </Pressable>
        </View>
      )}
      {children}
      <Row gap={8} style={{ justifyContent: 'space-between', alignItems: 'center' }}>
        <Row gap={8}>
          {(live || valid || !missing) && (
            <Button testID={ids.save} icon="checkmark" label={live ? 'Fertig' : 'Übernehmen'} small disabled={!live && !valid} onPress={save} />
          )}
          {onCancel && !live && <Button testID={`import-amount-cancel-${tid}`} label="Abbrechen" kind="ghost" small onPress={onCancel} />}
        </Row>
        <Row gap={S.md}>
          {onMoveToSteps && (
            <Pressable testID={ids.toSteps} accessibilityRole="button" onPress={onMoveToSteps} hitSlop={6} style={{ minHeight: 40, justifyContent: 'center' }}>
              <Text style={[F.tiny, { color: C.navy, textDecorationLine: 'underline' }]}>Zur Zubereitung verschieben</Text>
            </Pressable>
          )}
          {onRemove && (
            <Pressable testID={ids.remove} accessibilityRole="button" onPress={onRemove} hitSlop={6} style={{ minHeight: 40, justifyContent: 'center' }}>
              <Text style={[F.tiny, { color: C.navy, textDecorationLine: 'underline' }]}>Zutat löschen</Text>
            </Pressable>
          )}
        </Row>
      </Row>
    </View>
  );
}

const chipBtn = { minHeight: 40, paddingHorizontal: 14, borderRadius: R.pill, borderWidth: 1.5, borderColor: C.line, backgroundColor: C.white, justifyContent: 'center' as const };

/** Kompakter Vorschlag unter einer Zutat im Editor: „✦ Vorschlag: 2 Zehen · Übernehmen“. */
export function SuggestLine({ name, foodId, servings, text, onAccept, testID }: { name: string; foodId?: string; servings?: number; text?: string; onAccept: (amount: number | undefined, unit: Unit) => void; testID: string }) {
  const sug = useMemo(() => suggestAmount({ name, foodId }, { servings, text }), [name, foodId, servings, text]);
  const label = sug.amount !== undefined ? fmtAmount(sug.amount, sug.unit) : `Einheit ${sug.unit}`;
  const btn = ({ pressed }: { pressed: boolean }) => [{ minHeight: 36, paddingHorizontal: 14, borderRadius: R.pill, borderWidth: 1.5, borderColor: C.line, backgroundColor: C.white, justifyContent: 'center' as const }, pressed && { opacity: 0.7 }];
  return (
    <View testID={testID} style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: S.sm, paddingVertical: 6, paddingHorizontal: S.md, borderRadius: R.md, backgroundColor: C.card }}>
      <Ionicons name="sparkles-outline" size={16} color={C.navy} />
      <Text style={[F.small, { flex: 1, minWidth: 160 }]}>
        <Text style={{ color: MISSING, fontFamily: FONT[600] }}>Menge fehlt</Text> · Vorschlag: <Text style={{ color: C.navy, fontFamily: FONT[700] }}>{label}</Text>
      </Text>
      <Pressable
        testID={`${testID}-accept`}
        accessibilityRole="button"
        accessibilityLabel={`Vorschlag ${label} für ${name} übernehmen`}
        onPress={() => onAccept(sug.amount, sug.unit)}
        style={btn}
      >
        <Text style={[F.tiny, { color: C.ink, fontFamily: FONT[700] }]}>Übernehmen</Text>
      </Pressable>
      {sug.toTaste && (
        <Pressable testID={`${testID}-totaste`} accessibilityRole="button" accessibilityLabel={`${name}: nach Gefühl übernehmen`} onPress={() => onAccept(undefined, TO_TASTE)} style={btn}>
          <Text style={[F.tiny, { color: C.ink, fontFamily: FONT[700] }]}>Nach Gefühl</Text>
        </Pressable>
      )}
    </View>
  );
}
