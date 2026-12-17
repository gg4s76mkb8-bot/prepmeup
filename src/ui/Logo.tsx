import React from 'react';
import { Text, View } from 'react-native';
import { C, FONT } from './theme';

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

