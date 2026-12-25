import { allPhotos, mainPhoto, photoList, recipePhotos } from '../../domain/photos';
import { PhotoChain } from '../RecipePhoto';
import { useRules } from '../people';
import { CAKE_LABEL, CAKE_PIECES, isCake,} from '../../domain/cake';
import { AltOption, applyAlternatives, profileVerdict } from '../../domain/alternatives';
import { swapSuggestions, withSwap, withSwaps } from '../../domain/swaps';
import { CAT_LABEL, DIET_CATS, KINDS, KIND_LABEL, classifyRecipe, confirmedCategories, confirmedLabels, dietOfTag, kindsOf } from '../../domain/classify';
import { profileFit } from '../../domain/fit';
import { uid, weekStartOf } from '../../domain/dates';
import { computeNeeds } from '../../domain/needs';
import { AltToggle, AltWheel, ConfirmedCats, DietLabels, NutritionFocus, Picks, mergeHints, optKey as altKey } from '../recipeParts';
import { hintText, ingredientHints } from '../../domain/hints';
import { Ionicons } from '@expo/vector-icons';
import React, { useMemo, useRef, useState } from 'react';
import { Image, Linking, Pressable, ScrollView, Text, View } from 'react-native';
import { FOOD_BY_ID, NUTRITION_SOURCE } from '../../domain/foods';
import { ingredientNutrition, recipeNutrition, scaleIngredients } from '../../domain/nutrition';
import { recipeShareText } from '../../domain/shareText';
import { RecipeCheck, STATUS_LABEL, allergenText, checkRecipe,} from '../../domain/rules';
import { storageText } from '../../domain/mealprep';
import { RecipePhoto } from '../RecipePhoto';
import { FoodThumb } from '../FoodThumb';
import { Recipe,} from '../../domain/types';
import { fmtAmount, fmtNum } from '../../domain/units';
import { useStore } from '../../store/store';
import { useFamily } from '../../store/family';
import { checkForRules, SUITABILITY_LABEL,} from '../../domain/suitability';
import { useAllRecipes, useFamilyCtx } from '../people';
import { Button, Card, Chip, Empty, Field, IconButton, Notice, Row, SectionTitle, Tag } from '../components';
import { useLayout } from '../hooks';
import { BatchNutritionCard, BatchToggle, MomentTags, MomentsView, PresentationCard } from '../moments';
import { BatchFactor, batchFactor, batchServings, isBatch, scaleBatch } from '../../domain/quantity';
import { BRAND, C, F, R, S, shadow, FONT } from '../theme';
import { shareText, useUi } from '../uiStore';

const STATUS_ICON: Record<RecipeCheck['status'], React.ComponentProps<typeof Ionicons>['name']> = {
  ok: 'checkmark-circle',
  review: 'help-circle',
  blocked: 'close-circle',
};
const STATUS_SHORT: Record<RecipeCheck['status'], string> = { ok: 'Passt zu dir', review: 'Prüfen', blocked: 'Ausgeschlossen' };

/** Status der Profilprüfung – Symbol + Text, nie nur Farbe. */
export function StatusBadge({ status, short }: { status: RecipeCheck['status']; short?: boolean }) {
  const bg = status === 'ok' ? C.coast : C.pinkSoft;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: bg, borderRadius: R.pill, paddingHorizontal: 8, paddingVertical: 3, alignSelf: 'flex-start' }} testID={`status-${status}`}>
      <Ionicons name={STATUS_ICON[status]} size={14} color={status === 'ok' ? C.navy : C.ink} />
      <Text style={[F.tiny, { color: status === 'ok' ? C.navy : C.ink, fontFamily: FONT[700] }]}>{short ? STATUS_SHORT[status] : STATUS_LABEL[status]}</Text>
    </View>
  );
}

/** Rezeptkarte im Raster: Foto, Name, Kalorien und Protein mit Bezugsgröße, Favoritenherz, bestätigte Kennzeichnungen. */
function RecipeCard({ r, onPress }: { r: Recipe; onPress: () => void }) {
  const n = useMemo(() => recipeNutrition(r), [r]);
  const toggleFavorite = useStore((s) => s.toggleFavorite);
  const labels = useMemo(() => confirmedLabels(classifyRecipe(r)), [r]);
  const per = isCake(r) ? 'pro Stück' : 'pro Portion';
  const nutri = r.isIdea || !r.ingredients.length ? 'Rezeptidee – noch ergänzen' : `${n.provisional ? 'ca. ' : ''}${fmtNum(n.perServing.kcal)} kcal · ${fmtNum(n.perServing.protein)} g Protein`;
  return (
    <Pressable
      testID={`recipe-${r.id}`}
      accessibilityRole="button"
      accessibilityLabel={`${r.title}${r.isIdea ? ', Rezeptidee' : `, ${fmtNum(n.perServing.kcal)} Kilokalorien und ${fmtNum(n.perServing.protein)} Gramm Protein ${per}`}${labels.length ? `, ${labels.map((c) => c.label).join(', ')}` : ''}${r.favorite ? ', Favorit' : ''}`}
      onPress={onPress}
      style={({ pressed }) => [{ backgroundColor: C.white, borderRadius: 22, overflow: 'hidden', flex: 1 }, shadow, pressed && { opacity: 0.9 }]}
    >
      <View style={{ width: '100%', aspectRatio: 16 / 10, backgroundColor: C.sandDeep, alignItems: 'center', justifyContent: 'center' }}>
        <PhotoChain uris={allPhotos(r)} testID={`card-photo-${r.id}`} style={{ width: '100%', height: '100%' }} fallback={<FoodThumb recipe={{ ...r, photoUri: undefined, photoCandidates: undefined }} size={120} radius={60} />} />
        {r.isIdea && (
          <View style={{ position: 'absolute', left: 10, top: 10, backgroundColor: C.pink, borderRadius: R.pill, paddingHorizontal: 8, paddingVertical: 2 }}>
            <Text style={[F.tiny, { color: C.ink, fontFamily: FONT[800], fontSize: 11 }]}>Idee</Text>
          </View>
        )}
        <Pressable
          testID={`fav-${r.id}`}
          accessibilityRole="button"
          accessibilityLabel={r.favorite ? 'Aus Favoriten entfernen' : 'Als Favorit markieren'}
          aria-pressed={r.favorite}
          onPress={() => toggleFavorite(r.id)}
          hitSlop={6}
          style={{ position: 'absolute', right: 10, top: 10, width: 40, height: 40, borderRadius: 20, backgroundColor: 'rgba(255,255,255,0.92)', alignItems: 'center', justifyContent: 'center' }}
        >
          <Ionicons name={r.favorite ? 'heart' : 'heart-outline'} size={22} color={r.favorite ? C.pinkDeep : C.navy} />
        </Pressable>
      </View>
      <View style={{ padding: S.md, gap: 6, flex: 1 }}>
        <Text style={[F.h3, { fontFamily: FONT[700] }]} numberOfLines={2}>
          {r.title}
        </Text>
        <Text style={[F.small, F.num, { color: C.navy }]} testID={`card-nutri-${r.id}`} numberOfLines={2}>
          {nutri}
          {!r.isIdea && r.ingredients.length > 0 && <Text style={{ color: C.muted }}> {per}</Text>}
        </Text>
        {labels.length > 0 && (
          <View style={{ marginTop: 2, alignSelf: 'stretch' }}>
            <DietLabels cats={labels} testID={`card-labels-${r.id}`} small />
          </View>
        )}
        {(r.familyId || r.variantOf) && (
          <Row gap={4}>
            {r.familyId && <Tag label="Familie" tone="pink" />}
            {r.variantOf && <Tag label="Meine Variante" tone="pink" />}
          </Row>
        )}
      </View>
    </Pressable>
  );
}

/** Rezeptbuch: eigenständige Übersicht als Kartenraster (Smartphone 1 Spalte, iPad 2–3 Spalten). */
export function RecipeList() {
  const recipes = useAllRecipes();
  const tags = useStore((s) => s.tags);
  const ui = useUi();
  const { tablet } = useLayout();
  const { q, tags: filters, fav, fit, kind, view } = useUi((s) => s.recipeQuery);
  const moments = view === 'moments';
  const setQuery = useUi((s) => s.setRecipeQuery);
  const [width, setWidth] = useState(0);
  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const restored = useRef(false);
  const rules = useRules();
  const list = useMemo(() => {
    const ql = q.trim().toLowerCase();
    return Object.values(recipes)
      .filter((r) => !ql || r.title.toLowerCase().includes(ql) || r.ingredients.some((i) => i.name.toLowerCase().includes(ql)))
      // Filter „Glutenfrei“, „Laktosefrei“, „Vegan“ folgen den Badges (automatisch oder manuell gekennzeichnet)
      .filter((r) => filters.every((f) => (dietOfTag(f) ? classifyRecipe(r).some((c) => c.id === dietOfTag(f) && c.state === 'yes') : r.tags.includes(f))))
      .filter((r) => !fav || r.favorite)
      .filter((r) => !fit || profileFit(r, rules).fit)
      .filter((r) => !kind || kindsOf(r).includes(kind))
      .sort((a, z) => Number(z.favorite) - Number(a.favorite) || z.updatedAt - a.updatedAt || a.title.localeCompare(z.title, 'de'));
  }, [recipes, q, filters, fav, fit, rules, kind]);
  const cols = !tablet ? 1 : width >= 840 ? 3 : 2;
  const gap = S.md;
  const rows: Recipe[][] = [];
  for (let i = 0; i < list.length; i += cols) rows.push(list.slice(i, i + cols));
  // Scrollposition wiederherstellen, sobald der Inhalt steht (Zurück zu Rezepten)
  const restore = () => {
    if (restored.current) return;
    const y = useUi.getState().recipeScroll;
    if (y > 0 && list.length) {
      scrollRef.current?.scrollTo({ y, animated: false });
      restored.current = true;
    }
  };
  return (
    <ScrollView
      ref={scrollRef}
      testID="recipe-list"
      contentContainerStyle={{ padding: S.lg, gap: S.md, paddingBottom: 40, width: '100%', maxWidth: 1240, alignSelf: 'center' }}
      keyboardShouldPersistTaps="handled"
      scrollEventThrottle={64}
      onScroll={(e) => useUi.setState({ recipeScroll: e.nativeEvent.contentOffset.y })}
      onContentSizeChange={restore}
      onLayout={(e) => setWidth(e.nativeEvent.layout.width - 2 * S.lg)}
    >
      <Row style={{ justifyContent: 'space-between' }}>
        <View>
          <Text style={F.eyebrow}>Dein Rezeptbuch</Text>
          <Text style={F.title} accessibilityRole="header">
            Rezepte
          </Text>
        </View>
        <Row gap={6}>
          <IconButton testID="new-recipe" icon="add" label="Rezept hinzufügen" bg={C.sea} color={C.white} onPress={() => ui.open({ type: 'editor' })} />
          <IconButton testID="import-recipe" icon="link-outline" label="Rezept importieren (Link, Text, Screenshot)" bg={C.pink} color={C.ink} onPress={() => ui.open({ type: 'import' })} />
        </Row>
      </Row>
      <View testID="recipes-view" accessibilityRole="tablist" accessibilityLabel="Ansicht" style={{ flexDirection: 'row', gap: 6, alignSelf: 'flex-start', backgroundColor: C.card, borderRadius: R.pill, padding: 4 }}>
        {(
          [
            ['all', 'Alle Rezepte', 'book-outline'],
            ['moments', 'Genussmomente', 'sparkles-outline'],
          ] as const
        ).map(([v, label, icon]) => {
          const on = (view ?? 'all') === v;
          return (
            <Pressable key={v} testID={`recipes-view-${v}`} accessibilityRole="tab" aria-selected={on} onPress={() => { setQuery({ view: v }); scrollRef.current?.scrollTo({ y: 0, animated: false }); }} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 40, paddingHorizontal: 14, borderRadius: R.pill, backgroundColor: on ? C.navy : 'transparent' }}>
              <Ionicons name={icon} size={16} color={on ? C.white : C.navy} />
              <Text style={[F.small, { fontFamily: FONT[700], color: on ? C.white : C.navy }]}>{label}</Text>
            </Pressable>
          );
        })}
      </View>
      {moments ? <MomentsView recipes={Object.values(recipes)} width={width} /> : <>
      <Field label="Suchen nach Name oder Zutat" placeholder="z. B. Skyr, Linsen, Crêpes" value={q} onChangeText={(v) => setQuery({ q: v })} testID="recipe-search" returnKeyType="search" />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
        <Chip testID="filter-fav" label="Favoriten" icon="heart-outline" selected={fav} onPress={() => setQuery({ fav: !fav })} />
        <Chip testID="filter-fit" label="Passt zu meinem Profil" icon="shield-checkmark-outline" selected={fit} onPress={() => setQuery({ fit: !fit })} />
        {KINDS.filter((k) => Object.values(recipes).some((r) => kindsOf(r).includes(k))).map((k) => (
          <Chip key={k} testID={`filter-kind-${k}`} label={KIND_LABEL[k]} selected={kind === k} onPress={() => setQuery({ kind: kind === k ? undefined : k })} />
        ))}
        {/* Ernährungsfilter immer vollständig (Glutenfrei, Laktosefrei, Vegan) – folgen den Badges; danach eigene Merkmale */}
        {[...DIET_CATS.map((id) => CAT_LABEL[id]), ...tags.filter((t) => !dietOfTag(t))].map((t) => (
          <Chip key={t} testID={`filter-${t}`} label={t} selected={filters.includes(t)} onPress={() => setQuery({ tags: filters.includes(t) ? filters.filter((x) => x !== t) : [...filters, t] })} />
        ))}
      </ScrollView>
      <Text style={F.small} accessibilityLiveRegion="polite" testID="recipe-count">
        {list.length} {list.length === 1 ? 'Rezept' : 'Rezepte'}
      </Text>
      <View testID="recipe-grid" {...{ dataSet: { cols: String(cols) } }} style={{ gap }}>
        {rows.map((row, i) => (
          <View key={i} style={{ flexDirection: 'row', gap }}>
            {row.map((r) => (
              <View key={r.id} style={{ flex: 1, minWidth: 0 }}>
                <RecipeCard r={r} onPress={() => ui.push({ name: 'recipe', id: r.id })} />
              </View>
            ))}
            {Array.from({ length: cols - row.length }).map((_, j) => (
              <View key={`pad${j}`} style={{ flex: 1 }} />
            ))}
          </View>
        ))}
      </View>
      {list.length === 0 && Object.keys(recipes).length > 0 && <Empty icon="search-outline" title="Nichts gefunden" text="Ändere Suche oder Filter – oder lege ein neues Rezept an." />}
      {Object.keys(recipes).length === 0 && (
        <Empty
          icon="book-outline"
          title="Noch keine Rezepte"
          text="Lege dein erstes Rezept an, importiere eines aus einem Text oder Link – oder lass dir passende Rezepte zu deinem Profil vorschlagen."
          action={
            <Row>
              <Button testID="empty-new" icon="add" label="Neues Rezept" onPress={() => ui.open({ type: 'editor' })} />
              <Button testID="empty-import" kind="soft" icon="download-outline" label="Importieren" onPress={() => ui.open({ type: 'import' })} />
              <Button testID="empty-generate" kind="accent" icon="sparkles-outline" label="Rezepte erzeugen" onPress={() => ui.open({ type: 'generator' })} />
            </Row>
          }
        />
      )}
      </>}
    </ScrollView>
  );
}

export function RecipeDetail({ id, initialServings }: { id: string; initialServings?: number }) {
  const all = useAllRecipes();
  const r = all[id];
  const store = useStore();
  const ui = useUi();
  const fam = useFamilyCtx();
  const famRecipes = useFamily((s) => s.recipes);
  const upsertFam = useFamily((s) => s.upsertRecipe);
  const isFamilyRecipe = !!famRecipes[id];
  const [servings, setServings] = useState(initialServings ?? r?.servings ?? 1);
  // Rezeptmenge (Salat, Dip, Platte): Original oder doppelt – immer vom gespeicherten Original aus
  const [factor, setFactor] = useState<BatchFactor>(() => (r && initialServings ? batchFactor(r, initialServings) : 1));
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [picks, setPicks] = useState<Picks>({});
  const [openAlt, setOpenAlt] = useState<string | undefined>();
  const [altMode, setAltMode] = useState(false);
  const rules = useRules();
  const need = useMemo(() => computeNeeds(store.profile), [store.profile]);
  const verdict = useMemo(() => (r ? profileVerdict(r, rules) : undefined), [r, rules]);
  const pickList = Object.entries(picks).map(([ingredientId, opt]) => ({ ingredientId, opt }));
  // Familienrezepte: Vorschau + eigene Variante; eigene Rezepte: Austausch wird direkt gespeichert (Original bleibt erhalten)
  const shown = useMemo(() => (r && pickList.length ? applyAlternatives(r, pickList) : r), [r, picks]); // eslint-disable-line react-hooks/exhaustive-deps
  const altSuggestions = useMemo(() => (r && !r.isIdea ? swapSuggestions(r, rules) : []), [r, rules]);
  const cats = useMemo(() => (shown ? classifyRecipe(shown) : []), [shown]);
  if (!r || !shown || !verdict) return <Empty icon="restaurant-outline" title="Rezept nicht gefunden" text="Es wurde gelöscht oder noch nicht ausgewählt." />;
  // Kuchen: fest 1 Kuchen = 12 Stücke, Zutaten für den ganzen Kuchen (keine Portionsanpassung)
  const cake = isCake(r);
  const batch = isBatch(r);
  const sv = cake ? CAKE_PIECES : batch ? batchServings(r, factor) : servings;
  const scaled = cake ? shown.ingredients : batch ? scaleBatch(shown.ingredients, factor) : scaleIngredients(shown, servings);
  const chk = checkRecipe(r, rules);
  const save = (x: Recipe) => (isFamilyRecipe ? upsertFam(x) : store.upsertRecipe(x));
  const base = r.variantOf ? all[r.variantOf] : undefined;
  const myVariants = Object.values(all).filter((x) => x.variantOf === r.id);
  const saveVariant = () => {
    const v: Recipe = { ...shown, id: uid('r'), title: `${r.title} (meine Variante)`, variantOf: r.id, familyId: undefined, variants: undefined, catOverrides: undefined, favorite: false, createdAt: Date.now(), updatedAt: Date.now() };
    store.upsertRecipe(v);
    const n = store.replaceInPlans(r.id, v.id, weekStartOf(new Date()));
    setPicks({});
    ui.showToast(n ? `Variante gespeichert · ${n}× im Wochenplan ersetzt` : 'Variante gespeichert');
    ui.push({ name: 'recipe', id: v.id });
  };
  const missing = r.importInfo?.missing.filter((x) => !/Foto|Zeit/.test(x)) ?? [];
  const altFor = Object.fromEntries(altSuggestions.map((x) => [x.ingredientId, x]));
  const swapped = r.swap?.picks ?? {};
  /** gewählte Option je Zutat (dauerhaft gespeichert bzw. Vorschau beim Familienrezept) */
  const chosen = (ingId: string): AltOption | undefined => {
    const f = isFamilyRecipe ? picks[ingId]?.foodId : swapped[ingId];
    return f ? altFor[ingId]?.options.find((o) => o.foodId === f) : undefined;
  };
  const pickAlt = (ingId: string, o: AltOption) => {
    if (isFamilyRecipe) {
      setPicks((p) => {
        const n = { ...p };
        if (o.original) delete n[ingId];
        else n[ingId] = o;
        return n;
      });
      return;
    }
    save(withSwap(r, ingId, o.original ? undefined : o.foodId));
    ui.showToast(o.original ? 'Originalzutat wiederhergestellt' : `${o.name.charAt(0).toUpperCase() + o.name.slice(1)} übernommen`);
  };
  const safety = verdict.safety.filter((x) => !x.startsWith('Nicht eindeutig überprüfbar'));
  const canPlan = !r.isIdea && r.ingredients.length > 0;
  const family = fam.active && !r.isIdea && r.ingredients.length > 0 ? familyFit(fam.diners, r) : undefined;
  const photoChoice = allPhotos(r);
  return (
    <ScrollView contentContainerStyle={{ padding: S.lg, gap: S.lg, paddingBottom: 48, maxWidth: 860, width: '100%', alignSelf: 'center' }} testID="recipe-detail">
      <Row gap={10} style={{ justifyContent: 'flex-end', flexWrap: 'nowrap' }} testID="detail-actions">
        <ActionIcon testID="recipe-fav" icon={r.favorite ? 'heart' : 'heart-outline'} label={r.favorite ? 'Gemerkt – nicht mehr merken' : 'Rezept merken'} pressed={!!r.favorite} onPress={() => (isFamilyRecipe ? upsertFam({ ...r, favorite: !r.favorite }) : store.toggleFavorite(r.id))} />
        <ActionIcon testID="recipe-edit" icon="pencil-outline" label={isFamilyRecipe ? 'Familienrezept – Bearbeiten nicht möglich' : 'Rezept bearbeiten'} disabled={isFamilyRecipe} onPress={() => ui.open({ type: 'editor', recipeId: r.id })} />
        <ActionIcon testID="recipe-share" icon="share-social-outline" label="Rezept teilen" onPress={() => shareText(r.title, recipeShareText(r, sv, store.profile))} />
        <ActionIcon testID="recipe-mealprep" icon="calendar-outline" label={canPlan ? 'Als Meal Prep planen' : 'Als Meal Prep planen – erst Zutaten ergänzen'} disabled={!canPlan} onPress={() => ui.open({ type: 'batch', recipeId: r.id })} />
      </Row>
      <PhotoChain
        uris={allPhotos(r)}
        testID="detail-photo"
        label={`Foto von ${r.title}`}
        style={{ width: '100%', aspectRatio: 16 / 9, borderRadius: 20, backgroundColor: C.sandDeep }}
        overlay={
          r.importInfo?.site ? (
            <View style={{ position: 'absolute', left: 12, bottom: 12, backgroundColor: 'rgba(19,38,58,0.55)', borderRadius: R.pill, paddingHorizontal: 12, paddingVertical: 5 }}>
              <Text style={{ fontFamily: FONT[600], fontSize: 14, color: C.white }}>{r.importInfo.site}</Text>
            </View>
          ) : undefined
        }
        fallback={
          <View style={{ borderRadius: R.lg, backgroundColor: C.sandDeep, alignItems: 'center', justifyContent: 'center', paddingVertical: S.lg }}>
            <FoodThumb recipe={{ ...r, photoUri: undefined, photoCandidates: undefined }} size={210} radius={105} />
          </View>
        }
      />
      {(photoChoice?.length ?? 0) > 1 && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }} testID="detail-photos">
          {photoChoice!.map((u, i) => (
            <Pressable key={u} testID={`detail-photo-${i}`} accessibilityRole="radio" aria-checked={u === mainPhoto(r)} accessibilityLabel={`Bild ${i + 1} als Titelbild verwenden`} onPress={() => save({ ...r, photoUri: u, photoCandidates: photoChoice })}>
              <View style={{ borderRadius: 13, borderWidth: 3, borderColor: u === mainPhoto(r) ? C.navy : 'transparent' }}>
                <RecipePhoto uri={u} style={{ width: 50, height: 50, borderRadius: 10, backgroundColor: C.sandDeep }} fallback={<View style={{ width: 50, height: 50, borderRadius: 10, backgroundColor: C.sandDeep }} />} />
              </View>
            </Pressable>
          ))}
        </ScrollView>
      )}
      <View style={{ gap: S.md }}>
        <Text style={[F.title, { fontFamily: FONT[700], letterSpacing: -0.4 }]} accessibilityRole="header">
          {r.title}
        </Text>
        {!r.isIdea && <ConfirmedCats cats={confirmedCategories(cats)} testID="detail-cats" />}
        <Row gap={18} style={{ alignItems: 'center' }}>
          {r.minutes ? (
            <Row gap={6} style={{ alignItems: 'center' }}>
              <Ionicons name="time-outline" size={19} color={C.navy} />
              <Text style={[F.body, F.num]}>{r.minutes} Min.</Text>
            </Row>
          ) : null}
          {!r.isIdea && (
            <Row gap={6} style={{ alignItems: 'center' }}>
              <Ionicons name={cake ? 'pie-chart-outline' : batch ? 'albums-outline' : 'people-outline'} size={19} color={C.navy} />
              <Text style={[F.body, F.num]} testID="detail-portions">
                {cake ? CAKE_LABEL : batch ? (factor === 2 ? 'Doppelte Rezeptmenge' : 'Originalmenge') : `${fmtNum(servings, 1)} ${servings === 1 ? 'Portion' : 'Portionen'}`}
              </Text>
            </Row>
          )}
        </Row>
        <Row gap={6} testID="detail-kinds">
          {kindsOf(r).map((k) => (
            <Tag key={k} label={KIND_LABEL[k]} tone="sand" />
          ))}
          {/* keine doppelten Kennzeichnungen: Ernährungs-Badges und bestätigte Merkmale stehen bereits unter dem Namen */}
          {r.tags
            .filter((t) => !dietOfTag(t) && !cats.some((c) => c.state === 'yes' && c.label.replace('*', '').toLowerCase() === t.trim().toLowerCase()))
            .map((t) => (
              <Tag key={t} label={t} />
            ))}
        </Row>
        <MomentTags recipe={r} />
      </View>


      {batch ? null : (
        !r.isIdea && <NutritionFocus recipe={shown} servings={sv} onServings={cake ? undefined : setServings} need={{ protein: need.protein, kcal: need.kcal }} part="top" />
      )}
      {base && (
        <Pressable testID="variant-base" accessibilityRole="link" onPress={() => ui.push({ name: 'recipe', id: base.id })}>
          <Notice tone="pink" icon="git-branch-outline" text={`Deine Variante von „${base.title}“ – das Original bleibt unverändert.`} />
        </Pressable>
      )}
      {myVariants.map((v) => (
        <Pressable key={v.id} testID="variant-link" accessibilityRole="link" onPress={() => ui.push({ name: 'recipe', id: v.id })} style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}>
          <Ionicons name="git-branch-outline" size={16} color={C.navy} />
          <Text style={[F.small, { color: C.navy, textDecorationLine: 'underline' }]}>Meine Variante: {v.title}</Text>
        </Pressable>
      ))}
      {r.isIdea && (
        <Notice testID="detail-inspiration" tone="pink" icon="bulb-outline" text="Food-Inspiration – noch kein vollständiges Rezept. Ergänze Zutaten und Mengen, damit sie für Einkauf und Planung genutzt werden kann.">
          <Button label="Jetzt ergänzen" small kind="accent" onPress={() => ui.open({ type: 'editor', recipeId: r.id })} />
        </Notice>
      )}
      {isFamilyRecipe && <Notice icon="people-outline" text="Gemeinsames Familienrezept – Änderungen sehen alle Familienmitglieder." />}
      <Card>
        {batch ? (
          <View style={{ gap: S.sm }} testID="detail-batch">
            <Text style={F.h3}>Rezeptmenge</Text>
            <BatchToggle value={factor} onChange={setFactor} />
            <Text style={[F.small, F.num]} testID="detail-batch-sub">
              {factor} × Originalrezept
            </Text>
            <View style={{ height: 1, backgroundColor: C.line, marginVertical: 4 }} />
            <Text style={F.h3}>Zutaten</Text>
          </View>
        ) : r.isIdea && !r.ingredients.length ? null : (
          <SectionTitle title="Zutaten" sub={cake ? `für den ganzen Kuchen (${CAKE_PIECES} Stücke)` : `für ${fmtNum(servings, 1)} Portionen`} />
        )}
        {altSuggestions.length > 0 && <AltToggle on={altMode} onPress={() => { setAltMode(!altMode); setOpenAlt(undefined); }} />}
        {scaled.map((i) => {
          const ing = ingredientNutrition(i);
          const alt = altFor[i.id];
          const picked = chosen(i.id);
          const hints = r.isIdea ? [] : mergeHints(picked?.props, ingredientHints(i, rules));
          return (
            <View key={i.id} style={{ gap: S.sm, borderBottomWidth: 1, borderBottomColor: C.line, paddingBottom: 8 }} testID={`ing-${i.id}`}>
              <Row style={{ flexWrap: 'nowrap', alignItems: 'center' }}>
                <Text style={[F.body, F.num, { fontFamily: FONT[700], minWidth: 90 }]}>{fmtAmount(i.amount, i.unit)}</Text>
                <Text style={[F.body, { flex: 1 }]}>
                  {i.name}
                  {hints.length > 0 && (
                    <Text style={[F.small, { color: C.muted }]} testID={`ing-hint-${i.id}`}>
                      {'  '}
                      {hintText(hints)}
                    </Text>
                  )}
                </Text>
                <Text style={[F.tiny, F.num]}>
                  {ing.missing ? ing.missing : `${fmtNum(ing.nutr.protein, 1)} g P`}
                  {ing.corrected ? ' · korrigiert' : ''}
                </Text>
                {alt && (altMode || picked) && (
                  <IconButton testID={`alt-${i.id}`} icon={picked ? 'swap-horizontal' : 'swap-horizontal-outline'} bg={picked ? C.coast : undefined} label={`Alternative für ${alt.from} wählen${picked ? `, ersetzt durch ${picked.name}` : ''}`} onPress={() => setOpenAlt(openAlt === i.id ? undefined : i.id)} />
                )}
              </Row>
              {alt && openAlt === i.id && (
                <AltWheel
                  s={alt}
                  testID={`alt-wheel-${i.id}`}
                  initial={picked ? altKey(picked) : 'orig'}
                  onConfirm={(o) => {
                    pickAlt(i.id, o);
                    setOpenAlt(undefined);
                  }}
                />
              )}
            </View>
          );
        })}
        {!isFamilyRecipe && r.swap && (
          <Pressable testID="restore-original" accessibilityRole="button" onPress={() => { save(withSwaps(r, {})); ui.showToast('Originalrezept wiederhergestellt'); }} style={{ flexDirection: 'row', gap: 6, alignItems: 'center', alignSelf: 'flex-start', minHeight: 36 }}>
            <Ionicons name="arrow-undo-outline" size={16} color={C.navy} />
            <Text style={[F.small, { color: C.navy, textDecorationLine: 'underline' }]}>Originalrezept wiederherstellen</Text>
          </Pressable>
        )}
        {isFamilyRecipe && pickList.length > 0 && (
          <View style={{ gap: S.sm }} testID="variant-preview">
            <Text style={F.tiny}>Vorschau mit {pickList.length} Austausch{pickList.length > 1 ? 'en' : ''} – Hinweise und Nährwerte sind angepasst, das Original bleibt erhalten.</Text>
            <Row>
              <Button testID="save-variant" small kind="accent" icon="bookmark-outline" label="Als meine Variante speichern" onPress={saveVariant} />
              <Button testID="reset-alts" small kind="ghost" label="Zurücksetzen" onPress={() => setPicks({})} />
            </Row>
          </View>
        )}
        {!r.isIdea && r.ingredients.length > 0 && (
          <View style={{ gap: 4 }} testID="detail-safety">
            {safety.map((x) => (
              <Row key={x} gap={6} style={{ flexWrap: 'nowrap', alignItems: 'flex-start' }}>
                <Ionicons name="alert-circle-outline" size={14} color={C.navy} style={{ marginTop: 2 }} />
                <Text style={[F.tiny, { flex: 1 }]}>{x}</Text>
              </Row>
            ))}
            <Text style={F.tiny}>Allergene: {allergenText(chk.allergens)}</Text>
            {family && (
              <Text style={F.tiny} testID="suitability-line">
                Familie: {family}
              </Text>
            )}
          </View>
        )}
      </Card>
      {batch && <BatchNutritionCard recipe={shown} factor={factor} />}
      {shown.steps.length > 0 && (
        <Card testID="detail-steps">
          <SectionTitle title="Zubereitung" />
          {shown.steps.map((st, i) => (
            <Row key={i} style={{ alignItems: 'flex-start' }} gap={S.md}>
              <View style={{ width: 30, height: 30, borderRadius: 15, backgroundColor: C.coast, alignItems: 'center', justifyContent: 'center' }}>
                <Text style={[F.small, { fontFamily: FONT[800], color: C.navy }]}>{i + 1}</Text>
              </View>
              <Text style={[F.body, { flex: 1 }]}>{st}</Text>
            </Row>
          ))}
        </Card>
      )}
      <PresentationCard recipe={r} />
      {canPlan && (
        <Text style={F.tiny} testID="detail-storage">
          Lagerung: {storageText(r, store.profile)}
        </Text>
      )}
      {!batch && !r.isIdea && <NutritionFocus recipe={shown} servings={sv} need={{ protein: need.protein, kcal: need.kcal }} part="more" testID="nutrition-more" />}
      <Row gap={4} testID="detail-more-actions">
        <Button testID="recipe-duplicate" icon="copy-outline" label="Duplizieren" kind="ghost" small onPress={() => { const nid = store.duplicateRecipe(r.id); if (nid) { ui.showToast('Kopie angelegt'); ui.open({ type: 'editor', recipeId: nid }); } }} />
        {canPlan && fam.active && <Button testID="recipe-adapt" icon="people-outline" label="Für Personen anpassen" kind="ghost" small onPress={() => ui.open({ type: 'adapt', recipeId: r.id })} />}
        {fam.active && !isFamilyRecipe && fam.can('editRecipes') && <Button icon="people-circle-outline" label="Mit Familie teilen" kind="ghost" small onPress={() => { upsertFam({ ...r, id: `${r.id}_f`, familyId: fam.family?.id }); ui.showToast('In Familienrezepten gespeichert'); }} />}
      </Row>
      {r.sourceUrl && (
        <Pressable testID="recipe-source" accessibilityRole="link" onPress={() => Linking.openURL(r.sourceUrl!)} style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
          <Ionicons name="link-outline" size={18} color={C.navy} />
          <Text style={[F.small, { color: C.navy, textDecorationLine: 'underline', flex: 1 }]} numberOfLines={1}>
            Originalquelle: {r.importInfo?.site ?? r.sourceUrl}
          </Text>
        </Pressable>
      )}
      {missing.length > 0 && <Text style={F.tiny}>Nicht in der Quelle: {missing.join(', ')} – nicht erfunden.</Text>}
      <Text style={F.tiny}>Nährwertquelle: {NUTRITION_SOURCE}</Text>
      {confirmDelete ? (
        <Notice tone="pink" text={`„${r.title}“ wirklich löschen? Eingeplante Mahlzeiten mit diesem Rezept verschwinden aus dem Plan.`}>
          <Row>
            <Button label="Endgültig löschen" kind="accent" small onPress={() => { store.deleteRecipe(r.id); ui.pop(); ui.showToast('Rezept gelöscht'); }} />
            <Button label="Abbrechen" kind="ghost" small onPress={() => setConfirmDelete(false)} />
          </Row>
        </Notice>
      ) : (
        <Button icon="trash-outline" label="Rezept löschen" kind="danger" onPress={() => setConfirmDelete(true)} />
      )}
    </ScrollView>
  );
}

/** Rezeptbuch: eigenständige Übersicht; ein Rezept öffnet sich als eigene Detailseite im Inhaltsbereich. */
export function RecipesScreen() {
  return <RecipeList />;
}

export const foodName = (id?: string) => (id ? FOOD_BY_ID[id]?.name : undefined);

/** Für wen passt das Rezept? – kompakt in einer Zeile (Details unter „Für Personen anpassen“) */
function familyFit(diners: ReturnType<typeof useFamilyCtx>['diners'], recipe: Recipe): string {
  return Object.values(diners)
    .map((d) => `${d.name} ${(d.rules ? SUITABILITY_LABEL[checkForRules(recipe, d.rules).status] : SUITABILITY_LABEL.unknown).toLowerCase()}`)
    .join(' · ');
}

/** Rezeptaktion als Symbol (Outline, Harbor Navy) mit großer Berührungsfläche und zugänglichem Namen */
function ActionIcon({ icon, label, onPress, testID, pressed, disabled }: { icon: React.ComponentProps<typeof Ionicons>['name']; label: string; onPress: () => void; testID: string; pressed?: boolean; disabled?: boolean }) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled, selected: pressed }}
      {...(pressed !== undefined ? { 'aria-pressed': pressed } : {})}
      disabled={disabled}
      onPress={onPress}
      hitSlop={4}
      style={({ pressed: p }) => [{ width: 48, height: 48, borderRadius: 24, backgroundColor: C.white, alignItems: 'center', justifyContent: 'center', opacity: disabled ? 0.4 : p ? 0.75 : 1 }, shadow]}
    >
      <Ionicons name={icon} size={22} color={BRAND.harborNavy} />
    </Pressable>
  );
}
