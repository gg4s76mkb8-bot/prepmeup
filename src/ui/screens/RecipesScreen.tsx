import { useRules } from '../people';
import { CAKE_LABEL, CAKE_PIECES, isCake, portionWord } from '../../domain/cake';
import { applyAlternatives, PROFILE_STATUS_LABEL, profileVerdict } from '../../domain/alternatives';
import { KINDS, KIND_LABEL, classifyRecipe, confirmedCategories, confirmedLabels, kindsOf } from '../../domain/classify';
import { profileFit } from '../../domain/fit';
import { uid, weekStartOf } from '../../domain/dates';
import { computeNeeds } from '../../domain/needs';
import { ConfirmedCats, DietLabels, NutritionFocus, Picks, ProfileCard } from '../recipeParts';
import { Ionicons } from '@expo/vector-icons';
import React, { useMemo, useRef, useState } from 'react';
import { Image, Linking, Pressable, ScrollView, Text, View } from 'react-native';
import { FOOD_BY_ID, NUTRITION_SOURCE } from '../../domain/foods';
import { ingredientNutrition, recipeNutrition, scaleIngredients } from '../../domain/nutrition';
import { recipeShareText } from '../../domain/shareText';
import { CELIAC_NOTE, RecipeCheck, STATUS_LABEL, allergenText, checkRecipe, glutenOf } from '../../domain/rules';
import { storageText } from '../../domain/mealprep';
import { FoodThumb } from '../FoodThumb';
import { Recipe, SLOT_LABEL } from '../../domain/types';
import { fmtAmount, fmtNum } from '../../domain/units';
import { useStore } from '../../store/store';
import { useFamily } from '../../store/family';
import { checkForRules, Suitability, SUITABILITY_ICON, SUITABILITY_LABEL, worst } from '../../domain/suitability';
import { useAllRecipes, useFamilyCtx } from '../people';
import { Button, Card, Chip, Empty, Field, IconButton, Notice, Row, SectionTitle, Stepper, Tag } from '../components';
import { useLayout } from '../hooks';
import { C, F, R, S, shadow, FONT } from '../theme';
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
        {r.photoUri ? (
          <Image source={{ uri: r.photoUri }} style={{ width: '100%', height: '100%' }} resizeMode="cover" accessibilityIgnoresInvertColors />
        ) : (
          <FoodThumb recipe={r} size={120} radius={60} />
        )}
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
  const { q, tags: filters, fav, fit, kind } = useUi((s) => s.recipeQuery);
  const setQuery = useUi((s) => s.setRecipeQuery);
  const [width, setWidth] = useState(0);
  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const restored = useRef(false);
  const rules = useRules();
  const list = useMemo(() => {
    const ql = q.trim().toLowerCase();
    return Object.values(recipes)
      .filter((r) => !ql || r.title.toLowerCase().includes(ql) || r.ingredients.some((i) => i.name.toLowerCase().includes(ql)))
      .filter((r) => filters.every((f) => r.tags.includes(f)))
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
      <Field label="Suchen nach Name oder Zutat" placeholder="z. B. Skyr, Linsen, Crêpes" value={q} onChangeText={(v) => setQuery({ q: v })} testID="recipe-search" returnKeyType="search" />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
        <Chip testID="filter-fav" label="Favoriten" icon="heart-outline" selected={fav} onPress={() => setQuery({ fav: !fav })} />
        <Chip testID="filter-fit" label="Passt zu meinem Profil" icon="shield-checkmark-outline" selected={fit} onPress={() => setQuery({ fit: !fit })} />
        {KINDS.filter((k) => Object.values(recipes).some((r) => kindsOf(r).includes(k))).map((k) => (
          <Chip key={k} testID={`filter-kind-${k}`} label={KIND_LABEL[k]} selected={kind === k} onPress={() => setQuery({ kind: kind === k ? undefined : k })} />
        ))}
        {tags.map((t) => (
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
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [picks, setPicks] = useState<Picks>({});
  const rules = useRules();
  const need = useMemo(() => computeNeeds(store.profile), [store.profile]);
  const verdict = useMemo(() => (r ? profileVerdict(r, rules) : undefined), [r, rules]);
  // Sicherheitsrelevantes (ungeeignet, Warnhinweise) bleibt vor den Zutaten; sonst steht die Profilprüfung unten
  const urgentCheck = !!verdict && (verdict.status === 'unsuitable' || verdict.safety.length > 0);
  const pickList = Object.entries(picks).map(([ingredientId, opt]) => ({ ingredientId, opt }));
  const shown = useMemo(() => (r && pickList.length ? applyAlternatives(r, pickList) : r), [r, picks]); // eslint-disable-line react-hooks/exhaustive-deps
  const cats = useMemo(() => (shown ? classifyRecipe(shown) : []), [shown]);
  if (!r || !shown || !verdict) return <Empty icon="restaurant-outline" title="Rezept nicht gefunden" text="Es wurde gelöscht oder noch nicht ausgewählt." />;
  // Kuchen: fest 1 Kuchen = 12 Stücke, Zutaten für den ganzen Kuchen (keine Portionsanpassung)
  const cake = isCake(r);
  const sv = cake ? CAKE_PIECES : servings;
  const scaled = cake ? shown.ingredients : scaleIngredients(shown, servings);
  const chk = checkRecipe(r, rules);
  const save = (x: Recipe) => (isFamilyRecipe ? upsertFam(x) : store.upsertRecipe(x));
  const confirmGluten = (ingId: string) => save({ ...r, ingredients: r.ingredients.map((i) => (i.id === ingId ? { ...i, glutenFreeConfirmed: true } : i)) });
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
  const checkCard = !r.isIdea && r.ingredients.length > 0 && (
      <View testID="recipe-check" style={{ gap: S.md }}>
        <ProfileCard
          verdict={verdict}
          testID="detail-status"
          hideOpen
          altTestID="detail-alts"
          picks={picks}
          onPick={(iid, o) =>
            setPicks((p) => {
              const n = { ...p };
              if (o) n[iid] = o;
              else delete n[iid];
              return n;
            })
          }
          details={
            <View style={{ gap: 6 }}>
              {chk.issues.length > 0 && (
                <Text style={F.tiny} testID="detail-check-hint">
                  {chk.issues.length} Hinweis{chk.issues.length === 1 ? '' : 'e'} zur Prüfung – unter „Bearbeiten“ im Abschnitt „Ernährung & Verträglichkeit“.
                </Text>
              )}
              <Text style={F.tiny}>
                <Text style={{ fontFamily: FONT[700], color: C.navy }}>Allergene: </Text>
                {allergenText(chk.allergens)}
              </Text>
              <Text style={F.tiny}>
                <Text style={{ fontFamily: FONT[700], color: C.navy }}>Lagerung: </Text>
                {storageText(r, store.profile)}
              </Text>
              {chk.notes.map((x) => (
                <Text key={x} style={F.tiny}>
                  • {x}
                </Text>
              ))}
              {rules.celiac && <Text style={F.tiny}>• {CELIAC_NOTE}</Text>}
            </View>
          }
        />
        {pickList.length > 0 && (
          <View style={{ gap: S.sm }} testID="variant-preview">
            <Text style={F.tiny}>Vorschau mit {pickList.length} Austausch{pickList.length > 1 ? 'en' : ''}: Zutaten, Mengen, Schritte, Nährwerte und Kategorien sind angepasst. Das Original bleibt erhalten.</Text>
            <Row>
              <Button testID="save-variant" small kind="accent" icon="bookmark-outline" label="Als meine Variante speichern" onPress={saveVariant} />
              <Button testID="reset-alts" small kind="ghost" label="Zurücksetzen" onPress={() => setPicks({})} />
            </Row>
          </View>
        )}
      </View>
  );
  return (
    <ScrollView contentContainerStyle={{ padding: S.lg, gap: S.lg, paddingBottom: 48, maxWidth: 860, width: '100%', alignSelf: 'center' }} testID="recipe-detail">
      {r.photoUri ? (
        <View>
          <Image source={{ uri: r.photoUri }} style={{ width: '100%', aspectRatio: 16 / 9, borderRadius: 20, backgroundColor: C.sandDeep }} accessibilityLabel={`Foto von ${r.title}`} />
          {r.importInfo?.site && (
            <View style={{ position: 'absolute', left: 12, bottom: 12, backgroundColor: 'rgba(19,38,58,0.55)', borderRadius: R.pill, paddingHorizontal: 12, paddingVertical: 5 }}>
              <Text style={{ fontFamily: FONT[600], fontSize: 14, color: C.white }}>{r.importInfo.site}</Text>
            </View>
          )}
        </View>
      ) : (
        <View style={{ borderRadius: R.lg, backgroundColor: C.sandDeep, alignItems: 'center', justifyContent: 'center', paddingVertical: S.lg }}>
          <FoodThumb recipe={r} size={210} radius={105} />
        </View>
      )}
      {(r.photoCandidates?.length ?? 0) > 1 && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }} testID="detail-photos">
          {r.photoCandidates!.map((u, i) => (
            <Pressable key={u} testID={`detail-photo-${i}`} accessibilityRole="radio" aria-checked={u === r.photoUri} accessibilityLabel={`Bild ${i + 1} verwenden`} onPress={() => save({ ...r, photoUri: u })}>
              <Image source={{ uri: u }} style={{ width: 56, height: 56, borderRadius: 10, borderWidth: 3, borderColor: u === r.photoUri ? C.navy : 'transparent' }} />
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
          <Row gap={6} style={{ alignItems: 'center' }}>
            <Ionicons name={cake ? 'pie-chart-outline' : 'people-outline'} size={19} color={C.navy} />
            <Text style={[F.body, F.num]} testID="detail-portions">
              {cake ? CAKE_LABEL : `${fmtNum(servings, 1)} ${servings === 1 ? 'Portion' : 'Portionen'}`}
            </Text>
          </Row>
        </Row>
        <Row gap={6} testID="detail-kinds">
          {kindsOf(r).map((k) => (
            <Tag key={k} label={KIND_LABEL[k]} tone="sand" />
          ))}
          {r.tags.map((t) => (
            <Tag key={t} label={t} />
          ))}
        </Row>
      </View>


      <NutritionFocus recipe={shown} servings={sv} onServings={cake ? undefined : setServings} need={{ protein: need.protein, kcal: need.kcal }} part="top" />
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
      <Row>
        <Button testID="recipe-fav" icon={r.favorite ? 'heart' : 'heart-outline'} label={r.favorite ? 'Favorit' : 'Merken'} kind={r.favorite ? 'accent' : 'soft'} small onPress={() => (isFamilyRecipe ? upsertFam({ ...r, favorite: !r.favorite }) : store.toggleFavorite(r.id))} />
        {!isFamilyRecipe && <Button testID="recipe-edit" icon="create-outline" label="Bearbeiten" kind="soft" small onPress={() => ui.open({ type: 'editor', recipeId: r.id })} />}
        {!r.isIdea && r.ingredients.length > 0 && fam.active && <Button testID="recipe-adapt" icon="people-outline" label="Für Personen anpassen" kind="soft" small onPress={() => ui.open({ type: 'adapt', recipeId: r.id })} />}
        {fam.active && !isFamilyRecipe && fam.can('editRecipes') && <Button icon="share-social-outline" label="Mit Familie teilen" kind="ghost" small onPress={() => { upsertFam({ ...r, id: `${r.id}_f`, familyId: fam.family?.id }); ui.showToast('In Familienrezepten gespeichert'); }} />}
        <Button testID="recipe-share" icon="share-outline" label="Teilen" kind="soft" small onPress={() => shareText(r.title, recipeShareText(r, sv, store.profile))} />
        <Button testID="recipe-duplicate" icon="copy-outline" label="Duplizieren" kind="ghost" small onPress={() => { const nid = store.duplicateRecipe(r.id); if (nid) { ui.showToast('Kopie angelegt'); ui.open({ type: 'editor', recipeId: nid }); } }} />
        {!r.isIdea && r.ingredients.length > 0 && <Button icon="flame-outline" label="Als Meal Prep planen" kind="ghost" small onPress={() => ui.open({ type: 'batch', recipeId: r.id })} />}
      </Row>
      {r.isIdea && (
        <Notice tone="pink" icon="bulb-outline" text="Rezeptidee aus einem Link. Ergänze Zutaten und Schritte, damit das Rezept geplant werden kann.">
          <Button label="Jetzt ergänzen" small kind="accent" onPress={() => ui.open({ type: 'editor', recipeId: r.id })} />
        </Notice>
      )}
      {isFamilyRecipe && <Notice icon="people-outline" text="Gemeinsames Familienrezept – Änderungen sehen alle Familienmitglieder." />}
      {urgentCheck && checkCard}
      <Card>
        <SectionTitle title="Zutaten" sub={cake ? `für den ganzen Kuchen (${CAKE_PIECES} Stücke)` : `für ${fmtNum(servings, 1)} Portionen`} />
        {scaled.map((i) => {
          const ing = ingredientNutrition(i);
          return (
            <Row key={i.id} style={{ justifyContent: 'space-between', borderBottomWidth: 1, borderBottomColor: C.line, paddingBottom: 8 }}>
              <Text style={[F.body, F.num, { fontFamily: FONT[700], minWidth: 90 }]}>{fmtAmount(i.amount, i.unit)}</Text>
              <Text style={[F.body, { flex: 1 }]}>{i.name}</Text>
              <Text style={[F.tiny, F.num]}>
                {ing.missing ? ing.missing : `${fmtNum(ing.nutr.protein, 1)} g P`}
                {ing.corrected ? ' · korrigiert' : ''}
              </Text>
            </Row>
          );
        })}
      </Card>
      {shown.steps.length > 0 && (
        <Card>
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
      <NutritionFocus recipe={shown} servings={sv} need={{ protein: need.protein, kcal: need.kcal }} part="more" testID="nutrition-more" />
      {!urgentCheck && checkCard}
      {fam.active && <SuitabilityCard recipe={r} />}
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

/** Für wen passt das Rezept? Geeignet / Mit Anpassung / Nicht geeignet / Verträglichkeit nicht ausreichend bekannt */
function SuitabilityCard({ recipe }: { recipe: Recipe }) {
  const fam = useFamilyCtx();
  const ui = useUi();
  const rows = Object.values(fam.diners).map((d) => {
    if (!d.rules) return { d, status: 'unknown' as Suitability, notes: ['keine Ernährungsangaben freigegeben'] };
    const c = checkForRules(recipe, d.rules);
    return { d, status: c.status, notes: [...c.substitutions.map((x) => (x.to ? `${x.from} → ${x.to.name}: ${x.reason}` : `${x.from} weglassen: ${x.reason}`)), ...c.notes] };
  });
  if (recipe.isIdea || !recipe.ingredients.length) return null;
  return (
    <Card testID="suitability-card">
      <SectionTitle title={fam.active ? 'Passt für' : 'Verträglichkeit'} />
      {rows.map(({ d, status, notes }) => (
        <View key={d.id} style={{ gap: 2 }}>
          <Row gap={6} style={{ flexWrap: 'nowrap' }}>
            <Ionicons name={SUITABILITY_ICON[status] as React.ComponentProps<typeof Ionicons>['name']} size={18} color={C.navy} />
            <Text style={[F.body, { fontFamily: FONT[700], flex: 1 }]}>
              {d.name}: {SUITABILITY_LABEL[status]}
            </Text>
          </Row>
          {notes.slice(0, 3).map((n) => (
            <Text key={n} style={F.tiny}>
              {n}
            </Text>
          ))}
        </View>
      ))}
      {status(rows) !== 'suitable' && <Button small kind="soft" icon="swap-horizontal-outline" label="Anpassungen & Alternativen ansehen" onPress={() => ui.open({ type: 'adapt', recipeId: recipe.id })} />}
    </Card>
  );
}
const status = (rows: { status: Suitability }[]) => rows.reduce<Suitability>((w, r) => worst(w, r.status), 'suitable');
