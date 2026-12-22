/**
 * Synchronisations-Engine (Firestore ⇄ lokaler Zustand).
 *
 * Unabhängig vom konkreten Store: jede „Bindung“ beschreibt eine Firestore-Sammlung und wie der
 * lokale Zustand dazu ausgelesen (select) bzw. aktualisiert (apply) wird.
 *
 * - Änderungen werden gebündelt (debounce) und nur für tatsächlich geänderte Dokumente geschrieben.
 * - Entfernte Änderungen kommen per Echtzeit-Listener (onSnapshot) – z. B. sieht Mama sofort,
 *   was Papa im Laden abhakt.
 * - Modus „json“: Dokument = ganzer Datensatz (letzte Änderung gewinnt je Dokument).
 * - Modus „map“: Dokument = Feld-Map (z. B. abgehakte Einkaufsposten); Änderungen werden je Feld
 *   zusammengeführt, gleichzeitiges Abhaken auf zwei Geräten geht nicht verloren.
 * - Bis zum ersten Snapshot einer Bindung wird nichts gelöscht (kein Datenverlust beim Start).
 */
import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  DocumentData,
  Firestore,
  onSnapshot,
  query,
  QueryConstraint,
  serverTimestamp,
  setDoc,
  Unsubscribe,
  writeBatch,
} from 'firebase/firestore';

export type Change<T> = { id: string; value: T | undefined };

export interface Binding<T = unknown> {
  /** Firestore-Sammlungspfad, z. B. users/{uid}/recipes */
  path: string;
  mode?: 'json' | 'map';
  /** aktueller lokaler Stand: Dokument-ID → Wert */
  select: () => Record<string, T>;
  /** entfernte Änderungen übernehmen (value undefined = gelöscht) */
  apply: (changes: Change<T>[]) => void;
  /** zusätzliche Klartextfelder für Sicherheitsregeln (z. B. uid, role) */
  fields?: (id: string, value: T) => DocumentData;
  /** Wert vor dem Speichern aufbereiten (z. B. lokale Foto-Pfade entfernen) */
  encode?: (value: T) => T;
  /** Filter (nötig, wenn die Regeln nur einen Teil der Sammlung freigeben) */
  constraints?: QueryConstraint[];
  /** nur lesen (z. B. Profile anderer Familienmitglieder) */
  readOnly?: boolean;
  /** ist der lokale Wert neuer als der entfernte? (Standard: Feld updatedAt) */
  newer?: (local: T, remote: T) => boolean;
  /** lokaler Wert gilt als gleichwertig zum zuletzt bekannten entfernten – kein erneutes Schreiben */
  equivalent?: (local: T, remote: T) => boolean;
  /** Dokumente, die nicht geschrieben werden dürfen (z. B. fremde Mitgliedseinträge) */
  writable?: (id: string, value: T | undefined) => boolean;
}

/** Vergleich über ein numerisches Feld updatedAt (falls vorhanden) */
export function newerByTimestamp(local: unknown, remote: unknown): boolean {
  const l = (local as { updatedAt?: unknown })?.updatedAt;
  const r = (remote as { updatedAt?: unknown })?.updatedAt;
  return typeof l === 'number' && typeof r === 'number' && l > r;
}

/** stabile JSON-Darstellung (undefined entfällt, Schlüssel sortiert) */
export function stableJson(v: unknown): string {
  return JSON.stringify(sortKeys(v));
}
function sortKeys(v: unknown): unknown {
  if (Array.isArray(v)) return v.map((x) => (x === undefined ? null : sortKeys(x)));
  if (v && typeof v === 'object') {
    const out: Record<string, unknown> = {};
    for (const k of Object.keys(v as object).sort()) {
      const x = (v as Record<string, unknown>)[k];
      if (x !== undefined) out[k] = sortKeys(x);
    }
    return out;
  }
  return v;
}

type MapValue = Record<string, string>;

interface BindingState {
  b: Binding<any>;
  /** zuletzt mit dem Server abgeglichener Stand je Dokument */
  known: Map<string, string>;
  knownMaps: Map<string, MapValue>;
  ready: boolean;
  unsub?: Unsubscribe;
}

export interface EngineOptions {
  uid: string;
  debounceMs?: number;
  onError?: (e: unknown) => void;
  onStatus?: (s: SyncStatus) => void;
}

export type SyncStatus = 'connecting' | 'synced' | 'saving' | 'offline' | 'error';

export class SyncEngine {
  private states: BindingState[] = [];
  private timer: ReturnType<typeof setTimeout> | undefined;
  private pushing: Promise<void> = Promise.resolve();
  private stopped = false;
  private readyWaiters: (() => void)[] = [];

  constructor(
    private db: Firestore,
    private opts: EngineOptions,
  ) {}

  bind<T>(b: Binding<T>): () => void {
    const st: BindingState = { b, known: new Map(), knownMaps: new Map(), ready: false };
    this.states.push(st);
    this.opts.onStatus?.('connecting');
    st.unsub = onSnapshot(
      b.constraints?.length ? query(collection(this.db, b.path), ...b.constraints) : collection(this.db, b.path),
      { includeMetadataChanges: false },
      (snap) => {
        if (this.stopped) return;
        const changes: Change<T>[] = [];
        const docs = snap.docChanges();
        for (const dc of docs) {
          const id = dc.doc.id;
          if (dc.type === 'removed') {
            st.known.delete(id);
            st.knownMaps.delete(id);
            changes.push({ id, value: undefined });
            continue;
          }
          if (dc.doc.metadata.hasPendingWrites) continue; // eigenes Echo
          const data = dc.doc.data();
          if (b.mode === 'map') {
            const remote = (data.m ?? {}) as MapValue;
            const before = st.knownMaps.get(id) ?? {};
            const local = ((b.select() as Record<string, MapValue>)[id] ?? {}) as MapValue;
            // noch nicht gesendete lokale Feldänderungen bleiben erhalten
            const merged = { ...remote };
            for (const k of new Set([...Object.keys(before), ...Object.keys(local)])) {
              if (before[k] !== local[k]) {
                if (local[k] === undefined) delete merged[k];
                else merged[k] = local[k];
              }
            }
            st.knownMaps.set(id, remote);
            if (stableJson(merged) !== stableJson(local)) changes.push({ id, value: merged as T });
          } else {
            const json = typeof data.v === 'string' ? data.v : undefined;
            if (json === undefined) continue;
            st.known.set(id, json);
            const local = b.select()[id];
            const localJson = local === undefined ? undefined : stableJson(b.encode ? b.encode(local) : local);
            if (localJson !== json) {
              try {
                const parsed = JSON.parse(json) as T;
                // lokal neuere Fassung (z. B. offline bearbeitet) behalten – sie wird anschließend hochgeladen
                if (local !== undefined && (b.newer ?? newerByTimestamp)(local, parsed)) continue;
                changes.push({ id, value: parsed });
              } catch (e) {
                this.opts.onError?.(e);
              }
            }
          }
        }
        if (changes.length) b.apply(changes);
        if (!st.ready) {
          st.ready = true;
          if (this.states.every((s) => s.ready)) {
            this.readyWaiters.splice(0).forEach((f) => f());
            this.opts.onStatus?.('synced');
          }
        }
        // lokal vorhandene, noch nicht synchronisierte Daten hochladen
        this.schedule();
      },
      (err) => {
        this.opts.onError?.(err);
        this.opts.onStatus?.('error');
        if (!st.ready) {
          st.ready = true;
          if (this.states.every((s) => s.ready)) this.readyWaiters.splice(0).forEach((f) => f());
        }
      },
    );
    return () => {
      st.unsub?.();
      this.states = this.states.filter((s) => s !== st);
    };
  }

  /** wartet, bis alle Bindungen ihren ersten Stand vom Server erhalten haben */
  whenReady(): Promise<void> {
    if (this.states.every((s) => s.ready)) return Promise.resolve();
    return new Promise((res) => this.readyWaiters.push(res));
  }

  /** lokale Änderung melden (gebündelt) */
  schedule() {
    if (this.stopped) return;
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.flush(), this.opts.debounceMs ?? 400);
  }

  /** alle ausstehenden Änderungen sofort schreiben */
  flush(): Promise<void> {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = undefined;
    }
    this.pushing = this.pushing.then(() => this.pushAll()).catch((e) => {
      this.opts.onError?.(e);
      this.opts.onStatus?.('error');
    });
    return this.pushing;
  }

  private async pushAll() {
    if (this.stopped) return;
    const writes: Promise<unknown>[] = [];
    let any = false;
    for (const st of this.states) {
      if (!st.ready || st.b.readOnly) continue;
      const b = st.b;
      const cur = b.select();
      const can = (id: string, v: unknown) => (b.writable ? b.writable(id, v as never) : true);
      if (b.mode === 'map') {
        const ids = new Set([...Object.keys(cur), ...st.knownMaps.keys()]);
        for (const id of ids) {
          const local = cur[id] as MapValue | undefined;
          const known = st.knownMaps.get(id);
          if (!can(id, local)) continue;
          const ref = doc(this.db, b.path, id);
          if (local === undefined) {
            if (known !== undefined) {
              any = true;
              st.knownMaps.delete(id);
              writes.push(deleteDoc(ref));
            }
            continue;
          }
          const patch: Record<string, unknown> = {};
          let n = 0;
          for (const k of new Set([...Object.keys(local), ...Object.keys(known ?? {})])) {
            if (local[k] === known?.[k]) continue;
            patch[k] = local[k] === undefined ? deleteField() : local[k];
            n++;
          }
          if (!n && known !== undefined) continue;
          any = true;
          st.knownMaps.set(id, { ...local });
          writes.push(setDoc(ref, { m: patch, u: serverTimestamp(), by: this.opts.uid }, { merge: true }));
        }
        continue;
      }
      const batch = writeBatch(this.db);
      let ops = 0;
      const commit = () => {
        if (ops) writes.push(batch.commit());
      };
      for (const [id, value] of Object.entries(cur)) {
        if (!can(id, value)) continue;
        const enc = b.encode ? b.encode(value) : value;
        const json = stableJson(enc);
        const knownJson = st.known.get(id);
        if (knownJson === json) continue;
        if (b.equivalent && knownJson !== undefined) {
          try {
            if (b.equivalent(enc, JSON.parse(knownJson))) continue;
          } catch {
            /* weiter wie gewohnt */
          }
        }
        st.known.set(id, json);
        batch.set(doc(this.db, b.path, id), { v: json, u: serverTimestamp(), by: this.opts.uid, ...(b.fields?.(id, value) ?? {}) });
        ops++;
        any = true;
        if (ops >= 400) break; // Firestore-Batchgrenze; Rest folgt beim nächsten Durchlauf
      }
      for (const id of [...st.known.keys()]) {
        if (id in cur || ops >= 450) continue;
        if (!can(id, undefined)) continue;
        st.known.delete(id);
        batch.delete(doc(this.db, b.path, id));
        ops++;
        any = true;
      }
      commit();
      if (ops >= 400) this.schedule();
    }
    if (!any) return;
    this.opts.onStatus?.('saving');
    await Promise.all(writes);
    if (!this.stopped) this.opts.onStatus?.('synced');
  }

  stop() {
    this.stopped = true;
    if (this.timer) clearTimeout(this.timer);
    for (const s of this.states) s.unsub?.();
    this.states = [];
  }
}
