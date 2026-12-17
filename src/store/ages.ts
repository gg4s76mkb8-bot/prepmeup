/**
 * Hält Altersangaben aktuell: Das Alter wird aus dem Geburtsdatum berechnet und beim Start,
 * beim Zurückkehren in die App und beim Datumswechsel aktualisiert – auch für Kinderprofile
 * der Familie. Die Änderung wird wie jede Profiländerung geräteübergreifend synchronisiert.
 */
import { AppState as RNAppState } from 'react-native';
import { currentAge } from '../domain/person';
import { useFamily } from './family';
import { useStore } from './store';

export function refreshAges(today = new Date()): number {
  let changed = 0;
  const { profile, setProfile } = useStore.getState();
  if (profile.birthDate) {
    const age = currentAge(profile, today);
    if (age !== profile.age) {
      setProfile({ age });
      changed++;
    }
  }
  const fam = useFamily.getState();
  for (const [id, cp] of Object.entries(fam.childProfiles)) {
    if (!cp.birthDate) continue;
    const age = currentAge(cp, today);
    if (age !== cp.age) {
      fam.setChildProfile(id, { ...cp, age });
      changed++;
    }
  }
  return changed;
}

/** Startet die automatische Aktualisierung; liefert eine Aufräumfunktion. */
export function startAgeRefresh(): () => void {
  refreshAges();
  let day = new Date().toDateString();
  const tick = () => {
    const now = new Date().toDateString();
    if (now !== day) {
      day = now;
      refreshAges();
    }
  };
  const timer = setInterval(tick, 60 * 60 * 1000);
  const sub = RNAppState.addEventListener('change', (st) => st === 'active' && refreshAges());
  const unsubStore = useStore.persist.onFinishHydration(() => refreshAges());
  const unsubFam = useFamily.persist.onFinishHydration(() => refreshAges());
  return () => {
    clearInterval(timer);
    sub.remove();
    unsubStore();
    unsubFam();
  };
}
