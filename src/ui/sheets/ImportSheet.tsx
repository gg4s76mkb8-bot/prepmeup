import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import * as ImagePicker from 'expo-image-picker';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Image, Pressable, ScrollView, Text, View } from 'react-native';
import { applyAlternatives, profileVerdict } from '../../domain/alternatives';
import { KINDS, KIND_LABEL, RecipeKind, classifyRecipe, slotsOfKinds, suggestKinds } from '../../domain/classify';
import { uid } from '../../domain/dates';
import { fetchInstagramOEmbed, ideaFromLink } from '../../domain/instagram';
import { computeNeeds } from '../../domain/needs';
import { Recipe } from '../../domain/types';
import { fmtAmount } from '../../domain/units';
import { ImportError, ImportFailure, WebDraft, detectSource, draftFromText, extractUrl, importFromUrl, siteName } from '../../domain/webImport';
import { useFamily } from '../../store/family';
import { useStore } from '../../store/store';
import { Button, Chip, Field, Notice, Row, Sheet, Stepper, Tag } from '../components';
import { FoodThumb } from '../FoodThumb';
import { useFamilyCtx, useRules } from '../people';
import { AlternativesPanel, CategoryPanel, NutritionFocus, Picks, StatusBlock } from '../recipeParts';
import { C, F, FONT, R, S } from '../theme';
import { SheetState, useUi } from '../uiStore';

const IMPORT_PROXY = process.env.EXPO_PUBLIC_IMPORT_PROXY;
const OEMBED_TOKEN = process.env.EXPO_PUBLIC_IG_OEMBED_TOKEN;

type Phase = 'link' | 'loading' | 'review';

const FAIL_TEXT: Record<ImportError | 'instagram', string> = {
  blocked: 'Die Seite gibt ihre Inhalte nicht frei. Füge den Rezepttext ein – den Rest erledigt Prepmeup.',
  instagram: 'Instagram gibt Rezepttexte nicht frei. Kopiere die Bildunterschrift und füge sie hier ein.',
  network: 'Die Seite ist gerade nicht erreichbar. Versuch es später – oder füge den Rezepttext ein.',
  'not-found': 'Unter diesem Link gibt es keine Seite. Bitte Link prüfen.',
  'no-recipe': 'Auf der Seite wurde kein Rezept gefunden. Füge den Rezepttext ein.',
};

const toRecipe = (
  d: WebDraft,
  o: { title: string; servings: number; photo?: string; kinds: RecipeKind[]; catOverrides?: Recipe['catOverrides'] },
  now = Date.now(),
): Recipe => ({
  id: uid('r'),
  title: o.title.trim() || 'Importiertes Rezept',
  photoUri: o.photo,
  photoCandidates: d.photoCandidates.length > 1 ? d.photoCandidates : undefined,
  servings: o.servings,
  ingredients: d.ingredients.map(({ issues: _i, raw: _r, ...rest }) => rest),
  steps: d.steps,
  minutes: d.minutes,
  category: o.kinds[0] ? KIND_LABEL[o.kinds[0]] : 'Sonstiges',
  mealTypes: slotsOfKinds(o.kinds),
  kinds: o.kinds,
  tags: [],
  favorite: false,
  sourceUrl: d.sourceUrl,
  importInfo: { from: d.from === 'text' ? 'text' : d.from, taken: d.taken, missing: d.missing, site: d.site },
  catOverrides: o.catOverrides,
  occasion: o.kinds.includes('finger') ? { finger: true } : undefined,
  createdAt: now,
  updatedAt: now,
});

function Steps({ phase }: { phase: Phase }) {
  const at = phase === 'review' ? 1 : 0;
  return (
    <Row gap={6} testID="import-steps">
      {['Link', 'Prüfen', 'Speichern'].map((l, i) => (
        <Row key={l} gap={6}>
          <View style={{ width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center', backgroundColor: i <= at || (i === 2 && at === 1) ? C.navy : C.sandDeep }}>
            <Text style={{ fontFamily: FONT[800], fontSize: 12, color: i <= at || (i === 2 && at === 1) ? C.white : C.navy }}>{i + 1}</Text>
          </View>
          <Text style={[F.small, { fontFamily: FONT[700], color: C.navy }]}>{l}</Text>
          {i < 2 && <View style={{ width: 14, height: 1.5, backgroundColor: C.line }} />}
        </Row>
      ))}
    </Row>
  );
}

export function ImportSheet({ s }: { s: Extract<SheetState, { type: 'import' }> }) {
  const ui = useUi();
  const store = useStore();
  const fam = useFamilyCtx();
  const upsertFam = useFamily((x) => x.upsertRecipe);
  const rules = useRules();
  const profile = useStore((x) => x.profile);
  const need = useMemo(() => computeNeeds(profile), [profile]);
  const shared = s.initialText ? extractUrl(s.initialText) : undefined;
  const [link, setLink] = useState(shared ?? '');
  const [text, setText] = useState(() => {
    const rest = s.initialText?.replace(/https?:\/\/\S+/g, '').trim() ?? '';
    return rest.length > 30 ? rest : '';
  });
  const [textMode, setTextMode] = useState(!!text);
  const [phase, setPhase] = useState<Phase>('link');
  const [fail, setFail] = useState<string | undefined>();
  const [partial, setPartial] = useState<WebDraft | undefined>();
  const [draft, setDraft] = useState<WebDraft | undefined>();
  const [title, setTitle] = useState('');
  const [servings, setServings] = useState(2);
  const [servingsSet, setServingsSet] = useState(false);
  const [photo, setPhoto] = useState<string | undefined>();
  const [kinds, setKinds] = useState<RecipeKind[]>([]);
  const [overrides, setOverrides] = useState<Recipe['catOverrides']>();
  const [picks, setPicks] = useState<Picks>({});
  const [asVariant, setAsVariant] = useState(true);
  const [toFamily, setToFamily] = useState(false);
  const url = extractUrl(link);
  const busy = useRef(0);

  const accept = (d: WebDraft) => {
    // Teilergebnis (Titel/Bild der Seite) ergänzen, nichts erfinden
    const merged: WebDraft = { ...d, title: d.title || partial?.title || '', photoCandidates: d.photoCandidates.length ? d.photoCandidates : (partial?.photoCandidates ?? []), sourceUrl: d.sourceUrl ?? partial?.sourceUrl ?? url, site: d.site ?? partial?.site };
    setDraft(merged);
    setTitle(merged.title);
    setServings(merged.servings ?? 2);
    setServingsSet(!!merged.servings);
    setPhoto(merged.photoCandidates[0]);
    setKinds(suggestKinds({ title: merged.title, ingredients: merged.ingredients, servings: merged.servings ?? 2, steps: merged.steps }));
    setPicks({});
    setOverrides(undefined);
    setFail(undefined);
    setPhase('review');
  };

  const analyze = async (u = url) => {
    if (!u) return;
    const run = ++busy.current;
    setPhase('loading');
    setFail(undefined);
    try {
      const d = await importFromUrl(u, { proxy: IMPORT_PROXY });
      if (run === busy.current) accept(d);
    } catch (e) {
      if (run !== busy.current) return;
      // Instagram: optional über die freigegebene Meta-oEmbed-Schnittstelle (eigenes App-Token)
      if (detectSource(u) === 'instagram' && OEMBED_TOKEN) {
        const o = await fetchInstagramOEmbed(u, OEMBED_TOKEN);
        if (run !== busy.current) return;
        const d = o?.title ? draftFromText(o.title, u) : undefined;
        if (d?.ingredients.length) return accept({ ...d, from: 'instagram' });
      }
      const f = e instanceof ImportFailure ? e : new ImportFailure('network');
      setPartial(f.partial ?? { ...draftFromText('', u), photoCandidates: [], from: detectSource(u), site: siteName(u) });
      setFail(FAIL_TEXT[detectSource(u) === 'instagram' && f.reason !== 'not-found' ? 'instagram' : f.reason]);
      setTextMode(f.reason !== 'not-found');
      setPhase('link');
    }
  };

  useEffect(() => {
    if (shared && !text) void analyze(shared);
    else if (text) accept(draftFromText(text, shared));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const paste = async () => {
    try {
      const t = await Clipboard.getStringAsync();
      const u = extractUrl(t);
      if (u) {
        setLink(u);
        void analyze(u);
      } else if (t.trim().length > 30) {
        setTextMode(true);
        setText(t);
      } else ui.showToast('Kein Link in der Zwischenablage');
    } catch {
      ui.showToast('Zwischenablage nicht verfügbar – bitte manuell einfügen');
    }
  };

  const pickPhoto = async () => {
    try {
      const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.7 });
      if (!res.canceled && res.assets[0]) {
        const uri = res.assets[0].uri;
        if (draft) {
          setDraft({ ...draft, photoCandidates: [uri, ...draft.photoCandidates] });
          setPhoto(uri);
        } else setPartial({ ...(partial ?? draftFromText('')), photoCandidates: [uri, ...(partial?.photoCandidates ?? [])] });
      }
    } catch {
      ui.showToast('Bildauswahl nicht verfügbar');
    }
  };

  const base = useMemo(() => (draft ? toRecipe(draft, { title, servings, photo, kinds, catOverrides: overrides }) : undefined), [draft, title, servings, photo, kinds, overrides]);
  const verdict = useMemo(() => (base ? profileVerdict(base, rules) : undefined), [base, rules]);
  const pickList = Object.entries(picks).map(([ingredientId, opt]) => ({ ingredientId, opt }));
  const adapted = useMemo(() => (base && pickList.length ? applyAlternatives(base, pickList) : base), [base, picks]); // eslint-disable-line react-hooks/exhaustive-deps
  const cats = useMemo(() => (adapted ? classifyRecipe(adapted) : []), [adapted]);
  const famOk = fam.active && fam.can('editRecipes');

  const save = () => {
    if (!base || !draft) return;
    const r = { ...base, title: title.trim() || base.title };
    if (toFamily && famOk) upsertFam({ ...r, familyId: fam.family?.id });
    else store.upsertRecipe(r);
    let msg = 'Rezept gespeichert';
    if (pickList.length && asVariant && adapted && !(toFamily && famOk)) {
      const v: Recipe = { ...adapted, id: uid('r'), title: `${r.title} (meine Variante)`, variantOf: r.id, catOverrides: undefined };
      store.upsertRecipe(v);
      msg = 'Rezept und Variante gespeichert';
    }
    ui.close();
    ui.selectRecipe(r.id);
    ui.showToast(msg);
  };

  const saveIdea = () => {
    const r = ideaFromLink(url!, partial?.title);
    store.upsertRecipe({ ...r, photoUri: partial?.photoCandidates[0], importInfo: { from: detectSource(url!) === 'instagram' ? 'instagram' : 'web', taken: ['Quellenlink'], missing: ['Zutaten', 'Zubereitungsschritte'], site: siteName(url!) } });
    ui.close();
    ui.selectRecipe(r.id);
    ui.showToast('Als Rezeptidee gespeichert');
  };

  const canSave = !!draft && draft.ingredients.length > 0 && kinds.length > 0 && !!title.trim() && servingsSet;

  return (
    <Sheet
      visible
      title="Rezept importieren"
      onClose={ui.close}
      testID="import-sheet"
      footer={
        phase === 'review' ? (
          <Button testID="import-save" icon="checkmark-circle-outline" label="Rezept speichern" kind="accent" disabled={!canSave} onPress={save} />
        ) : undefined
      }
    >
      <Steps phase={phase} />

      {phase !== 'review' && (
        <View style={{ gap: S.md }}>
          <Field
            testID="import-link"
            label="Rezeptlink"
            value={link}
            onChangeText={(v) => {
              setLink(v);
              setFail(undefined);
            }}
            placeholder="Website, Pinterest oder Instagram"
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="url"
            returnKeyType="go"
            onSubmitEditing={() => void analyze()}
          />
          {link.length > 0 && (
            <Text testID="import-link-status" style={[F.tiny, { fontFamily: FONT[700], color: url ? C.navy : C.ink }]}>
              {url ? `${detectSource(url) === 'instagram' ? 'Instagram' : detectSource(url) === 'pinterest' ? 'Pinterest' : siteName(url)}-Link erkannt` : 'Kein gültiger Link'}
            </Text>
          )}
          <Row>
            <Button testID="import-paste" icon="clipboard-outline" label="Einfügen" kind="soft" onPress={paste} />
            <Button testID="import-analyze" icon="sparkles-outline" label={phase === 'loading' ? 'Wird erkannt …' : 'Rezept erkennen'} kind="accent" disabled={!url || phase === 'loading'} onPress={() => void analyze()} />
          </Row>
          {phase === 'loading' && (
            <Row gap={8} testID="import-loading">
              <ActivityIndicator color={C.navy} />
              <Text style={F.small}>Zutaten, Schritte, Foto und Nährwerte werden aufbereitet …</Text>
            </Row>
          )}
          {fail && <Notice tone="pink" icon="lock-closed-outline" text={fail} />}
          {!textMode ? (
            <Pressable testID="import-text-mode" accessibilityRole="button" onPress={() => setTextMode(true)}>
              <Text style={[F.small, { color: C.navy, textDecorationLine: 'underline' }]}>Stattdessen Text oder Screenshot einfügen</Text>
            </Pressable>
          ) : (
            <View style={{ gap: S.sm }}>
              <Field
                testID="import-caption"
                label="Rezepttext"
                value={text}
                onChangeText={setText}
                multiline
                placeholder={'Bildunterschrift, Transkript oder kopierte Seite – Hashtags, Emojis und Werbung werden automatisch entfernt.'}
              />
              <Row>
                <Button testID="import-draft" icon="sparkles-outline" label="Text aufbereiten" kind="accent" disabled={text.trim().length < 10} onPress={() => accept(draftFromText(text, url, partial?.photoCandidates[0]))} />
                <Button testID="import-shot" icon="image-outline" label="Screenshot / Foto" kind="soft" onPress={pickPhoto} />
              </Row>
              {!!partial?.photoCandidates.length && <Image source={{ uri: partial.photoCandidates[0] }} accessibilityLabel="Gewähltes Bild" style={{ width: 72, height: 72, borderRadius: 12 }} />}
              <Text style={F.tiny}>Tipp: Auf iPhone und iPad lässt sich Text in Screenshots direkt markieren und kopieren (Live Text). Fehlende Mengen werden markiert, nie erfunden.</Text>
            </View>
          )}
          {url && fail && (
            <Button testID="import-idea" icon="bulb-outline" label="Nur Link als Idee speichern" kind="ghost" small onPress={saveIdea} />
          )}
        </View>
      )}

      {phase === 'review' && draft && base && adapted && verdict && (
        <View style={{ gap: S.lg }} testID="import-review">
          {/* Foto + alternative Bildauswahl */}
          <View style={{ gap: S.sm }}>
            {photo ? (
              <Image testID="import-photo" source={{ uri: photo }} accessibilityLabel={`Foto: ${title}`} style={{ width: '100%', aspectRatio: 16 / 10, borderRadius: R.lg, backgroundColor: C.sandDeep }} />
            ) : (
              <View style={{ alignItems: 'center', backgroundColor: C.sandDeep, borderRadius: R.lg, paddingVertical: S.md }}>
                <FoodThumb recipe={base} size={140} radius={70} />
              </View>
            )}
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
              {draft.photoCandidates.length > 1 &&
                draft.photoCandidates.map((u, i) => (
                  <Pressable key={u} testID={`import-photo-${i}`} accessibilityRole="radio" aria-checked={u === photo} accessibilityLabel={`Bild ${i + 1}`} onPress={() => setPhoto(u)}>
                    <Image source={{ uri: u }} style={{ width: 64, height: 64, borderRadius: 12, borderWidth: 3, borderColor: u === photo ? C.pink : 'transparent' }} />
                  </Pressable>
                ))}
              <Pressable testID="import-own-photo" accessibilityRole="button" accessibilityLabel="Eigenes Foto wählen" onPress={pickPhoto} style={{ width: 64, height: 64, borderRadius: 12, backgroundColor: C.sand, alignItems: 'center', justifyContent: 'center' }}>
                <Ionicons name="camera-outline" size={22} color={C.navy} />
              </Pressable>
            </ScrollView>
          </View>

          <Field testID="import-title" label="Rezeptname" value={title} onChangeText={setTitle} />
          <Row gap={6} testID="import-meta">
            {draft.minutes ? <Tag label={`${draft.minutes} Min.`} tone="sand" /> : null}
            {draft.site && <Tag label={draft.site} tone="sand" />}
            {draft.missing.length > 0 && <Tag label={`Fehlt: ${draft.missing.join(', ')}`} tone="warn" />}
          </Row>
          <View style={{ gap: 6 }}>
            <Stepper
              testID="import-servings"
              label="Portionen"
              value={servings}
              onChange={(v) => {
                setServings(v);
                setServingsSet(true);
              }}
              step={1}
              min={1}
              format={(v) => `${v} Portionen`}
            />
            {!servingsSet && (
              <Row gap={8}>
                <Text style={[F.tiny, { color: C.ink, flex: 1 }]}>Portionszahl steht nicht in der Quelle – bitte festlegen.</Text>
                <Button testID="import-servings-ok" small kind="soft" label={`${servings} passt`} onPress={() => setServingsSet(true)} />
              </Row>
            )}
          </View>

          <CategoryPanel cats={cats} onOverride={(id, v) => setOverrides({ ...(overrides ?? {}), [id]: v })} testID="import-cats" />
          <StatusBlock verdict={verdict} testID="import-status" />
          <AlternativesPanel suggestions={verdict.suggestions} picks={picks} onPick={(id, o) => setPicks((p) => { const n = { ...p }; if (o) n[id] = o; else delete n[id]; return n; })} testID="import-alts" />
          {pickList.length > 0 && (
            <Pressable testID="import-as-variant" accessibilityRole="checkbox" aria-checked={asVariant} onPress={() => setAsVariant(!asVariant)} style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
              <Ionicons name={asVariant ? 'checkbox' : 'square-outline'} size={22} color={C.navy} />
              <Text style={[F.small, { flex: 1, color: C.navy }]}>Original speichern und angepasste Version als meine Variante</Text>
            </Pressable>
          )}

          <NutritionFocus recipe={{ ...adapted, servings }} need={{ protein: need.protein, kcal: need.kcal }} testID="import-nutrition" />

          <View style={{ gap: 6 }} testID="import-ingredients">
            <Text style={F.h3}>Zutaten</Text>
            {adapted.ingredients.map((i) => {
              const d = draft.ingredients.find((x) => x.id === i.id);
              const flag = i.amount === undefined ? 'Menge fehlt' : !i.foodId ? 'Nährwerte unbekannt' : undefined;
              return (
                <Row key={i.id} style={{ flexWrap: 'nowrap', borderBottomWidth: 1, borderBottomColor: C.line, paddingBottom: 6 }}>
                  <Text style={[F.body, F.num, { fontFamily: FONT[700], width: 92 }]}>{i.amount !== undefined ? fmtAmount(i.amount, i.unit) : '–'}</Text>
                  <Text style={[F.body, { flex: 1 }]}>{i.name}</Text>
                  {(flag || (d && picks[i.id])) && <Tag label={flag ?? 'getauscht'} tone={flag ? 'warn' : 'coast'} />}
                </Row>
              );
            })}
          </View>
          {adapted.steps.length > 0 && (
            <View style={{ gap: 8 }} testID="import-steps-list">
              <Text style={F.h3}>Zubereitung</Text>
              {adapted.steps.map((st, i) => (
                <Row key={i} gap={S.sm} style={{ flexWrap: 'nowrap', alignItems: 'flex-start' }}>
                  <Text style={[F.small, { fontFamily: FONT[800], color: C.navy, width: 20 }]}>{i + 1}</Text>
                  <Text style={[F.body, { flex: 1 }]}>{st}</Text>
                </Row>
              ))}
            </View>
          )}
          <Pressable
            testID="import-edit"
            accessibilityRole="button"
            onPress={() => ui.open({ type: 'editor', draft: { ...draft, title, servings: servingsSet ? servings : draft.servings, photoUri: photo, kinds, mealTypes: slotsOfKinds(kinds) } })}
            style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}
          >
            <Ionicons name="create-outline" size={18} color={C.navy} />
            <Text style={[F.small, { color: C.navy, textDecorationLine: 'underline' }]}>Zutaten oder Schritte korrigieren</Text>
          </Pressable>

          <View style={{ gap: S.sm }} testID="import-kinds">
            <Text style={F.h3}>Rezeptart</Text>
            <Row gap={6}>
              {KINDS.map((k) => (
                <Chip key={k} testID={`import-kind-${k}`} label={KIND_LABEL[k]} selected={kinds.includes(k)} onPress={() => setKinds(kinds.includes(k) ? kinds.filter((x) => x !== k) : [...kinds, k])} />
              ))}
            </Row>
          </View>
          {famOk && (
            <Row>
              <Chip testID="import-to-me" label="Meine Rezepte" icon="person-outline" selected={!toFamily} onPress={() => setToFamily(false)} />
              <Chip testID="import-to-family" label="Familie" icon="people-outline" selected={toFamily} onPress={() => setToFamily(true)} />
            </Row>
          )}
          <Pressable testID="import-restart" accessibilityRole="button" onPress={() => { setPhase('link'); setDraft(undefined); }}>
            <Text style={[F.tiny, { textDecorationLine: 'underline' }]}>Anderen Link importieren</Text>
          </Pressable>
        </View>
      )}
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
