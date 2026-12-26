import { CAT_LABEL, CatId, DIET_CATS, classifyRecipe, dietConflicts, dietOfTag, effectiveOverrides } from '../../domain/classify';
import { RecipeBadge } from '../recipeParts';
import { KINDS, KIND_LABEL, RecipeKind, ingredientsKey, kindsFromSlots, kindsOf, slotsOfKinds, suggestKinds } from '../../domain/classify';
import { SortableList } from '../SortableList';
import { SuggestLine, UnitPanel } from '../AmountFix';
import { MomentPicker } from '../moments';
import { Moments, cleanMoments, inMoments, momentLabel, suggestMoments } from '../../domain/moments';
import { isBatch } from '../../domain/quantity';
import { preferredUnits } from '../../domain/amountSuggest';
import { moveItem } from '../../domain/move';
import { CAKE_LABEL, CAKE_PIECES } from '../../domain/cake';
import { Ionicons } from '@expo/vector-icons';
import { keepImportedPhoto, savePhoto } from '../../media/photos';
import { RecipePhoto } from '../RecipePhoto';
import * as ImagePicker from 'expo-image-picker';
import React, { useMemo, useRef, useState } from 'react';
import { Platform, Pressable, Text, TextInput, View } from 'react-native';
import { uid } from '../../domain/dates';
import { FOODS, FOOD_BY_ID, matchFood, normalizeName } from '../../domain/foods';
import { RecipeDraft } from '../../domain/instagram';
import { allPhotos, mainPhoto, photoList } from '../../domain/photos';
import { recipeNutrition } from '../../domain/nutrition';
import { checkIngredient, glutenOf, rulesOf } from '../../domain/rules';
import { Ingredient, Recipe, Unit } from '../../domain/types';
import { planAfterSave } from '../hooks';
import { LOOSE_UNITS, noFixedAmount, normUnit, fmtFraction, fmtNum, fractionUnit, parseAmount, unitConversion, unitLabel } from '../../domain/units';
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
}

/** Ganze Zahlen, Dezimalzahlen und Brüche („½“, „1/2“, „1 1/2“) */
const toNum = (s: string): number | undefined => parseAmount(s);
const numStr = (n?: number) => (n === undefined ? '' : String(Math.round(n * 100) / 100).replace('.', ','));
/** Mengen in Küchenmaßen als Bruch vorbelegen (0,5 Päckchen → ½) */
const amountStr = (n: number | undefined, unit: Unit) => (n === undefined ? '' : fractionUnit(unit) ? fmtFraction(n) : numStr(n));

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
  const [stepItems, setStepItems] = useState(() => (existing?.steps ?? draft?.steps ?? []).map((text) => ({ id: uid('s'), text })));
  const steps = useMemo(() => stepItems.map((x) => x.text), [stepItems]);
  const [open, setOpen] = useState<string | null>(null);
  const [ings, setIngs] = useState<EditIng[]>(() =>
    (draft?.ingredients ?? existing?.ingredients ?? []).map((i: Ingredient & { issues?: string[] }) => ({
      id: i.id,
      name: i.name,
      amount: noFixedAmount(i.unit) ? '' : amountStr(i.amount, i.unit),
      unit: normUnit(i.unit),
      sizeAmount: numStr(i.unitSize?.amount),
      sizeUnit: i.unitSize?.unit ?? 'g',
      foodId: i.foodId,
      manualFood: !!existing,
      protein: numStr(i.proteinPer100),
      kcal: numStr(i.kcalPer100),
      issues: i.issues ?? [],
      gfConfirmed: i.glutenFreeConfirmed,
    })),
  );
  const [tried, setTried] = useState(false);

  const update = (id: string, patch: Partial<EditIng>) =>
    setIngs((cur) =>
      cur.map((i) => {
        if (i.id !== id) return i;
        const n = { ...i, ...patch };
        // „nach Gefühl“: keine Zahl speichern
        if (patch.unit !== undefined && noFixedAmount(patch.unit)) n.amount = '';
        if (patch.name !== undefined && !n.manualFood) n.foodId = matchFood(patch.name)?.id;
        if ((patch.amount !== undefined && toNum(patch.amount) !== undefined) || (patch.unit !== undefined && noFixedAmount(patch.unit))) n.issues = n.issues.filter((x) => !/Menge|Spanne|Belieben/.test(x));
        if (patch.foodId !== undefined) n.issues = n.issues.filter((x) => !/Nährwert/.test(x));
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
        amount: noFixedAmount(i.unit) ? undefined : toNum(i.amount),
        unit: i.unit,
        unitSize: LOOSE_UNITS.includes(i.unit) && toNum(i.sizeAmount) ? { amount: toNum(i.sizeAmount)!, unit: i.sizeUnit } : undefined,
        foodId: i.foodId,
        proteinPer100: toNum(i.protein),
        kcalPer100: toNum(i.kcal),
        glutenFreeConfirmed: i.gfConfirmed || undefined,
      }));
    const mp = toNum(manualP);
    const mk = toNum(manualK);
    const cleanSteps = steps.map((x) => x.trim()).filter(Boolean);
    return {
      id: existing?.id ?? uid('r'),
      title: title.trim(),
      photoUri,
      // Rezeptmenge: interne Bezugsgröße bleibt erhalten (neue Rezepte: 1) – keine Personenzahl nötig
      servings: cake ? CAKE_PIECES : (servings ?? existing?.servings ?? 1),
      amountModel: modelChoice,
      moments: cleanMoments(moments),
      presentation: presText.trim() || presPhotos.length ? { text: presText.trim() || undefined, photos: presPhotos.length ? presPhotos : undefined } : undefined,
      ingredients,
      steps: cleanSteps,
      minutes: toNum(minutes),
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
      importInfo: existing?.importInfo ?? (draft ? { from: draft.from ?? 'instagram', taken: draft.taken, missing: draft.missing, site: draft.site } : undefined),
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    };
  }, [ings, overrides, manualP, manualK, steps, existing, title, photoUri, photos, servings, cake, minutes, category, mealTypes, kinds, tags, sourceUrl, draft, modelChoice, moments, presText, presPhotos, inspiration]);
  // Manuelle Kennzeichnungen bleiben bei Zutatenänderungen erhalten – Widersprüche zeigt der Bereich „Ernährungskennzeichnung“
  const recipe = recipeBase;
  const suggested = useMemo(() => (kinds.length ? [] : suggestKinds(recipe)), [kinds.length, recipe]);
  const n = recipeNutrition(recipe);
  const rules = rulesOf(store.profile);

  const problems: string[] = [];
  if (!title.trim()) problems.push('Titel fehlt');
  if (servings === undefined && !cake && !batch && !recipe.isIdea) problems.push('Portionszahl bitte angeben – sie stand nicht in der Quelle');
  if (!recipe.isIdea && kinds.length === 0) problems.push('Mindestens eine Rezeptart wählen');
  const openIssues = ings.filter((i) => i.name.trim() && (toNum(i.amount) === undefined || i.issues.length > 0)).length;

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
      title={existing ? 'Rezept bearbeiten' : draft ? 'Entwurf prüfen' : 'Neues Rezept'}
      onClose={ui.close}
      testID="editor-sheet"
      footer={
        <>
          <Button testID="editor-save" icon="checkmark" label={recipe.isIdea && !existing ? 'Als Idee speichern' : 'Speichern'} onPress={save} style={{ flexGrow: 1 }} />
          <Button label="Abbrechen" kind="ghost" onPress={ui.close} />
        </>
      }
    >
      {draft && (
        <Notice icon="download-outline" text={`Übernommen: ${draft.taken.join(', ') || 'nichts'}.`}>
          {draft.missing.length > 0 && <Text style={[F.small, { color: C.navy, fontFamily: FONT[700] }]}>Fehlt oder unklar: {draft.missing.join(', ')}. Markierte Felder bitte prüfen – Prepmeup ergänzt keine Mengen selbst.</Text>}
        </Notice>
      )}
      {tried && problems.length > 0 && <Notice tone="pink" icon="alert-circle-outline" text={problems.join(' · ')} />}
      <Field label="Titel" value={title} onChangeText={setTitle} placeholder="z. B. Linsen-Dal" testID="editor-title" />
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
        style={({ pressed }) => ({
          alignSelf: 'flex-start',
          flexDirection: 'row',
          alignItems: 'center',
          gap: 8,
          minHeight: 48,
          paddingHorizontal: S.lg,
          borderRadius: R.md,
          borderWidth: 1.5,
          borderStyle: 'dashed',
          borderColor: C.line,
          backgroundColor: C.white,
          opacity: pressed || photoBusy ? 0.6 : 1,
        })}
      >
        <Ionicons name="add" size={20} color={C.navy} />
        <Text style={[F.body, { color: C.navy, fontFamily: FONT[600] }]}>{photoBusy ? 'Foto wird gespeichert …' : photos.length ? 'Weiteres Foto hinzufügen' : 'Foto hinzufügen'}</Text>
        {!photos.length && !photoBusy && <Text style={[F.small, { color: C.muted }]}>(optional)</Text>}
      </Pressable>
      {photoError && <Notice tone="pink" icon="alert-circle-outline" text={photoError} testID="photo-error" />}
      <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start' }} gap={S.lg}>
        <View style={{ gap: 6 }}>
          <Text style={[F.small, { color: C.navy, fontFamily: FONT[600] }]}>{cake || batch ? 'Rezeptmenge' : 'Portionen (Rezeptmenge)'}</Text>
          {!cake && (
            <Row gap={6} testID="editor-model">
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
              <Text style={[F.body, F.num, { fontFamily: FONT[600], color: C.navy }]}>{CAKE_LABEL}</Text>
              <Text style={[F.tiny, { color: C.muted }]}>Zutaten für den ganzen Kuchen</Text>
            </View>
          ) : servings === undefined ? (
            <Row>
              <Tag label="Nicht angegeben" tone="warn" />
              <Button testID="editor-servings-set" label="Angeben" kind="soft" small onPress={() => setServings(1)} />
            </Row>
          ) : (
            <Stepper testID="editor-servings" label="Portionen" value={servings} onChange={setServings} step={1} min={1} />
          )}
        </View>
        <Field label="Zeitaufwand (Min.)" value={minutes} onChangeText={setMinutes} keyboardType="number-pad" style={{ width: 160 }} testID="editor-minutes" />
      </Row>
      <View style={{ gap: 6 }} testID="editor-kinds">
        <Text style={[F.small, { color: C.navy, fontFamily: FONT[600] }]}>Rezeptart</Text>
        <Row gap={6}>
          {KINDS.map((k) => (
            <Chip key={k} testID={`editor-kind-${k}`} label={KIND_LABEL[k]} selected={kinds.includes(k)} onPress={() => setKinds(kinds.includes(k) ? kinds.filter((x) => x !== k) : [...kinds, k])} />
          ))}
        </Row>
        {suggested.length > 0 && recipe.ingredients.length > 0 && (
          <Pressable testID="editor-kind-suggest" accessibilityRole="button" onPress={() => setKinds(suggested)} style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}>
            <Ionicons name="sparkles-outline" size={16} color={C.navy} />
            <Text style={[F.small, { color: C.navy, textDecorationLine: 'underline' }]}>Vorschlag übernehmen: {suggested.map((k) => KIND_LABEL[k]).join(', ')}</Text>
          </Pressable>
        )}
      </View>
      <View style={{ gap: S.md, backgroundColor: C.card, borderRadius: R.lg, padding: S.lg, borderWidth: 1, borderColor: C.line }} testID="editor-moments">
        <Pressable testID="editor-moments-toggle" accessibilityRole="button" aria-expanded={momentsOpen} onPress={() => setMomentsOpen(!momentsOpen)} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 40 }}>
          <Ionicons name="sparkles-outline" size={20} color={C.navy} />
          <View style={{ flex: 1 }}>
            <Text style={F.h3}>Genussmomente</Text>
            <Text style={F.tiny}>{inMoments({ moments }) ? [...moments.occasions, ...moments.types].map(momentLabel).join(' · ') : 'Optional: für besondere Anlässe, Gastgeben und Buffet'}</Text>
          </View>
          <Ionicons name={momentsOpen ? 'chevron-up' : 'chevron-down'} size={20} color={C.muted} />
        </Pressable>
        {!momentsOpen && suggestedMoments && !inMoments({ moments }) && (
          <Pressable testID="editor-moments-suggest" accessibilityRole="button" onPress={() => { setMoments(suggestedMoments); setMomentsOpen(true); }} style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}>
            <Ionicons name="sparkles-outline" size={16} color={C.navy} />
            <Text style={[F.small, { color: C.navy, textDecorationLine: 'underline' }]}>Vorschlag: {[...suggestedMoments.occasions, ...suggestedMoments.types].map(momentLabel).join(', ')}</Text>
          </Pressable>
        )}
        {momentsOpen && (
          <>
            {suggestedMoments && !inMoments({ moments }) && (
              <Button testID="editor-moments-suggest" small kind="soft" icon="sparkles-outline" label={`Vorschlag übernehmen: ${[...suggestedMoments.occasions, ...suggestedMoments.types].map(momentLabel).join(', ')}`} onPress={() => setMoments(suggestedMoments)} />
            )}
            <MomentPicker value={moments} onChange={setMoments} all={allRecipes} suggested={suggestedMoments} testID="editor-moments-picker" />
            <View style={{ gap: 6 }} testID="editor-presentation">
              <Text style={[F.small, { color: C.navy, fontFamily: FONT[600] }]}>Anrichten & Präsentieren (optional)</Text>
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
            </View>
          </>
        )}
      </View>
      <DietSection recipe={recipe} onOverride={setOverride} />
      <View style={{ gap: S.sm }}>
        <Row style={{ justifyContent: 'space-between' }}>
          <Text style={F.h2}>Zutaten</Text>
          {openIssues > 0 && <Tag label={`${openIssues} zu prüfen`} tone="warn" />}
        </Row>
        {ings.map((i, idx) => {
          const food = i.foodId ? FOOD_BY_ID[i.foodId] : undefined;
          const noAmount = toNum(i.amount) === undefined && !noFixedAmount(i.unit);
          const flagged = i.name.trim() && (noAmount || i.issues.length > 0);
          return (
            <View key={i.id} testID={`ing-${idx}`} style={{ backgroundColor: C.card, borderRadius: R.md, padding: S.sm, gap: S.sm, borderWidth: 1.5, borderColor: flagged ? C.pink : C.line }}>
              <Row gap={6}>
                {!noFixedAmount(i.unit) && (
                  <TextInput
                    testID={`ing-amount-${idx}`}
                    value={i.amount}
                    onChangeText={(v) => update(i.id, { amount: v })}
                    placeholder="Menge"
                    placeholderTextColor={flagged ? C.warnInk : C.placeholder}
                    keyboardType={Platform.OS === 'ios' ? 'numbers-and-punctuation' : 'default'}
                    accessibilityLabel={`Menge für ${i.name || 'Zutat'}`}
                    style={[inputSm, { width: 78 }, noAmount && { backgroundColor: C.warnBg }]}
                  />
                )}
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Einheit ${i.unit} ändern`}
                  onPress={() => setOpen(open === i.id + ':unit' ? null : i.id + ':unit')}
                  testID={`ing-unit-${idx}`}
                  style={[inputSm, { minWidth: 72, justifyContent: 'center', alignItems: 'center', flexDirection: 'row', gap: 2 }]}
                >
                  <Text style={[F.body, { fontFamily: FONT[700] }]}>{unitLabel(i.unit, toNum(i.amount))}</Text>
                  <Ionicons name="chevron-down" size={14} color={C.navy} />
                </Pressable>
                <TextInput
                  testID={`ing-name-${idx}`}
                  value={i.name}
                  onChangeText={(v) => update(i.id, { name: v })}
                  placeholder="Zutat"
                  placeholderTextColor={C.placeholder}
                  accessibilityLabel="Zutat"
                  style={[inputSm, { flex: 1, minWidth: 120 }]}
                />
                <IconButton icon="options-outline" label="Nährwerte zuordnen oder korrigieren" onPress={() => setOpen(open === i.id ? null : i.id)} />
                <IconButton icon="close" label={`${i.name || 'Zutat'} entfernen`} onPress={() => setIngs(ings.filter((x) => x.id !== i.id))} />
              </Row>
              {noAmount && i.name.trim().length > 1 && open !== i.id + ':unit' && (
                <SuggestLine
                  testID={`ing-suggest-${idx}`}
                  name={i.name}
                  foodId={i.foodId}
                  servings={servings}
                  text={steps.join('\n')}
                  onAccept={(a, u) => update(i.id, { unit: u, amount: a === undefined ? i.amount : fractionUnit(u) ? fmtFraction(a) : fmtNum(a, 2) })}
                />
              )}
              {open === i.id + ':unit' && (
                <UnitPanel
                  testID={`unit-menu-${idx}`}
                  value={i.unit}
                  preferred={preferredUnits(i.name, i.foodId)}
                  chipID={(u) => `unit-${idx}-${u}`}
                  onPick={(u) => {
                    update(i.id, { unit: u });
                    setOpen(null);
                  }}
                />
              )}
              {LOOSE_UNITS.includes(i.unit) && (() => {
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
                          ? `Üblich: 1 ${i.unit} ≈ ${fmtNum(known.value, 1)} ${known.base}${known.estimated ? ' (Richtwert, Nährwerte geschätzt)' : ''}. Für eigene Packungsgrößen hier eintragen.`
                          : `Keine Standardgröße für „${i.unit}“ hinterlegt – trage g oder ml ein, sonst bleiben die Nährwerte dieser Zutat offen bzw. geschätzt.`}
                    </Text>
                  </View>
                );
              })()}
              <Text style={[F.tiny, { color: food ? C.muted : C.warnInk }]}>
                {food ? `Nährwerte: ${food.name} · ${fmtNum(toNum(i.protein) ?? food.protein, 1)} g Protein/100 g${toNum(i.protein) !== undefined ? ' (korrigiert)' : ''}` : toNum(i.protein) !== undefined ? `Eigene Werte: ${i.protein} g Protein/100 g` : 'Keine Nährwerte zugeordnet'}
                {i.issues.length ? ` · ${i.issues.join(' · ')}` : ''}
              </Text>
              {(() => {
                if (!i.name.trim()) return null;
                const asIng = recipe.ingredients.find((x) => x.id === i.id);
                if (!asIng) return null;
                const iss = checkIngredient(asIng, rules);
                const gl = glutenOf({ ...asIng, glutenFreeConfirmed: undefined });
                return (
                  <>
                    {iss.map((x, k) => (
                      <Row key={k} gap={6} style={{ alignItems: 'flex-start' }}>
                        <Ionicons name={x.level === 'block' ? 'close-circle' : x.level === 'review' ? 'alert-circle' : 'information-circle'} size={16} color={C.navy} />
                        <Text style={[F.tiny, { flex: 1, color: C.ink, fontFamily: x.level === 'block' ? FONT[700] : FONT[400] }]} testID={`ing-rule-${idx}-${k}`}>
                          {x.level === 'block' ? 'Ausgeschlossen – ' : x.level === 'review' ? 'Prüfen – ' : ''}
                          {x.text}
                        </Text>
                      </Row>
                    ))}
                    {rules.strictGluten && gl === 'check' && (
                      <Chip
                        testID={`ing-gf-${idx}`}
                        label={i.gfConfirmed ? 'Glutenfrei-Kennzeichnung bestätigt' : 'Packung ist als „glutenfrei“ gekennzeichnet'}
                        selected={!!i.gfConfirmed}
                        onPress={() => update(i.id, { gfConfirmed: !i.gfConfirmed })}
                      />
                    )}
                  </>
                );
              })()}
              {open === i.id && <FoodAssign ing={i} onChange={(p) => update(i.id, p)} />}
            </View>
          );
        })}
        <Button testID="add-ingredient" icon="add" label="Zutat hinzufügen" kind="soft" onPress={() => setIngs([...ings, { id: uid('i'), name: '', amount: '', unit: 'g', manualFood: false, protein: '', kcal: '', issues: [], sizeAmount: '', sizeUnit: 'g' }])} />
      </View>

      <View style={{ gap: S.sm }}>
        <Text style={F.h2}>Zubereitung</Text>
        <SortableList
          testID="steps"
          keys={stepItems.map((x) => x.id)}
          handleLabel={(idx) => `Schritt ${idx + 1} verschieben`}
          onMove={(from, to) => setStepItems((cur) => moveItem(cur, from, to))}
          renderItem={(idx, handle) => {
            const it = stepItems[idx];
            return (
              <Row style={{ alignItems: 'flex-start', flexWrap: 'nowrap', backgroundColor: C.sand }}>
                <Text testID={`step-num-${idx}`} style={[F.h3, { width: 24, paddingTop: 12 }]}>{idx + 1}.</Text>
                <AutoGrowInput
                  testID={`step-${idx}`}
                  value={it.text}
                  onChangeText={(v) => setStepItems((cur) => cur.map((x) => (x.id === it.id ? { ...x, text: v } : x)))}
                  accessibilityLabel={`Schritt ${idx + 1}`}
                  minHeight={60}
                  style={[inputSm, { flex: 1, paddingTop: 10, paddingBottom: 10 }]}
                />
                <IconButton icon="close" label={`Schritt ${idx + 1} entfernen`} onPress={() => setStepItems((cur) => cur.filter((x) => x.id !== it.id))} />
                {handle}
              </Row>
            );
          }}
        />
        <Button testID="add-step" icon="add" label="Schritt hinzufügen" kind="soft" onPress={() => setStepItems((cur) => [...cur, { id: uid('s'), text: '' }])} />
      </View>

      <View style={{ gap: S.sm, backgroundColor: C.card, borderRadius: R.md, padding: S.md }}>
        <Text style={F.h3}>{cake ? 'Nährwerte pro Stück' : 'Nährwerte pro Portion'}</Text>
        <Text style={[F.small, F.num]} testID="editor-calc">
          Berechnet: {n.provisional ? 'ca. ' : ''}
          {fmtNum(recipeNutrition({ ...recipe, manualPerServing: undefined }).perServing.protein)} g Protein ·{' '}
          {fmtNum(recipeNutrition({ ...recipe, manualPerServing: undefined }).perServing.kcal)} kcal
          {n.missing.length ? ` · fehlend: ${n.missing.map((m) => m.name).join(', ')}` : ''}
        </Text>
        <Row>
          <Field label="Protein manuell (g)" value={manualP} onChangeText={setManualP} keyboardType="decimal-pad" style={{ flex: 1, minWidth: 140 }} hint="Leer lassen = berechnen" />
          <Field label="kcal manuell" value={manualK} onChangeText={setManualK} keyboardType="decimal-pad" style={{ flex: 1, minWidth: 140 }} />
        </Row>
      </View>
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
    </Sheet>
  );
}

function FoodAssign({ ing, onChange }: { ing: EditIng; onChange: (p: Partial<EditIng>) => void }) {
  const [q, setQ] = useState('');
  const matches = useMemo(() => {
    const n = normalizeName(q || ing.name);
    if (!n) return FOODS.slice(0, 6);
    return FOODS.filter((f) => normalizeName(f.name).includes(n) || f.aliases.some((a) => a.includes(n) || n.includes(a))).slice(0, 8);
  }, [q, ing.name]);
  return (
    <View style={{ gap: S.sm, paddingTop: 4 }}>
      <TextInput value={q} onChangeText={setQ} placeholder="Lebensmittel suchen" placeholderTextColor={C.placeholder} accessibilityLabel="Lebensmittel suchen" style={inputSm} />
      <Row gap={6}>
        {matches.map((f) => (
          <Chip key={f.id} label={`${f.name} · ${fmtNum(f.protein, 1)} g P`} selected={ing.foodId === f.id} onPress={() => onChange({ foodId: f.id, manualFood: true })} />
        ))}
        {ing.foodId && <Chip label="Zuordnung entfernen" onPress={() => onChange({ foodId: undefined, manualFood: true })} />}
      </Row>
      <Row>
        <Field label="Protein je 100 g (Produktangabe)" value={ing.protein} onChangeText={(v) => onChange({ protein: v })} keyboardType="decimal-pad" style={{ flex: 1, minWidth: 150 }} />
        <Field label="kcal je 100 g" value={ing.kcal} onChangeText={(v) => onChange({ kcal: v })} keyboardType="decimal-pad" style={{ flex: 1, minWidth: 120 }} />
      </Row>
    </View>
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
 * Ernährungskennzeichnungen (Glutenfrei, Laktosefrei, Vegan): automatisch erkannt oder manuell gewählt –
 * beides erscheint als dasselbe Badge unter dem Rezeptnamen. Widersprüche zu den Zutaten werden hier angezeigt;
 * solange sie bestehen, erscheint kein Badge.
 */
function DietSection({ recipe, onOverride }: { recipe: Recipe; onOverride: (id: CatId, v: boolean | undefined) => void }) {
  const cats = useMemo(() => classifyRecipe(recipe), [recipe]);
  const auto = useMemo(() => classifyRecipe({ ...recipe, catOverrides: undefined, tags: [] }), [recipe]);
  const o = recipe.catOverrides ?? {};
  const conflicts = dietConflicts(cats);
  return (
    <View style={{ gap: 8 }} testID="editor-diet">
      <Text style={[F.small, { color: C.navy, fontFamily: FONT[600] }]}>Ernährungskennzeichnung</Text>
      <Row gap={6}>
        {DIET_CATS.map((id) => {
          const c = cats.find((x) => x.id === id)!;
          const autoYes = auto.find((x) => x.id === id)?.state === 'yes';
          const on = o[id] === true || (c.state === 'yes' && o[id] !== false);
          // entfernen = bewusst „nein“ (erscheint nicht unbeabsichtigt wieder); wählen = „ja“ (bzw. automatische Erkennung)
          const toggle = () => (on ? onOverride(id, false) : onOverride(id, autoYes ? undefined : true));
          return <Chip key={id} testID={`editor-diet-${id}`} label={CAT_LABEL[id]} icon={c.conflict ? 'alert-circle-outline' : undefined} selected={on} onPress={toggle} />;
        })}
      </Row>
      <View style={{ gap: 2 }}>
        {DIET_CATS.map((id) => {
          const c = cats.find((x) => x.id === id)!;
          const autoYes = auto.find((x) => x.id === id)?.state === 'yes';
          const text = c.conflict
            ? null
            : o[id] === true && c.state === 'yes'
              ? 'von dir gekennzeichnet'
              : o[id] === false
                ? autoYes
                  ? 'von dir entfernt (automatisch erkannt)'
                  : 'von dir entfernt'
                : autoYes
                  ? 'automatisch anhand der Zutaten erkannt'
                  : null;
          return text ? (
            <Row key={id} gap={6} style={{ flexWrap: 'nowrap' }} testID={`editor-diet-${id}-info`}>
              {c.state === 'yes' ? <RecipeBadge id={id} height={20} /> : <Text style={[F.tiny, { fontFamily: FONT[700] }]}>{CAT_LABEL[id]}</Text>}
              <Text style={[F.tiny, { color: C.muted, flexShrink: 1 }]}>{text}</Text>
            </Row>
          ) : null;
        })}
      </View>
      {conflicts.map((c) => (
        <Notice key={c.id} tone="pink" icon="alert-circle-outline" testID={`editor-diet-conflict-${c.id}`} text={`„${c.label}“ passt nicht zu den Zutaten – ${c.why}. Das Badge erscheint erst, wenn die Zutat geändert oder die Kennzeichnung entfernt wird.`}>
          <Button testID={`editor-diet-conflict-${c.id}-remove`} label="Kennzeichnung entfernen" kind="ghost" small onPress={() => onOverride(c.id, undefined)} />
        </Notice>
      ))}
    </View>
  );
}
