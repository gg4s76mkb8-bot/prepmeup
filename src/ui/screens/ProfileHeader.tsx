/** Hinweis zum Home-Bildschirm-Icon der installierten Web-App. */
import React from 'react';
import { Text } from 'react-native';
import { useSession } from '../../sync/session';
import { Notice } from '../components';
import { C, F, ThemeId } from '../theme';
import { installedIconTheme, isIOS } from '../webIcons';

/**
 * Installierte Web-App: Das Icon auf dem Home-Bildschirm wechselt nicht automatisch
 * (iOS/iPadOS nie, Android nur gelegentlich). Kurzer Hinweis, wie das passende Icon erscheint.
 */
export function IconHint({ theme, force }: { theme: ThemeId; force?: boolean }) {
  const mode = useSession((s) => s.mode);
  const installed = installedIconTheme();
  if (!force && (!installed || installed === theme)) return null;
  const color = theme === 'harbor' ? 'blaue' : 'pinke';
  return (
    <Notice icon="phone-portrait-outline" testID="icon-hint">
      <Text style={[F.small, { color: C.ink }]}>
        {installed && installed !== theme ? 'Das App-Icon auf deinem Home-Bildschirm bleibt im bisherigen Farbschema' : 'Das App-Icon auf dem Home-Bildschirm wechselt nicht mit dem Farbschema'} – {isIOS() ? 'iPhone und iPad' : 'dein Gerät'} {isIOS() ? 'ändern' : 'ändert'} installierte Icons nicht automatisch. So bekommst du das {color} Icon:
      </Text>
      <Text style={[F.small, { color: C.ink }]}>
        {isIOS()
          ? `1. Prepmeup auf dem Home-Bildschirm entfernen. 2. Die Seite in Safari öffnen, anmelden (das ${color} Schema wird übernommen). 3. Teilen → „Zum Home-Bildschirm“.`
          : `1. Prepmeup vom Startbildschirm entfernen. 2. Die Seite im Browser öffnen und anmelden. 3. Menü → „Zum Startbildschirm hinzufügen“ bzw. „App installieren“.`}
      </Text>
      <Text style={F.tiny}>
        {mode === 'local'
          ? 'Achtung: Ohne Konto liegen deine Daten nur in dieser App und gehen beim Entfernen verloren.'
          : 'Deine Daten bleiben in deinem Konto gespeichert – nach dem erneuten Hinzufügen einfach wieder anmelden.'}
      </Text>
    </Notice>
  );
}

