/** Symbol für Kalendereinträge – zentral für Kalender, Heute und Familie. Nie den Icon-Namen als Text anzeigen. */
import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { CAL_ICON, CAL_LABEL, CalKind } from '../domain/calendar';
import { C } from './theme';

type IconName = React.ComponentProps<typeof Ionicons>['name'];
const FALLBACK: IconName = 'ellipse-outline';

/** Gültiger Ionicons-Name oder Standardsymbol. */
export function safeIcon(name: string | undefined): IconName {
  const map = (Ionicons as unknown as { glyphMap?: Record<string, number> }).glyphMap;
  return name && (!map || name in map) ? (name as IconName) : FALLBACK;
}

export function CalIcon({ kind, size = 20, color = C.navy }: { kind: CalKind; size?: number; color?: string }) {
  return <Ionicons name={safeIcon(CAL_ICON[kind])} size={size} color={color} accessibilityLabel={CAL_LABEL[kind] ?? 'Termin'} testID={`cal-icon-${kind}`} />;
}
