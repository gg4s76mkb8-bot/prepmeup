/** Anmeldung, Registrierung, Passwort vergessen und E-Mail-Bestätigung. */
import { Ionicons } from '@expo/vector-icons';
import React, { useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { authErrorText, checkPassword, login, register, resendVerification, resetPassword, validateRegistration } from '../../sync/auth';
import { getBackend } from '../../sync/firebase';
import { checkVerified, signOutEverywhere, useSession } from '../../sync/session';
import { CONSENT_VERSION, useStore } from '../../store/store';
import { Button, Card, Field, Notice } from '../components';
import { C, F, FONT, R, S } from '../theme';
import { BrandImage, StartFrame } from '../brand';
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

function Frame({ children, hideClaim }: { children: React.ReactNode; hideClaim?: boolean }) {
  return <StartFrame hideClaim={hideClaim}>{children}</StartFrame>;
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

  const login_ = () => run(async () => void (await login(b.auth, email, password)));

  return (
    <Frame hideClaim={mode === 'reset'}>
      {mode !== 'reset' && <BrandImage />}
      <View style={{ gap: S.md }} testID="auth-card">
        {mode !== 'login' && (
          <Text style={[F.title, { textAlign: 'center' }]} accessibilityRole="header">
            {mode === 'register' ? 'Konto erstellen' : 'Passwort zurücksetzen'}
          </Text>
        )}
        {mode === 'register' && <Field plain testID="auth-name" label="Vorname" placeholder="Dein Vorname" value={name} onChangeText={setName} autoComplete="given-name" textContentType="givenName" />}
        <Field plain testID="auth-email" label="E-Mail-Adresse" placeholder="Deine E-Mail-Adresse" value={email} onChangeText={setEmail} autoCapitalize="none" autoComplete="email" keyboardType="email-address" textContentType="emailAddress" />
        {mode !== 'reset' && (
          <Field
            plain
            revealable
            testID="auth-password"
            label="Passwort"
            placeholder="Dein Passwort"
            value={password}
            onChangeText={setPassword}
            onSubmitEditing={mode === 'login' && email && password && !busy ? login_ : undefined}
            autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
            textContentType={mode === 'register' ? 'newPassword' : 'password'}
            hint={mode === 'register' ? (pw.ok ? 'Passwort erfüllt die Anforderungen.' : `Noch nötig: ${pw.problems.join(', ')}`) : undefined}
          />
        )}
        {mode === 'login' && (
          <Pressable testID="auth-to-reset" accessibilityRole="link" onPress={() => setMode('reset')} hitSlop={8} style={{ alignSelf: 'flex-end', minHeight: 32, justifyContent: 'center' }}>
            <Text style={[F.small, { color: C.navy }]}>Passwort vergessen?</Text>
          </Pressable>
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
              <View style={{ maxHeight: 260, borderRadius: R.md, borderWidth: 1, borderColor: C.line, padding: S.sm, backgroundColor: C.card }}>
                <ScrollView>
                  <PrivacyText />
                </ScrollView>
              </View>
            )}
          </View>
        )}
        {error && <Notice tone="warn" icon="alert-circle-outline" text={error} />}
        {info && <Notice icon="mail-outline" text={info} />}
        {mode === 'login' && <Button testID="auth-login" kind="accent" big label={busy ? 'Einloggen …' : 'Einloggen'} disabled={busy || !email || !password} onPress={login_} />}
        {mode === 'register' && (
          <Button
            testID="auth-register"
            kind="accent"
            big
            label={busy ? 'Konto wird erstellt …' : 'Konto erstellen'}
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
            kind="accent"
            big
            label="Link zum Zurücksetzen senden"
            disabled={busy || !email}
            onPress={() =>
              run(async () => {
                await resetPassword(b.auth, email);
                setInfo('Falls ein Konto mit dieser Adresse existiert, haben wir dir einen Link zum Zurücksetzen geschickt. Bitte prüfe auch den Spam-Ordner.');
              })
            }
          />
        )}
        {mode === 'login' && <Button testID="auth-to-register" kind="outline" big label="Konto erstellen" onPress={() => setMode('register')} />}
        {mode !== 'login' && <Button testID="auth-to-login" kind="outline" big label="Zurück zum Login" onPress={() => setMode('login')} />}
        {mode === 'register' && <Text style={[F.tiny, { textAlign: 'center' }]}>Deine Daten werden verschlüsselt übertragen (TLS) und in der EU gespeichert. Passwörter speichert Prepmeup nie im Klartext.</Text>}
      </View>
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
