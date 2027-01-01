/**
 * „Essen fotografieren“: Fotografieren → Analysieren → Kurz prüfen → Eintragen.
 *
 * - Fotos: Kamera, Galerie oder weitere Fotos derselben Mahlzeit (bis 4).
 * - Analyse: KI-Bilderkennung auf dem Prepmeup-Server (Schlüssel nur dort), Nährwerte aus der Lebensmitteltabelle.
 * - Prüfen: Fotos, vier Hauptwerte, kompakte Liste – jeder Bestandteil einzeln bearbeitbar; nicht sichtbare Zutaten
 *   (Bratöl, Butter, Zucker) nur als Vorschlag; „Möchtest du etwas ergänzen?“ rechnet sofort neu.
 * - Eintragen: Mahlzeit nach Uhrzeit vorgeschlagen, geplante Mahlzeit wird erkannt (kein doppelter Eintrag),
 *   Fotos nur auf Wunsch dauerhaft gespeichert.
 */
import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import * as ImagePicker from 'expo-image-picker';
import React, { useMemo, useState } from 'react';
import { ActivityIndicator, Image, Linking, Pressable, ScrollView, Switch, Text, TextInput, View } from 'react-native';
import { create } from 'zustand';
import { uid } from '../../domain/dates';
import { DiaryEntry, isLive, mealEntry, planDiaryId } from '../../domain/diary';
import {
  applyNote,
  Confidence,
  fmtMeal,
  itemsFromAi,
  MAIN_KEYS,
  manualItem,
  MEAL_LABEL,
  MealItem,
  mealHints,
  mealNutrition,
  MORE_KEYS,
  noteEffect,
  renameItem,
  SHARES,
  shareLabel,
  withPreparation,
} from '../../domain/mealPhoto';
import { CHATGPT_PROMPT, CHATGPT_URL, parseMealText } from '../../domain/mealImport';
import { searchFoods } from '../../domain/ownAlts';
import { SLOT_LABEL, Slot } from '../../domain/types';
import { isMediaRef, queueUpload, savePhoto, usePhoto } from '../../media/photos';
import { useFamily } from '../../store/family';
import { useStore } from '../../store/store';
import { Button, Chip, Field, Notice, Row } from '../components';
import { useRules } from '../people';
import { analyzeMeal, ScanImage, VisionError, VISION_URL, visionReady } from '../recognize';
import { C, F, FONT, R, S } from '../theme';
import { useUi } from '../uiStore';
import { DiaryMeal, markPlanEaten, useDeleteDiary, useDiaryUi } from './Diary';

const MAX_PHOTOS = 4;
const SLOTS: Slot[] = ['breakfast', 'lunch', 'dinner', 'snack'];
const PREPS = ['roh', 'gekocht', 'gedünstet', 'gebraten', 'gebacken', 'gegrillt', 'frittiert'];
const QUICK: { label: string; name: string; grams: number; role: MealItem['role'] }[] = [
  { label: 'Öl', name: 'Olivenöl', grams: 14, role: 'fett' },
  { label: 'Butter', name: 'Butter', grams: 10, role: 'fett' },
  { label: 'Dressing', name: 'Dressing', grams: 30, role: 'sauce' },
  { label: 'Sauce', name: 'Sauce', grams: 50, role: 'sauce' },
];

type Phase = 'pick' | 'import' | 'analyzing' | 'review' | 'error';
interface MealUi {
  phase: Phase;
  photos: ScanImage[];
  /** gespeicherte Fotos eines bestehenden Eintrags (media:…) */
  saved: string[];
  items: MealItem[];
  share: number;
  note: string;
  appliedNote: string;
  dish?: string;
  questions: string[];
  error?: string;
  keepPhotos: boolean;
  editId?: string;
  /** Verknüpfung mit einer geplanten Mahlzeit: 'plan' = ist die geplante · 'extra' = zusätzlich */
  link?: 'plan' | 'extra';
  openItem?: string;
  showMore: boolean;
  /** eingefügte ChatGPT-Antwort und Zeilen ohne Menge */
  pasted: string;
  skipped: string[];
  set: (p: Partial<MealUi>) => void;
}
const fresh = (): Omit<MealUi, 'set'> => ({ phase: 'pick', photos: [], saved: [], items: [], share: 1, note: '', appliedNote: '', dish: undefined, questions: [], error: undefined, keepPhotos: false, editId: undefined, link: undefined, openItem: undefined, showMore: false, pasted: '', skipped: [] });
export const useMealUi = create<MealUi>((set) => ({ ...fresh(), set: (p) => set(p) }));

/** Fotoanalyse öffnen – neu oder einen bestehenden Fotoeintrag bearbeiten */
export function openMealPhoto(slot: Slot, ctx: { week?: string; meals?: DiaryMeal[] } = {}, edit?: DiaryEntry) {
  useMealUi.setState(
    edit?.meal
      ? { ...fresh(), phase: 'review', items: edit.meal.items, saved: edit.meal.photos ?? [], keepPhotos: !!edit.meal.photos?.length, share: edit.amount, note: edit.meal.note ?? '', appliedNote: edit.meal.note ?? '', dish: edit.meal.dish, editId: edit.id, link: edit.plan ? 'plan' : undefined }
      : fresh(),
  );
  useDiaryUi.getState().open({ mode: 'photo', slot: edit?.slot ?? slot, date: edit?.date, editId: edit?.id, week: ctx.week, meals: ctx.meals });
}

// ───────────────────────── Fotos ─────────────────────────

/** gespeicherte Fotos (media:…) über den Medienspeicher, frisch gewählte direkt (auch blob:) */
function useShown(uri: string) {
  const stored = usePhoto(isMediaRef(uri) ? uri : undefined);
  return isMediaRef(uri) ? stored : uri;
}

async function pickImages(camera: boolean, left: number): Promise<ScanImage[] | string> {
  try {
    if (camera) {
      const perm = await ImagePicker.requestCameraPermissionsAsync().catch(() => ({ granted: true }));
      if (!perm.granted) return 'Bitte erlaube den Kamerazugriff in den Einstellungen – oder wähle ein Foto aus der Galerie.';
      const r = await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 0.85 });
      return r.canceled ? [] : r.assets.slice(0, 1).map((a) => ({ uri: a.uri, width: a.width, height: a.height }));
    }
    const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.85, allowsMultipleSelection: left > 1, selectionLimit: left, orderedSelection: true });
    return r.canceled ? [] : r.assets.slice(0, left).map((a) => ({ uri: a.uri, width: a.width, height: a.height }));
  } catch {
    return camera ? 'Die Kamera ist auf diesem Gerät nicht verfügbar – bitte ein Foto aus der Galerie wählen.' : 'Die Fotoauswahl konnte nicht geöffnet werden.';
  }
}

export function Thumb({ uri, size, testID }: { uri: string; size: number; testID?: string }) {
  const src = useShown(uri);
  return (
    <View testID={testID} style={{ width: size, height: size, borderRadius: 14, overflow: 'hidden', backgroundColor: C.sandDeep }}>
      {src ? <Image source={{ uri: src }} style={{ width: '100%', height: '100%' }} resizeMode="cover" accessibilityIgnoresInvertColors /> : null}
    </View>
  );
}

function PhotoStrip({ big }: { big?: boolean }) {
  const m = useMealUi();
  const uris = [...m.saved, ...m.photos.map((p) => p.uri)];
  if (!uris.length) return null;
  const [first, ...rest] = uris;
  const hero = <HeroPhoto uri={first} big={big} />;
  return (
    <View style={{ gap: S.sm }} testID="meal-photos">
      {hero}
      {rest.length > 0 && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: S.sm }}>
          {rest.map((u, i) => (
            <Thumb key={u + i} uri={u} size={64} testID={`meal-photo-${i + 1}`} />
          ))}
        </ScrollView>
      )}
    </View>
  );
}
function HeroPhoto({ uri, big }: { uri: string; big?: boolean }) {
  const src = useShown(uri);
  return (
    <View testID="meal-photo-0" style={{ width: '100%', aspectRatio: big ? 4 / 3 : 16 / 9, borderRadius: R.lg, overflow: 'hidden', backgroundColor: C.sandDeep }}>
      {src ? <Image source={{ uri: src }} style={{ width: '100%', height: '100%' }} resizeMode="cover" accessibilityLabel="Foto deiner Mahlzeit" /> : null}
    </View>
  );
}

// ───────────────────────── Ablauf ─────────────────────────

export function MealPhotoPane() {
  const m = useMealUi();
  if (m.phase === 'analyzing') return <Analyzing />;
  if (m.phase === 'review') return <Review />;
  if (m.phase === 'import') return <ImportPane />;
  return <Pick />;
}

function Pick() {
  const m = useMealUi();
  const ui = useUi();
  const ready = visionReady();
  const add = async (camera: boolean) => {
    const r = await pickImages(camera, MAX_PHOTOS - m.photos.length);
    if (typeof r === 'string') return ui.showToast(r);
    if (r.length) m.set({ photos: [...m.photos, ...r].slice(0, MAX_PHOTOS), error: undefined, phase: 'pick' });
  };
  const has = m.photos.length > 0;
  return (
    <View style={{ gap: S.md }} testID="meal-pick">
      <Text style={F.small}>Fotografiere deinen Teller – die KI erkennt die einzelnen Lebensmittel und schätzt die Mengen. Du prüfst kurz und trägst ein.</Text>
      {!ready && (
        <Notice tone="coast" testID="meal-unavailable" text={`${!VISION_URL ? 'Die KI-Fotoanalyse ist in dieser Version nicht eingerichtet.' : 'Für die KI-Fotoanalyse in Prepmeup bitte anmelden.'} Kostenlos geht es mit ChatGPT: Foto dort analysieren lassen und die Antwort hier einfügen.`} />
      )}
      {m.error && <Notice tone="warn" testID="meal-error" text={m.error} />}
      <PhotoStrip big />
      {m.photos.length < MAX_PHOTOS && (
        <View style={{ gap: S.sm }}>
          <Button big={!has} kind={has ? 'soft' : 'primary'} icon="camera-outline" label={has ? 'Weiteres Foto aufnehmen' : 'Foto aufnehmen'} onPress={() => add(true)} testID="meal-camera" />
          <Button kind="outline" icon="images-outline" label={has ? 'Weitere Fotos derselben Mahlzeit' : 'Aus der Galerie wählen'} onPress={() => add(false)} testID="meal-gallery" />
        </View>
      )}
      {has && ready && <Button big kind="accent" icon="sparkles-outline" label="Mahlzeit analysieren" onPress={() => runAnalysis()} testID="meal-analyze" />}
      <Button big={!ready} kind={ready ? 'outline' : 'accent'} icon="chatbubble-ellipses-outline" label="ChatGPT-Antwort einfügen" onPress={() => m.set({ phase: 'import', error: undefined })} testID="meal-chatgpt" />
      {has && ready && <Text style={F.tiny}>Die Fotos werden nur für die Analyse verkleinert an den Prepmeup-Server gesendet und dort nicht gespeichert. Dauerhaft gespeichert werden sie nur, wenn du das beim Eintragen auswählst.</Text>}
      <Button kind="ghost" small icon="create-outline" label="Ohne Foto aus Lebensmitteln zusammenstellen" onPress={() => m.set({ phase: 'review', items: [], dish: undefined, openItem: 'new' })} testID="meal-manual" />
    </View>
  );
}

async function runAnalysis(note?: string) {
  const m = useMealUi.getState();
  if (!m.photos.length) return;
  m.set({ phase: 'analyzing', error: undefined });
  try {
    const ai = await analyzeMeal(m.photos, note);
    if (!ai.recognized || !ai.items.length) {
      useMealUi.getState().set({ phase: 'pick', error: `Auf dem Foto wurde keine Mahlzeit erkannt${ai.reason ? ` (${ai.reason.replace(/\.$/, '')})` : ''}. Bitte fotografiere den Teller von oben und gut beleuchtet – oder stelle die Mahlzeit von Hand zusammen.` });
      return;
    }
    const st = useMealUi.getState();
    // Hinweistext bleibt wirksam (auch nach erneuter Analyse)
    const items = st.appliedNote ? applyNote(itemsFromAi(ai), noteEffect(st.appliedNote)) : itemsFromAi(ai);
    st.set({ phase: 'review', items, dish: ai.dish ?? undefined, questions: ai.questions.slice(0, 3), openItem: undefined });
  } catch (e) {
    useMealUi.getState().set({ phase: m.items.length ? 'review' : 'pick', error: e instanceof VisionError ? e.message : 'Die Fotoanalyse hat nicht geklappt. Bitte versuche es erneut.' });
  }
}

function Analyzing() {
  return (
    <View style={{ gap: S.lg }} testID="meal-analyzing" accessibilityLiveRegion="polite">
      <PhotoStrip big />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: S.md, padding: S.lg, borderRadius: R.lg, backgroundColor: C.coast }}>
        <ActivityIndicator color={C.navy} />
        <View style={{ flex: 1 }}>
          <Text style={[F.h3]}>Mahlzeit wird analysiert …</Text>
          <Text style={F.small}>Lebensmittel, Mengen und Zubereitung werden erkannt. Das dauert meist wenige Sekunden.</Text>
        </View>
      </View>
    </View>
  );
}

// ───────────────────────── Prüfen ─────────────────────────

const CONF: Record<Confidence, string> = { hoch: 'sicher erkannt', mittel: 'wahrscheinlich', niedrig: 'unsicher' };

function Review() {
  const m = useMealUi();
  const d = useDiaryUi();
  const rules = useRules();
  const n = useMemo(() => mealNutrition(m.items, m.share), [m.items, m.share]);
  const hints = useMemo(() => mealHints(m.items, rules), [m.items, rules]);
  const shown = m.items.filter((i) => !i.pending);
  const pending = m.items.filter((i) => i.pending);
  const patch = (id: string, f: (it: MealItem) => MealItem | undefined) => m.set({ items: m.items.flatMap((it) => (it.id === id ? [f(it)].filter((x): x is MealItem => !!x) : [it])) });
  const applyText = () => {
    const fx = noteEffect(m.note);
    m.set({ items: applyNote(m.items, fx), share: fx.share ?? m.share, appliedNote: m.note.trim() });
  };
  return (
    <View style={{ gap: S.md }} testID="meal-review">
      {m.error && <Notice tone="warn" testID="meal-error" text={m.error} />}
      {m.skipped.length > 0 && <Notice tone="warn" testID="meal-skipped" text={`Ohne Mengenangabe nicht übernommen: ${m.skipped.join(', ')}. Bei Bedarf über „+ Lebensmittel“ ergänzen.`} />}
      <PhotoStrip />
      <View style={{ gap: 2 }}>
        <Text style={F.eyebrow}>Deine Mahlzeit</Text>
        <Text style={[F.h2]} testID="meal-dish" numberOfLines={2}>
          {m.dish || (shown.length ? shown.map((i) => i.name).slice(0, 3).join(', ') : 'Mahlzeit zusammenstellen')}
        </Text>
      </View>

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: S.sm }} testID="meal-tiles">
        {MAIN_KEYS.map((k) => (
          <View key={k} testID={`meal-tile-${k}`} style={{ flexGrow: 1, flexBasis: '45%', minWidth: 130, padding: S.md, borderRadius: R.lg, backgroundColor: k === 'protein' ? C.navy : C.card, borderWidth: 1, borderColor: k === 'protein' ? C.navy : C.line, gap: 2 }}>
            <Text style={[F.h3, F.num, { color: k === 'protein' ? C.white : C.navy, fontFamily: FONT[700] }]} testID={`meal-tile-${k}-value`}>
              {fmtMeal(k, n)}
            </Text>
            <Text style={[F.small, { color: k === 'protein' ? '#D5DEE8' : C.muted }]}>{MEAL_LABEL[k]}</Text>
          </View>
        ))}
      </View>
      {(n.aiBased.length > 0 || n.missing.length > 0) && (
        <Text style={F.tiny} testID="meal-sources">
          {n.aiBased.length ? `KI-Schätzung für ${n.aiBased.join(', ')} (nicht in der Lebensmitteltabelle). ` : ''}
          {n.missing.length ? `Keine Nährwerte für ${n.missing.join(', ')} – Summen sind Mindestwerte.` : ''}
        </Text>
      )}

      <View style={{ gap: 6 }} testID="meal-items">
        <Text style={[F.h3]}>Erkannte Lebensmittel</Text>
        {shown.length === 0 && m.openItem !== 'new' && <Text style={F.small}>Noch keine Lebensmittel – füge sie unten hinzu.</Text>}
        {shown.map((it) => (
          <ItemRow key={it.id} it={it} open={m.openItem === it.id} onToggle={() => m.set({ openItem: m.openItem === it.id ? undefined : it.id })} onChange={(f) => patch(it.id, f)} />
        ))}
        {m.openItem === 'new' ? (
          <NewItem onAdd={(it) => m.set({ items: [...m.items, it], openItem: undefined })} onCancel={() => m.set({ openItem: undefined })} />
        ) : (
          <Row gap={6}>
            <Chip icon="add" label="Lebensmittel" onPress={() => m.set({ openItem: 'new' })} testID="meal-add" />
            {QUICK.map((q) => (
              <Chip key={q.label} icon="add" label={q.label} onPress={() => m.set({ items: [...m.items, manualItem(q.name, q.grams, { role: q.role })] })} testID={`meal-quick-${q.label}`} />
            ))}
          </Row>
        )}
      </View>

      {(pending.length > 0 || m.questions.length > 0) && (
        <View style={{ gap: S.sm, padding: S.md, borderRadius: R.lg, backgroundColor: C.pinkSoft }} testID="meal-questions">
          <Text style={[F.small, { fontFamily: FONT[700], color: C.ink }]}>Kurz nachgefragt</Text>
          {m.questions.map((q, i) => (
            <Text key={i} style={[F.small, { color: C.ink }]}>
              • {q}
            </Text>
          ))}
          {pending.map((it) => (
            <View key={it.id} style={{ gap: 6 }} testID={`meal-pending-${it.name}`}>
              <Text style={[F.small, { color: C.ink }]}>
                <Text style={{ fontFamily: FONT[700] }}>Wurde {it.name} verwendet?</Text> Nicht sichtbar, geschätzt ca. {it.grams} g – wird erst nach deiner Bestätigung mitgerechnet.
              </Text>
              <Row gap={6}>
                <Chip label="Ja, mitrechnen" onPress={() => patch(it.id, (x) => ({ ...x, pending: undefined, confidence: 'mittel', source: 'manual' }))} testID={`meal-pending-yes-${it.name}`} />
                <Chip
                  label="Menge ändern"
                  onPress={() => m.set({ items: m.items.map((x) => (x.id === it.id ? { ...x, pending: undefined, source: 'manual' as const } : x)), openItem: it.id })}
                  testID={`meal-pending-edit-${it.name}`}
                />
                <Chip label="Nein" onPress={() => patch(it.id, () => undefined)} testID={`meal-pending-no-${it.name}`} />
              </Row>
            </View>
          ))}
        </View>
      )}

      <View style={{ gap: 6 }}>
        <Text style={[F.small, { color: C.navy, fontFamily: FONT[600] }]}>Wie viel hast du gegessen?</Text>
        <Row gap={6} testID="meal-share">
          {SHARES.map((s) => (
            <Chip key={s} label={shareLabel(s)} selected={Math.abs(m.share - s) < 0.01} onPress={() => m.set({ share: s })} testID={`meal-share-${Math.round(s * 100)}`} />
          ))}
        </Row>
      </View>

      <View style={{ gap: 6 }}>
        <Field
          label="Möchtest du etwas ergänzen?"
          placeholder="z. B. Der Lachs wurde mit einem Esslöffel Olivenöl gebraten."
          value={m.note}
          onChangeText={(v) => m.set({ note: v })}
          multiline
          testID="meal-note"
        />
        {m.note.trim() && m.note.trim() !== m.appliedNote && (
          <Row gap={S.sm}>
            <Button small kind="soft" icon="refresh-outline" label="Neu berechnen" onPress={applyText} testID="meal-note-apply" />
            {m.photos.length > 0 && visionReady() && (
              <Button
                small
                kind="outline"
                icon="sparkles-outline"
                label="Mit KI neu analysieren"
                onPress={() => {
                  m.set({ appliedNote: m.note.trim() });
                  runAnalysis(m.note.trim());
                }}
                testID="meal-note-ai"
              />
            )}
          </Row>
        )}
      </View>

      {hints.length > 0 && (
        <View style={{ gap: 4, padding: S.md, borderRadius: R.lg, borderWidth: 1, borderColor: C.line }} testID="meal-hints">
          <Row gap={6}>
            <Ionicons name="shield-checkmark-outline" size={16} color={C.navy} />
            <Text style={[F.small, { fontFamily: FONT[700], color: C.navy }]}>Prüfhinweise</Text>
          </Row>
          {hints.map((h) => (
            <Text key={h} style={F.tiny}>
              • {h}
            </Text>
          ))}
          <Text style={F.tiny}>Ob etwas glutenfrei, laktosefrei, histaminarm oder vegan ist, lässt sich auf einem Foto nicht sicher erkennen.</Text>
        </View>
      )}

      <SlotChoice />
      {!m.editId && (m.photos.length > 0 || m.saved.length > 0) && (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: S.md }}>
          <View style={{ flex: 1 }}>
            <Text style={[F.small, { color: C.navy, fontFamily: FONT[600] }]}>Foto im Tagebuch speichern</Text>
            <Text style={F.tiny}>Wird mit deinem Konto synchronisiert. Ohne Speichern bleibt nur der Eintrag.</Text>
          </View>
          <Switch value={m.keepPhotos} onValueChange={(v) => m.set({ keepPhotos: v })} trackColor={{ true: C.pink, false: C.coastStrong }} thumbColor={C.white} testID="meal-keep-photo" accessibilityLabel="Foto im Tagebuch speichern" />
        </View>
      )}

      <Pressable testID="meal-more-toggle" accessibilityRole="button" aria-expanded={m.showMore} onPress={() => m.set({ showMore: !m.showMore })} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 8, borderTopWidth: 1, borderTopColor: C.line }}>
        <Text style={[F.small, { color: C.navy, fontFamily: FONT[700] }]}>Weitere Nährwerte</Text>
        <Ionicons name={m.showMore ? 'chevron-up' : 'chevron-down'} size={18} color={C.navy} />
      </Pressable>
      {m.showMore && (
        <View testID="meal-more" style={{ gap: 2 }}>
          {MORE_KEYS.map((k) => (
            <View key={k} style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 3 }} testID={`meal-more-${k}`}>
              <Text style={F.small}>{MEAL_LABEL[k]}</Text>
              <Text style={[F.small, F.num, { color: n.values[k] === undefined ? C.muted : C.navy }]}>{fmtMeal(k, n)}</Text>
            </View>
          ))}
          <Text style={[F.tiny, { marginTop: 4 }]}>Alle Werte sind Schätzungen aus Foto und Lebensmitteltabelle. „nicht bestimmbar“: für mindestens einen Bestandteil sind keine verlässlichen Daten hinterlegt.</Text>
        </View>
      )}
    </View>
  );
}

function ItemRow({ it, open, onToggle, onChange }: { it: MealItem; open: boolean; onToggle: () => void; onChange: (f: (it: MealItem) => MealItem | undefined) => void }) {
  const [name, setName] = useState(it.name);
  const [grams, setGrams] = useState(String(it.grams));
  const commitGrams = (v: string) => {
    const g = Math.round(Number(v.replace(',', '.')));
    if (g > 0 && g < 5000) onChange((x) => ({ ...x, grams: g, source: 'manual', confidence: 'hoch' }));
    else setGrams(String(it.grams));
  };
  const step = (delta: number) => {
    const g = Math.max(1, it.grams + delta);
    setGrams(String(g));
    onChange((x) => ({ ...x, grams: g, source: 'manual', confidence: 'hoch' }));
  };
  const safeId = it.name.replace(/\s+/g, '-');
  return (
    <View style={{ borderRadius: 12, backgroundColor: open ? C.card : C.sand, borderWidth: open ? 1 : 0, borderColor: C.line }} testID={`meal-item-${safeId}`}>
      <Pressable accessibilityRole="button" aria-expanded={open} accessibilityLabel={`${it.name}, ca. ${it.grams} Gramm – bearbeiten`} onPress={onToggle} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 48, paddingHorizontal: 12, paddingVertical: 6 }}>
        <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: it.confidence === 'hoch' ? C.sage : it.confidence === 'mittel' ? C.coastStrong : C.pink }} accessibilityLabel={CONF[it.confidence]} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={[F.body, { fontFamily: FONT[600], color: C.navy }]} numberOfLines={1}>
            {it.name}
          </Text>
          {(it.preparation || !it.foodId || it.confidence === 'niedrig') && (
            <Text style={F.tiny} numberOfLines={1}>
              {[it.preparation, it.confidence === 'niedrig' ? 'unsicher – bitte prüfen' : undefined, !it.foodId ? (it.aiPer100 ? 'Werte: KI-Schätzung' : 'nicht zugeordnet') : undefined].filter(Boolean).join(' · ')}
            </Text>
          )}
        </View>
        <Text style={[F.body, F.num, { color: C.navy }]} testID={`meal-item-${safeId}-grams`}>
          {it.grams} g
        </Text>
        <Ionicons name="create-outline" size={18} color={C.navy} />
      </Pressable>
      {!it.foodId && !it.aiPer100 && <PickFood it={it} safeId={safeId} onPick={(name) => onChange((x) => ({ ...renameItem(x, name), confidence: x.confidence }))} />}
      {open && (
        <View style={{ padding: 12, paddingTop: 0, gap: S.sm }} testID={`meal-edit-${safeId}`}>
          <Row gap={6} style={{ alignItems: 'flex-end', flexWrap: 'nowrap' }}>
            <Pressable onPress={() => step(it.grams > 60 ? -10 : -5)} accessibilityRole="button" accessibilityLabel="Weniger" style={stepBtn} testID={`meal-edit-${safeId}-minus`}>
              <Ionicons name="remove" size={20} color={C.navy} />
            </Pressable>
            <View style={{ flex: 1 }}>
              <Text style={[F.tiny]}>Menge in g{it.range ? ` (geschätzt ${it.range[0]}–${it.range[1]} g)` : ''}</Text>
              <TextInput value={grams} onChangeText={setGrams} onBlur={() => commitGrams(grams)} onSubmitEditing={() => commitGrams(grams)} keyboardType="number-pad" inputMode="numeric" style={input} testID={`meal-edit-${safeId}-grams`} accessibilityLabel="Menge in Gramm" />
            </View>
            <Pressable onPress={() => step(it.grams >= 60 ? 10 : 5)} accessibilityRole="button" accessibilityLabel="Mehr" style={stepBtn} testID={`meal-edit-${safeId}-plus`}>
              <Ionicons name="add" size={20} color={C.navy} />
            </Pressable>
          </Row>
          <View>
            <Text style={F.tiny}>Lebensmittel (austauschen oder korrigieren)</Text>
            <TextInput value={name} onChangeText={setName} onBlur={() => name.trim() && name.trim() !== it.name && onChange((x) => renameItem(x, name))} onSubmitEditing={() => name.trim() && name.trim() !== it.name && onChange((x) => renameItem(x, name))} style={input} testID={`meal-edit-${safeId}-name`} accessibilityLabel="Lebensmittel" />
          </View>
          <View style={{ gap: 4 }}>
            <Text style={F.tiny}>Zubereitung</Text>
            <Row gap={6}>
              {PREPS.map((p) => (
                <Chip key={p} label={p} selected={(it.preparation ?? (it.cooked ? '' : 'roh')) === p} onPress={() => onChange((x) => withPreparation(x, p))} testID={`meal-edit-${safeId}-prep-${p}`} />
              ))}
            </Row>
          </View>
          <Row gap={S.sm}>
            <Button small kind="danger" icon="trash-outline" label="Entfernen" onPress={() => onChange(() => undefined)} testID={`meal-edit-${safeId}-delete`} />
            <Button small kind="soft" icon="checkmark" label="Fertig" onPress={onToggle} testID={`meal-edit-${safeId}-done`} />
          </Row>
        </View>
      )}
    </View>
  );
}
/** nicht zugeordnetes Lebensmittel: passenden Tabelleneintrag wählen (nur dieses eine prüfen) */
function PickFood({ it, safeId, onPick }: { it: MealItem; safeId: string; onPick: (name: string) => void }) {
  const hits = useMemo(() => {
    const words = it.name.split(/[\s,-]+/).filter((w) => w.length > 2);
    const seen = new Set<string>();
    return [it.name, ...words]
      .flatMap((q) => searchFoods(q, 4))
      .filter((f) => !seen.has(f.id) && (seen.add(f.id), true))
      .slice(0, 4);
  }, [it.name]);
  return (
    <View style={{ paddingHorizontal: 12, paddingBottom: 10, gap: 6 }} testID={`meal-match-${safeId}`}>
      <Text style={[F.tiny, { color: C.ink }]}>
        {hits.length ? 'Nicht eindeutig in der Lebensmitteltabelle – passenden Eintrag wählen:' : 'Nicht in der Lebensmitteltabelle – antippen und Namen ändern (z. B. allgemeiner), sonst zählen keine Nährwerte.'}
      </Text>
      {hits.length > 0 && (
        <Row gap={6}>
          {hits.map((f) => (
            <Chip key={f.id} label={f.name} onPress={() => onPick(f.name)} testID={`meal-match-${safeId}-${f.id}`} />
          ))}
        </Row>
      )}
    </View>
  );
}

// ───────────────────────── ChatGPT-Antwort einfügen ─────────────────────────

function ImportPane() {
  const m = useMealUi();
  const ui = useUi();
  const [text, setText] = useState(m.pasted);
  const copy = async () => {
    try {
      await Clipboard.setStringAsync(CHATGPT_PROMPT);
      ui.showToast('Anweisung kopiert – jetzt in ChatGPT mit dem Foto einfügen');
    } catch {
      ui.showToast('Kopieren nicht möglich – bitte die Anweisung unten markieren und kopieren');
    }
  };
  const paste = async () => {
    try {
      const t = await Clipboard.getStringAsync();
      if (t.trim()) {
        setText(t);
        m.set({ error: undefined });
      }
      else ui.showToast('Die Zwischenablage ist leer');
    } catch {
      ui.showToast('Zwischenablage nicht verfügbar – bitte ins Feld einfügen');
    }
  };
  const addPhoto = async () => {
    const r = await pickImages(false, MAX_PHOTOS - m.photos.length);
    if (typeof r === 'string') return ui.showToast(r);
    if (r.length) m.set({ photos: [...m.photos, ...r].slice(0, MAX_PHOTOS) });
  };
  const take = () => {
    const r = parseMealText(text);
    if (!text.trim()) return m.set({ error: 'Bitte zuerst die Antwort aus ChatGPT einfügen.', pasted: text });
    if (r.noMeal) return m.set({ error: 'ChatGPT hat auf dem Foto keine Mahlzeit erkannt. Bitte den Teller von oben und gut beleuchtet fotografieren – oder die Mahlzeit ohne Foto zusammenstellen.', pasted: text });
    if (!r.items.length)
      return m.set({ error: 'In der Antwort wurden keine Lebensmittel mit Mengen gefunden. Bitte die ganze Antwort einfügen – eine Zeile pro Lebensmittel, z. B. „Lachsfilet | 150 | gegart | gebraten | sicher“.', pasted: text });
    m.set({ phase: 'review', items: r.items, questions: r.questions.slice(0, 3), skipped: r.skipped, dish: undefined, error: undefined, pasted: text, openItem: undefined });
  };
  return (
    <View style={{ gap: S.md }} testID="meal-import">
      {m.error && <Notice tone="warn" testID="meal-error" text={m.error} />}
      <View style={box}>
        <Text style={F.h3}>1. Foto in ChatGPT analysieren</Text>
        <Text style={F.small}>Kopiere die Anweisung und lade dein Essensfoto zusammen damit in ChatGPT hoch.</Text>
        <Button kind="outline" icon="copy-outline" label="Anweisung kopieren" onPress={copy} testID="meal-import-copy" />
        <Button kind="outline" icon="open-outline" label="ChatGPT öffnen" onPress={() => Linking.openURL(CHATGPT_URL).catch(() => ui.showToast('ChatGPT konnte nicht geöffnet werden'))} testID="meal-import-open" />
      </View>
      <View style={box}>
        <Text style={F.h3}>2. Antwort einfügen</Text>
        <TextInput
          value={text}
          onChangeText={(v) => {
            setText(v);
            if (m.error) m.set({ error: undefined });
          }}
          multiline
          placeholder={'Lachsfilet | 150 | gegart | gebraten | sicher\nKartoffeln | 200 | gegart | gekocht | sicher'}
          placeholderTextColor={C.placeholder}
          style={[input, { minHeight: 150, paddingTop: 10, textAlignVertical: 'top' }]}
          testID="meal-import-text"
          accessibilityLabel="Antwort aus ChatGPT"
        />
        <Button small kind="ghost" icon="clipboard-outline" label="Aus Zwischenablage einfügen" onPress={paste} testID="meal-import-paste" />
        <Button big kind="primary" icon="checkmark-done-outline" label="Lebensmittel übernehmen" disabled={!text.trim()} onPress={take} testID="meal-import-go" />
      </View>
      <PhotoStrip />
      {m.photos.length < MAX_PHOTOS && <Button small kind="soft" icon="image-outline" label={m.photos.length ? 'Weiteres Foto hinzufügen' : 'Foto zur Mahlzeit hinzufügen (optional)'} onPress={addPhoto} testID="meal-import-photo" />}
      <Text style={F.tiny}>Prepmeup sendet dabei nichts an eine KI: Die Antwort wird auf deinem Gerät gelesen, die Nährwerte berechnet die App aus ihrer Lebensmitteltabelle. Das Foto wird nur gespeichert, wenn du das beim Eintragen auswählst.</Text>
      <Button small kind="ghost" icon="arrow-back" label="Zurück" onPress={() => m.set({ phase: 'pick', error: undefined, pasted: text })} testID="meal-import-back" />
    </View>
  );
}
const box = { gap: S.sm, padding: S.md, borderRadius: R.lg, backgroundColor: C.card, borderWidth: 1, borderColor: C.line } as const;

const stepBtn = { width: 44, height: 44, borderRadius: 22, backgroundColor: C.coast, alignItems: 'center', justifyContent: 'center' } as const;
const input = { minHeight: 44, borderRadius: 10, borderWidth: 1, borderColor: C.line, backgroundColor: C.white, paddingHorizontal: 12, fontFamily: FONT[500], fontSize: 16, color: C.ink } as const;

function NewItem({ onAdd, onCancel }: { onAdd: (it: MealItem) => void; onCancel: () => void }) {
  const [name, setName] = useState('');
  const [grams, setGrams] = useState('100');
  const [cooked, setCooked] = useState(true);
  const g = Math.round(Number(grams.replace(',', '.')));
  const ok = name.trim().length > 1 && g > 0;
  return (
    <View style={{ gap: S.sm, padding: 12, borderRadius: 12, borderWidth: 1, borderColor: C.line, backgroundColor: C.card }} testID="meal-new">
      <Field label="Lebensmittel" placeholder="z. B. Vollkornreis" value={name} onChangeText={setName} testID="meal-new-name" autoFocus />
      <Field label="Menge in g" value={grams} onChangeText={setGrams} keyboardType="number-pad" inputMode="numeric" testID="meal-new-grams" />
      <Row gap={6}>
        <Chip label="gegart" selected={cooked} onPress={() => setCooked(true)} testID="meal-new-cooked" />
        <Chip label="roh" selected={!cooked} onPress={() => setCooked(false)} testID="meal-new-raw" />
      </Row>
      <Row gap={S.sm}>
        <Button small kind="primary" icon="add" label="Hinzufügen" disabled={!ok} onPress={() => onAdd(manualItem(name, g, { cooked, preparation: cooked ? undefined : 'roh' }))} testID="meal-new-add" />
        <Button small kind="ghost" label="Abbrechen" onPress={onCancel} testID="meal-new-cancel" />
      </Row>
    </View>
  );
}

/** Mahlzeit wählen; geplante Mahlzeit erkennen (kein doppelter Eintrag) */
function SlotChoice() {
  const d = useDiaryUi();
  const m = useMealUi();
  const diary = useStore((s) => s.diary);
  const planned = (d.meals ?? []).filter((x) => x.e.slot === d.slot && x.r && !x.eaten);
  const p = planned[0];
  const existing = p && d.week ? diary[planDiaryId(d.week, p.e.id)] : undefined;
  return (
    <View style={{ gap: 6 }}>
      <Text style={[F.small, { color: C.navy, fontFamily: FONT[600] }]}>Mahlzeit</Text>
      <Row gap={6} testID="meal-slot">
        {SLOTS.map((s) => (
          <Chip key={s} label={SLOT_LABEL[s]} selected={d.slot === s} onPress={() => useDiaryUi.setState({ slot: s })} testID={`meal-slot-${s}`} />
        ))}
      </Row>
      {p && !m.editId && (
        <View style={{ gap: 6, padding: S.md, borderRadius: R.lg, backgroundColor: C.coast }} testID="meal-plan-match">
          <Text style={[F.small, { color: C.navy }]}>
            Für {SLOT_LABEL[d.slot]} ist <Text style={{ fontFamily: FONT[700] }}>{p.r!.title}</Text> geplant{isLive(existing) ? ' und schon eingetragen' : ''}. Ist das diese Mahlzeit?
          </Text>
          <Row gap={6}>
            <Chip label={isLive(existing) ? 'Ja – Eintrag ersetzen' : 'Ja, das ist sie'} selected={m.link === 'plan'} onPress={() => m.set({ link: 'plan' })} testID="meal-plan-yes" />
            <Chip label="Nein, zusätzlich" selected={m.link === 'extra'} onPress={() => m.set({ link: 'extra' })} testID="meal-plan-no" />
          </Row>
        </View>
      )}
    </View>
  );
}

// ───────────────────────── Eintragen ─────────────────────────

export function MealPhotoFooter() {
  const m = useMealUi();
  const d = useDiaryUi();
  const ui = useUi();
  const store = useStore();
  const famPatch = useFamily((s) => s.patchEntry);
  const [busy, setBusy] = useState(false);
  const del = useDeleteDiary();
  if (m.phase !== 'review') return null;
  const counted = m.items.filter((i) => !i.pending && i.grams > 0);
  const p = (d.meals ?? []).find((x) => x.e.slot === d.slot && x.r && !x.eaten);
  const needsChoice = !!p && !m.editId && !m.link;
  const save = async () => {
    setBusy(true);
    try {
      const n = mealNutrition(m.items, 1);
      const edit = m.editId ? store.diary[m.editId] : undefined;
      const plan = edit?.plan ?? (p && m.link === 'plan' && d.week ? { week: d.week, entryId: p.e.id, family: p.family || undefined } : undefined);
      const id = edit?.id ?? (plan ? planDiaryId(plan.week, plan.entryId) : uid('diary'));
      let photos = m.saved;
      if (m.keepPhotos && m.photos.length) {
        try {
          const refs: string[] = [];
          for (const ph of m.photos) {
            const ref = await savePhoto(ph.uri, { width: ph.width });
            refs.push(ref);
            void queueUpload(ref, 'user').catch(() => undefined);
          }
          photos = [...photos, ...refs];
        } catch {
          ui.showToast('Foto konnte nicht gespeichert werden – Eintrag ohne Foto gespeichert');
        }
      }
      const shown = counted.map((i) => i.name);
      const label = m.dish || shown.slice(0, 3).join(', ') || 'Mahlzeit';
      const entry = mealEntry({ id, date: edit?.date ?? d.date, slot: d.slot, label, share: m.share, full: n.values, plan, createdAt: edit?.createdAt, meal: { items: m.items.filter((i) => !i.pending), photos: photos.length ? photos : undefined, note: m.appliedNote || undefined, dish: m.dish } });
      const prev = store.diary[id];
      if (prev && isLive(prev)) store.updateDiary(entry);
      else store.addDiary(entry);
      if (plan && !edit) markPlanEaten(plan, true, famPatch, store.patchEntry);
      ui.showToast(edit ? 'Eintrag aktualisiert' : prev && isLive(prev) ? `${label} ersetzt` : `${label} eingetragen`);
      d.close();
    } finally {
      setBusy(false);
    }
  };
  return (
    <View style={{ gap: 6 }}>
      {needsChoice && <Text style={[F.tiny, { textAlign: 'center' }]}>Bitte oben wählen, ob das die geplante Mahlzeit ist.</Text>}
      <Button big kind="primary" icon="checkmark" label={busy ? 'Wird eingetragen …' : m.editId ? 'Änderungen speichern' : 'Mahlzeit eintragen'} disabled={busy || !counted.length || needsChoice} onPress={save} testID="meal-save" />
      {m.editId && (
        <Button
          kind="ghost"
          small
          icon="trash-outline"
          label="Eintrag löschen"
          onPress={() => {
            d.close();
            del(m.editId!);
          }}
          testID="meal-delete"
        />
      )}
    </View>
  );
}
