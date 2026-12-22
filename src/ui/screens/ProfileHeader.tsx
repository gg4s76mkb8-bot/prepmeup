/** Profil-Kopf: Konto & Synchronisierung, Profil bearbeiten, transparenter Bedarf, Design-Modus, Familie & Datenschutz. */
import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { computeNeeds } from '../../domain/needs';
import { ACTIVITY_LEVELS, PREF_LABEL } from '../../domain/person';
import { bodyGoalsOf, goalSummary, needsPrimary } from '../../domain/goals';
import { GoalPicker } from './Onboarding';
import { fmtNum } from '../../domain/units';
import { useStore } from '../../store/store';
import { signOutEverywhere, useSession } from '../../sync/session';
import { Button, Card, Notice, Row, SectionTitle } from '../components';
import { useFamilyCtx } from '../people';
import { C, F, FONT, R, S, THEMES, ThemeId } from '../theme';
import { confirmAction, useUi } from '../uiStore';
import { RecalcOffer } from './TodayScreen';
import { installedIconTheme, isIOS } from '../webIcons';

const SYNC_TEXT: Record<string, string> = {
  connecting: 'Verbinde …',
  synced: 'Synchronisiert',
  saving: 'Speichert …',
  offline: 'Offline – Änderungen werden später übertragen',
  error: 'Synchronisierung gestört',
  off: 'Nicht verbunden',
};

export function AccountCard() {
  const s = useSession();
  const ui = useUi();
  if (s.mode === 'local') {
    return (
      <Notice icon="phone-portrait-outline" text="Lokaler Modus: Deine Daten liegen nur auf diesem Gerät. Für Konto, Synchronisierung zwischen Handy und iPad und die Familienfunktionen muss der Prepmeup-Server (Firebase) eingerichtet sein." />
    );
  }
  return (
    <Card testID="account-card">
      <Row style={{ justifyContent: 'space-between' }}>
        <View style={{ flexShrink: 1 }}>
          <Text style={F.h3}>{s.user?.name || 'Dein Konto'}</Text>
          <Text style={F.small}>{s.user?.email}</Text>
          <Row gap={6}>
            <Ionicons name={s.sync === 'synced' ? 'cloud-done-outline' : s.sync === 'error' ? 'cloud-offline-outline' : 'cloud-upload-outline'} size={16} color={C.navy} />
            <Text style={F.tiny} testID="sync-status">{SYNC_TEXT[s.sync] ?? s.sync}</Text>
          </Row>
        </View>
        <Button small kind="ghost" icon="log-out-outline" label="Abmelden" testID="logout" onPress={() => void confirmAction('Abmelden?', 'Deine Daten bleiben im Konto gespeichert und sind nach der nächsten Anmeldung wieder da.', 'Abmelden').then((ok) => { if (ok) void signOutEverywhere().then(() => ui.showToast('Abgemeldet')); })} />
      </Row>
    </Card>
  );
}

export function NeedsCard() {
  const profile = useStore((s) => s.profile);
  const ui = useUi();
  const n = computeNeeds(profile);
  const level = ACTIVITY_LEVELS.find((a) => a.id === profile.activityLevel);
  return (
    <Card testID="needs-card">
      <SectionTitle title="Dein Bedarf – nachvollziehbar" sub="Alle Werte sind Schätzungen. Du kannst sie unten jederzeit anpassen." />
      <RecalcOffer />
      <Text style={F.small}>
        {[goalSummary(profile) && `Ziele: ${goalSummary(profile)}`, level && `Aktivität: ${level.label}`, profile.prefs?.length ? `Vorlieben: ${profile.prefs.map((p) => PREF_LABEL[p]).join(', ')}` : '']
          .filter(Boolean)
          .join(' · ')}
      </Text>
      <Row gap={S.sm}>
        {[
          ['Energie', `${fmtNum(n.kcal, 0)} kcal`],
          ['Protein', `${fmtNum(n.protein, 0)} g`],
          ['Kohlenhydrate', `${fmtNum(n.carbs, 0)} g`],
          ['Fett', `${fmtNum(n.fat, 0)} g`],
          ['Ballaststoffe', `${fmtNum(n.fiber, 0)} g`],
          ['Gemüse', `${fmtNum(n.veg, 0)} g`],
          ['Obst', `${fmtNum(n.fruit, 0)} g`],
        ].map(([l, v]) => (
          <View key={l} style={{ minWidth: 96, padding: S.sm, borderRadius: R.md, backgroundColor: C.sand }}>
            <Text style={F.tiny}>{l}</Text>
            <Text style={[F.h3, F.num]}>{v}</Text>
          </View>
        ))}
      </Row>
      {n.explain.map((e) => (
        <Text key={e.key} style={F.tiny}>
          <Text style={{ fontFamily: FONT[700] }}>{e.label}: {e.value}</Text> – {e.calc}
        </Text>
      ))}
      {n.notes.map((t) => (
        <Text key={t} style={[F.tiny, { color: C.navy }]}>
          {t}
        </Text>
      ))}
      <Button small kind="soft" icon="create-outline" label="Angaben bearbeiten (Ziel, Aktivität, Unverträglichkeiten …)" testID="profile-edit" onPress={() => ui.open({ type: 'profileEdit' })} />
    </Card>
  );
}

export function GoalsCard() {
  const profile = useStore((s) => s.profile);
  const setProfile = useStore((s) => s.setProfile);
  const body = bodyGoalsOf(profile);
  const open = needsPrimary(body, profile.primaryGoal);
  return (
    <Card testID="goals-card">
      <SectionTitle title="Deine Ziele" sub="Mehrfachauswahl – wirkt auf Bedarf, Rezeptvorschläge und Wochenplanung." />
      <GoalPicker p={profile} child={profile.age < 18} onChange={(x) => setProfile(x)} />
      {open && <Notice tone="warn" text="Bitte wähle ein Hauptziel. Bis dahin rechnet Prepmeup vorläufig nach fester Reihenfolge (Muskelaufbau vor Reduktion vor Zunahme)." />}
    </Card>
  );
}

export function DesignCard() {
  const theme = useStore((s) => s.profile.theme ?? 'candy');
  const setProfile = useStore((s) => s.setProfile);
  return (
    <Card testID="design-card">
      <SectionTitle title="Design-Modus" sub="Frei wählbar und in deinem Konto gespeichert." />
      <Row gap={S.sm}>
        {(Object.keys(THEMES) as ThemeId[]).map((id) => {
          const t = THEMES[id];
          const on = theme === id;
          return (
            <Pressable
              key={id}
              testID={`design-${id}`}
              accessibilityRole="radio"
              aria-checked={on}
              accessibilityLabel={t.name}
              onPress={() => setProfile({ theme: id })}
              style={{ flexGrow: 1, minWidth: 150, padding: S.md, borderRadius: R.lg, borderWidth: on ? 3 : 1, borderColor: on ? C.navy : C.line, backgroundColor: '#ECE1DB', gap: 6 }}
            >
              <Row gap={6}>
                {['#ECE1DB', '#214669', t.accent].map((c) => (
                  <View key={c} style={{ width: 22, height: 22, borderRadius: 11, backgroundColor: c, borderWidth: 1, borderColor: '#21466933' }} />
                ))}
              </Row>
              <Text style={[F.h3, { color: '#214669' }]}>{t.name}</Text>
              {on && <Text style={[F.tiny, { color: '#214669' }]}>Aktiv</Text>}
            </Pressable>
          );
        })}
      </Row>
      <IconHint theme={theme} />
    </Card>
  );
}

/**
 * Installierte Web-App: Das Icon auf dem Home-Bildschirm wechselt nicht automatisch
 * (iOS/iPadOS nie, Android nur gelegentlich). Kurzer Hinweis, wie das passende Icon erscheint.
 */
function IconHint({ theme }: { theme: ThemeId }) {
  const mode = useSession((s) => s.mode);
  const installed = installedIconTheme();
  if (!installed || installed === theme) return null;
  const color = theme === 'harbor' ? 'blaue' : 'pinke';
  return (
    <Notice icon="phone-portrait-outline" testID="icon-hint">
      <Text style={[F.small, { color: C.ink }]}>
        Das App-Icon auf deinem Home-Bildschirm bleibt im bisherigen Farbschema – {isIOS() ? 'iPhone und iPad' : 'dein Gerät'} {isIOS() ? 'ändern' : 'ändert'} installierte Icons nicht automatisch. So bekommst du das {color} Icon:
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

export function LinksCard() {
  const ui = useUi();
  const fam = useFamilyCtx();
  const mode = useSession((s) => s.mode);
  return (
    <Card>
      <SectionTitle title="Mehr" />
      <Row gap={S.sm}>
        <Button kind="soft" icon="people-outline" label={fam.active ? `Familie: ${fam.family?.name}` : 'Prepmeup Family starten'} testID="open-family" onPress={() => (fam.active ? ui.setTab('familie') : ui.push({ name: 'family' }))} />
        <Button kind="soft" icon="shield-checkmark-outline" label={mode === 'local' ? 'Datenschutz & Daten' : 'Konto & Datenschutz'} testID="open-privacy" onPress={() => ui.push({ name: 'privacy' })} />
        <Button kind="soft" icon="calendar-outline" label="Kalender" onPress={() => ui.push({ name: 'calendar' })} />
        <Button kind="soft" icon="barbell-outline" label="Sport" onPress={() => ui.push({ name: 'sport' })} />
        <Button kind="soft" icon="sparkles-outline" label="Events" onPress={() => ui.push({ name: 'events' })} />
        <Button kind="soft" icon="information-circle-outline" label="Über Prepmeup" testID="open-about" onPress={() => ui.push({ name: 'about' })} />
      </Row>
    </Card>
  );
}
