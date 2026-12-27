/**
 * Genussmomente: bildorientierte Inspirationssammlung im Reiter „Rezepte“ sowie die gemeinsamen
 * Bausteine für Rezeptmenge (Original/doppelt), Nährwerte pro 100 g und „Anrichten & Präsentieren“.
 */
import { Ionicons } from '@expo/vector-icons';
import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { classifyRecipe, confirmedLabels } from '../domain/classify';
import { MOMENT_TYPES, Moments, OCCASIONS, customId, customMoments, momentIcon, momentLabel } from '../domain/moments';
import { babyshowerWarning, fitsMoment, isMoment, momentsOf } from '../domain/momentFit';
import { MAIN_OCCASIONS, MAIN_TYPES, MORE_OCCASIONS, momentLine, seasonalRecipes } from '../domain/recipeFilter';
import { addRecipeToEvent, eventPortions, upcomingEvents } from '../domain/events';
import { fmtDate, parseYmd, ymd } from '../domain/dates';
import { checkRecipe } from '../domain/rules';
import { useStore } from '../store/store';
import { useRules } from './people';
import { CatTile, RecipeTile, TileGrid } from './recipeOverview';
import { NUTR_LABEL, Nutr } from '../domain/nutrition';
import { allPhotos } from '../domain/photos';
import { BatchFactor, FACTOR_LABEL, batchNutrition, isBatch } from '../domain/quantity';
import { Recipe } from '../domain/types';
import { fmtNum } from '../domain/units';
import { Button, Chip, Empty, IconButton, Row, Sheet } from './components';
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

/** Dezente Kennzeichnung der Anlässe und Rezeptarten (Detailansicht); automatische Vorschläge sind als solche erkennbar. */
export function MomentTags({ recipe }: { recipe: Recipe }) {
  const m = momentsOf(recipe);
  const ids = [...m.occasions, ...m.types];
  if (!ids.length) return null;
  const own = ids.filter((id) => !m.auto.has(id));
  const auto = ids.filter((id) => m.auto.has(id));
  const warn = babyshowerWarning(recipe);
  return (
    <View style={{ gap: 4 }}>
      <Row gap={6} testID="detail-moments" style={{ alignItems: 'center' }}>
        <Ionicons name="sparkles-outline" size={16} color={C.navy} />
        <Text style={[F.small, { color: C.muted, flexShrink: 1 }]}>
          {own.map(momentLabel).join(' · ')}
          {auto.length ? `${own.length ? ' · ' : ''}passt zu ${auto.map(momentLabel).join(', ')}` : ''}
        </Text>
      </Row>
      {warn && (
        <Text testID="detail-moments-warn" style={[F.small, { color: C.warnInk }]}>
          {warn}
        </Text>
      )}
    </View>
  );
}

/** Mehrfachauswahl der Anlässe und Rezeptarten inkl. eigener Kategorien (Editor und Import). */
export function MomentPicker({ value, onChange, all, suggested, auto = [], testID = 'moments-picker' }: { value: Moments; onChange: (m: Moments) => void; all: Recipe[]; suggested?: Moments; auto?: string[]; testID?: string }) {
  const custom = useMemo(() => customMoments(all), [all]);
  const [adding, setAdding] = useState<'occasions' | 'types' | undefined>();
  const [text, setText] = useState('');
  const hidden = value.hidden ?? [];
  const isAuto = (key: 'occasions' | 'types', id: string) => auto.includes(id) && !value[key].includes(id);
  const on = (key: 'occasions' | 'types', id: string) => value[key].includes(id) || (auto.includes(id) && !hidden.includes(id));
  // automatische Vorschläge abwählen (hidden) oder wieder aufnehmen; eigene Auswahl wie gewohnt
  const toggle = (key: 'occasions' | 'types', id: string) => {
    if (value[key].includes(id)) return onChange({ ...value, [key]: value[key].filter((x) => x !== id), hidden: auto.includes(id) ? [...hidden, id] : hidden });
    if (auto.includes(id)) return onChange({ ...value, hidden: hidden.includes(id) ? hidden.filter((x) => x !== id) : [...hidden, id] });
    onChange({ ...value, [key]: [...value[key], id] });
  };
  const group = (key: 'occasions' | 'types', title: string, base: { id: string; label: string }[]) => {
    const extra = [...new Set([...custom[key], ...value[key].filter((x) => x.startsWith('c:'))])];
    return (
      <View style={{ gap: 6 }}>
        <Text style={[F.small, { fontFamily: FONT[600], color: C.navy }]}>{title}</Text>
        <Row gap={6}>
          {[...base.map((b) => b.id), ...extra].map((id) => (
            <Chip key={id} testID={`moment-${id}`} label={`${momentLabel(id)}${isAuto(key, id) || (suggested && (suggested.occasions.includes(id) || suggested.types.includes(id))) ? ' ✦' : ''}`} selected={on(key, id)} onPress={() => toggle(key, id)} />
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
      {auto.length > 0 && <Text style={[F.tiny, { color: C.muted }]}>✦ automatisch passend – zum Abwählen antippen</Text>}
      {group('occasions', 'Anlässe', OCCASIONS)}
      {group('types', 'Rezeptarten', MOMENT_TYPES)}
    </View>
  );
}

/** Rezept aus den Genussmomenten direkt einem geplanten Event hinzufügen – Zutaten landen in dessen Einkaufsliste. */
export function AddToEvent({ recipe }: { recipe: Recipe }) {
  const ui = useUi();
  const events = useStore((s) => s.events);
  const upsertEvent = useStore((s) => s.upsertEvent);
  const [open, setOpen] = useState(false);
  const list = useMemo(() => upcomingEvents(Object.values(events), ymd(new Date())), [events]);
  const inEvents = list.filter((e) => e.recipes.some((x) => x.recipeId === recipe.id));
  return (
    <>
      <Pressable testID="detail-add-event" accessibilityRole="button" onPress={() => setOpen(true)} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', minHeight: 36 }}>
        <Ionicons name="calendar-outline" size={16} color={C.navy} />
        <Text style={[F.small, { color: C.navy, fontFamily: FONT[600], textDecorationLine: 'underline' }]}>
          {inEvents.length ? `Für ${inEvents.map((e) => e.title).join(', ')} geplant` : 'Zu einem Event hinzufügen'}
        </Text>
      </Pressable>
      <Sheet visible={open} title="Zu einem Event hinzufügen" onClose={() => setOpen(false)} testID="event-pick-sheet">
        <View style={{ gap: S.sm }}>
          {list.length === 0 ? (
            <>
              <Text style={F.body}>Noch kein Event geplant.</Text>
              <Button testID="event-pick-new" icon="calendar-outline" label="Event planen" onPress={() => { setOpen(false); ui.push({ name: 'events' }); }} />
            </>
          ) : (
            list.map((e) => {
              const has = e.recipes.some((x) => x.recipeId === recipe.id);
              return (
                <Pressable
                  key={e.id}
                  testID={`event-pick-${e.id}`}
                  accessibilityRole="button"
                  disabled={has}
                  onPress={() => {
                    upsertEvent(addRecipeToEvent(e, recipe));
                    setOpen(false);
                    ui.showToast(`Zu „${e.title}“ hinzugefügt – Zutaten stehen in der Event-Einkaufsliste`);
                  }}
                  style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 56, paddingHorizontal: S.md, borderRadius: 16, backgroundColor: C.card }, pressed && { opacity: 0.8 }]}
                >
                  <Ionicons name={has ? 'checkmark-circle' : 'add-circle-outline'} size={22} color={C.navy} />
                  <View style={{ flex: 1 }}>
                    <Text style={[F.body, { fontFamily: FONT[600] }]}>{e.title}</Text>
                    <Text style={[F.tiny, { color: C.muted }]}>
                      {fmtDate(parseYmd(e.date))}
                       · {has ? 'schon dabei' : isBatch(recipe) ? 'Originalmenge' : `${eventPortions(e)} Portionen`}
                    </Text>
                  </View>
                </Pressable>
              );
            })
          )}
        </View>
      </Sheet>
    </>
  );
}

/**
 * Unterseite „Genussmomente“: Anlässe als 3×3-Raster (Alle … Weitere), Rezeptart über das Filter-Icon,
 * beides kombinierbar. Gezeigt werden alle passenden Rezepte der Sammlung – nicht nur ausdrücklich zugeordnete.
 */
export function MomentsView({ recipes, width, onBack }: { recipes: Recipe[]; width: number; onBack: () => void }) {
  const ui = useUi();
  const { tablet } = useLayout();
  const q = useUi((s) => s.recipeQuery);
  const setQuery = useUi((s) => s.setRecipeQuery);
  const rules = useRules();
  const [more, setMore] = useState(false);
  const [typeOpen, setTypeOpen] = useState(false);
  const list = useMemo(() => recipes.filter(isMoment).sort((a, z) => Number(z.favorite) - Number(a.favorite) || z.updatedAt - a.updatedAt), [recipes]);
  const custom = useMemo(() => customMoments(recipes), [recipes]);
  const count = (id: string) => list.filter((r) => fitsMoment(r, id)).length;
  const mTypes = q.mTypes ?? [];
  const occMore = [...MORE_OCCASIONS, ...custom.occasions];
  const typeIds = [...MAIN_TYPES, ...MOMENT_TYPES.map((t) => t.id).filter((id) => !MAIN_TYPES.includes(id)), ...custom.types];
  const shown = list.filter((r) => (!q.mOcc || fitsMoment(r, q.mOcc)) && (!mTypes.length || mTypes.some((t) => fitsMoment(r, t))));
  const season = useMemo(() => seasonalRecipes(list), [list]);
  const hero = season.recipes.find((r) => allPhotos(r).length) ?? list.find((r) => allPhotos(r).length);
  const filtered = !!(q.mOcc || mTypes.length);
  const cols = !tablet ? 2 : width >= 900 ? 4 : 3;
  const gap = tablet ? S.md + 2 : 12;
  const blocked = useMemo(() => new Set(list.filter((r) => r.ingredients.length && checkRecipe(r, rules).status === 'blocked').map((r) => r.id)), [list, rules]);
  const pickOcc = (id?: string) => setQuery({ mOcc: id && q.mOcc !== id ? id : undefined });
  const moreOn = more || occMore.includes(q.mOcc ?? '');
  const occTiles = [
    { id: 'all', label: 'Alle', icon: 'grid-outline', on: !q.mOcc, press: () => pickOcc(undefined) },
    ...MAIN_OCCASIONS.map((id) => ({ id, label: shortLabel(id), icon: momentIcon(id), on: q.mOcc === id, press: () => pickOcc(id) })),
    { id: 'more', label: moreOn ? 'Weniger' : 'Weitere', icon: moreOn ? 'chevron-up' : 'ellipsis-horizontal', on: false, press: () => setMore(!moreOn) },
  ];
  const ccols = tablet && width >= 900 ? 9 : 3;
  const card = (r: Recipe, prefix: string) => (
    <RecipeTile r={r} testID={`${prefix}-${r.id}`} favTestID={`fav-${prefix}-${r.id}`} sub={babyshowerWarning(r) ?? momentLine(r)} conflict={blocked.has(r.id)} onPress={() => ui.push({ name: 'recipe', id: r.id })} />
  );
  return (
    <View style={{ gap: S.md }} testID="moments-view">
      <Row style={{ justifyContent: 'space-between', alignItems: 'center', flexWrap: 'nowrap' }}>
        <Pressable testID="moments-back" accessibilityRole="button" accessibilityLabel="Zurück zu allen Rezepten" onPress={onBack} style={{ flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start', minHeight: 40 }}>
          <Ionicons name="chevron-back" size={20} color={C.navy} />
          <Text style={[F.small, { color: C.navy, fontFamily: FONT[600] }]}>Deine Rezepte</Text>
        </Pressable>
        <Row gap={8} style={{ flexWrap: 'nowrap' }}>
          <Pressable
            testID="moments-filter"
            accessibilityRole="button"
            accessibilityLabel={`Nach Rezeptart filtern${mTypes.length ? ` (${mTypes.length} aktiv)` : ''}`}
            onPress={() => setTypeOpen(true)}
            style={{ width: 48, height: 48, borderRadius: 16, backgroundColor: C.card, alignItems: 'center', justifyContent: 'center' }}
          >
            <Ionicons name="options-outline" size={22} color={C.navy} />
            {mTypes.length > 0 && (
              <View testID="moments-filter-count" style={{ position: 'absolute', right: 3, top: 3, minWidth: 18, height: 18, borderRadius: 9, backgroundColor: C.pink, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 }}>
                <Text style={{ fontFamily: FONT[700], fontSize: 11, color: C.ink }}>{mTypes.length}</Text>
              </View>
            )}
          </Pressable>
          <IconButton testID="moments-new" icon="add" label="Genussmoment anlegen" bg={C.navy} color={C.white} onPress={() => ui.open({ type: 'editor', moments: true })} />
        </Row>
      </Row>
      <View style={{ gap: 4 }}>
        <Text style={F.eyebrow}>Prepmeup · Inspiration</Text>
        <Row gap={8} style={{ flexWrap: 'nowrap', alignItems: 'center' }}>
          <Ionicons name="sparkles-outline" size={26} color={C.navy} />
          <Text style={[F.title, { fontSize: 32, lineHeight: 38, flexShrink: 1 }]} accessibilityRole="header">
            Genussmomente
          </Text>
        </Row>
      </View>
      <Text style={[F.body, { color: C.muted, marginTop: -4 }]}>Für die schönen Momente im Leben.</Text>
      <View accessibilityRole="tablist" accessibilityLabel="Anlässe" style={{ gap: 8 }}>
        <TileGrid
          testID="moments-occasions"
          items={occTiles}
          cols={ccols}
          gap={8}
          keyOf={(x) => x.id}
          render={(x) => <CatTile testID={x.id === 'all' ? 'moments-all' : x.id === 'more' ? 'moments-more' : `moment-tile-${x.id}`} icon={x.icon} label={x.label} selected={x.on} dim={x.id !== 'all' && x.id !== 'more' && count(x.id) === 0} onPress={x.press} />}
        />
        {moreOn && (
          <TileGrid
            testID="moments-occasions-more"
            items={occMore}
            cols={ccols}
            gap={8}
            keyOf={(id) => id}
            render={(id) => <CatTile testID={`moment-tile-${id}`} icon={momentIcon(id)} label={shortLabel(id)} selected={q.mOcc === id} dim={count(id) === 0} onPress={() => pickOcc(id)} />}
          />
        )}
      </View>
      {filtered && (
        <Row gap={6} testID="moments-active">
          {[...(q.mOcc ? [q.mOcc] : []), ...mTypes].map((id) => (
            <Pressable key={id} testID={`moments-active-${id}`} accessibilityRole="button" accessibilityLabel={`${momentLabel(id)} entfernen`} onPress={() => setQuery(id === q.mOcc ? { mOcc: undefined } : { mTypes: mTypes.filter((x) => x !== id) })} style={{ flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 34, paddingLeft: 12, paddingRight: 8, borderRadius: R.pill, backgroundColor: C.coast }}>
              <Text style={[F.small, { color: C.navy, fontFamily: FONT[600] }]}>{momentLabel(id)}</Text>
              <Ionicons name="close" size={15} color={C.navy} />
            </Pressable>
          ))}
          <Pressable testID="moments-reset" accessibilityRole="button" onPress={() => setQuery({ mOcc: undefined, mTypes: [] })} style={{ minHeight: 34, justifyContent: 'center', paddingHorizontal: 6 }}>
            <Text style={[F.small, { color: C.muted, textDecorationLine: 'underline' }]}>Zurücksetzen</Text>
          </Pressable>
        </Row>
      )}
      {hero && !filtered && (
        <Pressable testID="moments-hero" accessibilityRole="button" accessibilityLabel={hero.title} onPress={() => ui.push({ name: 'recipe', id: hero.id })} style={{ borderRadius: 24, overflow: 'hidden', aspectRatio: tablet ? 2.6 : 1.7, backgroundColor: C.sandDeep }}>
          <PhotoChain uris={allPhotos(hero)} style={{ width: '100%', height: '100%' }} label={hero.title} fallback={null} />
          <View style={{ position: 'absolute', left: 12, bottom: 12, right: 12, flexDirection: 'row' }}>
            <View style={{ backgroundColor: 'rgba(19,38,58,0.58)', borderRadius: R.pill, paddingHorizontal: 12, paddingVertical: 5, flexShrink: 1 }}>
              <Text style={{ color: C.white, fontFamily: FONT[600], fontSize: 14 }} numberOfLines={1}>
                {hero.title}
              </Text>
            </View>
          </View>
        </Pressable>
      )}
      {list.length === 0 ? (
        <Empty
          icon="sparkles-outline"
          title="Deine Inspirationssammlung"
          text="Desserts, Kuchen, Dips, Fingerfood und Salate aus deiner Sammlung erscheinen hier automatisch."
          action={<Chip testID="moments-new-empty" icon="add" label="Genussmoment anlegen" onPress={() => ui.open({ type: 'editor', moments: true })} />}
        />
      ) : (
        <>
          {!filtered && season.recipes.length > 0 && (
            <View style={{ gap: S.sm }} testID="moments-season">
              <Row gap={6} style={{ alignItems: 'center', marginTop: 4 }}>
                <Ionicons name="leaf-outline" size={18} color={C.navy} />
                <Text style={F.h3} accessibilityRole="header">
                  {season.title}
                </Text>
              </Row>
              <TileGrid testID="moments-season-grid" items={season.recipes.slice(0, cols)} cols={cols} gap={gap} keyOf={(r) => r.id} render={(r) => card(r, 'season-recipe')} />
            </View>
          )}
          <Row style={{ justifyContent: 'space-between', marginTop: 4 }}>
            <Text style={F.h3} testID="moments-title" accessibilityRole="header">
              {filtered ? [...(q.mOcc ? [q.mOcc] : []), ...mTypes].map((id) => momentLabel(id)).join(' · ') : 'Inspiration für dich'}
            </Text>
            <Text style={[F.small, { color: C.muted }]} testID="moments-count">
              {shown.length} {shown.length === 1 ? 'Rezept' : 'Rezepte'}
            </Text>
          </Row>
          {shown.length ? (
            <TileGrid testID="moments-grid" items={shown} cols={cols} gap={gap} keyOf={(r) => r.id} render={(r) => card(r, 'moment-recipe')} />
          ) : (
            <Text style={[F.small, { color: C.muted }]} testID="moments-none">
              Noch keine passenden Rezepte.
            </Text>
          )}
        </>
      )}
      <MomentTypeSheet visible={typeOpen} onClose={() => setTypeOpen(false)} ids={typeIds} value={mTypes} count={(ids) => list.filter((r) => (!q.mOcc || fitsMoment(r, q.mOcc)) && (!ids.length || ids.some((t) => fitsMoment(r, t)))).length} onApply={(v) => setQuery({ mTypes: v })} />
    </View>
  );
}

/** Filter-Blatt der Genussmomente: Rezeptart (Mehrfachauswahl), kombinierbar mit dem gewählten Anlass */
function MomentTypeSheet({ visible, onClose, ids, value, count, onApply }: { visible: boolean; onClose: () => void; ids: string[]; value: string[]; count: (ids: string[]) => number; onApply: (v: string[]) => void }) {
  const [d, setD] = useState<string[]>(value);
  const [ready, setReady] = useState(false);
  if (visible && !ready) {
    setD(value);
    setReady(true);
  }
  if (!visible && ready) setReady(false);
  const n = count(d);
  return (
    <Sheet
      visible={visible}
      title="Rezeptart"
      onClose={onClose}
      testID="moments-filter-sheet"
      footer={
        <Row style={{ flexWrap: 'nowrap' }}>
          <Button testID="moments-filter-reset" kind="ghost" label="Zurücksetzen" onPress={() => setD([])} />
          <View style={{ flex: 1 }}>
            <Button testID="moments-filter-apply" icon="checkmark" label={`${n} ${n === 1 ? 'Rezept' : 'Rezepte'} anzeigen`} onPress={() => { onApply(d); onClose(); }} />
          </View>
        </Row>
      }
    >
      <Row gap={6}>
        {ids.map((id) => (
          <Chip key={id} testID={`moments-type-${id}`} label={momentLabel(id)} selected={d.includes(id)} onPress={() => setD(d.includes(id) ? d.filter((x) => x !== id) : [...d, id])} />
        ))}
      </Row>
    </Sheet>
  );
}

/** kurze Beschriftungen für die kleinen Kacheln */
const SHORT: Record<string, string> = { dips: 'Dips', baking: 'Kuchen', drinks: 'Getränke', platter: 'Snackplatten', sweets: 'Süßes', breakfast: 'Frühstück', dinnerparty: 'Dinner', girls: 'Mädelsabend' };
const shortLabel = (id: string) => SHORT[id] ?? momentLabel(id);
