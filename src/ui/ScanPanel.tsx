import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import React, { useRef, useState } from 'react';
import { ActivityIndicator, Image, Pressable, Text, View } from 'react-native';
import { ScanPage, ScanResult, scanToDraft } from '../domain/recipeScan';
import { AutoGrowInput, Button, Row } from './components';
import { OCR_AVAILABLE, recognizeImages } from './ocr';
import { C, F, FONT, R, S } from './theme';
import { useUi } from './uiStore';

const MAX_IMAGES = 10;

/**
 * „Text aus Foto oder Screenshot auslesen“: Bilder aus der Mediathek oder mit der Kamera – auch mehrere auf einmal,
 * auch später nachgereicht. Alle Bilder laufen durch dieselbe Verarbeitung wie der Bring!- und Screenshot-Import
 * (Texterkennung → Bereinigung → Zusammenführen → Gliederung) und werden gemeinsam ausgewertet.
 * Die Bilder dienen nur dem Text – Rezeptfoto werden sie nur auf ausdrücklichen Wunsch.
 * Ohne Texterkennung (iPhone-/iPad-App) wird der mit „Live Text“ kopierte Text eingefügt.
 */
export function ScanPanel({ onResult, onUsePhoto, testID = 'scan' }: { onResult: (r: ScanResult) => void; onUsePhoto: (uri: string) => void; testID?: string }) {
  const ui = useUi();
  const [uris, setUris] = useState<string[]>([]);
  const pages = useRef<ScanPage[]>([]);
  const [busy, setBusy] = useState<{ i: number; n: number } | undefined>();
  const [hint, setHint] = useState<string | undefined>();
  const [raw, setRaw] = useState('');
  const [rawOpen, setRawOpen] = useState(false);
  const [pickPhoto, setPickPhoto] = useState(false);
  const [paste, setPaste] = useState('');
  // immer die aktuelle Übernahme-Funktion aufrufen: Eingaben während der Erkennung bleiben erhalten
  const onResultRef = useRef(onResult);
  onResultRef.current = onResult;

  const read = async (add: string[]) => {
    if (!add.length) return;
    const room = MAX_IMAGES - uris.length;
    if (add.length > room) ui.showToast(`Höchstens ${MAX_IMAGES} Bilder pro Rezept`);
    const todo = add.slice(0, Math.max(0, room));
    if (!todo.length) return;
    setUris((u) => [...u, ...todo]);
    if (!OCR_AVAILABLE) return;
    setBusy({ i: 0, n: todo.length });
    try {
      const res = await recognizeImages(todo, (i) => setBusy({ i, n: todo.length }));
      pages.current.push(...res);
      // alle Bilder gemeinsam auswerten: Überlappungen und Wiederholungen fallen weg
      const r = scanToDraft(pages.current);
      setHint(r.hint);
      setRaw(r.raw);
      onResultRef.current(r);
    } catch (e) {
      ui.showToast(e instanceof Error ? e.message : 'Texterkennung nicht verfügbar');
    } finally {
      setBusy(undefined);
    }
  };

  const fromLibrary = async () => {
    try {
      const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.9, allowsMultipleSelection: true, selectionLimit: MAX_IMAGES, orderedSelection: true });
      if (!res.canceled) await read(res.assets.map((a) => a.uri));
    } catch {
      ui.showToast('Bildauswahl nicht verfügbar – bitte Zugriff auf Fotos erlauben');
    }
  };
  const fromCamera = async () => {
    try {
      const perm = await ImagePicker.requestCameraPermissionsAsync().catch(() => ({ granted: true }));
      if (!perm.granted) {
        ui.showToast('Bitte Zugriff auf die Kamera erlauben');
        return;
      }
      const res = await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 0.9 });
      if (!res.canceled) await read(res.assets.map((a) => a.uri));
    } catch {
      ui.showToast('Kamera nicht verfügbar');
    }
  };
  /** iPhone/iPad: mit Live Text kopierter Text durchläuft dieselbe Aufbereitung */
  const usePaste = () => {
    if (!paste.trim()) return;
    pages.current.push({ text: paste.trim(), raw: paste.trim() });
    const r = scanToDraft(pages.current);
    setRaw(r.raw);
    setHint(r.hint);
    setPaste('');
    onResult(r);
  };

  if (busy)
    return (
      <Row gap={10} testID={`${testID}-busy`} style={{ paddingVertical: S.sm, flexWrap: 'nowrap' }}>
        <ActivityIndicator color={C.navy} />
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={[F.small, { color: C.navy, fontFamily: FONT[600] }]} accessibilityLiveRegion="polite">
            Wir bereiten dein Rezept für dich auf …
          </Text>
          {busy.n > 1 && <Text style={[F.tiny, { color: C.muted }]}>Bild {busy.i + 1} von {busy.n}</Text>}
        </View>
      </Row>
    );

  return (
    <View style={{ gap: S.sm }} testID={testID}>
      {uris.length > 0 && (
        <Row gap={8} testID={`${testID}-images`}>
          {uris.map((u, i) => (
            <Pressable
              key={u}
              testID={`${testID}-image-${i}`}
              disabled={!pickPhoto}
              accessibilityRole={pickPhoto ? 'button' : 'image'}
              accessibilityLabel={pickPhoto ? `Bild ${i + 1} als Rezeptfoto verwenden` : `Gelesenes Bild ${i + 1}`}
              onPress={() => {
                onUsePhoto(u);
                setPickPhoto(false);
              }}
              style={{ borderRadius: R.sm + 2, borderWidth: 2, borderColor: pickPhoto ? C.pink : 'transparent' }}
            >
              <Image source={{ uri: u }} style={{ width: 48, height: 64, borderRadius: R.sm, backgroundColor: C.sandDeep }} />
            </Pressable>
          ))}
        </Row>
      )}
      {OCR_AVAILABLE ? (
        <Row gap={8}>
          <Button testID={`${testID}-library`} small kind="soft" icon="images-outline" label={uris.length ? 'Weitere Bilder' : 'Mediathek'} onPress={fromLibrary} />
          <Button testID={`${testID}-camera`} small kind="soft" icon="camera-outline" label="Kamera" onPress={fromCamera} />
        </Row>
      ) : (
        <View style={{ gap: 6 }}>
          <Text style={[F.tiny, { color: C.muted }]}>Text im Foto mit „Live Text“ markieren, kopieren und hier einfügen.</Text>
          <AutoGrowInput
            testID={`${testID}-paste`}
            value={paste}
            onChangeText={setPaste}
            placeholder="Text aus dem Foto oder Screenshot"
            placeholderTextColor={C.placeholder}
            accessibilityLabel="Text aus dem Foto"
            minHeight={72}
            style={{ borderRadius: R.md, borderWidth: 1.5, borderColor: C.line, backgroundColor: C.white, padding: 12, fontSize: 16, color: C.navy, fontFamily: FONT[500] }}
          />
          <Button testID={`${testID}-paste-use`} small kind="soft" icon="sparkles-outline" label="Text übernehmen" disabled={!paste.trim()} onPress={usePaste} />
        </View>
      )}
      {!uris.length && OCR_AVAILABLE && <Text style={[F.tiny, { color: C.muted }]}>Auch mehrere Bilder – z. B. Zutaten und Zubereitung auf getrennten Fotos. Erkennung auf deinem Gerät.</Text>}
      {hint ? (
        <Row gap={6} style={{ alignItems: 'flex-start', flexWrap: 'nowrap' }}>
          <Ionicons name="eye-outline" size={15} color={C.navy} style={{ marginTop: 2 }} />
          <Text testID={`${testID}-hint`} style={[F.tiny, { flex: 1, color: C.navy }]}>
            {hint}
          </Text>
        </Row>
      ) : null}
      {(raw || uris.length > 0) && (
        <Row gap={14}>
          {raw ? (
            <Pressable testID={`${testID}-raw-toggle`} accessibilityRole="button" aria-expanded={rawOpen} onPress={() => setRawOpen(!rawOpen)} hitSlop={6} style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
              <Ionicons name={rawOpen ? 'chevron-up' : 'chevron-down'} size={14} color={C.muted} />
              <Text style={[F.tiny, { color: C.muted, textDecorationLine: 'underline' }]}>{rawOpen ? 'Originaltext ausblenden' : 'Originaltext anzeigen'}</Text>
            </Pressable>
          ) : null}
          {uris.length > 0 && (
            <Pressable testID={`${testID}-as-photo`} accessibilityRole="button" onPress={() => setPickPhoto(!pickPhoto)} hitSlop={6}>
              <Text style={[F.tiny, { color: C.muted, textDecorationLine: 'underline' }]}>{pickPhoto ? 'Abbrechen' : 'Bild als Rezeptfoto verwenden'}</Text>
            </Pressable>
          )}
        </Row>
      )}
      {pickPhoto && <Text style={[F.tiny, { color: C.navy }]}>Bild antippen, um es als Rezeptfoto zu übernehmen.</Text>}
      {rawOpen && raw ? (
        <Text testID={`${testID}-raw`} selectable style={[F.tiny, { color: C.muted, backgroundColor: C.card, borderRadius: R.sm, padding: S.sm }]}>
          {raw}
        </Text>
      ) : null}
    </View>
  );
}

/** zwei kleine Einstiegsoptionen unter „Neues Rezept anlegen“ */
export function EntryChoice({ value, onChange }: { value: 'manual' | 'scan'; onChange: (v: 'manual' | 'scan') => void }) {
  const opt = (v: 'manual' | 'scan', icon: React.ComponentProps<typeof Ionicons>['name'], label: string) => {
    const on = value === v;
    return (
      <Pressable
        key={v}
        testID={`editor-entry-${v}`}
        accessibilityRole="radio"
        aria-checked={on}
        accessibilityLabel={label}
        onPress={() => onChange(v)}
        style={({ pressed }) => ({
          flexGrow: 1,
          flexBasis: 240,
          flexDirection: 'row',
          alignItems: 'center',
          gap: 10,
          minHeight: 48,
          paddingHorizontal: 12,
          paddingVertical: 6,
          borderRadius: R.md,
          borderWidth: 1.5,
          borderColor: on ? C.navy : C.line,
          backgroundColor: on ? C.card : 'transparent',
          opacity: pressed ? 0.75 : 1,
        })}
      >
        <View style={{ width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? C.pink : C.coast }}>
          <Ionicons name={icon} size={17} color={on ? C.ink : C.navy} />
        </View>
        <Text style={[F.small, { flex: 1, color: C.navy, fontFamily: on ? FONT[700] : FONT[500] }]}>{label}</Text>
      </Pressable>
    );
  };
  return (
    <View testID="editor-entry" accessibilityRole="radiogroup" style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
      {opt('manual', 'create-outline', 'Manuell eingeben')}
      {opt('scan', 'scan-outline', 'Text aus Foto oder Screenshot auslesen')}
    </View>
  );
}
