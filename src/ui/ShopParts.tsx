/**
 * Bausteine der Einkaufsliste: kompakte Artikelkachel (aufklappbar), Rezeptzuordnung,
 * Kaufhinweis und das Blatt „Artikel hinzufügen“.
 */
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import { DAY_SHORT } from '../domain/dates';
import { AISLES, FOOD_BY_ID, foodOfKey } from '../domain/foods';
import { dayLabel } from '../domain/freshness';
import { ItemPart, ItemUse, ShoppingItem, effectivePack, itemQtyText, useDayLabel } from '../domain/shopping';
import { guessAisle, suggestItems } from '../domain/shopItems';
import { PantryItem, ShopItem, Unit } from '../domain/types';
import { fmtNum, fmtQty } from '../domain/units';
import { useStore } from '../store/store';
import { Button, Chip, Field, IconButton, Row, Sheet, Tag } from './components';
import { C, F, FONT, R, S } from './theme';

/** warmer Ton für Kaufempfehlungen (Kontrast auf Karten ≥ 4,5 : 1) */
export const WARM = '#9C4F1C';

export const SHOP_UNITS: Unit[] = ['Stück', 'g', 'kg', 'ml', 'l', 'Packung', 'Päckchen', 'Dose', 'Glas', 'Becher'];
export const toNum = (s: string) => {
  const n = Number(s.trim().replace(',', '.'));
  return s.trim() && Number.isFinite(n) && n >= 0 ? n : undefined;
};

/** Optional gerundete Einkaufsmenge (Packungen) */
export function roundedText(it: ShoppingItem) {
  return it.lines
    .filter((l) => l.toBuy > 1e-6 && l.buy !== undefined && l.pack)
    .map((l) => `${l.packs} × ${fmtQty(l.pack!.amount, l.pack!.unit)}`)
    .join(' + ');
}
/** Gesamtmenge zum Kaufen (eigene Artikel ohne Menge: leer) */
export const totalText = (it: ShoppingItem) => {
  const t = itemQtyText(it, 'toBuy');
  return t || (it.uses.length ? 'Menge prüfen' : '');
};

const AISLE_ICON: Record<string, React.ComponentProps<typeof Ionicons>['name']> = {
  Haushalt: 'home-outline',
  'Drogerie & Hygiene': 'sparkles-outline',
  Tierbedarf: 'paw-outline',
  'Getränke & Pflanzendrinks': 'water-outline',
  Tiefkühl: 'snow-outline',
  Vorratsprodukte: 'file-tray-stacked-outline',
};

/** weicher Farbpunkt: Farbe des Lebensmittels, aufgehellt; eigene Artikel in zartem Blau */
const soften = (hex: string) => {
  const m = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!m) return hex;
  const n = parseInt(m[1], 16);
  const mix = (c: number) => Math.round(c + (255 - c) * 0.35);
  return `rgb(${mix(n >> 16)}, ${mix((n >> 8) & 255)}, ${mix(n & 255)})`;
};

export function ItemIcon({ it }: { it: ShoppingItem }) {
  const food = foodOfKey(it.key);
  const color = food?.color ? soften(food.color) : '#B8CBE0';
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      testID={food ? undefined : `aisle-icon-${AISLE_ICON[it.aisle] ?? 'pricetag-outline'}`}
      style={{ width: 30, height: 30, borderRadius: 15, backgroundColor: color }}
    />
  );
}

/** Je Verwendung eine Zeile: „Für Mo. · Nudelsalat (3)“ – der Rezeptname öffnet das Rezept */
export function UsesLine({ it, uses, openRecipe, full }: { it: ShoppingItem; uses: ItemUse[]; openRecipe: (id: string) => void; full?: boolean }) {
  if (!uses.length) return null;
  const MAX = 3;
  const shown = full ? uses : uses.slice(0, MAX);
  return (
    <View style={{ gap: 3 }} testID={`uses-${it.key}`}>
      {shown.map((u, i) => (
        <View key={`${u.day}-${u.title}-${i}`} style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 6 }}>
          <Text style={USE_TEXT} numberOfLines={full ? undefined : 1}>
            Für {u.day !== undefined ? `${useDayLabel(u)} · ` : ''}
            {u.recipeId ? (
              <Text testID={`use-${it.key}-${i}`} accessibilityRole="link" accessibilityLabel={`Rezept ${u.title} öffnen`} onPress={() => openRecipe(u.recipeId!)}>
                {u.title}
              </Text>
            ) : (
              u.title
            )}
            {u.text ? ` (${u.text})` : ''}
          </Text>
        </View>
      ))}
      {!full && uses.length > MAX && <Text style={[USE_TEXT, { color: C.muted }]}>+ {uses.length - MAX} weitere</Text>}
    </View>
  );
}

const USE_TEXT = { flex: 1, fontSize: 14, lineHeight: 19, fontFamily: FONT[400], color: C.muted } as const;

export function HintLine({ text, testID }: { text?: string; testID?: string }) {
  if (!text) return null;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 6 }} testID={testID}>
      <Ionicons name="time-outline" size={14} color={WARM} style={{ marginTop: 2 }} accessibilityElementsHidden />
      <Text style={{ flex: 1, fontSize: 14, lineHeight: 19, fontFamily: FONT[500], color: WARM }}>{text}</Text>
    </View>
  );
}

function Check({ testID, done, label, onPress, size = 26 }: { testID: string; done: boolean; label: string; onPress: () => void; size?: number }) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole="checkbox"
      aria-checked={done}
      accessibilityLabel={`${label} ${done ? 'abgehakt' : 'nicht abgehakt'}`}
      onPress={onPress}
      style={{ width: 40, height: 40, alignItems: 'center', justifyContent: 'center' }}
    >
      <View style={{ width: size, height: size, borderRadius: size / 2, borderWidth: 1.5, borderColor: done ? C.navy : C.line, backgroundColor: done ? C.navy : C.white, alignItems: 'center', justifyContent: 'center' }}>
        {done && <Ionicons name="checkmark" size={size * 0.62} color={C.white} />}
      </View>
    </Pressable>
  );
}

export interface PantryApi {
  items: PantryItem[];
  set: (p: PantryItem) => void;
  remove: (key: string) => void;
  family: boolean;
}

const inp = {
  width: 96,
  minHeight: 44,
  borderRadius: R.sm,
  borderWidth: 1.5,
  borderColor: C.line,
  backgroundColor: C.white,
  paddingHorizontal: 10,
  fontSize: 16,
  color: C.navy,
} as const;

/**
 * Kompakte Artikelkachel. Zugeklappt: Haken, Symbol, Name, Gesamtmenge, Rezeptzuordnung, Kaufhinweis.
 * Aufgeklappt: Bedarf/Vorrat/Kaufen, gerundete Menge, Teil-Einkäufe, Frischehinweise, eigene Artikel, Vorrat & Packung.
 */
export function ItemRow({
  it,
  part,
  isDone,
  onToggle,
  open,
  onOpen,
  covered,
  pantryApi,
  names,
  openRecipe,
  onEditManual,
  onDeleteManual,
  flat,
}: {
  it: ShoppingItem;
  /** Zeile in einer gemeinsamen Kategoriekarte (ohne eigene Kachel) */
  flat?: boolean;
  /** Ansicht „Nach Einkaufstag“: nur dieser Einkauf */
  part?: ItemPart;
  isDone: (parts: ItemPart[]) => boolean;
  onToggle?: (parts: ItemPart[]) => void;
  open: boolean;
  onOpen: () => void;
  covered?: boolean;
  pantryApi: PantryApi;
  names: Record<string, string>;
  openRecipe: (id: string) => void;
  onEditManual: (m: ShopItem) => void;
  onDeleteManual: (m: ShopItem) => void;
}) {
  const store = useStore();
  const pantry = pantryApi.items.find((p) => p.foodKey === it.key);
  const food = foodOfKey(it.key);
  const pack = effectivePack(it.key, food, store.packs);
  const onlyManual = !it.sources.length;
  const [have, setHave] = useState(pantry ? String(pantry.amount).replace('.', ',') : '');
  const [haveUnit, setHaveUnit] = useState<Unit>(pantry?.unit ?? ((it.lines[0]?.unit as Unit) === 'Stück' ? 'Stück' : (it.lines[0]?.unit as Unit) ?? 'g'));
  const [packAmt, setPackAmt] = useState(pack ? String(pack.amount) : '');
  const [packUnit, setPackUnit] = useState<Unit>(pack?.unit ?? 'g');
  const parts = part ? [part] : it.parts;
  const done = covered || isDone(parts);
  const split = it.parts.length > 1;
  // Ansicht nach Einkaufstag: nur die Verwendungen dieses Einkaufs
  const uses = useMemo(() => {
    if (!part || !split) return it.uses;
    const idx = it.parts.indexOf(part);
    const lo = idx <= 0 ? -Infinity : part.day;
    const hi = idx + 1 < it.parts.length ? it.parts[idx + 1].day : Infinity;
    // Meal Prep: nach Kochtag zuordnen; sonst nach Verzehrtag zwischen diesem und dem nächsten Einkauf
    return it.uses.filter((u) => (u.prepDay !== undefined ? !!part.prep?.includes(u.prepDay) : (u.day ?? -Infinity) >= lo && (u.day ?? -Infinity) < hi));
  }, [it, part, split]);
  const total = covered ? 'vorhanden' : part && split ? part.text : totalText(it);
  const hint = part ? (split || part.day !== it.parts[0]?.day ? undefined : it.hint) : it.hint;
  const rounded = covered || (part && split) ? '' : roundedText(it);
  const tid = part && split ? part.key : it.key;
  return (
    <View testID={`shop-${tid}`} style={flat ? { overflow: 'hidden' } : { backgroundColor: C.card, borderRadius: 18, borderWidth: 1, borderColor: C.line, overflow: 'hidden' }}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 6, paddingVertical: 12, paddingRight: S.md, paddingLeft: 6 }}>
        {onToggle ? (
          <Check testID={`check-${tid}`} done={done} label={it.name} onPress={() => onToggle(parts)} />
        ) : (
          <View style={{ width: 40, alignItems: 'center' }}>
            <Ionicons name="home-outline" size={20} color={C.navy} accessibilityLabel="Im Vorrat" />
          </View>
        )}
        <Pressable
          onPress={onOpen}
          testID={`open-${tid}`}
          accessibilityRole="button"
          aria-expanded={open}
          accessibilityLabel={`${it.name}: Details ${open ? 'zuklappen' : 'aufklappen'}`}
          style={{ flex: 1, gap: 4, minHeight: 40, justifyContent: 'center', paddingTop: 8 }}
        >
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
            <Text style={[{ flex: 1, fontSize: 18, lineHeight: 23, fontFamily: FONT[600], color: C.navy }, done && !covered && { textDecorationLine: 'line-through', color: C.muted }]} numberOfLines={2}>
              {it.name}
            </Text>
            {total ? (
              <Text style={[F.num, { fontSize: 17, lineHeight: 23, fontFamily: FONT[600], color: C.navy, flexShrink: 0, textAlign: 'right' }]} numberOfLines={1} testID={`buy-${tid}`}>
                {total}
              </Text>
            ) : null}
          </View>
          <UsesLine it={it} uses={uses} openRecipe={openRecipe} full={open} />
          {!covered && it.prepHint && (!part || part.prep?.length) ? (
            <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 6 }} testID={`prep-${tid}`}>
              <MaterialCommunityIcons name="pot-steam-outline" size={15} color={WARM} style={{ marginTop: 2 }} accessibilityElementsHidden />
              <Text style={{ flex: 1, fontSize: 14, lineHeight: 19, fontFamily: FONT[500], color: WARM }}>{it.prepHint}</Text>
            </View>
          ) : null}
          <HintLine text={covered ? undefined : hint} testID={`hint-${tid}`} />
        </Pressable>
        <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={18} color={C.muted} style={{ marginTop: 11 }} accessibilityElementsHidden />
      </View>
      {open && (
        <View style={{ paddingHorizontal: S.md, paddingVertical: S.sm, gap: S.sm, backgroundColor: C.sand, marginHorizontal: flat ? 8 : 0, marginBottom: flat ? 10 : 0, borderRadius: flat ? 14 : 0 }} testID={`details-${tid}`}>
          {!onlyManual &&
            it.lines.map((l) => (
              <Text key={l.unit} style={[F.tiny, F.num]}>
                Bedarf exakt {fmtQty(l.need, l.unit)} · Vorrat {fmtQty(l.have, l.unit)} · kaufen {fmtQty(l.toBuy, l.unit)}
                {l.leftover > 0.5 ? ` · Rest ≈ ${fmtQty(l.leftover, l.unit)}` : ''}
              </Text>
            ))}
          {rounded ? (
            <Text style={[F.tiny, F.num, { color: C.navy }]} testID={`rounded-${it.key}`}>
              Optional gerundet: {rounded}
            </Text>
          ) : null}
          {(it.amountMissing || it.fromOpenPack) && (
            <Row gap={6}>
              {it.amountMissing && <Tag label="Menge im Rezept unklar" tone="warn" />}
              {it.fromOpenPack && <Tag label="Angebrochene Packung" tone="pink" />}
            </Row>
          )}
          {split && onToggle && !part && (
            <View style={{ gap: 0 }} testID={`parts-${it.key}`}>
              {it.parts.map((p) => (
                <Row key={p.key} gap={4} style={{ alignItems: 'center' }}>
                  <Check testID={`check-${p.key}`} done={isDone([p])} label={`${it.name} ${dayLabel(p.day)}`} onPress={() => onToggle([p])} size={22} />
                  <Text style={[F.small, F.num, { color: C.navy }]}>
                    {dayLabel(p.day)}
                    {p.text ? ` · ${p.text}` : ''}
                    {p.main ? ' · Wocheneinkauf' : ' · Frischeinkauf'}
                  </Text>
                </Row>
              ))}
            </View>
          )}
          {it.notes.map((n) => (
            <Text key={n} style={[F.tiny, { color: C.ink }]}>
              {n}
            </Text>
          ))}
          {it.manual.map((m) => (
            <Row key={m.id} gap={4} style={{ alignItems: 'center' }} testID={`manual-${m.id}`}>
              <Ionicons name="create-outline" size={14} color={C.navy} accessibilityElementsHidden />
              <Text style={[F.small, { flex: 1, color: C.navy }]}>
                Eigener Artikel: {m.name}
                {m.amount !== undefined ? ` · ${fmtNum(m.amount, 2)} ${m.unit ?? ''}` : ''}
                {m.day !== undefined ? ` · ${DAY_SHORT[m.day]}.` : ''}
              </Text>
              <IconButton testID={`edit-item-${m.id}`} icon="pencil-outline" label={`${m.name} bearbeiten`} onPress={() => onEditManual(m)} />
              <IconButton testID={`del-item-${m.id}`} icon="trash-outline" label={`${m.name} löschen`} onPress={() => onDeleteManual(m)} />
            </Row>
          ))}
          {it.sources.length > 0 && (
            <View style={{ gap: 2 }} testID={`sources-${it.key}`}>
              <Text style={[F.small, { fontFamily: FONT[700], color: C.navy }]}>Herkunft</Text>
              {it.sources.map((src) => (
                <Text key={src.id} style={F.tiny}>
                  • {src.label}
                  {src.people.length ? ` – ${src.people.map((p) => names[p] ?? (p === 'me' ? 'Ich' : '')).filter(Boolean).join(', ')}` : ''}
                </Text>
              ))}
            </View>
          )}
          {!onlyManual && (
            <>
              <Text style={[F.small, { fontFamily: FONT[700], color: C.navy }]}>{pantryApi.family ? 'Familienvorrat' : 'Vorrat'}</Text>
              <Row>
                <TextInput testID={`have-${it.key}`} value={have} onChangeText={setHave} keyboardType="decimal-pad" placeholder="0" accessibilityLabel={`Vorrat ${it.name}`} style={inp} />
                {SHOP_UNITS.map((u) => (
                  <Chip key={u} label={u} selected={haveUnit === u} onPress={() => setHaveUnit(u)} />
                ))}
              </Row>
              <Row>
                <Chip label="Packung ist geöffnet" selected={!!pantry?.opened} onPress={() => pantryApi.set({ foodKey: it.key, name: it.name, amount: toNum(have) ?? pantry?.amount ?? 0, unit: haveUnit, opened: !pantry?.opened })} />
                <Button
                  testID={`save-have-${it.key}`}
                  label="Vorrat speichern"
                  small
                  onPress={() => {
                    const a = toNum(have);
                    if (a === undefined || a === 0) pantryApi.remove(it.key);
                    else pantryApi.set({ foodKey: it.key, name: it.name, amount: a, unit: haveUnit, opened: pantry?.opened ?? false });
                  }}
                />
              </Row>
              <Text style={[F.small, { fontFamily: FONT[700], color: C.navy }]}>Packungsgröße (optional)</Text>
              <Row>
                <TextInput value={packAmt} onChangeText={setPackAmt} keyboardType="decimal-pad" placeholder="z. B. 500" accessibilityLabel={`Packungsgröße ${it.name}`} style={inp} />
                {SHOP_UNITS.map((u) => (
                  <Chip key={u} label={u} selected={packUnit === u} onPress={() => setPackUnit(u)} />
                ))}
              </Row>
              <Row>
                <Button label="Packung speichern" small kind="soft" onPress={() => { const a = toNum(packAmt); store.setPack(it.key, a ? { amount: a, unit: packUnit } : null); }} />
                <Button label="Ohne Packungsgröße" small kind="ghost" onPress={() => { setPackAmt(''); store.setPack(it.key, null); }} />
              </Row>
            </>
          )}
        </View>
      )}
    </View>
  );
}

/** Blatt „Artikel hinzufügen / bearbeiten“: Name (Pflicht), Menge, Einheit, Kategorie (automatisch), Wunsch-Einkaufstag. */
export function AddItemSheet({
  visible,
  initial,
  startName,
  previous,
  onSave,
  onClose,
}: {
  visible: boolean;
  initial?: ShopItem;
  /** neuer Artikel mit vorausgefülltem Namen (aus der Schnelleingabe) */
  startName?: string;
  previous: string[];
  onSave: (v: Pick<ShopItem, 'name' | 'amount' | 'unit' | 'aisle' | 'day'>) => void;
  onClose: () => void;
}) {
  const [name, setName] = useState('');
  const [amount, setAmount] = useState('');
  const [unit, setUnit] = useState<Unit>('Stück');
  const [aisle, setAisle] = useState<string>('Sonstiges');
  const [aisleTouched, setAisleTouched] = useState(false);
  const [day, setDay] = useState<number | undefined>();
  useEffect(() => {
    if (!visible) return;
    setName(initial?.name ?? startName ?? '');
    setAmount(initial?.amount !== undefined ? String(initial.amount).replace('.', ',') : '');
    setUnit(initial?.unit ?? 'Stück');
    setAisle(initial?.aisle ?? (startName ? guessAisle(startName) : 'Sonstiges'));
    setAisleTouched(!!initial);
    setDay(initial?.day);
  }, [visible, initial]); // eslint-disable-line react-hooks/exhaustive-deps
  const suggestions = useMemo(() => (initial ? [] : suggestItems(name, previous).filter((s) => s.toLowerCase() !== name.trim().toLowerCase())), [name, previous, initial]);
  const changeName = (v: string) => {
    setName(v);
    if (!aisleTouched) setAisle(guessAisle(v));
  };
  const save = () => {
    if (!name.trim()) return;
    const a = toNum(amount);
    onSave({ name: name.trim(), amount: a && a > 0 ? a : undefined, unit: a && a > 0 ? unit : undefined, aisle, day });
  };
  return (
    <Sheet
      visible={visible}
      title={initial ? 'Artikel bearbeiten' : 'Artikel hinzufügen'}
      onClose={onClose}
      testID="item-sheet"
      footer={<Button testID="item-save" icon={initial ? 'checkmark' : 'add'} label={initial ? 'Speichern' : 'Hinzufügen'} disabled={!name.trim()} onPress={save} />}
    >
      <View style={{ gap: S.md }}>
        <Field label="Artikel" value={name} onChangeText={changeName} placeholder="z. B. Klopapier" testID="item-name" autoFocus returnKeyType="done" onSubmitEditing={save} />
        {suggestions.length > 0 && (
          <Row gap={6} testID="item-suggestions">
            {suggestions.map((s, i) => (
              <Chip key={s} testID={`item-sugg-${i}`} label={s} onPress={() => changeName(s)} />
            ))}
          </Row>
        )}
        <View style={{ gap: 6 }}>
          <Text style={[F.small, { color: C.navy, fontFamily: FONT[600] }]}>Menge (optional)</Text>
          <Row>
            <TextInput testID="item-amount" value={amount} onChangeText={setAmount} keyboardType="decimal-pad" placeholder="z. B. 2" accessibilityLabel="Menge" placeholderTextColor={C.placeholder} style={inp} />
            {SHOP_UNITS.map((u) => (
              <Chip key={u} label={u} selected={unit === u} onPress={() => setUnit(u)} />
            ))}
          </Row>
        </View>
        <View style={{ gap: 6 }} testID="item-aisles">
          <Text style={[F.small, { color: C.navy, fontFamily: FONT[600] }]}>Kategorie</Text>
          <Row gap={6}>
            {AISLES.map((a) => (
              <Chip key={a} label={a} selected={aisle === a} onPress={() => { setAisle(a); setAisleTouched(true); }} />
            ))}
          </Row>
        </View>
        <View style={{ gap: 6 }}>
          <Text style={[F.small, { color: C.navy, fontFamily: FONT[600] }]}>Einkaufstag (optional)</Text>
          <Row gap={6}>
            <Chip label="Wocheneinkauf" selected={day === undefined} onPress={() => setDay(undefined)} />
            {DAY_SHORT.map((d, i) => (
              <Chip key={d} testID={`item-day-${i}`} label={d} selected={day === i} onPress={() => setDay(i)} />
            ))}
          </Row>
        </View>
      </View>
    </Sheet>
  );
}
