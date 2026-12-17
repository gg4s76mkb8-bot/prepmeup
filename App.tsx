import {
  PlusJakartaSans_400Regular,
  PlusJakartaSans_500Medium,
  PlusJakartaSans_600SemiBold,
  PlusJakartaSans_700Bold,
  PlusJakartaSans_800ExtraBold,
  useFonts,
} from '@expo-google-fonts/plus-jakarta-sans';
import { StatusBar } from 'expo-status-bar';
import React, { useEffect } from 'react';
import { View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AppShell } from './src/ui/AppShell';
import { applyTheme, BRAND } from './src/ui/theme';
import { useStore } from './src/store/store';
import { initSession } from './src/sync/session';
import { startAgeRefresh } from './src/store/ages';

export default function App() {
  const [loaded, error] = useFonts({
    PlusJakartaSans_400Regular,
    PlusJakartaSans_500Medium,
    PlusJakartaSans_600SemiBold,
    PlusJakartaSans_700Bold,
    PlusJakartaSans_800ExtraBold,
  });
  // Designmodus je Konto: Tokens umschalten und die Oberfläche neu zeichnen
  const theme = useStore((s) => s.profile.theme ?? 'candy');
  applyTheme(theme);
  useEffect(() => initSession(), []);
  useEffect(() => startAgeRefresh(), []);
  // Bei einem Ladefehler mit Systemschrift weiterarbeiten
  if (!loaded && !error) return <View style={{ flex: 1, backgroundColor: BRAND.harborNavy }} />;
  return (
    <SafeAreaProvider>
      <StatusBar style="dark" />
      <AppShell key={theme} />
    </SafeAreaProvider>
  );
}
