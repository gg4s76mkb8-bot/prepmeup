import { SortableList } from '../SortableList';
import { moveItem } from '../../domain/move';
import { Ionicons } from '@expo/vector-icons';
import { CAKE_LABEL, CAKE_PIECES } from '../../domain/cake';
import * as Clipboard from 'expo-clipboard';
import { keepImportedPhoto, savePhoto } from '../../media/photos';
import { swapPhoto } from '../../domain/photos';
import { RecipePhoto } from '../RecipePhoto';
import * as ImagePicker from 'expo-image-picker';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Image, Linking, Platform, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { OCR_AVAILABLE, mergeShots, recognizeImages } from '../ocr';
import { applyAlternatives, profileVerdict } from '../../domain/alternatives';
import { KINDS, KIND_LABEL, RecipeKind, classifyRecipe, confirmedCategories, openCategories, slotsOfKinds, suggestKinds } from '../../domain/classify';
import { uid } from '../../domain/dates';
import { fetchInstagramOEmbed, ideaFromLink } from '../../domain/instagram';
import { computeNeeds } from '../../domain/needs';
import { Recipe, Unit } from '../../domain/types';
import { planAfterSave } from '../hooks';
import { TO_TASTE, amountMissing, fmtAmount, noFixedAmount } from '../../domain/units';
import { matchFood } from '../../domain/foods';
import { AmountFixCard } from '../AmountFix';
import { BatchNutritionCard, MomentPicker } from '../moments';
import { Moments, cleanMoments, suggestMoments } from '../../domain/moments';
import { isBatch } from '../../domain/quantity';
import { ImportError, ImportFailure, WebDraft, detectSource, draftFromText, extractUrl, importFromUrl, siteName } from '../../domain/webImport';
import { useFamily } from '../../store/family';
import { useStore } from '../../store/store';
import { Button, IconButton, Chip, Field, Notice, Row, Sheet, Stepper, Tag } from '../components';
import { FoodThumb } from '../FoodThumb';
import { useAllRecipes, useFamilyCtx, useRules } from '../people';
import { bringDeepTarget, bringOriginalUrl, findDuplicate, isBringLink, isBringShortLink } from '../../domain/bring';
import { AltToggle, AltWheel, ConfirmedCats, NutritionFocus, Picks, ProfileCard, mergeHints, optKey } from '../recipeParts';
import { swapSuggestions, withSwaps } from '../../domain/swaps';
import { hintText, ingredientHints } from '../../domain/hints';
import { C, F, FONT, R, S } from '../theme';
import { SheetState, useUi } from '../uiStore';

const MAX_SHOTS = 10;
const IMPORT_PROXY = process.env.EXPO_PUBLIC_IMPORT_PROXY;
const OEMBED_TOKEN = process.env.EXPO_PUBLIC_IG_OEMBED_TOKEN;

type Phase = 'link' | 'loading' | 'review';

const BRING_HELP = [
  'Bring! bietet keine öffentliche Schnittstelle für Rezepte. Prepmeup fragt keine Bring!-Zugangsdaten ab und liest nichts aus deinem Konto.',
  '1. Rezepte von Websites: in Bring! Teilen → Link kopieren und oben einfügen. Prepmeup lädt dann die Originalseite mit Foto, Zutaten und Schritten.',
  '2. Eigene Rezepte und Vorlagen aus deinem Bring!-Konto gibt Bring! nur in der eigenen App frei: Zutaten und Schritte als Text kopieren und unten einfügen – oder einen Screenshot wählen.',
  'Mehrere Rezepte bitte nacheinander übernehmen. Fehlende Angaben werden markiert, nie erfunden.',
];
const BRING_PRIVATE =
  'Das ist ein Rezept bzw. eine Vorlage aus deinem Bring!-Konto. Bring! gibt solche Rezepte nur in der eigenen App frei – ohne deine Zugangsdaten kann Prepmeup sie nicht lesen (und fragt sie bewusst nicht ab). So geht’s: In Bring! das Rezept öffnen, Zutaten (und Schritte) markieren und kopieren – oder einen Screenshot machen – und hier einfügen.';
const BRING_NO_URL = 'Dieser Bring!-Link enthält keine Originalseite. Bitte Zutaten und Schritte in Bring! als Text kopieren und hier einfügen – oder einen Screenshot wählen.';

/** Web-Version ohne Import-Proxy: der Browser darf fremde Rezeptseiten nicht lesen (CORS) */
const WEB_NO_PROXY = Platform.OS === 'web' && !IMPORT_PROXY;
const WEB_BLOCKED =
  'Im Browser darf Prepmeup diese Rezeptseite nicht direkt lesen (Schutz der Website). So klappt es trotzdem: Originalrezept öffnen, Zutaten und Schritte markieren und kopieren – oder einen Screenshot machen – und hier einfügen.';
const WEB_BLOCKED_BRING =
  'Der Bring!-Link wurde erkannt. Im Browser darf Prepmeup die Rezeptseite dahinter aber nicht direkt lesen (Schutz der Website). So klappt es trotzdem: Originalrezept öffnen, Zutaten und Schritte kopieren – oder einen Screenshot machen – und hier einfügen.';

const FAIL_TEXT: Record<ImportError | 'instagram', string> = {
  blocked: 'Die Seite gibt ihre Inhalte nicht frei. Füge den Rezepttext ein – den Rest erledigt Prepmeup.',
  instagram: 'Instagram gibt Rezepttexte nicht frei. Kopiere die Bildunterschrift und füge sie hier ein.',
  network: 'Die Seite ist gerade nicht erreichbar. Versuch es später – oder füge den Rezepttext ein.',
  'not-found': 'Unter diesem Link gibt es keine Seite. Bitte Link prüfen.',
  'no-recipe': 'Auf der Seite wurde kein Rezept gefunden. Füge den Rezepttext ein.',
};

const toRecipe = (
  d: WebDraft,
  o: { title: string; servings: number; photo?: string; kinds: RecipeKind[]; catOverrides?: Recipe['catOverrides']; moments?: Moments },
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
  moments: cleanMoments(o.moments),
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

type WizStep = 'shots' | 'text' | 'recipe';
const WIZ: { id: WizStep; label: string }[] = [
  { id: 'shots', label: 'Screenshots' },
  { id: 'text', label: 'Text' },
  { id: 'recipe', label: 'Rezept' },
];

/** Bring!-Import: dezente Fortschrittsanzeige „Screenshots → Text → Rezept“ – aktiver Schritt in der Akzentfarbe */
function BringProgress({ at }: { at: WizStep }) {
  const idx = WIZ.findIndex((w) => w.id === at);
  return (
    <Row gap={6} testID="bring-progress" style={{ flexWrap: 'nowrap', alignSelf: 'center' }}>
      {WIZ.map((w, i) => {
        const active = i === idx;
        const done = i < idx;
        return (
          <React.Fragment key={w.id}>
            <View
              testID={`bring-progress-${w.id}`}
              accessibilityLabel={`Schritt ${i + 1} von 3: ${w.label}${active ? ' (aktuell)' : done ? ' (erledigt)' : ''}`}
              aria-current={active ? 'step' : undefined}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 10, paddingVertical: 4, borderRadius: R.pill, backgroundColor: active ? C.pink : 'transparent' }}
            >
              {done && <Ionicons name="checkmark" size={13} color={C.navy} />}
              <Text style={{ fontFamily: FONT[active ? 700 : 500], fontSize: 13, color: active ? C.ink : done ? C.navy : C.muted }}>{w.label}</Text>
            </View>
            {i < WIZ.length - 1 && <Ionicons name="chevron-forward" size={12} color={C.muted} accessibilityElementsHidden />}
          </React.Fragment>
        );
      })}
    </Row>
  );
}

/** Zurück zum vorherigen Schritt – Eingaben bleiben erhalten */
function BackLink({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable testID="bring-back" accessibilityRole="button" accessibilityLabel={label} onPress={onPress} hitSlop={8} style={{ flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start' }}>
      <Ionicons name="chevron-back" size={16} color={C.navy} />
      <Text style={[F.small, { color: C.navy }]}>{label}</Text>
    </Pressable>
  );
}

/** Auswahl-Pille wie in der Vorlage: gewählt = Navy mit Häkchen, sonst weiß. */
function PillChoice({ label, on, onPress, testID }: { label: string; on: boolean; onPress: () => void; testID?: string }) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole="checkbox"
      aria-checked={on}
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 46, paddingHorizontal: 18, borderRadius: R.pill, backgroundColor: on ? C.navy : C.white, opacity: pressed ? 0.8 : 1 })}
    >
      {on && <Ionicons name="checkmark" size={17} color={C.white} />}
      <Text style={{ fontFamily: FONT[500], fontSize: 16, color: on ? C.white : C.navy }}>{label}</Text>
    </Pressable>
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
  const [textMode, setTextMode] = useState(!!text || s.start === 'bring' || s.start === 'shots');
  const [phase, setPhase] = useState<Phase>('link');
  const [fail, setFail] = useState<string | undefined>();
  const [failUrl, setFailUrl] = useState<string | undefined>();
  const [shots, setShots] = useState<string[]>([]);
  const [ocrStep, setOcrStep] = useState<number | undefined>();
  const [partial, setPartial] = useState<WebDraft | undefined>();
  const [draft, setDraft] = useState<WebDraft | undefined>();
  // Zutat, deren Menge gerade in der Prüfansicht ergänzt/korrigiert wird
  const [editIng, setEditIng] = useState<string | undefined>();
  const draftIng = (id: string) => draft?.ingredients.find((x) => x.id === id);
  // stabile Schlüssel der Zubereitungsschritte (Verschieben per Ziehgriff)
  const [stepKeys, setStepKeys] = useState<string[]>([]);
  useEffect(() => {
    if (draft && stepKeys.length !== draft.steps.length) setStepKeys(draft.steps.map(() => uid('s')));
  }, [draft, stepKeys.length]);
  const [title, setTitle] = useState('');
  const [titleH, setTitleH] = useState(36);
  const [servings, setServings] = useState(2);
  const [servingsSet, setServingsSet] = useState(false);
  const [photo, setPhoto] = useState<string | undefined>();
  const [kinds, setKinds] = useState<RecipeKind[]>([]);
  // Genussmomente: automatisch vorgeschlagen, vom Nutzer bestätigt oder geändert
  const [moments, setMoments] = useState<Moments>({ occasions: [], types: [] });
  const [sugMoments, setSugMoments] = useState<Moments | undefined>();
  const [overrides, setOverrides] = useState<Recipe['catOverrides']>();
  const [picks, setPicks] = useState<Picks>({});
  const [altMode, setAltMode] = useState(false);
  const [openAlt, setOpenAlt] = useState<string | undefined>();
  const [toFamily, setToFamily] = useState(false);
  const [bringMode, setBringMode] = useState(s.start === 'bring');
  const [viaBring, setViaBring] = useState(false);
  // Bring!-Import über Screenshots: eigener, geführter Ablauf ohne Linkfeld (gleiche Texterkennung, Aufbereitung, Speicherung)
  const [wiz, setWiz] = useState(s.start === 'bring');
  const [wizStep, setWizStep] = useState<'shots' | 'text'>('shots');
  const [savedId, setSavedId] = useState<string | undefined>();
  // bereits gelesene Screenshots – beim Zurückgehen wird nichts doppelt gelesen oder überschrieben
  const readUris = useRef(new Set<string>());
  const allRecipes = useAllRecipes();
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
    const k = suggestKinds({ title: merged.title, ingredients: merged.ingredients, servings: merged.servings ?? 2, steps: merged.steps });
    setKinds(k);
    const sm = suggestMoments({ title: merged.title, tags: merged.tags ?? [], kinds: k });
    setSugMoments(sm);
    setMoments(sm ?? { occasions: [], types: [] });
    setPicks({});
    setOverrides(undefined);
    setFail(undefined);
    setPhase('review');
  };

  const analyze = async (link0 = url) => {
    if (!link0) return;
    setFailUrl(undefined);
    let u = link0;
    // Bring!-Link: nur die darin enthaltene Originalseite wird geladen (keine Bring!-Schnittstelle, keine Zugangsdaten)
    if (isBringLink(link0)) {
      setBringMode(true);
      const orig = bringOriginalUrl(link0);
      if (!orig) {
        setFail(isBringShortLink(link0) || bringDeepTarget(link0)?.template ? BRING_PRIVATE : BRING_NO_URL);
        setTextMode(true);
        setPhase('link');
        return;
      }
      u = orig;
      setViaBring(true);
    } else setViaBring(false);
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
      const insta = detectSource(u) === 'instagram' && f.reason !== 'not-found';
      setFail(!insta && WEB_NO_PROXY && (f.reason === 'blocked' || f.reason === 'network') ? (isBringLink(link0) ? WEB_BLOCKED_BRING : WEB_BLOCKED) : FAIL_TEXT[insta ? 'instagram' : f.reason]);
      setFailUrl(f.reason === 'not-found' ? undefined : u);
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

  /** Mehrere Screenshots für ein Rezept (z. B. Zutaten und Zubereitung auf getrennten Bildern) */
  const pickShots = async () => {
    try {
      const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.9, allowsMultipleSelection: true, selectionLimit: MAX_SHOTS, orderedSelection: true });
      if (res.canceled || !res.assets.length) return;
      const room = MAX_SHOTS - shots.length;
      if (res.assets.length > room) ui.showToast(`Höchstens ${MAX_SHOTS} Screenshots pro Rezept`);
      const add = res.assets.slice(0, Math.max(0, room)).map((a) => a.uri);
      setShots([...shots, ...add]);
      // Screenshots dienen nur dem Text – das Rezeptfoto wird beim Prüfen gewählt
    } catch {
      ui.showToast('Bildauswahl nicht verfügbar');
    }
  };

  const readShots = async () => {
    if (!shots.length) return;
    // geführter Bring!-Import: nur neu hinzugefügte Screenshots lesen, korrigierten Text behalten
    const todo = wiz ? shots.filter((u) => !readUris.current.has(u)) : shots;
    if (!todo.length) {
      setWizStep('text');
      return;
    }
    try {
      setOcrStep(0);
      const parts = await recognizeImages(todo, setOcrStep);
      const got = mergeShots(parts.filter(Boolean));
      if (!got) ui.showToast('In den Screenshots wurde kein Text erkannt – bitte Text einfügen');
      else setText((t) => [t.trim(), got].filter(Boolean).join('\n\n'));
      for (const u of todo) readUris.current.add(u);
      if (wiz) setWizStep('text');
    } catch (e) {
      ui.showToast(e instanceof Error ? e.message : 'Texterkennung nicht verfügbar');
      if (wiz) setWizStep('text');
    } finally {
      setOcrStep(undefined);
    }
  };

  const pickPhoto = async () => {
    try {
      const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.7 });
      if (!res.canceled && res.assets[0]) {
        // sofort dauerhaft speichern – die Adresse der Bildauswahl ist nur vorübergehend gültig
        let uri: string;
        try {
          uri = await savePhoto(res.assets[0].uri, { width: res.assets[0].width });
        } catch (e) {
          ui.showToast(e instanceof Error ? e.message : 'Das Foto konnte nicht gespeichert werden.');
          return;
        }
        if (draft) {
          setDraft({ ...draft, photoCandidates: [uri, ...draft.photoCandidates] });
          setPhoto(uri);
        } else setPartial({ ...(partial ?? draftFromText('')), photoCandidates: [uri, ...(partial?.photoCandidates ?? [])] });
      }
    } catch {
      ui.showToast('Bildauswahl nicht verfügbar');
    }
  };

  // Kuchen (erkannt oder gewählt): fest 1 Kuchen = 12 Stücke, Zutatenmengen bleiben (ganzer Kuchen)
  const cake = kinds.includes('cake');
  // Salat, Dip, Snackplatte: feste Rezeptmenge (Original/doppelt) – keine Portionszahl nötig
  const batch = isBatch({ kinds });
  const sv = cake ? CAKE_PIECES : batch && !servingsSet ? 1 : servings;
  const base = useMemo(() => (draft ? toRecipe(draft, { title, servings: sv, photo, kinds, catOverrides: overrides, moments }) : undefined), [draft, title, sv, photo, kinds, overrides, moments]);
  const verdict = useMemo(() => (base ? profileVerdict(base, rules) : undefined), [base, rules]);
  const pickList = Object.entries(picks).map(([ingredientId, opt]) => ({ ingredientId, opt }));
  const adapted = useMemo(() => (base && pickList.length ? applyAlternatives(base, pickList) : base), [base, picks]); // eslint-disable-line react-hooks/exhaustive-deps
  const cats = useMemo(() => (adapted ? classifyRecipe(adapted) : []), [adapted]);
  const altSuggestions = useMemo(() => (base ? swapSuggestions(base, rules) : []), [base, rules]);
  const altFor = Object.fromEntries(altSuggestions.map((x) => [x.ingredientId, x]));
  const famOk = fam.active && fam.can('editRecipes');
  const dup = useMemo(() => (draft ? findDuplicate(Object.values(allRecipes), title || draft.title, draft.sourceUrl) : undefined), [draft, title, allRecipes]);

  const save = async () => {
    if (!base || !draft) return;
    // gewähltes Webfoto möglichst in den eigenen Medienspeicher übernehmen (sonst bleibt die https-Adresse)
    const kept = await keepImportedPhoto(base.photoUri).catch(() => base.photoUri);
    // gewählte Alternativen direkt übernehmen – das Original bleibt im Rezept erhalten (jederzeit zurückwechselbar)
    const info = base.importInfo && (viaBring || bringMode) ? { ...base.importInfo, from: 'bring' as const } : base.importInfo;
    const r = withSwaps({ ...base, importInfo: info, photoUri: kept, photoCandidates: swapPhoto(base.photoCandidates, base.photoUri, kept), title: title.trim() || base.title }, Object.fromEntries(pickList.map((p) => [p.ingredientId, p.opt.foodId])));
    if (toFamily && famOk) upsertFam({ ...r, familyId: fam.family?.id });
    else store.upsertRecipe(r);
    if (wiz) {
      // Schritt 4: kurze Bestätigung, danach öffnet sich das gespeicherte Rezept
      if (!(toFamily && famOk)) planAfterSave(s.planFor, r);
      setSavedId(r.id);
      setTimeout(() => {
        ui.close();
        ui.openRecipe(r.id);
      }, 1200);
      return;
    }
    const msg = !(toFamily && famOk) && planAfterSave(s.planFor, r) ? 'Rezept gespeichert und eingeplant' : 'Rezept gespeichert';
    ui.close();
    ui.openRecipe(r.id);
    ui.showToast(msg);
  };

  const saveIdea = async () => {
    const r = ideaFromLink(url!, partial?.title);
    const kept = await keepImportedPhoto(partial?.photoCandidates[0]).catch(() => partial?.photoCandidates[0]);
    store.upsertRecipe({ ...r, photoUri: kept, importInfo: { from: detectSource(url!) === 'instagram' ? 'instagram' : 'web', taken: ['Quellenlink'], missing: ['Zutaten', 'Zubereitungsschritte'], site: siteName(url!) } });
    ui.close();
    ui.openRecipe(r.id);
    ui.showToast('Als Rezeptidee gespeichert');
  };

  const canSave = !!draft && draft.ingredients.length > 0 && kinds.length > 0 && !!title.trim() && (servingsSet || cake || batch);

  return (
    <Sheet
      visible
      title="Rezept importieren"
      onClose={ui.close}
      testID="import-sheet"
      scrollKey={wiz ? (savedId ? 'done' : phase === 'review' ? 'recipe' : wizStep) : phase}
      footer={
        savedId ? undefined : phase === 'review' ? (
          <Button testID="import-save" big style={{ flexGrow: 1 }} label="Rezept speichern" kind="accent" disabled={!canSave} onPress={save} />
        ) : wiz && wizStep === 'shots' ? (
          OCR_AVAILABLE ? (
            <Button
              testID="import-read-shots"
              big
              style={{ flexGrow: 1 }}
              kind="accent"
              icon="scan-outline"
              label={ocrStep !== undefined ? `Lese Screenshot ${ocrStep + 1} von ${shots.filter((u) => !readUris.current.has(u)).length || shots.length} …` : 'Text aus Screenshots lesen'}
              disabled={!shots.length || ocrStep !== undefined}
              onPress={readShots}
            />
          ) : (
            <Button testID="import-read-shots" big style={{ flexGrow: 1 }} kind="accent" icon="arrow-forward" label="Weiter zum Text" onPress={() => setWizStep('text')} />
          )
        ) : wiz && wizStep === 'text' ? (
          <Button testID="import-draft" big style={{ flexGrow: 1 }} kind="accent" icon="sparkles-outline" label="Text optimieren" disabled={text.trim().length < 10} onPress={() => accept(draftFromText(text, undefined, partial?.photoCandidates[0]))} />
        ) : undefined
      }
    >
      {wiz && !savedId && <BringProgress at={phase === 'review' ? 'recipe' : wizStep} />}

      {savedId && (
        <View testID="bring-saved" style={{ alignItems: 'center', gap: S.md, paddingVertical: S.xl }}>
          <View style={{ width: 64, height: 64, borderRadius: 32, backgroundColor: C.pink, alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name="checkmark" size={34} color={C.ink} />
          </View>
          <Text style={[F.h2, { textAlign: 'center' }]} accessibilityRole="header">Dein Rezept wurde gespeichert!</Text>
          <Text style={[F.small, { color: C.muted }]}>Es öffnet sich gleich …</Text>
        </View>
      )}

      {wiz && !savedId && phase !== 'review' && wizStep === 'shots' && (
        <View style={{ gap: S.md }} testID="bring-step-shots">
          <View style={{ gap: 4 }}>
            <Text style={F.h3}>Screenshots hinzufügen</Text>
            <Text style={F.small}>Rezept in Bring! öffnen und Zutaten und Zubereitung abfotografieren.</Text>
          </View>
          <Row gap={10} testID="import-shots" style={{ alignItems: 'flex-start' }}>
            {shots.map((u, i) => (
              <View key={u + i} testID={`import-shot-${i}`}>
                <Image source={{ uri: u }} accessibilityLabel={`Screenshot ${i + 1}`} style={{ width: 84, height: 150, borderRadius: 12, backgroundColor: C.sandDeep }} resizeMode="cover" />
                <View style={{ position: 'absolute', left: 5, top: 5, minWidth: 20, height: 20, borderRadius: 10, backgroundColor: C.navy, alignItems: 'center', justifyContent: 'center' }}>
                  <Text style={{ color: C.white, fontSize: 12, fontFamily: FONT[600] }}>{i + 1}</Text>
                </View>
                <Pressable
                  testID={`import-shot-del-${i}`}
                  accessibilityRole="button"
                  accessibilityLabel={`Screenshot ${i + 1} entfernen`}
                  disabled={ocrStep !== undefined}
                  onPress={() => setShots(shots.filter((_, j) => j !== i))}
                  hitSlop={6}
                  style={{ position: 'absolute', right: 4, top: 4, width: 24, height: 24, borderRadius: 12, backgroundColor: C.white, alignItems: 'center', justifyContent: 'center' }}
                >
                  <Ionicons name="close" size={16} color={C.navy} />
                </Pressable>
              </View>
            ))}
            {shots.length < MAX_SHOTS && (
              <Pressable
                testID="import-shot"
                accessibilityRole="button"
                accessibilityLabel={shots.length ? 'Weitere Screenshots hinzufügen' : 'Screenshots hinzufügen'}
                disabled={ocrStep !== undefined}
                onPress={pickShots}
                style={({ pressed }) => ({ width: 84, height: 150, borderRadius: 12, borderWidth: 1.5, borderStyle: 'dashed', borderColor: C.navy, alignItems: 'center', justifyContent: 'center', gap: 4, opacity: pressed ? 0.7 : 1, backgroundColor: C.white })}
              >
                <Ionicons name={shots.length ? 'add' : 'images-outline'} size={26} color={C.navy} />
                <Text style={{ fontFamily: FONT[600], fontSize: 12, color: C.navy, textAlign: 'center' }}>{shots.length ? 'Weitere' : 'Auswählen'}</Text>
              </Pressable>
            )}
          </Row>
          <Text style={[F.tiny, { color: C.muted }]}>
            {OCR_AVAILABLE ? 'Mehrere Bilder möglich · Erkennung auf deinem Gerät · fehlende Mengen werden markiert, nie erfunden.' : 'Mehrere Bilder möglich · im nächsten Schritt den Text aus den Screenshots einfügen (Live Text).'}
          </Text>
          <Pressable testID="bring-skip-shots" accessibilityRole="button" onPress={() => setWizStep('text')} hitSlop={6} style={{ alignSelf: 'flex-start' }}>
            <Text style={[F.small, { color: C.navy, textDecorationLine: 'underline' }]}>Text direkt einfügen</Text>
          </Pressable>
        </View>
      )}

      {wiz && !savedId && phase !== 'review' && wizStep === 'text' && (
        <View style={{ gap: S.md }} testID="bring-step-text">
          <BackLink label="Screenshots" onPress={() => setWizStep('shots')} />
          <View style={{ gap: 4 }}>
            <Text style={F.h3}>Erkannten Text prüfen</Text>
            <Text style={F.small}>{OCR_AVAILABLE ? 'Bei Bedarf korrigieren – Mengen, Zutaten, Schritte.' : 'Text in den Screenshots markieren, kopieren und hier einfügen.'}</Text>
          </View>
          <Field testID="import-caption" label="Erkannter Text" value={text} onChangeText={setText} multiline placeholder={'Titel, Zutaten mit Mengen und Zubereitung'} />
          {!OCR_AVAILABLE && <Button testID="import-paste-text" icon="clipboard-outline" label="Aus Zwischenablage einfügen" kind="soft" small onPress={async () => { try { const t = await Clipboard.getStringAsync(); if (t.trim()) setText([text.trim(), t.trim()].filter(Boolean).join('\n\n')); } catch { ui.showToast('Zwischenablage nicht verfügbar'); } }} />}
        </View>
      )}

      {!wiz && phase !== 'review' && <Steps phase={phase} />}

      {!wiz && phase !== 'review' && (
        <View style={{ gap: S.md }}>
          <Field
            testID="import-link"
            label={s.start === 'instagram' ? 'Instagram-Link' : 'Rezeptlink'}
            value={link}
            onChangeText={(v) => {
              setLink(v);
              setFail(undefined);
            }}
            placeholder={s.start === 'instagram' ? 'Link zum Instagram-Beitrag oder Reel' : 'Website, Pinterest oder Instagram'}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="url"
            returnKeyType="go"
            onSubmitEditing={() => void analyze()}
          />
          {link.length > 0 && (
            <Text testID="import-link-status" style={[F.tiny, { fontFamily: FONT[700], color: url ? C.navy : C.ink }]}>
              {url ? `${isBringLink(url) ? 'Bring!' : detectSource(url) === 'instagram' ? 'Instagram' : detectSource(url) === 'pinterest' ? 'Pinterest' : siteName(url)}-Link erkannt` : 'Kein gültiger Link'}
            </Text>
          )}
          <Row>
            <Button testID="import-paste" icon="clipboard-outline" label="Einfügen" kind="soft" onPress={paste} />
            <Button testID="import-analyze" icon="sparkles-outline" label={phase === 'loading' ? 'Wird erkannt …' : 'Rezept erkennen'} kind="accent" disabled={!url || phase === 'loading'} onPress={() => void analyze()} />
          </Row>
          {!bringMode ? (
            <Button testID="import-bring" icon="basket-outline" label="Aus Bring! importieren" kind="ghost" small onPress={() => { setBringMode(true); setWiz(true); setWizStep('shots'); }} />
          ) : (
            <View testID="import-bring-help" style={{ gap: 4, borderLeftWidth: 3, borderLeftColor: C.pink, paddingLeft: S.sm }}>
              <Text style={[F.small, { fontFamily: FONT[700], color: C.navy }]}>Aus Bring! importieren</Text>
              {BRING_HELP.map((t) => (
                <Text key={t} style={F.tiny}>
                  {t}
                </Text>
              ))}
            </View>
          )}
          {phase === 'loading' && (
            <Row gap={8} testID="import-loading">
              <ActivityIndicator color={C.navy} />
              <Text style={F.small}>Zutaten, Schritte, Foto und Nährwerte werden aufbereitet …</Text>
            </Row>
          )}
          {fail && <Notice tone="pink" icon="lock-closed-outline" text={fail} />}
          {fail && failUrl && (
            <Button testID="import-open-original" icon="open-outline" label="Originalrezept öffnen" kind="soft" small onPress={() => void Linking.openURL(failUrl)} />
          )}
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
                <Button testID="import-shot" icon="images-outline" label={shots.length ? 'Weitere Screenshots' : 'Screenshots / Fotos'} kind="soft" disabled={shots.length >= MAX_SHOTS || ocrStep !== undefined} onPress={pickShots} />
              </Row>
              {shots.length > 0 && (
                <View style={{ gap: S.sm }} testID="import-shots">
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
                    {shots.map((u, i) => (
                      <View key={u + i} testID={`import-shot-${i}`}>
                        <Image source={{ uri: u }} accessibilityLabel={`Screenshot ${i + 1}`} style={{ width: 64, height: 112, borderRadius: 10, backgroundColor: C.sandDeep }} resizeMode="cover" />
                        <View style={{ position: 'absolute', left: 4, top: 4, minWidth: 20, height: 20, borderRadius: 10, backgroundColor: C.navy, alignItems: 'center', justifyContent: 'center' }}>
                          <Text style={{ color: C.white, fontSize: 12, fontFamily: FONT[600] }}>{i + 1}</Text>
                        </View>
                        <Pressable
                          testID={`import-shot-del-${i}`}
                          accessibilityRole="button"
                          accessibilityLabel={`Screenshot ${i + 1} entfernen`}
                          onPress={() => setShots(shots.filter((_, j) => j !== i))}
                          style={{ position: 'absolute', right: 2, top: 2, width: 24, height: 24, borderRadius: 12, backgroundColor: C.white, alignItems: 'center', justifyContent: 'center' }}
                        >
                          <Ionicons name="close" size={16} color={C.navy} />
                        </Pressable>
                      </View>
                    ))}
                  </ScrollView>
                  {OCR_AVAILABLE ? (
                    <Button
                      testID="import-read-shots"
                      icon="scan-outline"
                      label={ocrStep !== undefined ? `Lese Screenshot ${ocrStep + 1} von ${shots.length} …` : shots.length === 1 ? 'Text aus dem Screenshot lesen' : `Text aus ${shots.length} Screenshots lesen`}
                      disabled={ocrStep !== undefined}
                      onPress={readShots}
                    />
                  ) : null}
                  <Text style={F.tiny}>
                    {OCR_AVAILABLE
                      ? 'Die Texte werden in der gewählten Reihenfolge unten ins Textfeld übernommen – prüfen, bei Bedarf korrigieren, dann „Text aufbereiten“. Die Erkennung läuft auf deinem Gerät.'
                      : 'Tipp: Text in den Screenshots markieren und kopieren (Live Text) und oben einfügen – Bild für Bild.'}
                  </Text>
                </View>
              )}
              {!shots.length && !!partial?.photoCandidates.length && <RecipePhoto uri={partial.photoCandidates[0]} label="Gewähltes Bild" style={{ width: 72, height: 72, borderRadius: 12 }} fallback={null} />}
              <Text style={F.tiny}>Mehrere Screenshots pro Rezept möglich (z. B. Zutaten und Zubereitung). Fehlende Mengen werden markiert, nie erfunden.</Text>
            </View>
          )}
          {url && fail && (
            <Button testID="import-idea" icon="bulb-outline" label="Nur Link als Idee speichern" kind="ghost" small onPress={saveIdea} />
          )}
        </View>
      )}

      {phase === 'review' && !savedId && draft && base && adapted && verdict && (
        <View style={{ gap: S.lg }} testID="import-review">
          {wiz && <BackLink label="Text" onPress={() => { setPhase('link'); setWizStep('text'); }} />}
          {dup && (
            <Row testID="import-duplicate" gap={6} style={{ alignItems: 'center', flexWrap: 'wrap' }}>
              <Ionicons name="copy-outline" size={15} color={C.mark} accessibilityElementsHidden />
              <Text style={[F.small, { flex: 1, color: C.ink }]}>Schon vorhanden: „{dup.title}“. Speichern legt ein zweites Rezept an.</Text>
              <Button testID="import-open-duplicate" small kind="soft" label="Vorhandenes öffnen" onPress={() => { ui.close(); ui.openRecipe(dup.id, { force: true }); }} />
            </Row>
          )}
          {/* Foto (mit Quelle) + alternative Bildauswahl */}
          <View style={{ gap: S.sm }}>
            <View>
              {photo ? (
                <RecipePhoto testID="import-photo" uri={photo} label={`Foto: ${title}`} style={{ width: '100%', aspectRatio: 16 / 9, borderRadius: 20, backgroundColor: C.sandDeep }} fallback={null} />
              ) : (
                <View style={{ alignItems: 'center', backgroundColor: C.sandDeep, borderRadius: 20, paddingVertical: S.md }}>
                  <FoodThumb recipe={base} size={140} radius={70} />
                </View>
              )}
              {draft.site && (
                <View testID="import-source-badge" style={{ position: 'absolute', left: 12, bottom: 12, backgroundColor: 'rgba(19,38,58,0.55)', borderRadius: R.pill, paddingHorizontal: 12, paddingVertical: 5 }}>
                  <Text style={{ fontFamily: FONT[600], fontSize: 14, color: C.white }}>{draft.site}</Text>
                </View>
              )}
            </View>
            {(draft.photoCandidates.length > 1 || !photo) && (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
                {draft.photoCandidates.length > 1 &&
                  draft.photoCandidates.map((u, i) => (
                    <Pressable key={u} testID={`import-photo-${i}`} accessibilityRole="radio" aria-checked={u === photo} accessibilityLabel={`Bild ${i + 1}`} onPress={() => setPhoto(u)}>
                      <RecipePhoto uri={u} style={{ width: 56, height: 56, borderRadius: 12, borderWidth: 3, borderColor: u === photo ? C.navy : 'transparent' }} fallback={null} />
                    </Pressable>
                  ))}
                <Pressable testID="import-own-photo" accessibilityRole="button" accessibilityLabel="Eigenes Foto wählen" onPress={pickPhoto} style={{ width: 56, height: 56, borderRadius: 12, backgroundColor: C.white, alignItems: 'center', justifyContent: 'center' }}>
                  <Ionicons name="camera-outline" size={22} color={C.navy} />
                </Pressable>
              </ScrollView>
            )}
          </View>

          <View style={{ gap: S.md }}>
            <TextInput
              testID="import-title"
              accessibilityLabel="Rezeptname"
              value={title}
              onChangeText={(v) => setTitle(v.replace(/\n+/g, ' '))}
              placeholder="Rezeptname"
              placeholderTextColor={C.placeholder}
              // lange Namen vollständig lesbar (umbrechen statt abschneiden)
              multiline
              blurOnSubmit
              submitBehavior="blurAndSubmit"
              onContentSizeChange={(e) => setTitleH(Math.max(36, Math.ceil(e.nativeEvent.contentSize.height)))}
              style={{ fontFamily: FONT[700], fontSize: 30, lineHeight: 36, color: C.navy, padding: 0, letterSpacing: -0.4, height: titleH, textAlignVertical: 'top' }}
            />
            <ConfirmedCats cats={confirmedCategories(cats)} testID="import-cats" />
            {openCategories(cats).length > 0 && (
              <Text style={[F.tiny, { color: C.muted }]} testID="import-cats-open">
                {openCategories(cats).length} Merkmal{openCategories(cats).length === 1 ? '' : 'e'} nicht eindeutig – nach dem Speichern unter „Bearbeiten“ prüfen.
              </Text>
            )}
            <Row gap={18} testID="import-meta" style={{ alignItems: 'center' }}>
              {draft.minutes ? (
                <Row gap={6} style={{ alignItems: 'center' }}>
                  <Ionicons name="time-outline" size={19} color={C.navy} />
                  <Text style={[F.body, F.num]}>{draft.minutes} Min.</Text>
                </Row>
              ) : null}
              {cake ? (
                <Row gap={6} style={{ alignItems: 'center' }}>
                  <Ionicons name="pie-chart-outline" size={19} color={C.navy} />
                  <Text style={[F.body, F.num]} testID="import-cake-pieces">{CAKE_LABEL}</Text>
                </Row>
              ) : batch ? (
                <Row gap={6} style={{ alignItems: 'center' }}>
                  <Ionicons name="albums-outline" size={19} color={C.navy} />
                  <Text style={[F.body, F.num]} testID="import-batch">Rezeptmenge: Originalmenge{servingsSet ? ` (laut Quelle ${servings} Portionen)` : ''}</Text>
                </Row>
              ) : (
              <Row gap={4} style={{ alignItems: 'center' }}>
                <Ionicons name="people-outline" size={19} color={C.navy} />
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
                  format={(v) => `${v} ${v === 1 ? 'Portion' : 'Portionen'}`}
                />
              </Row>
              )}
              {draft.site && !photo && <Text style={[F.small, { color: C.muted }]}>{draft.site}</Text>}
            </Row>
            {draft.missing.length > 0 && <Text style={[F.tiny, { color: C.ink }]}>Nicht in der Quelle: {draft.missing.join(', ')} – bitte prüfen.</Text>}
            {!servingsSet && !cake && !batch && (
              <Row gap={8}>
                <Text style={[F.tiny, { color: C.ink, flex: 1 }]}>Portionszahl steht nicht in der Quelle – bitte festlegen.</Text>
                <Button testID="import-servings-ok" small kind="soft" label={`${servings} passt`} onPress={() => setServingsSet(true)} />
              </Row>
            )}
          </View>

          {batch ? <BatchNutritionCard recipe={adapted} factor={1} testID="import-nutrition" /> : <NutritionFocus recipe={{ ...adapted, servings: sv }} need={{ protein: need.protein, kcal: need.kcal }} testID="import-nutrition" />}

          <ProfileCard verdict={verdict} testID="import-status" />

          <View style={{ gap: 6 }} testID="import-ingredients">
            <Text style={F.h3}>{adapted.ingredients.some(amountMissing) ? 'Zutaten überprüfen' : 'Zutaten'}</Text>
            {altSuggestions.length > 0 && <AltToggle testID="import-alts-toggle" on={altMode} onPress={() => { setAltMode(!altMode); setOpenAlt(undefined); }} />}
            {adapted.ingredients.map((i) => {
              const missing = amountMissing(i);
              const flag = missing ? 'Menge fehlt' : !i.foodId ? 'Nährwerte unbekannt' : undefined;
              // Menge, Einheit und Name unabhängig: nur geänderte Angaben werden übernommen
              const saveAmount = (amount: number | undefined, unit: Unit, name?: string) => {
                setDraft((d) =>
                  d
                    ? {
                        ...d,
                        ingredients: d.ingredients.map((x) => {
                          if (x.id !== i.id) return x;
                          const n = { ...x, amount: noFixedAmount(unit) ? undefined : amount, unit, issues: x.issues.filter((t) => !/menge|mengenangabe|belieben/i.test(t)) };
                          if (name === undefined) return n;
                          const food = matchFood(name);
                          return { ...n, name, foodId: food?.id, issues: food ? n.issues.filter((t) => !/Nährwert/.test(t)) : n.issues };
                        }),
                      }
                    : d,
                );
                setEditIng(undefined);
              };
              const removeIng = () => {
                setDraft((d) => (d ? { ...d, ingredients: d.ingredients.filter((x) => x.id !== i.id) } : d));
                setEditIng(undefined);
              };
              // fehlende Menge: kompakte Karte mit Menge, Einheit und unverbindlichem Vorschlag – direkt sichtbar
              if (missing && draftIng(i.id))
                return (
                  <View key={i.id} testID={`import-ing-${i.id}`} style={{ gap: S.sm, paddingBottom: 6 }}>
                    <AmountFixCard ing={draftIng(i.id)!} missing servings={sv} text={draft.steps.join('\n')} tid={i.id} onSave={saveAmount} onRemove={removeIng} />
                  </View>
                );
              const alt = altFor[i.id];
              const picked = picks[i.id];
              const hints = mergeHints(picked?.props, ingredientHints(i, rules));
              return (
                <View key={i.id} testID={`import-ing-${i.id}`} style={{ gap: S.sm, borderBottomWidth: 1, borderBottomColor: C.line, paddingBottom: 6 }}>
                  <Row style={{ flexWrap: 'nowrap', alignItems: 'center' }}>
                    {/* Menge direkt hier ergänzen oder korrigieren (z. B. „Menge fehlt“ aus Bring!-Screenshots) */}
                    <Pressable
                      testID={`import-amount-${i.id}`}
                      accessibilityRole="button"
                      accessibilityLabel={i.amount !== undefined ? `Menge von ${i.name} ändern: ${fmtAmount(i.amount, i.unit)}` : `Menge für ${i.name} ergänzen`}
                      onPress={() => setEditIng(editIng === i.id ? undefined : i.id)}
                      hitSlop={6}
                      style={{ width: 92 }}
                    >
                      {noFixedAmount(i.unit) ? (
                        <Ionicons name="create-outline" size={18} color={C.navy} />
                      ) : i.amount !== undefined ? (
                        <Text style={[F.body, F.num, { fontFamily: FONT[700], textDecorationLine: 'underline', textDecorationStyle: 'dotted' }]}>{fmtAmount(i.amount, i.unit)}</Text>
                      ) : (
                        <View style={{ flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 2, paddingHorizontal: 8, paddingVertical: 4, borderRadius: R.pill, borderWidth: 1.5, borderColor: C.navy }}>
                          <Ionicons name="add" size={14} color={C.navy} />
                          <Text style={{ fontFamily: FONT[700], fontSize: 13, color: C.navy }}>Menge</Text>
                        </View>
                      )}
                    </Pressable>
                    {/* Name antippen: Zutat, Menge und Einheit korrigieren */}
                    <Pressable testID={`import-name-${i.id}`} accessibilityRole="button" accessibilityLabel={`${i.name} bearbeiten`} onPress={() => setEditIng(editIng === i.id ? undefined : i.id)} style={{ flex: 1 }}>
                      <Text style={F.body}>
                        {i.name}
                        {noFixedAmount(i.unit) && <Text>{` – ${TO_TASTE}`}</Text>}
                        {hints.length > 0 && <Text style={[F.small, { color: C.muted }]}>{'  '}{hintText(hints)}</Text>}
                      </Text>
                    </Pressable>
                    {flag && <Tag label={flag} tone="warn" />}
                    {alt && (altMode || picked) && (
                      <IconButton testID={`import-alt-${i.id}`} icon={picked ? 'swap-horizontal' : 'swap-horizontal-outline'} bg={picked ? C.coast : undefined} label={`Alternative für ${alt.from} wählen${picked ? `, ersetzt durch ${picked.name}` : ''}`} onPress={() => setOpenAlt(openAlt === i.id ? undefined : i.id)} />
                    )}
                  </Row>
                  {editIng === i.id && draftIng(i.id) && (
                    <AmountFixCard key={i.id} ing={draftIng(i.id)!} missing={false} autoFocus servings={sv} text={draft.steps.join('\n')} tid={i.id} onSave={saveAmount} onRemove={removeIng} onCancel={() => setEditIng(undefined)} />
                  )}
                  {alt && openAlt === i.id && (
                    <AltWheel
                      s={alt}
                      testID={`import-alt-wheel-${i.id}`}
                      initial={picked ? optKey(picked) : alt.preferred !== undefined ? optKey(alt.options[alt.preferred]) : undefined}
                      onConfirm={(o) => {
                        setPicks((p) => {
                          const n = { ...p };
                          if (o.original) delete n[i.id];
                          else n[i.id] = o;
                          return n;
                        });
                        setOpenAlt(undefined);
                      }}
                    />
                  )}
                </View>
              );
            })}
          </View>
          {draft.steps.length > 0 && (
            <View style={{ gap: 8 }} testID="import-steps-list">
              <Text style={F.h3}>Zubereitung</Text>
              <SortableList
                testID="import-steps-sort"
                keys={stepKeys}
                handleLabel={(i) => `Schritt ${i + 1} verschieben`}
                onMove={(from, to) => {
                  setStepKeys((k) => moveItem(k, from, to));
                  setDraft((d) => (d ? { ...d, steps: moveItem(d.steps, from, to) } : d));
                }}
                renderItem={(i, handle) => (
                  <Row gap={S.sm} style={{ flexWrap: 'nowrap', alignItems: 'center', backgroundColor: C.sand }}>
                    <Text testID={`import-step-num-${i}`} style={[F.small, { fontFamily: FONT[800], color: C.navy, width: 20 }]}>{i + 1}</Text>
                    <Text testID={`import-step-${i}`} style={[F.body, { flex: 1 }]}>{adapted.steps[i] ?? draft.steps[i]}</Text>
                    {handle}
                  </Row>
                )}
              />
            </View>
          )}
          <Pressable
            testID="import-edit"
            accessibilityRole="button"
            onPress={() => ui.open({ type: 'editor', planFor: s.planFor, draft: { ...draft, catOverrides: overrides, title, servings: cake ? CAKE_PIECES : servingsSet ? servings : batch ? 1 : draft.servings, photoUri: photo, kinds, mealTypes: slotsOfKinds(kinds), moments: cleanMoments(moments) } })}
            style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}
          >
            <Ionicons name="create-outline" size={18} color={C.navy} />
            <Text style={[F.small, { color: C.navy, textDecorationLine: 'underline' }]}>Zutaten oder Schritte korrigieren</Text>
          </Pressable>

          <View style={{ gap: S.md }} testID="import-kinds">
            <Text style={[F.h2, { fontFamily: FONT[600] }]}>Rezeptart auswählen</Text>
            <Row gap={8}>
              {KINDS.map((k) => (
                <PillChoice key={k} testID={`import-kind-${k}`} label={KIND_LABEL[k]} on={kinds.includes(k)} onPress={() => setKinds(kinds.includes(k) ? kinds.filter((x) => x !== k) : [...kinds, k])} />
              ))}
            </Row>
          </View>
          <View style={{ gap: S.sm }} testID="import-moments">
            <Text style={[F.h2, { fontFamily: FONT[600] }]}>Genussmomente (optional)</Text>
            <Text style={F.small}>{sugMoments ? 'Vorschlag aus Titel und Rezeptart (✦) – bitte bestätigen oder ändern.' : 'Für besondere Anlässe, Gastgeben und Buffet – erscheint zusätzlich unter „Genussmomente“.'}</Text>
            <MomentPicker value={moments} onChange={setMoments} all={Object.values(allRecipes)} suggested={sugMoments} testID="import-moments-picker" />
          </View>
          {famOk && (
            <Row>
              <PillChoice testID="import-to-me" label="Meine Rezepte" on={!toFamily} onPress={() => setToFamily(false)} />
              <PillChoice testID="import-to-family" label="Familie" on={toFamily} onPress={() => setToFamily(true)} />
            </Row>
          )}
          {!wiz && (
            <Pressable testID="import-restart" accessibilityRole="button" onPress={() => { setPhase('link'); setDraft(undefined); }}>
              <Text style={[F.tiny, { textDecorationLine: 'underline' }]}>Anderen Link importieren</Text>
            </Pressable>
          )}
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

/** Häufige Einheiten für die schnelle Korrektur beim Import */
