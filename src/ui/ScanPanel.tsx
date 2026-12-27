import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import React, { useRef, useState } from 'react';
import { ActivityIndicator, Image, Pressable, Text, View } from 'react-native';
import { Quad } from '../domain/docDetect';
import { ScanPage, ScanResult, scanToDraft } from '../domain/recipeScan';
import { AutoGrowInput, Button, Row } from './components';
import { CropEditor } from './CropEditor';
import { Engine, ScanImage, VISION_URL, analyzeImage, canRead, readImages, visionReady } from './recognize';
import { C, F, FONT, R, S } from './theme';
import { useUi } from './uiStore';

const MAX_IMAGES = 6;

/**
 * „Text aus Foto oder Screenshot auslesen“: Bilder aus der Mediathek oder mit der Kamera – auch mehrere auf einmal,
 * auch später nachgereicht. Ablauf: Rezeptbereich automatisch erkennen (Zettel, Karte, Seite – ohne Hintergrund und
 * Bedienelemente) → bei Bedarf „Bildausschnitt anpassen“ → lesen (KI-Bilderkennung bzw. Texterkennung auf dem Gerät)
 * → dieselbe Aufbereitung wie Bring!- und Screenshot-Import → Entwurf prüfen.
 * Die Bilder dienen nur dem Text – Rezeptfoto werden sie nur auf ausdrücklichen Wunsch.
 * Ohne Bilderkennung (App ohne Anmeldung) wird der mit „Live Text“ kopierte Text eingefügt.
 */
export function ScanPanel({ onResult, onUsePhoto, testID = 'scan' }: { onResult: (r: ScanResult, prev?: ScanResult) => void; onUsePhoto: (uri: string) => void; testID?: string }) {
  const ui = useUi();
  const [images, setImages] = useState<ScanImage[]>([]);
  const imagesRef = useRef<ScanImage[]>([]);
  imagesRef.current = images;
  const pages = useRef<ScanPage[]>([]);
  const last = useRef<ScanResult | undefined>(undefined);
  const [busy, setBusy] = useState<{ i: number; n: number } | undefined>();
  const [hint, setHint] = useState<string | undefined>();
  const [engine, setEngine] = useState<Engine | undefined>();
  const [notice, setNotice] = useState<string | undefined>();
  const [raw, setRaw] = useState('');
  const [rawOpen, setRawOpen] = useState(false);
  const [pickPhoto, setPickPhoto] = useState(false);
  const [crop, setCrop] = useState<number | undefined>();
  const [paste, setPaste] = useState('');
  const readable = canRead();
  // immer die aktuelle Übernahme-Funktion aufrufen: Eingaben während der Erkennung bleiben erhalten
  const onResultRef = useRef(onResult);
  onResultRef.current = onResult;

  const emit = () => {
    // alle Bilder gemeinsam auswerten: Überlappungen und Wiederholungen fallen weg
    const r = scanToDraft(pages.current);
    setHint(r.hint);
    setRaw(r.raw);
    onResultRef.current(r, last.current);
    last.current = r;
  };

  const run = async (list: ScanImage[], replace: boolean) => {
    setBusy({ i: 0, n: list.length });
    try {
      const res = await readImages(list, (i) => setBusy({ i, n: list.length }));
      pages.current = replace ? res.pages : [...pages.current, ...res.pages];
      setEngine(res.engine);
      setNotice(res.notice);
      emit();
    } catch (e) {
      ui.showToast(e instanceof Error ? e.message : 'Bilderkennung nicht verfügbar');
    } finally {
      setBusy(undefined);
    }
  };

  const add = async (assets: { uri: string; width?: number; height?: number }[]) => {
    if (!assets.length) return;
    const room = MAX_IMAGES - imagesRef.current.length;
    if (assets.length > room) ui.showToast(`Höchstens ${MAX_IMAGES} Bilder pro Rezept`);
    const todo = assets.slice(0, Math.max(0, room));
    if (!todo.length) return;
    setBusy({ i: 0, n: todo.length });
    // Rezeptbereich je Bild automatisch erkennen
    const fresh: ScanImage[] = [];
    for (const a of todo) fresh.push(await analyzeImage(a.uri, a));
    setImages((cur) => [...cur, ...fresh]);
    if (!readable) {
      setBusy(undefined);
      return;
    }
    await run(fresh, false);
  };

  /** angepasster Ausschnitt: alle Bilder neu lesen und das frühere Ergebnis ersetzen */
  const applyCrop = async (i: number, quad: Quad) => {
    const next = imagesRef.current.map((im, j) => (j === i ? { ...im, quad, auto: false } : im));
    setImages(next);
    setCrop(undefined);
    await run(next, true);
  };

  const fromLibrary = async () => {
    try {
      const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.9, allowsMultipleSelection: true, selectionLimit: MAX_IMAGES, orderedSelection: true });
      if (!res.canceled) await add(res.assets);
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
      if (!res.canceled) await add(res.assets);
    } catch {
      ui.showToast('Kamera nicht verfügbar');
    }
  };
  /** iPhone/iPad ohne Bilderkennung: mit Live Text kopierter Text durchläuft dieselbe Aufbereitung */
  const usePaste = () => {
    if (!paste.trim()) return;
    pages.current.push({ text: paste.trim(), raw: paste.trim() });
    setPaste('');
    emit();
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

  const detected = images.some((im) => im.auto);
  const cropping = crop !== undefined ? images[crop] : undefined;

  return (
    <View style={{ gap: S.sm }} testID={testID}>
      {images.length > 0 && (
        <Row gap={8} testID={`${testID}-images`}>
          {images.map((im, i) => (
            <Pressable
              key={im.uri + i}
              testID={`${testID}-image-${i}`}
              disabled={!pickPhoto && crop === undefined}
              accessibilityRole={pickPhoto || crop !== undefined ? 'button' : 'image'}
              accessibilityLabel={pickPhoto ? `Bild ${i + 1} als Rezeptfoto verwenden` : crop !== undefined ? `Ausschnitt von Bild ${i + 1} anpassen` : `Gelesenes Bild ${i + 1}`}
              onPress={() => {
                if (crop !== undefined) return setCrop(i);
                onUsePhoto(im.uri);
                setPickPhoto(false);
              }}
              style={{ borderRadius: R.sm + 2, borderWidth: 2, borderColor: pickPhoto || crop === i ? C.pink : 'transparent' }}
            >
              <Image source={{ uri: im.uri }} style={{ width: 48, height: 64, borderRadius: R.sm, backgroundColor: C.sandDeep }} />
              {im.quad && (
                <View style={{ position: 'absolute', right: 2, bottom: 2, width: 16, height: 16, borderRadius: 8, backgroundColor: C.white, alignItems: 'center', justifyContent: 'center' }}>
                  <Ionicons name="crop-outline" size={11} color={C.navy} />
                </View>
              )}
            </Pressable>
          ))}
        </Row>
      )}
      {cropping ? (
        <CropEditor
          key={crop}
          testID={`${testID}-crop`}
          uri={cropping.uri}
          width={cropping.width}
          height={cropping.height}
          initial={cropping.quad}
          onApply={(q) => void applyCrop(crop!, q)}
          onCancel={() => setCrop(undefined)}
        />
      ) : (
        <>
          {images.length > 0 && readable && cropping === undefined && (
            <Row gap={14}>
              {detected && (
                <Row gap={4} testID={`${testID}-detected`}>
                  <Ionicons name="checkmark-circle" size={15} color={C.sea} />
                  <Text style={[F.tiny, { color: C.navy, fontFamily: FONT[600] }]}>Rezeptbereich erkannt</Text>
                </Row>
              )}
              {images[0].width > 0 && (
                <Pressable testID={`${testID}-crop-open`} accessibilityRole="button" onPress={() => setCrop(Math.max(0, images.findIndex((im) => im.auto)))} hitSlop={6}>
                  <Text style={[F.tiny, { color: C.navy, textDecorationLine: 'underline' }]}>Bildausschnitt anpassen</Text>
                </Pressable>
              )}
            </Row>
          )}
          {readable ? (
            <Row gap={8}>
              <Button testID={`${testID}-library`} small kind="soft" icon="images-outline" label={images.length ? 'Weitere Bilder' : 'Mediathek'} onPress={fromLibrary} />
              <Button testID={`${testID}-camera`} small kind="soft" icon="camera-outline" label="Kamera" onPress={fromCamera} />
            </Row>
          ) : (
            <View style={{ gap: 6 }}>
              <Text style={[F.tiny, { color: C.muted }]}>Text im Foto mit „Live Text“ markieren, kopieren und hier einfügen. Mit Anmeldung liest Prepmeup Fotos auch direkt.</Text>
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
          {!images.length && readable && (
            <Text style={[F.tiny, { color: C.muted }]}>
              Auch mehrere Bilder eines Rezepts. Der Rezeptbereich wird automatisch erkannt.{visionReady() ? ' Handschrift liest die KI-Bilderkennung.' : ' Erkennung auf deinem Gerät.'}
            </Text>
          )}
        </>
      )}
      {hint ? (
        <Row gap={6} style={{ alignItems: 'flex-start', flexWrap: 'nowrap' }}>
          <Ionicons name="eye-outline" size={15} color={C.navy} style={{ marginTop: 2 }} />
          <Text testID={`${testID}-hint`} style={[F.tiny, { flex: 1, color: C.navy }]}>
            {hint}
            {engine === 'ocr' && !VISION_URL ? ' Handschrift liest die Texterkennung auf dem Gerät nur eingeschränkt.' : ''}
          </Text>
        </Row>
      ) : null}
      {notice ? (
        <Text testID={`${testID}-notice`} style={[F.tiny, { color: C.muted }]}>
          {notice}
        </Text>
      ) : null}
      {(raw || images.length > 0) && crop === undefined && (
        <Row gap={14}>
          {raw ? (
            <Pressable testID={`${testID}-raw-toggle`} accessibilityRole="button" aria-expanded={rawOpen} onPress={() => setRawOpen(!rawOpen)} hitSlop={6} style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
              <Ionicons name={rawOpen ? 'chevron-up' : 'chevron-down'} size={14} color={C.muted} />
              <Text style={[F.tiny, { color: C.muted, textDecorationLine: 'underline' }]}>{rawOpen ? 'Originaltext ausblenden' : 'Originaltext anzeigen'}</Text>
            </Pressable>
          ) : null}
          {images.length > 0 && (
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
      {last.current && crop === undefined && (engine || raw) ? (
        <Row gap={6} testID={`${testID}-review`} style={{ marginTop: 4 }}>
          <Ionicons name="checkmark-done-outline" size={16} color={C.navy} />
          <Text style={[F.small, { color: C.navy, fontFamily: FONT[600] }]}>Entwurf prüfen</Text>
          <Text style={[F.tiny, { color: C.muted }]}>{engine === 'ai' ? 'mit KI-Bilderkennung gelesen' : engine === 'ocr' ? 'Texterkennung auf dem Gerät' : ''}</Text>
        </Row>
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
