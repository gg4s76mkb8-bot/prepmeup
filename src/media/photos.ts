/**
 * Medienspeicher für Rezeptfotos.
 *
 * Ursache der verschwindenden Fotos: Gespeichert wurde die Adresse, die die Bildauswahl liefert –
 * im Browser eine temporäre `blob:`-Adresse (nach dem Neuladen ungültig), auf dem Gerät ein Pfad im
 * Cache. Zudem wurden solche lokalen Pfade bewusst nicht synchronisiert, also fehlte das Foto auf
 * anderen Geräten und nach einer Anmeldung auf einem neuen Gerät.
 *
 * Jetzt: Jedes Foto wird verkleinert (JPEG), unter einer eindeutigen ID gespeichert und im Rezept nur
 * als Referenz `media:<id>` abgelegt.
 *  - lokal: IndexedDB (Web) bzw. Datei im Dokumentenordner (iOS/Android) – übersteht Neuladen/Neustart
 *  - Konto: Firestore `users/{uid}/media/{id}` bzw. für Familienrezepte `families/{fid}/media/{id}`
 *    – dadurch auf allen Geräten und nach erneuter Anmeldung verfügbar
 * Ein Foto wird nur durch bewusstes Entfernen oder Ersetzen aus dem Rezept genommen.
 */
import { Platform } from 'react-native';
import { useEffect, useState } from 'react';
import { doc, getDoc, serverTimestamp, setDoc, type Firestore } from 'firebase/firestore';
import AsyncStorage from '@react-native-async-storage/async-storage';

import { MEDIA_PREFIX, isMediaRef, mediaId } from './uri';
export { MEDIA_PREFIX, isMediaRef, mediaId, isTemporaryUri, isDurableUri } from './uri';

/** Größe eines Firestore-Dokuments ist begrenzt (1 MiB) – Fotos bleiben deutlich darunter. */
export const MAX_DATA_URL = 850_000;

export class PhotoError extends Error {}

// ---------- lokaler Speicher ----------

const mem = new Map<string, string>();
const DB = 'prepmeup-media';
const STORE = 'photos';

function idb(): Promise<IDBDatabase> | undefined {
  if (typeof indexedDB === 'undefined') return undefined;
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}

async function idbGet(id: string): Promise<string | undefined> {
  const p = idb();
  if (!p) return undefined;
  const db = await p;
  return new Promise((res) => {
    const q = db.transaction(STORE).objectStore(STORE).get(id);
    q.onsuccess = () => res(typeof q.result === 'string' ? q.result : undefined);
    q.onerror = () => res(undefined);
  });
}

async function idbPut(id: string, data: string): Promise<void> {
  const p = idb();
  if (!p) return;
  const db = await p;
  await new Promise<void>((res, rej) => {
    const t = db.transaction(STORE, 'readwrite');
    t.objectStore(STORE).put(data, id);
    t.oncomplete = () => res();
    t.onerror = () => rej(t.error);
  });
}

async function nativeFS() {
  return import('expo-file-system/legacy');
}
const nativePath = (dir: string, id: string) => `${dir}media/${id}.jpg`;

/** Foto lokal ablegen; liefert die anzeigbare Adresse */
async function putLocal(id: string, dataUrl: string): Promise<string> {
  mem.set(id, dataUrl);
  if (Platform.OS === 'web') {
    await idbPut(id, dataUrl);
    return dataUrl;
  }
  const FS = await nativeFS();
  if (!FS.documentDirectory) return dataUrl;
  await FS.makeDirectoryAsync(`${FS.documentDirectory}media`, { intermediates: true }).catch(() => undefined);
  const path = nativePath(FS.documentDirectory, id);
  await FS.writeAsStringAsync(path, dataUrl.split(',')[1] ?? '', { encoding: FS.EncodingType.Base64 });
  mem.set(id, path);
  return path;
}

/** anzeigbare Adresse aus dem lokalen Speicher */
async function getLocal(id: string): Promise<string | undefined> {
  if (mem.has(id)) return mem.get(id);
  if (Platform.OS === 'web') {
    const d = await idbGet(id).catch(() => undefined);
    if (d) mem.set(id, d);
    return d;
  }
  const FS = await nativeFS();
  if (!FS.documentDirectory) return undefined;
  const path = nativePath(FS.documentDirectory, id);
  const info = await FS.getInfoAsync(path).catch(() => undefined);
  if (info?.exists) {
    mem.set(id, path);
    return path;
  }
  return undefined;
}

/** Bilddaten (data:-URL) für das Hochladen */
async function getLocalData(id: string): Promise<string | undefined> {
  const u = await getLocal(id);
  if (!u || u.startsWith('data:')) return u;
  const FS = await nativeFS();
  const b64 = await FS.readAsStringAsync(u, { encoding: FS.EncodingType.Base64 }).catch(() => undefined);
  return b64 ? `data:image/jpeg;base64,${b64}` : undefined;
}

// ---------- Konto (Firestore) ----------

interface MediaCtx {
  db: Firestore;
  uid: string;
  familyId?: () => string | undefined;
}
let ctx: MediaCtx | undefined;
const PENDING_KEY = 'prepmeup-media-pending';
const DONE_KEY = 'prepmeup-media-done';
let done: Set<string> | undefined;
async function doneSet(): Promise<Set<string>> {
  if (!done) {
    try {
      done = new Set(JSON.parse((await AsyncStorage.getItem(DONE_KEY)) ?? '[]') as string[]);
    } catch {
      done = new Set();
    }
  }
  return done;
}
const doneKey = (uid: string, scope: string, id: string) => `${uid}|${scope}|${id}`;
const listeners = new Set<() => void>();
let issueHandler: ((msg: string) => void) | undefined;

/** Hinweis bei fehlgeschlagener Übertragung (z. B. Toast) */
export function onMediaIssue(fn: ((msg: string) => void) | undefined) {
  issueHandler = fn;
}

export type MediaScope = 'user' | `family:${string}`;
/** ausstehende Uploads als „Bereich|ID“ – ein Foto kann im Konto und in der Familie liegen */
async function readPending(): Promise<string[]> {
  try {
    const v = JSON.parse((await AsyncStorage.getItem(PENDING_KEY)) ?? '[]');
    return Array.isArray(v) ? (v as string[]) : [];
  } catch {
    return [];
  }
}
async function writePending(p: string[]) {
  await AsyncStorage.setItem(PENDING_KEY, JSON.stringify(p)).catch(() => undefined);
}

const pathFor = (scope: string, uid: string, id: string) => (scope === 'user' ? `users/${uid}/media/${id}` : `families/${scope.slice(7)}/media/${id}`);

async function uploadOne(id: string, scope: string): Promise<void> {
  const data = await getLocalData(id);
  if (!data || !ctx) return; // nicht (mehr) lokal vorhanden – nichts zu übertragen
  try {
    await setDoc(doc(ctx.db, pathFor(scope, ctx.uid, id)), { v: data, u: serverTimestamp(), by: ctx.uid });
  } catch (e) {
    // Sind die Regeln für den Medienspeicher noch nicht bereitgestellt, liegt das Foto im eigenen,
    // bereits freigegebenen Kontobereich (Feld „img“ – wird von der Synchronisierung nicht angefasst).
    if (scope !== 'user' || (e as { code?: string })?.code !== 'permission-denied') throw e;
    await setDoc(doc(ctx.db, fallbackPath(ctx.uid, id)), { img: data, u: serverTimestamp(), by: ctx.uid });
  }
}
const fallbackPath = (uid: string, id: string) => `users/${uid}/state/media_${id}`;

let flushing: Promise<void> | undefined;
/** Ausstehende Uploads übertragen; Fehler werden gemeldet und später erneut versucht. */
export function flushMedia(): Promise<void> {
  if (!ctx) return Promise.resolve();
  if (flushing) return flushing.then(() => flushMedia());
  flushing = (async () => {
    const c = ctx!;
    const p = await readPending();
    const keep: string[] = [];
    for (const key of p) {
      const [scope, id] = key.split('|');
      try {
        await uploadOne(id, scope);
        (await doneSet()).add(doneKey(c.uid, scope, id));
      } catch {
        keep.push(key);
      }
    }
    await writePending(keep);
    if (done) await AsyncStorage.setItem(DONE_KEY, JSON.stringify([...done])).catch(() => undefined);
    if (keep.length) issueHandler?.('Foto ist auf diesem Gerät gespeichert, konnte aber noch nicht hochgeladen werden. Prepmeup versucht es automatisch erneut.');
  })().finally(() => {
    flushing = undefined;
  });
  return flushing;
}

/** Foto für das Konto bzw. die Familie vormerken (und hochladen) */
export async function queueUpload(ref: string, scope: MediaScope = 'user', flush = true): Promise<void> {
  if (!isMediaRef(ref)) return;
  const id = mediaId(ref);
  if (ctx && (await doneSet()).has(doneKey(ctx.uid, scope, id))) return;
  const p = await readPending();
  const key = `${scope}|${id}`;
  if (!p.includes(key)) await writePending([...p, key]);
  if (flush) await flushMedia();
}

/** Nach der Anmeldung: Medienspeicher mit dem Konto verbinden */
export function configureMedia(next: MediaCtx | undefined) {
  ctx = next;
  if (next) void flushMedia();
}

async function fetchRemote(id: string): Promise<string | undefined> {
  if (!ctx) return undefined;
  const paths = [`users/${ctx.uid}/media/${id}`, fallbackPath(ctx.uid, id)];
  const fid = ctx.familyId?.();
  if (fid) paths.push(`families/${fid}/media/${id}`);
  for (const p of paths) {
    try {
      const s = await getDoc(doc(ctx.db, p));
      const d = s.exists() ? s.data() : undefined;
      const v = (d?.v ?? d?.img) as string | undefined;
      if (v) return putLocal(id, v);
    } catch {
      /* nächster Ort */
    }
  }
  return undefined;
}

/** Anzeigbare Adresse für eine Foto-Referenz (lokal, sonst aus dem Konto nachladen) */
export async function resolvePhoto(uri?: string): Promise<string | undefined> {
  if (!uri) return undefined;
  if (!isMediaRef(uri)) return uri.startsWith('blob:') ? undefined : uri;
  const id = mediaId(uri);
  return (await getLocal(id)) ?? (await fetchRemote(id));
}

/** Hook: Foto-Referenz → anzeigbare Adresse */
export function usePhoto(uri?: string): string | undefined {
  const sync = uri && !isMediaRef(uri) ? (uri.startsWith('blob:') ? undefined : uri) : uri ? mem.get(mediaId(uri)) : undefined;
  const [shown, setShown] = useState<string | undefined>(sync);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const fn = () => setTick((t) => t + 1);
    listeners.add(fn);
    return () => {
      listeners.delete(fn);
    };
  }, []);
  useEffect(() => {
    let alive = true;
    if (sync) setShown(sync);
    else
      void resolvePhoto(uri).then((u) => {
        if (alive) setShown(u);
      });
    return () => {
      alive = false;
    };
  }, [uri, sync, tick]);
  return shown;
}

/** Nach der Anmeldung: Anzeigen erneut auflösen (Fotos aus dem Konto nachladen) */
export const refreshPhotos = () => listeners.forEach((l) => l());

// ---------- Aufnehmen und Verkleinern ----------

const newId = () => `p${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

async function compress(uri: string, width?: number): Promise<string> {
  const IM = await import('expo-image-manipulator');
  let w = 1280;
  let q = 0.82;
  for (let i = 0; i < 5; i++) {
    // nur verkleinern, nie vergrößern (Breite unbekannt ⇒ auf w begrenzen)
    const actions = width !== undefined && width <= w ? [] : [{ resize: { width: w } }];
    const r = await IM.manipulateAsync(uri, actions, { compress: q, format: IM.SaveFormat.JPEG, base64: true });
    const data = `data:image/jpeg;base64,${r.base64 ?? ''}`;
    if (r.base64 && data.length <= MAX_DATA_URL) return data;
    w = Math.round(Math.min(w, width ?? w) * 0.75);
    q = Math.max(0.5, q - 0.1);
  }
  throw new PhotoError('Das Foto ist zu groß.');
}

/**
 * Foto aus Bildauswahl (temporäre Adresse) oder Import (https) dauerhaft speichern.
 * Liefert `media:<id>`. Fehler werden als verständliche Meldung geworfen.
 */
export async function savePhoto(src: string, info: { width?: number } = {}): Promise<string> {
  if (isMediaRef(src)) return src;
  let uri = src;
  let revoke: string | undefined;
  try {
    if (/^https?:/.test(src) && Platform.OS === 'web') {
      // Webbilder als Daten laden (fremde Server erlauben das nicht immer)
      const res = await fetch(src, { mode: 'cors' });
      if (!res.ok) throw new PhotoError('Bild nicht erreichbar');
      revoke = uri = URL.createObjectURL(await res.blob());
    }
    const data = src.startsWith('data:') && src.length <= MAX_DATA_URL ? src : await compress(uri, info.width);
    const id = newId();
    await putLocal(id, data);
    return `${MEDIA_PREFIX}${id}`;
  } catch (e) {
    throw new PhotoError(e instanceof PhotoError && e.message === 'Das Foto ist zu groß.' ? 'Das Foto konnte nicht gespeichert werden, weil es zu groß ist. Bitte wähle ein kleineres Bild.' : 'Das Foto konnte nicht gespeichert werden. Bitte versuche es erneut oder wähle ein anderes Bild.');
  } finally {
    if (revoke) URL.revokeObjectURL(revoke);
  }
}

/**
 * Importierte Webfotos möglichst in den eigenen Speicher übernehmen; erlaubt der Server das nicht,
 * bleibt die öffentliche https-Adresse als dauerhafte Referenz (wird mit dem Konto synchronisiert).
 */
export async function keepImportedPhoto(src?: string): Promise<string | undefined> {
  if (!src || isMediaRef(src)) return src;
  if (/^https:/.test(src)) return savePhoto(src).catch(() => src);
  return savePhoto(src);
}

/**
 * Bestehende Rezepte: lokale Pfade (Gerät, data:) in den Medienspeicher übernehmen.
 * Bereits ungültige `blob:`-Adressen lassen sich nicht wiederherstellen und bleiben unverändert.
 */
export async function migratePhoto(uri?: string): Promise<string | undefined> {
  if (!uri || isMediaRef(uri) || uri.startsWith('blob:') || /^https?:/.test(uri)) return undefined;
  try {
    return await savePhoto(uri);
  } catch {
    return undefined;
  }
}
