/** Konto & Datenschutz: Einwilligungen, Freigaben, Export, Löschen, Abmelden. */
import React, { useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { SHARE_LABEL, SHARE_TEXT, ShareLevel } from '../../domain/family';
import { useFamily } from '../../store/family';
import { CONSENT_VERSION, useStore } from '../../store/store';
import { authErrorText } from '../../sync/auth';
import { backendConfigured } from '../../sync/firebase';
import { deleteAccountFlow, exportData, leaveFamilyFlow, signOutEverywhere, useSession } from '../../sync/session';
import { Button, Card, Field, Notice, SectionTitle, Sheet } from '../components';
import { useFamilyCtx } from '../people';
import { C, F, FONT, S } from '../theme';
import { confirmAction, saveTextFile, useUi } from '../uiStore';

const P = ({ children }: { children: React.ReactNode }) => <Text style={[F.small, { color: C.navy }]}>{children}</Text>;
const H = ({ children }: { children: React.ReactNode }) => (
  <Text style={[F.h3, { marginTop: S.sm }]} accessibilityRole="header">
    {children}
  </Text>
);

/** Kurzfassung der Datenschutzerklärung (in der App) */
export function PrivacyText() {
  return (
    <View style={{ gap: 6 }}>
      <H>Welche Daten?</H>
      <P>Kontodaten (Vorname, E-Mail), Profil (Alter bzw. Geburtsdatum, Größe, Gewicht, Ziel, Aktivität), Ernährungsangaben (Präferenzen, Unverträglichkeiten, Allergien – Gesundheitsdaten nach Art. 9 DSGVO), Rezepte, Pläne, Einkaufslisten, Ereignisse, Trainings und Designeinstellungen.</P>
      <H>Wozu?</H>
      <P>Ausschließlich zur Bereitstellung der App: Bedarf berechnen, Rezepte prüfen, Pläne und Einkaufslisten erstellen und zwischen deinen Geräten synchronisieren. Keine Werbung, kein Verkauf, kein Tracking.</P>
      <H>Wo und wie geschützt?</H>
      <P>Firebase (Google Cloud) mit Serverstandort in der EU, verschlüsselte Übertragung (TLS) und verschlüsselte Speicherung. Zugriffsregeln auf Datenbankebene: Nur du liest deine persönlichen Daten. Passwörter werden nur gehasht gespeichert.</P>
      <H>Familie</H>
      <P>Familiendaten (gemeinsamer Plan, Einkaufsliste, Aufgaben) sind getrennt von deinen persönlichen Daten. Was die Familie über dich erfährt, entscheidest du (nichts / Planungsdaten / vollständiges Profil). Administratoren sehen Gesundheitsdaten anderer Erwachsener nicht automatisch. Kinderprofile sehen nur die verwaltenden Erwachsenen.</P>
      <H>Deine Rechte</H>
      <P>Auskunft und Datenexport (JSON), Berichtigung, Löschung (Konto löschen), Widerruf der Einwilligung, Einschränkung der Verarbeitung und Beschwerde bei einer Aufsichtsbehörde.</P>
      <H>Hinweis</H>
      <P>Prepmeup ersetzt keine ärztliche oder ernährungstherapeutische Beratung. Werte für Kinder sind Orientierungswerte und müssen vor einer Veröffentlichung fachlich geprüft werden.</P>
    </View>
  );
}

export function DeleteAccountSheet() {
  const close = useUi((s) => s.close);
  const [pw, setPw] = useState('');
  const [err, setErr] = useState<string>();
  const [busy, setBusy] = useState(false);
  const local = !backendConfigured();
  return (
    <Sheet
      visible
      title="Konto löschen"
      onClose={close}
      testID="delete-account-sheet"
      footer={
        <Button
          testID="delete-account-confirm"
          kind="danger"
          icon="trash-outline"
          label={busy ? 'Wird gelöscht …' : local ? 'Alle Daten auf diesem Gerät löschen' : 'Konto endgültig löschen'}
          disabled={busy || (!local && !pw)}
          onPress={async () => {
            setBusy(true);
            setErr(undefined);
            try {
              await deleteAccountFlow(pw);
              close();
              useUi.getState().showToast(local ? 'Alle Daten gelöscht' : 'Konto gelöscht');
            } catch (e) {
              setErr(authErrorText(e));
            } finally {
              setBusy(false);
            }
          }}
        />
      }
    >
      <Notice tone="warn" icon="alert-circle-outline" text="Gelöscht werden: dein Profil, alle Rezepte, Pläne, Einkaufslisten, Ereignisse und Trainings. Bist du allein in deiner Familie, wird die Familie inklusive Kinderprofilen gelöscht; sonst verlässt du sie (die Administration geht an einen Co-Administrator). Das lässt sich nicht rückgängig machen." />
      {!local && <Field testID="delete-account-password" label="Passwort zur Bestätigung" value={pw} onChangeText={setPw} secureTextEntry autoComplete="current-password" />}
      {err && <Notice tone="warn" text={err} />}
    </Sheet>
  );
}

export function PrivacyScreen() {
  const consents = useStore((s) => s.consents);
  const setConsents = useStore((s) => s.setConsents);
  const profile = useStore((s) => s.profile);
  const setProfile = useStore((s) => s.setProfile);
  const deleteAllRecipes = useStore((s) => s.deleteAllRecipes);
  const recipeCount = useStore((s) => Object.keys(s.recipes).length);
  const session = useSession();
  const fam = useFamilyCtx();
  const setShare = useFamily((s) => s.setShare);
  const ui = useUi();
  const fmt = (t?: number) => (t ? new Date(t).toLocaleDateString('de-DE') : '–');

  return (
    <ScrollView contentContainerStyle={{ padding: S.lg, gap: S.lg, maxWidth: 820, width: '100%', alignSelf: 'center', paddingBottom: 60 }} testID="privacy-screen">
      <Text style={F.title} accessibilityRole="header">
        Konto & Datenschutz
      </Text>

      <Card>
        <SectionTitle title="Konto" />
        {session.mode === 'local' ? (
          <Notice text="Lokaler Modus: Deine Daten liegen nur auf diesem Gerät. Konto, Synchronisierung und Familie mit mehreren Geräten stehen zur Verfügung, sobald das Backend (Firebase) eingerichtet ist." />
        ) : (
          <View style={{ gap: 4 }}>
            <P>
              Angemeldet als <Text style={{ fontFamily: FONT[700] }}>{session.user?.email}</Text>
            </P>
            <Text style={F.tiny}>Synchronisierung: {session.sync === 'synced' ? 'aktuell' : session.sync === 'saving' ? 'wird gespeichert …' : session.sync === 'error' ? 'Fehler – Änderungen werden erneut versucht' : session.sync === 'offline' ? 'offline' : 'verbinde …'}</Text>
          </View>
        )}
        {session.mode !== 'local' && (
          <Button
            testID="logout"
            kind="soft"
            icon="log-out-outline"
            label="Abmelden"
            onPress={() => void confirmAction('Abmelden?', 'Deine Daten bleiben im Konto gespeichert und sind nach der nächsten Anmeldung wieder da.', 'Abmelden').then((ok) => { if (ok) void signOutEverywhere().then(() => ui.showToast('Abgemeldet')); })}
          />
        )}
      </Card>

      <Card>
        <SectionTitle title="Einwilligungen" sub={`Stand der Texte: ${consents.version ?? CONSENT_VERSION}`} />
        <P>Datenschutzerklärung zugestimmt: {fmt(consents.privacy)}</P>
        <P>Einwilligung Gesundheitsdaten: {consents.health ? fmt(consents.health) : 'nicht erteilt'}</P>
        {consents.health ? (
          <Button
            kind="ghost"
            small
            label="Einwilligung Gesundheitsdaten widerrufen"
            onPress={async () => {
              if (!(await confirmAction('Einwilligung widerrufen?', 'Unverträglichkeiten, Allergien, Verträglichkeiten, Ausschlüsse und besondere Situationen werden aus deinem Profil gelöscht. Pläne können dann nicht mehr auf deine Verträglichkeit geprüft werden.', 'Widerrufen'))) return;
              setProfile({ intolerances: [], otherIntolerance: undefined, condition: 'none', rules: { ...profile.rules, tolerances: {}, blocked: [], histamine: 'off', celiac: false, strictGluten: false, allergies: [] } });
              setConsents({ health: undefined });
            }}
          />
        ) : (
          <Button kind="soft" small label="Einwilligung Gesundheitsdaten erteilen" onPress={() => setConsents({ health: Date.now(), version: CONSENT_VERSION })} />
        )}
      </Card>

      {fam.active && fam.me && (
        <Card>
          <SectionTitle title="Freigabe in der Familie" sub="Du entscheidest, was die Familie über dich sieht." />
          {(['none', 'planning', 'full'] as ShareLevel[]).map((lvl) => (
            <Button key={lvl} testID={`share-${lvl}`} kind={fam.me?.share === lvl ? 'accent' : 'ghost'} small label={SHARE_LABEL[lvl]} onPress={() => fam.me && setShare(fam.me.id, lvl)} style={{ justifyContent: 'flex-start' }} />
          ))}
          <Text style={F.tiny}>{SHARE_TEXT[fam.me.share]}</Text>
        </Card>
      )}

      <Card>
        <SectionTitle title="Meine Daten" />
        <Button testID="export-data" kind="soft" icon="download-outline" label="Daten exportieren (JSON)" onPress={() => void saveTextFile(`prepmeup-export-${new Date().toISOString().slice(0, 10)}.json`, exportData())} />
        <Button
          testID="delete-all-recipes"
          kind="ghost"
          icon="trash-outline"
          label={`Alle Rezepte löschen (${recipeCount})`}
          disabled={!recipeCount}
          onPress={async () => {
            if (await confirmAction('Alle Rezepte löschen?', 'Alle eigenen Rezepte werden entfernt; Wochenpläne und Einkaufslisten werden bereinigt.', 'Löschen')) {
              deleteAllRecipes();
              ui.showToast('Alle Rezepte gelöscht');
            }
          }}
        />
        {fam.active && (
          <Button
            kind="ghost"
            icon="exit-outline"
            label="Familie verlassen"
            onPress={async () => {
              if (!(await confirmAction('Familie verlassen?', 'Deine persönlichen Daten bleiben erhalten. Familienpläne und die gemeinsame Einkaufsliste siehst du danach nicht mehr.', 'Verlassen'))) return;
              try {
                await leaveFamilyFlow();
                ui.showToast('Familie verlassen');
              } catch (e) {
                ui.showToast(e instanceof Error ? e.message : 'Fehler');
              }
            }}
          />
        )}
        <Button
          testID="reset-all"
          kind="ghost"
          icon="refresh-circle-outline"
          label="Alle Daten zurücksetzen"
          onPress={async () => {
            if (await confirmAction('Alle Daten zurücksetzen?', 'Alle eigenen Rezepte, Pläne, Vorräte und Einstellungen werden auf den Ausgangszustand zurückgesetzt. Es werden keine Beispielrezepte angelegt.', 'Zurücksetzen')) {
              useStore.getState().resetAll();
              useStore.getState().ensureWeek(ui.week);
              ui.showToast('Daten zurückgesetzt');
            }
          }}
        />
        <Button testID="delete-account" kind="danger" icon="person-remove-outline" label={session.mode === 'local' ? 'Alle Daten löschen' : 'Konto löschen'} onPress={() => ui.open({ type: 'deleteAccount' })} />
      </Card>

      <Card>
        <SectionTitle title="Datenschutzerklärung (Kurzfassung)" />
        <PrivacyText />
      </Card>
    </ScrollView>
  );
}
