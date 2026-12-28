import { Ionicons } from '@expo/vector-icons';
import { cakeLabel, cakePieces } from '../../domain/cake';
import { groupIngredients, groupNames, hasGroups, moveToGroup, newGroupName, renameGroup, shiftGroup } from '../../domain/ingredientGroups';
import { checkAgainstSource } from '../../domain/textAi';
import * as Clipboard from 'expo-clipboard';
import { keepImportedPhoto, savePhoto } from '../../media/photos';
import { swapPhoto } from '../../domain/photos';
import { RecipePhoto } from '../RecipePhoto';
import * as ImagePicker from 'expo-image-picker';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Image, Linking, Platform, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { analyzeTextWithAI, canRead, readImages, visionReady } from '../recognize';
import { ScanExtras, markUnsure, scanLevel, scanText, textToDraft } from '../../domain/recipeScan';
import { TextInfo, TextNutrition, checkTextNutrition } from '../../domain/textImport';
import { checkSourceNutrition, ingredientBasis, recipeNutrition } from '../../domain/nutrition';
import { applyAlternatives, profileVerdict } from '../../domain/alternatives';
import { CatId, DIET_CATS, KIND_LABEL, RecipeKind, classifyRecipe, confirmedCategories, dietConflicts, slotsOfKinds, suggestKinds } from '../../domain/classify';
import { uid } from '../../domain/dates';
import { UnclearLine, fetchInstagramOEmbed, ideaFromLink, parseIngredientLine } from '../../domain/instagram';
import { computeNeeds } from '../../domain/needs';
import { Recipe, Unit } from '../../domain/types';
import { planAfterSave } from '../hooks';
import { amountMissing, fmtAmount, fmtIngredientLine, noFixedAmount } from '../../domain/units';
import { matchFood } from '../../domain/foods';
import { AmountFixCard } from '../AmountFix';
import { BatchNutritionCard } from '../moments';
import { AddLink, DietChips, FoodMapList, Fold, IngLine, KindChips, ListCard, OpenItem, ReviewStatus, SectionHead, StepItem, StepList, useJump, useUndo } from '../recipeForm';
import { Moments, cleanMoments, suggestMoments } from '../../domain/moments';
import { isBatch } from '../../domain/quantity';
import { ImportError, ImportFailure, WebDraft, detectSource, draftFromText, extractUrl, importFromUrl, siteName } from '../../domain/webImport';
import { useFamily } from '../../store/family';
import { useStore } from '../../store/store';
import { AutoGrowInput, Button, IconButton, Chip, Field, Notice, Row, Sheet, Stepper } from '../components';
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
  o: { title: string; servings: number; pieces?: number; bakeware?: Recipe['bakeware']; sourceNutrition?: Recipe['sourceNutrition']; photo?: string; kinds: RecipeKind[]; catOverrides?: Recipe['catOverrides']; moments?: Moments; presentation?: Recipe['presentation']; notes?: string[]; extras?: ScanExtras; description?: string; storage?: string; tags?: string[]; manualPerServing?: Recipe['manualPerServing'] },
  now = Date.now(),
): Recipe => ({
  id: uid('r'),
  title: o.title.trim() || 'Importiertes Rezept',
  photoUri: o.photo,
  photoCandidates: d.photoCandidates.length > 1 ? d.photoCandidates : undefined,
  servings: o.servings,
  pieces: o.pieces,
  bakeware: o.bakeware,
  times: o.extras?.info?.times && Object.keys(o.extras.info.times).length ? o.extras.info.times : undefined,
  temps: o.extras?.info?.temps.length ? o.extras.info.temps : undefined,
  sourceNutrition: o.sourceNutrition,
  ingredients: d.ingredients.filter((i) => i.name.trim()).map(({ issues: _i, raw: _r, ...rest }) => rest),
  steps: d.steps,
  minutes: d.minutes,
  bakeTime: o.extras?.bakeTime,
  temperature: o.extras?.temperature,
  category: o.kinds[0] ? KIND_LABEL[o.kinds[0]] : 'Sonstiges',
  mealTypes: slotsOfKinds(o.kinds),
  kinds: o.kinds,
  tags: o.tags ?? [],
  favorite: false,
  description: o.description?.trim() || undefined,
  storage: o.storage?.trim() || undefined,
  manualPerServing: o.manualPerServing,
  sourceUrl: d.sourceUrl,
  importInfo: { from: d.from === 'text' ? 'text' : d.from, taken: d.taken, missing: d.missing, site: d.site },
  catOverrides: o.catOverrides,
  moments: cleanMoments(o.moments),
  occasion: o.kinds.includes('finger') ? { finger: true } : undefined,
  presentation: o.presentation,
  notes: o.notes?.length ? o.notes : undefined,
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
  // Bilderkennung: KI (angemeldet, Server eingerichtet) oder Texterkennung auf dem Gerät (Web)
  const OCR_AVAILABLE = canRead();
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
  // „Aus Text erstellen“: eigene, schlanke Ansicht (Text einfügen → Entwurf prüfen → speichern)
  const textStart = s.start === 'text';
  const [textMode, setTextMode] = useState(!!text || s.start === 'bring' || s.start === 'shots' || textStart);
  // aus dem Text herausgelöste Zusatzinformationen (gemeinsame Rezeptanalyse)
  const [info, setInfo] = useState<TextInfo | undefined>();
  const [description, setDescription] = useState('');
  const [storage, setStorage] = useState('');
  const [infoOpen, setInfoOpen] = useState(false);
  const [manualN, setManualN] = useState<Recipe['manualPerServing']>();
  // Stückzahl und Backform laut Vorlage („1 Springform (26 cm), 12 Stücke“)
  const [pieces, setPieces] = useState<number | undefined>();
  const [bakeware, setBakeware] = useState<Recipe['bakeware']>();
  // Zutatenstand der Vorlage: Nährwerte „laut Rezeptvorlage“ gelten nur, solange die Zutaten unverändert sind
  const [srcBasis, setSrcBasis] = useState('');
  // Gruppe, deren Name gerade bearbeitet wird
  const [editGroup, setEditGroup] = useState<{ from: string; to: string } | undefined>();
  // eingefügter Originaltext (für die genauere Analyse und die Gegenprobe)
  const [srcText, setSrcText] = useState('');
  const [aiBusy, setAiBusy] = useState(false);
  const [aiUsed, setAiUsed] = useState(false);
  const [phase, setPhase] = useState<Phase>('link');
  const [fail, setFail] = useState<string | undefined>();
  const [failUrl, setFailUrl] = useState<string | undefined>();
  const [shots, setShots] = useState<string[]>([]);
  const [ocrStep, setOcrStep] = useState<number | undefined>();
  const [partial, setPartial] = useState<WebDraft | undefined>();
  const [draft, setDraft] = useState<WebDraft | undefined>();
  // genau eine Zutat bzw. ein Schritt ist zur Bearbeitung geöffnet
  const [editIng, setEditIng] = useState<string | undefined>();
  const [openStep, setOpenStep] = useState<string | undefined>();
  const draftIng = (id: string) => draft?.ingredients.find((x) => x.id === id);
  // Zubereitungsschritte mit stabilen Schlüsseln (Bearbeiten, Verschieben per Ziehgriff)
  const [stepItems, setStepItems] = useState<StepItem[]>([]);
  // nicht eindeutig zugeordnete Zeilen und sonstige Rezeptinformationen
  const [unclear, setUnclear] = useState<UnclearLine[]>([]);
  const [notes, setNotes] = useState<string[]>([]);
  const [ingOpen, setIngOpen] = useState(true);
  const [stepsOpen, setStepsOpen] = useState(true);
  const [presOpen, setPresOpen] = useState(false);
  const [nutrOpen, setNutrOpen] = useState(false);
  const [presText, setPresText] = useState('');
  const [presPhotos, setPresPhotos] = useState<string[]>([]);
  const [momentsOn, setMomentsOn] = useState(false);
  const { ref: jumpRef, jump } = useJump();
  const undo = useUndo('import-undo');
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
  // bereinigte Texte und Rohtexte aller gelesenen Screenshots – für das Zusammenführen und „Originaltext anzeigen“
  const ocrParts = useRef<string[]>([]);
  const rawParts = useRef<string[]>([]);
  const lastAuto = useRef('');
  const [rawText, setRawText] = useState('');
  // gemeinsame Bildverarbeitung: Zeiten/Temperatur aus dem Text, unsicher gelesene Wörter, Lesbarkeitshinweis
  const [extras, setExtras] = useState<ScanExtras>({});
  const unsureWords = useRef<string[]>([]);
  const [scanHint, setScanHint] = useState<string | undefined>();
  const [rawOpen, setRawOpen] = useState(false);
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
    // Genussmomente nur auf Wunsch: Vorschlag (✦) am Chip, Unterkategorien erst nach Auswahl
    setMomentsOn(false);
    setStepItems(merged.steps.map((text) => ({ id: uid('s'), text })));
    setUnclear(merged.unclear ?? []);
    setNotes(merged.notes ?? []);
    setEditIng(undefined);
    setOpenStep(undefined);
    setPicks({});
    setOverrides(undefined);
    setFail(undefined);
    setPhase('review');
  };

  /** Rezepttext → Entwurf über die gemeinsame Aufbereitung (wie beim Anlegen aus Fotos) */
  const acceptText = (t: string, src?: string, photo0?: string, original?: string) => {
    const { draft: d, extras: x } = textToDraft(t, src, photo0);
    markUnsure(d, unsureWords.current);
    // KI-gegliederter Text: Gegenprobe mit dem Original – nichts Erfundenes wird stillschweigend übernommen
    if (original) checkAgainstSource(d.ingredients, original);
    setSrcText(original ?? t);
    setAiUsed(!!original);
    setExtras(x);
    if (x.presentation && !presText.trim()) setPresText(x.presentation);
    const inf = x.info;
    // Alternativen, Tipps und Meal-Prep-Hinweise als Rezeptinformationen (weder Zutat noch Schritt)
    const extra = inf ? [...inf.alternatives.map((a) => `Alternative: ${a}`), ...(inf.mealPrep ? [`Meal Prep: ${inf.mealPrep}`] : []), ...inf.tips.map((a) => `Tipp: ${a}`)] : [];
    accept({ ...d, notes: [...(d.notes ?? []), ...extra] });
    setInfo(inf);
    setPieces(inf?.yield.pieces);
    setBakeware(inf?.yield.form ? { form: inf.yield.form, size: inf.yield.size } : undefined);
    // Stückzahl oder Portionen laut Text: keine Rückfrage
    if (inf?.yield.pieces || inf?.yield.servings) {
      setServings(inf.yield.servings ?? inf.yield.pieces!);
      setServingsSet(true);
    }
    setSrcBasis(ingredientBasis(d.ingredients));
    setEditGroup(undefined);
    setDescription(inf?.description ?? '');
    setStorage(inf?.storage ?? '');
    setManualN(undefined);
    // ausdrücklich genannte Kategorien ergänzen den Vorschlag (Mehrfachzuordnung)
    const k0 = suggestKinds({ title: d.title, ingredients: d.ingredients, servings: d.servings ?? 2, steps: d.steps });
    const k = [...new Set([...(inf?.kinds ?? []), ...k0])];
    setKinds(k);
    // passende Anlässe aus Text und Beschreibung vorschlagen (nur Vorschlag, Genussmomente bleiben aus)
    const sm = suggestMoments({ title: d.title, tags: [...(inf?.occasions ?? []), inf?.description ?? ''], kinds: k });
    setSugMoments(sm);
    setMoments(sm ?? { occasions: [], types: [] });
    if (textStart) {
      // vollständig Erkanntes zugeklappt – nur Bereiche mit offenen Angaben sind geöffnet
      setIngOpen(!d.ingredients.length || d.ingredients.some((i) => amountMissing(i) || !i.name.trim() || i.issues.some((t) => /Unterschiedliche Mengen|Unsicher|Nicht im eingefügten/.test(t))));
      setStepsOpen(!d.steps.length);
    }
  };

  /**
   * Text → Entwurf: zuerst die Analyse auf dem Gerät. Bleibt dort etwas offen (und ist der Prepmeup-Server eingerichtet
   * und du angemeldet), gliedert die KI den Text inhaltlich – das Ergebnis läuft durch dieselbe Analyse und Gegenprobe.
   * Jeder Fehler ⇒ Ergebnis vom Gerät.
   */
  const runText = async (t: string, force = false) => {
    const local = textToDraft(t);
    const weak =
      local.draft.ingredients.length < 3 ||
      !local.draft.steps.length ||
      (local.draft.unclear?.length ?? 0) > 0 ||
      local.draft.ingredients.some((i) => amountMissing(i) || !i.foodId);
    if (!visionReady() || (!force && !weak)) return acceptText(t);
    const run = ++busy.current;
    setAiBusy(true);
    try {
      const canon = await analyzeTextWithAI(t);
      if (run === busy.current) acceptText(canon, undefined, undefined, t);
    } catch {
      if (run === busy.current) {
        if (!draft || !force) acceptText(t);
        ui.showToast('Genauere Analyse gerade nicht möglich – Ergebnis vom Gerät');
      }
    } finally {
      if (run === busy.current) setAiBusy(false);
    }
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
    else if (text) acceptText(text, shared);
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
      // Screenshots: ganzes Bild lesen (kein Zuschnitt) – gemeinsame Bilderkennung wie beim Foto-Rezept
      const { pages: res, notice } = await readImages(
        todo.map((uri) => ({ uri, width: 0, height: 0 })),
        setOcrStep,
      );
      if (notice) ui.showToast(notice);
      const fresh = res.map((r) => r.text).filter(Boolean);
      ocrParts.current.push(...fresh);
      rawParts.current.push(...res.map((r) => r.raw).filter(Boolean));
      unsureWords.current.push(...res.flatMap((r) => r.unsure ?? []));
      setRawText(rawParts.current.join('\n\n— — —\n\n'));
      setScanHint(scanLevel(res).hint);
      // alle Screenshots gemeinsam auswerten (gemeinsame Kette): Beschreibung + Zutatenübersicht abgleichen, Dubletten entfernen
      const all = scanText(ocrParts.current);
      if (!fresh.length) ui.showToast('In den Screenshots wurde kein Text erkannt – bitte Text einfügen');
      else
        setText((t) => {
          // unveränderter automatischer Text ⇒ neu zusammenführen; eigene Korrekturen bleiben erhalten
          if (!t.trim() || t === lastAuto.current) {
            lastAuto.current = all;
            return all;
          }
          return [t.trim(), scanText(fresh)].join('\n\n');
        });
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
  const sv = cake ? cakePieces({ pieces }) : batch && !servingsSet ? 1 : servings;
  // Nährwerte laut Rezeptvorlage: gesamt und pro Stück/Portion getrennt (nie doppelt gezählt)
  const srcSets = info?.nutritionSets ?? [];
  const pick = (n?: TextNutrition) => (n ? { kcal: n.kcal, protein: n.protein, carbs: n.carbs, fat: n.fat, fiber: n.fiber } : undefined);
  const sourceNutrition: Recipe['sourceNutrition'] = srcSets.length
    ? { total: pick(srcSets.find((n) => n.per === 'recipe')), perServing: pick(srcSets.find((n) => n.per !== 'recipe')), basis: srcBasis }
    : undefined;
  const steps = useMemo(() => stepItems.map((x) => x.text.trim()).filter(Boolean), [stepItems]);
  const presentation = presText.trim() || presPhotos.length ? { text: presText.trim() || undefined, photos: presPhotos.length ? presPhotos : undefined } : undefined;
  const base = useMemo(
    () =>
      draft
        ? toRecipe({ ...draft, steps }, { title, servings: sv, pieces: cake ? cakePieces({ pieces }) : pieces, bakeware, sourceNutrition, photo, kinds, catOverrides: overrides, moments: momentsOn ? moments : undefined, presentation, notes: [...notes, ...unclear.map((u) => u.text)], extras, description, storage, tags: info?.mealPrep ? ['Meal Prep'] : [], manualPerServing: manualN })
        : undefined,
    [draft, steps, title, sv, photo, kinds, overrides, moments, momentsOn, presText, presPhotos, notes, unclear, extras, description, storage, info, manualN, pieces, bakeware, srcBasis], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const setOverride = (id: CatId, v: boolean | undefined) => {
    const next = { ...(overrides ?? {}) };
    if (v === undefined) delete next[id];
    else next[id] = v;
    setOverrides(Object.keys(next).length ? next : undefined);
  };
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

  // ── Zutaten ⇄ Zubereitung verschieben (ohne Textverlust, mit „Rückgängig“) ──
  const snapshot = () => {
    const d = draft;
    const st = stepItems;
    const un = unclear;
    const no = notes;
    const pk = picks;
    return () => {
      setDraft(d);
      setStepItems(st);
      setUnclear(un);
      setNotes(no);
      setPicks(pk);
    };
  };
  const ingToStep = (id: string) => {
    const ing = draftIng(id);
    if (!ing || !draft) return;
    const back = snapshot();
    // vollständiger Originaltext der Zeile (Screenshot/Text), sonst die aktuelle Angabe
    const text = (ing.raw ?? fmtIngredientLine(ing)).trim();
    setDraft({ ...draft, ingredients: draft.ingredients.filter((x) => x.id !== id) });
    setPicks((p) => {
      const n = { ...p };
      delete n[id];
      return n;
    });
    setStepItems((cur) => [...cur, { id: uid('s'), text }]);
    setEditIng(undefined);
    setStepsOpen(true);
    undo.offer('Zur Zubereitung verschoben', back);
  };
  const stepToIng = (item: StepItem) => {
    if (!draft) return;
    const back = snapshot();
    // Menge, Einheit und Name neu erkennen – zur Bestätigung geöffnet
    const ing = parseIngredientLine(item.text);
    setStepItems((cur) => cur.filter((x) => x.id !== item.id));
    setDraft({ ...draft, ingredients: [...draft.ingredients, ing] });
    setOpenStep(undefined);
    setIngOpen(true);
    setEditIng(ing.id);
    undo.offer('Zu den Zutaten verschoben', back);
  };
  const resolveUnclear = (u: UnclearLine, as: 'ing' | 'step' | 'info' | 'drop') => {
    if (!draft) return;
    const back = snapshot();
    setUnclear((cur) => cur.filter((x) => x.id !== u.id));
    if (as === 'ing') {
      const ing = parseIngredientLine(u.text);
      setDraft({ ...draft, ingredients: [...draft.ingredients, ing] });
      setIngOpen(true);
      if (amountMissing(ing)) setEditIng(ing.id);
    } else if (as === 'step') setStepItems((cur) => [...cur, { id: uid('s'), text: u.text }]);
    else if (as === 'info') setNotes((cur) => [...cur, u.text]);
    undo.offer(as === 'drop' ? 'Zeile entfernt' : as === 'info' ? 'Als Rezeptinformation übernommen' : as === 'ing' ? 'Als Zutat übernommen' : 'Als Schritt übernommen', back);
  };
  const addIngredient = (group?: string) => {
    if (!draft) return;
    // neue Zutat in der letzten (bzw. gewünschten) Gruppe
    const g = group ?? (hasGroups(draft.ingredients) ? groupIngredients(draft.ingredients).at(-1)?.name || undefined : undefined);
    const ing = { id: uid('i'), name: '', unit: 'Stück' as Unit, issues: [] as string[], raw: '', group: g };
    setDraft({ ...draft, ingredients: [...draft.ingredients, ing] });
    setIngOpen(true);
    setEditIng(ing.id);
  };
  // neue Gruppe: mit einer ersten, leeren Zutat; der Name ist direkt zur Eingabe geöffnet
  const addGroup = () => {
    if (!draft) return;
    const n = newGroupName(draft.ingredients);
    addIngredient(n);
    setEditGroup({ from: n, to: '' });
  };
  const commitGroup = () => {
    const eg = editGroup;
    if (!eg) return;
    setEditGroup(undefined);
    const to = eg.to.trim();
    // leer gelassen: neue Gruppe behält den Platzhalternamen, bestehende Gruppe bleibt unverändert
    if (!to || to === eg.from) return;
    setDraft((d) => (d ? { ...d, ingredients: renameGroup(d.ingredients, eg.from, to) } : d));
  };
  const openAt = (key: string, then?: () => void) => {
    then?.();
    setTimeout(() => jump(key), 60);
  };

  const grouped = !!draft && hasGroups(draft.ingredients);
  // ── offene Angaben: immer aus dem aktuellen Bearbeitungsstand berechnet ──
  const conflicts = useMemo(() => dietConflicts(cats), [cats]);
  const openItems: OpenItem[] = !draft
    ? []
    : [
        ...(!title.trim() ? [{ key: 'title', label: 'Rezeptname ergänzen', onPress: () => openAt('title') }] : []),
        ...(!servingsSet && !cake && !batch ? [{ key: 'servings', label: 'Portionen festlegen', onPress: () => openAt('meta') }] : []),
        ...(!kinds.length ? [{ key: 'kinds', label: 'Rezeptart wählen', onPress: () => openAt('kinds') }] : []),
        ...(!draft.ingredients.length ? [{ key: 'ings', label: 'Zutaten ergänzen', onPress: () => openAt('ings', () => setIngOpen(true)) }] : []),
        ...draft.ingredients
          .filter((i) => amountMissing(i) || !i.name.trim())
          .map((i) => ({ key: `ing-${i.id}`, label: i.name.trim() ? `Menge fehlt: ${i.name}` : 'Zutat ohne Namen', onPress: () => openAt(`ing-${i.id}`, () => { setIngOpen(true); setEditIng(i.id); }) })),
        // gezielte Prüfhinweise: unterschiedliche Mengen in Beschreibung und Zutatenübersicht
        ...draft.ingredients
          .filter((i) => !amountMissing(i) && i.issues.some((t) => /Unterschiedliche Mengen/.test(t)))
          .map((i) => ({ key: `ing-${i.id}`, label: `${i.name}: unterschiedliche Mengen erkannt`, onPress: () => openAt(`ing-${i.id}`, () => { setIngOpen(true); setEditIng(i.id); }) })),
        ...draft.ingredients
          .filter((i) => !amountMissing(i) && i.issues.some((t) => /Nicht im eingefügten/.test(t)))
          .map((i) => ({ key: `ing-${i.id}`, label: `${i.name}: nicht im Text gefunden`, onPress: () => openAt(`ing-${i.id}`, () => { setIngOpen(true); setEditIng(i.id); }) })),
        ...unclear.map((u) => ({ key: `u-${u.id}`, label: `Zuordnung prüfen: „${u.text.length > 40 ? `${u.text.slice(0, 40)}…` : u.text}“`, onPress: () => openAt('unclear') })),
        ...conflicts.map((c) => ({ key: `diet-${c.id}`, label: `„${c.label}“ passt nicht zu den Zutaten`, onPress: () => openAt('diet') })),
        // im Text genannte Kennzeichnungen: nur Vorschlag – gegen die Zutaten geprüft, bis du sie bestätigst
        ...(info?.claims ?? [])
          .map((id) => ({ id, c: cats.find((x) => x.id === id) }))
          .filter(({ id, c }) => c && overrides?.[id] === undefined && c.state !== 'yes')
          .map(({ id, c }) => ({
            key: `claim-${id}`,
            label: c!.state === 'no' ? `„${c!.label}“ laut Text – Zutaten widersprechen` : `„${c!.label}“ laut Text – bitte prüfen`,
            onPress: () => openAt('diet'),
          })),
        ...(!steps.length ? [{ key: 'steps', label: 'Zubereitung ergänzen', onPress: () => openAt('steps', () => setStepsOpen(true)) }] : []),
      ];

  const pickPresPhoto = async () => {
    try {
      const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.8 });
      if (res.canceled || !res.assets[0]) return;
      const ref = await savePhoto(res.assets[0].uri, { width: res.assets[0].width });
      setPresPhotos((l) => (l.includes(ref) ? l : [...l, ref]));
    } catch (e) {
      ui.showToast(e instanceof Error ? e.message : 'Das Foto konnte nicht gespeichert werden.');
    }
  };

  // Nährwerte aus dem Text nur zum Abgleich mit der Berechnung aus den Zutaten
  const nutrCheck = useMemo(() => {
    if (!info?.nutrition || !adapted || batch) return undefined;
    const n = recipeNutrition({ ...adapted, servings: sv, manualPerServing: undefined });
    // unvollständige Summe: als Mindestwert („mind.“) zeigen statt „unbekannt“ – nichts wird geschätzt oder erfunden
    const calc = Object.fromEntries((['kcal', 'protein', 'carbs', 'fat', 'fiber'] as const).map((k) => [k, n.perServing[k] > 0 || !n.unknown.includes(k) ? Math.round(n.perServing[k] * 10) / 10 : undefined]));
    return checkTextNutrition(info.nutrition, calc, sv, n.unknown);
  }, [info, adapted, sv, batch]);
  // „50 Min. Zubereitung · 70 Min. Backen · Auskühlen“, „180 °C Ober-/Unterhitze · 160 °C Heißluft“
  const tm = info?.times;
  const timeLine = tm
    ? [
        tm.prep && `${tm.approx ? 'ca. ' : ''}${tm.prep} Min. Zubereitung`,
        tm.cook && `${tm.cook} Min. Kochen`,
        tm.bake && `${tm.bake} Min. Backen`,
        tm.rest && `${tm.rest} Min. Ruhen`,
        tm.cool && (tm.cool === true ? 'Auskühlen' : `${tm.cool} Min. Auskühlen`),
        !tm.prep && !tm.cook && !tm.bake && tm.total && `${tm.total} Min. gesamt`,
      ]
        .filter(Boolean)
        .join(' · ')
    : '';
  const tempLine = info?.temps.length ? info.temps.map((t) => `${t.c} °C${t.mode ? ` ${t.mode}` : ''}`).join(' · ') : '';
  const srcWarn = useMemo(() => (sourceNutrition ? checkSourceNutrition(sourceNutrition, sv) : []), [sourceNutrition, sv]);
  const canSave = !!draft && draft.ingredients.some((i) => i.name.trim()) && kinds.length > 0 && !!title.trim() && (servingsSet || cake || batch);

  return (
    <Sheet
      visible
      title={textStart ? (phase === 'review' ? 'Entwurf prüfen' : 'Rezept aus Text erstellen') : 'Rezept importieren'}
      onClose={ui.close}
      testID="import-sheet"
      scrollKey={wiz ? (savedId ? 'done' : phase === 'review' ? 'recipe' : wizStep) : phase}
      footer={
        savedId ? undefined : phase === 'review' ? (
          <>
            {undo.bar}
            <Button testID="import-save" big style={{ flexGrow: 1 }} label="Rezept speichern" kind="accent" disabled={!canSave} onPress={save} />
            <Button testID="import-cancel" big label="Abbrechen" kind="ghost" onPress={ui.close} />
          </>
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
        ) : textStart && !wiz ? (
          <Button testID="import-text-create" big style={{ flexGrow: 1 }} kind="accent" icon="sparkles-outline" label={aiBusy ? 'Rezept wird analysiert …' : 'Rezept erstellen'} disabled={text.trim().length < 10 || aiBusy} onPress={() => (extractUrl(text) && text.trim().split(/\s+/).length === 1 ? (setLink(text.trim()), void analyze(extractUrl(text))) : void runText(text))} />
        ) : wiz && wizStep === 'text' ? (
          <Button testID="import-draft" big style={{ flexGrow: 1 }} kind="accent" icon="sparkles-outline" label="Text optimieren" disabled={text.trim().length < 10} onPress={() => acceptText(text, undefined, partial?.photoCandidates[0])} />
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
            {OCR_AVAILABLE ? `Mehrere Bilder möglich · ${visionReady() ? 'KI-Bilderkennung' : 'Erkennung auf deinem Gerät'} · fehlende Mengen werden markiert, nie erfunden.` : 'Mehrere Bilder möglich · im nächsten Schritt den Text aus den Screenshots einfügen (Live Text).'}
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
          {scanHint ? (
            <Row gap={6} style={{ alignItems: 'flex-start', flexWrap: 'nowrap' }}>
              <Ionicons name="eye-outline" size={15} color={C.navy} style={{ marginTop: 2 }} />
              <Text testID="import-scan-hint" style={[F.tiny, { flex: 1, color: C.navy }]}>{scanHint}</Text>
            </Row>
          ) : null}
          <Field testID="import-caption" label="Erkannter Text" value={text} onChangeText={setText} multiline placeholder={'Titel, Zutaten mit Mengen und Zubereitung'} />
          {rawText ? (
            <View style={{ gap: 6 }}>
              <Pressable testID="import-raw-toggle" accessibilityRole="button" aria-expanded={rawOpen} onPress={() => setRawOpen(!rawOpen)} hitSlop={6} style={{ alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                <Ionicons name={rawOpen ? 'chevron-up' : 'chevron-down'} size={14} color={C.muted} />
                <Text style={[F.tiny, { color: C.muted, textDecorationLine: 'underline' }]}>{rawOpen ? 'Originaltext ausblenden' : 'Originaltext anzeigen'}</Text>
              </Pressable>
              {rawOpen && (
                <Text testID="import-raw" selectable style={[F.tiny, { color: C.muted, backgroundColor: C.card, borderRadius: R.sm, padding: S.sm }]}>
                  {rawText}
                </Text>
              )}
            </View>
          ) : null}
          {!OCR_AVAILABLE && <Button testID="import-paste-text" icon="clipboard-outline" label="Aus Zwischenablage einfügen" kind="soft" small onPress={async () => { try { const t = await Clipboard.getStringAsync(); if (t.trim()) setText([text.trim(), t.trim()].filter(Boolean).join('\n\n')); } catch { ui.showToast('Zwischenablage nicht verfügbar'); } }} />}
        </View>
      )}

      {!wiz && phase !== 'review' && !textStart && <Steps phase={phase} />}

      {textStart && !wiz && phase !== 'review' && (
        <View style={{ gap: S.md }} testID="import-text-view">
          <Text style={[F.body, { color: C.navy }]}>Füge deinen Rezepttext ein. Prepmeup übernimmt den Rest.</Text>
          <AutoGrowInput
            testID="import-text-input"
            value={text}
            onChangeText={setText}
            multiline
            minHeight={280}
            placeholder={'z. B. ein Rezept aus ChatGPT, Claude, deinen Notizen oder WhatsApp – Markdown, Aufzählungen, Tabellen und Emojis sind kein Problem.'}
            placeholderTextColor={C.placeholder}
            accessibilityLabel="Rezepttext"
            style={{ borderRadius: R.md, borderWidth: 1.5, borderColor: C.line, backgroundColor: C.white, padding: 14, fontSize: 16, lineHeight: 22, color: C.navy, fontFamily: FONT[500], textAlignVertical: 'top' }}
          />
          <Row gap={8} style={{ alignItems: 'center' }}>
            <Button
              testID="import-text-paste"
              icon="clipboard-outline"
              label="Aus Zwischenablage einfügen"
              kind="soft"
              small
              onPress={async () => {
                try {
                  const t = await Clipboard.getStringAsync();
                  if (t.trim()) setText(t);
                  else ui.showToast('Die Zwischenablage ist leer');
                } catch {
                  ui.showToast('Zwischenablage nicht verfügbar – bitte manuell einfügen');
                }
              }}
            />
            {text.length > 0 && <Button testID="import-text-clear" icon="close" label="Leeren" kind="ghost" small onPress={() => setText('')} />}
          </Row>
          <Text style={[F.tiny, { color: C.muted }]}>Fehlende Angaben werden markiert, nie erfunden.</Text>
        </View>
      )}

      {!wiz && phase !== 'review' && !textStart && (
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
              {rawText ? (
            <View style={{ gap: 6 }}>
              <Pressable testID="import-raw-toggle" accessibilityRole="button" aria-expanded={rawOpen} onPress={() => setRawOpen(!rawOpen)} hitSlop={6} style={{ alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                <Ionicons name={rawOpen ? 'chevron-up' : 'chevron-down'} size={14} color={C.muted} />
                <Text style={[F.tiny, { color: C.muted, textDecorationLine: 'underline' }]}>{rawOpen ? 'Originaltext ausblenden' : 'Originaltext anzeigen'}</Text>
              </Pressable>
              {rawOpen && (
                <Text testID="import-raw" selectable style={[F.tiny, { color: C.muted, backgroundColor: C.card, borderRadius: R.sm, padding: S.sm }]}>
                  {rawText}
                </Text>
              )}
            </View>
          ) : null}
              <Row>
                <Button testID="import-draft" icon="sparkles-outline" label="Text aufbereiten" kind="accent" disabled={text.trim().length < 10} onPress={() => acceptText(text, url, partial?.photoCandidates[0])} />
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
          {/* 1. kompakter Importstatus */}
          {textStart ? (
            <ReviewStatus testID="import-check" headline="Rezept erkannt" verb="zu ergänzen" inline items={openItems} />
          ) : (
            <ReviewStatus testID="import-check" headline="Rezept importiert" items={openItems} />
          )}
          {dup && (
            <Row testID="import-duplicate" gap={6} style={{ alignItems: 'center', flexWrap: 'wrap' }}>
              <Ionicons name="copy-outline" size={15} color={C.mark} accessibilityElementsHidden />
              <Text style={[F.small, { flex: 1, color: C.ink }]}>Schon vorhanden: „{dup.title}“. Speichern legt ein zweites Rezept an.</Text>
              <Button testID="import-open-duplicate" small kind="soft" label="Vorhandenes öffnen" onPress={() => { ui.close(); ui.openRecipe(dup.id, { force: true }); }} />
            </Row>
          )}
          {/* 2. Foto (mit Quelle) + Titel */}
          <View style={{ gap: S.sm }}>
            <View>
              {photo ? (
                <RecipePhoto testID="import-photo" uri={photo} label={`Foto: ${title}`} style={{ width: '100%', aspectRatio: 16 / 9, borderRadius: 20, backgroundColor: C.sandDeep }} fallback={null} />
              ) : (
                <View style={{ alignItems: 'center', backgroundColor: C.sandDeep, borderRadius: 20, paddingVertical: S.sm }}>
                  <FoodThumb recipe={base} size={96} radius={48} />
                </View>
              )}
              {draft.site && (
                <View testID="import-source-badge" style={{ position: 'absolute', left: 12, bottom: 12, backgroundColor: 'rgba(19,38,58,0.55)', borderRadius: R.pill, paddingHorizontal: 12, paddingVertical: 5 }}>
                  <Text style={{ fontFamily: FONT[600], fontSize: 14, color: C.white }}>{draft.site}</Text>
                </View>
              )}
            </View>
            <Row gap={8} style={{ flexWrap: 'nowrap' }}>
              {draft.photoCandidates.length > 1 &&
                draft.photoCandidates.map((u, i) => (
                  <Pressable key={u} testID={`import-photo-${i}`} accessibilityRole="radio" aria-checked={u === photo} accessibilityLabel={`Bild ${i + 1}`} onPress={() => setPhoto(u)}>
                    <RecipePhoto uri={u} style={{ width: 48, height: 48, borderRadius: 10, borderWidth: 3, borderColor: u === photo ? C.navy : 'transparent' }} fallback={null} />
                  </Pressable>
                ))}
              <Pressable testID="import-own-photo" accessibilityRole="button" accessibilityLabel={photo ? 'Anderes Foto wählen' : 'Foto hinzufügen'} onPress={pickPhoto} style={{ flexDirection: 'row', gap: 6, alignItems: 'center', minHeight: 44 }}>
                <Ionicons name="camera-outline" size={18} color={C.navy} />
                <Text style={[F.small, { color: C.navy }]}>{photo ? 'Foto ändern' : 'Foto hinzufügen'}</Text>
              </Pressable>
            </Row>
          </View>

          <View ref={jumpRef('title')} style={{ gap: S.sm }}>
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
            <ConfirmedCats cats={confirmedCategories(cats).filter((c) => !(DIET_CATS as readonly CatId[]).includes(c.id))} testID="import-cats" />
            {/* 3. Menge bzw. Portionen und Zubereitungszeit */}
            <View ref={jumpRef('meta')}>
              <Row gap={14} testID="import-meta" style={{ alignItems: 'center' }}>
                {timeLine ? (
                  <Row gap={6} style={{ alignItems: 'center', flexShrink: 1 }}>
                    <Ionicons name="time-outline" size={18} color={C.navy} />
                    <Text style={[F.body, F.num, { flexShrink: 1 }]} testID="import-times">{timeLine}</Text>
                  </Row>
                ) : draft.minutes ? (
                  <Row gap={6} style={{ alignItems: 'center' }}>
                    <Ionicons name="time-outline" size={18} color={C.navy} />
                    <Text style={[F.body, F.num]}>{draft.minutes} Min.</Text>
                  </Row>
                ) : null}
                {cake ? (
                  <Row gap={6} style={{ alignItems: 'center' }}>
                    <Ionicons name="pie-chart-outline" size={18} color={C.navy} />
                    <Text style={[F.body, F.num]} testID="import-cake-pieces">{cakeLabel({ pieces })}</Text>
                  </Row>
                ) : batch ? (
                  <Row gap={6} style={{ alignItems: 'center' }}>
                    <Ionicons name="albums-outline" size={18} color={C.navy} />
                    <Text style={[F.body, F.num]} testID="import-batch">Rezeptmenge: Originalmenge{servingsSet ? ` (laut Quelle ${servings} Portionen)` : ''}</Text>
                  </Row>
                ) : (
                  <Row gap={4} style={{ alignItems: 'center' }}>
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
                    {!servingsSet && <Button testID="import-servings-ok" small kind="soft" label={`${servings} passt`} onPress={() => setServingsSet(true)} />}
                  </Row>
                )}
                {bakeware && (
                  <Row gap={6} style={{ alignItems: 'center' }}>
                    <Ionicons name="ellipse-outline" size={18} color={C.navy} />
                    <Text style={[F.body, F.num]} testID="import-bakeware">{[bakeware.form, bakeware.size].filter(Boolean).join(' ')}</Text>
                  </Row>
                )}
                {tempLine && (
                  <Row gap={6} style={{ alignItems: 'center', flexShrink: 1 }}>
                    <Ionicons name="thermometer-outline" size={18} color={C.navy} />
                    <Text style={[F.body, F.num, { flexShrink: 1 }]} testID="import-temps">{tempLine}</Text>
                  </Row>
                )}
              </Row>
            </View>
          </View>

          {/* 4. Rezeptarten und Genussmomente */}
          <View ref={jumpRef('kinds')}>
            <KindChips
              prefix="import"
              kinds={kinds}
              onKinds={setKinds}
              moments={moments}
              onMoments={setMoments}
              momentsOn={momentsOn}
              onMomentsOn={setMomentsOn}
              all={Object.values(allRecipes)}
              suggestedMoments={sugMoments}
              momentsToggleID="import-moments"
              pickerID="import-moments-picker"
            />
          </View>
          {/* 5. Ernährungskennzeichnung */}
          <View ref={jumpRef('diet')}>
            <DietChips recipe={adapted} onOverride={setOverride} prefix="import" />
          </View>
          {verdict.status !== 'fits' && <ProfileCard verdict={verdict} testID="import-status" />}

          {/* nicht eindeutig zugeordnete Zeilen */}
          {unclear.length > 0 && (
            <View ref={jumpRef('unclear')} testID="import-unclear" style={{ gap: S.sm }}>
              <SectionHead title="Zuordnung prüfen" right={`${unclear.length} ${unclear.length === 1 ? 'Zeile' : 'Zeilen'}`} />
              <ListCard>
                {unclear.map((u, i) => (
                  <View key={u.id} testID={`import-unclear-${i}`} style={{ gap: 6, paddingVertical: 10, borderTopWidth: i ? 1 : 0, borderTopColor: C.line }}>
                    <Text style={F.body}>{u.text}</Text>
                    <Row gap={6}>
                      <Chip testID={`import-unclear-${i}-ing`} label={`Zutat${u.guess === 'ingredient' ? ' ✦' : ''}`} onPress={() => resolveUnclear(u, 'ing')} />
                      <Chip testID={`import-unclear-${i}-step`} label={`Zubereitungsschritt${u.guess === 'step' ? ' ✦' : ''}`} onPress={() => resolveUnclear(u, 'step')} />
                      <Chip testID={`import-unclear-${i}-info`} label="Sonstige Information" onPress={() => resolveUnclear(u, 'info')} />
                      <Chip testID={`import-unclear-${i}-drop`} label="Entfernen" onPress={() => resolveUnclear(u, 'drop')} />
                    </Row>
                  </View>
                ))}
              </ListCard>
            </View>
          )}

          {/* 6. kompakte Zutatenliste */}
          <View ref={jumpRef('ings')} style={{ gap: S.sm }} testID="import-ingredients">
            <SectionHead testID="import-ingredients-toggle" title="Zutaten" right={`${draft.ingredients.length} ${draft.ingredients.length === 1 ? 'Zutat' : 'Zutaten'} erkannt`} onPress={() => setIngOpen(!ingOpen)} open={ingOpen} />
            {ingOpen && altSuggestions.length > 0 && <AltToggle testID="import-alts-toggle" on={altMode} onPress={() => { setAltMode(!altMode); setOpenAlt(undefined); }} />}
            {ingOpen && (
              <ListCard>
                {(grouped ? groupIngredients(draft.ingredients) : [{ name: '', items: draft.ingredients }]).map((sec, si) => (
                  <React.Fragment key={`g-${si}-${sec.name}`}>
                    {grouped && (
                      <View testID={`import-group-${si}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 4, paddingTop: si ? 16 : 6, paddingBottom: 2, borderTopWidth: si ? 1 : 0, borderTopColor: C.line }}>
                        {editGroup?.from === sec.name ? (
                          <TextInput
                            testID={`import-group-name-${si}`}
                            autoFocus
                            value={editGroup.to}
                            onChangeText={(to) => setEditGroup({ from: sec.name, to })}
                            onSubmitEditing={commitGroup}
                            onBlur={commitGroup}
                            returnKeyType="done"
                            accessibilityLabel="Name der Zutatengruppe"
                            placeholder="z. B. Für den Teig"
                            placeholderTextColor={C.placeholder}
                            style={{ flex: 1, fontFamily: FONT[700], fontSize: 15, color: C.navy, paddingVertical: 6, borderBottomWidth: 1.5, borderBottomColor: C.navy }}
                          />
                        ) : (
                          <Pressable testID={`import-group-head-${si}`} accessibilityRole="button" accessibilityLabel={`Gruppe „${sec.name || 'Weitere Zutaten'}“ umbenennen`} onPress={() => setEditGroup({ from: sec.name, to: sec.name })} style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 6 }}>
                            <Text style={[F.small, { fontFamily: FONT[700], color: C.muted }]}>{sec.name || 'Weitere Zutaten'}</Text>
                            <Ionicons name="pencil-outline" size={13} color={C.muted} />
                          </Pressable>
                        )}
                        {sec.name !== '' && si > (groupIngredients(draft.ingredients)[0]?.name ? 0 : 1) && (
                          <Pressable testID={`import-group-up-${si}`} accessibilityRole="button" accessibilityLabel={`Gruppe „${sec.name}“ nach oben`} hitSlop={6} onPress={() => setDraft((d) => (d ? { ...d, ingredients: shiftGroup(d.ingredients, sec.name, -1) } : d))} style={{ padding: 6 }}>
                            <Ionicons name="chevron-up" size={16} color={C.navy} />
                          </Pressable>
                        )}
                        {sec.name !== '' && si < groupIngredients(draft.ingredients).length - 1 && (
                          <Pressable testID={`import-group-down-${si}`} accessibilityRole="button" accessibilityLabel={`Gruppe „${sec.name}“ nach unten`} hitSlop={6} onPress={() => setDraft((d) => (d ? { ...d, ingredients: shiftGroup(d.ingredients, sec.name, 1) } : d))} style={{ padding: 6 }}>
                            <Ionicons name="chevron-down" size={16} color={C.navy} />
                          </Pressable>
                        )}
                      </View>
                    )}
                {sec.items.map((di, idx) => {
                  const i = adapted.ingredients.find((x) => x.id === di.id) ?? di;
                  const missing = amountMissing(di);
                  // Menge, Einheit und Name unabhängig: nur geänderte Angaben werden übernommen
                  const saveAmount = (amount: number | undefined, unit: Unit, name?: string, rangeMin?: number) => {
                    setDraft((d) =>
                      d
                        ? {
                            ...d,
                            ingredients: d.ingredients.map((x) => {
                              if (x.id !== di.id) return x;
                              const n = { ...x, amount: noFixedAmount(unit) ? undefined : amount, rangeMin: noFixedAmount(unit) ? undefined : rangeMin, unit, issues: x.issues.filter((t) => !/menge|mengenangabe|belieben/i.test(t)) };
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
                    const back = snapshot();
                    setDraft((d) => (d ? { ...d, ingredients: d.ingredients.filter((x) => x.id !== di.id) } : d));
                    setEditIng(undefined);
                    undo.offer('Zutat gelöscht', back);
                  };
                  const alt = altFor[di.id];
                  const picked = picks[di.id];
                  const hints = mergeHints(picked?.props, ingredientHints(i, rules));
                  const open = editIng === di.id;
                  return (
                    <IngLine
                      key={di.id}
                      first={idx === 0}
                      innerRef={jumpRef(`ing-${di.id}`)}
                      testID={`import-ing-${di.id}`}
                      amountTestID={`import-amount-${di.id}`}
                      nameTestID={`import-name-${di.id}`}
                      amount={noFixedAmount(i.unit) ? 'Nach Gefühl' : i.amount !== undefined ? fmtAmount(i.amount, i.unit, i.rangeMin) : ''}
                      name={i.name || 'Neue Zutat'}
                      hint={[di.note, hints.length ? hintText(hints) : undefined].filter(Boolean).join(' · ') || undefined}
                      missing={missing}
                      check={!missing ? di.issues.find((t) => /Unterschiedliche Mengen|Nicht im eingefügten/.test(t)) : undefined}
                      open={open || openAlt === di.id}
                      onPress={() => {
                        setEditIng(open ? undefined : di.id);
                        setOpenAlt(undefined);
                      }}
                      right={
                        alt && (altMode || picked) ? (
                          <IconButton testID={`import-alt-${di.id}`} icon={picked ? 'swap-horizontal' : 'swap-horizontal-outline'} bg={picked ? C.coast : undefined} label={`Alternative für ${alt.from} wählen${picked ? `, ersetzt durch ${picked.name}` : ''}`} onPress={() => { setOpenAlt(openAlt === di.id ? undefined : di.id); setEditIng(undefined); }} />
                        ) : undefined
                      }
                    >
                      {open ? (
                        <AmountFixCard key={di.id} ing={di} missing={missing} autoFocus={missing && !!di.name} servings={sv} text={steps.join('\n')} tid={di.id} onSave={saveAmount} onRemove={removeIng} onCancel={missing ? undefined : () => setEditIng(undefined)} onMoveToSteps={() => ingToStep(di.id)}>
                          {di.issues.some((t) => /Unterschiedliche Mengen/.test(t)) ? (
                            <Text testID={`import-amount-conflict-${di.id}`} style={[F.small, { color: C.ink }]}>
                              {di.issues.find((t) => /Unterschiedliche Mengen/.test(t))}. Mit „Übernehmen“ bestätigst du die Menge.
                            </Text>
                          ) : null}
                          {di.issues.includes('Nicht im eingefügten Text gefunden – bitte prüfen') && (
                            <Row gap={6}>
                              <Text testID={`import-not-in-text-${di.id}`} style={[F.small, { color: C.ink, flex: 1 }]}>Diese Zutat steht so nicht im eingefügten Text.</Text>
                              <Chip testID={`import-not-in-text-ok-${di.id}`} label="Passt" onPress={() => setDraft((d) => (d ? { ...d, ingredients: d.ingredients.map((x) => (x.id === di.id ? { ...x, issues: x.issues.filter((t) => !/Nicht im eingefügten/.test(t)) } : x)) } : d))} />
                            </Row>
                          )}
                          {/* Zutatengruppe: zuordnen oder neu anlegen */}
                          <Row gap={6} testID={`import-ing-groups-${di.id}`} style={{ alignItems: 'center' }}>
                            <Text style={[F.tiny, { color: C.muted }]}>Gruppe</Text>
                            {grouped && (
                              <Chip testID={`import-ing-group-none-${di.id}`} label="Ohne" selected={!di.group} onPress={() => setDraft((d) => (d ? { ...d, ingredients: moveToGroup(d.ingredients, di.id, '') } : d))} />
                            )}
                            {groupNames(draft.ingredients).map((n, gi) => (
                              <Chip key={n} testID={`import-ing-group-${gi}-${di.id}`} label={n} selected={di.group === n} onPress={() => setDraft((d) => (d ? { ...d, ingredients: moveToGroup(d.ingredients, di.id, n) } : d))} />
                            ))}
                            <Chip
                              testID={`import-ing-group-new-${di.id}`}
                              icon="add"
                              label="Neue Gruppe"
                              onPress={() => {
                                const n = newGroupName(draft.ingredients);
                                setDraft((d) => (d ? { ...d, ingredients: moveToGroup(d.ingredients, di.id, n) } : d));
                                setEditGroup({ from: n, to: '' });
                              }}
                            />
                          </Row>
                        </AmountFixCard>
                      ) : alt && openAlt === di.id ? (
                        <AltWheel
                          s={alt}
                          testID={`import-alt-wheel-${di.id}`}
                          initial={picked ? optKey(picked) : alt.preferred !== undefined ? optKey(alt.options[alt.preferred]) : undefined}
                          onConfirm={(o) => {
                            setPicks((p) => {
                              const n = { ...p };
                              if (o.original) delete n[di.id];
                              else n[di.id] = o;
                              return n;
                            });
                            setOpenAlt(undefined);
                          }}
                        />
                      ) : null}
                    </IngLine>
                  );
                })}
                  </React.Fragment>
                ))}
                <AddLink testID="import-add-ingredient" label="Zutat hinzufügen" onPress={() => addIngredient()} />
                <AddLink testID="import-add-group" label="Zutatengruppe hinzufügen" onPress={addGroup} />
              </ListCard>
            )}
          </View>

          {/* 7. nummerierte Zubereitungsschritte */}
          <View ref={jumpRef('steps')} style={{ gap: S.sm }} testID="import-steps-list">
            <SectionHead testID="import-steps-toggle" title="Zubereitung" right={`${steps.length} ${steps.length === 1 ? 'Schritt' : 'Schritte'} erkannt`} onPress={() => setStepsOpen(!stepsOpen)} open={stepsOpen} />
            {stepsOpen && (
              <ListCard>
                <StepList
                  testID="import-steps-sort"
                  items={stepItems}
                  display={pickList.length && base ? (t) => applyAlternatives({ ...base, steps: [t] }, pickList.map((p) => ({ ...p, opt: { ...p.opt, note: undefined, prep: undefined } }))).steps[0] ?? t : undefined}
                  onChange={setStepItems}
                  openId={openStep}
                  setOpenId={(id) => {
                    setOpenStep(id);
                    if (id) setEditIng(undefined);
                  }}
                  onMoveToIngredients={stepToIng}
                  stepTestID={(i) => `import-step-${i}`}
                  numTestID={(i) => `import-step-num-${i}`}
                />
                <AddLink
                  testID="import-add-step"
                  label="Schritt hinzufügen"
                  onPress={() => {
                    const it = { id: uid('s'), text: '' };
                    setStepItems((cur) => [...cur, it]);
                    setOpenStep(it.id);
                  }}
                />
              </ListCard>
            )}
          </View>


          {/* Beschreibung, Aufbewahrung und weitere Hinweise aus dem Text – aufklappbar */}
          {(description.trim() || storage.trim() || notes.length > 0 || textStart) && (
            <Fold
              testID="import-info"
              title="Beschreibung & Hinweise"
              right={(() => {
                const n = (description.trim() ? 1 : 0) + (storage.trim() ? 1 : 0) + notes.length;
                return n ? `${n} übernommen` : 'optional';
              })()}
              open={infoOpen}
              onToggle={() => setInfoOpen(!infoOpen)}
            >
              <AutoGrowInput testID="import-description" value={description} onChangeText={setDescription} placeholder="Kurze Beschreibung" placeholderTextColor={C.placeholder} accessibilityLabel="Beschreibung" minHeight={48} style={{ borderRadius: R.md, borderWidth: 1.5, borderColor: C.line, backgroundColor: C.white, padding: 12, fontSize: 16, color: C.navy, fontFamily: FONT[500] }} />
              <AutoGrowInput testID="import-storage" value={storage} onChangeText={setStorage} placeholder="Aufbewahrung & Haltbarkeit" placeholderTextColor={C.placeholder} accessibilityLabel="Aufbewahrung und Haltbarkeit" minHeight={48} style={{ borderRadius: R.md, borderWidth: 1.5, borderColor: C.line, backgroundColor: C.white, padding: 12, fontSize: 16, color: C.navy, fontFamily: FONT[500] }} />
              {notes.map((n, i) => (
                <Row key={`${i}-${n}`} gap={8} testID={`import-note-${i}`} style={{ alignItems: 'flex-start', flexWrap: 'nowrap' }}>
                  <Text style={[F.small, { flex: 1, color: C.ink }]}>{n}</Text>
                  <Pressable testID={`import-note-del-${i}`} accessibilityRole="button" accessibilityLabel={`Hinweis entfernen: ${n}`} hitSlop={8} onPress={() => { const back = snapshot(); setNotes((cur) => cur.filter((_, j) => j !== i)); undo.offer('Hinweis entfernt', back); }}>
                    <Ionicons name="close" size={16} color={C.muted} />
                  </Pressable>
                </Row>
              ))}
            </Fold>
          )}
          {/* 8. Anrichten & Präsentieren */}
          <Fold testID="import-presentation" title="Anrichten & Präsentieren" right={presText.trim() || presPhotos.length ? 'ergänzt' : 'optional'} open={presOpen} onToggle={() => setPresOpen(!presOpen)}>
            <AutoGrowInput
              testID="import-presentation-text"
              value={presText}
              onChangeText={setPresText}
              placeholder="z. B. in einer flachen Schale mit Kräutern servieren …"
              placeholderTextColor={C.placeholder}
              accessibilityLabel="Anrichten und Präsentieren"
              minHeight={64}
              style={{ borderRadius: R.md, borderWidth: 1.5, borderColor: C.line, backgroundColor: C.white, padding: 12, fontSize: 16, color: C.navy, fontFamily: FONT[500] }}
            />
            <Row gap={8}>
              {presPhotos.map((u, i) => (
                <Pressable key={u} testID={`import-pres-photo-${i}`} accessibilityRole="button" accessibilityLabel={`Präsentationsfoto ${i + 1} entfernen`} onPress={() => setPresPhotos(presPhotos.filter((x) => x !== u))}>
                  <RecipePhoto uri={u} style={{ width: 64, height: 64, borderRadius: R.sm, backgroundColor: C.sandDeep }} fallback={null} />
                </Pressable>
              ))}
              <Button testID="import-pres-photo" small kind="ghost" icon="image-outline" label="Foto zur Präsentation" onPress={pickPresPhoto} />
            </Row>
          </Fold>

          {/* 9. Nährwerte & Berechnung – standardmäßig geschlossen */}
          <Fold testID="import-nutrition-fold" title="Nährwerte & Berechnung" right={nutrCheck?.some((c) => c.off) ? 'Text weicht ab' : manualN ? 'aus dem Text' : sourceNutrition ? 'laut Rezeptvorlage' : 'berechnet'} open={nutrOpen} onToggle={() => setNutrOpen(!nutrOpen)}>
            {sourceNutrition && (
              <View testID="import-source-nutrition" style={{ gap: 4, borderRadius: R.md, borderWidth: 1, borderColor: C.line, padding: S.md }}>
                <Text style={[F.small, { fontFamily: FONT[700], color: C.navy }]}>Laut Rezeptvorlage</Text>
                {(
                  [
                    ['gesamt', 'Gesamt', sourceNutrition.total],
                    ['portion', cake || pieces ? 'Pro Stück' : 'Pro Portion', sourceNutrition.perServing],
                  ] as const
                ).map(([k, label, v]) =>
                  v ? (
                    <Text key={k} testID={`import-source-${k}`} style={[F.small, F.num]}>
                      <Text style={{ fontFamily: FONT[600] }}>{label}: </Text>
                      {[
                        v.kcal !== undefined && `${v.kcal.toLocaleString('de-DE')} kcal`,
                        v.protein !== undefined && `${v.protein.toLocaleString('de-DE')} g Eiweiß`,
                        v.carbs !== undefined && `${v.carbs.toLocaleString('de-DE')} g Kohlenhydrate`,
                        v.fat !== undefined && `${v.fat.toLocaleString('de-DE')} g Fett`,
                        v.fiber !== undefined && `${v.fiber.toLocaleString('de-DE')} g Ballaststoffe`,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </Text>
                  ) : null,
                )}
                {srcWarn.map((w) => (
                  <Text key={w} testID="import-source-warn" style={[F.tiny, { color: C.ink }]}>
                    {w}
                  </Text>
                ))}
                <Text style={[F.tiny, { color: C.muted }]}>
                  {srcWarn.length ? '' : 'Angaben sind in sich stimmig. '}Gezählt wird je Stück bzw. Portion – nie doppelt. Ändern sich Zutaten, rechnet Prepmeup mit den Zutaten.
                </Text>
              </View>
            )}
            {nutrCheck && nutrCheck.length > 0 && (
              <View testID="import-nutrition-check" style={{ gap: 6, backgroundColor: C.coast, borderRadius: R.md, padding: S.md }}>
                <Text style={[F.small, { fontFamily: FONT[700], color: C.navy }]}>Abgleich mit den Angaben im Text (pro {info?.nutrition?.per === 'piece' ? 'Stück' : 'Portion'})</Text>
                {nutrCheck.map((c) => {
                  const u = c.key === 'kcal' ? 'kcal' : 'g';
                  return (
                    <Row key={c.key} gap={8} testID={`import-ncheck-${c.key}`} style={{ flexWrap: 'nowrap', alignItems: 'baseline' }}>
                      <Text style={[F.small, { flex: 1, fontFamily: FONT[600] }]}>{c.label}</Text>
                      <Text style={[F.small, F.num, { flexShrink: 1, textAlign: 'right' }]}>
                        Text {c.text.toLocaleString('de-DE')} {u}
                        <Text style={{ color: c.off ? C.ink : C.muted, fontFamily: c.off ? FONT[700] : FONT[500] }}>
                          {' · '}berechnet {c.calc === undefined ? 'unbekannt' : `${c.min ? 'mind. ' : ''}${Math.round(c.calc).toLocaleString('de-DE')} ${u}`}
                          {c.off ? ' · weicht ab' : ''}
                        </Text>
                      </Text>
                    </Row>
                  );
                })}
                <Text style={[F.tiny, { color: C.muted }]}>Prepmeup rechnet mit den Zutaten. Textangaben werden nicht ungeprüft übernommen.</Text>
                {info?.nutrition?.per !== 'piece' && (info?.nutrition?.protein !== undefined || info?.nutrition?.kcal !== undefined) && (
                  manualN ? (
                    <Button testID="import-ncheck-undo" small kind="ghost" icon="calculator-outline" label="Wieder berechnen" onPress={() => setManualN(undefined)} />
                  ) : (
                    <Button
                      testID="import-ncheck-use"
                      small
                      kind="soft"
                      icon="checkmark"
                      label="Textwerte verwenden"
                      onPress={() => {
                        const pick = (k: 'protein' | 'kcal') => nutrCheck.find((c) => c.key === k)?.text;
                        setManualN({ protein: pick('protein'), kcal: pick('kcal') });
                      }}
                    />
                  )
                )}
              </View>
            )}
            {batch ? <BatchNutritionCard recipe={adapted} factor={1} testID="import-nutrition" /> : <NutritionFocus recipe={{ ...adapted, servings: sv }} need={{ protein: need.protein, kcal: need.kcal }} testID="import-nutrition" />}
            <FoodMapList
              testID="import-foods"
              items={draft.ingredients.filter((i) => i.name.trim()).map((i) => ({ id: i.id, name: i.name, foodId: i.foodId }))}
              onPick={(id, foodId) => setDraft((d) => (d ? { ...d, ingredients: d.ingredients.map((x) => (x.id === id ? { ...x, foodId, issues: x.issues.filter((t) => !/Nährwert/.test(t)) } : x)) } : d))}
            />
            <Text style={[F.tiny, { color: C.muted }]}>Berechnet aus der Lebensmitteldatenbank (BLS/USDA) je 100 g. „ca.“ = geschätzt oder unvollständig.</Text>
          </Fold>

          {famOk && (
            <Row>
              <PillChoice testID="import-to-me" label="Meine Rezepte" on={!toFamily} onPress={() => setToFamily(false)} />
              <PillChoice testID="import-to-family" label="Familie" on={toFamily} onPress={() => setToFamily(true)} />
            </Row>
          )}
          {textStart && visionReady() && !aiUsed && (
            <Button testID="import-ai" small kind="ghost" icon="sparkles-outline" label={aiBusy ? 'Wird genauer analysiert …' : 'Genauer analysieren'} disabled={aiBusy} onPress={() => void runText(srcText || text, true)} />
          )}
          {!wiz && (
            <Pressable testID="import-restart" accessibilityRole="button" onPress={() => { setPhase('link'); setDraft(undefined); }}>
              <Text style={[F.tiny, { textDecorationLine: 'underline' }]}>{textStart ? 'Text bearbeiten' : 'Anderen Link importieren'}</Text>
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
