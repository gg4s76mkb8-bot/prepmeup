import { Ionicons } from '@expo/vector-icons';
import React, { createContext, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleProp,
  StyleSheet,
  Text,
  TextInput,
  TextInputProps,
  View,
  ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { C, F, R, S, shadow, FONT } from './theme';

export type IconName = React.ComponentProps<typeof Ionicons>['name'];

type BtnKind = 'primary' | 'accent' | 'soft' | 'ghost' | 'danger' | 'outline';

export function Button({
  label,
  onPress,
  icon,
  kind = 'primary',
  disabled,
  small,
  style,
  testID,
  a11y,
  big,
}: {
  label: string;
  onPress: () => void;
  icon?: IconName;
  kind?: BtnKind;
  disabled?: boolean;
  small?: boolean;
  /** große Hauptaktion: volle Breite, 56 pt hoch, abgerundetes Rechteck (Login, Onboarding, Speichern) */
  big?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
  a11y?: string;
}) {
  const bg = { primary: C.sea, accent: C.pink, soft: C.coast, ghost: 'transparent', danger: C.pinkSoft, outline: 'transparent' }[kind];
  const fg = { primary: C.white, accent: C.ink, soft: C.navy, ghost: C.navy, danger: C.ink, outline: C.navy }[kind];
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={a11y ?? label}
      aria-disabled={disabled}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        st.btn,
        small && st.btnSmall,
        { backgroundColor: bg, opacity: disabled ? 0.45 : pressed ? 0.8 : 1 },
        kind === 'ghost' && { borderWidth: 1.5, borderColor: C.coastStrong },
        kind === 'danger' && { borderWidth: 1.5, borderColor: C.pink },
        kind === 'outline' && { borderWidth: 1.5, borderColor: C.navy },
        big && st.btnBig,
        style,
      ]}
    >
      {icon && <Ionicons name={icon} size={small ? 17 : 20} color={fg} />}
      <Text style={[st.btnText, small && { fontSize: 15 }, big && { fontSize: 18 }, { color: fg }]} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}

export function IconButton({
  icon,
  label,
  onPress,
  color = C.navy,
  bg = 'transparent',
  size = 22,
  testID,
}: {
  icon: IconName;
  label: string;
  onPress: () => void;
  color?: string;
  bg?: string;
  size?: number;
  testID?: string;
}) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      hitSlop={6}
      style={({ pressed }) => [st.iconBtn, { backgroundColor: bg, opacity: pressed ? 0.6 : 1 }]}
    >
      <Ionicons name={icon} size={size} color={color} />
    </Pressable>
  );
}

export function Chip({
  label,
  selected,
  onPress,
  icon,
  testID,
}: {
  label: string;
  selected?: boolean;
  onPress?: () => void;
  icon?: IconName;
  testID?: string;
}) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole={onPress ? 'checkbox' : 'text'}
      aria-checked={onPress ? !!selected : undefined}
      accessibilityLabel={label}
      onPress={onPress}
      disabled={!onPress}
      style={({ pressed }) => [st.chip, selected && { backgroundColor: C.pink, borderColor: C.pink }, pressed && { opacity: 0.75 }]}
    >
      {selected && onPress && <Ionicons name="checkmark" size={15} color={C.ink} />}
      {icon && !selected && <Ionicons name={icon} size={15} color={C.navy} />}
      <Text style={[st.chipText, selected && { color: C.ink, fontFamily: FONT[700] }]}>{label}</Text>
    </Pressable>
  );
}

export function Tag({ label, tone = 'coast' }: { label: string; tone?: 'coast' | 'pink' | 'sand' | 'warn' }) {
  const bg = { coast: C.coast, pink: C.pinkSoft, sand: C.sandDeep, warn: C.warnBg }[tone];
  const fg = tone === 'pink' || tone === 'warn' ? C.ink : C.navy;
  return (
    <View style={[st.tag, { backgroundColor: bg }]}>
      <Text style={[st.tagText, { color: fg }]}>{label}</Text>
    </View>
  );
}

export function Card({ children, style, testID }: { children: React.ReactNode; style?: StyleProp<ViewStyle>; testID?: string }) {
  return (
    <View testID={testID} style={[st.card, style]}>
      {children}
    </View>
  );
}

export function SectionTitle({ title, right, sub }: { title: string; right?: React.ReactNode; sub?: string }) {
  return (
    <View style={st.sectionRow}>
      <View style={{ flex: 1 }}>
        <Text style={F.h2} accessibilityRole="header">
          {title}
        </Text>
        {sub ? <Text style={F.small}>{sub}</Text> : null}
      </View>
      {right}
    </View>
  );
}

/** Fortschrittsbalken mit Textstatus – funktioniert ohne Farberkennung. */
export function Meter({
  label,
  value,
  goal,
  unit,
  planned,
  provisional,
  testID,
  compact,
}: {
  label: string;
  value: number;
  goal: number;
  unit: string;
  planned?: boolean;
  provisional?: boolean;
  testID?: string;
  compact?: boolean;
}) {
  const pct = goal > 0 ? Math.min(1, value / goal) : 0;
  const reached = value >= goal - 0.5;
  const missing = Math.max(0, goal - value);
  const v = Math.round(value);
  const status = reached ? 'Ziel erreicht' : `es fehlen ${Math.round(missing)} ${unit}`;
  const text = `${provisional ? 'ca. ' : ''}${v} von ${Math.round(goal)} ${unit}${planned ? ' geplant' : ''}`;
  return (
    <View
      testID={testID}
      accessible
      accessibilityLabel={`${label}: ${text}, ${status}${provisional ? ', vorläufig' : ''}`}
      style={{ gap: 4 }}
    >
      <View style={st.meterHead}>
        <Text style={[compact ? F.tiny : F.small, { color: C.navy, fontFamily: FONT[600] }]}>{label}</Text>
        <Text style={[compact ? F.tiny : F.small, F.num, { color: C.navy }]}>{text}</Text>
      </View>
      <View style={[st.meterTrack, compact && { height: 8 }]}>
        <View style={[st.meterFill, { width: `${pct * 100}%`, backgroundColor: reached ? C.sea : C.pink }]} />
      </View>
      {!compact && (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
          <Ionicons name={reached ? 'checkmark-circle' : 'alert-circle-outline'} size={15} color={reached ? C.navy : C.ink} />
          <Text style={[F.tiny, { color: reached ? C.navy : C.ink, fontFamily: FONT[600] }]}>
            {status}
            {provisional ? ' · vorläufig' : ''}
          </Text>
        </View>
      )}
    </View>
  );
}

/**
 * Mehrzeiliges Textfeld, das mit dem Inhalt mitwächst (und wieder schrumpft) – nichts wird abgeschnitten.
 * Web: Höhe aus scrollHeight; iOS/Android: aus onContentSizeChange.
 */
/** Unsichtbare Mess-Kopie (Web): gleiche Breite und Schrift, liegt außerhalb jeder scrollbaren Fläche. */
let mirror: HTMLTextAreaElement | undefined;
const MIRROR_PROPS = ['fontFamily', 'fontSize', 'fontWeight', 'fontStyle', 'lineHeight', 'letterSpacing', 'textTransform', 'wordSpacing', 'paddingTop', 'paddingBottom', 'paddingLeft', 'paddingRight', 'borderLeftWidth', 'borderRightWidth', 'boxSizing', 'whiteSpace', 'wordBreak', 'overflowWrap', 'tabSize'] as const;
function measureTextarea(el: HTMLTextAreaElement): number | undefined {
  if (typeof document === 'undefined') return undefined;
  const width = el.getBoundingClientRect().width;
  if (!width) return undefined;
  if (!mirror) {
    mirror = document.createElement('textarea');
    mirror.setAttribute('aria-hidden', 'true');
    mirror.tabIndex = -1;
    Object.assign(mirror.style, { position: 'fixed', top: '0', left: '-10000px', visibility: 'hidden', pointerEvents: 'none', overflow: 'hidden', height: '0px', minHeight: '0', maxHeight: 'none', borderTopWidth: '0', borderBottomWidth: '0', resize: 'none' });
    document.body.appendChild(mirror);
  }
  const cs = getComputedStyle(el);
  const st = mirror.style as unknown as Record<string, string>;
  for (const k of MIRROR_PROPS) st[k] = (cs as unknown as Record<string, string>)[k];
  mirror.style.width = `${width}px`;
  mirror.value = el.value || ' ';
  return mirror.scrollHeight;
}

export function AutoGrowInput({ minHeight = 60, style, onContentSizeChange, onLayout, ...props }: TextInputProps & { minHeight?: number }) {
  const ref = useRef<React.ComponentRef<typeof TextInput>>(null);
  const [height, setHeight] = useState(minHeight);
  const width = useRef(0);
  const border = 3; // 2 × 1,5 pt Rahmen
  const measureWeb = useCallback(() => {
    if (Platform.OS !== 'web') return;
    const el = ref.current as unknown as HTMLTextAreaElement | null;
    if (!el || typeof el.scrollHeight !== 'number') return;
    // Höhe an einer unsichtbaren Kopie messen. Früher wurde das Feld selbst kurz auf 0 px gesetzt –
    // dadurch wurde das Blatt beim Tippen kürzer, und Safari (iPhone/iPad) sprang nach oben.
    const h = measureTextarea(el);
    if (h !== undefined) setHeight((cur) => { const next = Math.max(minHeight, Math.ceil(h + border)); return Math.abs(next - cur) < 1 ? cur : next; });
  }, [minHeight]);
  useLayoutEffect(measureWeb, [props.value, measureWeb]);
  return (
    <TextInput
      ref={ref}
      multiline
      scrollEnabled={false}
      {...props}
      onContentSizeChange={(e) => {
        if (Platform.OS !== 'web') setHeight(Math.max(minHeight, Math.ceil(e.nativeEvent.contentSize.height + border)));
        onContentSizeChange?.(e);
      }}
      onLayout={(e) => {
        // Breite geändert (z. B. iPad gedreht) → Zeilenumbruch und Höhe neu bestimmen
        const w = Math.round(e.nativeEvent.layout.width);
        if (w !== width.current) {
          width.current = w;
          measureWeb();
        }
        onLayout?.(e);
      }}
      style={[style, { minHeight, height, textAlignVertical: 'top', overflow: 'hidden' }]}
    />
  );
}

export function Field({
  label,
  hint,
  style,
  plain,
  revealable,
  ...props
}: TextInputProps & {
  label: string;
  hint?: string;
  style?: StyleProp<ViewStyle>;
  /** weißes Feld ohne Rahmen, 56 pt hoch (Login) */
  plain?: boolean;
  /** Passwortfeld mit Auge zum Ein-/Ausblenden */
  revealable?: boolean;
}) {
  const [shown, setShown] = useState(false);
  const secure = revealable ? !shown : props.secureTextEntry;
  return (
    <View style={[{ gap: 6 }, style]}>
      <Text style={[F.small, { color: C.navy, fontFamily: FONT[600] }, plain && { fontSize: 16 }]}>{label}</Text>
      <View style={{ justifyContent: 'center' }}>
        {props.multiline ? (
          <AutoGrowInput
            accessibilityLabel={label}
            placeholderTextColor={C.placeholder}
            minHeight={110}
            {...props}
            style={[st.input, plain && { borderRadius: 12, borderColor: C.white, fontSize: 17, paddingHorizontal: 18 }, { paddingTop: 12, paddingBottom: 12 }]}
          />
        ) : (
        <TextInput
          accessibilityLabel={label}
          placeholderTextColor={C.placeholder}
          {...props}
          secureTextEntry={secure}
          style={[
            st.input,
            plain && { minHeight: 56, borderRadius: 12, borderColor: C.white, fontSize: 17, paddingHorizontal: 18 },
            revealable && { paddingRight: 52 },
          ]}
        />
        )}
        {revealable && (
          <Pressable
            testID={props.testID ? `${props.testID}-reveal` : undefined}
            accessibilityRole="button"
            accessibilityLabel={shown ? 'Passwort ausblenden' : 'Passwort anzeigen'}
            onPress={() => setShown(!shown)}
            hitSlop={8}
            style={{ position: 'absolute', right: 6, width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}
          >
            <Ionicons name={shown ? 'eye-off-outline' : 'eye-outline'} size={22} color={C.navy} />
          </Pressable>
        )}
      </View>
      {hint ? <Text style={F.tiny}>{hint}</Text> : null}
    </View>
  );
}

export function Stepper({
  value,
  onChange,
  step = 0.5,
  min = 0.5,
  max = 20,
  label,
  format = (v: number) => String(v).replace('.', ','),
  testID,
}: {
  value: number;
  onChange: (v: number) => void;
  step?: number;
  min?: number;
  max?: number;
  label: string;
  format?: (v: number) => string;
  testID?: string;
}) {
  return (
    <View style={st.stepper} accessibilityLabel={`${label}: ${format(value)}`}>
      <IconButton
        testID={testID ? `${testID}-minus` : undefined}
        icon="remove"
        label={`${label} verringern`}
        onPress={() => onChange(Math.max(min, Math.round((value - step) * 100) / 100))}
        bg={C.coast}
      />
      <Text testID={testID ? `${testID}-value` : undefined} style={[F.h3, F.num, { minWidth: 48, textAlign: 'center' }]}>
        {format(value)}
      </Text>
      <IconButton
        testID={testID ? `${testID}-plus` : undefined}
        icon="add"
        label={`${label} erhöhen`}
        onPress={() => onChange(Math.min(max, Math.round((value + step) * 100) / 100))}
        bg={C.coast}
      />
    </View>
  );
}

export function Segmented<T extends string>({
  options,
  value,
  onChange,
  label,
}: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
  label: string;
}) {
  return (
    <View style={st.segment} accessibilityRole="tablist" accessibilityLabel={label}>
      {options.map((o) => (
        <Pressable
          key={o.value}
          accessibilityRole="tab"
          aria-selected={value === o.value}
          onPress={() => onChange(o.value)}
          style={[st.segItem, value === o.value && { backgroundColor: C.pink }]}
        >
          <Text style={[F.small, { fontFamily: FONT[700], color: value === o.value ? C.ink : C.navy }]}>{o.label}</Text>
        </Pressable>
      ))}
    </View>
  );
}

export function Notice({ text, icon = 'information-circle-outline', tone = 'coast', children, testID }: { text?: string; icon?: IconName; tone?: 'coast' | 'warn' | 'pink'; children?: React.ReactNode; testID?: string }) {
  const bg = { coast: C.coast, warn: C.warnBg, pink: C.pinkSoft }[tone];
  const fg = tone === 'warn' || tone === 'pink' ? C.ink : C.navy;
  return (
    <View testID={testID} style={[st.notice, { backgroundColor: bg }, tone !== 'coast' && { borderLeftWidth: 4, borderLeftColor: C.pink }]} accessibilityRole="text">
      <Ionicons name={icon} size={20} color={fg} style={{ marginTop: 1 }} />
      <View style={{ flex: 1, gap: 6 }}>
        {text ? <Text style={[F.small, { color: fg }]}>{text}</Text> : null}
        {children}
      </View>
    </View>
  );
}

export function Empty({ icon, title, text, action }: { icon: IconName; title: string; text: string; action?: React.ReactNode }) {
  return (
    <View style={st.empty}>
      <View style={st.emptyIcon}>
        <Ionicons name={icon} size={30} color={C.navy} />
      </View>
      <Text style={[F.h3, { textAlign: 'center' }]}>{title}</Text>
      <Text style={[F.small, { textAlign: 'center', maxWidth: 360 }]}>{text}</Text>
      {action}
    </View>
  );
}

/** Bildschirmfüllendes Blatt (auf iPad als Formular-Blatt). */
/** Scrollen des umgebenden Fensters während eines Zieh-Vorgangs sperren (z. B. Schritte verschieben) */
export const ScrollLock = createContext<(locked: boolean) => void>(() => undefined);

/** native Plattformen: Bereiche eines Blatts gezielt in den Blick holen (z. B. offene Angaben im Import) */
export const sheetScroller: { current?: (node: unknown) => void } = {};

export function Sheet({
  visible,
  title,
  onClose,
  children,
  footer,
  testID,
  scrollKey,
}: {
  visible: boolean;
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  footer?: React.ReactNode;
  testID?: string;
  /** Wechselt der Wert (z. B. nächster Schritt), springt die Ansicht an den Anfang */
  scrollKey?: string;
}) {
  const insets = useSafeAreaInsets();
  const [scrollLocked, setScrollLocked] = useState(false);
  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  useEffect(() => {
    if (scrollKey !== undefined) scrollRef.current?.scrollTo({ y: 0, animated: false });
  }, [scrollKey]);
  useEffect(() => {
    sheetScroller.current = (node) => {
      const sv = scrollRef.current as unknown as { getInnerViewNode?: () => unknown; scrollTo: (o: object) => void } | null;
      const n = node as { measureLayout?: (rel: unknown, ok: (x: number, y: number) => void, fail: () => void) => void };
      if (!sv || !n?.measureLayout) return;
      n.measureLayout(sv.getInnerViewNode?.() ?? sv, (_x, y) => sv.scrollTo({ y: Math.max(0, y - 96), animated: true }), () => undefined);
    };
    return () => {
      sheetScroller.current = undefined;
    };
  }, []);
  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle={Platform.OS === 'ios' ? 'pageSheet' : 'fullScreen'}
      onRequestClose={onClose}
      transparent={Platform.OS === 'web'}
    >
      <View style={[st.sheetWrap, Platform.OS === 'web' && st.sheetWeb]}>
        <View testID={testID} style={[st.sheet, Platform.OS === 'web' && st.sheetWebInner, { paddingTop: Platform.OS === 'android' ? insets.top : 0 }]}>
          <View style={st.sheetHead}>
            <Text style={[F.h2, { flex: 1 }]} accessibilityRole="header" numberOfLines={2}>
              {title}
            </Text>
            <IconButton testID="sheet-close" icon="close" label="Schließen" onPress={onClose} bg={C.coast} />
          </View>
          <ScrollView ref={scrollRef} contentContainerStyle={{ padding: S.lg, gap: S.lg, paddingBottom: 40 }} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets keyboardDismissMode="interactive" scrollEnabled={!scrollLocked}>
            <ScrollLock.Provider value={setScrollLocked}>{children}</ScrollLock.Provider>
          </ScrollView>
          {footer ? <View style={[st.sheetFoot, { paddingBottom: Math.max(insets.bottom, 12) }]}>{footer}</View> : null}
        </View>
      </View>
    </Modal>
  );
}

export function Row({ children, style, gap = S.sm, testID }: { children: React.ReactNode; style?: StyleProp<ViewStyle>; gap?: number; testID?: string }) {
  return (
    <View testID={testID} style={[{ flexDirection: 'row', alignItems: 'center', gap, flexWrap: 'wrap' }, style]}>
      {children}
    </View>
  );
}

export const st = StyleSheet.create({
  btn: {
    minHeight: 48,
    paddingHorizontal: 18,
    borderRadius: R.pill,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  btnSmall: { minHeight: 44, paddingHorizontal: 14 },
  btnBig: { minHeight: 56, borderRadius: 16, alignSelf: 'stretch' },
  btnText: { fontSize: 16, fontFamily: FONT[700] },
  iconBtn: { width: 44, height: 44, borderRadius: R.pill, alignItems: 'center', justifyContent: 'center' },
  chip: {
    minHeight: 40,
    paddingHorizontal: 14,
    borderRadius: R.pill,
    backgroundColor: C.card,
    borderWidth: 1.5,
    borderColor: C.line,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  chipText: { fontSize: 15, fontFamily: FONT[600], color: C.navy },
  tag: { paddingHorizontal: 9, paddingVertical: 3, borderRadius: R.pill },
  tagText: { fontSize: 13, fontFamily: FONT[700] },
  card: { backgroundColor: C.card, borderRadius: R.lg, padding: S.lg, gap: S.md, borderWidth: 1, borderColor: '#F1E8E3', ...shadow },
  sectionRow: { flexDirection: 'row', alignItems: 'flex-end', gap: S.md },
  meterHead: { flexDirection: 'row', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' },
  meterTrack: { height: 10, borderRadius: R.pill, backgroundColor: C.sandDeep, overflow: 'hidden' },
  meterFill: { height: '100%', borderRadius: R.pill },
  input: {
    minHeight: 48,
    borderRadius: R.md,
    borderWidth: 1.5,
    borderColor: C.line,
    backgroundColor: C.white,
    paddingHorizontal: 14,
    fontSize: 16,
    fontFamily: FONT[400],
    color: C.navy,
  },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  segment: { flexDirection: 'row', backgroundColor: C.coast, borderRadius: R.pill, padding: 4, gap: 4 },
  segItem: { flex: 1, minHeight: 40, borderRadius: R.pill, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 10 },
  notice: { flexDirection: 'row', gap: 10, padding: S.md, borderRadius: R.md },
  empty: { alignItems: 'center', gap: S.md, padding: S.xxl },
  emptyIcon: { width: 64, height: 64, borderRadius: 32, backgroundColor: C.coast, alignItems: 'center', justifyContent: 'center' },
  sheetWrap: { flex: 1, backgroundColor: C.sand },
  sheetWeb: { backgroundColor: 'rgba(33,70,105,0.38)', alignItems: 'center', justifyContent: 'flex-end' },
  sheetWebInner: { width: '100%', maxWidth: 720, height: '94%', borderTopLeftRadius: 24, borderTopRightRadius: 24, overflow: 'hidden' },
  sheet: { flex: 1, backgroundColor: C.sand },
  sheetHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: S.md,
    paddingHorizontal: S.lg,
    paddingVertical: S.md,
    borderBottomWidth: 1,
    borderBottomColor: C.line,
    backgroundColor: C.card,
  },
  sheetFoot: {
    paddingHorizontal: S.lg,
    paddingTop: S.md,
    borderTopWidth: 1,
    borderTopColor: C.line,
    backgroundColor: C.card,
    flexDirection: 'row',
    gap: S.sm,
    flexWrap: 'wrap',
  },
});
