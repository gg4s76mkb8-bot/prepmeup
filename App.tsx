import {
  PlusJakartaSans_400Regular,
  PlusJakartaSans_500Medium,
  PlusJakartaSans_600SemiBold,
  PlusJakartaSans_700Bold,
  PlusJakartaSans_800ExtraBold,
  useFonts,
} from '@expo-google-fonts/plus-jakarta-sans';
import { StatusBar } from 'expo-status-bar';
import { startWebUpdateCheck } from './src/ui/webUpdate';
import React, { useEffect, useState } from 'react';
import { View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AppShell } from './src/ui/AppShell';
import { applyTheme, BRAND } from './src/ui/theme';
import { useStore } from './src/store/store';
import { initSession, useSession } from './src/sync/session';
import { useDevice } from './src/store/device';
import { startAgeRefresh } from './src/store/ages';
import { syncWebIcons } from './src/ui/webIcons';

export default function App() {
  const [loaded, error] = useFonts({
    PlusJakartaSans_400Regular,
    PlusJakartaSans_500Medium,
    PlusJakartaSans_600SemiBold,
    PlusJakartaSans_700Bold,
    PlusJakartaSans_800ExtraBold,
  });
  // Farbschema: vor dem Login gilt die Geräteauswahl (Start-/Login-Bildschirm), danach das Profil.
  // Tokens umschalten und die Oberfläche neu zeichnen.
  const mode = useSession((s) => s.mode);
  const deviceTheme = useDevice((s) => s.theme);
  const profileTheme = useStore((s) => s.profile.theme);
  const profileActive = mode === 'ready' || mode === 'local';
  const theme = (profileActive ? profileTheme : undefined) ?? deviceTheme;
  applyTheme(theme);
  const [deviceReady, setDeviceReady] = useState(() => useDevice.persist.hasHydrated());
  useEffect(() => {
    if (useDevice.persist.hasHydrated()) setDeviceReady(true);
    return useDevice.persist.onFinishHydration(() => setDeviceReady(true));
  }, []);
  // zuletzt genutztes Profilschema merken – der nächste Login-Bildschirm erscheint darin
  useEffect(() => {
    if (profileActive && profileTheme) useDevice.getState().mirrorTheme(profileTheme);
  }, [profileActive, profileTheme]);
  // Web-App: App-Icon, Apple-Touch-Icon, Favicon und Manifest folgen dem aktiven Farbschema
  useEffect(() => syncWebIcons(theme), [theme]);
  useEffect(() => initSession(), []);
  useEffect(() => startWebUpdateCheck(), []);
  useEffect(() => startAgeRefresh(), []);
  // Bei einem Ladefehler mit Systemschrift weiterarbeiten
  if ((!loaded && !error) || !deviceReady) return <View style={{ flex: 1, backgroundColor: BRAND.harborNavy }} />;
  return (
    <SafeAreaProvider>
      <StatusBar style="dark" />
      <AppShell key={theme} />
    </SafeAreaProvider>
  );
}
