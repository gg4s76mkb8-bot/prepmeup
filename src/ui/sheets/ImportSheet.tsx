import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import React, { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { extractInstagramUrl, fetchInstagramOEmbed, ideaFromLink, parseCaption } from '../../domain/instagram';
import { useStore } from '../../store/store';
import { Button, Field, Notice, Row, Sheet } from '../components';
import { C, F, S } from '../theme';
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
    ui.open({ type: 'editor', draft: d });
  };

  const saveIdea = () => {
    const r = ideaFromLink(url!);
    upsert(r);
    ui.close();
    ui.selectRecipe(r.id);
    ui.showToast('Als Rezeptidee gespeichert');
  };

  return (
    <Sheet visible title="Rezept aus Instagram" onClose={ui.close} testID="import-sheet">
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
              <Ionicons name={url ? 'checkmark-circle' : 'alert-circle-outline'} size={18} color={url ? C.navy : C.pink} />
              <Text testID="import-link-status" style={[F.small, { color: url ? C.navy : C.pink, fontWeight: '700' }]}>
                {url ? 'Instagram-Link erkannt' : 'Kein gültiger Instagram-Link'}
              </Text>
            </Row>
          )}
        </Row>
      </View>
      <View style={{ gap: S.sm }}>
        <Text style={F.h3}>2. Caption oder Transkript einfügen</Text>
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
      </View>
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
      title={`${s.title} teilen`}
      onClose={ui.close}
      testID="share-sheet"
      footer={
        <Button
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
      <Text style={F.small}>Das Teilen-Menü ist hier nicht verfügbar. Kopiere den Text und füge ihn in eine Nachricht ein.</Text>
      <View style={{ backgroundColor: C.card, borderRadius: 16, padding: S.lg }}>
        <Text selectable style={[F.body, { fontSize: 15 }]} testID="share-text">
          {s.text}
        </Text>
      </View>
    </Sheet>
  );
}
