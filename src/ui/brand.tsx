/**
 * Markenclaim von Prepmeup – zentral definiert, damit er überall gleich erscheint.
 * „Less planning. More living.“ – Prepmeup nimmt die Organisation ab und schafft Zeit
 * für Familie, Sport, Freunde und Lebensfreude.
 */
import { Ionicons } from "@expo/vector-icons";
import React from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Button } from "./components";
import { Logo } from "./Logo";
import { BRAND, C, F, FONT, R, S, THEMES, themeId } from "./theme";
import type { ThemeMode } from "../domain/types";
import { chooseStartTheme } from "../sync/session";

const LINEN = "#ECE1DB";
const SHORT: Record<ThemeMode, string> = {
  candy: "Candy Pink",
  harbor: "Harbor Blue",
};

/**
 * Dezente Farbauswahl oben rechts auf Willkommens-, Login- und Bestätigungsbildschirm:
 * zwei runde Farbfelder (Candy Pink · Ocean Blue), die aktive Auswahl trägt einen kleinen Haken.
 * Die Wahl gilt sofort, wird auf dem Gerät gespeichert und nach Login/Registrierung ins Profil übernommen.
 */
export function ThemeSwitch({
  testID = "start-theme",
  floating = true,
}: {
  testID?: string;
  floating?: boolean;
}) {
  const active = themeId() as ThemeMode;
  const insets = useSafeAreaInsets();
  return (
    <View
      testID={testID}
      accessibilityRole="radiogroup"
      accessibilityLabel="Farbschema wählen"
      style={[
        {
          flexDirection: "row",
          gap: 10,
          padding: 6,
          borderRadius: R.pill,
          backgroundColor: "rgba(255,255,255,0.08)",
        },
        floating && {
          position: "absolute",
          top: insets.top + S.md,
          right: S.lg,
          zIndex: 10,
        },
      ]}
    >
      {(Object.keys(THEMES) as ThemeMode[]).map((id) => {
        const on = active === id;
        return (
          <Pressable
            key={id}
            testID={`${testID}-${id}`}
            accessibilityRole="radio"
            aria-checked={on}
            accessibilityLabel={`${THEMES[id].name} (${SHORT[id]})`}
            hitSlop={6}
            onPress={() => !on && chooseStartTheme(id)}
            style={({ pressed }) => ({
              width: 36,
              height: 36,
              borderRadius: 18,
              padding: 2,
              borderWidth: 2,
              borderColor: on ? LINEN : "transparent",
              opacity: pressed ? 0.75 : 1,
            })}
          >
            <View
              style={{
                flex: 1,
                borderRadius: 16,
                backgroundColor: THEMES[id].accent,
                alignItems: "center",
                justifyContent: "center",
                borderWidth: 1.5,
                borderColor: "rgba(236,225,219,0.6)",
              }}
            >
              {on && (
                <Ionicons name="checkmark" size={16} color={BRAND.harborNavy} />
              )}
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

export const BRAND_CLAIM = "Less planning. More living.";
export const BRAND_SUBCLAIM = "Deine Ernährung. Deine Familie. Dein Leben.";
export const BRAND_PROMISE =
  "Prepmeup plant Mahlzeiten, Einkauf und Meal Prep für dich und deine Familie – passend zu deinen Zielen und Unverträglichkeiten. Weniger Organisation im Alltag, mehr Zeit für Familie, Sport, Freunde und Lebensfreude.";

/** Claim mit Akzentpunkt; `hero` groß (Willkommen), `inline` mittel (Login, Über), `subtle` klein (Kopfzeilen). */
export function Claim({
  variant = "inline",
  onDark = false,
  sub = true,
  align = "center",
}: {
  variant?: "hero" | "inline" | "subtle";
  onDark?: boolean;
  sub?: boolean;
  align?: "center" | "left";
}) {
  const main = onDark ? C.white : C.navy;
  const muted = onDark ? "#C9D4E0" : C.muted;
  const size = variant === "hero" ? 34 : variant === "inline" ? 20 : 13;
  return (
    <View
      style={{
        gap: variant === "hero" ? 10 : 4,
        alignItems: align === "center" ? "center" : "flex-start",
      }}
      accessibilityRole="text"
      accessibilityLabel={`${BRAND_CLAIM} ${sub ? BRAND_SUBCLAIM : ""}`}
      testID={`claim-${variant}`}
    >
      <Text
        style={{
          fontFamily: FONT[800],
          fontSize: size,
          lineHeight: size * 1.18,
          letterSpacing: variant === "subtle" ? 0.2 : -0.6,
          color: main,
          textAlign: align,
        }}
      >
        Less planning<Text style={{ color: C.pink }}>.</Text> More living
        <Text style={{ color: C.pink }}>.</Text>
      </Text>
      {sub && (
        <Text
          style={{
            fontFamily: FONT[variant === "hero" ? 600 : 500],
            fontSize: variant === "hero" ? 17 : variant === "inline" ? 14 : 12,
            color: muted,
            textAlign: align,
          }}
        >
          {BRAND_SUBCLAIM}
        </Text>
      )}
    </View>
  );
}

const BENEFITS: {
  icon: React.ComponentProps<typeof Ionicons>["name"];
  title: string;
  text: string;
}[] = [
  {
    icon: "calendar-outline",
    title: "Weniger planen",
    text: "Wochenplan, Einkaufsliste und Meal Prep entstehen automatisch.",
  },
  {
    icon: "heart-outline",
    title: "Passend für dich",
    text: "Ziele, Bedarf und Unverträglichkeiten werden immer berücksichtigt.",
  },
  {
    icon: "people-outline",
    title: "Für die ganze Familie",
    text: "Gemeinsame Gerichte mit Portionen für jede Person.",
  },
  {
    icon: "sunny-outline",
    title: "Mehr Leben",
    text: "Mehr Zeit für Familie, Sport, Freunde und Lebensfreude.",
  },
];

/** Willkommensbildschirm vor dem Onboarding */
export function WelcomeScreen({ onStart }: { onStart: () => void }) {
  const insets = useSafeAreaInsets();
  return (
    <View style={{ flex: 1, backgroundColor: C.navy }}>
      <ThemeSwitch />
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{
          flexGrow: 1,
          justifyContent: "center",
          padding: S.lg,
          paddingTop: insets.top + S.xl + 40,
          paddingBottom: insets.bottom + S.xl,
        }}
        testID="welcome"
      >
        <View
          style={{
            width: "100%",
            maxWidth: 560,
            alignSelf: "center",
            gap: S.xl,
          }}
        >
          <View style={{ alignItems: "center" }}>
            <Logo size={34} />
          </View>
          <Claim variant="hero" onDark />
          <View style={{ gap: S.sm }}>
            {BENEFITS.map((b) => (
              <View
                key={b.title}
                style={{
                  flexDirection: "row",
                  gap: S.md,
                  alignItems: "center",
                  padding: S.md,
                  borderRadius: R.md,
                  backgroundColor: "rgba(255,255,255,0.07)",
                }}
              >
                <View
                  style={{
                    width: 40,
                    height: 40,
                    borderRadius: 20,
                    backgroundColor: C.pink,
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <Ionicons name={b.icon} size={20} color={C.ink} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[F.h3, { color: C.white, fontSize: 16 }]}>
                    {b.title}
                  </Text>
                  <Text style={[F.small, { color: "#C9D4E0" }]}>{b.text}</Text>
                </View>
              </View>
            ))}
          </View>
          <Button
            testID="welcome-start"
            kind="accent"
            icon="arrow-forward"
            label="Los geht’s"
            onPress={onStart}
          />
        </View>
      </ScrollView>
    </View>
  );
}

/** „Über Prepmeup“ */
export function AboutScreen() {
  return (
    <ScrollView
      contentContainerStyle={{
        padding: S.lg,
        gap: S.lg,
        paddingBottom: 48,
        maxWidth: 760,
        width: "100%",
        alignSelf: "center",
      }}
      testID="about-screen"
    >
      <View
        style={{
          backgroundColor: C.navy,
          borderRadius: R.lg,
          padding: S.xl,
          gap: S.lg,
          alignItems: "center",
        }}
      >
        <Logo size={30} />
        <Claim variant="inline" onDark />
      </View>
      <View style={{ gap: S.sm }}>
        <Text style={F.h2} accessibilityRole="header">
          Über Prepmeup
        </Text>
        <Text style={F.body}>{BRAND_PROMISE}</Text>
        <Text style={F.body}>
          Rezepte, Wochenplan, Einkauf, Meal Prep, Brotdosen, Events und Sport
          greifen ineinander – damit du weniger Zeit mit Planen verbringst und
          mehr Zeit für das, was dir wichtig ist.
        </Text>
        <Text style={F.small}>
          Nährwerte sind Schätzungen aus der Lebensmitteldatenbank und ersetzen
          keine ärztliche oder ernährungsfachliche Beratung.
        </Text>
      </View>
    </ScrollView>
  );
}
