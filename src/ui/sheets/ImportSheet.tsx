import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import * as ImagePicker from 'expo-image-picker';
import React, { useEffect, useMemo, useState } from 'react';
import { Image, Text, View } from 'react-native';
import { draftToRecipe, extractInstagramUrl, fetchInstagramOEmbed, ideaFromLink, parseCaption } from '../../domain/instagram';
import { STATUS_LABEL, checkRecipe, rulesOf } from '../../domain/rules';
import { useStore } from '../../store/store';
import { Button, Field, Notice, Row, Sheet, Tag } from '../components';
import { C, F, S, FONT } from '../theme';
import { SheetState, useUi } from '../uiStore';

const OEMBED_TOKEN = process.env.EXPO_PUBLIC_IG_OEMBED_TOKEN;

export function ImportSheet({ s }: { s: Extract<SheetState, { type: 'import' }> }) {
  const ui = useUi();
  const upsert = useStore((x) => x.upsertRecipe);
  const initialUrl = s.initialText ? extractInstagramUrl(s.initialText) : undefined;
  const [link, setLink] = useState(initialUrl ?? '');
  const [caption, setCaption] = useState(() => {
    if (!s.initialText) return '';
    // geteilter Text ohne den Link selbst kann bereits die Caption enthalten
    const rest = s.initialText.replace(/https?:\/\/\S+/g, '').trim();
    return rest.length > 30 ? rest : '';
  });
  const [fetched, setFetched] = useState<string | undefined>();
  const url = extractInstagramUrl(link);
  const profile = useStore((x) => x.profile);
  const [shot, setShot] = useState<string | undefined>();
  const preview = useMemo(() => {
    if (caption.trim().length < 10) return undefined;
    const d = parseCaption(caption, url);
    if (!d.ingredients.length) return undefined;
    return { d, check: checkRecipe(draftToRecipe(d, d.servings ?? 1), rulesOf(profile)) };
  }, [caption, url, profile]);

  const pickShot = async () => {
    try {
      const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.7 });
      if (!res.canceled && res.assets[0]) setShot(res.assets[0].uri);
    } catch {
      ui.showToast('Bildauswahl nicht verfügbar');
    }
  };

  useEffect(() => {
    if (!url || !OEMBED_TOKEN) return;
    let alive = true;
    fetchInstagramOEmbed(url, OEMBED_TOKEN).then((res) => {
      if (!alive || !res?.title) return;
      setFetched(res.author ? `@${res.author}` : 'Instagram');
      setCaption((c) => c || res.title!);
    });
    return () => {
      alive = false;
    };
  }, [url]);

  const pasteLink = async () => {
    try {
      const t = await Clipboard.getStringAsync();
      const u = extractInstagramUrl(t);
      if (u) setLink(u);
      else ui.showToast('Kein Instagram-Link in der Zwischenablage');
      const rest = t.replace(/https?:\/\/\S+/g, '').trim();
      if (!u && rest.length > 30 && !caption) setCaption(rest);
    } catch {
      ui.showToast('Zwischenablage nicht verfügbar – bitte manuell einfügen');
    }
  };

  const makeDraft = () => {
    const d = parseCaption(caption, url);
    ui.open({ type: 'editor', draft: { ...d, photoUri: shot } });
  };

  const saveIdea = () => {
    const r = ideaFromLink(url!);
    upsert(r);
    ui.close();
    ui.selectRecipe(r.id);
    ui.showToast('Als Rezeptidee gespeichert');
  };

  return (
    <Sheet visible title="Rezept importieren" onClose={ui.close} testID="import-sheet">
      <View style={{ gap: S.sm }}>
        <Text style={F.h3}>1. Link einfügen</Text>
        <Text style={F.small}>In Instagram beim Post oder Reel auf „Teilen“ → „Link kopieren“ tippen.</Text>
        <Field
          testID="import-link"
          label="Link zum Post oder Reel"
          value={link}
          onChangeText={setLink}
          placeholder="https://www.instagram.com/reel/…"
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
        />
        <Row>
          <Button icon="clipboard-outline" label="Aus Zwischenablage einfügen" kind="soft" small onPress={pasteLink} />
          {link.length > 0 && (
            <Row gap={4}>
              <Ionicons name={url ? 'checkmark-circle' : 'alert-circle-outline'} size={18} color={url ? C.navy : C.ink} />
              <Text testID="import-link-status" style={[F.small, { color: url ? C.navy : C.ink, fontFamily: FONT[700] }]}>
                {url ? 'Instagram-Link erkannt' : 'Kein gültiger Instagram-Link'}
              </Text>
            </Row>
          )}
        </Row>
      </View>
      <View style={{ gap: S.sm }}>
        <Text style={F.h3}>2. Text oder Screenshot</Text>
        <Text style={F.small}>
          {OEMBED_TOKEN
            ? fetched
              ? `Text von ${fetched} über die Instagram-oEmbed-Schnittstelle übernommen.`
              : 'Wenn Instagram den Text freigibt, wird er automatisch übernommen. Sonst hier einfügen.'
            : 'Instagram stellt Rezepttexte ohne freigegebene Schnittstelle nicht bereit. Kopiere die Bildunterschrift oder das Transkript und füge es hier ein.'}
        </Text>
        <Field
          testID="import-caption"
          label="Caption / Transkript"
          value={caption}
          onChangeText={setCaption}
          multiline
          placeholder={'Zutaten:\n- 100 g Haferflocken\n- 250 g Magerquark\n\nZubereitung:\n1. …'}
        />
        <Row>
          <Button testID="import-shot" icon="image-outline" label={shot ? 'Screenshot ändern' : 'Screenshot hinzufügen'} kind="soft" small onPress={pickShot} />
          {shot && <Image source={{ uri: shot }} accessibilityLabel="Screenshot-Vorschau" style={{ width: 64, height: 64, borderRadius: 12 }} />}
          {shot && <Button label="Entfernen" kind="ghost" small onPress={() => setShot(undefined)} />}
        </Row>
        {shot && (
          <Text style={[F.small, { color: C.muted }]}>
            Der Screenshot wird als Rezeptbild übernommen. Prepmeup liest keinen Text aus Bildern – bitte Zutaten mit Mengen oben eintippen, damit Nährwerte und Regeln geprüft werden können.
          </Text>
        )}
      </View>
      {preview && (
        <View testID="import-check" style={{ gap: S.xs, backgroundColor: C.card, borderRadius: 16, padding: S.md, borderLeftWidth: 4, borderLeftColor: preview.check.status === 'ok' ? C.navy : C.pink }}>
          <Row style={{ justifyContent: 'space-between' }}>
            <Text style={F.h3}>Vorab-Prüfung</Text>
            <Tag label={STATUS_LABEL[preview.check.status]} tone={preview.check.status === 'ok' ? 'coast' : 'warn'} />
          </Row>
          <Text style={F.small}>{preview.d.ingredients.length} Zutaten erkannt · gleiche Regeln wie für eigene Rezepte (Gluten, Histamin, Schwein, gesperrte Zutaten).</Text>
          {preview.check.issues.slice(0, 5).map((x, k) => (
            <Row key={k} gap={6} style={{ alignItems: 'flex-start' }}>
              <Ionicons name={x.level === 'block' ? 'close-circle' : x.level === 'review' ? 'alert-circle' : 'information-circle'} size={16} color={C.navy} />
              <Text style={[F.tiny, { flex: 1, color: C.ink }]}>{x.text}</Text>
            </Row>
          ))}
          {preview.check.issues.length > 5 && <Text style={F.tiny}>… und {preview.check.issues.length - 5} weitere im Entwurf.</Text>}
        </View>
      )}
      <Notice
        icon="shield-checkmark-outline"
        text="Prepmeup übernimmt nur, was im Text steht. Fehlende oder unklare Mengen werden markiert und nicht erfunden. Du prüfst den Entwurf vor dem Speichern."
      />
      <Row>
        <Button testID="import-draft" icon="sparkles-outline" label="Entwurf erstellen" kind="accent" disabled={caption.trim().length < 10} onPress={makeDraft} />
        <Button testID="import-idea" icon="bulb-outline" label="Nur Link als Idee speichern" kind="ghost" disabled={!url} onPress={saveIdea} />
      </Row>
    </Sheet>
  );
}

export function ShareSheet({ s }: { s: Extract<SheetState, { type: 'share' }> }) {
  const ui = useUi();
  return (
    <Sheet
      visible
      title={s.hint ? s.title : `${s.title} teilen`}
      onClose={ui.close}
      testID="share-sheet"
      footer={
        <Button
          testID="copy-text"
          icon="copy-outline"
          label="Text kopieren"
          onPress={async () => {
            try {
              await Clipboard.setStringAsync(s.text);
              ui.showToast('In die Zwischenablage kopiert');
            } catch {
              ui.showToast('Kopieren nicht möglich');
            }
          }}
        />
      }
    >
      <Text style={F.small}>{s.hint ?? 'Das Teilen-Menü ist hier nicht verfügbar. Kopiere den Text und füge ihn in eine Nachricht ein.'}</Text>
      <View style={{ backgroundColor: C.card, borderRadius: 16, padding: S.lg }}>
        <Text selectable style={[F.body, { fontSize: 15 }]} testID="share-text">
          {s.text}
        </Text>
      </View>
    </Sheet>
  );
}
