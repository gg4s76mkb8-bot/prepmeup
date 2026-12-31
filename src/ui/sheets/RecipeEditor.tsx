import { CatId, classifyRecipe, dietConflicts, dietOfTag, effectiveOverrides } from '../../domain/classify';
import { autoStepIngredients } from '../../domain/cooking';
import { AddLink, DietChips, FoodMapList, Fold, IngLine, KindChips, ListCard, OpenItem, ReviewStatus, SectionHead, StepItem, StepList, useJump, useUndo } from '../recipeForm';
import { KIND_LABEL, RecipeKind, ingredientsKey, kindsFromSlots, kindsOf, slotsOfKinds, suggestKinds } from '../../domain/classify';
import { AmountFixCard } from '../AmountFix';
import { Moments, cleanMoments, inMoments, momentLabel, suggestMoments } from '../../domain/moments';
import { autoOccasions, autoTypes } from '../../domain/momentFit';
import { isBatch } from '../../domain/quantity';
import { cakeLabel, cakePieces } from '../../domain/cake';
import { groupIngredients, groupNames, newGroupName } from '../../domain/ingredientGroups';
import { Ionicons } from '@expo/vector-icons';
import { keepImportedPhoto, savePhoto } from '../../media/photos';
import { RecipePhoto } from '../RecipePhoto';
import * as ImagePicker from 'expo-image-picker';
import React, { useMemo, useRef, useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import { uid } from '../../domain/dates';
import { FOOD_BY_ID, matchFood } from '../../domain/foods';
import { DraftIngredient, RecipeDraft, UnclearLine, parseIngredientLine } from '../../domain/instagram';
import { FROM_TEXT_ISSUE, ScanResult, UNSURE_ISSUE } from '../../domain/recipeScan';
import { similar } from '../../domain/ocrText';
import { EntryChoice, ScanPanel } from '../ScanPanel';
import { allPhotos, mainPhoto, photoList } from '../../domain/photos';
import { recipeNutrition } from '../../domain/nutrition';
import { checkIngredient, glutenOf, rulesOf } from '../../domain/rules';
import { Ingredient, Recipe, Unit } from '../../domain/types';
import { planAfterSave } from '../hooks';
import { LOOSE_UNITS, noFixedAmount, normUnit, fmtAmount, fmtFraction, fmtIngredientLine, fmtNum, fractionUnit, parseAmount, parseQty, qtyText, unitConversion } from '../../domain/units';
import { useStore } from '../../store/store';
import { AutoGrowInput, Button, Chip, Field, IconButton, Notice, Row, Sheet, Stepper, Tag } from '../components';
import { C, F, R, S, FONT } from '../theme';
import { SheetState, useUi } from '../uiStore';

interface EditIng {
  id: string;
  name: string;
  amount: string;
  unit: Unit;
  foodId?: string;
  manualFood: boolean;
  protein: string;
  kcal: string;
  issues: string[];
  gfConfirmed?: boolean;
  /** optionale Größe je Einheit: „1 Päckchen = 15 g“ */
  sizeAmount: string;
  sizeUnit: 'g' | 'ml';
  /** Zutatengruppe („Für den Knetteig“) und Zusatz („gestrichen“, „Größe M“) */
  group?: string;
  note?: string;
}

/** Ganze Zahlen, Dezimalzahlen und Brüche („½“, „1/2“, „1 1/2“) */
/** Zutaten ohne Gruppe zuerst, danach die Gruppen in der Reihenfolge ihres ersten Auftretens */
/** Name einer Zutatengruppe als dezente Zwischenüberschrift – direkt umbenennbar (übernommen beim Verlassen) */
function GroupNameInput({ name, first, onRename, testID }: { name: string; first: boolean; onRename: (to: string) => void; testID: string }) {
  const [v, setV] = useState(name);
  const commit = () => v.trim() !== name && onRename(v);
  return (
    <TextInput
      testID={testID}
      value={v}
      onChangeText={setV}
      onBlur={commit}
      onSubmitEditing={commit}
      placeholder="Weitere Zutaten"
      placeholderTextColor={C.muted}
      accessibilityLabel="Name der Zutatengruppe"
      style={{ fontFamily: FONT[700], fontSize: 14, color: C.muted, paddingTop: first ? 4 : 14, paddingBottom: 4, borderTopWidth: first ? 0 : 1, borderTopColor: C.line }}
    />
  );
}
const sortGroups = (list: EditIng[]): EditIng[] => groupIngredients(list).flatMap((g) => g.items);
const toNum = (s: string): number | undefined => parseAmount(s);
const numStr = (n?: number) => (n === undefined ? '' : String(Math.round(n * 100) / 100).replace('.', ','));
/** Mengen in Küchenmaßen als Bruch vorbelegen (0,5 Päckchen → ½) */
const amountStr = (n: number | undefined, unit: Unit, rangeMin?: number) => (n === undefined ? '' : rangeMin ? qtyText(n, unit, rangeMin) : fractionUnit(unit) ? fmtFraction(n) : numStr(n));
/** Menge aus dem Eingabefeld, auch als Spanne („2–3“) */
const qtyOf = (s: string) => parseQty(s);

export function RecipeEditor({ s }: { s: Extract<SheetState, { type: 'editor' }> }) {
  const ui = useUi();
  const store = useStore();
  const existing = s.recipeId ? store.recipes[s.recipeId] : undefined;
  const draft: RecipeDraft | undefined = s.draft;

  const [title, setTitle] = useState(existing?.title ?? draft?.title ?? '');
  // Alle Fotos (eigene und importierte, einheitlich) und das gewählte Titelbild – übernommen erst mit „Speichern“
  const [photos, setPhotos] = useState<string[]>(() => (existing ? allPhotos(existing) : draft?.photoUri ? [draft.photoUri] : []));
  const [mainSel, setMainSel] = useState<string | undefined>(() => (existing ? mainPhoto(existing) : draft?.photoUri));
  // Titelbild immer gültig: gewähltes Foto, sonst das erste vorhandene
  const photoUri = mainSel && photos.includes(mainSel) ? mainSel : photos[0];
  const removePhoto = (u: string) => {
    const rest = photos.filter((x) => x !== u);
    setPhotos(rest);
    // bisheriges Titelbild gelöscht ⇒ nächstes vorhandenes Foto übernimmt
    if (u === photoUri) setMainSel(rest[0]);
  };
  const [servings, setServings] = useState<number | undefined>(existing && !existing.isIdea ? existing.servings : draft?.servings ?? (draft || existing?.isIdea ? undefined : 2));
  const [minutes, setMinutes] = useState(numStr(existing?.minutes ?? draft?.minutes));
  // Backzeit und Temperatur wie angegeben (aus Fotos/Screenshots erkannt oder selbst eingetragen)
  const [bakeTime, setBakeTime] = useState(existing?.bakeTime ?? '');
  const [temperature, setTemperature] = useState(existing?.temperature ?? '');
  const [bakeOpen, setBakeOpen] = useState(!!(existing?.bakeTime || existing?.temperature));
  // Neues Rezept: „Manuell eingeben“ oder „Text aus Foto oder Screenshot auslesen“; bei Entwürfen/Rezepten: Bilder ergänzen
  const [entry, setEntry] = useState<'manual' | 'scan'>('manual');
  // sonstige Rezeptinformationen (Tipps) und nicht eindeutig zuordenbare Zeilen aus Fotos
  const [notes, setNotes] = useState<string[]>(existing?.notes ?? draft?.notes ?? []);
  const [unclear, setUnclear] = useState<UnclearLine[]>([]);
  const [titleUnsure, setTitleUnsure] = useState(false);
  const servingsTouched = useRef(!!existing || !!draft?.servings);
  const [kinds, setKinds] = useState<RecipeKind[]>(existing ? kindsOf(existing) : (draft?.kinds ?? kindsFromSlots(draft?.mealTypes ?? (s.planFor ? [s.planFor.slot] : []))));
  const mealTypes = useMemo(() => slotsOfKinds(kinds), [kinds]);
  // Kuchen: fest 1 Kuchen = 12 Stücke – keine Portionsänderung, Zutatenmengen = ganzer Kuchen
  const cake = kinds.includes('cake');
  // Mengenmodell: aus der Rezeptart (Salat, Dip, Snackplatte ⇒ Rezeptmenge) oder ausdrücklich gewählt
  const [modelChoice, setModelChoice] = useState<Recipe['amountModel']>(existing?.amountModel);
  const batch = isBatch({ kinds, amountModel: modelChoice });
  // reine Food-Inspiration: keine verpflichtenden Mengen, erst nach Ergänzung für Einkauf und Planung
  const [inspiration, setInspiration] = useState<boolean>(!!existing?.isIdea && (existing.ingredients.length > 0 || existing.steps.length > 0));
  // Genussmomente (Mehrfachauswahl) und „Anrichten & Präsentieren“
  const [moments, setMoments] = useState<Moments>(() => existing?.moments ?? draft?.moments ?? { occasions: [], types: [] });
  const [momentsOpen, setMomentsOpen] = useState(!!s.moments || inMoments({ moments: existing?.moments ?? draft?.moments }));
  const [presText, setPresText] = useState(existing?.presentation?.text ?? '');
  const [presPhotos, setPresPhotos] = useState<string[]>(existing?.presentation?.photos ?? []);
  const allRecipes = useMemo(() => Object.values(store.recipes), [store.recipes]);
  const category = kinds[0] ? KIND_LABEL[kinds[0]] : (existing?.category ?? 'Sonstiges');
  // „Glutenfrei“, „Laktosefrei“, „Vegan“ sind Ernährungskennzeichnungen (Badge) – keine freien Merkmale
  const [tags, setTags] = useState<string[]>(() => (existing?.tags ?? draft?.tags ?? []).filter((t) => !dietOfTag(t)));
  const [newTag, setNewTag] = useState('');
  const suggestedMoments = useMemo(() => suggestMoments({ title, tags, kinds }), [title, tags, kinds]);
  const [sourceUrl, setSourceUrl] = useState(existing?.sourceUrl ?? draft?.sourceUrl ?? '');
  const [manualP, setManualP] = useState(numStr(existing?.manualPerServing?.protein));
  // Manuelle Ernährungskennzeichnungen (true = gewählt, false = bewusst entfernt) – bleiben bei Zutatenänderungen erhalten
  const [overrides, setOverrides] = useState<Recipe['catOverrides']>(() =>
    effectiveOverrides({ catOverrides: existing?.catOverrides ?? draft?.catOverrides, tags: existing?.tags ?? draft?.tags ?? [] }),
  );
  const setOverride = (id: CatId, v: boolean | undefined) => {
    const next = { ...(overrides ?? {}) };
    if (v === undefined) delete next[id];
    else next[id] = v;
    setOverrides(Object.keys(next).length ? next : undefined);
  };
  const [manualK, setManualK] = useState(numStr(existing?.manualPerServing?.kcal));
  // Schritte mit stabilen Schlüsseln (für das Verschieben per Ziehgriff)
  const [stepItems, setStepItems] = useState<StepItem[]>(() => {
    const src = existing?.steps ?? draft?.steps ?? [];
    // von Hand korrigierte Kochmodus-Zuordnung mitführen (bleibt beim Verschieben am Schritt)
    const manual = existing?.stepIngredients && existing.stepIngredients.length === src.length ? existing.stepIngredients : undefined;
    return src.map((text, k) => ({ id: uid('s'), text, ings: manual?.[k] }));
  });
  const steps = useMemo(() => stepItems.map((x) => x.text), [stepItems]);
  const [open, setOpen] = useState<string | null>(null);
  const [ings, setIngs] = useState<EditIng[]>(() =>
    sortGroups((draft?.ingredients ?? existing?.ingredients ?? []).map((i: Ingredient & { issues?: string[] }) => ({
      id: i.id,
      name: i.name,
      amount: noFixedAmount(i.unit) ? '' : amountStr(i.amount, i.unit, i.rangeMin),
      unit: normUnit(i.unit),
      sizeAmount: numStr(i.unitSize?.amount),
      sizeUnit: i.unitSize?.unit ?? 'g',
      foodId: i.foodId,
      manualFood: !!existing,
      protein: numStr(i.proteinPer100),
      kcal: numStr(i.kcalPer100),
      issues: i.issues ?? [],
      gfConfirmed: i.glutenFreeConfirmed,
      group: i.group,
      note: i.note,
    }))),
  );
  const [tried, setTried] = useState(false);
  // genau eine Zutat bzw. ein Schritt geöffnet; Bereiche aufklappbar
  const [openIng, setOpenIng] = useState<string | undefined>();
  const [openStep, setOpenStep] = useState<string | undefined>();
  const [presOpen, setPresOpen] = useState(!!(existing?.presentation?.text || existing?.presentation?.photos?.length));
  const [nutrOpen, setNutrOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const { ref: jumpRef, jump } = useJump();
  const undo = useUndo('editor-undo');
  const newIng = (p: Partial<EditIng> = {}): EditIng => ({ id: uid('i'), name: '', amount: '', unit: 'g', manualFood: false, protein: '', kcal: '', issues: [], sizeAmount: '', sizeUnit: 'g', ...p });

  // Zutat in eine Gruppe verschieben (Reihenfolge: Gruppe zusammenhängend)
  const setGroup = (id: string, group: string | undefined) => setIngs((cur) => {
    const it = cur.find((x) => x.id === id);
    if (!it) return cur;
    const rest = cur.filter((x) => x.id !== id);
    const last = rest.map((x) => x.group ?? '').lastIndexOf(group ?? '');
    const out = [...rest];
    out.splice(last >= 0 ? last + 1 : out.length, 0, { ...it, group });
    return sortGroups(out);
  });
  const renameGroup = (from: string, to: string) => setIngs((cur) => cur.map((x) => ((x.group ?? '') === from ? { ...x, group: to.trim() || undefined } : x)));
  const update = (id: string, patch: Partial<EditIng>) =>
    setIngs((cur) =>
      cur.map((i) => {
        if (i.id !== id) return i;
        const n = { ...i, ...patch };
        // „nach Gefühl“: keine Zahl speichern
        if (patch.unit !== undefined && noFixedAmount(patch.unit)) n.amount = '';
        if (patch.name !== undefined && !n.manualFood) n.foodId = matchFood(patch.name)?.id;
        // jede eigene Korrektur von Menge, Einheit oder Name erledigt die Import-Hinweise dieser Zutat (Prüfung immer am aktuellen Stand)
        if (patch.amount !== undefined || patch.unit !== undefined || patch.name !== undefined) n.issues = n.issues.filter((x) => /Nährwert/.test(x));
        if (patch.foodId !== undefined || (patch.name !== undefined && n.foodId)) n.issues = n.issues.filter((x) => !/Nährwert/.test(x));
        return n;
      }),
    );

  const recipeBase: Recipe = useMemo(() => {
    const now = Date.now();
    const ingredients: Ingredient[] = ings
      .filter((i) => i.name.trim())
      .map((i) => ({
        id: i.id,
        name: i.name.trim(),
        amount: noFixedAmount(i.unit) ? undefined : qtyOf(i.amount).amount,
        rangeMin: noFixedAmount(i.unit) ? undefined : qtyOf(i.amount).rangeMin,
        unit: i.unit,
        unitSize: LOOSE_UNITS.includes(i.unit) && toNum(i.sizeAmount) ? { amount: toNum(i.sizeAmount)!, unit: i.sizeUnit } : undefined,
        foodId: i.foodId,
        proteinPer100: toNum(i.protein),
        kcalPer100: toNum(i.kcal),
        glutenFreeConfirmed: i.gfConfirmed || undefined,
        group: i.group?.trim() || undefined,
        note: i.note?.trim() || undefined,
      }));
    const mp = toNum(manualP);
    const mk = toNum(manualK);
    const cleanSteps = steps.map((x) => x.trim()).filter(Boolean);
    // Kochmodus: korrigierte Zuordnung je Schritt (nur vorhandene Zutaten); unkorrigierte Schritte behalten die automatische
    const filled = stepItems.filter((x) => x.text.trim());
    const ids = new Set(ingredients.map((i) => i.id));
    const auto = filled.some((x) => x.ings) ? autoStepIngredients(cleanSteps, ingredients) : [];
    const stepIngredients = filled.some((x) => x.ings) ? filled.map((x, k) => (x.ings ?? auto[k] ?? []).filter((id) => ids.has(id))) : undefined;
    return {
      stepIngredients,
      id: existing?.id ?? uid('r'),
      title: title.trim(),
      photoUri,
      // Rezeptmenge: interne Bezugsgröße bleibt erhalten (neue Rezepte: 1) – keine Personenzahl nötig
      servings: cake ? cakePieces(existing) : (servings ?? existing?.servings ?? 1),
      amountModel: modelChoice,
      moments: cleanMoments(moments),
      presentation: presText.trim() || presPhotos.length ? { text: presText.trim() || undefined, photos: presPhotos.length ? presPhotos : undefined } : undefined,
      ingredients,
      steps: cleanSteps,
      minutes: toNum(minutes),
      bakeTime: bakeTime.trim() || undefined,
      temperature: temperature.trim() || undefined,
      category,
      mealTypes,
      kinds,
      tags,
      favorite: existing?.favorite ?? false,
      // Bildliste nur bei mehreren Fotos (Titelbild zuerst)
      photoCandidates: photos.length > 1 ? photoList(photoUri, photos) : undefined,
      catOverrides: overrides,
      variantOf: existing?.variantOf,
      variants: existing?.variants,
      occasion: existing?.occasion,
      manualPerServing: mp !== undefined || mk !== undefined ? { protein: mp, kcal: mk } : undefined,
      sourceUrl: sourceUrl.trim() || undefined,
      isIdea: inspiration || (ingredients.length === 0 && cleanSteps.length === 0) ? true : undefined,
      // gewählte Alternativen bleiben, solange Zutaten und Schritte unverändert sind; sonst gilt die bearbeitete Fassung als neues Original
      swap:
        existing?.swap && ingredientsKey({ ingredients }) === ingredientsKey(existing) && cleanSteps.join('\n') === existing.steps.map((x) => x.trim()).filter(Boolean).join('\n')
          ? existing.swap
          : undefined,
      storage: existing?.storage,
      // Angaben aus der Rezeptvorlage bleiben erhalten (Stückzahl, Backform, Zeiten, Temperaturen, Nährwerte laut Vorlage)
      pieces: existing?.pieces,
      bakeware: existing?.bakeware,
      times: existing?.times,
      temps: existing?.temps,
      sourceNutrition: existing?.sourceNutrition,
      description: existing?.description,
      notes: notes.length ? notes : undefined,
      importInfo: existing?.importInfo ?? (draft ? { from: draft.from ?? 'instagram', taken: draft.taken, missing: draft.missing, site: draft.site } : undefined),
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    };
  }, [ings, overrides, manualP, manualK, steps, stepItems, existing, title, photoUri, photos, servings, cake, minutes, category, mealTypes, kinds, tags, sourceUrl, draft, modelChoice, moments, presText, presPhotos, inspiration, bakeTime, temperature, notes]);
  // Manuelle Kennzeichnungen bleiben bei Zutatenänderungen erhalten – Widersprüche zeigt der Bereich „Ernährungskennzeichnung“
  const recipe = recipeBase;
  // automatisch passende Genussmomente (aus Rezeptart, Name und Zutaten) – im Auswahlfeld abwählbar
  const autoMoments = useMemo(() => [...autoOccasions(recipe), ...autoTypes(recipe)], [recipe]);
  const suggested = useMemo(() => (kinds.length ? [] : suggestKinds(recipe)), [kinds.length, recipe]);
  const n = recipeNutrition(recipe);
  const rules = rulesOf(store.profile);

  const problems: string[] = [];
  if (!title.trim()) problems.push('Titel fehlt');
  if (servings === undefined && !cake && !batch && !recipe.isIdea) problems.push('Portionszahl bitte angeben – sie stand nicht in der Quelle');
  if (!recipe.isIdea && kinds.length === 0) problems.push('Mindestens eine Rezeptart wählen');
  // offene Angaben – immer aus dem aktuellen Bearbeitungsstand (nicht aus dem ursprünglichen Import)
  const checkIssues = (i: EditIng) => i.issues.filter((x) => !/Nährwert/.test(x));
  const noAmountOf = (i: EditIng) => qtyOf(i.amount).amount === undefined && !noFixedAmount(i.unit);
  const conflicts = useMemo(() => dietConflicts(classifyRecipe(recipe)), [recipe]);
  const openAt = (key: string, then?: () => void) => {
    then?.();
    setTimeout(() => jump(key), 60);
  };
  const openItems: OpenItem[] = [
    ...(!title.trim() ? [{ key: 'title', label: 'Rezeptname ergänzen', onPress: () => openAt('title') }] : []),
    ...(title.trim() && titleUnsure ? [{ key: 'title-check', label: 'Rezeptname prüfen (unsicher gelesen)', onPress: () => openAt('title') }] : []),
    ...unclear.map((u) => ({ key: `u-${u.id}`, label: `Zuordnung prüfen: „${u.text.length > 40 ? `${u.text.slice(0, 40)}…` : u.text}“`, onPress: () => openAt('unclear') })),
    ...(servings === undefined && !cake && !batch && !recipe.isIdea ? [{ key: 'servings', label: 'Portionen festlegen', onPress: () => openAt('meta') }] : []),
    ...(!recipe.isIdea && kinds.length === 0 ? [{ key: 'kinds', label: 'Rezeptart wählen', onPress: () => openAt('kinds') }] : []),
    ...(inspiration
      ? []
      : ings
          .filter((i) => i.name.trim() && (noAmountOf(i) || checkIssues(i).length > 0))
          .map((i) => ({ key: `ing-${i.id}`, label: noAmountOf(i) ? `Menge fehlt: ${i.name}` : `${i.name}: ${checkIssues(i)[0]}`, onPress: () => openAt(`ing-${i.id}`, () => setOpenIng(i.id)) }))),
    ...conflicts.map((c) => ({ key: `diet-${c.id}`, label: `„${c.label}“ passt nicht zu den Zutaten`, onPress: () => openAt('diet') })),
    ...(!recipe.isIdea && !steps.some((x) => x.trim()) ? [{ key: 'steps', label: 'Zubereitung ergänzen', onPress: () => openAt('steps') }] : []),
  ];
  // Originaltext importierter Zeilen (für „Zur Zubereitung verschieben“)
  const rawOf = useMemo(() => Object.fromEntries((draft?.ingredients ?? []).map((i) => [i.id, i.raw])), [draft]);
  const ingToStep = (i: EditIng) => {
    const before = { ings, stepItems };
    const q = qtyOf(i.amount);
    const text = (rawOf[i.id] || fmtIngredientLine({ name: i.name, amount: q.amount, unit: i.unit, rangeMin: q.rangeMin })).trim();
    setIngs((cur) => cur.filter((x) => x.id !== i.id));
    setStepItems((cur) => [...cur, { id: uid('s'), text }]);
    setOpenIng(undefined);
    undo.offer('Zur Zubereitung verschoben', () => {
      setIngs(before.ings);
      setStepItems(before.stepItems);
    });
  };
  const stepToIng = (st: StepItem) => {
    const before = { ings, stepItems };
    // Menge, Einheit und Name neu erkennen – zur Bestätigung geöffnet
    const p = parseIngredientLine(st.text);
    const ni = newIng({ id: p.id, name: p.name, amount: noFixedAmount(p.unit) ? '' : amountStr(p.amount, p.unit, p.rangeMin), unit: normUnit(p.unit), foodId: p.foodId, issues: p.issues.filter((x) => !/Menge fehlt/.test(x)) });
    rawOf[ni.id] = st.text;
    setStepItems((cur) => cur.filter((x) => x.id !== st.id));
    setIngs((cur) => [...cur, ni]);
    setOpenStep(undefined);
    setOpenIng(ni.id);
    undo.offer('Zu den Zutaten verschoben', () => {
      setIngs(before.ings);
      setStepItems(before.stepItems);
    });
  };
  const removeIng = (i: EditIng) => {
    const before = ings;
    setIngs((cur) => cur.filter((x) => x.id !== i.id));
    setOpenIng(undefined);
    undo.offer('Zutat gelöscht', () => setIngs(before));
  };

  /** Ergebnis der Bildverarbeitung übernehmen – bereits eingegebene Angaben werden nie überschrieben, nur ergänzt */
  /**
   * Gelesenes Rezept übernehmen. `prev` = früheres Ergebnis derselben Bilder (z. B. vor „Bildausschnitt anpassen“):
   * dessen Angaben werden ersetzt, sofern sie unverändert sind – eigene Eingaben und Korrekturen bleiben immer erhalten.
   */
  const applyScan = (r: ScanResult, prev?: ScanResult) => {
    const d = r.draft;
    const p = prev?.draft;
    const fromPrev = <T,>(cur: T, old: T | undefined) => p !== undefined && old !== undefined && cur === old;
    // unveränderte Angaben des früheren Ergebnisses gelten als leer
    const titleNow = fromPrev(title.trim(), p?.title?.trim()) ? '' : title.trim();
    const minutesNow = fromPrev(minutes.trim(), p?.minutes ? numStr(p.minutes) : undefined) ? '' : minutes.trim();
    const bakeNow = fromPrev(bakeTime.trim(), prev?.extras.bakeTime) ? '' : bakeTime.trim();
    const tempNow = fromPrev(temperature.trim(), prev?.extras.temperature) ? '' : temperature.trim();
    const presNow = fromPrev(presText.trim(), prev?.extras.presentation) ? '' : presText.trim();
    const prevIng = new Map((p?.ingredients ?? []).map((i) => [i.id, i.name.trim()]));
    const prevSteps = new Set(p?.steps ?? []);
    const ingsNow = ings.filter((i) => !(prevIng.has(i.id) && prevIng.get(i.id) === i.name.trim()));
    const stepsNow = stepItems.filter((x) => !prevSteps.has(x.text));
    const notesNow = notes.filter((n) => !(p?.notes ?? []).includes(n));
    const unclearNow = unclear.filter((u) => !(p?.unclear ?? []).some((x) => x.text === u.text));
    if (p) {
      if (!titleNow) setTitle('');
      if (!minutesNow) setMinutes('');
      if (!bakeNow) setBakeTime('');
      if (!tempNow) setTemperature('');
      if (!presNow) setPresText('');
      setIngs(ingsNow.length ? ingsNow : [newIng()]);
      setStepItems(stepsNow);
      setNotes(notesNow);
      setUnclear(unclearNow);
    }
    if (!titleNow && d.title) {
      setTitle(d.title);
      setTitleUnsure(!!r.titleUnsure);
    }
    if (d.servings && !servingsTouched.current) setServings(d.servings);
    if (!minutesNow && d.minutes) setMinutes(numStr(d.minutes));
    if (!bakeNow && r.extras.bakeTime) setBakeTime(r.extras.bakeTime);
    if (!tempNow && r.extras.temperature) setTemperature(r.extras.temperature);
    if (r.extras.bakeTime || r.extras.temperature) setBakeOpen(true);
    if (!presNow && r.extras.presentation) {
      setPresText(r.extras.presentation);
      setPresOpen(true);
    }
    // Zutaten: nur neue (gleiche Zutat bereits vorhanden ⇒ bleibt wie eingegeben)
    const same = (a: { name: string; foodId?: string }, b: { name: string; foodId?: string }) =>
      a.name.trim().toLowerCase() === b.name.trim().toLowerCase() || (!!a.foodId && a.foodId === b.foodId && !FOOD_BY_ID[a.foodId]?.generic) || similar(a.name, b.name) >= 0.85;
    const fresh = d.ingredients.filter((x) => x.name.trim() && !ingsNow.some((i) => i.name.trim() && same(i, x)));
    const asEdit = (i: DraftIngredient) => newIng({ id: i.id, name: i.name, amount: noFixedAmount(i.unit) ? '' : amountStr(i.amount, i.unit, i.rangeMin), unit: normUnit(i.unit), foodId: i.foodId, issues: i.issues });
    fresh.forEach((i) => (rawOf[i.id] = i.raw));
    if (fresh.length) setIngs([...ingsNow.filter((i) => i.name.trim()), ...fresh.map(asEdit)]);
    // Schritte: nur neue Sätze
    const newSteps = d.steps.filter((t) => !stepsNow.some((x) => similar(x.text, t) >= 0.8));
    if (newSteps.length) setStepItems([...stepsNow.filter((x) => x.text.trim()), ...newSteps.map((text) => ({ id: uid('s'), text }))]);
    const newNotes = (d.notes ?? []).filter((n) => !notesNow.includes(n));
    if (newNotes.length) setNotes([...notesNow, ...newNotes]);
    const newUnclear = (d.unclear ?? []).filter((u) => !unclearNow.some((x) => x.text === u.text) && !ingsNow.some((i) => similar(i.name, u.text) >= 0.85) && !stepsNow.some((x) => similar(x.text, u.text) >= 0.85));
    if (newUnclear.length) setUnclear([...unclearNow, ...newUnclear]);
    if (!d.ingredients.length && !d.steps.length && !d.title) ui.showToast('Kein Rezepttext erkannt');
  };
  const resolveUnclear = (u: UnclearLine, to: 'ing' | 'step' | 'info' | 'drop') => {
    setUnclear((cur) => cur.filter((x) => x.id !== u.id));
    if (to === 'ing') {
      const p = parseIngredientLine(u.text);
      const ni = newIng({ id: p.id, name: p.name, amount: noFixedAmount(p.unit) ? '' : amountStr(p.amount, p.unit, p.rangeMin), unit: normUnit(p.unit), foodId: p.foodId, issues: p.issues.filter((x) => !/Menge fehlt/.test(x)) });
      rawOf[ni.id] = u.text;
      setIngs((cur) => [...cur, ni]);
    } else if (to === 'step') setStepItems((cur) => [...cur, { id: uid('s'), text: u.text }]);
    else if (to === 'info') setNotes((cur) => [...cur, u.text]);
  };
  /** gelesenes Bild ausdrücklich als Rezeptfoto übernehmen */
  const useScanPhoto = async (uri: string) => {
    setPhotoBusy(true);
    try {
      const ref = await savePhoto(uri);
      setPhotos((list) => (list.includes(ref) ? list : [...list, ref]));
      setMainSel(ref);
    } catch (e) {
      setPhotoError(e instanceof Error ? e.message : 'Das Foto konnte nicht gespeichert werden.');
    } finally {
      setPhotoBusy(false);
    }
  };

  const save = async () => {
    setTried(true);
    if (problems.length || photoBusy) return;
    // importierte Webfotos möglichst in den eigenen Medienspeicher übernehmen (sonst bleibt die https-Adresse)
    // alle Fotos einheitlich in den eigenen Medienspeicher übernehmen (importiert wie selbst hochgeladen);
    // erlaubt ein Server das nicht, bleibt seine https-Adresse als dauerhafte Referenz
    const list = recipe.photoCandidates ?? (recipe.photoUri ? [recipe.photoUri] : []);
    const keptList = await Promise.all(list.map((u) => (u.startsWith('media:') ? u : keepImportedPhoto(u).then((k) => k ?? u).catch(() => u))));
    const kept = recipe.photoUri ? keptList[list.indexOf(recipe.photoUri)] ?? recipe.photoUri : undefined;
    // Foto nur durch bewusstes Entfernen löschen – als Markierung für alle Geräte
    const removed = !kept && !!existing && !!mainPhoto(existing) ? Date.now() : kept ? undefined : existing?.photoRemovedAt;
    store.upsertRecipe({ ...recipe, photoUri: kept, photoCandidates: recipe.photoCandidates ? [...new Set(keptList)] : undefined, photoRemovedAt: removed });
    ui.close();
    const planned = !existing && planAfterSave(s.planFor, recipe);
    ui.showToast(existing ? 'Rezept gespeichert' : recipe.isIdea ? 'Als Rezeptidee gespeichert' : planned ? 'Rezept angelegt und eingeplant' : 'Rezept angelegt');
    ui.openRecipe(recipe.id);
  };

  const [photoBusy, setPhotoBusy] = useState(false);
  const [photoError, setPhotoError] = useState<string | undefined>();
  /** Foto sofort dauerhaft im Medienspeicher ablegen – nie die temporäre Adresse der Bildauswahl */
  const pickPhoto = async () => {
    setPhotoError(undefined);
    let res: ImagePicker.ImagePickerResult;
    try {
      res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.8, allowsEditing: true, aspect: [4, 3] });
    } catch {
      setPhotoError('Die Fotoauswahl konnte nicht geöffnet werden. Bitte erlaube den Zugriff auf deine Fotos und versuche es erneut.');
      return;
    }
    if (res.canceled || !res.assets[0]) return;
    setPhotoBusy(true);
    try {
      const ref = await savePhoto(res.assets[0].uri, { width: res.assets[0].width });
      // neues Foto ergänzen; ohne bisheriges Foto wird es das Titelbild
      setPhotos((list) => (list.includes(ref) ? list : [...list, ref]));
      if (!photoUri) setMainSel(ref);
    } catch (e) {
      setPhotoError(e instanceof Error ? e.message : 'Das Foto konnte nicht gespeichert werden.');
    } finally {
      setPhotoBusy(false);
    }
  };

  const [presBusy, setPresBusy] = useState(false);
  /** Foto für „Anrichten & Präsentieren“ – ebenfalls sofort im Medienspeicher */
  const pickPresPhoto = async () => {
    setPhotoError(undefined);
    let res: ImagePicker.ImagePickerResult;
    try {
      res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.8 });
    } catch {
      setPhotoError('Die Fotoauswahl konnte nicht geöffnet werden. Bitte erlaube den Zugriff auf deine Fotos und versuche es erneut.');
      return;
    }
    if (res.canceled || !res.assets[0]) return;
    setPresBusy(true);
    try {
      const ref = await savePhoto(res.assets[0].uri, { width: res.assets[0].width });
      setPresPhotos((l) => (l.includes(ref) ? l : [...l, ref]));
    } catch (e) {
      setPhotoError(e instanceof Error ? e.message : 'Das Foto konnte nicht gespeichert werden.');
    } finally {
      setPresBusy(false);
    }
  };

  const toggle = <T,>(arr: T[], v: T) => (arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v]);

  return (
    <Sheet
      visible
      title={existing ? 'Rezept bearbeiten' : draft ? 'Entwurf prüfen' : 'Neues Rezept anlegen'}
      onClose={ui.close}
      testID="editor-sheet"
      footer={
        <>
          {undo.bar}
          <Button testID="editor-save" icon="checkmark" label={recipe.isIdea && !existing ? 'Als Idee speichern' : 'Speichern'} onPress={save} style={{ flexGrow: 1 }} />
          <Button label="Abbrechen" kind="ghost" onPress={ui.close} />
        </>
      }
    >
      {/* 0. Einstieg: manuell oder Text aus Foto/Screenshot – bei Entwürfen und Rezepten: Bilder ergänzen */}
      {!existing && !draft ? (
        <EntryChoice value={entry} onChange={setEntry} />
      ) : (
        <Pressable testID="editor-scan-more" accessibilityRole="button" aria-expanded={entry === 'scan'} onPress={() => setEntry(entry === 'scan' ? 'manual' : 'scan')} hitSlop={6} style={{ alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 36 }}>
          <Ionicons name="scan-outline" size={17} color={C.navy} />
          <Text style={[F.small, { color: C.navy, fontFamily: FONT[600] }]}>Text aus Foto oder Screenshot ergänzen</Text>
        </Pressable>
      )}
      {/* bleibt beim Umschalten erhalten (gelesene Bilder, Originaltext) */}
      <View style={{ display: entry === 'scan' ? 'flex' : 'none' }}>
        <ScanPanel testID="editor-scan" onResult={applyScan} onUsePhoto={useScanPhoto} />
      </View>
      {/* 1. kompakter Status – nur wenn etwas offen ist (oder ein Import geprüft wird) */}
      {(draft || openItems.length > 0) && <ReviewStatus testID="editor-check" headline={draft ? 'Rezept importiert' : undefined} items={openItems} />}
      {tried && problems.length > 0 && <Notice tone="pink" icon="alert-circle-outline" text={problems.join(' · ')} />}
      {/* 2. Foto und Titel */}
      {photoUri ? (
        <View style={{ alignSelf: 'flex-start', width: '100%', maxWidth: 360 }} testID="editor-photo-frame">
          <RecipePhoto uri={photoUri} testID="editor-photo" label="Titelbild" style={{ width: '100%', aspectRatio: 4 / 3, borderRadius: R.md, backgroundColor: C.sandDeep }} fallback={<View style={{ width: '100%', aspectRatio: 4 / 3, borderRadius: R.md, backgroundColor: C.sandDeep }} />} />
          {/* nur im Bearbeitungsmodus: Foto entfernen – wirksam erst mit „Speichern“ */}
          {!photoBusy && <PhotoX testID="editor-photo-remove" label="Titelbild entfernen" onPress={() => removePhoto(photoUri)} />}
        </View>
      ) : null}
      {photos.length > 1 && (
        <View style={{ gap: 6 }} testID="editor-photos">
          <Text style={[F.small, { color: C.muted }]}>Foto antippen, um es als Titelbild zu verwenden</Text>
          <Row gap={10} style={{ alignItems: 'flex-start' }}>
            {photos.map((u, i) => {
              const isMain = u === photoUri;
              return (
                <View key={u} testID={`editor-photo-${i}`} style={{ alignItems: 'center', gap: 4 }} {...{ dataSet: { main: isMain ? 'true' : 'false' } }}>
                  <View>
                    <Pressable
                      accessibilityRole="radio"
                      aria-checked={isMain}
                      accessibilityLabel={isMain ? `Foto ${i + 1} – Titelbild` : `Foto ${i + 1} als Titelbild verwenden`}
                      onPress={() => setMainSel(u)}
                      style={{ borderRadius: R.sm + 3, borderWidth: 3, borderColor: isMain ? C.navy : 'transparent' }}
                    >
                      <RecipePhoto uri={u} style={{ width: 76, height: 76, borderRadius: R.sm, backgroundColor: C.sandDeep }} fallback={<View style={{ width: 76, height: 76, borderRadius: R.sm, backgroundColor: C.sandDeep }} />} />
                    </Pressable>
                    <PhotoX testID={`editor-photo-remove-${i}`} label={`Foto ${i + 1} entfernen`} small onPress={() => removePhoto(u)} />
                  </View>
                  {isMain ? (
                    <View testID="editor-photo-main-badge" style={{ backgroundColor: C.navy, borderRadius: R.pill, paddingHorizontal: 8, paddingVertical: 2 }}>
                      <Text style={{ fontFamily: FONT[700], fontSize: 11, color: C.white }}>Titelbild</Text>
                    </View>
                  ) : (
                    <View style={{ height: 19 }} />
                  )}
                </View>
              );
            })}
          </Row>
        </View>
      )}
      <Pressable
        testID="editor-photo-pick"
        accessibilityRole="button"
        accessibilityLabel={photos.length ? 'Weiteres Foto hinzufügen' : 'Foto hinzufügen'}
        disabled={photoBusy}
        onPress={pickPhoto}
        style={({ pressed }) => ({ alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44, opacity: pressed || photoBusy ? 0.6 : 1 })}
      >
        <Ionicons name="camera-outline" size={18} color={C.navy} />
        <Text style={[F.small, { color: C.navy, fontFamily: FONT[600] }]}>{photoBusy ? 'Foto wird gespeichert …' : photos.length ? 'Weiteres Foto hinzufügen' : 'Foto hinzufügen'}</Text>
        {!photos.length && !photoBusy && <Text style={[F.small, { color: C.muted }]}>(optional)</Text>}
      </Pressable>
      {photoError && <Notice tone="pink" icon="alert-circle-outline" text={photoError} testID="photo-error" />}
      <View ref={jumpRef('title')}>
        <Field label="Titel" value={title} onChangeText={(t) => { setTitle(t); setTitleUnsure(false); }} placeholder="z. B. Linsen-Dal" testID="editor-title" />
      </View>
      {/* 3. Menge bzw. Portionen und Zubereitungszeit */}
      <View ref={jumpRef('meta')}>
        <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start' }} gap={S.lg}>
          <View style={{ gap: 6, flexShrink: 1, maxWidth: '100%' }}>
            <Text style={[F.small, { color: C.navy, fontFamily: FONT[600] }]}>{cake || batch ? 'Rezeptmenge' : 'Portionen (Rezeptmenge)'}</Text>
            {!cake && (
              <Row gap={6} testID="editor-model" style={{ flexWrap: 'wrap' }}>
                <Chip testID="editor-model-servings" label="Portionen" selected={!batch && !inspiration} onPress={() => { setInspiration(false); setModelChoice(isBatch({ kinds }) ? 'servings' : undefined); }} />
                <Chip testID="editor-model-batch" label="Original/doppelt" selected={batch && !inspiration} onPress={() => { setInspiration(false); setModelChoice(isBatch({ kinds }) ? undefined : 'batch'); }} />
                <Chip testID="editor-model-inspiration" label="Nur Inspiration" selected={inspiration} onPress={() => setInspiration(!inspiration)} />
              </Row>
            )}
            {inspiration ? (
              <Text style={[F.tiny, { color: C.muted, maxWidth: 360 }]} testID="editor-inspiration-note">
                Ohne Pflichtangaben speicherbar. Erst mit Zutaten und Mengen für Einkauf und Planung nutzbar.
              </Text>
            ) : batch ? (
              <Text style={[F.tiny, { color: C.muted, maxWidth: 360 }]} testID="editor-batch-note">
                Zutaten = Originalmenge. Beim Anzeigen und Einplanen wählst du Original- oder doppelte Menge – keine Personenzahl nötig.
              </Text>
            ) : cake ? (
              <View testID="editor-cake-pieces" style={{ gap: 2 }}>
                <Text style={[F.body, F.num, { fontFamily: FONT[600], color: C.navy }]}>{cakeLabel(existing)}</Text>
                <Text style={[F.tiny, { color: C.muted }]}>Zutaten für den ganzen Kuchen</Text>
              </View>
            ) : servings === undefined ? (
              <Row>
                <Tag label="Nicht angegeben" tone="warn" />
                <Button testID="editor-servings-set" label="Angeben" kind="soft" small onPress={() => { servingsTouched.current = true; setServings(1); }} />
              </Row>
            ) : (
              <Stepper testID="editor-servings" label="Portionen" value={servings} onChange={(v) => { servingsTouched.current = true; setServings(v); }} step={1} min={1} />
            )}
          </View>
          <View style={{ gap: 6 }}>
            <Field label="Zeitaufwand (Min.)" value={minutes} onChangeText={setMinutes} keyboardType="number-pad" style={{ width: 160 }} testID="editor-minutes" />
            {!bakeOpen && (
              <Pressable testID="editor-bake-add" accessibilityRole="button" onPress={() => setBakeOpen(true)} hitSlop={6}>
                <Text style={[F.tiny, { color: C.navy, textDecorationLine: 'underline' }]}>+ Backzeit & Temperatur</Text>
              </Pressable>
            )}
          </View>
          {bakeOpen && (
            <Row gap={S.sm} style={{ alignItems: 'flex-start' }}>
              <Field label="Backzeit" value={bakeTime} onChangeText={setBakeTime} placeholder="z. B. 25 Min." style={{ width: 140 }} testID="editor-bake-time" />
              <Field label="Temperatur" value={temperature} onChangeText={setTemperature} placeholder="z. B. 180 °C Umluft" style={{ width: 200 }} testID="editor-temperature" />
            </Row>
          )}
        </Row>
      </View>
      {/* 4. Rezeptarten (inkl. Genussmomente mit Unterkategorien) */}
      <View ref={jumpRef('kinds')} style={{ gap: 6 }} testID="editor-moments">
        <KindChips
          prefix="editor"
          kinds={kinds}
          onKinds={setKinds}
          moments={moments}
          onMoments={setMoments}
          momentsOn={momentsOpen}
          onMomentsOn={(on) => {
            setMomentsOpen(on);
            if (!on) setMoments({ occasions: [], types: [] });
          }}
          all={allRecipes}
          suggestedMoments={suggestedMoments}
          autoMoments={autoMoments}
          momentsToggleID="editor-moments-toggle"
          pickerID="editor-moments-picker"
        />
        {suggested.length > 0 && recipe.ingredients.length > 0 && (
          <Pressable testID="editor-kind-suggest" accessibilityRole="button" onPress={() => setKinds(suggested)} style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}>
            <Ionicons name="sparkles-outline" size={16} color={C.navy} />
            <Text style={[F.small, { color: C.navy, textDecorationLine: 'underline' }]}>Vorschlag übernehmen: {suggested.map((k) => KIND_LABEL[k]).join(', ')}</Text>
          </Pressable>
        )}
        {suggestedMoments && !inMoments({ moments }) && (
          <Pressable testID="editor-moments-suggest" accessibilityRole="button" onPress={() => { setMoments(suggestedMoments); setMomentsOpen(true); }} style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}>
            <Ionicons name="sparkles-outline" size={16} color={C.navy} />
            <Text style={[F.small, { color: C.navy, textDecorationLine: 'underline' }]}>Genussmoment-Vorschlag: {[...suggestedMoments.occasions, ...suggestedMoments.types].map(momentLabel).join(', ')}</Text>
          </Pressable>
        )}
      </View>
      {/* 5. Ernährungskennzeichnung */}
      <View ref={jumpRef('diet')}>
        <DietChips recipe={recipe} onOverride={setOverride} prefix="editor" />
      </View>
      {/* 6. kompakte Zutatenliste – immer nur eine Zutat geöffnet */}
      <View ref={jumpRef('ings')} style={{ gap: S.sm }} testID="editor-ingredients">
        <SectionHead title="Zutaten" right={`${ings.filter((i) => i.name.trim()).length} Zutaten`} />
        <ListCard>
          {ings.map((i, idx) => {
            const food = i.foodId ? FOOD_BY_ID[i.foodId] : undefined;
            const noAmount = noAmountOf(i);
            const q = qtyOf(i.amount);
            const a = q.amount;
            const open = openIng === i.id;
            const asIng = recipe.ingredients.find((x) => x.id === i.id);
            const iss = asIng ? checkIngredient(asIng, rules) : [];
            const gl = asIng ? glutenOf({ ...asIng, glutenFreeConfirmed: undefined }) : undefined;
            const extra = (
              <>
                <TextInput
                  testID={`ing-note-${idx}`}
                  value={i.note ?? ''}
                  onChangeText={(v) => setIngs((cur) => cur.map((x) => (x.id === i.id ? { ...x, note: v } : x)))}
                  placeholder="Zusatz, z. B. gestrichen, Größe M"
                  placeholderTextColor={C.placeholder}
                  accessibilityLabel="Zusatz zur Zutat"
                  style={inputSm}
                />
                <Row gap={6} testID={`ing-groups-${idx}`} style={{ alignItems: 'center' }}>
                  <Text style={[F.tiny, { color: C.muted }]}>Gruppe</Text>
                  {groupNames(ings).length > 0 && <Chip label="Ohne" selected={!i.group} onPress={() => setGroup(i.id, undefined)} />}
                  {groupNames(ings).map((g, gi) => (
                    <Chip key={g} testID={`ing-group-${idx}-${gi}`} label={g} selected={i.group === g} onPress={() => setGroup(i.id, g)} />
                  ))}
                  <Chip testID={`ing-group-new-${idx}`} icon="add" label="Neue Gruppe" onPress={() => setGroup(i.id, newGroupName(ings))} />
                </Row>
                {LOOSE_UNITS.includes(i.unit) &&
                  (() => {
                    const known = unitConversion(i.unit, food);
                    const own = toNum(i.sizeAmount);
                    return (
                      <View style={{ gap: 4 }} testID={`unit-size-${idx}`}>
                        <Row gap={6}>
                          <Text style={F.small}>1 {i.unit} =</Text>
                          <TextInput
                            testID={`unit-size-amount-${idx}`}
                            value={i.sizeAmount}
                            onChangeText={(v) => update(i.id, { sizeAmount: v })}
                            placeholder={known ? fmtNum(known.value, 1) : 'optional'}
                            placeholderTextColor={C.placeholder}
                            keyboardType="decimal-pad"
                            accessibilityLabel={`Gewicht oder Volumen je ${i.unit}`}
                            style={[inputSm, { width: 90 }]}
                          />
                          {(['g', 'ml'] as const).map((u) => (
                            <Chip key={u} label={u} selected={i.sizeUnit === u} onPress={() => update(i.id, { sizeUnit: u })} />
                          ))}
                        </Row>
                        <Text style={F.tiny}>
                          {own
                            ? 'Eigene Angabe – Nährwerte und Einkauf rechnen damit.'
                            : known
                              ? `Üblich: 1 ${i.unit} ≈ ${fmtNum(known.value, 1)} ${known.base}${known.estimated ? ' (Richtwert)' : ''}.`
                              : `Keine Standardgröße für „${i.unit}“ – g oder ml eintragen, sonst bleiben die Nährwerte offen.`}
                        </Text>
                      </View>
                    );
                  })()}
                {iss.map((x, k) => (
                  <Row key={k} gap={6} style={{ alignItems: 'flex-start', flexWrap: 'nowrap' }}>
                    <Ionicons name={x.level === 'block' ? 'close-circle' : x.level === 'review' ? 'alert-circle' : 'information-circle'} size={16} color={C.navy} />
                    <Text style={[F.tiny, { flex: 1, color: C.ink, fontFamily: x.level === 'block' ? FONT[700] : FONT[400] }]} testID={`ing-rule-${idx}-${k}`}>
                      {x.level === 'block' ? 'Ausgeschlossen – ' : x.level === 'review' ? 'Prüfen – ' : ''}
                      {x.text}
                    </Text>
                  </Row>
                ))}
                {rules.strictGluten && gl === 'check' && (
                  <Chip testID={`ing-gf-${idx}`} label={i.gfConfirmed ? 'Glutenfrei-Kennzeichnung bestätigt' : 'Packung ist als „glutenfrei“ gekennzeichnet'} selected={!!i.gfConfirmed} onPress={() => update(i.id, { gfConfirmed: !i.gfConfirmed })} />
                )}
              </>
            );
            const head = groupNames(ings).length > 0 && (idx === 0 || (ings[idx - 1].group ?? '') !== (i.group ?? ''));
            return (
              <React.Fragment key={i.id}>
              {head && (
                <GroupNameInput testID={`editor-group-${idx}`} name={i.group ?? ''} first={idx === 0} onRename={(to) => renameGroup(i.group ?? '', to)} />
              )}
              <IngLine
                first={idx === 0 || head}
                innerRef={jumpRef(`ing-${i.id}`)}
                testID={`ing-${idx}`}
                amountTestID={`ing-row-${idx}`}
                nameTestID={`ing-label-${idx}`}
                amount={noFixedAmount(i.unit) ? 'Nach Gefühl' : a !== undefined ? fmtAmount(a, i.unit, q.rangeMin) : ''}
                name={i.name || 'Neue Zutat'}
                missing={!!i.name.trim() && noAmount && !inspiration}
                check={!noAmount && checkIssues(i).length ? checkIssues(i)[0] : undefined}
                open={open}
                onPress={() => {
                  setOpenIng(open ? undefined : i.id);
                  setOpenStep(undefined);
                }}
              >
                <AmountFixCard
                  key={i.id}
                  ing={{ name: i.name, foodId: i.foodId, amount: a, unit: i.unit, rangeMin: q.rangeMin }}
                  missing={noAmount}
                  live={(p) =>
                    update(i.id, {
                      ...(p.name !== i.name ? { name: p.name } : {}),
                      ...(p.amountText !== i.amount ? { amount: p.amountText } : {}),
                      ...(p.unit && p.unit !== i.unit ? { unit: p.unit } : {}),
                    })
                  }
                  autoFocus={!i.name}
                  servings={servings}
                  text={steps.join('\n')}
                  tid={String(idx)}
                  ids={{
                    editor: `ing-edit-${idx}`,
                    name: `ing-name-${idx}`,
                    amount: `ing-amount-${idx}`,
                    unit: `ing-unit-${idx}`,
                    units: `unit-menu-${idx}`,
                    unitChip: (u) => `unit-${idx}-${u}`,
                    suggestion: `ing-suggest-${idx}`,
                    suggestionText: `ing-suggest-${idx}-text`,
                    accept: `ing-suggest-${idx}-accept`,
                    totaste: `ing-suggest-${idx}-totaste`,
                    save: `ing-done-${idx}`,
                    remove: `ing-remove-${idx}`,
                    toSteps: `ing-to-steps-${idx}`,
                  }}
                  onSave={() => {
                    // „Fertig“ bestätigt unsicher gelesene bzw. aus dem Fließtext übernommene Angaben
                    if (i.issues.some((x) => x === UNSURE_ISSUE || x === FROM_TEXT_ISSUE)) update(i.id, { issues: i.issues.filter((x) => x !== UNSURE_ISSUE && x !== FROM_TEXT_ISSUE) });
                    setOpenIng(undefined);
                  }}
                  onCancel={() => setOpenIng(undefined)}
                  onRemove={() => removeIng(i)}
                  onMoveToSteps={i.name.trim() ? () => ingToStep(i) : undefined}
                >
                  {extra}
                </AmountFixCard>
              </IngLine>
              </React.Fragment>
            );
          })}
          <AddLink
            testID="add-ingredient"
            label="Zutat hinzufügen"
            onPress={() => {
              const ni = newIng();
              setIngs((cur) => [...cur, ni]);
              setOpenIng(ni.id);
              setOpenStep(undefined);
            }}
          />
        </ListCard>
      </View>

      {/* 7. nummerierte Zubereitungsschritte */}
      <View ref={jumpRef('steps')} style={{ gap: S.sm }} testID="editor-steps">
        <SectionHead title="Zubereitung" right={`${steps.filter((x) => x.trim()).length} Schritte`} />
        <ListCard>
          <StepList
            testID="steps"
            items={stepItems}
            onChange={setStepItems}
            openId={openStep}
            setOpenId={(id) => {
              setOpenStep(id);
              if (id) setOpenIng(undefined);
            }}
            onMoveToIngredients={stepToIng}
            renderExtra={(it, idx) => <StepIngredients item={it} index={idx} items={stepItems} setItems={setStepItems} ingredients={recipe.ingredients} />}
            stepTestID={(idx) => `step-${idx}`}
            numTestID={(idx) => `step-num-${idx}`}
          />
          <AddLink
            testID="add-step"
            label="Schritt hinzufügen"
            onPress={() => {
              const it = { id: uid('s'), text: '' };
              setStepItems((cur) => [...cur, it]);
              setOpenStep(it.id);
              setOpenIng(undefined);
            }}
          />
        </ListCard>
        {notes.map((n, i) => (
          <Row key={`${i}-${n}`} gap={6} style={{ alignItems: 'flex-start', flexWrap: 'nowrap' }} testID={`editor-note-${i}`}>
            <Ionicons name="information-circle-outline" size={15} color={C.muted} style={{ marginTop: 2 }} />
            <Text style={[F.tiny, { flex: 1, color: C.muted }]}>{n}</Text>
            <Pressable testID={`editor-note-remove-${i}`} accessibilityRole="button" accessibilityLabel="Hinweis entfernen" hitSlop={8} onPress={() => setNotes(notes.filter((_, k) => k !== i))}>
              <Ionicons name="close" size={15} color={C.muted} />
            </Pressable>
          </Row>
        ))}
      </View>
      {unclear.length > 0 && (
        <View ref={jumpRef('unclear')} testID="editor-unclear" style={{ gap: S.sm }}>
          <SectionHead title="Zuordnung prüfen" right={`${unclear.length} ${unclear.length === 1 ? 'Zeile' : 'Zeilen'}`} />
          <ListCard>
            {unclear.map((u, i) => (
              <View key={u.id} testID={`editor-unclear-${i}`} style={{ gap: 6, paddingVertical: 10, borderTopWidth: i ? 1 : 0, borderTopColor: C.line }}>
                <Text style={F.small}>{u.text}</Text>
                <Row gap={6}>
                  <Chip testID={`editor-unclear-${i}-ing`} label={`Zutat${u.guess === 'ingredient' ? ' ✦' : ''}`} onPress={() => resolveUnclear(u, 'ing')} />
                  <Chip testID={`editor-unclear-${i}-step`} label={`Zubereitungsschritt${u.guess === 'step' ? ' ✦' : ''}`} onPress={() => resolveUnclear(u, 'step')} />
                  <Chip testID={`editor-unclear-${i}-info`} label="Hinweis" onPress={() => resolveUnclear(u, 'info')} />
                  <Chip testID={`editor-unclear-${i}-drop`} label="Entfernen" onPress={() => resolveUnclear(u, 'drop')} />
                </Row>
              </View>
            ))}
          </ListCard>
        </View>
      )}

      {/* 8. Anrichten & Präsentieren */}
      <Fold testID="editor-presentation" title="Anrichten & Präsentieren" right={presText.trim() || presPhotos.length ? 'ergänzt' : 'optional'} open={presOpen} onToggle={() => setPresOpen(!presOpen)}>
        <AutoGrowInput
          testID="editor-presentation-text"
          value={presText}
          onChangeText={setPresText}
          placeholder="z. B. Dip in einer flachen Schale mit Olivenöl-Spirale, Kräutern und Granatapfelkernen servieren …"
          placeholderTextColor={C.placeholder}
          accessibilityLabel="Anrichten und Präsentieren"
          minHeight={72}
          style={{ borderRadius: R.md, borderWidth: 1.5, borderColor: C.line, backgroundColor: C.white, padding: 12, fontSize: 16, color: C.navy, fontFamily: FONT[500] }}
        />
        <Row gap={8}>
          {presPhotos.map((u, i) => (
            <View key={u}>
              <RecipePhoto uri={u} style={{ width: 76, height: 76, borderRadius: R.sm, backgroundColor: C.sandDeep }} fallback={<View style={{ width: 76, height: 76, borderRadius: R.sm, backgroundColor: C.sandDeep }} />} />
              <PhotoX testID={`editor-pres-photo-remove-${i}`} label={`Präsentationsfoto ${i + 1} entfernen`} small onPress={() => setPresPhotos(presPhotos.filter((x) => x !== u))} />
            </View>
          ))}
          <Button testID="editor-pres-photo" small kind="ghost" icon="image-outline" label={presBusy ? 'Foto wird gespeichert …' : 'Foto zur Präsentation'} disabled={presBusy} onPress={pickPresPhoto} />
        </Row>
      </Fold>

      {/* 9. Nährwerte & Berechnung – standardmäßig geschlossen */}
      <Fold testID="editor-nutrition" title="Nährwerte & Berechnung" right={`${n.provisional ? 'ca. ' : ''}${fmtNum(recipeNutrition({ ...recipe, manualPerServing: undefined }).perServing.protein)} g Protein`} open={nutrOpen} onToggle={() => setNutrOpen(!nutrOpen)}>
        <Text style={[F.small, F.num]} testID="editor-calc">
          {cake ? 'Pro Stück' : 'Pro Portion'} berechnet: {n.provisional ? 'ca. ' : ''}
          {fmtNum(recipeNutrition({ ...recipe, manualPerServing: undefined }).perServing.protein)} g Protein · {fmtNum(recipeNutrition({ ...recipe, manualPerServing: undefined }).perServing.kcal)} kcal
          {n.missing.length ? ` · fehlend: ${n.missing.map((m) => (m.reason === 'nach Gefühl' ? `${m.name} (nach Gefühl)` : m.name)).join(', ')}` : ''}
        </Text>
        <Row>
          <Field label="Protein manuell (g)" value={manualP} onChangeText={setManualP} keyboardType="decimal-pad" style={{ flex: 1, minWidth: 140 }} hint="Leer lassen = berechnen" />
          <Field label="kcal manuell" value={manualK} onChangeText={setManualK} keyboardType="decimal-pad" style={{ flex: 1, minWidth: 140 }} />
        </Row>
        <FoodMapList
          testID="editor-foods"
          items={ings.filter((i) => i.name.trim()).map((i) => ({ id: i.id, name: i.name, foodId: i.foodId, own: !i.foodId && toNum(i.protein) !== undefined ? `Eigene Werte: ${i.protein} g Protein/100 g` : undefined }))}
          onPick={(id, foodId) => update(id, { foodId, manualFood: true })}
          extra={(id) => {
            const i = ings.find((x) => x.id === id);
            if (!i) return null;
            return (
              <Row>
                <Field label="Protein je 100 g (Produktangabe)" value={i.protein} onChangeText={(v) => update(id, { protein: v })} keyboardType="decimal-pad" style={{ flex: 1, minWidth: 150 }} />
                <Field label="kcal je 100 g" value={i.kcal} onChangeText={(v) => update(id, { kcal: v })} keyboardType="decimal-pad" style={{ flex: 1, minWidth: 120 }} />
              </Row>
            );
          }}
        />
        <Text style={[F.tiny, { color: C.muted }]}>Lebensmitteldatenbank (BLS/USDA) je 100 g. „ca.“ = geschätzt oder unvollständig.</Text>
      </Fold>

      <Fold testID="editor-more" title="Weitere Angaben" right="Quelle, Merkmale" open={moreOpen} onToggle={() => setMoreOpen(!moreOpen)}>
        <Field label="Quellenlink (optional)" value={sourceUrl} onChangeText={setSourceUrl} autoCapitalize="none" keyboardType="url" placeholder="https://www.instagram.com/…" />
        <View style={{ gap: 6 }}>
          <Text style={[F.small, { color: C.navy, fontFamily: FONT[600] }]}>Eigene Merkmale (optional)</Text>
          <Row gap={6}>
            {[...new Set([...store.tags, ...tags])].filter((t) => !dietOfTag(t)).map((t) => (
              <Chip key={t} testID={`editor-tag-${t}`} label={t} selected={tags.includes(t)} onPress={() => setTags(toggle(tags, t))} />
            ))}
          </Row>
          <Row>
            <TextInput
              value={newTag}
              onChangeText={setNewTag}
              placeholder="Neues Merkmal"
              placeholderTextColor={C.placeholder}
              accessibilityLabel="Neues Merkmal"
              style={{ flex: 1, minHeight: 44, borderRadius: R.md, borderWidth: 1.5, borderColor: C.line, backgroundColor: C.white, paddingHorizontal: 12, fontSize: 16, color: C.navy }}
            />
            <Button label="Hinzufügen" kind="soft" small disabled={!newTag.trim()} onPress={() => { store.addTag(newTag.trim()); setTags([...tags, newTag.trim()]); setNewTag(''); }} />
          </Row>
        </View>
      </Fold>
    </Sheet>
  );
}

const inputSm = {
  minHeight: 44,
  borderRadius: R.sm,
  borderWidth: 1.5,
  borderColor: C.line,
  backgroundColor: C.white,
  paddingHorizontal: 10,
  fontSize: 16,
  color: C.navy,
} as const;

/** dezenter runder „X“-Button oben rechts auf einem Foto (nur im Bearbeitungsmodus) */
function PhotoX({ onPress, label, testID, small }: { onPress: () => void; label: string; testID: string; small?: boolean }) {
  const size = small ? 26 : 34;
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={small ? 10 : 6}
      onPress={onPress}
      style={({ pressed }) => ({
        position: 'absolute',
        top: small ? 4 : 8,
        right: small ? 4 : 8,
        width: size,
        height: size,
        borderRadius: size / 2,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: 'rgba(255,255,255,0.9)',
        borderWidth: 1,
        borderColor: 'rgba(19,38,58,0.12)',
        opacity: pressed ? 0.6 : 1,
      })}
    >
      <Ionicons name="close" size={small ? 16 : 20} color={C.navy} />
    </Pressable>
  );
}

/**
 * Kochmodus: welche Zutaten zu diesem Schritt gehören. Startwert ist die automatische Zuordnung;
 * die erste Änderung übernimmt sie für alle Schritte, damit sich nichts verschiebt.
 */
function StepIngredients({ item, index, items, setItems, ingredients }: { item: StepItem; index: number; items: StepItem[]; setItems: (f: StepItem[]) => void; ingredients: Ingredient[] }) {
  if (!item.text.trim() || !ingredients.length) return null;
  const filled = items.filter((x) => x.text.trim());
  const auto = autoStepIngredients(filled.map((x) => x.text), ingredients);
  const autoOf = (x: StepItem) => auto[filled.indexOf(x)] ?? [];
  const chosen = new Set(item.ings ?? autoOf(item));
  const manual = items.some((x) => x.ings);
  const toggle = (id: string) =>
    setItems(
      items.map((x) => {
        const base = x.ings ?? (x.text.trim() ? autoOf(x) : []);
        if (x.id !== item.id) return { ...x, ings: base };
        return { ...x, ings: base.includes(id) ? base.filter((y) => y !== id) : ingredients.filter((i) => i.id === id || base.includes(i.id)).map((i) => i.id) };
      }),
    );
  return (
    <View testID={`step-ings-${index}`} style={{ gap: 6, paddingTop: 6, paddingBottom: 4 }}>
      <Text style={[F.tiny, { color: C.muted }]}>Zutaten für diesen Schritt im Kochmodus{manual ? ' · von dir angepasst' : ' · automatisch erkannt'}</Text>
      <Row gap={6}>
        {ingredients.map((i) => (
          <Chip key={i.id} testID={`step-ing-${index}-${i.id}`} label={i.name} selected={chosen.has(i.id)} onPress={() => toggle(i.id)} />
        ))}
      </Row>
      {manual && (
        <Pressable testID={`step-ings-auto-${index}`} accessibilityRole="button" onPress={() => setItems(items.map(({ ings: _x, ...x }) => x))} style={{ minHeight: 32, justifyContent: 'center', alignSelf: 'flex-start' }}>
          <Text style={[F.tiny, { color: C.navy, textDecorationLine: 'underline' }]}>Wieder automatisch zuordnen</Text>
        </Pressable>
      )}
    </View>
  );
}
