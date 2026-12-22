/**
 * Markenclaim von Prepmeup – zentral definiert, damit er überall gleich erscheint.
 * „Less planning. More living.“ – Prepmeup nimmt die Organisation ab und schafft Zeit
 * für Familie, Sport, Freunde und Lebensfreude.
 */
import { Ionicons } from "@expo/vector-icons";
import React from "react";
import { Image, KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Button } from "./components";
import { Logo } from "./Logo";
import { BRAND, C, F, FONT, R, S, THEMES, themeId } from "./theme";
import type { ThemeMode } from "../domain/types";
import { chooseStartTheme } from "../sync/session";

const SHORT: Record<ThemeMode, string> = {
  candy: "Candy Pink",
  harbor: "Harbor Blue",
};

/**
 * Farbauswahl „Dein Look“ oben rechts auf Willkommens-, Login- und Bestätigungsbildschirm:
 * zwei runde Farbfelder (Candy Pink · Ocean Blue), das aktive mit Navy-Ring und Haken.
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
      style={[
        { flexDirection: "row", alignItems: "center", gap: 12 },
        floating && { position: "absolute", top: insets.top + S.md, right: S.lg, zIndex: 10 },
      ]}
    >
      <Text style={[F.small, { color: C.navy }]}>Dein Look</Text>
      <View testID={testID} accessibilityRole="radiogroup" accessibilityLabel="Farbschema wählen" style={{ flexDirection: "row", gap: 10 }}>
        {(Object.keys(THEMES) as ThemeMode[]).map((id) => {
          const on = active === id;
          return (
            <Pressable
              key={id}
              testID={`${testID}-${id}`}
              accessibilityRole="radio"
              aria-checked={on}
              accessibilityLabel={`${THEMES[id].name} (${SHORT[id]})`}
              hitSlop={4}
              onPress={() => !on && chooseStartTheme(id)}
              style={({ pressed }) => ({
                width: 44,
                height: 44,
                borderRadius: 22,
                padding: 3,
                borderWidth: 2,
                borderColor: on ? C.navy : "transparent",
                opacity: pressed ? 0.75 : 1,
              })}
            >
              <View style={{ flex: 1, borderRadius: 18, backgroundColor: THEMES[id].accent, alignItems: "center", justifyContent: "center" }}>
                {on && <Ionicons name="checkmark" size={18} color={BRAND.harborNavy} />}
              </View>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

/** Markenbild (Meal-Prep-Foto) für Start, Login und Registrierung – in beiden Farbschemata identisch. */
export function BrandImage() {
  return (
    <View testID="brand-image" style={{ width: "100%", aspectRatio: 16 / 9, borderRadius: 18, overflow: "hidden", backgroundColor: C.sandDeep }}>
      <Image
        source={require("../../assets/images/prepmeup-login.webp")}
        style={{ width: "100%", height: "100%" }}
        resizeMode="cover"
        accessibilityLabel="Meal-Prep-Boxen mit Joghurt und Beeren, Hähnchen-Quinoa-Bowl, Pancakes, Kürbissuppe und Salat mit Ei"
      />
    </View>
  );
}

export const BRAND_FOOTER = "Made for your everyday life.";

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
  const size = variant === "hero" ? 30 : variant === "inline" ? 24 : 13;
  const dot = variant === "subtle" ? C.pink : main;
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
          fontFamily: FONT[variant === "subtle" ? 800 : 700],
          fontSize: size,
          lineHeight: size * 1.18,
          letterSpacing: variant === "subtle" ? 0.2 : -0.6,
          color: main,
          textAlign: align,
        }}
      >
        Less planning<Text style={{ color: dot }}>.</Text> More living
        <Text style={{ color: dot }}>.</Text>
      </Text>
      {sub && (
        <Text
          style={{
            fontFamily: FONT[variant === "subtle" ? 500 : 400],
            fontSize: variant === "subtle" ? 12 : 16,
            letterSpacing: variant === "subtle" ? 0 : -0.2,
            color: variant === "subtle" ? muted : main,
            textAlign: align,
          }}
        >
          {BRAND_SUBCLAIM}
        </Text>
      )}
    </View>
  );
}

/** Willkommensbildschirm vor dem Onboarding (ohne Konto) – im selben Stil wie der Login. */
export function WelcomeScreen({ onStart }: { onStart: () => void }) {
  return (
    <StartFrame testID="welcome">
      <BrandImage />
      <Button testID="welcome-start" kind="accent" big label="Los geht’s" onPress={onStart} />
    </StartFrame>
  );
}

/** Gemeinsamer Rahmen der Startbildschirme: Soft Linen, „Dein Look“, gestapeltes Logo, Claim, Fußzeile. */
export function StartFrame({ children, testID, hideClaim }: { children: React.ReactNode; testID?: string; hideClaim?: boolean }) {
  const insets = useSafeAreaInsets();
  return (
    <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1, backgroundColor: C.sand }}>
      <ScrollView
        testID={testID}
        style={{ flex: 1 }}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ flexGrow: 1, justifyContent: "center", padding: S.lg, paddingTop: insets.top + 84, paddingBottom: insets.bottom + S.xl }}
      >
        <View style={{ width: "100%", maxWidth: 480, alignSelf: "center", gap: S.lg }}>
          <View style={{ alignItems: "center", gap: S.md, marginBottom: S.xs }}>
            <Logo variant="stacked" size={46} onDark={false} />
            {!hideClaim && <Claim variant="inline" />}
          </View>
          {children}
          <Text style={[F.small, { color: C.navy, textAlign: "center", marginTop: S.xs }]}>{BRAND_FOOTER}</Text>
        </View>
      </ScrollView>
      <ThemeSwitch />
    </KeyboardAvoidingView>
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
