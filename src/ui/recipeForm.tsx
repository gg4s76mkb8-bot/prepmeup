/**
 * Gemeinsame Bausteine der kompakten Rezeptbearbeitung – für Bring!-Import, Link-, Screenshot- und Textimport,
 * manuelle Erstellung und Bearbeitung bestehender Rezepte:
 * Status („2 Angaben noch zu prüfen“ / „Dein Rezept ist bereit.“), aufklappbare Bereiche, kompakte Zutatenzeilen,
 * nummerierte Schritte mit Bearbeitungsmenü, Rezeptarten- und Ernährungs-Chips und „Rückgängig“.
 *
 * Prinzip: so wenig wie möglich anzeigen, so viel wie nötig zugänglich machen.
 */
import { Ionicons } from '@expo/vector-icons';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Platform, Pressable, Text, TextInput, View } from 'react-native';
import { FOODS, FOOD_BY_ID, normalizeName } from '../domain/foods';
import { fmtNum } from '../domain/units';
import { CAT_LABEL, CatId, DIET_CATS, KINDS, KIND_LABEL, RecipeKind, classifyRecipe, dietConflicts } from '../domain/classify';
import { Moments } from '../domain/moments';
import { Recipe } from '../domain/types';
import { AutoGrowInput, Chip, Row, sheetScroller } from './components';
import { MomentPicker } from './moments';
import { DietIcon } from './recipeParts';
import { SortableList } from './SortableList';
import { C, F, FONT, R, S } from './theme';

/** gedämpftes Braun für fehlende Angaben (Kontrast ≥ 4,5 : 1 auf hellen Karten) */
export const MISSING_INK = '#8A5A3C';

// ───────────────────────── Springen zu einer Stelle ─────────────────────────

type Target = React.RefObject<React.ComponentRef<typeof View> | null>;
/** Registrierte Stellen (Zutat, Portionen, Titel …), zu denen die Statusübersicht springt */
export function useJump() {
  const refs = useRef<Record<string, Target>>({});
  const ref = useCallback((key: string) => {
    if (!refs.current[key]) refs.current[key] = { current: null };
    return refs.current[key];
  }, []);
  const jump = useCallback((key: string) => {
    const node = refs.current[key]?.current as unknown as { scrollIntoView?: (o: object) => void } | null;
    if (!node) return;
    // Web: das Element liegt im Blatt-Scrollbereich – sanft in die Mitte holen
    if (Platform.OS === 'web' && typeof node.scrollIntoView === 'function') node.scrollIntoView({ block: 'center', behavior: 'smooth' });
    else sheetScroller.current?.(node);
  }, []);
  return { ref, jump };
}

// ───────────────────────── Status ─────────────────────────

export interface OpenItem {
  key: string;
  label: string;
  onPress: () => void;
}

/** Kompakter Importstatus: „2 Angaben noch zu prüfen ›“ – aufklappbar; ohne offene Angaben „Dein Rezept ist bereit.“ */
/**
 * Kompakter Status oben im Entwurf. `noun` = Wortlaut der offenen Angaben („zu prüfen“ bzw. „zu ergänzen“);
 * `inline` fasst Überschrift und Zählung in einer Zeile zusammen („Rezept erkannt · 2 Angaben zu ergänzen“).
 */
export function ReviewStatus({ items, headline, testID, verb = 'noch zu prüfen', inline }: { items: OpenItem[]; headline?: string; testID: string; verb?: string; inline?: boolean }) {
  const [open, setOpen] = useState(false);
  const n = items.length;
  useEffect(() => {
    if (!n) setOpen(false);
  }, [n]);
  if (!n)
    return (
      <View testID={testID} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: C.card, borderRadius: R.lg, paddingHorizontal: S.lg, paddingVertical: 12 }}>
        <View style={{ width: 26, height: 26, borderRadius: 13, backgroundColor: C.pink, alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name="checkmark" size={16} color={C.ink} />
        </View>
        <View style={{ flex: 1 }}>
          {inline ? (
            <Text testID={`${testID}-ready`} style={[F.body, { fontFamily: FONT[700] }]}>
              {headline} · <Text style={[F.small, { color: C.muted, fontFamily: FONT[500] }]}>bereit zum Speichern</Text>
            </Text>
          ) : (
            <>
              {headline ? <Text style={[F.body, { fontFamily: FONT[700] }]}>{headline}</Text> : null}
              <Text testID={`${testID}-ready`} style={[F.small, { color: C.muted }]}>
                Dein Rezept ist bereit.
              </Text>
            </>
          )}
        </View>
      </View>
    );
  return (
    <View testID={testID} style={{ backgroundColor: C.card, borderRadius: R.lg, overflow: 'hidden' }}>
      <Pressable
        testID={`${testID}-toggle`}
        accessibilityRole="button"
        aria-expanded={open}
        accessibilityLabel={`${headline ? `${headline}, ` : ''}${n} ${n === 1 ? 'Angabe' : 'Angaben'} ${verb}`}
        onPress={() => setOpen(!open)}
        style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: S.lg, paddingVertical: 12, opacity: pressed ? 0.75 : 1 })}
      >
        <Ionicons name="alert-circle-outline" size={22} color={MISSING_INK} />
        <View style={{ flex: 1 }}>
          {inline ? (
            <Text style={[F.body, { fontFamily: FONT[700] }]}>
              {headline} ·{' '}
              <Text testID={`${testID}-count`} style={[F.small, { color: MISSING_INK, fontFamily: FONT[600] }]}>
                {n} {n === 1 ? 'Angabe' : 'Angaben'} {verb}
              </Text>
            </Text>
          ) : (
            <>
              {headline ? <Text style={[F.body, { fontFamily: FONT[700] }]}>{headline}</Text> : null}
              <Text testID={`${testID}-count`} style={[F.small, { color: MISSING_INK, fontFamily: FONT[600] }]}>
                {n} {n === 1 ? 'Angabe' : 'Angaben'} {verb}
              </Text>
            </>
          )}
        </View>
        <Ionicons name={open ? 'chevron-up' : 'chevron-forward'} size={18} color={C.muted} />
      </Pressable>
      {open && (
        <View testID={`${testID}-list`} style={{ paddingHorizontal: S.lg, paddingBottom: 8 }}>
          {items.map((it, i) => (
            <Pressable
              key={it.key}
              testID={`${testID}-item-${it.key}`}
              accessibilityRole="button"
              onPress={it.onPress}
              style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44, borderTopWidth: i ? 1 : 0, borderTopColor: C.line, opacity: pressed ? 0.7 : 1 })}
            >
              <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: MISSING_INK }} />
              <Text style={[F.small, { flex: 1, color: C.ink }]}>{it.label}</Text>
              <Ionicons name="arrow-forward" size={16} color={C.navy} />
            </Pressable>
          ))}
        </View>
      )}
    </View>
  );
}

// ───────────────────────── Aufklappbarer Bereich ─────────────────────────

export function Fold({ title, right, open, onToggle, testID, children }: { title: string; right?: string; open: boolean; onToggle: () => void; testID: string; children?: React.ReactNode }) {
  return (
    <View testID={testID} style={{ backgroundColor: C.card, borderRadius: R.lg, overflow: 'hidden' }}>
      <Pressable
        testID={`${testID}-toggle`}
        accessibilityRole="button"
        aria-expanded={open}
        accessibilityLabel={title}
        onPress={onToggle}
        style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 56, paddingHorizontal: S.lg, opacity: pressed ? 0.75 : 1 })}
      >
        <Text style={[F.h3, { flex: 1 }]}>{title}</Text>
        {right ? <Text style={[F.small, { color: C.muted }]}>{right}</Text> : null}
        <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={18} color={C.navy} />
      </Pressable>
      {open && <View style={{ paddingHorizontal: S.lg, paddingBottom: S.lg, gap: S.md }}>{children}</View>}
    </View>
  );
}

/** Abschnittsüberschrift mit dezenter Zählung rechts („6 Zutaten“) */
export function SectionHead({ title, right, testID, onPress, open }: { title: string; right?: string; testID?: string; onPress?: () => void; open?: boolean }) {
  return (
    <Pressable testID={testID} disabled={!onPress} accessibilityRole={onPress ? 'button' : 'header'} aria-expanded={onPress ? open : undefined} onPress={onPress} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 36 }}>
      <Text style={[F.h2, { flex: 1 }]} accessibilityRole="header">
        {title}
      </Text>
      {right ? <Text style={[F.small, { color: C.muted }]}>{right}</Text> : null}
      {onPress ? <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={18} color={C.navy} /> : null}
    </Pressable>
  );
}

/** Gemeinsame Karte mit feinen Trennlinien (Zutaten, Schritte) */
export function ListCard({ children, testID }: { children: React.ReactNode; testID?: string }) {
  return (
    <View testID={testID} style={{ backgroundColor: C.card, borderRadius: R.lg, paddingHorizontal: S.lg, paddingVertical: 4 }}>
      {children}
    </View>
  );
}

// ───────────────────────── Zutatenzeile ─────────────────────────

/** Kompakte Zutatenzeile: „500 g · Hackfleisch (Rind) ›“ – fehlende Angaben mit dezentem „!“ */
export function IngLine({
  amount,
  name,
  hint,
  missing,
  check,
  open,
  first,
  onPress,
  testID,
  amountTestID,
  nameTestID,
  right,
  innerRef,
  children,
}: {
  amount: string;
  name: string;
  hint?: string;
  missing?: boolean;
  /** „Zuordnung prüfen“ o. ä. */
  check?: string;
  open: boolean;
  first?: boolean;
  onPress: () => void;
  testID: string;
  amountTestID?: string;
  nameTestID?: string;
  right?: React.ReactNode;
  innerRef?: React.Ref<React.ComponentRef<typeof View>>;
  children?: React.ReactNode;
}) {
  const label = `${missing ? 'Menge fehlt' : amount} ${name}${open ? ', Bearbeitung geöffnet' : ''}`;
  return (
    <View ref={innerRef} testID={testID} style={{ borderTopWidth: first ? 0 : 1, borderTopColor: C.line }}>
      <Row gap={8} style={{ flexWrap: 'nowrap', minHeight: 52, alignItems: 'center' }}>
        <Pressable testID={amountTestID} accessibilityRole="button" accessibilityLabel={`${label} – bearbeiten`} aria-expanded={open} onPress={onPress} hitSlop={4} style={{ width: 104, paddingVertical: 10 }}>
          <Text style={[F.body, F.num, { fontFamily: FONT[700], color: missing ? MISSING_INK : C.navy }]} numberOfLines={2}>
            {missing ? 'Menge fehlt' : amount}
          </Text>
        </Pressable>
        <Pressable testID={nameTestID} accessibilityRole="button" accessibilityLabel={`${name} bearbeiten`} onPress={onPress} style={{ flex: 1, paddingVertical: 10 }}>
          <Text style={F.body}>
            {name}
            {hint ? <Text style={[F.small, { color: C.muted }]}>{`  ${hint}`}</Text> : null}
          </Text>
          {check ? <Text style={[F.tiny, { color: MISSING_INK, fontFamily: FONT[600] }]}>{check}</Text> : null}
        </Pressable>
        {right}
        <Pressable accessibilityElementsHidden importantForAccessibility="no" onPress={onPress} hitSlop={8} style={{ width: 22, alignItems: 'center' }}>
          {missing || check ? <Text style={{ fontFamily: FONT[800], fontSize: 18, color: MISSING_INK }}>!</Text> : <Ionicons name={open ? 'chevron-down' : 'chevron-forward'} size={16} color={C.muted} />}
        </Pressable>
      </Row>
      {open && <View style={{ paddingBottom: S.md }}>{children}</View>}
    </View>
  );
}

/** „+ Zutat hinzufügen“ / „+ Schritt hinzufügen“ */
export function AddLink({ label, onPress, testID }: { label: string; onPress: () => void; testID: string }) {
  return (
    <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 48, borderTopWidth: 1, borderTopColor: C.line, opacity: pressed ? 0.7 : 1 })}>
      <Ionicons name="add" size={18} color={C.navy} />
      <Text style={[F.body, { color: C.navy, fontFamily: FONT[700] }]}>{label}</Text>
    </Pressable>
  );
}

/** dezentes Textmenü unter einer geöffneten Zeile: „Zur Zubereitung verschieben · Zutat löschen“ */
export function MenuLinks({ items }: { items: { label: string; onPress: () => void; testID: string; icon?: React.ComponentProps<typeof Ionicons>['name'] }[] }) {
  return (
    <Row gap={S.lg} style={{ paddingTop: 4 }}>
      {items.map((it) => (
        <Pressable key={it.testID} testID={it.testID} accessibilityRole="button" onPress={it.onPress} hitSlop={6} style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 36, opacity: pressed ? 0.6 : 1 })}>
          {it.icon && <Ionicons name={it.icon} size={15} color={C.navy} />}
          <Text style={[F.small, { color: C.navy, textDecorationLine: 'underline' }]}>{it.label}</Text>
        </Pressable>
      ))}
    </Row>
  );
}

// ───────────────────────── Zubereitungsschritte ─────────────────────────

export interface StepItem {
  id: string;
  text: string;
  /** Kochmodus: von Hand zugeordnete Zutaten-IDs (fehlt ⇒ automatische Zuordnung) */
  ings?: string[];
}

/**
 * Nummerierte, kompakte Schrittliste: Antippen öffnet die Bearbeitung genau dieses Schritts (Text, „Zu den Zutaten
 * verschieben“, „Schritt löschen“). Reihenfolge per Ziehgriff (Drag-and-drop) wie bisher.
 */
export function StepList({
  items,
  onChange,
  onMoveToIngredients,
  openId,
  setOpenId,
  testID,
  stepTestID,
  numTestID,
  display,
  renderExtra,
}: {
  /** zusätzlicher Inhalt eines geöffneten Schritts (z. B. Zutaten für den Kochmodus) */
  renderExtra?: (item: StepItem, index: number) => React.ReactNode;
  /** Anzeige eines geschlossenen Schritts (z. B. mit gewählter Zutatenalternative) – der gespeicherte Text bleibt unverändert */
  display?: (text: string) => string;
  items: StepItem[];
  onChange: (items: StepItem[]) => void;
  onMoveToIngredients?: (item: StepItem) => void;
  openId?: string;
  setOpenId: (id?: string) => void;
  testID: string;
  /** Test-ID je Schritt (Textfeld bzw. Text) */
  stepTestID: (i: number) => string;
  numTestID: (i: number) => string;
}) {
  const setText = (id: string, text: string) => onChange(items.map((x) => (x.id === id ? { ...x, text } : x)));
  return (
    <SortableList
      testID={testID}
      gap={0}
      keys={items.map((x) => x.id)}
      handleLabel={(i) => `Schritt ${i + 1} verschieben`}
      onMove={(from, to) => {
        const next = [...items];
        const [m] = next.splice(from, 1);
        next.splice(to, 0, m);
        onChange(next);
      }}
      renderItem={(i, handle) => {
        const it = items[i];
        if (!it) return null;
        const open = openId === it.id;
        return (
          <View style={{ backgroundColor: C.card, borderTopWidth: i ? 1 : 0, borderTopColor: C.line, paddingVertical: 6 }}>
            <Row gap={S.sm} style={{ flexWrap: 'nowrap', alignItems: open ? 'flex-start' : 'center' }}>
              <Text testID={numTestID(i)} style={[F.body, F.num, { fontFamily: FONT[800], color: C.navy, width: 22, paddingTop: open ? 10 : 0 }]}>
                {i + 1}
              </Text>
              {open ? (
                <AutoGrowInput
                  testID={stepTestID(i)}
                  value={it.text}
                  autoFocus
                  onChangeText={(v) => setText(it.id, v)}
                  accessibilityLabel={`Schritt ${i + 1}`}
                  minHeight={56}
                  style={{ flex: 1, borderRadius: R.sm, borderWidth: 1.5, borderColor: C.line, backgroundColor: C.white, paddingHorizontal: 10, paddingTop: 10, paddingBottom: 10, fontSize: 16, color: C.navy, fontFamily: FONT[500] }}
                />
              ) : (
                <Pressable accessibilityRole="button" accessibilityLabel={`Schritt ${i + 1} bearbeiten: ${it.text}`} onPress={() => setOpenId(it.id)} style={{ flex: 1, paddingVertical: 8 }}>
                  <Text testID={stepTestID(i)} style={[F.body, !it.text && { color: C.placeholder }]}>
                    {(it.text && display ? display(it.text) : it.text) || 'Schritt beschreiben'}
                  </Text>
                </Pressable>
              )}
              {handle}
            </Row>
            {open && (
              <View style={{ paddingLeft: 30 }}>
                {renderExtra?.(it, i)}
                <MenuLinks
                  items={[
                    { label: 'Fertig', onPress: () => setOpenId(undefined), testID: `${testID}-done-${i}`, icon: 'checkmark' },
                    ...(onMoveToIngredients && it.text.trim() ? [{ label: 'Zu den Zutaten verschieben', onPress: () => onMoveToIngredients(it), testID: `${testID}-to-ing-${i}`, icon: 'arrow-up' as const }] : []),
                    { label: 'Schritt löschen', onPress: () => onChange(items.filter((x) => x.id !== it.id)), testID: `${testID}-del-${i}`, icon: 'trash-outline' },
                  ]}
                />
              </View>
            )}
          </View>
        );
      }}
    />
  );
}

// ───────────────────────── Rezeptarten ─────────────────────────

/**
 * Rezeptarten als kleine Chips (mehrzeilig, Mehrfachauswahl) plus „Genussmomente“: erst bei Auswahl erscheinen
 * die Unterkategorien (Anlässe, eigene Rezeptarten).
 */
export function KindChips({
  kinds,
  onKinds,
  moments,
  onMoments,
  momentsOn,
  onMomentsOn,
  all,
  suggestedMoments,
  autoMoments,
  prefix,
  momentsToggleID,
  pickerID,
}: {
  kinds: RecipeKind[];
  onKinds: (k: RecipeKind[]) => void;
  moments: Moments;
  onMoments: (m: Moments) => void;
  momentsOn: boolean;
  onMomentsOn: (on: boolean) => void;
  all: Recipe[];
  suggestedMoments?: Moments;
  /** automatisch passende Anlässe/Rezeptarten (abwählbar) */
  autoMoments?: string[];
  prefix: string;
  momentsToggleID: string;
  pickerID: string;
}) {
  return (
    <View style={{ gap: S.sm }} testID={`${prefix}-kinds`}>
      <Text style={[F.h3]}>Rezeptart</Text>
      <Row gap={6}>
        {KINDS.map((k) => (
          <Chip key={k} testID={`${prefix}-kind-${k}`} label={KIND_LABEL[k]} selected={kinds.includes(k)} onPress={() => onKinds(kinds.includes(k) ? kinds.filter((x) => x !== k) : [...kinds, k])} />
        ))}
        <Chip testID={momentsToggleID} label={`Genussmomente${suggestedMoments && !momentsOn ? ' ✦' : ''}`} selected={momentsOn} onPress={() => onMomentsOn(!momentsOn)} />
      </Row>
      {momentsOn && <MomentPicker value={moments} onChange={onMoments} all={all} suggested={suggestedMoments} auto={autoMoments} testID={pickerID} />}
    </View>
  );
}

// ───────────────────────── Ernährungskennzeichnung ─────────────────────────

/**
 * Glutenfrei, Laktosefrei, Vegan – kompakt nebeneinander mit den Prepmeup-Symbolen. Automatisch anhand der
 * Zutaten erkannt oder manuell gewählt; Widersprüche erscheinen kurz direkt darunter.
 */
export function DietChips({ recipe, onOverride, prefix }: { recipe: Recipe; onOverride: (id: CatId, v: boolean | undefined) => void; prefix: string }) {
  const cats = useMemo(() => classifyRecipe(recipe), [recipe]);
  const auto = useMemo(() => classifyRecipe({ ...recipe, catOverrides: undefined, tags: [] }), [recipe]);
  const o = recipe.catOverrides ?? {};
  const conflicts = dietConflicts(cats);
  return (
    <View style={{ gap: 6 }} testID={`${prefix}-diet`}>
      <Text style={F.h3}>Ernährungskennzeichnung</Text>
      <Row gap={6}>
        {DIET_CATS.map((id) => {
          const c = cats.find((x) => x.id === id)!;
          const autoYes = auto.find((x) => x.id === id)?.state === 'yes';
          const on = o[id] === true || (c.state === 'yes' && o[id] !== false);
          // entfernen = bewusst „nein“ (erscheint nicht unbeabsichtigt wieder); wählen = „ja“ (bzw. automatische Erkennung)
          const toggle = () => (on ? onOverride(id, false) : onOverride(id, autoYes ? undefined : true));
          return <DietChip key={id} id={id} on={on} conflict={!!c.conflict} testID={`${prefix}-diet-${id}`} onPress={toggle} />;
        })}
      </Row>
      {DIET_CATS.map((id) => {
        const c = cats.find((x) => x.id === id)!;
        const autoYes = auto.find((x) => x.id === id)?.state === 'yes';
        const text = c.conflict
          ? null
          : o[id] === true && c.state === 'yes'
            ? 'von dir gekennzeichnet'
            : o[id] === false
              ? autoYes
                ? 'von dir entfernt (automatisch erkannt)'
                : 'von dir entfernt'
              : autoYes
                ? 'automatisch erkannt'
                : c.state === 'unclear'
                  ? `bitte prüfen – ${c.why}`
                  : null;
        return text ? (
          <Text key={id} style={[F.tiny, { color: C.muted }]} testID={`${prefix}-diet-${id}-info`}>
            <Text style={{ fontFamily: FONT[700], color: C.navy }}>{CAT_LABEL[id]}</Text> · {text}
          </Text>
        ) : null;
      })}
      {conflicts.map((c) => (
        <Row key={c.id} gap={6} testID={`${prefix}-diet-conflict-${c.id}`} style={{ alignItems: 'flex-start', flexWrap: 'nowrap' }}>
          <Ionicons name="alert-circle-outline" size={16} color={MISSING_INK} style={{ marginTop: 2 }} />
          <Text style={[F.tiny, { flex: 1, color: C.ink }]}>
            „{c.label}“ passt nicht zu den Zutaten – {c.why}.{' '}
            <Text testID={`${prefix}-diet-conflict-${c.id}-remove`} accessibilityRole="button" onPress={() => onOverride(c.id, undefined)} style={{ color: C.navy, textDecorationLine: 'underline', fontFamily: FONT[700] }}>
              Kennzeichnung entfernen
            </Text>
          </Text>
        </Row>
      ))}
    </View>
  );
}

function DietChip({ id, on, conflict, onPress, testID }: { id: CatId; on: boolean; conflict: boolean; onPress: () => void; testID: string }) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole="checkbox"
      aria-checked={on}
      accessibilityLabel={`${CAT_LABEL[id]}${conflict ? ' – Widerspruch zu den Zutaten' : ''}`}
      onPress={onPress}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 40, paddingHorizontal: 12, borderRadius: R.pill, borderWidth: 1.5, borderColor: on ? C.pink : C.line, backgroundColor: on ? C.pink : C.white, opacity: pressed ? 0.75 : 1 })}
    >
      {on ? <Ionicons name="checkmark" size={15} color={C.ink} /> : null}
      <DietIcon id={id} size={18} />
      <Text style={{ fontFamily: FONT[on ? 700 : 500], fontSize: 15, color: on ? C.ink : C.navy }}>{CAT_LABEL[id]}</Text>
      {conflict ? <Ionicons name="alert-circle" size={15} color={MISSING_INK} /> : null}
    </Pressable>
  );
}

// ───────────────────────── Rückgängig ─────────────────────────

type Undo = { label: string; run: () => void; at: number };
const UndoCtx = createContext<(label: string, run: () => void) => void>(() => undefined);
export const useOfferUndo = () => useContext(UndoCtx);

/** Kurzer Hinweis mit „Rückgängig“ in der Fußleiste des Blatts – ohne Bestätigungsdialog */
export function useUndo(testID: string) {
  const [u, setU] = useState<Undo | undefined>();
  useEffect(() => {
    if (!u) return;
    const t = setTimeout(() => setU((cur) => (cur?.at === u.at ? undefined : cur)), 7000);
    return () => clearTimeout(t);
  }, [u]);
  const offer = useCallback((label: string, run: () => void) => setU({ label, run, at: Date.now() }), []);
  const bar = u ? (
    <View testID={testID} style={{ flexBasis: '100%', flexDirection: 'row', alignItems: 'center', gap: 8, paddingBottom: 4 }}>
      <Text style={[F.small, { flex: 1, color: C.ink }]}>{u.label}</Text>
      <Pressable
        testID={`${testID}-undo`}
        accessibilityRole="button"
        onPress={() => {
          u.run();
          setU(undefined);
        }}
        hitSlop={8}
      >
        <Text style={[F.small, { color: C.navy, fontFamily: FONT[700], textDecorationLine: 'underline' }]}>Rückgängig</Text>
      </Pressable>
    </View>
  ) : null;
  return { offer, bar, Provider: UndoCtx.Provider };
}

// ───────────────────────── Nährwertzuordnung ─────────────────────────

/**
 * Zugeordnete Lebensmittel je Zutat (Nährwertdatenbank) – nur im Bereich „Nährwerte & Berechnung“.
 * Antippen öffnet die Suche; `extra` ergänzt z. B. eigene Produktwerte je 100 g.
 */
export function FoodMapList({ items, onPick, extra, testID }: { items: { id: string; name: string; foodId?: string; own?: string }[]; onPick: (id: string, foodId: string | undefined) => void; extra?: (id: string) => React.ReactNode; testID: string }) {
  const [open, setOpen] = useState<string | undefined>();
  return (
    <View testID={testID} style={{ gap: 0 }}>
      <Text style={[F.small, { fontFamily: FONT[700], color: C.navy, paddingBottom: 4 }]}>Nährwerte der einzelnen Zutaten</Text>
      {items.map((it, i) => {
        const food = it.foodId ? FOOD_BY_ID[it.foodId] : undefined;
        const isOpen = open === it.id;
        return (
          <View key={it.id} style={{ borderTopWidth: i ? 1 : 0, borderTopColor: C.line, paddingVertical: 6, gap: 6 }}>
            <Pressable testID={`${testID}-${i}`} accessibilityRole="button" aria-expanded={isOpen} onPress={() => setOpen(isOpen ? undefined : it.id)} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 40 }}>
              <View style={{ flex: 1 }}>
                <Text style={F.small}>{it.name}</Text>
                <Text style={[F.tiny, { color: food || it.own ? C.muted : MISSING_INK }]}>
                  {it.own ?? (food ? `${food.name} · ${fmtNum(food.protein, 1)} g Protein · ${fmtNum(food.kcal, 0)} kcal / 100 g` : 'Keine Nährwerte zugeordnet')}
                </Text>
              </View>
              <Text style={[F.tiny, { color: C.navy, textDecorationLine: 'underline' }]}>{isOpen ? 'Schließen' : 'Ändern'}</Text>
            </Pressable>
            {isOpen && <FoodSearch name={it.name} foodId={it.foodId} onPick={(f) => onPick(it.id, f)} testID={`${testID}-${i}-search`} extra={extra?.(it.id)} />}
          </View>
        );
      })}
    </View>
  );
}

function FoodSearch({ name, foodId, onPick, testID, extra }: { name: string; foodId?: string; onPick: (f: string | undefined) => void; testID: string; extra?: React.ReactNode }) {
  const [q, setQ] = useState('');
  const matches = useMemo(() => {
    const n = normalizeName(q || name);
    if (!n) return FOODS.slice(0, 6);
    return FOODS.filter((f) => normalizeName(f.name).includes(n) || f.aliases.some((a) => a.includes(n) || n.includes(a))).slice(0, 8);
  }, [q, name]);
  return (
    <View style={{ gap: S.sm }} testID={testID}>
      <TextInput
        value={q}
        onChangeText={setQ}
        placeholder="Lebensmittel suchen"
        placeholderTextColor={C.placeholder}
        accessibilityLabel="Lebensmittel suchen"
        style={{ minHeight: 44, borderRadius: R.sm, borderWidth: 1.5, borderColor: C.line, backgroundColor: C.white, paddingHorizontal: 10, fontSize: 16, color: C.navy }}
      />
      <Row gap={6}>
        {matches.map((f) => (
          <Chip key={f.id} label={`${f.name} · ${fmtNum(f.protein, 1)} g P`} selected={foodId === f.id} onPress={() => onPick(f.id)} />
        ))}
        {foodId && <Chip label="Zuordnung entfernen" onPress={() => onPick(undefined)} />}
      </Row>
      {extra}
    </View>
  );
}
