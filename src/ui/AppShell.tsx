import { Ionicons } from '@expo/vector-icons';
import * as Linking from 'expo-linking';
import React, { useEffect } from 'react';
import { AppState, BackHandler, Pressable, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { weekStartOf } from '../domain/dates';
import { currentWeekStart, useStore } from '../store/store';
import { IconName } from './components';
import { useLayout } from './hooks';
import { ProfileScreen } from './screens/ProfileScreen';
import { RecipeDetail, RecipesScreen } from './screens/RecipesScreen';
import { ShoppingScreen } from './screens/ShoppingScreen';
import { WeekScreen } from './screens/WeekScreen';
import { ImportSheet, ShareSheet } from './sheets/ImportSheet';
import { PrintSheet } from './sheets/PrintSheet';
import { BatchSheet, EntrySheet, PickerSheet } from './sheets/PlanSheets';
import { RecipeEditor } from './sheets/RecipeEditor';
import { C, F, R, S, FONT } from './theme';
import { Tab, useUi } from './uiStore';

const TABS: { id: Tab; label: string; icon: IconName; iconOn: IconName }[] = [
  { id: 'woche', label: 'Woche', icon: 'calendar-outline', iconOn: 'calendar' },
  { id: 'rezepte', label: 'Rezepte', icon: 'book-outline', iconOn: 'book' },
  { id: 'einkauf', label: 'Einkauf', icon: 'cart-outline', iconOn: 'cart' },
  { id: 'profil', label: 'Profil', icon: 'person-circle-outline', iconOn: 'person-circle' },
];

/** Erkennt Deep-Links wie prepmeup://import?url=… oder geteilten Text mit Instagram-Link. */
export function importTextFromUrl(url: string | null): string | undefined {
  if (!url) return undefined;
  try {
    const parsed = Linking.parse(url);
    const q = parsed.queryParams ?? {};
    const val = (q.url ?? q.text) as string | string[] | undefined;
    const text = Array.isArray(val) ? val[0] : val;
    if ((parsed.hostname === 'import' || parsed.path === 'import') && text) return text;
  } catch {
    /* ignorieren */
  }
  return /instagram\.com|instagr\.am/.test(url) ? url : undefined;
}

function useAppLifecycle() {
  const hydrated = useStore((s) => s.hydrated);
  const ensureWeek = useStore((s) => s.ensureWeek);
  const url = Linking.useURL();

  // Neuer Wochenvorschlag spätestens beim ersten Öffnen in einer neuen Woche
  useEffect(() => {
    if (!hydrated) return;
    const sync = () => {
      const cur = currentWeekStart();
      ensureWeek(cur);
      const ui = useUi.getState();
      if (ui.week < cur) ui.setWeek(cur);
    };
    sync();
    const sub = AppState.addEventListener('change', (st) => st === 'active' && sync());
    return () => sub.remove();
  }, [hydrated, ensureWeek]);

  // Teilen/Deep-Link → Import
  useEffect(() => {
    if (!hydrated) return;
    const text = importTextFromUrl(url);
    if (text) useUi.getState().open({ type: 'import', initialText: text });
  }, [url, hydrated]);

  // Android: Zurück-Taste
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => useUi.getState().pop());
    return () => sub.remove();
  }, []);
}

function Sheets() {
  const sheet = useUi((s) => s.sheet);
  if (!sheet) return null;
  switch (sheet.type) {
    case 'picker':
      return <PickerSheet key={JSON.stringify(sheet)} s={sheet} />;
    case 'entry':
      return <EntrySheet key={sheet.entryId} s={sheet} />;
    case 'batch':
      return <BatchSheet key={sheet.batchId ?? sheet.recipeId ?? 'new'} s={sheet} />;
    case 'editor':
      return <RecipeEditor key={sheet.recipeId ?? 'new'} s={sheet} />;
    case 'import':
      return <ImportSheet key={sheet.initialText ?? 'import'} s={sheet} />;
    case 'share':
      return <ShareSheet s={sheet} />;
    case 'print':
      return <PrintSheet />;
  }
}

function TabRoot({ tab }: { tab: Tab }) {
  switch (tab) {
    case 'woche':
      return <WeekScreen />;
    case 'rezepte':
      return <RecipesScreen />;
    case 'einkauf':
      return <ShoppingScreen />;
    case 'profil':
      return <ProfileScreen />;
  }
}

function Content() {
  const tab = useUi((s) => s.tab);
  const stack = useUi((s) => s.stacks[s.tab]);
  const pop = useUi((s) => s.pop);
  const top = stack[stack.length - 1];
  if (!top) return <TabRoot tab={tab} />;
  return (
    <View style={{ flex: 1 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: S.sm, minHeight: 52, borderBottomWidth: 1, borderBottomColor: C.line, backgroundColor: C.sand }}>
        <Pressable testID="back" accessibilityRole="button" accessibilityLabel="Zurück" onPress={pop} style={{ flexDirection: 'row', alignItems: 'center', minHeight: 44, paddingHorizontal: 8, gap: 2 }}>
          <Ionicons name="chevron-back" size={24} color={C.navy} />
          <Text style={[F.body, { fontFamily: FONT[700] }]}>Zurück</Text>
        </Pressable>
      </View>
      <RecipeDetail key={top.id + (top.servings ?? '')} id={top.id} initialServings={top.servings} />
    </View>
  );
}

function Toast() {
  const toast = useUi((s) => s.toast);
  const insets = useSafeAreaInsets();
  const { tablet } = useLayout();
  if (!toast) return null;
  return (
    <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, bottom: (tablet ? 24 : 84) + insets.bottom, alignItems: 'center' }}>
      <View accessibilityLiveRegion="polite" accessibilityRole="alert" style={{ backgroundColor: C.navy, paddingHorizontal: 18, paddingVertical: 12, borderRadius: R.pill, maxWidth: 520, flexDirection: 'row', gap: 8, alignItems: 'center' }}>
        <Ionicons name="checkmark-circle" size={18} color={C.pink} />
        <Text style={[F.small, { color: C.white, fontFamily: FONT[700] }]} testID="toast">
          {toast}
        </Text>
      </View>
    </View>
  );
}

function TabBar() {
  const tab = useUi((s) => s.tab);
  const setTab = useUi((s) => s.setTab);
  const insets = useSafeAreaInsets();
  return (
    <View accessibilityRole="tablist" style={{ flexDirection: 'row', backgroundColor: C.navy, paddingBottom: Math.max(insets.bottom, 8), paddingTop: 8, paddingHorizontal: 6 }}>
      {TABS.map((t) => {
        const on = t.id === tab;
        return (
          <Pressable
            key={t.id}
            testID={`tab-${t.id}`}
            accessibilityRole="tab"
            aria-selected={on}
            accessibilityLabel={t.label}
            onPress={() => {
              if (on) useUi.setState((s) => ({ stacks: { ...s.stacks, [t.id]: [] } }));
              setTab(t.id);
            }}
            style={{ flex: 1, alignItems: 'center', gap: 3, minHeight: 52, justifyContent: 'center' }}
          >
            <View style={{ paddingHorizontal: 18, paddingVertical: 5, borderRadius: R.pill, backgroundColor: on ? C.pink : 'transparent' }}>
              <Ionicons name={on ? t.iconOn : t.icon} size={23} color={on ? C.ink : NAV_MUTED} />
            </View>
            <Text style={[F.tiny, { color: on ? C.white : NAV_MUTED, fontFamily: on ? FONT[800] : FONT[600] }]}>{t.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** helle Schrift auf Harbor Navy für inaktive Navigation (Kontrast 6,4 : 1) */
const NAV_MUTED = '#C9D4E0';

/** Wortmarke: „Prepmeup“ in Weiß auf Navy mit Candy-Pink-Punkt */
export function Logo({ size = 24, onDark = true }: { size?: number; onDark?: boolean }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }} accessibilityRole="header" accessibilityLabel="Prepmeup">
      <View style={{ width: size * 1.5, height: size * 1.5, borderRadius: size * 0.5, backgroundColor: C.pink, alignItems: 'center', justifyContent: 'center' }}>
        <Text style={{ fontFamily: FONT[800], fontSize: size * 0.95, color: C.ink, marginTop: -size * 0.06 }}>p</Text>
      </View>
      <Text style={{ fontFamily: FONT[800], fontSize: size, letterSpacing: -0.6, color: onDark ? C.white : C.navy }}>
        Prepmeup<Text style={{ color: C.pink }}>.</Text>
      </Text>
    </View>
  );
}

function Sidebar() {
  const tab = useUi((s) => s.tab);
  const ui = useUi();
  const insets = useSafeAreaInsets();
  const item = (id: Tab | null, label: string, icon: IconName, onPress: () => void, on = false, testID?: string) => (
    <Pressable
      key={label}
      testID={testID}
      accessibilityRole={id ? 'tab' : 'button'}
      aria-selected={id ? on : undefined}
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 50, paddingHorizontal: 14, borderRadius: R.pill, backgroundColor: on ? C.pink : pressed ? C.navySoft : 'transparent' })}
    >
      <Ionicons name={icon} size={22} color={on ? C.ink : C.white} />
      <Text style={[F.body, { fontFamily: FONT[700], color: on ? C.ink : C.white }]}>{label}</Text>
    </Pressable>
  );
  return (
    <View style={{ width: 260, backgroundColor: C.navy, paddingTop: insets.top + S.xl, paddingBottom: insets.bottom + S.lg, paddingHorizontal: S.md, gap: S.xs }}>
      <View style={{ paddingHorizontal: 8, marginBottom: S.xl }}>
        <Logo size={22} />
        <Text style={[F.tiny, { color: NAV_MUTED, marginTop: 6 }]}>Meal Prep · Protein · Balance</Text>
      </View>
      {TABS.map((t) => item(t.id, t.label, tab === t.id ? t.iconOn : t.icon, () => { useUi.setState((s) => ({ stacks: { ...s.stacks, [t.id]: [] } })); ui.setTab(t.id); }, tab === t.id, `tab-${t.id}`))}
      <View style={{ height: 1, backgroundColor: C.navySoft, marginVertical: S.md }} />
      <Text style={[F.eyebrow, { paddingHorizontal: 8, color: NAV_MUTED }]}>Schnellaktionen</Text>
      {item(null, 'Mahlzeit hinzufügen', 'add-circle-outline', () => { ui.setTab('woche'); ui.open({ type: 'picker', day: ui.day, slot: 'lunch', mode: 'add' }); })}
      {item(null, 'Rezept importieren', 'logo-instagram', () => ui.open({ type: 'import' }))}
      {item(null, 'Einkaufsliste öffnen', 'cart-outline', () => ui.setTab('einkauf'))}
      {item(null, 'Drucken (A4)', 'print-outline', () => ui.open({ type: 'print' }))}
    </View>
  );
}

export function AppShell() {
  useAppLifecycle();
  const hydrated = useStore((s) => s.hydrated);
  const { tablet } = useLayout();
  const insets = useSafeAreaInsets();
  if (!hydrated) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: C.navy, gap: 10 }}>
        <Logo size={30} />
        <Text style={[F.small, { color: NAV_MUTED }]}>Lade deine Daten …</Text>
      </View>
    );
  }
  if (tablet) {
    return (
      <View style={{ flex: 1, flexDirection: 'row', backgroundColor: C.sand }}>
        <Sidebar />
        <View style={{ flex: 1, paddingTop: insets.top, paddingRight: insets.right }}>
          <Content />
        </View>
        <Sheets />
        <Toast />
      </View>
    );
  }
  return (
    <View style={{ flex: 1, backgroundColor: C.sand, paddingTop: insets.top }}>
      <View style={{ flex: 1, paddingLeft: insets.left, paddingRight: insets.right }}>
        <Content />
      </View>
      <TabBar />
      <Sheets />
      <Toast />
    </View>
  );
}

export { weekStartOf };
