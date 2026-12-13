import { Ionicons } from '@expo/vector-icons';
import React, { useMemo, useState } from 'react';
import { Image, Linking, Pressable, ScrollView, Text, View } from 'react-native';
import { FOOD_BY_ID, NUTRITION_SOURCE } from '../../domain/foods';
import { ingredientNutrition, recipeNutrition, scaleIngredients } from '../../domain/nutrition';
import { recipeShareText } from '../../domain/shareText';
import { Recipe, SLOT_LABEL } from '../../domain/types';
import { fmtAmount, fmtNum } from '../../domain/units';
import { useStore } from '../../store/store';
import { Button, Card, Chip, Empty, Field, IconButton, Notice, Row, SectionTitle, Stepper, Tag } from '../components';
import { useLayout } from '../hooks';
import { C, F, R, S, shadow } from '../theme';
import { shareText, useUi } from '../uiStore';

function RecipeCard({ r, selected, onPress }: { r: Recipe; selected?: boolean; onPress: () => void }) {
  const n = recipeNutrition(r);
  const toggleFavorite = useStore((s) => s.toggleFavorite);
  return (
    <Pressable
      testID={`recipe-${r.id}`}
      accessibilityRole="button"
      accessibilityLabel={`${r.title}${r.isIdea ? ', Rezeptidee' : ''}, ${fmtNum(n.perServing.protein)} Gramm Protein pro Portion`}
      onPress={onPress}
      style={({ pressed }) => [
        { backgroundColor: C.card, borderRadius: R.lg, padding: S.md, flexDirection: 'row', gap: S.md, alignItems: 'center', borderWidth: 2, borderColor: selected ? C.navy : 'transparent' },
        shadow,
        pressed && { opacity: 0.85 },
      ]}
    >
      {r.photoUri ? (
        <Image source={{ uri: r.photoUri }} style={{ width: 64, height: 64, borderRadius: 16 }} />
      ) : (
        <View style={{ width: 64, height: 64, borderRadius: 16, backgroundColor: r.isIdea ? C.pinkSoft : C.coast, alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name={r.isIdea ? 'bulb-outline' : r.sourceUrl ? 'logo-instagram' : 'restaurant-outline'} size={26} color={r.isIdea ? C.pink : C.navy} />
        </View>
      )}
      <View style={{ flex: 1, gap: 3 }}>
        <Text style={F.h3} numberOfLines={2}>
          {r.title}
        </Text>
        <Text style={[F.small, F.num]} numberOfLines={1}>
          {r.isIdea ? 'Rezeptidee – noch ergänzen' : `${n.provisional ? 'ca. ' : ''}${fmtNum(n.perServing.protein)} g Protein · ${fmtNum(n.perServing.kcal)} kcal pro Portion`}
          {r.minutes ? ` · ${r.minutes} Min.` : ''}
        </Text>
        <Row gap={5}>
          {r.tags.slice(0, 3).map((t) => (
            <Tag key={t} label={t} />
          ))}
          {r.tags.length > 3 && <Tag label={`+${r.tags.length - 3}`} tone="sand" />}
        </Row>
      </View>
      <IconButton icon={r.favorite ? 'heart' : 'heart-outline'} label={r.favorite ? 'Aus Favoriten entfernen' : 'Als Favorit markieren'} color={r.favorite ? C.pink : C.navy} onPress={() => toggleFavorite(r.id)} />
    </Pressable>
  );
}

export function RecipeList() {
  const recipes = useStore((s) => s.recipes);
  const tags = useStore((s) => s.tags);
  const ui = useUi();
  const { tablet } = useLayout();
  const [q, setQ] = useState('');
  const [filters, setFilters] = useState<string[]>([]);
  const [fav, setFav] = useState(false);
  const list = useMemo(() => {
    const ql = q.trim().toLowerCase();
    return Object.values(recipes)
      .filter((r) => !ql || r.title.toLowerCase().includes(ql) || r.ingredients.some((i) => i.name.toLowerCase().includes(ql)))
      .filter((r) => filters.every((f) => r.tags.includes(f)))
      .filter((r) => !fav || r.favorite)
      .sort((a, z) => Number(z.favorite) - Number(a.favorite) || z.updatedAt - a.updatedAt || a.title.localeCompare(z.title, 'de'));
  }, [recipes, q, filters, fav]);
  const open = (id: string) => (tablet ? ui.selectRecipe(id) : ui.push({ name: 'recipe', id }));
  return (
    <ScrollView contentContainerStyle={{ padding: S.lg, gap: S.md, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
      <Row style={{ justifyContent: 'space-between' }}>
        <Text style={F.title} accessibilityRole="header">
          Rezepte
        </Text>
        <Row gap={6}>
          <IconButton testID="new-recipe" icon="add" label="Neues Rezept anlegen" bg={C.navy} color={C.white} onPress={() => ui.open({ type: 'editor' })} />
          <IconButton testID="import-recipe" icon="logo-instagram" label="Rezept aus Instagram importieren" bg={C.pink} color={C.white} onPress={() => ui.open({ type: 'import' })} />
        </Row>
      </Row>
      <Field label="Suchen nach Name oder Zutat" placeholder="z. B. Skyr, Linsen, Crêpes" value={q} onChangeText={setQ} testID="recipe-search" returnKeyType="search" />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
        <Chip label="Favoriten" icon="heart-outline" selected={fav} onPress={() => setFav(!fav)} />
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
      {list.length === 0 && <Empty icon="search-outline" title="Nichts gefunden" text="Ändere Suche oder Filter – oder lege ein neues Rezept an." />}
    </ScrollView>
  );
}

export function RecipeDetail({ id, initialServings }: { id: string; initialServings?: number }) {
  const r = useStore((s) => s.recipes[id]);
  const store = useStore();
  const ui = useUi();
  const [servings, setServings] = useState(initialServings ?? r?.servings ?? 1);
  const [confirmDelete, setConfirmDelete] = useState(false);
  if (!r) return <Empty icon="restaurant-outline" title="Rezept nicht gefunden" text="Es wurde gelöscht oder noch nicht ausgewählt." />;
  const n = recipeNutrition(r);
  const scaled = scaleIngredients(r, servings);
  const totalProtein = n.perServing.protein * servings;
  return (
    <ScrollView contentContainerStyle={{ padding: S.lg, gap: S.lg, paddingBottom: 48, maxWidth: 860 }} testID="recipe-detail">
      {r.photoUri && <Image source={{ uri: r.photoUri }} style={{ width: '100%', aspectRatio: 16 / 9, borderRadius: R.lg }} accessibilityLabel={`Foto von ${r.title}`} />}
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
        <Button testID="recipe-fav" icon={r.favorite ? 'heart' : 'heart-outline'} label={r.favorite ? 'Favorit' : 'Merken'} kind={r.favorite ? 'accent' : 'soft'} small onPress={() => store.toggleFavorite(r.id)} />
        <Button testID="recipe-edit" icon="create-outline" label="Bearbeiten" kind="soft" small onPress={() => ui.open({ type: 'editor', recipeId: r.id })} />
        <Button testID="recipe-share" icon="share-outline" label="Teilen" kind="soft" small onPress={() => shareText(r.title, recipeShareText(r, servings))} />
        <Button testID="recipe-duplicate" icon="copy-outline" label="Duplizieren" kind="ghost" small onPress={() => { const nid = store.duplicateRecipe(r.id); if (nid) { ui.showToast('Kopie angelegt'); ui.open({ type: 'editor', recipeId: nid }); } }} />
        {!r.isIdea && r.ingredients.length > 0 && <Button icon="flame-outline" label="Als Meal Prep planen" kind="ghost" small onPress={() => ui.open({ type: 'batch', recipeId: r.id })} />}
      </Row>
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
          </View>
          <View style={{ flex: 1, minWidth: 140 }}>
            <Text style={F.small}>Für {fmtNum(servings, 1)} Portionen</Text>
            <Text style={[F.title, F.num, { color: C.pink }]} testID="protein-total">
              {n.provisional ? '≈ ' : ''}
              {fmtNum(totalProtein)} g
            </Text>
            <Text style={F.small}>Protein · {fmtNum(n.perServing.kcal * servings)} kcal</Text>
          </View>
        </Row>
        <Text style={F.tiny}>
          {n.manualProtein
            ? 'Proteinwert pro Portion manuell festgelegt.'
            : `Berechnet: Summe aller Zutaten ÷ ${r.servings} Rezeptportionen. ${n.estimated ? 'Enthält Schätzwerte (EL, TL, Stück). ' : ''}`}
          Gemüse {fmtNum(n.perServing.veg)} g · Obst {fmtNum(n.perServing.fruit)} g pro Portion.
        </Text>
        {n.provisional && <Notice tone="warn" icon="help-circle-outline" text={`Vorläufig – fehlende Werte: ${n.missing.map((m) => `${m.name} (${m.reason})`).join(', ') || 'keine Zutaten erfasst'}`} />}
      </Card>
      <Card>
        <SectionTitle title="Zutaten" sub={`für ${fmtNum(servings, 1)} Portionen`} />
        {scaled.map((i) => {
          const ing = ingredientNutrition(i);
          return (
            <Row key={i.id} style={{ justifyContent: 'space-between', borderBottomWidth: 1, borderBottomColor: C.line, paddingBottom: 8 }}>
              <Text style={[F.body, F.num, { fontWeight: '700', minWidth: 90 }]}>{fmtAmount(i.amount, i.unit)}</Text>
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
                <Text style={[F.small, { fontWeight: '800', color: C.navy }]}>{i + 1}</Text>
              </View>
              <Text style={[F.body, { flex: 1 }]}>{s}</Text>
            </Row>
          ))}
        </Card>
      )}
      {r.sourceUrl && (
        <Pressable accessibilityRole="link" onPress={() => Linking.openURL(r.sourceUrl!)} style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
          <Ionicons name="link-outline" size={18} color={C.pink} />
          <Text style={[F.small, { color: C.pink, textDecorationLine: 'underline', flex: 1 }]} numberOfLines={1}>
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
