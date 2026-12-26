/**
 * Auswahlrädchen (Wheel Picker) im Stil der iOS-Datumsauswahl – für Geburtsdatum, Größe,
 * Gewicht und Wunschgewicht. Vertikal scrollbar, rastet ein, hebt den mittleren Wert hervor,
 * blendet die Nachbarwerte dezent aus und gibt (wo verfügbar) ein leichtes haptisches Feedback.
 * Bedienung ohne Tastatur; barrierearm über „adjustable“ (Wischen hoch/runter mit VoiceOver/TalkBack)
 * und Pfeiltasten im Browser.
 */
import * as Haptics from 'expo-haptics';
import React, { useEffect, useMemo, useRef } from 'react';
import { Animated, NativeScrollEvent, NativeSyntheticEvent, Platform, Pressable, Text, View } from 'react-native';
import { C, F, FONT, R, S } from './theme';

export interface WheelItem<T> {
  value: T;
  label: string;
}

const ITEM_H = 40;
/** große Rädchen in Karten (Onboarding, Profil): mehr Luft, größere Zahlen */
export const ITEM_H_LG = 54;
const VISIBLE = 5;
const web = Platform.OS === 'web';

const tick = () => {
  if (!web) Haptics.selectionAsync().catch(() => undefined);
};

export function Wheel<T extends string | number>({
  items,
  value,
  onChange,
  width = 72,
  testID,
  label,
  align = 'center',
  fontSize,
  size = 'md',
}: {
  items: WheelItem<T>[];
  value: T;
  onChange: (v: T) => void;
  width?: number | '100%';
  /** kleinere Schrift für lange Texte (z. B. Zutatenalternativen) */
  fontSize?: number;
  testID?: string;
  /** Name für Screenreader, z. B. „Größe in Zentimetern“ */
  label: string;
  align?: 'center' | 'right' | 'left';
  /** `lg`: große Darstellung wie in der Designvorlage (gewählter Wert groß) */
  size?: 'md' | 'lg';
}) {
  const lg = size === 'lg';
  const H = lg ? ITEM_H_LG : ITEM_H;
  const fs = fontSize ?? (lg ? 30 : 20);
  const index = Math.max(0, items.findIndex((i) => i.value === value));
  const ref = useRef<{ scrollTo: (o: { y: number; animated?: boolean }) => void } | null>(null);
  const y = useRef(new Animated.Value(index * H)).current;
  const current = useRef(index);
  const settle = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const dragging = useRef(false);
  const pad = (H * (VISIBLE - 1)) / 2;

  // externer Wert (z. B. Tag wird bei Monatswechsel gekürzt) → Rad nachführen
  useEffect(() => {
    if (current.current !== index || !dragging.current) {
      current.current = index;
      const t = setTimeout(() => ref.current?.scrollTo({ y: index * H, animated: false }), 0);
      return () => clearTimeout(t);
    }
    return undefined;
  }, [index]);

  const select = (i: number, snap: boolean) => {
    const k = Math.min(items.length - 1, Math.max(0, i));
    if (k !== current.current) {
      current.current = k;
      tick();
      onChange(items[k].value);
    }
    if (snap) ref.current?.scrollTo({ y: k * H, animated: true });
  };

  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const pos = e.nativeEvent.contentOffset.y;
    select(Math.round(pos / H), false);
    if (web) {
      // Browser: nach dem Scrollen auf den nächsten Wert einrasten
      if (settle.current) clearTimeout(settle.current);
      settle.current = setTimeout(() => {
        dragging.current = false;
        if (Math.abs(pos - Math.round(pos / H) * H) > 0.5) ref.current?.scrollTo({ y: Math.round(pos / H) * H, animated: true });
      }, 140);
    }
  };

  const valueText = items[index]?.label ?? '';
  const step = (d: number) => select(index + d, true);

  return (
    <View
      testID={testID}
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={label}
      accessibilityValue={{ text: valueText }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={(e) => step(e.nativeEvent.actionName === 'increment' ? 1 : -1)}
      // Browser: Pfeiltasten
      {...(web
        ? ({
            focusable: true,
            onKeyDown: (e: { key: string; preventDefault: () => void }) => {
              if (e.key === 'ArrowDown') (e.preventDefault(), step(1));
              if (e.key === 'ArrowUp') (e.preventDefault(), step(-1));
            },
          } as object)
        : {})}
      style={{ width, height: H * VISIBLE }}
      // aktueller Wert für Tests und Screenreader im Browser
      {...{ dataSet: { value: String(value) } }}
    >
      <Animated.ScrollView
        ref={ref as never}
        showsVerticalScrollIndicator={false}
        snapToInterval={H}
        decelerationRate="fast"
        scrollEventThrottle={16}
        nestedScrollEnabled
        contentOffset={{ x: 0, y: index * H }}
        contentContainerStyle={{ paddingVertical: pad }}
        onScrollBeginDrag={() => (dragging.current = true)}
        onMomentumScrollEnd={(e: NativeSyntheticEvent<NativeScrollEvent>) => {
          dragging.current = false;
          select(Math.round(e.nativeEvent.contentOffset.y / H), false);
        }}
        onScroll={Animated.event([{ nativeEvent: { contentOffset: { y } } }], { useNativeDriver: !web, listener: onScroll })}
        {...{ dataSet: { wheel: '1' } }}
      >
        {items.map((it, i) => {
          const range = [(i - 2) * H, (i - 1) * H, i * H, (i + 1) * H, (i + 2) * H];
          const opacity = y.interpolate({ inputRange: range, outputRange: lg ? [0.22, 0.5, 1, 0.5, 0.22] : [0.18, 0.45, 1, 0.45, 0.18], extrapolate: 'clamp' });
          const scale = y.interpolate({ inputRange: range, outputRange: lg ? [0.68, 0.78, 1.15, 0.78, 0.68] : [0.86, 0.93, 1.08, 0.93, 0.86], extrapolate: 'clamp' });
          return (
            <Pressable
              key={String(it.value)}
              testID={testID ? `${testID}-item-${it.value}` : undefined}
              importantForAccessibility="no"
              accessibilityElementsHidden
              onPress={() => select(i, true)}
              style={{ height: H, justifyContent: 'center', paddingHorizontal: 8 }}
            >
              <Animated.Text
                numberOfLines={!lg && String(it.label).length > 30 ? 2 : 1}
                style={[{ fontFamily: FONT[lg ? 600 : 700], fontSize: !lg && String(it.label).length > 30 ? Math.min(fs, 13) : fs, lineHeight: !lg && String(it.label).length > 30 ? 16 : undefined, color: C.navy, textAlign: align, opacity, transform: [{ scale }] }, F.num]}
              >
                {it.label}
              </Animated.Text>
            </Pressable>
          );
        })}
      </Animated.ScrollView>
    </View>
  );
}

/**
 * Rahmen mit Titel, Rädchen nebeneinander und Einheit neben dem gewählten Wert.
 * `card`: weiße Karte mit zentrierter Frage („Wie groß bist du?“), Leinen-Band hinter dem Wert,
 * große Zahlen – wie in der Designvorlage.
 */
export function WheelGroup({ title, children, unit, aside, testID, stretch, card }: { title: string; children: React.ReactNode; unit?: string; aside?: React.ReactNode; testID?: string; stretch?: boolean; card?: boolean }) {
  if (card) {
    return (
      <View testID={testID} style={{ backgroundColor: C.white, borderRadius: 24, paddingVertical: S.lg, paddingHorizontal: S.md, gap: S.sm, alignSelf: 'stretch' }}>
        <Text style={[F.h3, { fontSize: 18, textAlign: 'center' }]} accessibilityRole="header">
          {title}
        </Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center' }}>
          <View pointerEvents="none" style={{ position: 'absolute', left: S.sm, right: S.sm, top: (ITEM_H_LG * (VISIBLE - 1)) / 2, height: ITEM_H_LG, borderRadius: 12, backgroundColor: C.sand }} />
          {children}
          {unit && <Text style={{ fontFamily: FONT[600], fontSize: 24, color: C.navy, marginLeft: 2 }}>{unit}</Text>}
        </View>
        {aside ? <View style={{ alignItems: 'center' }}>{aside}</View> : null}
      </View>
    );
  }
  return (
    <View style={{ gap: 6 }} testID={testID}>
      <Text style={[F.small, { fontFamily: FONT[600], color: C.navy }]}>{title}</Text>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: S.md, flexWrap: 'wrap' }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: C.white, borderRadius: R.lg, borderWidth: 1.5, borderColor: C.line, paddingHorizontal: 6, ...(stretch ? { flex: 1, minWidth: 240 } : null) }}>
          {/* durchgehendes Band hinter dem gewählten Wert */}
          <View pointerEvents="none" style={{ position: 'absolute', left: 6, right: 6, top: (ITEM_H * (VISIBLE - 1)) / 2, height: ITEM_H, borderRadius: R.sm, backgroundColor: C.sand }} />
          {children}
          {unit && <Text style={{ fontFamily: FONT[700], fontSize: 16, color: C.navy, marginLeft: 2, marginRight: 8 }}>{unit}</Text>}
        </View>
        {aside}
      </View>
    </View>
  );
}

const range = (a: number, b: number) => Array.from({ length: b - a + 1 }, (_, i) => a + i);

/** Körpergröße in cm (1-cm-Schritte). */
export function HeightWheel({ value, onChange, child, testID = 'height', title = 'Größe' }: { value: number; onChange: (v: number) => void; child?: boolean; testID?: string; title?: string }) {
  const items = useMemo(() => range(child ? 45 : 100, child ? 200 : 230).map((v) => ({ value: v, label: String(v) })), [child]);
  const v = Math.min(items[items.length - 1].value, Math.max(items[0].value, Math.round(value)));
  return (
    <WheelGroup card title={title} unit="cm" testID={`${testID}-group`}>
      <Wheel size="lg" testID={testID} label="Größe in Zentimetern" items={items} value={v} onChange={onChange} width={104} />
    </WheelGroup>
  );
}

/** Gewicht: ganze Kilogramm + Nachkommastelle (0–9). */
export function WeightWheel({
  value,
  onChange,
  child,
  testID = 'weight',
  title = 'Gewicht',
  aside,
}: {
  value: number;
  onChange: (v: number) => void;
  child?: boolean;
  testID?: string;
  title?: string;
  aside?: React.ReactNode;
}) {
  const min = child ? 2 : 30;
  const max = child ? 150 : 250;
  const kgItems = useMemo(() => range(min, max).map((v) => ({ value: v, label: String(v) })), [min, max]);
  const decItems = useMemo(() => range(0, 9).map((v) => ({ value: v, label: String(v) })), []);
  const clamped = Math.min(max + 0.9, Math.max(min, value));
  const kg = Math.floor(clamped + 1e-6);
  const dec = Math.round((clamped - kg) * 10) % 10;
  const set = (k: number, d: number) => onChange(Math.round((k + d / 10) * 10) / 10);
  return (
    <WheelGroup card title={title} unit="kg" testID={`${testID}-group`} aside={aside}>
      <Wheel size="lg" testID={`${testID}-kg`} label={`${title}, ganze Kilogramm`} items={kgItems} value={kg} onChange={(k) => set(k, dec)} width={96} />
      <Text style={{ fontFamily: FONT[700], fontSize: 30, color: C.navy, marginHorizontal: 4 }}>,</Text>
      <Wheel size="lg" testID={`${testID}-dec`} label={`${title}, Nachkommastelle`} items={decItems} value={dec} onChange={(d) => set(kg, d)} width={64} />
    </WheelGroup>
  );
}

const MONTHS = ['Jan.', 'Feb.', 'März', 'Apr.', 'Mai', 'Juni', 'Juli', 'Aug.', 'Sept.', 'Okt.', 'Nov.', 'Dez.'];
const isoOf = (t: Date) => `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
const daysIn = (y: number, m: number) => new Date(y, m, 0).getDate();

/** Geburtsdatum als drei Rädchen (Tag · Monat · Jahr); Wert als ISO-Datum JJJJ-MM-TT. */
export function DateWheel({
  iso,
  onChange,
  child,
  testID = 'birth',
  title = 'Geburtsdatum',
  aside,
  today = new Date(),
}: {
  iso: string;
  onChange: (iso: string) => void;
  child?: boolean;
  testID?: string;
  title?: string;
  aside?: React.ReactNode;
  today?: Date;
}) {
  const [y, m, d] = iso.split('-').map(Number);
  const thisYear = today.getFullYear();
  // altersgerechte Bereiche: Kinder 0–17 Jahre, Erwachsene bis 110 Jahre
  const years = useMemo(() => range(thisYear - (child ? 18 : 110), thisYear - (child ? 0 : 13)).reverse().map((v) => ({ value: v, label: String(v) })), [thisYear, child]);
  const months = useMemo(() => MONTHS.map((l, i) => ({ value: i + 1, label: l })), []);
  const days = useMemo(() => range(1, daysIn(y, m)).map((v) => ({ value: v, label: String(v) })), [y, m]);
  const emit = (yy: number, mm: number, dd: number) => {
    const day = Math.min(dd, daysIn(yy, mm));
    // nie in der Zukunft
    if (new Date(yy, mm - 1, day) > today) return onChange(isoOf(today));
    onChange(`${yy}-${String(mm).padStart(2, '0')}-${String(day).padStart(2, '0')}`);
  };
  return (
    <WheelGroup card title={title} testID={`${testID}-group`} aside={aside}>
      <Wheel size="lg" fontSize={26} testID={`${testID}-day`} label="Tag" items={days} value={Math.min(d, days.length)} onChange={(v) => emit(y, m, v)} width={66} />
      <Wheel size="lg" fontSize={26} testID={`${testID}-month`} label="Monat" items={months} value={m} onChange={(v) => emit(y, v, d)} width={112} />
      <Wheel size="lg" fontSize={26} testID={`${testID}-year`} label="Jahr" items={years} value={y} onChange={(v) => emit(v, m, d)} width={104} />
    </WheelGroup>
  );
}
