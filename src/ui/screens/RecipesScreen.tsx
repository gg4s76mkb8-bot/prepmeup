import { allPhotos, mainPhoto, photoList, recipePhotos } from '../../domain/photos';
import { PhotoChain } from '../RecipePhoto';
import { useRules } from '../people';
import { cakeLabel, cakePieces, isCake } from '../../domain/cake';
import { hasGroups } from '../../domain/ingredientGroups';
import { AltOption, applyAlternatives, profileVerdict } from '../../domain/alternatives';
import { originalOf, swapSuggestions, withSwap, withSwaps } from '../../domain/swaps';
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
import { TO_TASTE, fmtAmount, fmtNum, noFixedAmount } from '../../domain/units';
import { useStore } from '../../store/store';
import { useFamily } from '../../store/family';
import { checkForRules, SUITABILITY_LABEL,} from '../../domain/suitability';
import { useAllRecipes, useFamilyCtx } from '../people';
import { Button, Card, Chip, Empty, Field, IconButton, Notice, Row, SectionTitle, Tag } from '../components';
import { useLayout } from '../hooks';
import { AddToEvent, BatchNutritionCard, BatchToggle, MomentTags, PresentationCard } from '../moments';
import { RecipeList } from '../recipeOverview';
import { CookButton } from '../CookMode';
import { BatchFactor, batchFactor, batchServings, isBatch, scaleBatch } from '../../domain/quantity';
import { BRAND, C, F, R, S, shadow, FONT } from '../theme';
import { shareText, useUi } from '../uiStore';
import { addRecipeToList } from '../sheets/ShopChoiceSheet';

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

export function RecipeDetail({ id, initialServings }: { id: string; initialServings?: number }) {
  const all = useAllRecipes();
  const r = all[id];
  const store = useStore();
  const ui = useUi();
  const fam = useFamilyCtx();
  const famRecipes = useFamily((s) => s.recipes);
  const upsertFam = useFamily((s) => s.upsertRecipe);
  // wie die Einkaufsliste: mit Familienplan der Woche landet der Einkauf in der gemeinsamen Liste
  const famWeekNow = useFamily((s) => !!s.weeks[weekStartOf(new Date())]);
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
  const ownAlts = useStore((s) => s.ownAlts);
  const ownFoods = useStore((s) => s.ownFoods);
  // alle Zutaten: auch ohne eingebaute Alternative lässt sich eine eigene hinzufügen
  const altSuggestions = useMemo(() => (r && !r.isIdea ? swapSuggestions(r, rules, { includeAll: true }) : []), [r, rules, ownAlts, ownFoods]); // eslint-disable-line react-hooks/exhaustive-deps
  const cats = useMemo(() => (shown ? classifyRecipe(shown) : []), [shown]);
  if (!r || !shown || !verdict) return <Empty icon="restaurant-outline" title="Rezept nicht gefunden" text="Es wurde gelöscht oder noch nicht ausgewählt." />;
  // Kuchen: fest 1 Kuchen = 12 Stücke, Zutaten für den ganzen Kuchen (keine Portionsanpassung)
  const cake = isCake(r);
  const batch = isBatch(r);
  const sv = cake ? cakePieces(r) : batch ? batchServings(r, factor) : servings;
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
        <ActionIcon testID="recipe-plan" icon="calendar-outline" label={canPlan ? 'Einplanen' : 'Einplanen – erst Zutaten ergänzen'} disabled={!canPlan} onPress={() => ui.open({ type: 'planRecipe', recipeId: r.id })} />
        <ActionIcon testID="recipe-cart" icon="cart-outline" label={canPlan ? 'Zur Einkaufsliste' : 'Zur Einkaufsliste – erst Zutaten ergänzen'} disabled={!canPlan} onPress={() => addRecipeToList(r.id, fam.active && famWeekNow ? 'family' : 'me')} />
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
        {r.description ? (
          <Text testID="detail-description" style={[F.body, { color: C.muted, marginTop: -4 }]}>
            {r.description}
          </Text>
        ) : null}
        {!r.isIdea && <ConfirmedCats cats={confirmedCategories(cats)} testID="detail-cats" />}
        <Row gap={18} style={{ alignItems: 'center', flexWrap: 'wrap' }}>
          {r.minutes && !r.times?.prep ? (
            <Row gap={6} style={{ alignItems: 'center' }}>
              <Ionicons name="time-outline" size={19} color={C.navy} />
              <Text style={[F.body, F.num]}>{r.minutes} Min.</Text>
            </Row>
          ) : null}
          {r.times?.prep ? (
            <Row gap={6} style={{ alignItems: 'center' }} testID="detail-prep">
              <Ionicons name="hourglass-outline" size={19} color={C.navy} />
              <Text style={[F.body, F.num]}>{`${r.times.approx ? 'ca. ' : ''}${r.times.prep} Min. Zubereitung`}</Text>
            </Row>
          ) : null}
          {r.bakeware ? (
            <Row gap={6} style={{ alignItems: 'center' }} testID="detail-bakeware">
              <Ionicons name="ellipse-outline" size={19} color={C.navy} />
              <Text style={[F.body, F.num]}>{[r.bakeware.form, r.bakeware.size].filter(Boolean).join(' ')}</Text>
            </Row>
          ) : null}
          {r.times?.cool || r.times?.rest ? (
            <Row gap={6} style={{ alignItems: 'center' }} testID="detail-cool">
              <Ionicons name="snow-outline" size={19} color={C.navy} />
              <Text style={[F.body, F.num]}>{[r.times.rest && `${r.times.rest} Min. Ruhen`, r.times.cool && (r.times.cool === true ? 'Auskühlen lassen' : `${r.times.cool} Min. Auskühlen`)].filter(Boolean).join(' · ')}</Text>
            </Row>
          ) : null}
          {r.bakeTime || r.temperature ? (
            <Row gap={6} style={{ alignItems: 'center' }} testID="detail-bake">
              <Ionicons name="flame-outline" size={19} color={C.navy} />
              <Text style={[F.body, F.num]}>{[r.bakeTime && `Backen ${r.bakeTime}`, r.temperature].filter(Boolean).join(' · ')}</Text>
            </Row>
          ) : null}
          {!r.isIdea && (
            <Row gap={6} style={{ alignItems: 'center' }}>
              <Ionicons name={cake ? 'pie-chart-outline' : batch ? 'albums-outline' : 'people-outline'} size={19} color={C.navy} />
              <Text style={[F.body, F.num]} testID="detail-portions">
                {cake ? cakeLabel(r) : batch ? (factor === 2 ? 'Doppelte Rezeptmenge' : 'Originalmenge') : `${fmtNum(servings, 1)} ${servings === 1 ? 'Portion' : 'Portionen'}`}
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
        {!r.isIdea && <AddToEvent recipe={r} />}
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
      {!r.isIdea && <CookButton recipeId={r.id} servings={sv} factor={batch ? factor : undefined} picks={pickList} steps={shown.steps} />}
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
          <SectionTitle title="Zutaten" sub={cake ? `für den ganzen Kuchen (${cakePieces(r)} Stücke)` : `für ${fmtNum(servings, 1)} Portionen`} />
        )}
        {altSuggestions.length > 0 && <AltToggle on={altMode} onPress={() => { setAltMode(!altMode); setOpenAlt(undefined); }} />}
        {scaled.map((i, idx) => {
          const ing = ingredientNutrition(i);
          // Zutatengruppe als dezente Zwischenüberschrift („Für den Knetteig“)
          const head = hasGroups(scaled) && (idx === 0 || (scaled[idx - 1].group ?? '') !== (i.group ?? '')) ? i.group || 'Weitere Zutaten' : undefined;
          const alt = altFor[i.id];
          const picked = chosen(i.id);
          const hints = r.isIdea ? [] : mergeHints(picked?.props, ingredientHints(i, rules));
          return (
            <React.Fragment key={i.id}>
            {head && (
              <Text testID={`detail-group-${idx}`} accessibilityRole="header" style={[F.small, { fontFamily: FONT[700], color: C.muted, paddingTop: idx ? S.sm : 0 }]}>
                {head}
              </Text>
            )}
            <View style={{ gap: S.sm, borderBottomWidth: 1, borderBottomColor: C.line, paddingBottom: 8 }} testID={`ing-${i.id}`}>
              <Row style={{ flexWrap: 'nowrap', alignItems: 'center' }}>
                <Text style={[F.body, F.num, { fontFamily: FONT[700], minWidth: 90 }]}>{noFixedAmount(i.unit) ? '' : fmtAmount(i.amount, i.unit, i.rangeMin)}</Text>
                <Text style={[F.body, { flex: 1 }]}>
                  {i.name}
                  {noFixedAmount(i.unit) && <Text testID={`ing-totaste-${i.id}`}>{` – ${TO_TASTE}`}</Text>}
                  {i.note ? <Text style={[F.small, { color: C.muted }]} testID={`ing-note-${i.id}`}>{` (${i.note})`}</Text> : null}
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
                  ing={originalOf(r).ingredients.find((x) => x.id === i.id)}
                  testID={`alt-wheel-${i.id}`}
                  initial={picked ? altKey(picked) : alt.preferred !== undefined ? altKey(alt.options[alt.preferred]) : 'orig'}
                  onConfirm={(o) => {
                    pickAlt(i.id, o);
                    setOpenAlt(undefined);
                  }}
                />
              )}
            </View>
            </React.Fragment>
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
          {/* sonstige Rezeptinformationen aus dem Import (Tipps, Hinweise) */}
          {r.notes?.map((n, i) => (
            <Text key={`n${i}`} testID={`detail-note-${i}`} style={[F.small, { color: C.muted }]}>
              {n}
            </Text>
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
