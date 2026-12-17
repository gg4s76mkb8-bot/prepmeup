/**
 * Markenclaim von Prepmeup – zentral definiert, damit er überall gleich erscheint.
 * „Less planning. More living.“ – Prepmeup nimmt die Organisation ab und schafft Zeit
 * für Familie, Sport, Freunde und Lebensfreude.
 */
import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button } from './components';
import { Logo } from './Logo';
import { C, F, FONT, R, S } from './theme';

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
