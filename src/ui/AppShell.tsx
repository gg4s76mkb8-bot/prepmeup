import { CookMode } from './CookMode';
import { Ionicons } from '@expo/vector-icons';
import { ShopChoiceSheet } from './sheets/ShopChoiceSheet';
import { PlanRecipeSheet } from './sheets/PlanRecipeSheet';
import * as Linking from 'expo-linking';
import React, { useEffect, useState } from 'react';
import { AppState, BackHandler, Modal, Pressable, Text, View } from 'react-native';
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
import { Route, Tab, useUi } from './uiStore';
import { useFamily } from '../store/family';
import { useSession } from '../sync/session';
import { AuthScreen, ConsentScreen, VerifyScreen } from './screens/AuthScreen';
import { ProfileWizard } from './screens/Onboarding';
import { TodayScreen } from './screens/TodayScreen';
import { CalendarScreen, PrepScreen } from './screens/CalendarScreen';
import { HelpScreen, PlanningScreen } from './screens/ProfileExtras';
import { EventSheet, EventsScreen } from './screens/EventsScreen';
import { SportScreen, SportSheet } from './screens/SportScreen';
import { ChildSheet, FamilyScreen, InviteSheet, LunchboxSheet, MemberSheet } from './screens/FamilyScreen';
import { DeleteAccountSheet, PrivacyScreen } from './screens/PrivacyScreen';
import { GeneratorSheet } from './sheets/GeneratorSheet';
import { AdaptSheet } from './sheets/AdaptSheet';
import { Logo } from './Logo';
import { AboutScreen, BRAND_CLAIM, Claim, WelcomeScreen } from './brand';
export { Logo };

const ALL_TABS: { id: Tab; label: string; icon: IconName; iconOn: IconName }[] = [
  { id: 'heute', label: 'Heute', icon: 'sunny-outline', iconOn: 'sunny' },
  { id: 'woche', label: 'Woche', icon: 'calendar-outline', iconOn: 'calendar' },
  { id: 'rezepte', label: 'Rezepte', icon: 'book-outline', iconOn: 'book' },
  { id: 'einkauf', label: 'Einkauf', icon: 'cart-outline', iconOn: 'cart' },
  { id: 'familie', label: 'Familie', icon: 'people-outline', iconOn: 'people' },
  { id: 'profil', label: 'Profil', icon: 'person-circle-outline', iconOn: 'person-circle' },
];
/** Der Bereich „Familie“ erscheint nur, wenn eine Familie aktiv ist (keine Familienfunktionen für Einzelpersonen). */
function useTabs() {
  const active = useFamily((s) => !!s.meta);
  return ALL_TABS.filter((t) => t.id !== 'familie' || active);
}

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
      return <ImportSheet key={(sheet.initialText ?? 'import') + (sheet.start ?? '')} s={sheet} />;
    case 'share':
      return <ShareSheet s={sheet} />;
    case 'print':
      return <PrintSheet />;
    case 'event':
      return <EventSheet key={sheet.eventId ?? 'new'} s={sheet} />;
    case 'sport':
      return <SportSheet key={sheet.sessionId ?? 'new'} s={sheet} />;
    case 'child':
      return <ChildSheet key={sheet.memberId ?? 'new'} s={sheet} />;
    case 'invite':
      return <InviteSheet />;
    case 'member':
      return <MemberSheet s={sheet} />;
    case 'generator':
      return <GeneratorSheet s={sheet} />;
    case 'adapt':
      return <AdaptSheet key={sheet.recipeId} s={sheet} />;
    case 'lunchbox':
      return <LunchboxSheet key={sheet.memberId} s={sheet} />;
    case 'deleteAccount':
      return <DeleteAccountSheet />;
    case 'shopChoice':
      return <ShopChoiceSheet key={sheet.mode + (sheet.mode === 'plan' ? sheet.entry.id : sheet.mode === 'edit' ? sheet.entryId : sheet.mode === 'recipe' ? sheet.recipeId + (sheet.itemId ?? '') : sheet.week)} s={sheet} />;
    case 'planRecipe':
      return <PlanRecipeSheet key={sheet.recipeId} s={sheet} />;
    case 'profileEdit':
      return (
        <Modal visible animationType="slide" onRequestClose={() => useUi.getState().close()}>
          <ProfileWizard mode="edit" onDone={() => useUi.getState().close()} />
        </Modal>
      );
  }
}

function TabRoot({ tab }: { tab: Tab }) {
  switch (tab) {
    case 'heute':
      return <TodayScreen />;
    case 'familie':
      return <FamilyScreen />;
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

function RouteView({ route }: { route: Route }) {
  switch (route.name) {
    case 'recipe':
      return <RecipeDetail key={route.id + (route.servings ?? '')} id={route.id} initialServings={route.servings} />;
    case 'calendar':
      return <CalendarScreen />;
    case 'events':
      return <EventsScreen />;
    case 'sport':
      return <SportScreen />;
    case 'prep':
      return <PrepScreen />;
    case 'privacy':
      return <PrivacyScreen />;
    case 'about':
      return <AboutScreen />;
    case 'planning':
      return <PlanningScreen />;
    case 'help':
      return <HelpScreen />;
    case 'family':
      return <FamilyScreen />;
  }
}

function Content() {
  const tab = useUi((s) => s.tab);
  const stack = useUi((s) => s.stacks[s.tab]);
  const pop = useUi((s) => s.pop);
  const top = stack[stack.length - 1];
  if (!top) return <TabRoot tab={tab} />;
  // Rezeptdetail im Rezeptbuch: zurück zur Übersicht (Suche, Filter und Scrollposition bleiben erhalten)
  const backLabel = tab === 'rezepte' && top.name === 'recipe' && stack.length === 1 ? 'Zurück zu Rezepten' : 'Zurück';
  return (
    <View style={{ flex: 1 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: S.sm, minHeight: 52, borderBottomWidth: 1, borderBottomColor: C.line, backgroundColor: C.sand }}>
        <Pressable testID="back" accessibilityRole="button" accessibilityLabel={backLabel} onPress={pop} style={{ flexDirection: 'row', alignItems: 'center', minHeight: 44, paddingHorizontal: 8, gap: 2 }}>
          <Ionicons name="chevron-back" size={24} color={C.navy} />
          <Text style={[F.body, { fontFamily: FONT[700] }]}>{backLabel}</Text>
        </Pressable>
      </View>
      <RouteView route={top} />
    </View>
  );
}

function Toast({ above }: { above?: number }) {
  const toast = useUi((s) => s.toast);
  const action = useUi((s) => s.toastAction);
  const insets = useSafeAreaInsets();
  const { tablet } = useLayout();
  if (!toast) return null;
  return (
    <View pointerEvents="box-none" style={{ position: 'absolute', left: 0, right: 0, bottom: (above ?? (tablet ? 24 : 84)) + insets.bottom, alignItems: 'center' }}>
      <View accessibilityLiveRegion="polite" accessibilityRole="alert" pointerEvents={action ? 'auto' : 'none'} style={{ backgroundColor: C.navy, paddingLeft: 18, paddingRight: action ? 8 : 18, paddingVertical: action ? 6 : 12, borderRadius: R.pill, maxWidth: 520, flexDirection: 'row', gap: 8, alignItems: 'center' }}>
        <Ionicons name={action ? 'trash-outline' : 'checkmark-circle'} size={18} color={C.pink} />
        <Text style={[F.small, { color: C.white, fontFamily: FONT[700] }]} testID="toast">
          {toast}
        </Text>
        {action && <Text style={[F.small, { color: C.white }]}>·</Text>}
        {action && (
          <Pressable
            testID="toast-action"
            accessibilityRole="button"
            onPress={() => {
              useUi.setState({ toast: undefined, toastAction: undefined });
              action.run();
            }}
            style={({ pressed }) => [{ minHeight: 36, paddingHorizontal: 12, borderRadius: R.pill, justifyContent: 'center' }, pressed && { opacity: 0.7 }]}
          >
            <Text style={[F.small, { color: C.pink, fontFamily: FONT[800], textDecorationLine: 'underline' }]}>{action.label}</Text>
          </Pressable>
        )}
      </View>
    </View>
  );
}

function TabBar() {
  const tab = useUi((s) => s.tab);
  const setTab = useUi((s) => s.setTab);
  const insets = useSafeAreaInsets();
  const TABS = useTabs();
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
            <View style={{ paddingHorizontal: TABS.length > 5 ? 10 : 18, paddingVertical: 5, borderRadius: R.pill, backgroundColor: on ? C.pink : 'transparent' }}>
              <Ionicons name={on ? t.iconOn : t.icon} size={23} color={on ? C.ink : NAV_MUTED} />
            </View>
            <Text numberOfLines={1} style={[F.tiny, { fontSize: TABS.length > 5 ? 11 : 13, color: on ? C.white : NAV_MUTED, fontFamily: on ? FONT[800] : FONT[600] }]}>{t.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** helle Schrift auf Harbor Navy für inaktive Navigation (Kontrast 6,4 : 1) */
const NAV_MUTED = '#C9D4E0';

function Sidebar() {
  const tab = useUi((s) => s.tab);
  const ui = useUi();
  const insets = useSafeAreaInsets();
  const TABS = useTabs();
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
        <Text style={[F.tiny, { color: NAV_MUTED, marginTop: 6 }]}>{BRAND_CLAIM}</Text>
      </View>
      {TABS.map((t) => item(t.id, t.label, tab === t.id ? t.iconOn : t.icon, () => { useUi.setState((s) => ({ stacks: { ...s.stacks, [t.id]: [] } })); ui.setTab(t.id); }, tab === t.id, `tab-${t.id}`))}
      <View style={{ height: 1, backgroundColor: C.navySoft, marginVertical: S.md }} />
      <Text style={[F.eyebrow, { paddingHorizontal: 8, color: NAV_MUTED }]}>Schnellaktionen</Text>
      {item(null, 'Mahlzeit hinzufügen', 'add-circle-outline', () => { ui.setTab('woche'); ui.open({ type: 'picker', day: ui.day, slot: 'lunch', mode: 'add' }); })}
      {item(null, 'Rezept importieren', 'link-outline', () => ui.open({ type: 'import' }))}
      {item(null, 'Rezepte erzeugen', 'sparkles-outline', () => ui.open({ type: 'generator' }))}
      {item(null, 'Kalender', 'calendar-number-outline', () => { ui.setTab('heute'); ui.push({ name: 'calendar' }); })}
      {item(null, 'Einkaufsliste öffnen', 'cart-outline', () => ui.setTab('einkauf'))}
      {item(null, 'Drucken (A4)', 'print-outline', () => ui.open({ type: 'print' }))}
    </View>
  );
}

export function AppShell() {
  useAppLifecycle();
  const hydrated = useStore((s) => s.hydrated);
  const onboarded = useStore((s) => s.profile.onboarded);
  const mode = useSession((s) => s.mode);
  const consented = useStore((s) => !!s.consents.privacy);
  const [welcomed, setWelcomed] = useState(false);
  const cooking = useUi((s) => !!s.cook);
  const { tablet } = useLayout();
  const insets = useSafeAreaInsets();
  if (mode === 'signedOut') return <AuthScreen />;
  if (mode === 'unverified') return <VerifyScreen />;
  if (!hydrated || mode === 'checking' || mode === 'loading') {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: C.sand, gap: 14 }}>
        <Logo variant="stacked" size={46} onDark={false} />
        <Claim variant="inline" sub={false} />
        <Text style={F.small}>{mode === 'loading' ? 'Synchronisiere dein Konto …' : 'Lade deine Daten …'}</Text>
      </View>
    );
  }
  // angemeldet ohne Einwilligung (z. B. Konto von der Inhaberin/dem Inhaber angelegt): einmalig nachholen
  if (mode === 'ready' && !consented) return <ConsentScreen />;
  if (!onboarded && !welcomed) return <WelcomeScreen onStart={() => setWelcomed(true)} />;
  if (!onboarded) return <ProfileWizard mode="onboarding" onDone={() => useUi.getState().setTab('heute')} />;
  // Kochmodus: Vollbild ohne Navigation und ohne Tab-Leiste
  if (cooking) {
    return (
      <View style={{ flex: 1, backgroundColor: C.sand }}>
        <CookMode />
        {/* über den festen Zurück/Weiter-Buttons */}
        <Toast above={104} />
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
