import React from 'react';
import { Text, View } from 'react-native';
import { C, FONT } from './theme';

/**
 * Wortmarke.
 * - `stacked` (Standard auf Start, Login, Onboarding): „prep“ über „meup.“, „me“ im Akzent.
 * - `inline`: Bildmarke „p“ + „Prepmeup.“ (Seitenleiste, Kopfzeilen auf dunklem Grund).
 */
export function Logo({ size = 24, onDark = true, variant = 'inline', align = 'center' }: { size?: number; onDark?: boolean; variant?: 'inline' | 'stacked'; align?: 'center' | 'left' }) {
  if (variant === 'stacked') {
    const ink = onDark ? C.white : C.navy;
    const word = { fontFamily: FONT[700], fontSize: size, lineHeight: size * 0.92, letterSpacing: -size * 0.03, color: ink };
    return (
      <View accessible accessibilityRole="header" accessibilityLabel="Prepmeup" testID="logo" style={{ alignItems: align === 'center' ? 'center' : 'flex-start' }}>
        <View>
          <Text style={word}>prep</Text>
          <Text style={word}>
            <Text style={{ color: C.mark, fontSize: size * 0.82 }}>me</Text>up.
          </Text>
        </View>
      </View>
    );
  }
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
