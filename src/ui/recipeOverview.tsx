/**
 * Reiter „Rezepte“ – persönliche Rezeptsammlung:
 *   1. „Prepmeup · Rezeptsammlung“, „Deine Rezepte“, Plus-Menü   2. Suche + Favoriten-Herz + Filter-Icon (mit Anzahl)
 *   3. Kategorien als kompaktes 3er-Raster (kein seitliches Scrollen)   4. aktive Filter als Labels mit ×
 *   5. Bildkacheln (Smartphone 2 Spalten, iPad 3–4)   „Genussmomente“ öffnet eine eigene Unterseite.
 */
import { Ionicons } from '@expo/vector-icons';
import React, { useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { classifyRecipe, confirmedLabels, dietOfTag } from '../domain/classify';
import { profileFit } from '../domain/fit';
import { OCCASIONS, customMoments, momentLabel } from '../domain/moments';
import { allPhotos } from '../domain/photos';
import { FILTER_GROUPS, FILTER_LABEL, FilterId, RECIPE_CATS, RecipeCat, SORT_LABEL, SortId, filterRecipes } from '../domain/recipeFilter';
import { checkRecipe } from '../domain/rules';
import { Recipe } from '../domain/types';
import { useStore } from '../store/store';
import { Button, Chip, Empty, Row, Sheet, Tag } from './components';
import { DropMenu, MenuItem } from './DropMenu';
import { FoodThumb } from './FoodThumb';
import { useLayout } from './hooks';
import { MomentsView } from './moments';
import { useAllRecipes, useRules } from './people';
import { DietIcons } from './recipeParts';
import { PhotoChain } from './RecipePhoto';
import { C, F, FONT, R, S } from './theme';
import { RecipeQuery, useUi } from './uiStore';

/**
 * Rezeptkachel: großzügiges Foto, Zeit, Favoriten-Herz, Name, bestätigte Ernährungs-Icons.
 * Ein konkreter Konflikt mit den eigenen Unverträglichkeiten bleibt als kleines Symbol sichtbar.
 */
export function RecipeTile({ r, onPress, testID, favTestID, sub, conflict }: { r: Recipe; onPress: () => void; testID: string; favTestID: string; sub?: string; conflict?: boolean }) {
  const toggleFavorite = useStore((s) => s.toggleFavorite);
  const labels = useMemo(() => (r.isIdea ? [] : confirmedLabels(classifyRecipe(r))), [r]);
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={`${r.title}${r.minutes ? `, ${r.minutes} Minuten` : ''}${labels.length ? `, ${labels.map((c) => c.label).join(', ')}` : ''}${r.favorite ? ', Favorit' : ''}${conflict ? ', passt nicht zu deinen Unverträglichkeiten' : ''}`}
      onPress={onPress}
      style={({ pressed }) => [{ backgroundColor: C.card, borderRadius: 22, overflow: 'hidden', flex: 1 }, pressed && { opacity: 0.9 }]}
    >
      <View style={{ width: '100%', aspectRatio: 1.1, backgroundColor: C.sandDeep, alignItems: 'center', justifyContent: 'center' }}>
        <PhotoChain uris={allPhotos(r)} testID={`card-photo-${r.id}`} style={{ width: '100%', height: '100%' }} fallback={<FoodThumb recipe={{ ...r, photoUri: undefined, photoCandidates: undefined }} size={96} radius={48} />} />
        {r.isIdea && (
          <View style={{ position: 'absolute', left: 10, top: 10, backgroundColor: 'rgba(255,255,255,0.92)', borderRadius: R.pill, paddingHorizontal: 9, paddingVertical: 3 }}>
            <Text style={{ fontFamily: FONT[700], fontSize: 11, color: C.navy }}>{r.ingredients.length || r.steps.length ? 'Idee' : 'Inspiration'}</Text>
          </View>
        )}
      </View>
      <View style={{ paddingHorizontal: 12, paddingTop: 8, paddingBottom: 12, gap: 4, flex: 1 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', minHeight: 32 }}>
          <Text style={[F.small, F.num, { flex: 1, color: C.muted }]} testID={`card-time-${r.id}`}>
            {r.minutes ? `${r.minutes} Min.` : ''}
          </Text>
          <Pressable
            testID={favTestID}
            accessibilityRole="button"
            accessibilityLabel={r.favorite ? 'Aus Favoriten entfernen' : 'Als Favorit markieren'}
            aria-pressed={r.favorite}
            onPress={() => toggleFavorite(r.id)}
            hitSlop={8}
            style={{ width: 36, height: 32, alignItems: 'flex-end', justifyContent: 'center' }}
          >
            <Ionicons name={r.favorite ? 'heart' : 'heart-outline'} size={21} color={r.favorite ? C.pinkDeep : C.pink} />
          </Pressable>
        </View>
        <Text style={{ fontFamily: FONT[600], fontSize: 17, lineHeight: 22, color: C.navy }} numberOfLines={2}>
          {r.title}
        </Text>
        {sub ? (
          <Text style={[F.tiny, { color: C.muted }]} numberOfLines={2} testID={`card-moments-${r.id}`}>
            {sub}
          </Text>
        ) : null}
        {(labels.length > 0 || conflict) && (
          <Row gap={6} style={{ marginTop: 4, alignItems: 'center' }}>
            {conflict && (
              <View testID={`card-conflict-${r.id}`} accessibilityLabel="Passt nicht zu deinen Unverträglichkeiten" style={{ flexDirection: 'row', alignItems: 'center', gap: 3 }}>
                <Ionicons name="alert-circle-outline" size={18} color={C.pinkDeep} />
              </View>
            )}
            <DietIcons cats={labels} testID={`card-labels-${r.id}`} />
          </Row>
        )}
        {(r.familyId || r.variantOf) && (
          <Row gap={4} style={{ marginTop: 2 }}>
            {r.familyId && <Tag label="Familie" tone="pink" />}
            {r.variantOf && <Tag label="Meine Variante" tone="pink" />}
          </Row>
        )}
      </View>
    </Pressable>
  );
}

/** Gleichmäßiges Raster mit festen Spalten (keine unterschiedlich breiten Kacheln) */
export function TileGrid<T>({ items, cols, gap, render, keyOf, testID }: { items: T[]; cols: number; gap: number; render: (x: T) => React.ReactNode; keyOf: (x: T) => string; testID: string }) {
  const rows: T[][] = [];
  for (let i = 0; i < items.length; i += cols) rows.push(items.slice(i, i + cols));
  return (
    <View testID={testID} {...{ dataSet: { cols: String(cols) } }} style={{ gap }}>
      {rows.map((row, i) => (
        <View key={i} style={{ flexDirection: 'row', gap }}>
          {row.map((x) => (
            <View key={keyOf(x)} style={{ flex: 1, minWidth: 0, alignSelf: 'stretch' }}>
              {render(x)}
            </View>
          ))}
          {Array.from({ length: cols - row.length }).map((_, j) => (
            <View key={`pad${j}`} style={{ flex: 1 }} />
          ))}
        </View>
      ))}
    </View>
  );
}

/** Kleine Kategoriekachel: Outline-Icon, kurze Beschriftung; gewählt dunkelblau mit weißer Schrift */
export function CatTile({ icon, label, selected, onPress, testID, dim }: { icon: string; label: string; selected?: boolean; onPress: () => void; testID: string; dim?: boolean }) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole="tab"
      aria-selected={!!selected}
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [{ flex: 1, minHeight: 62, borderRadius: 16, alignItems: 'center', justifyContent: 'center', gap: 3, paddingHorizontal: 4, paddingVertical: 7, backgroundColor: selected ? C.navy : C.card }, pressed && { opacity: 0.8 }]}
    >
      <Ionicons name={icon as React.ComponentProps<typeof Ionicons>['name']} size={21} color={selected ? C.white : C.navy} style={dim && !selected ? { opacity: 0.55 } : undefined} />
      <Text numberOfLines={2} style={{ fontFamily: selected ? FONT[700] : FONT[500], fontSize: 13.5, lineHeight: 17, color: selected ? C.white : C.navy, textAlign: 'center' }}>
        {label}
      </Text>
    </Pressable>
  );
}

/** Breite Kachel „Genussmomente“ unter dem Kategorienraster: Akzentfarbe dezent, Sparkles, Pfeil */
export function MomentsEntry({ onPress }: { onPress: () => void }) {
  return (
    <Pressable
      testID="cat-moments"
      accessibilityRole="button"
      accessibilityLabel="Genussmomente: Besondere Anlässe und schöne Food-Ideen"
      onPress={onPress}
      style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 76, borderRadius: 20, paddingHorizontal: 18, paddingVertical: 14, backgroundColor: C.pinkSoft }, pressed && { opacity: 0.85 }]}
    >
      <Ionicons name="sparkles-outline" size={26} color={C.navy} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={{ fontFamily: FONT[700], fontSize: 18, lineHeight: 23, color: C.navy }}>Genussmomente</Text>
        <Text style={[F.small, { color: C.navy, fontSize: 15, lineHeight: 20 }]}>Besondere Anlässe & schöne Food‑Ideen</Text>
      </View>
      <Ionicons name="chevron-forward" size={20} color={C.navy} />
    </Pressable>
  );
}

const activeCount = (q: RecipeQuery) => (q.filters?.length ?? 0) + (q.occ?.length ?? 0) + q.tags.length + (q.fit ? 1 : 0) + (q.sort && q.sort !== 'newest' ? 1 : 0);

/** Filtermenü als Blatt: Gruppen mit kleinen Auswahlfeldern, Mehrfachauswahl, Anzahl im Button */
function FilterSheet({ visible, onClose, recipes }: { visible: boolean; onClose: () => void; recipes: Recipe[] }) {
  const q = useUi((s) => s.recipeQuery);
  const setQuery = useUi((s) => s.setRecipeQuery);
  const tags = useStore((s) => s.tags);
  const rules = useRules();
  const [d, setD] = useState<Partial<Pick<RecipeQuery, 'filters' | 'occ' | 'tags' | 'fit' | 'sort'>>>({});
  const [ready, setReady] = useState(false);
  if (visible && !ready) {
    setD({ filters: q.filters ?? [], occ: q.occ ?? [], tags: q.tags, fit: q.fit, sort: q.sort ?? 'newest' });
    setReady(true);
  }
  if (!visible && ready) setReady(false);
  const occasions = useMemo(() => [...OCCASIONS.map((o) => o.id), ...customMoments(recipes).occasions], [recipes]);
  const ownTags = tags.filter((t) => !dietOfTag(t));
  const count = useMemo(
    () => filterRecipes(recipes, { q: q.q, cat: q.cat, fav: q.fav, filters: d.filters, moments: d.occ, tags: d.tags, fit: d.fit ? (r) => profileFit(r, rules).fit : undefined }).length,
    [recipes, q.q, q.cat, q.fav, d, rules],
  );
  const toggle = <K extends 'filters' | 'occ' | 'tags'>(k: K, v: string) => {
    const cur = (d[k] ?? []) as string[];
    setD({ ...d, [k]: cur.includes(v) ? cur.filter((x) => x !== v) : [...cur, v] });
  };
  const group = (title: string, children: React.ReactNode, testID?: string) => (
    <View style={{ gap: 8 }} testID={testID}>
      <Text style={[F.small, { fontFamily: FONT[700], color: C.navy }]}>{title}</Text>
      <Row gap={6}>{children}</Row>
    </View>
  );
  return (
    <Sheet
      visible={visible}
      title="Filter"
      onClose={onClose}
      testID="filter-sheet"
      footer={
        <Row style={{ flexWrap: 'nowrap' }}>
          <Button testID="filter-reset" kind="ghost" label="Zurücksetzen" onPress={() => setD({ filters: [], occ: [], tags: [], fit: false, sort: 'newest' })} />
          <View style={{ flex: 1 }}>
            <Button
              testID="filter-apply"
              icon="checkmark"
              label={`${count} ${count === 1 ? 'Rezept' : 'Rezepte'} anzeigen`}
              onPress={() => {
                setQuery({ filters: d.filters, occ: d.occ, tags: d.tags ?? [], fit: !!d.fit, sort: d.sort });
                onClose();
              }}
            />
          </View>
        </Row>
      }
    >
      <View style={{ gap: S.lg }}>
        {FILTER_GROUPS.map((g) =>
          group(
            g.title,
            g.ids.map((id) => <Chip key={id} testID={`filter-${id}`} label={FILTER_LABEL[id]} selected={!!d.filters?.includes(id)} onPress={() => toggle('filters', id)} />),
          ),
        )}
        {group(
          'Besondere Anlässe',
          occasions.map((id) => <Chip key={id} testID={`filter-occ-${id}`} label={momentLabel(id)} selected={!!d.occ?.includes(id)} onPress={() => toggle('occ', id)} />),
        )}
        {group('Weitere', [
          <Chip key="fit" testID="filter-fit" icon="shield-checkmark-outline" label="Passt zu meinem Profil" selected={!!d.fit} onPress={() => setD({ ...d, fit: !d.fit })} />,
          ...ownTags.map((t) => <Chip key={t} testID={`filter-tag-${t}`} label={t} selected={!!d.tags?.includes(t)} onPress={() => toggle('tags', t)} />),
        ])}
        {group(
          'Sortierung',
          (Object.keys(SORT_LABEL) as SortId[]).map((id) => <Chip key={id} testID={`sort-${id}`} label={SORT_LABEL[id]} selected={(d.sort ?? 'newest') === id} onPress={() => setD({ ...d, sort: id })} />),
        )}
        <Text style={[F.tiny, { color: C.muted }]}>
          Gefiltert wird nur nach bestätigten Angaben – unbekannte Nährwerte oder offene Verträglichkeiten zählen nicht als erfüllt. Deine persönlichen Verträglichkeitsregeln gelten unabhängig davon weiter.
        </Text>
      </View>
    </Sheet>
  );
}

/** Rezeptsammlung im Reiter „Rezepte“ */
export function RecipeList() {
  const recipesMap = useAllRecipes();
  const recipes = useMemo(() => Object.values(recipesMap), [recipesMap]);
  const ui = useUi();
  const { tablet } = useLayout();
  const q = useUi((s) => s.recipeQuery);
  const setQuery = useUi((s) => s.setRecipeQuery);
  const [width, setWidth] = useState(0);
  const [filterOpen, setFilterOpen] = useState(false);
  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const restored = useRef(false);
  const rules = useRules();
  const moments = q.view === 'moments';
  const cat: RecipeCat = RECIPE_CATS.some((c) => c.id === q.cat) ? q.cat! : 'all';
  const list = useMemo(
    () => filterRecipes(recipes, { q: q.q, cat, fav: q.fav, filters: q.filters, moments: q.occ, tags: q.tags, fit: q.fit ? (r) => profileFit(r, rules).fit : undefined, sort: q.sort }),
    [recipes, q, cat, rules],
  );
  const blocked = useMemo(() => new Set(list.filter((r) => r.ingredients.length && checkRecipe(r, rules).status === 'blocked').map((r) => r.id)), [list, rules]);
  const cols = !tablet ? 2 : width >= 900 ? 4 : 3;
  const catCols = tablet && width >= 900 ? 9 : 3;
  const n = activeCount(q);
  const restore = () => {
    if (restored.current) return;
    const y = useUi.getState().recipeScroll;
    if (y > 0 && list.length) {
      scrollRef.current?.scrollTo({ y, animated: false });
      restored.current = true;
    }
  };
  const top = () => scrollRef.current?.scrollTo({ y: 0, animated: false });
  const addItems: MenuItem[] = [
    { testID: 'add-own', icon: 'create-outline', label: 'Rezept selbst erstellen', onPress: () => ui.open({ type: 'editor' }) },
    { testID: 'import-recipe', icon: 'link-outline', label: 'Rezept über Link importieren', onPress: () => ui.open({ type: 'import', start: 'link' }) },
    { testID: 'import-instagram', icon: 'logo-instagram', label: 'Instagram-Rezept importieren', onPress: () => ui.open({ type: 'import', start: 'instagram' }) },
    { testID: 'import-bring-menu', icon: 'basket-outline', label: 'Bring!-Rezept importieren', onPress: () => ui.open({ type: 'import', start: 'bring' }) },
    { testID: 'import-shots-menu', icon: 'images-outline', label: 'Rezept aus Screenshots importieren', onPress: () => ui.open({ type: 'import', start: 'shots' }) },
    { testID: 'import-text-menu', icon: 'clipboard-outline', label: 'Aus Text erstellen', sub: 'ChatGPT, Notizen & mehr', accent: true, onPress: () => ui.open({ type: 'import', start: 'text' }) },
    { testID: 'add-generate', icon: 'sparkles-outline', label: 'Rezepte erzeugen lassen', onPress: () => ui.open({ type: 'generator' }) },
  ];
  // aktive Filter als entfernbare Labels
  const active: { key: string; label: string; remove: () => void }[] = [
    ...(q.fav ? [{ key: 'fav', label: 'Favoriten', remove: () => setQuery({ fav: false }) }] : []),
    ...(q.filters ?? []).map((f) => ({ key: f, label: FILTER_LABEL[f], remove: () => setQuery({ filters: q.filters!.filter((x) => x !== f) }) })),
    ...(q.occ ?? []).map((o) => ({ key: `occ-${o}`, label: momentLabel(o), remove: () => setQuery({ occ: q.occ!.filter((x) => x !== o) }) })),
    ...q.tags.map((t) => ({ key: `tag-${t}`, label: t, remove: () => setQuery({ tags: q.tags.filter((x) => x !== t) }) })),
    ...(q.fit ? [{ key: 'fit', label: 'Passt zu meinem Profil', remove: () => setQuery({ fit: false }) }] : []),
    ...(q.sort && q.sort !== 'newest' ? [{ key: 'sort', label: SORT_LABEL[q.sort], remove: () => setQuery({ sort: undefined }) }] : []),
  ];
  return (
    <ScrollView
      ref={scrollRef}
      testID="recipe-list"
      contentContainerStyle={{ padding: tablet ? S.xl : S.lg, gap: S.md, paddingBottom: 40, width: '100%', maxWidth: 1240, alignSelf: 'center' }}
      keyboardShouldPersistTaps="handled"
      scrollEventThrottle={64}
      onScroll={(e) => useUi.setState({ recipeScroll: e.nativeEvent.contentOffset.y })}
      onContentSizeChange={restore}
      onLayout={(e) => setWidth(e.nativeEvent.layout.width - 2 * (tablet ? S.xl : S.lg))}
    >
      {moments ? (
        <MomentsView recipes={recipes} width={width} onBack={() => { setQuery({ view: 'all' }); top(); }} />
      ) : (
        <>
          <Row style={{ justifyContent: 'space-between', alignItems: 'flex-end', flexWrap: 'nowrap' }}>
            <View style={{ gap: 2, flexShrink: 1 }}>
              <Text style={F.eyebrow}>Prepmeup · Rezeptsammlung</Text>
              <Text style={F.title} accessibilityRole="header">
                Deine Rezepte
              </Text>
            </View>
            <DropMenu testID="new-recipe" icon="add" bg={C.navy} color={C.white} label="Rezept hinzufügen: selbst erstellen oder importieren" items={addItems} />
          </Row>
          <Text style={[F.body, { color: C.muted, marginTop: -6 }]}>Deine Lieblingsgerichte an einem Ort.</Text>
          {/* Suche + Favoriten + Filter */}
          <Row gap={8} style={{ flexWrap: 'nowrap', alignItems: 'center' }}>
            <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 50, borderRadius: 18, backgroundColor: C.card, paddingHorizontal: 14 }}>
              <Ionicons name="search-outline" size={19} color={C.muted} accessibilityElementsHidden />
              <TextInput
                testID="recipe-search"
                value={q.q}
                onChangeText={(v) => setQuery({ q: v })}
                placeholder="Rezept suchen"
                placeholderTextColor={C.placeholder}
                accessibilityLabel="Suchen nach Name oder Zutat"
                returnKeyType="search"
                style={{ flex: 1, minHeight: 44, fontSize: 16, fontFamily: FONT[500], color: C.navy, outlineStyle: 'none' } as object}
              />
              {q.q ? (
                <Pressable testID="recipe-search-clear" accessibilityRole="button" accessibilityLabel="Suche löschen" onPress={() => setQuery({ q: '' })} hitSlop={8}>
                  <Ionicons name="close-circle" size={18} color={C.muted} />
                </Pressable>
              ) : null}
            </View>
            <Pressable
              testID="filter-fav"
              accessibilityRole="button"
              accessibilityLabel="Nur Favoriten"
              aria-pressed={q.fav}
              onPress={() => setQuery({ fav: !q.fav })}
              style={{ width: 50, height: 50, borderRadius: 16, backgroundColor: C.card, alignItems: 'center', justifyContent: 'center' }}
            >
              <Ionicons name={q.fav ? 'heart' : 'heart-outline'} size={22} color={q.fav ? C.pinkDeep : C.navy} />
            </Pressable>
            <Pressable
              testID="filter-open"
              accessibilityRole="button"
              accessibilityLabel={`Filter${n ? ` (${n} aktiv)` : ''}`}
              onPress={() => setFilterOpen(true)}
              style={{ width: 50, height: 50, borderRadius: 16, backgroundColor: C.card, alignItems: 'center', justifyContent: 'center' }}
            >
              <Ionicons name="options-outline" size={22} color={C.navy} />
              {n > 0 && (
                <View testID="filter-count" style={{ position: 'absolute', right: 4, top: 4, minWidth: 18, height: 18, borderRadius: 9, backgroundColor: C.pink, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 }}>
                  <Text style={{ fontFamily: FONT[700], fontSize: 11, color: C.ink }}>{n}</Text>
                </View>
              )}
            </Pressable>
          </Row>
          {/* Kategorien: symmetrisches 3×3-Raster */}
          <View accessibilityRole="tablist" accessibilityLabel="Kategorien">
            <TileGrid
              testID="recipe-cats"
              items={RECIPE_CATS}
              cols={catCols}
              gap={8}
              keyOf={(c) => c.id}
              render={(c) => <CatTile testID={`cat-${c.id}`} icon={c.icon} label={c.label} selected={cat === c.id} onPress={() => setQuery({ cat: c.id })} />}
            />
          </View>
          {/* Genussmomente: eigener Bereich, ganze Kachel anklickbar */}
          <MomentsEntry
            onPress={() => {
              setQuery({ view: 'moments' });
              top();
            }}
          />
          {active.length > 0 && (
            <Row gap={6} testID="active-filters">
              {active.map((a) => (
                <Pressable key={a.key} testID={`active-${a.key}`} accessibilityRole="button" accessibilityLabel={`Filter ${a.label} entfernen`} onPress={a.remove} style={{ flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 34, paddingLeft: 12, paddingRight: 8, borderRadius: R.pill, backgroundColor: C.coast }}>
                  <Text style={[F.small, { color: C.navy, fontFamily: FONT[600] }]}>{a.label}</Text>
                  <Ionicons name="close" size={15} color={C.navy} />
                </Pressable>
              ))}
              {active.length > 1 && (
                <Pressable testID="active-clear" accessibilityRole="button" onPress={() => setQuery({ fav: false, filters: [], occ: [], tags: [], fit: false, sort: undefined })} style={{ minHeight: 34, justifyContent: 'center', paddingHorizontal: 6 }}>
                  <Text style={[F.small, { color: C.muted, textDecorationLine: 'underline' }]}>Alle entfernen</Text>
                </Pressable>
              )}
            </Row>
          )}
          <Row style={{ justifyContent: 'space-between', marginTop: 4 }}>
            <Text style={F.h3} accessibilityRole="header">
              {cat === 'all' ? 'Deine Rezeptsammlung' : RECIPE_CATS.find((c) => c.id === cat)!.label}
            </Text>
            <Text style={[F.small, { color: C.muted }]} accessibilityLiveRegion="polite" testID="recipe-count">
              {list.length} {list.length === 1 ? 'Rezept' : 'Rezepte'}
            </Text>
          </Row>
          <TileGrid
            testID="recipe-grid"
            items={list}
            cols={cols}
            gap={tablet ? S.md + 2 : 12}
            keyOf={(r) => r.id}
            render={(r) => <RecipeTile r={r} testID={`recipe-${r.id}`} favTestID={`fav-${r.id}`} conflict={blocked.has(r.id)} onPress={() => ui.push({ name: 'recipe', id: r.id })} />}
          />
          {list.length === 0 && recipes.length > 0 && (
            <Empty icon="search-outline" title="Nichts gefunden" text="Ändere Suche, Kategorie oder Filter – oder lege ein neues Rezept an." />
          )}
          {recipes.length === 0 && (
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
          <FilterSheet visible={filterOpen} onClose={() => setFilterOpen(false)} recipes={recipes} />
        </>
      )}
    </ScrollView>
  );
}

