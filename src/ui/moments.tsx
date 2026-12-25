/**
 * Genussmomente: bildorientierte Inspirationssammlung im Reiter „Rezepte“ sowie die gemeinsamen
 * Bausteine für Rezeptmenge (Original/doppelt), Nährwerte pro 100 g und „Anrichten & Präsentieren“.
 */
import { Ionicons } from '@expo/vector-icons';
import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { classifyRecipe, confirmedLabels } from '../domain/classify';
import { MOMENT_TYPES, Moments, OCCASIONS, customId, customMoments, hasMoment, inMoments, momentLabel } from '../domain/moments';
import { NUTR_LABEL, Nutr } from '../domain/nutrition';
import { allPhotos } from '../domain/photos';
import { BatchFactor, FACTOR_LABEL, batchNutrition } from '../domain/quantity';
import { Recipe } from '../domain/types';
import { fmtNum } from '../domain/units';
import { Chip, Empty, IconButton, Row } from './components';
import { FoodThumb } from './FoodThumb';
import { useLayout } from './hooks';
import { DietLabels } from './recipeParts';
import { PhotoChain, RecipePhoto } from './RecipePhoto';
import { C, F, FONT, R, S } from './theme';
import { useUi } from './uiStore';

const TILE_R = 22;

/** Kompakte Auswahl „Originalmenge · Doppelte Menge“ (Salate, Dips, Snackplatten). */
export function BatchToggle({ value, onChange, testID = 'batch-factor' }: { value: BatchFactor; onChange: (f: BatchFactor) => void; testID?: string }) {
  return (
    <View testID={testID} accessibilityRole="radiogroup" accessibilityLabel="Rezeptmenge" style={{ flexDirection: 'row', gap: 4, alignSelf: 'stretch', maxWidth: 420 }}>
      {([1, 2] as BatchFactor[]).map((f) => (
        <Pressable
          key={f}
          testID={`${testID}-${f}`}
          accessibilityRole="radio"
          aria-checked={value === f}
          onPress={() => onChange(f)}
          style={({ pressed }) => [{ flex: 1, minHeight: 44, paddingHorizontal: 8, borderRadius: R.pill, alignItems: 'center', justifyContent: 'center', backgroundColor: value === f ? C.coast : 'transparent' }, pressed && { opacity: 0.75 }]}
        >
          <Text numberOfLines={1} style={[F.body, { fontSize: 16, fontFamily: value === f ? FONT[700] : FONT[500], color: value === f ? C.navy : C.muted }]}>{FACTOR_LABEL[f]}</Text>
        </Pressable>
      ))}
    </View>
  );
}

const KEYS: (keyof Nutr)[] = ['kcal', 'protein', 'fat', 'carbs', 'fiber'];
const unitOf = (k: keyof Nutr) => (k === 'kcal' ? 'kcal' : 'g');

/** Nährwerte ohne angenommene Portion: pro 100 g und für die gesamte Rezeptmenge. */
export function BatchNutritionCard({ recipe, factor, testID = 'batch-nutrition' }: { recipe: Recipe; factor: BatchFactor; testID?: string }) {
  const n = useMemo(() => batchNutrition(recipe, factor), [recipe, factor]);
  if (!recipe.ingredients.length) return null;
  const cell = (label: string, v: Nutr | undefined, sub: string, id: string) => (
    <View style={{ flex: 1, minWidth: 230, gap: 6 }} testID={`${testID}-${id}`}>
      <Text style={[F.small, { fontFamily: FONT[700], color: C.navy }]}>{label}</Text>
      <Text style={F.tiny}>{sub}</Text>
      {v ? (
        KEYS.map((k) => (
          <Row key={k} style={{ justifyContent: 'space-between', flexWrap: 'nowrap' }}>
            <Text style={F.small}>{NUTR_LABEL[k]}</Text>
            <Text style={[F.small, F.num, { color: C.navy, fontFamily: FONT[600] }]}>
              {n.complete ? '' : 'ca. '}
              {fmtNum(v[k], k === 'kcal' ? 0 : 1)} {unitOf(k)}
            </Text>
          </Row>
        ))
      ) : (
        <Text style={F.small}>Nicht berechenbar – bei mindestens einer Zutat fehlt Menge oder Gewicht.</Text>
      )}
    </View>
  );
  return (
    <View testID={testID} style={{ backgroundColor: C.card, borderRadius: R.lg, padding: S.lg, gap: S.md }}>
      <Text style={F.h3}>Nährwerte</Text>
      <Row gap={S.lg} style={{ alignItems: 'flex-start' }}>
        {cell('Pro 100 g', n.per100, 'unabhängig von der Portionsgröße', 'per100')}
        {cell(factor === 2 ? 'Doppelte Rezeptmenge' : 'Gesamte Rezeptmenge', n.total, n.grams > 0 ? `${n.complete ? '' : 'mind. '}${fmtNum(n.grams)} g` : 'Gewicht unbekannt', 'total')}
      </Row>
      <Text style={F.tiny}>Für deine Ziele zählt nur die Menge, die du im Wochenplan als eigene Verzehrmenge einträgst.</Text>
    </View>
  );
}

/** „Anrichten & Präsentieren“ in der Detailansicht. */
export function PresentationCard({ recipe }: { recipe: Recipe }) {
  const p = recipe.presentation;
  if (!p || (!p.text?.trim() && !p.photos?.length)) return null;
  return (
    <View testID="detail-presentation" style={{ backgroundColor: C.card, borderRadius: R.lg, padding: S.lg, gap: S.md }}>
      <Row gap={8} style={{ flexWrap: 'nowrap' }}>
        <Ionicons name="color-palette-outline" size={20} color={C.navy} />
        <Text style={F.h3}>Anrichten & Präsentieren</Text>
      </Row>
      {!!p.photos?.length && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10 }}>
          {p.photos.map((u, i) => (
            <RecipePhoto key={u} uri={u} testID={`presentation-photo-${i}`} label={`Präsentation ${i + 1}`} style={{ width: 180, height: 180, borderRadius: TILE_R, backgroundColor: C.sandDeep }} fallback={<View style={{ width: 180, height: 180, borderRadius: TILE_R, backgroundColor: C.sandDeep }} />} />
          ))}
        </ScrollView>
      )}
      {!!p.text?.trim() && <Text style={[F.body, { lineHeight: 24 }]}>{p.text.trim()}</Text>}
    </View>
  );
}

/** Dezente Kennzeichnung der Anlässe und Rezeptarten (Detailansicht). */
export function MomentTags({ recipe }: { recipe: Recipe }) {
  if (!inMoments(recipe)) return null;
  const ids = [...recipe.moments!.occasions, ...recipe.moments!.types];
  return (
    <Row gap={6} testID="detail-moments" style={{ alignItems: 'center' }}>
      <Ionicons name="sparkles-outline" size={16} color={C.navy} />
      <Text style={[F.small, { color: C.muted }]}>{ids.map(momentLabel).join(' · ')}</Text>
    </Row>
  );
}

/** Mehrfachauswahl der Anlässe und Rezeptarten inkl. eigener Kategorien (Editor und Import). */
export function MomentPicker({ value, onChange, all, suggested, testID = 'moments-picker' }: { value: Moments; onChange: (m: Moments) => void; all: Recipe[]; suggested?: Moments; testID?: string }) {
  const custom = useMemo(() => customMoments(all), [all]);
  const [adding, setAdding] = useState<'occasions' | 'types' | undefined>();
  const [text, setText] = useState('');
  const toggle = (key: 'occasions' | 'types', id: string) => onChange({ ...value, [key]: value[key].includes(id) ? value[key].filter((x) => x !== id) : [...value[key], id] });
  const group = (key: 'occasions' | 'types', title: string, base: { id: string; label: string }[]) => {
    const extra = [...new Set([...custom[key], ...value[key].filter((x) => x.startsWith('c:'))])];
    return (
      <View style={{ gap: 6 }}>
        <Text style={[F.small, { fontFamily: FONT[600], color: C.navy }]}>{title}</Text>
        <Row gap={6}>
          {[...base.map((b) => b.id), ...extra].map((id) => (
            <Chip key={id} testID={`moment-${id}`} label={`${momentLabel(id)}${suggested && (suggested.occasions.includes(id) || suggested.types.includes(id)) ? ' ✦' : ''}`} selected={value[key].includes(id)} onPress={() => toggle(key, id)} />
          ))}
          <Chip testID={`moment-add-${key}`} icon="add" label={key === 'occasions' ? 'Eigener Anlass' : 'Eigene Rezeptart'} onPress={() => { setAdding(key); setText(''); }} />
        </Row>
        {adding === key && (
          <Row gap={6} style={{ flexWrap: 'nowrap' }}>
            <TextInput
              testID={`moment-new-${key}`}
              value={text}
              onChangeText={setText}
              autoFocus
              placeholder={key === 'occasions' ? 'z. B. Jubiläum' : 'z. B. Bowls'}
              placeholderTextColor={C.placeholder}
              accessibilityLabel={key === 'occasions' ? 'Eigener Anlass' : 'Eigene Rezeptart'}
              onSubmitEditing={() => {
                if (text.trim()) onChange({ ...value, [key]: [...new Set([...value[key], customId(text)])] });
                setAdding(undefined);
              }}
              style={{ flex: 1, minHeight: 44, borderRadius: R.pill, borderWidth: 1.5, borderColor: C.line, backgroundColor: C.white, paddingHorizontal: 16, color: C.navy, fontFamily: FONT[500], fontSize: 16 }}
            />
            <IconButton
              testID={`moment-new-${key}-ok`}
              icon="checkmark"
              label="Hinzufügen"
              bg={C.navy}
              color={C.white}
              onPress={() => {
                if (text.trim()) onChange({ ...value, [key]: [...new Set([...value[key], customId(text)])] });
                setAdding(undefined);
              }}
            />
          </Row>
        )}
      </View>
    );
  };
  return (
    <View style={{ gap: S.md }} testID={testID}>
      {group('occasions', 'Anlässe', OCCASIONS)}
      {group('types', 'Rezeptarten', MOMENT_TYPES)}
    </View>
  );
}

/** Bildkachel: abgerundetes Foto, darunter ein kurzer Name. */
function Tile({ recipe, label, size, onPress, testID, sub }: { recipe: Recipe; label: string; size: number; onPress: () => void; testID: string; sub?: React.ReactNode }) {
  const uris = allPhotos(recipe);
  return (
    <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={({ pressed }) => [{ width: size, gap: 10 }, pressed && { opacity: 0.88 }]}>
      <View style={{ width: size, height: size * 0.8, borderRadius: TILE_R, overflow: 'hidden', backgroundColor: C.sandDeep, alignItems: 'center', justifyContent: 'center' }}>
        <PhotoChain uris={uris} style={{ width: '100%', height: '100%' }} label={label} fallback={<FoodThumb recipe={{ ...recipe, photoUri: undefined, photoCandidates: undefined }} size={Math.round(size * 0.62)} radius={Math.round(size * 0.31)} />} />
        {recipe.isIdea && (
          <View style={{ position: 'absolute', left: 10, top: 10, backgroundColor: 'rgba(255,255,255,0.92)', borderRadius: R.pill, paddingHorizontal: 9, paddingVertical: 3 }}>
            <Text style={{ fontFamily: FONT[700], fontSize: 11, color: C.navy }}>Inspiration</Text>
          </View>
        )}
      </View>
      <Text style={[F.h3, { fontFamily: FONT[600], fontSize: 19, lineHeight: 24 }]} numberOfLines={2}>
        {label}
      </Text>
      {sub}
    </Pressable>
  );
}

/** Rezeptkarte in den Genussmomenten: Foto im Mittelpunkt, kurzer Name, dezente Ernährungs-Icons. */
function MomentCard({ r, size }: { r: Recipe; size: number }) {
  const ui = useUi();
  const labels = useMemo(() => (r.isIdea ? [] : confirmedLabels(classifyRecipe(r))), [r]);
  return <Tile recipe={r} label={r.title} size={size} testID={`moment-recipe-${r.id}`} onPress={() => ui.push({ name: 'recipe', id: r.id })} sub={labels.length ? <DietLabels cats={labels} small testID={`moment-labels-${r.id}`} /> : undefined} />;
}

/** Rubrik „Genussmomente“ im Reiter „Rezepte“. */
export function MomentsView({ recipes, width }: { recipes: Recipe[]; width: number }) {
  const ui = useUi();
  const { tablet } = useLayout();
  const sel = useUi((s) => s.recipeQuery.moment);
  const setQuery = useUi((s) => s.setRecipeQuery);
  const list = useMemo(() => recipes.filter(inMoments).sort((a, z) => Number(z.favorite) - Number(a.favorite) || z.updatedAt - a.updatedAt), [recipes]);
  const custom = useMemo(() => customMoments(list), [list]);
  const cats = useMemo(() => {
    const ids = [...OCCASIONS.map((o) => o.id), ...custom.occasions, ...MOMENT_TYPES.map((t) => t.id), ...custom.types];
    return ids
      .map((id) => {
        const rs = list.filter((r) => hasMoment(r, id));
        // Titelbild der Kachel: das erste Rezept mit Foto, sonst der Prepmeup-Platzhalter
        return { id, rs, cover: rs.find((r) => allPhotos(r).length) ?? rs[0] };
      })
      .filter((c) => c.rs.length > 0);
  }, [list, custom]);
  const cols = !tablet ? 2 : width >= 880 ? 4 : 3;
  const gap = tablet ? S.lg : S.md + 4;
  const size = Math.max(120, Math.floor((width - gap * (cols - 1)) / cols));
  const grid = <T,>(items: T[], render: (x: T) => React.ReactNode, key: (x: T) => string, testID: string) => (
    <View testID={testID} {...{ dataSet: { cols: String(cols) } }} style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: gap, rowGap: S.lg }}>
      {items.map((x) => (
        <React.Fragment key={key(x)}>{render(x)}</React.Fragment>
      ))}
    </View>
  );
  const shown = sel ? list.filter((r) => hasMoment(r, sel)) : list;
  return (
    <View style={{ gap: S.lg }} testID="moments-view">
      <View style={{ gap: 6 }}>
        <Text style={F.eyebrow}>Prepmeup · Inspiration</Text>
        <Text style={[F.title, { fontSize: 34, lineHeight: 40 }]} accessibilityRole="header">
          Genussmomente
        </Text>
        <Text style={[F.body, { color: C.muted }]}>Besondere Anlässe. Liebevolle Details. Gemeinsam genießen.</Text>
      </View>
      {list.length === 0 ? (
        <Empty
          icon="sparkles-outline"
          title="Deine Inspirationssammlung"
          text="Ordne Rezepte beim Anlegen, Bearbeiten oder Importieren Anlässen wie Mädelsabend, Weihnachten oder Grillabend zu – sie erscheinen dann hier und bleiben in deinem Rezeptbuch."
          action={<Chip testID="moments-new" icon="add" label="Genussmoment anlegen" onPress={() => ui.open({ type: 'editor', moments: true })} />}
        />
      ) : (
        <>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }} testID="moments-filter">
            <Chip testID="moments-all" label="Alle" selected={!sel} onPress={() => setQuery({ moment: undefined })} />
            {cats.map((c) => (
              <Chip key={c.id} testID={`moments-filter-${c.id}`} label={momentLabel(c.id)} selected={sel === c.id} onPress={() => setQuery({ moment: sel === c.id ? undefined : c.id })} />
            ))}
            <Chip testID="moments-new" icon="add" label="Neu" onPress={() => ui.open({ type: 'editor', moments: true })} />
          </ScrollView>
          {!sel && grid(cats, (c) => <Tile recipe={c.cover} label={momentLabel(c.id)} size={size} testID={`moment-tile-${c.id}`} onPress={() => setQuery({ moment: c.id })} />, (c) => c.id, 'moments-tiles')}
          <Text style={F.h2} testID="moments-title">
            {sel ? momentLabel(sel) : 'Alle Genussmomente'}
          </Text>
          {grid(shown, (r) => <MomentCard r={r} size={size} />, (r) => r.id, 'moments-grid')}
        </>
      )}
    </View>
  );
}
