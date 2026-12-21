/** Anmeldung, Registrierung, Passwort vergessen und E-Mail-Bestätigung. */
import { Ionicons } from '@expo/vector-icons';
import React, { useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { authErrorText, checkPassword, login, register, resendVerification, resetPassword, validateRegistration } from '../../sync/auth';
import { getBackend } from '../../sync/firebase';
import { checkVerified, signOutEverywhere, useSession } from '../../sync/session';
import { CONSENT_VERSION, useStore } from '../../store/store';
import { Button, Card, Field, Notice } from '../components';
import { C, F, FONT, R, S } from '../theme';
import { Logo } from '../Logo';
import { Claim, ThemeSwitch } from '../brand';
import { PrivacyText } from './PrivacyScreen';

type Mode = 'login' | 'register' | 'reset';

function Check({ on, onPress, children, testID }: { on: boolean; onPress: () => void; children: React.ReactNode; testID?: string }) {
  return (
    <Pressable testID={testID} accessibilityRole="checkbox" aria-checked={on} onPress={onPress} style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start', minHeight: 44 }}>
      <Ionicons name={on ? 'checkbox' : 'square-outline'} size={24} color={C.navy} />
      <View style={{ flex: 1 }}>{children}</View>
    </Pressable>
  );
}

function Frame({ children }: { children: React.ReactNode }) {
  const insets = useSafeAreaInsets();
  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, backgroundColor: C.navy }}>
      <ScrollView contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', padding: S.lg, paddingTop: insets.top + S.xl + 40, paddingBottom: insets.bottom + S.xl }} keyboardShouldPersistTaps="handled">
        <View style={{ width: '100%', maxWidth: 480, alignSelf: 'center', gap: S.lg }}>
          <View style={{ alignItems: 'center', gap: S.md }}>
            <Logo size={30} />
            <Claim variant="inline" onDark />
          </View>
          {children}
        </View>
      </ScrollView>
      <ThemeSwitch />
    </KeyboardAvoidingView>
  );
}

export function AuthScreen() {
  const [mode, setMode] = useState<Mode>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [privacy, setPrivacy] = useState(false);
  const [health, setHealth] = useState(false);
  const [showPrivacy, setShowPrivacy] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [info, setInfo] = useState<string>();
  const b = getBackend();

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError(undefined);
    setInfo(undefined);
    try {
      await fn();
    } catch (e) {
      const msgs = (e as { messages?: string[] }).messages;
      setError(msgs ? msgs.join(' ') : authErrorText(e));
    } finally {
      setBusy(false);
    }
  };

  if (!b) return null;
  const pw = checkPassword(password, email);

  return (
    <Frame>
      <Card style={{ gap: S.md }} testID="auth-card">
        <Text style={F.h2} accessibilityRole="header">
          {mode === 'login' ? 'Anmelden' : mode === 'register' ? 'Konto erstellen' : 'Passwort zurücksetzen'}
        </Text>
        {mode === 'register' && <Field testID="auth-name" label="Vorname" value={name} onChangeText={setName} autoComplete="given-name" textContentType="givenName" />}
        <Field testID="auth-email" label="E-Mail-Adresse" value={email} onChangeText={setEmail} autoCapitalize="none" autoComplete="email" keyboardType="email-address" textContentType="emailAddress" />
        {mode !== 'reset' && (
          <Field
            testID="auth-password"
            label="Passwort"
            value={password}
            onChangeText={setPassword}
            secureTextEntry
            autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
            textContentType={mode === 'register' ? 'newPassword' : 'password'}
            hint={mode === 'register' ? (pw.ok ? 'Passwort erfüllt die Anforderungen.' : `Noch nötig: ${pw.problems.join(', ')}`) : undefined}
          />
        )}
        {mode === 'register' && (
          <View style={{ gap: S.sm }}>
            <Check testID="auth-privacy" on={privacy} onPress={() => setPrivacy(!privacy)}>
              <Text style={[F.small, { color: C.navy }]}>
                Ich habe die Datenschutzerklärung gelesen und stimme der Verarbeitung meiner Kontodaten zu.{' '}
                <Text accessibilityRole="link" onPress={() => setShowPrivacy(!showPrivacy)} style={{ textDecorationLine: 'underline', fontFamily: FONT[700] }}>
                  {showPrivacy ? 'Ausblenden' : 'Lesen'}
                </Text>
              </Text>
            </Check>
            <Check testID="auth-health" on={health} onPress={() => setHealth(!health)}>
              <Text style={[F.small, { color: C.navy }]}>
                Ich willige ausdrücklich ein, dass meine Gesundheitsangaben (z. B. Unverträglichkeiten, Gewicht, Bedarf) zur Planung gespeichert und zwischen meinen Geräten synchronisiert werden (Art. 9 Abs. 2 lit. a DSGVO). Widerruf jederzeit im Profil.
              </Text>
            </Check>
            {showPrivacy && (
              <View style={{ maxHeight: 260, borderRadius: R.md, borderWidth: 1, borderColor: C.line, padding: S.sm }}>
                <ScrollView>
                  <PrivacyText />
                </ScrollView>
              </View>
            )}
          </View>
        )}
        {error && <Notice tone="warn" icon="alert-circle-outline" text={error} />}
        {info && <Notice icon="mail-outline" text={info} />}
        {mode === 'login' && (
          <Button
            testID="auth-login"
            label={busy ? 'Anmelden …' : 'Anmelden'}
            icon="log-in-outline"
            disabled={busy || !email || !password}
            onPress={() => run(async () => void (await login(b.auth, email, password)))}
          />
        )}
        {mode === 'register' && (
          <Button
            testID="auth-register"
            label={busy ? 'Konto wird erstellt …' : 'Konto erstellen'}
            icon="person-add-outline"
            disabled={busy || validateRegistration({ firstName: name, email, password, acceptPrivacy: privacy, acceptHealth: health }).length > 0}
            onPress={() =>
              run(async () => {
                await register(b.auth, { firstName: name, email, password, acceptPrivacy: privacy, acceptHealth: health });
                const now = Date.now();
                useStore.getState().setConsents({ privacy: now, health: now, version: CONSENT_VERSION });
                useStore.getState().setProfile({ name: name.trim() });
              })
            }
          />
        )}
        {mode === 'reset' && (
          <Button
            testID="auth-reset"
            label="Link zum Zurücksetzen senden"
            icon="mail-outline"
            disabled={busy || !email}
            onPress={() =>
              run(async () => {
                await resetPassword(b.auth, email);
                setInfo('Falls ein Konto mit dieser Adresse existiert, haben wir dir einen Link zum Zurücksetzen geschickt. Bitte prüfe auch den Spam-Ordner.');
              })
            }
          />
        )}
        <View style={{ gap: 4 }}>
          {mode !== 'login' && <Button kind="ghost" small label="Ich habe schon ein Konto – anmelden" onPress={() => setMode('login')} testID="auth-to-login" />}
          {mode !== 'register' && <Button kind="ghost" small label="Neu hier? Konto erstellen" onPress={() => setMode('register')} testID="auth-to-register" />}
          {mode === 'login' && <Button kind="ghost" small label="Passwort vergessen?" onPress={() => setMode('reset')} testID="auth-to-reset" />}
        </View>
      </Card>
      <Text style={[F.tiny, { color: '#C9D4E0', textAlign: 'center' }]}>Deine Daten werden verschlüsselt übertragen (TLS) und in der EU gespeichert. Passwörter speichert Prepmeup nie im Klartext.</Text>
    </Frame>
  );
}

export function VerifyScreen() {
  const user = useSession((s) => s.user);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string>();
  const b = getBackend();
  return (
    <Frame>
      <Card style={{ gap: S.md }} testID="verify-card">
        <Ionicons name="mail-unread-outline" size={40} color={C.navy} />
        <Text style={F.h2} accessibilityRole="header">
          Bitte bestätige deine E-Mail
        </Text>
        <Text style={F.body}>
          Wir haben einen Bestätigungslink an <Text style={{ fontFamily: FONT[700] }}>{user?.email}</Text> geschickt. Öffne den Link und tippe dann auf „Ich habe bestätigt“.
        </Text>
        {msg && <Notice text={msg} />}
        <Button
          testID="verify-check"
          label="Ich habe bestätigt"
          icon="checkmark-circle-outline"
          disabled={busy}
          onPress={async () => {
            setBusy(true);
            try {
              const ok = await checkVerified();
              if (!ok) setMsg('Die Bestätigung ist noch nicht angekommen. Bitte öffne den Link in der E-Mail.');
            } catch (e) {
              setMsg(authErrorText(e));
            } finally {
              setBusy(false);
            }
          }}
        />
        <Button
          kind="soft"
          label="E-Mail erneut senden"
          icon="refresh-outline"
          onPress={async () => {
            const u = b?.auth.currentUser;
            if (!u) return;
            try {
              await resendVerification(u);
              setMsg('Wir haben die E-Mail erneut gesendet.');
            } catch (e) {
              setMsg(authErrorText(e));
            }
          }}
        />
        <Button kind="ghost" label="Abmelden" icon="log-out-outline" onPress={() => void signOutEverywhere()} />
      </Card>
    </Frame>
  );
}

/**
 * Einwilligungen nachholen: Konten, die nicht über das Registrierungsformular entstanden sind
 * (z. B. von der Inhaberin/dem Inhaber in Firebase angelegt), stimmen beim ersten Login einmalig zu.
 */
export function ConsentScreen() {
  const user = useSession((s) => s.user);
  const [privacy, setPrivacy] = useState(false);
  const [health, setHealth] = useState(false);
  const [showPrivacy, setShowPrivacy] = useState(false);
  const accept = () => {
    const now = Date.now();
    useStore.getState().setConsents({ privacy: now, health: now, version: CONSENT_VERSION });
  };
  return (
    <Frame>
      <Card style={{ gap: S.md }} testID="consent-card">
        <Ionicons name="shield-checkmark-outline" size={40} color={C.navy} />
        <Text style={F.h2} accessibilityRole="header">
          Datenschutz & Einwilligung
        </Text>
        <Text style={F.body}>
          Willkommen{user?.name ? `, ${user.name}` : ''}! Dein Konto wurde für dich angelegt. Bevor es losgeht, brauchen wir einmalig deine Zustimmung – genau wie bei einer Registrierung.
        </Text>
        <Check testID="consent-privacy" on={privacy} onPress={() => setPrivacy(!privacy)}>
          <Text style={[F.small, { color: C.navy }]}>
            Ich habe die Datenschutzerklärung gelesen und stimme der Verarbeitung meiner Kontodaten zu.{' '}
            <Text accessibilityRole="link" testID="consent-read" onPress={() => setShowPrivacy(!showPrivacy)} style={{ textDecorationLine: 'underline', fontFamily: FONT[700] }}>
              {showPrivacy ? 'Ausblenden' : 'Lesen'}
            </Text>
          </Text>
        </Check>
        <Check testID="consent-health" on={health} onPress={() => setHealth(!health)}>
          <Text style={[F.small, { color: C.navy }]}>
            Ich willige ausdrücklich ein, dass meine Gesundheitsangaben (z. B. Unverträglichkeiten, Gewicht, Bedarf) zur Planung gespeichert und zwischen meinen Geräten synchronisiert werden (Art. 9 Abs. 2 lit. a DSGVO). Widerruf jederzeit im Profil.
          </Text>
        </Check>
        {showPrivacy && (
          <View style={{ maxHeight: 260, borderRadius: R.md, borderWidth: 1, borderColor: C.line, padding: S.sm }}>
            <ScrollView>
              <PrivacyText />
            </ScrollView>
          </View>
        )}
        <Button testID="consent-accept" label="Zustimmen und weiter" icon="checkmark-circle-outline" disabled={!privacy || !health} onPress={accept} />
        <Text style={F.tiny}>Ohne diese Einwilligungen kann Prepmeup mit Konto nicht genutzt werden. Du kannst dich stattdessen abmelden; die Löschung deines Kontos veranlasst die Person, die es angelegt hat.</Text>
        <Button testID="consent-logout" kind="ghost" label="Abmelden" icon="log-out-outline" onPress={() => void signOutEverywhere()} />
      </Card>
    </Frame>
  );
}
