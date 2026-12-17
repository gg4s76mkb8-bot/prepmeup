import { useRules } from '../people';
import { rulesOf } from '../../domain/rules';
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
  const chk = useMemo(() => checkRecipe(r, rules), [r, rules]);
  return (
    <Pressable
      testID={`recipe-${r.id}`}
      accessibilityRole="button"
      accessibilityLabel={`${r.title}${r.isIdea ? ', Rezeptidee' : ''}, ${fmtNum(n.perServing.protein)} Gramm Protein pro Portion, ${STATUS_SHORT[chk.status]}`}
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
        <Row gap={5}>
          {!r.isIdea && <StatusBadge status={chk.status} short />}
          {r.familyId && <Tag label="Familie" tone="pink" />}
          {r.tags.slice(0, 2).map((t) => (
            <Tag key={t} label={t} />
          ))}
          {r.tags.length > 2 && <Tag label={`+${r.tags.length - 2}`} tone="sand" />}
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
  const rules = useRules();
  const list = useMemo(() => {
    const ql = q.trim().toLowerCase();
    return Object.values(recipes)
      .filter((r) => !ql || r.title.toLowerCase().includes(ql) || r.ingredients.some((i) => i.name.toLowerCase().includes(ql)))
      .filter((r) => filters.every((f) => r.tags.includes(f)))
      .filter((r) => !fav || r.favorite)
      .filter((r) => !fit || checkRecipe(r, rules).status === 'ok')
      .sort((a, z) => Number(z.favorite) - Number(a.favorite) || z.updatedAt - a.updatedAt || a.title.localeCompare(z.title, 'de'));
  }, [recipes, q, filters, fav, fit, rules]);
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
          <IconButton testID="import-recipe" icon="logo-instagram" label="Rezept importieren (Instagram, Text, Screenshot)" bg={C.pink} color={C.ink} onPress={() => ui.open({ type: 'import' })} />
        </Row>
      </Row>
      <Field label="Suchen nach Name oder Zutat" placeholder="z. B. Skyr, Linsen, Crêpes" value={q} onChangeText={setQ} testID="recipe-search" returnKeyType="search" />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
        <Chip label="Favoriten" icon="heart-outline" selected={fav} onPress={() => setFav(!fav)} />
        <Chip testID="filter-fit" label="Passt zu meinem Profil" icon="shield-checkmark-outline" selected={fit} onPress={() => setFit(!fit)} />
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
  if (!r) return <Empty icon="restaurant-outline" title="Rezept nicht gefunden" text="Es wurde gelöscht oder noch nicht ausgewählt." />;
  const n = recipeNutrition(r);
  const scaled = scaleIngredients(r, servings);
  const totalProtein = n.perServing.protein * servings;
  const rules = rulesOf(store.profile);
  const chk = checkRecipe(r, rules);
  const confirmGluten = (ingId: string) =>
    store.upsertRecipe({ ...r, ingredients: r.ingredients.map((i) => (i.id === ingId ? { ...i, glutenFreeConfirmed: true } : i)) });
  return (
    <ScrollView contentContainerStyle={{ padding: S.lg, gap: S.lg, paddingBottom: 48, maxWidth: 860 }} testID="recipe-detail">
      {r.photoUri ? (
        <Image source={{ uri: r.photoUri }} style={{ width: '100%', aspectRatio: 16 / 9, borderRadius: R.lg }} accessibilityLabel={`Foto von ${r.title}`} />
      ) : (
        <View style={{ borderRadius: R.lg, backgroundColor: C.sandDeep, alignItems: 'center', justifyContent: 'center', paddingVertical: S.lg }}>
          <FoodThumb recipe={r} size={210} radius={105} />
        </View>
      )}
      <View style={{ gap: S.sm }}>
        <Text style={F.title} accessibilityRole="header">
          {r.title}
        </Text>
        <Row gap={6}>
          <Tag label={r.category} tone="sand" />
          {r.mealTypes.map((m) => (
            <Tag key={m} label={SLOT_LABEL[m]} tone="sand" />
          ))}
          {r.tags.map((t) => (
            <Tag key={t} label={t} />
          ))}
          {r.minutes ? <Tag label={`${r.minutes} Min.`} tone="sand" /> : null}
        </Row>
      </View>
      <Row>
        <Button testID="recipe-fav" icon={r.favorite ? 'heart' : 'heart-outline'} label={r.favorite ? 'Favorit' : 'Merken'} kind={r.favorite ? 'accent' : 'soft'} small onPress={() => (isFamilyRecipe ? upsertFam({ ...r, favorite: !r.favorite }) : store.toggleFavorite(r.id))} />
        {!isFamilyRecipe && <Button testID="recipe-edit" icon="create-outline" label="Bearbeiten" kind="soft" small onPress={() => ui.open({ type: 'editor', recipeId: r.id })} />}
        {!r.isIdea && r.ingredients.length > 0 && <Button testID="recipe-adapt" icon="people-outline" label={fam.active ? 'Für Personen anpassen' : 'Anpassen'} kind="soft" small onPress={() => ui.open({ type: 'adapt', recipeId: r.id })} />}
        {fam.active && !isFamilyRecipe && fam.can('editRecipes') && <Button icon="share-social-outline" label="Mit Familie teilen" kind="ghost" small onPress={() => { upsertFam({ ...r, id: `${r.id}_f`, familyId: fam.family?.id }); ui.showToast('In Familienrezepten gespeichert'); }} />}
        <Button testID="recipe-share" icon="share-outline" label="Teilen" kind="soft" small onPress={() => shareText(r.title, recipeShareText(r, servings, store.profile))} />
        <Button testID="recipe-duplicate" icon="copy-outline" label="Duplizieren" kind="ghost" small onPress={() => { const nid = store.duplicateRecipe(r.id); if (nid) { ui.showToast('Kopie angelegt'); ui.open({ type: 'editor', recipeId: nid }); } }} />
        {!r.isIdea && r.ingredients.length > 0 && <Button icon="flame-outline" label="Als Meal Prep planen" kind="ghost" small onPress={() => ui.open({ type: 'batch', recipeId: r.id })} />}
      </Row>
      <SuitabilityCard recipe={r} />
      {isFamilyRecipe && <Notice icon="people-outline" text="Gemeinsames Familienrezept – Änderungen sehen alle Familienmitglieder." />}
      {r.isIdea && (
        <Notice tone="pink" icon="bulb-outline" text="Rezeptidee aus einem Link. Füge die Caption ein oder ergänze Zutaten und Schritte, damit das Rezept geplant werden kann.">
          <Button label="Jetzt ergänzen" small kind="accent" onPress={() => ui.open({ type: 'editor', recipeId: r.id })} />
        </Notice>
      )}
      {r.importInfo && (
        <Notice icon="logo-instagram" text={`Aus Instagram übernommen: ${r.importInfo.taken.join(', ') || '–'}${r.importInfo.missing.length ? `. Nicht in der Quelle: ${r.importInfo.missing.join(', ')}` : ''}.`} />
      )}
      <Card testID="nutrition-card">
        <Row style={{ justifyContent: 'space-between' }}>
          <Text style={F.h2}>Nährwerte</Text>
          <Stepper testID="detail-servings" label="Portionen" value={servings} onChange={setServings} step={1} min={1} format={(v) => `${fmtNum(v, 1)} Port.`} />
        </Row>
        <Row gap={S.lg} style={{ alignItems: 'flex-start' }}>
          <View style={{ flex: 1, minWidth: 140 }}>
            <Text style={F.small}>Pro Portion</Text>
            <Text style={[F.title, F.num]} testID="protein-per-serving">
              {n.provisional ? '≈ ' : ''}
              {fmtNum(n.perServing.protein)} g
            </Text>
            <Text style={F.small}>Protein · {fmtNum(n.perServing.kcal)} kcal</Text>
            <Text style={[F.tiny, F.num]} testID="macros-per-serving">
              Fett {fmtNum(n.perServing.fat)} g · KH {fmtNum(n.perServing.carbs)} g · Ballaststoffe {fmtNum(n.perServing.fiber)} g
            </Text>
          </View>
          <View style={{ flex: 1, minWidth: 140 }}>
            <Text style={F.small}>Für {fmtNum(servings, 1)} Portionen</Text>
            <Text style={[F.title, F.num, { color: C.navy }]} testID="protein-total">
              {n.provisional ? '≈ ' : ''}
              {fmtNum(totalProtein)} g
            </Text>
            <Text style={F.small}>Protein · {fmtNum(n.perServing.kcal * servings)} kcal</Text>
            <Text style={[F.tiny, F.num]}>
              Gemüse {fmtNum(n.perServing.veg * servings)} g · Obst {fmtNum(n.perServing.fruit * servings)} g
            </Text>
          </View>
        </Row>
        <Text style={F.tiny}>
          {n.manualProtein
            ? 'Proteinwert pro Portion manuell festgelegt.'
            : `Berechnet: Summe aller Zutaten ÷ ${r.servings} Rezeptportionen. ${n.estimated ? 'Enthält Schätzwerte (EL, TL, Stück). ' : ''}`}
          Gemüse {fmtNum(n.perServing.veg)} g · Obst {fmtNum(n.perServing.fruit)} g pro Portion (Kartoffeln zählen nicht als Gemüse). Alle Werte sind Schätzungen.
          {n.unknown.length && !n.provisional ? ' Einzelne Werte unbekannt – Summen sind Mindestwerte.' : ''}
        </Text>
        {n.provisional && <Notice tone="warn" icon="help-circle-outline" text={`Vorläufig – fehlende Werte: ${n.missing.map((m) => `${m.name} (${m.reason})`).join(', ') || 'keine Zutaten erfasst'}`} />}
      </Card>
      {!r.isIdea && (
        <Card testID="recipe-check">
          <SectionTitle title="Passt das zu mir?" sub="Gluten, Histamin, Schwein und gesperrte Zutaten – nach deinem Profil" />
          <StatusBadge status={chk.status} />
          {chk.issues.map((iss) => {
            const ing = r.ingredients.find((x) => x.name.trim() === iss.ingredient);
            return (
              <View key={iss.text} style={{ gap: 6 }}>
                <Row gap={6} style={{ alignItems: 'flex-start' }}>
                  <Ionicons name={iss.level === 'block' ? 'close-circle-outline' : iss.level === 'review' ? 'help-circle-outline' : 'information-circle-outline'} size={18} color={C.ink} />
                  <Text style={[F.small, { color: C.ink, flex: 1 }]}>{iss.text}</Text>
                </Row>
                <Row gap={6} style={{ paddingLeft: 24 }}>
                  {iss.rule === 'gluten' && iss.level === 'review' && ing && glutenOf(ing) === 'check' && (
                    <Button testID={`confirm-gf-${ing.id}`} label="Glutenfrei-Kennzeichnung bestätigen" small kind="soft" onPress={() => confirmGluten(ing.id)} />
                  )}
                  {iss.rule === 'histamine' && iss.key && iss.level !== 'block' && (
                    <>
                      <Button label="Ist für mich verträglich" small kind="soft" onPress={() => store.setTolerance(iss.key!, 'ok')} />
                      <Button label="Unverträglich" small kind="ghost" onPress={() => store.setTolerance(iss.key!, 'no')} />
                    </>
                  )}
                </Row>
              </View>
            );
          })}
          <Text style={F.small}>
            <Text style={{ fontFamily: FONT[700], color: C.navy }}>Allergene: </Text>
            {allergenText(chk.allergens)}
          </Text>
          <Text style={F.small}>
            <Text style={{ fontFamily: FONT[700], color: C.navy }}>Lagerung: </Text>
            {storageText(r, store.profile)}
          </Text>
          {chk.notes.map((x) => (
            <Text key={x} style={F.tiny}>
              • {x}
            </Text>
          ))}
          {rules.celiac && <Text style={F.tiny}>• {CELIAC_NOTE}</Text>}
          {chk.status !== 'ok' && <Text style={F.tiny}>Austauschzutaten im Editor werden beim Speichern erneut geprüft und berechnet.</Text>}
        </Card>
      )}
      <Card>
        <SectionTitle title="Zutaten" sub={`für ${fmtNum(servings, 1)} Portionen`} />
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
      {r.steps.length > 0 && (
        <Card>
          <SectionTitle title="Zubereitung" />
          {r.steps.map((s, i) => (
            <Row key={i} style={{ alignItems: 'flex-start' }} gap={S.md}>
              <View style={{ width: 30, height: 30, borderRadius: 15, backgroundColor: C.coast, alignItems: 'center', justifyContent: 'center' }}>
                <Text style={[F.small, { fontFamily: FONT[800], color: C.navy }]}>{i + 1}</Text>
              </View>
              <Text style={[F.body, { flex: 1 }]}>{s}</Text>
            </Row>
          ))}
        </Card>
      )}
      {r.sourceUrl && (
        <Pressable accessibilityRole="link" onPress={() => Linking.openURL(r.sourceUrl!)} style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
          <Ionicons name="link-outline" size={18} color={C.navy} />
          <Text style={[F.small, { color: C.navy, textDecorationLine: 'underline', flex: 1 }]} numberOfLines={1}>
            Quelle: {r.sourceUrl}
          </Text>
        </Pressable>
      )}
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
