import React from 'react';
import { View } from 'react-native';
import { FOOD_BY_ID } from '../domain/foods';
import { C } from './theme';

/** Kleiner Farbpunkt je Lebensmittel – rein dekorativ (Name steht immer daneben). */
export function FoodDot({ foodId, size = 26 }: { foodId?: string; name?: string; size?: number }) {
  const f = foodId ? FOOD_BY_ID[foodId] : undefined;
  const color = f?.color ?? C.sandDeep;
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: C.line, alignItems: 'center', justifyContent: 'center' }}
    >
      <View style={{ width: size * 0.62, height: size * 0.62, borderRadius: size, backgroundColor: color, borderWidth: 1, borderColor: 'rgba(19,38,58,0.12)' }} />
    </View>
  );
}
