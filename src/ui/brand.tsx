/**
 * Markenclaim von Prepmeup – zentral definiert, damit er überall gleich erscheint.
 * „Less planning. More living.“ – Prepmeup nimmt die Organisation ab und schafft Zeit
 * für Familie, Sport, Freunde und Lebensfreude.
 */
import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button } from './components';
import { Logo } from './Logo';
import { BRAND, C, F, FONT, R, S, THEMES, themeId } from './theme';
import type { ThemeMode } from '../domain/types';
import { chooseStartTheme } from '../sync/session';

const LINEN = '#ECE1DB';
const SHORT: Record<ThemeMode, string> = { candy: 'Candy Pink', harbor: 'Harbor Blue' };

/**
 * Dezenter Farbschema-Umschalter für Willkommens-, Login- und Bestätigungsbildschirm:
 * zwei Segmente mit Palettenvorschau (Soft Linen · Harbor Navy · Akzent). Die Wahl gilt sofort,
 * wird auf dem Gerät gespeichert und nach Login/Registrierung ins Profil übernommen.
 */
export function ThemeSwitch({ testID = 'start-theme', onDark = true }: { testID?: string; onDark?: boolean }) {
  const active = themeId() as ThemeMode;
  const fg = onDark ? C.white : C.navy;
  return (
    <View style={{ alignItems: 'center', gap: 6 }} testID={testID}>
      <Text style={[F.tiny, { color: onDark ? '#C9D4E0' : C.muted, letterSpacing: 0.4 }]}>Farbschema</Text>
      <View
        accessibilityRole="radiogroup"
        accessibilityLabel="Farbschema wählen"
        style={{ flexDirection: 'row', padding: 4, gap: 4, borderRadius: R.pill, backgroundColor: onDark ? 'rgba(255,255,255,0.08)' : 'rgba(33,70,105,0.06)', borderWidth: 1, borderColor: onDark ? 'rgba(255,255,255,0.14)' : C.line }}
      >
        {(Object.keys(THEMES) as ThemeMode[]).map((id) => {
          const on = active === id;
          return (
            <Pressable
              key={id}
              testID={`${testID}-${id}`}
              accessibilityRole="radio"
              aria-checked={on}
              accessibilityLabel={THEMES[id].name}
              onPress={() => !on && chooseStartTheme(id)}
              style={({ pressed }) => ({
                flexDirection: 'row',
                alignItems: 'center',
                gap: 8,
                minHeight: 40,
                paddingHorizontal: 12,
                borderRadius: R.pill,
                backgroundColor: on ? (onDark ? 'rgba(255,255,255,0.16)' : C.white) : 'transparent',
                opacity: pressed ? 0.75 : 1,
              })}
            >
              <View style={{ flexDirection: 'row' }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
                {[LINEN, BRAND.harborNavy, THEMES[id].accent].map((col, i) => (
                  <View
                    key={col}
                    style={{ width: 14, height: 14, borderRadius: 7, backgroundColor: col, marginLeft: i ? -4 : 0, borderWidth: 1.5, borderColor: onDark ? 'rgba(255,255,255,0.55)' : C.white }}
                  />
                ))}
              </View>
              <Text style={{ fontFamily: on ? FONT[700] : FONT[500], fontSize: 13, color: fg, opacity: on ? 1 : 0.75 }}>{SHORT[id]}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

export const BRAND_CLAIM = 'Less planning. More living.';
export const BRAND_SUBCLAIM = 'Deine Ernährung. Deine Familie. Dein Leben.';
export const BRAND_PROMISE =
  'Prepmeup plant Mahlzeiten, Einkauf und Meal Prep für dich und deine Familie – passend zu deinen Zielen und Unverträglichkeiten. Weniger Organisation im Alltag, mehr Zeit für Familie, Sport, Freunde und Lebensfreude.';

/** Claim mit Akzentpunkt; `hero` groß (Willkommen), `inline` mittel (Login, Über), `subtle` klein (Kopfzeilen). */
export function Claim({ variant = 'inline', onDark = false, sub = true, align = 'center' }: { variant?: 'hero' | 'inline' | 'subtle'; onDark?: boolean; sub?: boolean; align?: 'center' | 'left' }) {
  const main = onDark ? C.white : C.navy;
  const muted = onDark ? '#C9D4E0' : C.muted;
  const size = variant === 'hero' ? 34 : variant === 'inline' ? 20 : 13;
  return (
    <View style={{ gap: variant === 'hero' ? 10 : 4, alignItems: align === 'center' ? 'center' : 'flex-start' }} accessibilityRole="text" accessibilityLabel={`${BRAND_CLAIM} ${sub ? BRAND_SUBCLAIM : ''}`} testID={`claim-${variant}`}>
      <Text style={{ fontFamily: FONT[800], fontSize: size, lineHeight: size * 1.18, letterSpacing: variant === 'subtle' ? 0.2 : -0.6, color: main, textAlign: align }}>
        Less planning<Text style={{ color: C.pink }}>.</Text> More living<Text style={{ color: C.pink }}>.</Text>
      </Text>
      {sub && <Text style={{ fontFamily: FONT[variant === 'hero' ? 600 : 500], fontSize: variant === 'hero' ? 17 : variant === 'inline' ? 14 : 12, color: muted, textAlign: align }}>{BRAND_SUBCLAIM}</Text>}
    </View>
  );
}

const BENEFITS: { icon: React.ComponentProps<typeof Ionicons>['name']; title: string; text: string }[] = [
  { icon: 'calendar-outline', title: 'Weniger planen', text: 'Wochenplan, Einkaufsliste und Meal Prep entstehen automatisch.' },
  { icon: 'heart-outline', title: 'Passend für dich', text: 'Ziele, Bedarf und Unverträglichkeiten werden immer berücksichtigt.' },
  { icon: 'people-outline', title: 'Für die ganze Familie', text: 'Gemeinsame Gerichte mit Portionen für jede Person.' },
  { icon: 'sunny-outline', title: 'Mehr Leben', text: 'Mehr Zeit für Familie, Sport, Freunde und Lebensfreude.' },
];

/** Willkommensbildschirm vor dem Onboarding */
export function WelcomeScreen({ onStart }: { onStart: () => void }) {
  const insets = useSafeAreaInsets();
  return (
    <ScrollView style={{ flex: 1, backgroundColor: C.navy }} contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', padding: S.lg, paddingTop: insets.top + S.xl, paddingBottom: insets.bottom + S.xl }} testID="welcome">
      <View style={{ width: '100%', maxWidth: 560, alignSelf: 'center', gap: S.xl }}>
        <View style={{ alignItems: 'center' }}>
          <Logo size={34} />
        </View>
        <Claim variant="hero" onDark />
        <View style={{ gap: S.sm }}>
          {BENEFITS.map((b) => (
            <View key={b.title} style={{ flexDirection: 'row', gap: S.md, alignItems: 'center', padding: S.md, borderRadius: R.md, backgroundColor: 'rgba(255,255,255,0.07)' }}>
              <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: C.pink, alignItems: 'center', justifyContent: 'center' }}>
                <Ionicons name={b.icon} size={20} color={C.ink} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[F.h3, { color: C.white, fontSize: 16 }]}>{b.title}</Text>
                <Text style={[F.small, { color: '#C9D4E0' }]}>{b.text}</Text>
              </View>
            </View>
          ))}
        </View>
        <ThemeSwitch />
        <Button testID="welcome-start" kind="accent" icon="arrow-forward" label="Los geht’s" onPress={onStart} />
      </View>
    </ScrollView>
  );
}

/** „Über Prepmeup“ */
export function AboutScreen() {
  return (
    <ScrollView contentContainerStyle={{ padding: S.lg, gap: S.lg, paddingBottom: 48, maxWidth: 760, width: '100%', alignSelf: 'center' }} testID="about-screen">
      <View style={{ backgroundColor: C.navy, borderRadius: R.lg, padding: S.xl, gap: S.lg, alignItems: 'center' }}>
        <Logo size={30} />
        <Claim variant="inline" onDark />
      </View>
      <View style={{ gap: S.sm }}>
        <Text style={F.h2} accessibilityRole="header">
          Über Prepmeup
        </Text>
        <Text style={F.body}>{BRAND_PROMISE}</Text>
        <Text style={F.body}>
          Rezepte, Wochenplan, Einkauf, Meal Prep, Brotdosen, Events und Sport greifen ineinander – damit du weniger Zeit mit Planen verbringst und mehr Zeit für das, was dir wichtig ist.
        </Text>
        <Text style={F.small}>Nährwerte sind Schätzungen aus der Lebensmitteldatenbank und ersetzen keine ärztliche oder ernährungsfachliche Beratung.</Text>
      </View>
    </ScrollView>
  );
}
