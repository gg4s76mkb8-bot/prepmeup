/**
 * Menge und Einheit ergänzen oder korrigieren – gemeinsam für alle Importe (Bring!, Link, Screenshot, Text)
 * und den Rezepteditor. Einheiten kommen aus der zentralen Liste (UNIT_GROUPS), passende zuerst.
 * Vorschläge sind unverbindlich und werden nur mit „Übernehmen“ gespeichert.
 */
import { Ionicons } from '@expo/vector-icons';
import React, { useMemo, useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import { suggestAmount } from '../domain/amountSuggest';
import { Unit } from '../domain/types';
import { TO_TASTE, UNIT_GROUPS, fmtAmount, fmtNum, noFixedAmount, normUnit, parseAmount, unitLabel } from '../domain/units';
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

/** Karte „Knoblauch · Menge fehlt“ mit Menge, Einheit und „Intelligenter Vorschlag“. */
export function AmountFixCard({
  ing,
  servings,
  text,
  missing,
  autoFocus,
  tid,
  onSave,
  onRemove,
  onCancel,
}: {
  ing: { name: string; foodId?: string; amount?: number; unit: Unit };
  servings?: number;
  /** Rezepttext (Zubereitung) für bessere Vorschläge */
  text?: string;
  missing: boolean;
  autoFocus?: boolean;
  /** Suffix für Test-IDs, z. B. die Zutaten-ID */
  tid: string;
  /** Menge, Einheit und Zutatenname – jeweils unabhängig geändert (der Name nur, wenn er bearbeitet wurde) */
  onSave: (amount: number | undefined, unit: Unit, name?: string) => void;
  onRemove?: () => void;
  onCancel?: () => void;
}) {
  // Zutatenname unabhängig von Menge und Einheit korrigierbar (z. B. „1Ei“ ⇒ „Ei“)
  const [name, setName] = useState(ing.name);
  const nameOut = name.trim() && name.trim() !== ing.name ? name.trim() : undefined;
  const sug = useMemo(() => suggestAmount({ name: name.trim() || ing.name, foodId: nameOut ? undefined : ing.foodId }, { servings, text }), [name, ing.name, ing.foodId, servings, text]); // eslint-disable-line react-hooks/exhaustive-deps
  const [amountText, setAmountText] = useState(ing.amount !== undefined && !noFixedAmount(ing.unit) ? fmtNum(ing.amount, 2) : '');
  const [unit, setUnit] = useState<Unit | undefined>(missing ? undefined : normUnit(ing.unit));
  const [open, setOpen] = useState(false);
  const value = parseAmount(amountText.replace(',', '.'));
  const toTaste = noFixedAmount(unit ?? '');
  const valid = !!name.trim() && !!unit && (toTaste || (value !== undefined && value > 0));
  const save = () => valid && onSave(toTaste ? undefined : value, unit!, nameOut);
  const preferred = sug.units.slice(0, 5);
  const sugText = sug.amount !== undefined ? fmtAmount(sug.amount, sug.unit) : `Einheit: ${sug.unit}`;
  return (
    <View testID={`import-amount-editor-${tid}`} style={{ gap: S.md, padding: S.lg, borderRadius: R.lg, backgroundColor: C.card, borderWidth: 1, borderColor: C.line }}>
      <Row style={{ justifyContent: 'space-between', flexWrap: 'nowrap' }}>
        <TextInput
          testID={`import-amount-name-${tid}`}
          value={name}
          onChangeText={(v) => setName(v.replace(/\n+/g, ' '))}
          multiline
          blurOnSubmit
          placeholder="Zutat"
          placeholderTextColor={C.placeholder}
          accessibilityLabel="Zutatenname"
          style={[F.h3, { flex: 1, padding: 0, paddingVertical: 2, borderBottomWidth: 1, borderBottomColor: C.line }]}
        />
        {missing && <Text style={[F.small, { color: MISSING, fontFamily: FONT[600] }]}>Menge fehlt</Text>}
      </Row>
      <Row gap={S.md} style={{ flexWrap: 'nowrap', alignItems: 'flex-start' }}>
        {/* „nach Gefühl“: kein Zahlenfeld */}
        {!toTaste && (
          <View style={{ flex: 1, gap: 6 }}>
            <Text style={[F.small, { fontFamily: FONT[600] }]}>Menge</Text>
            <TextInput
              testID={`import-amount-input-${tid}`}
              value={amountText}
              onChangeText={setAmountText}
              autoFocus={autoFocus}
              keyboardType="decimal-pad"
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
            testID={`import-amount-unit-${tid}`}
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
          testID={`import-amount-units-${tid}`}
          value={unit}
          preferred={preferred}
          chipID={(u) => `import-amount-unit-${tid}-${u}`}
          onPick={(u) => {
            setUnit(u);
            setOpen(false);
          }}
        />
      )}
      {missing && (
        <View testID={`import-amount-suggestion-${tid}`} style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: S.md, padding: S.md, borderRadius: R.md, backgroundColor: C.sand }}>
          <Ionicons name="sparkles-outline" size={20} color={C.navy} />
          <View style={{ flex: 1, minWidth: 120 }}>
            <Text style={F.tiny}>{sug.source === 'text' ? 'Vorschlag aus dem Rezepttext' : 'Intelligenter Vorschlag'}</Text>
            <Text style={[F.h3, F.num]} testID={`import-amount-suggestion-text-${tid}`}>
              {sugText}
            </Text>
          </View>
          {sug.toTaste && !toTaste && (
            <Pressable
              testID={`import-amount-totaste-${tid}`}
              accessibilityRole="button"
              accessibilityLabel={`${name || ing.name}: nach Gefühl übernehmen`}
              onPress={() => name.trim() && onSave(undefined, TO_TASTE, nameOut)}
              style={({ pressed }) => [{ minHeight: 40, paddingHorizontal: 14, borderRadius: R.pill, borderWidth: 1.5, borderColor: C.line, backgroundColor: C.card, justifyContent: 'center' }, pressed && { opacity: 0.7 }]}
            >
              <Text style={[F.small, { color: C.ink, fontFamily: FONT[700] }]}>Nach Gefühl</Text>
            </Pressable>
          )}
          <Pressable
            testID={`import-amount-accept-${tid}`}
            accessibilityRole="button"
            accessibilityLabel={`Vorschlag ${sugText} übernehmen`}
            onPress={() => {
              if (sug.amount !== undefined) onSave(sug.amount, sug.unit, nameOut);
              else {
                // nur Einheit vorgeschlagen: Einheit setzen, Menge selbst eintragen
                setUnit(sug.unit);
              }
            }}
            style={({ pressed }) => [{ minHeight: 40, paddingHorizontal: 16, borderRadius: R.pill, borderWidth: 1.5, borderColor: C.line, backgroundColor: C.card, justifyContent: 'center' }, pressed && { opacity: 0.7 }]}
          >
            <Text style={[F.small, { color: C.ink, fontFamily: FONT[700] }]}>{sug.amount !== undefined ? 'Übernehmen' : 'Einheit übernehmen'}</Text>
          </Pressable>
        </View>
      )}
      {(valid || !missing || onRemove) && (
        <Row gap={8} style={{ justifyContent: 'space-between' }}>
          <Row gap={8}>
            {(valid || !missing) && (
              <Button testID={`import-amount-save-${tid}`} icon="checkmark" label="Übernehmen" small disabled={!valid} onPress={save} />
            )}
            {onCancel && <Button testID={`import-amount-cancel-${tid}`} label="Abbrechen" kind="ghost" small onPress={onCancel} />}
          </Row>
          {onRemove && (
            <Pressable testID={`import-amount-remove-${tid}`} accessibilityRole="button" onPress={onRemove} style={{ minHeight: 40, justifyContent: 'center', paddingHorizontal: 4 }}>
              <Text style={[F.tiny, { color: C.navy, textDecorationLine: 'underline' }]}>Zutat entfernen</Text>
            </Pressable>
          )}
        </Row>
      )}
    </View>
  );
}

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
