import { useRules } from '../people';
import { CAKE_LABEL, CAKE_PIECES, isCake, portionWord } from '../../domain/cake';
import { applyAlternatives, PROFILE_STATUS_LABEL, profileVerdict } from '../../domain/alternatives';
import { KINDS, KIND_LABEL, RecipeKind, classifyRecipe, kindsOf } from '../../domain/classify';
import { uid, weekStartOf } from '../../domain/dates';
import { computeNeeds } from '../../domain/needs';
import { CatTags, CategoryPanel, NutritionFocus, Picks, ProfileCard, StatusPill } from '../recipeParts';
import { Ionicons } from '@expo/vector-icons';
import React, { useMemo, useState } from 'react';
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

function RecipeCard({ r, selected, onPress }: { r: Recipe; selected?: boolean; onPress: () => void }) {
  const n = recipeNutrition(r);
  const toggleFavorite = useStore((s) => s.toggleFavorite);
  const rules = useRules();
  const verdict = useMemo(() => profileVerdict(r, rules), [r, rules]);
  const cats = useMemo(() => classifyRecipe(r), [r]);
  return (
    <Pressable
      testID={`recipe-${r.id}`}
      accessibilityRole="button"
      accessibilityLabel={`${r.title}${r.isIdea ? ', Rezeptidee' : ''}, ${fmtNum(n.perServing.protein)} Gramm Protein pro ${portionWord(r)}, ${PROFILE_STATUS_LABEL[verdict.status]}`}
      onPress={onPress}
      style={({ pressed }) => [
        { backgroundColor: C.card, borderRadius: R.lg, padding: S.sm, paddingRight: S.xs, flexDirection: 'row', gap: S.md, alignItems: 'center', borderWidth: 2, borderColor: selected ? C.pink : 'transparent' },
        shadow,
        pressed && { opacity: 0.88 },
      ]}
    >
      <View>
        <FoodThumb recipe={r} size={88} />
        {r.isIdea && (
          <View style={{ position: 'absolute', left: 6, top: 6, backgroundColor: C.pink, borderRadius: R.pill, paddingHorizontal: 6, paddingVertical: 2 }}>
            <Text style={[F.tiny, { color: C.ink, fontFamily: FONT[800], fontSize: 11 }]}>Idee</Text>
          </View>
        )}
      </View>
      <View style={{ flex: 1, gap: 4, paddingVertical: 4 }}>
        <Text style={F.h3} numberOfLines={2}>
          {r.title}
        </Text>
        <Text style={[F.small, F.num]} numberOfLines={1}>
          {r.isIdea ? 'Rezeptidee – noch ergänzen' : `${n.provisional ? 'ca. ' : ''}${fmtNum(n.perServing.protein)} g Protein · ${fmtNum(n.perServing.kcal)} kcal`}
          {r.minutes ? ` · ${r.minutes} Min.` : ''}
        </Text>
        {!r.isIdea && <StatusPill status={verdict.status} testID={`card-status-${r.id}`} />}
        <Row gap={4}>
          {r.familyId && <Tag label="Familie" tone="pink" />}
          {r.variantOf && <Tag label="Meine Variante" tone="pink" />}
          {!r.isIdea && <CatTags cats={cats} max={3} small />}
        </Row>
      </View>
      <IconButton icon={r.favorite ? 'heart' : 'heart-outline'} label={r.favorite ? 'Aus Favoriten entfernen' : 'Als Favorit markieren'} color={r.favorite ? C.pinkDeep : C.navy} onPress={() => toggleFavorite(r.id)} />
    </Pressable>
  );
}

export function RecipeList() {
  const recipes = useAllRecipes();
  const tags = useStore((s) => s.tags);
  const ui = useUi();
  const { tablet } = useLayout();
  const [q, setQ] = useState('');
  const [filters, setFilters] = useState<string[]>([]);
  const [fav, setFav] = useState(false);
  const [fit, setFit] = useState(false);
  const [kind, setKind] = useState<RecipeKind | undefined>();
  const rules = useRules();
  const list = useMemo(() => {
    const ql = q.trim().toLowerCase();
    return Object.values(recipes)
      .filter((r) => !ql || r.title.toLowerCase().includes(ql) || r.ingredients.some((i) => i.name.toLowerCase().includes(ql)))
      .filter((r) => filters.every((f) => r.tags.includes(f)))
      .filter((r) => !fav || r.favorite)
      .filter((r) => !fit || checkRecipe(r, rules).status === 'ok')
      .filter((r) => !kind || kindsOf(r).includes(kind))
      .sort((a, z) => Number(z.favorite) - Number(a.favorite) || z.updatedAt - a.updatedAt || a.title.localeCompare(z.title, 'de'));
  }, [recipes, q, filters, fav, fit, rules, kind]);
  const open = (id: string) => (tablet ? ui.selectRecipe(id) : ui.push({ name: 'recipe', id }));
  return (
    <ScrollView contentContainerStyle={{ padding: S.lg, gap: S.md, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
      <Row style={{ justifyContent: 'space-between' }}>
        <View>
          <Text style={F.eyebrow}>Dein Rezeptbuch</Text>
          <Text style={F.title} accessibilityRole="header">
            Rezepte
          </Text>
        </View>
        <Row gap={6}>
          <IconButton testID="new-recipe" icon="add" label="Neues Rezept anlegen" bg={C.sea} color={C.white} onPress={() => ui.open({ type: 'editor' })} />
          <IconButton testID="import-recipe" icon="link-outline" label="Rezept importieren (Link, Text, Screenshot)" bg={C.pink} color={C.ink} onPress={() => ui.open({ type: 'import' })} />
        </Row>
      </Row>
      <Field label="Suchen nach Name oder Zutat" placeholder="z. B. Skyr, Linsen, Crêpes" value={q} onChangeText={setQ} testID="recipe-search" returnKeyType="search" />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
        <Chip label="Favoriten" icon="heart-outline" selected={fav} onPress={() => setFav(!fav)} />
        <Chip testID="filter-fit" label="Passt zu meinem Profil" icon="shield-checkmark-outline" selected={fit} onPress={() => setFit(!fit)} />
        {KINDS.filter((k) => Object.values(recipes).some((r) => kindsOf(r).includes(k))).map((k) => (
          <Chip key={k} testID={`filter-kind-${k}`} label={KIND_LABEL[k]} selected={kind === k} onPress={() => setKind(kind === k ? undefined : k)} />
        ))}
        {tags.map((t) => (
          <Chip key={t} testID={`filter-${t}`} label={t} selected={filters.includes(t)} onPress={() => setFilters((f) => (f.includes(t) ? f.filter((x) => x !== t) : [...f, t]))} />
        ))}
      </ScrollView>
      <Text style={F.small} accessibilityLiveRegion="polite">
        {list.length} {list.length === 1 ? 'Rezept' : 'Rezepte'}
      </Text>
      {list.map((r) => (
        <RecipeCard key={r.id} r={r} selected={tablet && ui.selectedRecipe === r.id} onPress={() => open(r.id)} />
      ))}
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
    if (ui.selectedRecipe === r.id) ui.selectRecipe(v.id);
    else ui.push({ name: 'recipe', id: v.id });
  };
  const missing = r.importInfo?.missing.filter((x) => !/Foto|Zeit/.test(x)) ?? [];
  return (
    <ScrollView contentContainerStyle={{ padding: S.lg, gap: S.lg, paddingBottom: 48, maxWidth: 860 }} testID="recipe-detail">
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
        {!r.isIdea && <CategoryPanel cats={cats} onOverride={pickList.length ? undefined : (cid, v) => save({ ...r, catOverrides: { ...(r.catOverrides ?? {}), [cid]: v } })} testID="detail-cats" />}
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
      {base && (
        <Pressable testID="variant-base" accessibilityRole="link" onPress={() => (ui.selectedRecipe === r.id ? ui.selectRecipe(base.id) : ui.push({ name: 'recipe', id: base.id }))}>
          <Notice tone="pink" icon="git-branch-outline" text={`Deine Variante von „${base.title}“ – das Original bleibt unverändert.`} />
        </Pressable>
      )}
      {myVariants.map((v) => (
        <Pressable key={v.id} testID="variant-link" accessibilityRole="link" onPress={() => (ui.selectedRecipe === r.id ? ui.selectRecipe(v.id) : ui.push({ name: 'recipe', id: v.id }))} style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}>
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

      <NutritionFocus recipe={shown} servings={sv} onServings={cake ? undefined : setServings} need={{ protein: need.protein, kcal: need.kcal }} />
      {!r.isIdea && r.ingredients.length > 0 && (
        <View testID="recipe-check" style={{ gap: S.md }}>
          <ProfileCard
            verdict={verdict}
            testID="detail-status"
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
                {chk.issues.map((iss) => {
                  const ing = r.ingredients.find((x) => x.name.trim() === iss.ingredient);
                  const gfBtn = iss.rule === 'gluten' && iss.level === 'review' && ing && glutenOf(ing) === 'check';
                  const histBtn = iss.rule === 'histamine' && iss.key && iss.level !== 'block';
                  return (
                    <View key={iss.text} style={{ gap: 4 }}>
                      <Text style={[F.tiny, { color: C.ink }]}>• {iss.text}</Text>
                      {(gfBtn || histBtn) && (
                        <Row gap={6} style={{ paddingLeft: 12 }}>
                          {gfBtn && <Button testID={`confirm-gf-${ing!.id}`} label="Glutenfrei-Kennzeichnung bestätigen" small kind="soft" onPress={() => confirmGluten(ing!.id)} />}
                          {histBtn && (
                            <>
                              <Button label="Ist für mich verträglich" small kind="soft" onPress={() => store.setTolerance(iss.key!, 'ok')} />
                              <Button label="Unverträglich" small kind="ghost" onPress={() => store.setTolerance(iss.key!, 'no')} />
                            </>
                          )}
                        </Row>
                      )}
                    </View>
                  );
                })}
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
      )}
      {fam.active && <SuitabilityCard recipe={r} />}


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
            <Button label="Endgültig löschen" kind="accent" small onPress={() => { store.deleteRecipe(r.id); ui.selectRecipe(undefined); ui.pop(); ui.showToast('Rezept gelöscht'); }} />
            <Button label="Abbrechen" kind="ghost" small onPress={() => setConfirmDelete(false)} />
          </Row>
        </Notice>
      ) : (
        <Button icon="trash-outline" label="Rezept löschen" kind="danger" onPress={() => setConfirmDelete(true)} />
      )}
    </ScrollView>
  );
}

export function RecipesScreen() {
  const { tablet } = useLayout();
  const selected = useUi((s) => s.selectedRecipe);
  if (!tablet) return <RecipeList />;
  return (
    <View style={{ flex: 1, flexDirection: 'row' }}>
      <View style={{ width: 380, borderRightWidth: 1, borderRightColor: C.line }}>
        <RecipeList />
      </View>
      <View style={{ flex: 1 }}>
        {selected ? <RecipeDetail key={selected} id={selected} /> : <Empty icon="book-outline" title="Rezept auswählen" text="Wähle links ein Rezept, um Zutaten, Nährwerte und Zubereitung zu sehen." />}
      </View>
    </View>
  );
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
