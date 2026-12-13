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
import { BatchSheet, EntrySheet, PickerSheet } from './sheets/PlanSheets';
import { RecipeEditor } from './sheets/RecipeEditor';
import { C, F, R, S } from './theme';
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
          <Text style={[F.body, { fontWeight: '700' }]}>Zurück</Text>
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
        <Ionicons name="checkmark-circle" size={18} color={C.pinkSoft} />
        <Text style={[F.small, { color: C.white, fontWeight: '700' }]} testID="toast">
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
    <View accessibilityRole="tablist" style={{ flexDirection: 'row', backgroundColor: C.card, borderTopWidth: 1, borderTopColor: C.line, paddingBottom: Math.max(insets.bottom, 6), paddingTop: 6 }}>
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
            style={{ flex: 1, alignItems: 'center', gap: 2, minHeight: 48, justifyContent: 'center' }}
          >
            <View style={{ paddingHorizontal: 16, paddingVertical: 4, borderRadius: R.pill, backgroundColor: on ? C.coast : 'transparent' }}>
              <Ionicons name={on ? t.iconOn : t.icon} size={24} color={on ? C.navy : C.muted} />
            </View>
            <Text style={[F.tiny, { color: on ? C.navy : C.muted, fontWeight: on ? '800' : '600' }]}>{t.label}</Text>
          </Pressable>
        );
      })}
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
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48, paddingHorizontal: 14, borderRadius: R.md, backgroundColor: on ? C.navy : pressed ? C.coastStrong : 'transparent' })}
    >
      <Ionicons name={icon} size={22} color={on ? C.white : C.navy} />
      <Text style={[F.body, { fontWeight: '700', color: on ? C.white : C.navy }]}>{label}</Text>
    </Pressable>
  );
  return (
    <View style={{ width: 250, backgroundColor: C.coast, paddingTop: insets.top + S.lg, paddingBottom: insets.bottom + S.lg, paddingHorizontal: S.md, gap: S.xs }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 8, marginBottom: S.lg }}>
        <View style={{ width: 36, height: 36, borderRadius: 12, backgroundColor: C.pink, alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name="nutrition" size={20} color={C.white} />
        </View>
        <Text style={[F.h2, { fontSize: 22 }]}>Prepmeup</Text>
      </View>
      {TABS.map((t) => item(t.id, t.label, tab === t.id ? t.iconOn : t.icon, () => { useUi.setState((s) => ({ stacks: { ...s.stacks, [t.id]: [] } })); ui.setTab(t.id); }, tab === t.id, `tab-${t.id}`))}
      <View style={{ height: 1, backgroundColor: C.coastStrong, marginVertical: S.md }} />
      <Text style={[F.tiny, { paddingHorizontal: 8, fontWeight: '700', color: C.navy }]}>Schnellaktionen</Text>
      {item(null, 'Mahlzeit hinzufügen', 'add-circle-outline', () => { ui.setTab('woche'); ui.open({ type: 'picker', day: ui.day, slot: 'lunch', mode: 'add' }); })}
      {item(null, 'Rezept importieren', 'logo-instagram', () => ui.open({ type: 'import' }))}
      {item(null, 'Einkaufsliste öffnen', 'cart-outline', () => ui.setTab('einkauf'))}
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
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: C.sand }}>
        <Text style={F.title}>Prepmeup</Text>
        <Text style={F.small}>Lade deine Daten …</Text>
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
