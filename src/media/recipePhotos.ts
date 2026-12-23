/** Rezeptfotos mit Rezepten verknüpfen: Altbestand übernehmen, Uploads für Konto und Familie vormerken. */
import { useStore } from '../store/store';
import { useFamily } from '../store/family';
import { swapPhoto } from '../domain/photos';
import { flushMedia, isMediaRef, migratePhoto, queueUpload } from './photos';

let migrating = false;
/** Lokale Altfotos (Gerätepfad, data:) in den Medienspeicher übernehmen – das Foto bleibt erhalten. */
export async function migrateRecipePhotos(): Promise<void> {
  if (migrating) return;
  migrating = true;
  try {
    for (const r of Object.values(useStore.getState().recipes)) {
      const ref = await migratePhoto(r.photoUri);
      const cur = useStore.getState().recipes[r.id];
      // nur ersetzen, wenn das Foto in der Zwischenzeit nicht bewusst geändert wurde
      if (ref && cur && cur.photoUri === r.photoUri) useStore.setState((s) => ({ recipes: { ...s.recipes, [r.id]: { ...cur, photoUri: ref, photoCandidates: swapPhoto(cur.photoCandidates, cur.photoUri, ref) } } }));
    }
  } finally {
    migrating = false;
  }
}

/** Alle Fotos der Rezepte für das Konto (und Familienrezepte für die Familie) vormerken und hochladen */
export async function queueRecipePhotos(): Promise<void> {
  for (const r of Object.values(useStore.getState().recipes)) if (isMediaRef(r.photoUri)) await queueUpload(r.photoUri!, 'user', false);
  const f = useFamily.getState();
  if (f.meta) for (const r of Object.values(f.recipes)) if (isMediaRef(r.photoUri)) await queueUpload(r.photoUri!, `family:${f.meta.id}`, false);
  await flushMedia();
}

/** Änderungen an Rezepten beobachten (z. B. neues Foto, „Mit Familie teilen“) */
export function watchRecipePhotos(): () => void {
  let t: ReturnType<typeof setTimeout> | undefined;
  let last = '';
  const run = () => {
    const key = [...Object.values(useStore.getState().recipes), ...Object.values(useFamily.getState().recipes)].map((r) => r.photoUri ?? '').join(',') + (useFamily.getState().meta?.id ?? '');
    if (key === last) return;
    last = key;
    if (t) clearTimeout(t);
    t = setTimeout(() => void queueRecipePhotos(), 400);
  };
  const a = useStore.subscribe(run);
  const b = useFamily.subscribe(run);
  run();
  return () => {
    a();
    b();
    if (t) clearTimeout(t);
  };
}
