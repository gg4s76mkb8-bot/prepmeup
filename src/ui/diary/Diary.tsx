/**
 * Ernährungstagebuch im Tab „Heute“: Protein-Karte, Energie, „Essen eintragen“ / „Barcode scannen“,
 * Mahlzeitenliste sowie ein Bottom-Sheet für Suche, Scan, Produktbestätigung, Produktformular und Menge.
 * Alles läuft in einem Sheet (wechselnder Inhalt) – iOS kann keine zwei Modals gleichzeitig zeigen.
 */
import { Ionicons } from '@expo/vector-icons';
import React, { useMemo, useRef, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { create } from 'zustand';
import { ymd } from '../../domain/dates';
import {
  AmountUnit,
  amountStep,
  BaseUnit,
  cleanBarcode,
  DIARY_KEYS,
  DIARY_LABEL,
  DIARY_UNIT,
  DiaryEntry,
  DiaryKey,
  DiaryNutr,
  daySum,
  entriesOn,
  convertAmount,
  fmtAmount,
  fmtEntryAmount,
  isLive,
  unitChoices,
  isCompleteProduct,
  manualFields,
  missingKeys,
  planDiaryId,
  Product,
  productEntry,
  productNutr,
  recentProducts,
  recipeBasis,
  recipeEntry,
  recipeUnit,
  scaleNutr,
  searchProducts,
  validBarcode,
  withAmount,
} from '../../domain/diary';
import { uid } from '../../domain/dates';
import { PlanEntry, Recipe, SLOT_LABEL, Slot } from '../../domain/types';
import { fmtNum } from '../../domain/units';
import { useFamily } from '../../store/family';
import { useStore } from '../../store/store';
import { Button, Chip, Field, IconName, Notice, Row, Sheet, Stepper } from '../components';
import { FoodThumb } from '../FoodThumb';
import { useAllRecipes } from '../people';
import { C, F, FONT, R, S } from '../theme';
import { useUi } from '../uiStore';
import { DayInsightsCard } from './DayInsightsCard';
import { MealPhotoFooter, MealPhotoPane, openMealPhoto, Thumb, useMealUi } from './MealPhoto';
import { lookupBarcode, searchOnline } from './off';
import { Scanner } from './Scanner';
import { SwipeRow } from './SwipeRow';

export type DiaryMeal = { e: PlanEntry; family: boolean; r?: Recipe; eaten: boolean };

const SLOTS: Slot[] = ['breakfast', 'lunch', 'dinner', 'snack'];
const SLOT_ICON: Record<Slot, IconName> = { breakfast: 'cafe-outline', lunch: 'restaurant-outline', dinner: 'moon-outline', snack: 'nutrition-outline' };
const card = { backgroundColor: C.card, borderRadius: R.lg, borderWidth: 1, borderColor: C.line } as const;

export const slotByTime = (d = new Date()): Slot => {
  const m = d.getHours() * 60 + d.getMinutes();
  return m < 630 ? 'breakfast' : m < 870 ? 'lunch' : m < 1050 ? 'snack' : 'dinner';
};

type Mode = 'add' | 'scan' | 'found' | 'product' | 'amount' | 'slot' | 'photo';
interface DiaryUi {
  mode?: Mode;
  slot: Slot;
  date: string;
  /** Produkt in Bestätigung/Bearbeitung/Mengenauswahl */
  product?: Product;
  /** Datenbanktreffer vor Korrekturen (für „manuell korrigiert“) */
  base?: Product;
  recipeId?: string;
  amount?: number;
  plan?: DiaryEntry['plan'];
  editId?: string;
  note?: string;
  /** Fotoanalyse: Woche und geplante Mahlzeiten von heute (Erkennung „Ist das die geplante Mahlzeit?“) */
  week?: string;
  meals?: DiaryMeal[];
  /** Zeitpunkt des Schließens – Tipps direkt danach (Doppeltipp) öffnen nichts Neues */
  closedAt: number;
  /** Aufruf aus der Tagebuchliste (Schutz vor dem zweiten Tipp eines Doppeltipps) */
  fromList?: boolean;
  open: (p: Partial<Omit<DiaryUi, 'open' | 'close' | 'closedAt'>> & { mode: Mode }) => void;
  close: () => void;
}
export const useDiaryUi = create<DiaryUi>((set) => ({
  slot: 'breakfast',
  date: ymd(new Date()),
  closedAt: 0,
  open: (p) => set((st) => (p.fromList && !st.mode && Date.now() - st.closedAt < 450 ? {} : { product: undefined, base: undefined, recipeId: undefined, amount: undefined, plan: undefined, editId: undefined, note: undefined, week: undefined, meals: undefined, ...p, date: p.date ?? ymd(new Date()), fromList: undefined })),
  close: () => set({ mode: undefined, closedAt: Date.now() }),
}));

/** Gramm mit einer Nachkommastelle (13,5 g), kcal ganzzahlig */
const g1 = (v: number) => fmtNum(v, 1);
const fmtK = (k: DiaryKey, v: number) => (k === 'kcal' ? `${Math.round(v).toLocaleString('de-DE')} kcal` : `${g1(v)} g`);

// ───────────────────────── Übersicht ─────────────────────────

export function DiarySection({ meals, week, proteinGoal, kcalGoal }: { meals: DiaryMeal[]; week: string; proteinGoal: number; kcalGoal?: number }) {
  const diary = useStore((s) => s.diary);
  const open = useDiaryUi((s) => s.open);
  const today = ymd(new Date());
  const entries = useMemo(() => entriesOn(diary, today), [diary, today]);
  const sum = daySum(entries);
  const p = sum.total.protein;
  const pInc = sum.incomplete.includes('protein');
  const kInc = sum.incomplete.includes('kcal');
  const left = Math.max(0, proteinGoal - p);
  const pct = proteinGoal ? Math.min(1, p / proteinGoal) : 0;
  return (
    <View style={{ gap: S.md }} testID="diary">
      <View testID="diary-protein" style={{ backgroundColor: C.navy, borderRadius: R.lg, padding: S.lg, gap: 8 }} accessible accessibilityLabel={`Protein: ${g1(p)} von ${g1(proteinGoal)} Gramm erfasst${left ? `, noch ${g1(left)} Gramm` : ', Tagesziel erreicht'}`}>
        <Text style={[F.h2, { color: C.white, fontSize: 24 }]}>Protein</Text>
        <Text style={[F.body, F.num, { color: C.white, fontSize: 19 }]} testID="diary-protein-value">
          {pInc && p ? 'mind. ' : ''}
          {g1(p)} von {g1(proteinGoal)} g
        </Text>
        <View style={{ height: 12, borderRadius: 6, backgroundColor: 'rgba(255,255,255,0.22)', overflow: 'hidden', marginVertical: 4 }}>
          <View style={{ width: `${pct * 100}%`, height: '100%', borderRadius: 6, backgroundColor: C.pink }} />
        </View>
        <Text style={[F.body, F.num, { color: C.white }]} testID="diary-protein-left">
          {left > 0 ? `Noch ${g1(left)} g` : 'Tagesziel erreicht'}
        </Text>
        {pInc && entries.length > 0 && <Text style={[F.tiny, { color: '#D5DEE8' }]}>Nicht alle Einträge haben Proteinwerte – Summe unvollständig.</Text>}
      </View>

      <View testID="diary-energy" style={[card, { flexDirection: 'row', alignItems: 'center', paddingVertical: S.md, paddingHorizontal: S.lg, gap: S.md, borderColor: C.navy, borderWidth: 1.5 }]}>
        <Ionicons name="flame-outline" size={30} color={C.navy} />
        <View style={{ width: 1.5, alignSelf: 'stretch', backgroundColor: C.navy, opacity: 0.6 }} />
        <View style={{ flex: 1 }}>
          <Text style={[F.h3, { fontFamily: FONT[700] }]}>Energie</Text>
          <Text style={[F.body, F.num]} testID="diary-energy-value">
            {kInc && sum.total.kcal ? 'mind. ' : ''}
            {Math.round(sum.total.kcal).toLocaleString('de-DE')} kcal erfasst
            {kcalGoal ? ` · noch ${Math.max(0, Math.round(kcalGoal - sum.total.kcal)).toLocaleString('de-DE')} kcal` : ''}
          </Text>
        </View>
      </View>

      <Pressable
        testID="diary-photo"
        accessibilityRole="button"
        accessibilityLabel="Essen fotografieren – Mahlzeit per Foto erfassen"
        onPress={() => openMealPhoto(slotByTime(), { week, meals })}
        style={({ pressed }) => [{ minHeight: 60, borderRadius: R.lg, backgroundColor: C.navy, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 10, paddingHorizontal: 14 }, pressed && { opacity: 0.85 }]}
      >
        <Ionicons name="camera-outline" size={24} color={C.white} />
        <Text style={{ fontFamily: FONT[700], fontSize: 17, color: C.white }} numberOfLines={1}>
          Essen fotografieren
        </Text>
      </Pressable>
      <Row gap={S.md} style={{ flexWrap: 'nowrap' }}>
        <Pressable
          testID="diary-add"
          accessibilityRole="button"
          accessibilityLabel="Essen oder Getränk eintragen"
          onPress={() => open({ mode: 'add', slot: slotByTime(), week, meals })}
          style={({ pressed }) => [{ flex: 1.15, minHeight: 60, borderRadius: R.lg, backgroundColor: C.pink, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 6, paddingHorizontal: 10 }, pressed && { opacity: 0.85 }]}
        >
          <Ionicons name="add" size={22} color={C.ink} />
          <Text style={{ fontFamily: FONT[700], fontSize: 17, color: C.ink }} numberOfLines={1}>
            Essen eintragen
          </Text>
        </Pressable>
        <Pressable
          testID="diary-scan"
          accessibilityRole="button"
          accessibilityLabel="Barcode scannen"
          onPress={() => open({ mode: 'scan', slot: slotByTime() })}
          style={({ pressed }) => [{ flex: 1, minHeight: 60, borderRadius: R.lg, borderWidth: 1.5, borderColor: C.navy, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 8, paddingHorizontal: 10 }, pressed && { opacity: 0.8 }]}
        >
          <Ionicons name="barcode-outline" size={24} color={C.navy} />
          <Text style={{ fontFamily: FONT[700], fontSize: 16, color: C.navy }} numberOfLines={2}>
            Barcode scannen
          </Text>
        </Pressable>
      </Row>

      <DayInsightsCard entries={entries} meals={meals} week={week} />
      <Text style={F.h2} accessibilityRole="header">
        Ernährungstagebuch
      </Text>
      <View style={{ gap: S.sm }} testID="diary-list">
        {SLOTS.map((slot) => (
          <SlotRow key={slot} slot={slot} entries={entries.filter((e) => e.slot === slot)} meals={meals.filter((m) => m.e.slot === slot)} week={week} />
        ))}
      </View>
    </View>
  );
}

/** Löschen mit „Rückgängig“: nur der Tagebucheintrag – Rezept, Wochenplan, Einkaufsliste und Produktkatalog bleiben */
export function useDeleteDiary() {
  const ui = useUi();
  const famPatch = useFamily((s) => s.patchEntry);
  const patchEntry = useStore((s) => s.patchEntry);
  const markPlan = (plan: DiaryEntry['plan'], eaten: boolean) => markPlanEaten(plan, eaten, famPatch, patchEntry);
  return (id: string) => {
    const before = useStore.getState().removeDiary(id);
    if (!before) return;
    markPlan(before.plan, false);
    ui.showToast('Eintrag gelöscht', {
      label: 'Rückgängig',
      run: () => {
        useStore.getState().restoreDiary(before);
        markPlan(before.plan, true);
      },
    });
  };
}

/** „Gegessen“-Markierung am Planeintrag mitführen (nur Verzehr, der Planeintrag selbst bleibt) */
export function markPlanEaten(plan: DiaryEntry['plan'], eaten: boolean, famPatch: ReturnType<typeof useFamily.getState>['patchEntry'], patchEntry: ReturnType<typeof useStore.getState>['patchEntry']) {
  if (!plan) return;
  if (plan.family) {
    const fam = useFamily.getState();
    const e = fam.weeks[plan.week]?.entries.find((x) => x.id === plan.entryId);
    const me = fam.myMemberId;
    if (e && me) famPatch(plan.week, plan.entryId, { eaten: { ...(e.eaten ?? {}), [me]: eaten } });
    return;
  }
  const ws = useStore.getState().weeks[plan.week];
  const kind = ws?.accepted?.entries.some((x) => x.id === plan.entryId) ? 'accepted' : 'draft';
  const e = ws?.[kind]?.entries.find((x) => x.id === plan.entryId);
  if (e) patchEntry(plan.week, kind, plan.entryId, { eaten: { ...(e.eaten ?? {}), me: eaten } });
}

/**
 * Mahlzeit im Tagebuch: Kopf (antippen = hinzufügen) und jeder Eintrag als eigene Zeile –
 * antippen bearbeitet, nach links wischen löscht. Eine geplante, noch nicht eingetragene Mahlzeit
 * bleibt als „Als gegessen eintragen“ sichtbar, auch wenn schon anderes erfasst ist.
 */
function SlotRow({ slot, entries, meals, week }: { slot: Slot; entries: DiaryEntry[]; meals: DiaryMeal[]; week: string }) {
  const open = useDiaryUi((s) => s.open);
  const recipes = useAllRecipes();
  const diary = useStore((s) => s.diary);
  const products = useStore((s) => s.products);
  const del = useDeleteDiary();
  // geplante Mahlzeiten, die (noch oder wieder) nicht eingetragen sind
  const planned = meals.filter((m) => m.r && !isLive(diary[planDiaryId(week, m.e.id)]));
  const first = entries[0];
  const thumbRecipe = first?.recipeId ? recipes[first.recipeId] : !first ? planned[0]?.r : undefined;
  const eat = (m: DiaryMeal) => open({ mode: 'amount', slot, recipeId: m.r!.id, amount: m.e.servings, plan: { week, entryId: m.e.id, family: m.family || undefined }, fromList: true });
  const onPress = () => {
    if (!entries.length && planned[0]) eat(planned[0]);
    else open({ mode: 'add', slot, fromList: true, week, meals });
  };
  return (
    <View style={[card, { padding: 10, gap: 6, borderColor: 'transparent' }]} testID={`diary-slot-card-${slot}`}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
      <Pressable
        testID={`diary-slot-${slot}`}
        accessibilityRole="button"
        accessibilityLabel={`${SLOT_LABEL[slot]}: ${first ? `${entries.length} ${entries.length === 1 ? 'Eintrag' : 'Einträge'} – weiteres hinzufügen` : planned[0] ? `${planned[0].r?.title} geplant – als gegessen eintragen` : 'hinzufügen'}`}
        onPress={onPress}
        style={({ pressed }) => [{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: S.md }, pressed && { opacity: 0.85 }]}
      >
        {first?.meal?.photos?.[0] ? (
          <Thumb uri={first.meal.photos[0]} size={44} />
        ) : thumbRecipe ? (
          <FoodThumb recipe={thumbRecipe} size={first ? 44 : 64} radius={12} />
        ) : (
          <View style={{ width: first ? 44 : 64, height: first ? 44 : 64, borderRadius: 12, backgroundColor: C.sandDeep, alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name={first?.kind === 'product' ? (first.unit === 'ml' ? 'water-outline' : 'barcode-outline') : first?.kind === 'meal' ? 'camera-outline' : SLOT_ICON[slot]} size={first ? 22 : 26} color={C.navy} />
          </View>
        )}
        <View style={{ flex: 1, gap: 2, minWidth: 0 }}>
          <Text style={[F.h3, { fontFamily: FONT[700] }]}>{SLOT_LABEL[slot]}</Text>
          {!first && planned[0] ? (
            <View testID={`diary-eat-${slot}`}>
              <Text style={[F.tiny]} numberOfLines={1}>
                Geplant: {planned[0].r?.title}
              </Text>
              <Text style={[F.small, { color: C.sea, fontFamily: FONT[700] }]}>Als gegessen eintragen ›</Text>
            </View>
          ) : !first ? (
            <Text style={[F.small, { color: C.sea, fontFamily: FONT[700] }]}>+ Hinzufügen ›</Text>
          ) : null}
        </View>
        {first ? (
          <View style={{ width: 32, height: 32, borderRadius: 16, backgroundColor: C.coast, alignItems: 'center', justifyContent: 'center' }} accessibilityElementsHidden>
            <Ionicons name="add" size={20} color={C.navy} />
          </View>
        ) : null}
      </Pressable>
      <Pressable
        testID={`diary-photo-${slot}`}
        accessibilityRole="button"
        accessibilityLabel={`${SLOT_LABEL[slot]} fotografieren`}
        onPress={() => openMealPhoto(slot, { week, meals })}
        hitSlop={6}
        style={({ pressed }) => [{ width: 40, height: 40, borderRadius: 20, borderWidth: 1.5, borderColor: C.navy, alignItems: 'center', justifyContent: 'center' }, pressed && { opacity: 0.7 }]}
      >
        <Ionicons name="camera-outline" size={20} color={C.navy} />
      </Pressable>
      </View>
      {first ? (
        <View testID={`diary-slot-${slot}-text`} style={{ gap: 4 }}>
          {entries.map((e) => (
            <SwipeRow key={e.id} testID={`diary-row-${e.id}`} label={e.label} onPress={() => (e.kind === 'meal' && e.meal ? !useDiaryUi.getState().mode && Date.now() - useDiaryUi.getState().closedAt > 450 && openMealPhoto(e.slot, { week, meals }, e) : open({ mode: 'amount', slot: e.slot, editId: e.id, amount: e.amount, fromList: true }))} onDelete={() => del(e.id)}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 48, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 12, backgroundColor: C.sand }}>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={[F.small, { fontFamily: FONT[600], color: C.navy }]} numberOfLines={1}>
                    {e.label} · {fmtEntryAmount(e, products[e.productId ?? '']?.unit)}
                  </Text>
                  <Text style={[F.tiny, F.num]} numberOfLines={1}>
                    {e.nutr.protein !== undefined ? `${g1(e.nutr.protein)} g Protein` : 'Protein unbekannt'} · {e.nutr.kcal !== undefined ? `${Math.round(e.nutr.kcal)} kcal` : 'kcal unbekannt'}
                  </Text>
                </View>
                <Ionicons name="chevron-forward" size={16} color={C.muted} />
              </View>
            </SwipeRow>
          ))}
          {planned.map((m) => (
            <Pressable key={m.e.id} testID={`diary-eat-${slot}`} accessibilityRole="button" onPress={() => eat(m)} style={({ pressed }) => [{ minHeight: 40, justifyContent: 'center', paddingHorizontal: 10 }, pressed && { opacity: 0.7 }]}>
              <Text style={[F.small, { color: C.sea, fontFamily: FONT[700] }]} numberOfLines={1}>
                Geplant: {m.r?.title} – als gegessen eintragen ›
              </Text>
            </Pressable>
          ))}
        </View>
      ) : null}
    </View>
  );
}

// ───────────────────────── Sheet ─────────────────────────

const TITLES: Record<Mode, string> = { add: 'Essen eintragen', scan: 'Barcode scannen', found: 'Produkt gefunden', product: 'Produktwerte', amount: 'Menge', slot: 'Eingetragen', photo: 'Essen fotografieren' };

export function DiarySheet() {
  const d = useDiaryUi();
  const phase = useMealUi((s) => s.phase);
  const title = d.mode === 'slot' ? SLOT_LABEL[d.slot] : (d.mode === 'amount' || d.mode === 'photo') && d.editId ? 'Eintrag bearbeiten' : d.mode === 'photo' && phase === 'review' ? 'Kurz prüfen' : d.mode === 'photo' && phase === 'import' ? 'Mahlzeit importieren' : d.mode ? TITLES[d.mode] : '';
  return (
    <Sheet visible={!!d.mode} title={title} onClose={d.close} testID="diary-sheet" scrollKey={d.mode === 'photo' ? phase : d.mode} footer={d.mode === 'photo' ? <MealPhotoFooter /> : undefined}>
      {d.mode === 'photo' && <MealPhotoPane />}
      {d.mode === 'add' && <AddPane />}
      {d.mode === 'scan' && <ScanPane />}
      {d.mode === 'found' && <FoundPane />}
      {d.mode === 'product' && <ProductPane />}
      {d.mode === 'amount' && <AmountPane />}
      {d.mode === 'slot' && <SlotPane />}
    </Sheet>
  );
}

function SlotPicker() {
  const { slot } = useDiaryUi();
  return (
    <Row gap={6} testID="diary-slot-picker">
      {SLOTS.map((s) => (
        <Chip key={s} label={SLOT_LABEL[s]} selected={slot === s} onPress={() => useDiaryUi.setState({ slot: s })} testID={`diary-pick-${s}`} />
      ))}
    </Row>
  );
}

function ListRow({ title, sub, icon, recipe, onPress, testID }: { title: string; sub: string; icon?: IconName; recipe?: Recipe; onPress: () => void; testID?: string }) {
  return (
    <Pressable testID={testID} accessibilityRole="button" onPress={onPress} style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: S.md, paddingVertical: 8, borderTopWidth: 1, borderTopColor: C.line }, pressed && { opacity: 0.75 }]}>
      {recipe ? (
        <FoodThumb recipe={recipe} size={44} radius={10} />
      ) : (
        <View style={{ width: 44, height: 44, borderRadius: 10, backgroundColor: C.coast, alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name={icon ?? 'nutrition-outline'} size={20} color={C.navy} />
        </View>
      )}
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={[F.body, { fontFamily: FONT[600] }]} numberOfLines={1}>
          {title}
        </Text>
        <Text style={F.tiny} numberOfLines={1}>
          {sub}
        </Text>
      </View>
      <Ionicons name="chevron-forward" size={18} color={C.navy} />
    </Pressable>
  );
}

const productSub = (p: Product) => [p.brand, p.per100.protein !== undefined ? `${g1(p.per100.protein)} g Protein` : undefined, p.per100.kcal !== undefined ? `${Math.round(p.per100.kcal)} kcal` : undefined].filter(Boolean).join(' · ') + ` je 100 ${p.unit}`;

function AddPane() {
  const d = useDiaryUi();
  const products = useStore((s) => s.products);
  const recipes = useAllRecipes();
  const [q, setQ] = useState('');
  const [online, setOnline] = useState<Product[] | 'loading' | 'error' | undefined>();
  const own = searchProducts(products, q).slice(0, 8);
  const t = q.trim().toLowerCase();
  const recs = Object.values(recipes)
    .filter((r) => !r.isIdea && (!t || r.title.toLowerCase().includes(t)))
    .sort((a, b) => (b.favorite ? 1 : 0) - (a.favorite ? 1 : 0) || a.title.localeCompare(b.title, 'de'))
    .slice(0, t ? 8 : 5);
  const pickProduct = (p: Product) => (isCompleteProduct(p) || products[p.id] ? d.open({ mode: 'amount', slot: d.slot, product: products[p.id] ?? p, amount: p.servingSize ?? 100 }) : d.open({ mode: 'product', slot: d.slot, product: p, base: p, note: 'Bitte ergänze die fehlenden Werte vom Etikett.' }));
  const pickOnline = (p: Product) => (products[p.id] ? pickProduct(products[p.id]) : isCompleteProduct(p) ? d.open({ mode: 'found', slot: d.slot, product: p, base: p }) : pickProduct(p));
  const runOnline = async () => {
    if (!t) return;
    setOnline('loading');
    const r = await searchOnline(q.trim());
    setOnline(r ?? 'error');
  };
  return (
    <>
      <SlotPicker />
      <Field label="Suchen" placeholder="Rezept, Produkt oder Getränk" value={q} onChangeText={(v) => { setQ(v); setOnline(undefined); }} testID="diary-search" returnKeyType="search" onSubmitEditing={runOnline} />
      <Row gap={S.sm}>
        <Button small kind="primary" icon="camera-outline" label="Essen fotografieren" onPress={() => openMealPhoto(d.slot, { week: d.week, meals: d.meals })} testID="diary-add-photo" />
        <Button small kind="soft" icon="barcode-outline" label="Barcode scannen" onPress={() => d.open({ mode: 'scan', slot: d.slot })} testID="diary-add-scan" />
        <Button small kind="soft" icon="create-outline" label="Neues Produkt / Getränk" onPress={() => d.open({ mode: 'product', slot: d.slot, product: blankProduct(q.trim()) })} testID="diary-new-product" />
      </Row>
      {own.length > 0 && (
        <View testID="diary-recent">
          <Text style={[F.eyebrow, { marginBottom: 4 }]}>{t ? 'Deine Produkte' : 'Zuletzt verwendet'}</Text>
          {own.map((p) => (
            <ListRow key={p.id} testID={`diary-product-${p.id}`} title={p.name} sub={productSub(p)} icon={p.unit === 'ml' ? 'water-outline' : 'barcode-outline'} onPress={() => pickProduct(p)} />
          ))}
        </View>
      )}
      {recs.length > 0 && (
        <View testID="diary-recipes">
          <Text style={[F.eyebrow, { marginBottom: 4 }]}>{t ? 'Deine Rezepte' : 'Eigene Rezepte'}</Text>
          {recs.map((r) => {
            const b = recipeBasis(r);
            return (
              <ListRow
                key={r.id}
                testID={`diary-recipe-${r.id}`}
                recipe={r}
                title={r.title}
                sub={`${recipeUnit(r) === 'piece' ? 'je Stück' : 'je Portion'} · ${b.protein !== undefined ? `${g1(b.protein)} g Protein` : 'Protein unbekannt'}`}
                onPress={() => d.open({ mode: 'amount', slot: d.slot, recipeId: r.id, amount: 1 })}
              />
            );
          })}
        </View>
      )}
      {t.length > 1 && (
        <View style={{ gap: S.sm }}>
          {online === undefined && <Button kind="outline" small icon="search-outline" label={`„${q.trim()}“ in der Lebensmitteldatenbank suchen`} onPress={runOnline} testID="diary-search-online" />}
          {online === 'loading' && <Text style={F.small}>Suche in Open Food Facts …</Text>}
          {online === 'error' && <Notice tone="warn" text="Die Lebensmitteldatenbank ist gerade nicht erreichbar. Du kannst das Produkt selbst anlegen." />}
          {Array.isArray(online) &&
            (online.length ? (
              <View testID="diary-online">
                <Text style={[F.eyebrow, { marginBottom: 4 }]}>Open Food Facts</Text>
                {online.map((p) => (
                  <ListRow key={p.id} testID={`diary-online-${p.id}`} title={p.name} sub={productSub(p)} icon="globe-outline" onPress={() => pickOnline(p)} />
                ))}
              </View>
            ) : (
              <Text style={F.small}>Keine Treffer – lege das Produkt selbst an.</Text>
            ))}
        </View>
      )}
    </>
  );
}

const blankProduct = (name = '', barcode?: string): Product => ({ id: barcode || uid('own'), barcode, name, source: 'manual', unit: 'g', per100: {}, updatedAt: Date.now() });

function ScanPane() {
  const d = useDiaryUi();
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const resolve = async (raw: string) => {
    const bc = cleanBarcode(raw);
    if (!validBarcode(bc)) {
      setErr('Bitte gib einen gültigen Barcode mit 8 oder 13 Ziffern ein.');
      return;
    }
    setErr('');
    // 1. Gespeichert? Sofort Name und Werte – keine Anfrage an die Datenbank
    const saved = useStore.getState().products[bc];
    if (saved) {
      d.open({ mode: 'amount', slot: d.slot, product: saved, amount: saved.servingSize ?? saved.packageSize ?? 100, note: 'Aus deinem Produktkatalog' });
      return;
    }
    // 2. Lebensmitteldatenbank
    setBusy(true);
    const r = await lookupBarcode(bc);
    setBusy(false);
    if (r.kind === 'found' && isCompleteProduct(r.product)) d.open({ mode: 'found', slot: d.slot, product: r.product, base: r.product });
    else if (r.kind === 'found') d.open({ mode: 'product', slot: d.slot, product: r.product, base: r.product, note: `Gefunden, aber es fehlen Werte (${missingKeys(r.product.per100).map((k) => DIARY_LABEL[k]).join(', ')}${r.product.name ? '' : ', Name'}). Ergänze sie einmal vom Etikett.` });
    else d.open({ mode: 'product', slot: d.slot, product: blankProduct('', bc), note: r.kind === 'offline' ? 'Die Lebensmitteldatenbank ist nicht erreichbar. Trage die Werte einmal vom Etikett ein – beim nächsten Scan sind sie sofort da.' : 'Dieses Produkt ist noch nicht bekannt. Trage die Werte einmal vom Etikett ein – beim nächsten Scan sind sie sofort da.' });
  };
  return (
    <>
      <SlotPicker />
      <Scanner onCode={resolve} />
      <View style={{ gap: S.sm }}>
        <Field label="Barcode eingeben" placeholder="z. B. 4012345678901" keyboardType="number-pad" value={code} onChangeText={setCode} testID="diary-barcode-input" onSubmitEditing={() => resolve(code)} />
        {err ? <Text style={[F.small, { color: C.pinkDeep }]}>{err}</Text> : null}
        <Button label={busy ? 'Suche …' : 'Produkt suchen'} icon="search-outline" onPress={() => resolve(code)} disabled={busy || !code.trim()} testID="diary-barcode-go" />
        <Pressable testID="diary-scan-search" accessibilityRole="button" onPress={() => d.open({ mode: 'add', slot: d.slot })} style={{ minHeight: 40, justifyContent: 'center', alignSelf: 'center' }}>
          <Text style={[F.small, { color: C.navy, fontFamily: FONT[700], textDecorationLine: 'underline' }]}>Barcode nicht lesbar? Produkt per Name suchen</Text>
        </Pressable>
      </View>
    </>
  );
}

function NutrTable({ n, unit, testID }: { n: DiaryNutr; unit: string; testID?: string }) {
  return (
    <View testID={testID} style={[card, { padding: S.md, gap: 4 }]}>
      <Text style={F.eyebrow}>Nährwerte je 100 {unit}</Text>
      {DIARY_KEYS.map((k) => (
        <Row key={k} style={{ justifyContent: 'space-between', flexWrap: 'nowrap' }}>
          <Text style={F.small}>{DIARY_LABEL[k]}</Text>
          <Text style={[F.small, F.num, { color: n[k] === undefined ? C.muted : C.navy, fontFamily: FONT[600] }]}>{n[k] === undefined ? 'unbekannt' : fmtK(k, n[k]!)}</Text>
        </Row>
      ))}
    </View>
  );
}

function FoundPane() {
  const d = useDiaryUi();
  const saveProduct = useStore((s) => s.saveProduct);
  const p = d.product!;
  return (
    <>
      <View style={{ gap: 2 }}>
        <Text style={F.h2} testID="diary-found-name">
          {p.name}
        </Text>
        {p.brand ? <Text style={F.small}>{p.brand}</Text> : null}
        <Text style={F.tiny}>
          Barcode {p.barcode} · Quelle: Open Food Facts
          {p.packageSize ? ` · Packung ${fmtNum(p.packageSize)} ${p.unit}` : ''}
        </Text>
      </View>
      <NutrTable n={p.per100} unit={p.unit} testID="diary-found-values" />
      <Button
        big
        kind="accent"
        label="Übernehmen"
        icon="checkmark"
        testID="diary-found-accept"
        onPress={() => {
          const saved = saveProduct({ ...p, updatedAt: Date.now() });
          d.open({ mode: 'amount', slot: d.slot, product: saved, amount: saved.servingSize ?? saved.packageSize ?? 100 });
        }}
      />
      <Button kind="outline" label="Werte korrigieren" icon="create-outline" testID="diary-found-edit" onPress={() => d.open({ mode: 'product', slot: d.slot, product: p, base: p })} />
    </>
  );
}

const numText = (v?: number) => (v === undefined ? '' : String(v).replace('.', ','));
const parseNum = (s: string): number | undefined => {
  const t = s.trim().replace(',', '.');
  if (!t) return undefined;
  const n = parseFloat(t);
  return isFinite(n) && n >= 0 ? n : undefined;
};

function ProductPane() {
  const d = useDiaryUi();
  const saveProduct = useStore((s) => s.saveProduct);
  const p0 = d.product!;
  const [name, setName] = useState(p0.name);
  const [brand, setBrand] = useState(p0.brand ?? '');
  const [barcode, setBarcode] = useState(p0.barcode ?? '');
  const [unit, setUnit] = useState<BaseUnit>(p0.unit);
  const [vals, setVals] = useState<Record<DiaryKey, string>>(() => Object.fromEntries(DIARY_KEYS.map((k) => [k, numText(p0.per100[k])])) as Record<DiaryKey, string>);
  const [pkg, setPkg] = useState(numText(p0.packageSize));
  const [serving, setServing] = useState(numText(p0.servingSize));
  const [err, setErr] = useState('');
  const save = () => {
    if (!name.trim()) return setErr('Bitte gib einen Produktnamen ein.');
    const bc = cleanBarcode(barcode);
    if (bc && !validBarcode(bc)) return setErr('Der Barcode muss 8 oder 13 Ziffern haben.');
    const per100: DiaryNutr = {};
    for (const k of DIARY_KEYS) {
      const v = parseNum(vals[k]);
      if (v !== undefined) per100[k] = v;
    }
    const id = p0.barcode ? p0.id : bc || p0.id;
    const edited: Product = { ...p0, id, barcode: bc || undefined, name: name.trim(), brand: brand.trim() || undefined, unit, per100, packageSize: parseNum(pkg), servingSize: parseNum(serving), drink: unit === 'ml' || undefined, updatedAt: Date.now() };
    const fields = manualFields(d.base, edited);
    const saved = saveProduct({ ...edited, source: d.base && !fields.length ? d.base.source : 'manual', manual: fields });
    d.open({ mode: 'amount', slot: d.slot, product: saved, amount: d.amount ?? saved.servingSize ?? saved.packageSize ?? 100, editId: d.editId, note: 'Im Produktkatalog gespeichert' });
  };
  const miss = DIARY_KEYS.filter((k) => k !== 'fiber' && !vals[k].trim());
  return (
    <>
      {d.note ? <Notice testID="diary-product-note" text={d.note} /> : null}
      <Field label="Produktname" value={name} onChangeText={setName} testID="diary-p-name" placeholder="z. B. Skyr Natur" />
      <Field label="Marke (optional)" value={brand} onChangeText={setBrand} testID="diary-p-brand" />
      <Field label="Barcode" value={barcode} onChangeText={setBarcode} keyboardType="number-pad" editable={!p0.barcode} testID="diary-p-barcode" hint={p0.barcode ? 'Gescannt – ein Eintrag pro Barcode' : 'optional'} />
      <View style={{ gap: 6 }}>
        <Text style={[F.small, { color: C.navy, fontFamily: FONT[600] }]}>Nährwerte bezogen auf</Text>
        <Row gap={6}>
          <Chip label="100 g (Lebensmittel)" selected={unit === 'g'} onPress={() => setUnit('g')} testID="diary-p-unit-g" />
          <Chip label="100 ml (Getränk)" selected={unit === 'ml'} onPress={() => setUnit('ml')} testID="diary-p-unit-ml" />
        </Row>
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: S.md }}>
        {DIARY_KEYS.map((k) => (
          <Field
            key={k}
            style={{ flexBasis: '45%', flexGrow: 1 }}
            label={`${DIARY_LABEL[k]} (${DIARY_UNIT[k]})${k === 'fiber' ? ' – optional' : ''}`}
            value={vals[k]}
            onChangeText={(v) => setVals({ ...vals, [k]: v })}
            keyboardType="decimal-pad"
            testID={`diary-p-${k}`}
            placeholder="vom Etikett"
          />
        ))}
        <Field style={{ flexBasis: '45%', flexGrow: 1 }} label={`Packung (${unit}) – optional`} value={pkg} onChangeText={setPkg} keyboardType="decimal-pad" testID="diary-p-package" />
        <Field style={{ flexBasis: '45%', flexGrow: 1 }} label={`Portion (${unit}) – optional`} value={serving} onChangeText={setServing} keyboardType="decimal-pad" testID="diary-p-serving" />
      </View>
      {miss.length > 0 && <Text style={F.tiny}>Ohne {miss.map((k) => DIARY_LABEL[k]).join(', ')} gilt der Wert als unbekannt; die Tagessumme wird dann als unvollständig markiert.</Text>}
      {err ? <Text style={[F.small, { color: C.pinkDeep }]}>{err}</Text> : null}
      <Button big kind="accent" label="Speichern und weiter" icon="checkmark" onPress={save} testID="diary-p-save" />
    </>
  );
}

function AmountPane() {
  const d = useDiaryUi();
  const store = useStore();
  const recipes = useAllRecipes();
  const ui = useUi();
  const famPatch = useFamily((s) => s.patchEntry);
  const editing = d.editId && isLive(store.diary[d.editId]) ? store.diary[d.editId] : undefined;
  const r = d.recipeId ? recipes[d.recipeId] : editing?.recipeId ? recipes[editing.recipeId] : undefined;
  const product = d.product ?? (editing?.productId ? store.products[editing.productId] : undefined);
  const baseUnit: BaseUnit = product?.unit ?? (editing?.unit === 'ml' ? 'ml' : 'g');
  const [unit, setUnit] = useState<AmountUnit>(editing?.unit ?? (r ? recipeUnit(r) : (product?.unit ?? 'g')));
  const [size, setSize] = useState<number | undefined>(editing?.size ?? product?.servingSize);
  const [sizeText, setSizeText] = useState(size ? String(size).replace('.', ',') : '');
  const [amount, setAmount] = useState<number>(d.amount ?? editing?.amount ?? (unit === 'g' || unit === 'ml' ? 100 : 1));
  const [text, setText] = useState(String(amount).replace('.', ','));
  const busy = useRef(false);
  const del = useDeleteDiary();
  const label = editing?.label ?? r?.title ?? product?.name ?? '';
  const perUnit = unit === 'g' || unit === 'ml';
  const productPortion = (editing?.kind === 'product' || (!editing && !!product)) && unit === 'portion';
  const nutr: DiaryNutr = editing ? withAmount(editing, amount, Date.now(), unit, size).nutr : r ? scaleNutr(recipeBasis(r), amount) : product ? productNutr(product, amount) : {};
  const setNum = (s: string) => {
    setText(s);
    const v = parseNum(s);
    if (v !== undefined) setAmount(v);
  };
  const units = editing ? unitChoices(editing, baseUnit) : [];
  const switchUnit = (u: AmountUnit) => {
    if (u === unit) return;
    const sz = size ?? product?.servingSize;
    const next = sz ? convertAmount(amount, unit, u, sz) : u === 'portion' ? 1 : 100;
    if (u === 'portion' && !sz) {
      setSize(100);
      setSizeText('100');
    }
    setUnit(u);
    setNum(String(next).replace('.', ','));
  };
  const setSizeNum = (t: string) => {
    setSizeText(t);
    const v = parseNum(t);
    if (v !== undefined && v > 0) setSize(v);
  };
  const markPlan = (plan: DiaryEntry['plan'], eaten: boolean) => markPlanEaten(plan, eaten, famPatch, store.patchEntry);
  const valid = amount > 0 && (!productPortion || !!(size && size > 0));
  const confirm = () => {
    if (busy.current || !valid) return;
    busy.current = true;
    if (editing) {
      store.updateDiary({ ...withAmount(editing, amount, Date.now(), unit, size), slot: d.slot });
      ui.showToast('Eintrag aktualisiert');
    } else if (r) {
      const id = d.plan ? planDiaryId(d.plan.week, d.plan.entryId) : uid('diary');
      const ok = store.addDiary(recipeEntry(r, amount, d.slot, d.date, id, d.plan), { onlyNew: true });
      if (ok) markPlan(d.plan, true);
      ui.showToast(ok ? `${r.title} eingetragen` : 'Bereits eingetragen');
    } else if (product) {
      store.touchProduct(product.id);
      store.addDiary(productEntry(product, amount, d.slot, d.date, uid('diary')));
      ui.showToast(`${product.name} eingetragen`);
    }
    d.close();
  };
  const remove = () => {
    if (!editing) return;
    d.close();
    del(editing.id);
  };
  const chips: { label: string; v: number }[] = [];
  if (product && perUnit) {
    if (product.servingSize) chips.push({ label: `1 Portion (${fmtNum(product.servingSize)} ${unit})`, v: product.servingSize });
    if (product.packageSize) chips.push({ label: `1 Packung (${fmtNum(product.packageSize)} ${unit})`, v: product.packageSize });
    if (!chips.some((c) => c.v === 100)) chips.push({ label: `100 ${unit}`, v: 100 });
    if (unit === 'ml' && !chips.some((c) => c.v === 250)) chips.push({ label: '1 Glas (250 ml)', v: 250 });
  }
  const shownKeys: DiaryKey[] = ['protein', 'kcal', 'carbs', 'fat'];
  return (
    <>
      {d.note ? <Notice testID="diary-amount-note" icon="checkmark-circle-outline" text={d.note} /> : null}
      <Row gap={S.md} style={{ flexWrap: 'nowrap' }}>
        {r ? <FoodThumb recipe={r} size={56} radius={12} /> : null}
        <View style={{ flex: 1 }}>
          <Text style={F.h2} numberOfLines={2} testID="diary-amount-name">
            {label}
          </Text>
          {product?.brand ? <Text style={F.small}>{product.brand}</Text> : null}
          {d.plan && <Text style={F.tiny}>Aus deinem Wochenplan – Menge bei Bedarf anpassen</Text>}
        </View>
      </Row>
      <SlotPicker />
      {units.length > 1 && (
        <View style={{ gap: 6 }}>
          <Text style={[F.small, { fontFamily: FONT[600], color: C.navy }]}>Einheit</Text>
          <Row gap={6} testID="diary-unit-picker">
            {units.map((u) => (
              <Chip key={u} label={u === 'portion' ? 'Portionen' : u} selected={unit === u} onPress={() => switchUnit(u)} testID={`diary-unit-${u}`} />
            ))}
          </Row>
        </View>
      )}
      {productPortion && editing ? (
        <View style={{ gap: S.sm }}>
          <Stepper label="Portionen" value={amount} onChange={(v) => setNum(String(v))} step={0.5} min={0.5} max={24} format={(v) => fmtAmount(v, 'portion')} testID="diary-amount-stepper" />
          <Field label={`Portionsgröße in ${baseUnit}`} value={sizeText} onChangeText={setSizeNum} keyboardType="decimal-pad" testID="diary-portion-size" />
        </View>
      ) : perUnit ? (
        <View style={{ gap: S.sm }}>
          {chips.length > 0 && (
            <Row gap={6}>
              {chips.map((c) => (
                <Chip key={c.label} label={c.label} selected={amount === c.v} onPress={() => setNum(String(c.v))} />
              ))}
            </Row>
          )}
          <Field label={`Menge in ${unit}`} value={text} onChangeText={setNum} keyboardType="decimal-pad" testID="diary-amount" />
        </View>
      ) : (
        <Stepper label={unit === 'piece' ? 'Stücke' : 'Portionen'} value={amount} onChange={(v) => setNum(String(v))} step={amountStep(unit)} min={0.5} max={24} format={(v) => fmtAmount(v, unit)} testID="diary-amount-stepper" />
      )}
      <View testID="diary-amount-result" style={{ backgroundColor: C.coast, borderRadius: R.md, padding: S.md, flexDirection: 'row', flexWrap: 'wrap', gap: S.md }}>
        {shownKeys.map((k) => (
          <View key={k} style={{ minWidth: 70 }}>
            <Text style={[F.h3, F.num, { fontFamily: FONT[700] }]} testID={`diary-result-${k}`}>
              {nutr[k] === undefined ? '–' : fmtK(k, nutr[k]!)}
            </Text>
            <Text style={F.tiny}>{nutr[k] === undefined ? `${DIARY_LABEL[k]} unbekannt` : DIARY_LABEL[k]}</Text>
          </View>
        ))}
      </View>
      {unit === 'piece' && <Text style={F.tiny}>1 Stück = ein Zwölftel des Kuchens.</Text>}
      {editing && <Text style={F.tiny}>Berechnet mit den Werten, die beim Eintragen galten.</Text>}
      <Button big kind="accent" label={editing ? 'Speichern' : 'Eintragen'} icon="checkmark" onPress={confirm} disabled={!valid} testID="diary-confirm" />
      {product && !editing && <Button kind="ghost" small icon="create-outline" label="Produktwerte bearbeiten" onPress={() => d.open({ mode: 'product', slot: d.slot, product, base: product, amount })} testID="diary-edit-product" />}
      {editing && <Button kind="ghost" small icon="trash-outline" label="Eintrag löschen" onPress={remove} testID="diary-delete" />}
      {editing?.plan && <Text style={F.tiny}>Löschen entfernt nur den Tagebucheintrag – dein Wochenplan bleibt.</Text>}
    </>
  );
}

function SlotPane() {
  const d = useDiaryUi();
  const diary = useStore((s) => s.diary);
  const recipes = useAllRecipes();
  const list = entriesOn(diary, d.date).filter((e) => e.slot === d.slot);
  return (
    <>
      <View testID="diary-slot-entries">
        {list.map((e) => (
          <ListRow
            key={e.id}
            testID={`diary-entry-${e.id}`}
            recipe={e.recipeId ? recipes[e.recipeId] : undefined}
            icon={e.unit === 'ml' ? 'water-outline' : 'barcode-outline'}
            title={e.label}
            sub={`${fmtAmount(e.amount, e.unit)} · ${e.nutr.protein !== undefined ? `${g1(e.nutr.protein)} g Protein` : 'Protein unbekannt'} · ${e.nutr.kcal !== undefined ? `${Math.round(e.nutr.kcal)} kcal` : 'kcal unbekannt'}`}
            onPress={() => d.open({ mode: 'amount', slot: e.slot, editId: e.id, amount: e.amount })}
          />
        ))}
      </View>
      <Button kind="soft" icon="add" label={`Weiteres zu ${SLOT_LABEL[d.slot]} hinzufügen`} onPress={() => d.open({ mode: 'add', slot: d.slot })} testID="diary-slot-add" />
    </>
  );
}
