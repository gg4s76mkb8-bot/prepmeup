/**
 * Farbschema vor dem Login: Gerätespeicher, Übernahme bei Registrierung, Profilschema bei bestehenden
 * Konten und bewusste Neuauswahl auf dem Login-Bildschirm.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { DEVICE_KEY, resolveLoginTheme, useDevice } from '../device';
import { useStore } from '../store';
import { applyLoginTheme, chooseStartTheme, useSession } from '../../sync/session';

beforeEach(async () => {
  useStore.getState().resetAll();
  useDevice.setState({ theme: 'candy', pendingPick: false });
  await AsyncStorage.clear();
});

describe('resolveLoginTheme', () => {
  test('Neuregistrierung übernimmt die Auswahl vom Startbildschirm', () => {
    expect(resolveLoginTheme({ deviceTheme: 'harbor', pendingPick: true, onboarded: false })).toEqual({ theme: 'harbor', writeProfile: true });
    // auch ohne bewusste Wahl (Standard) wird das Geräteschema ins neue Profil geschrieben
    expect(resolveLoginTheme({ deviceTheme: 'candy', pendingPick: false, onboarded: false })).toEqual({ theme: 'candy', writeProfile: true });
  });
  test('bestehendes Konto lädt das zuletzt im Profil gespeicherte Schema', () => {
    expect(resolveLoginTheme({ deviceTheme: 'candy', pendingPick: false, profileTheme: 'harbor', onboarded: true })).toEqual({ theme: 'harbor', writeProfile: false });
  });
  test('bewusste Neuauswahl auf dem Login-Bildschirm wird ins Profil übernommen', () => {
    expect(resolveLoginTheme({ deviceTheme: 'candy', pendingPick: true, profileTheme: 'harbor', onboarded: true })).toEqual({ theme: 'candy', writeProfile: true });
    expect(resolveLoginTheme({ deviceTheme: 'harbor', pendingPick: true, profileTheme: 'harbor', onboarded: true })).toEqual({ theme: 'harbor', writeProfile: false });
  });
  test('unabhängig vom Geschlecht', () => {
    useStore.getState().setProfile({ sex: 'male', onboarded: true, theme: 'candy' });
    expect(resolveLoginTheme({ deviceTheme: 'harbor', pendingPick: false, profileTheme: useStore.getState().profile.theme, onboarded: true }).theme).toBe('candy');
  });
});

describe('Gerätespeicher', () => {
  test('Auswahl vor dem Login wird lokal gespeichert und überlebt einen Neustart', async () => {
    useSession.setState({ mode: 'signedOut' });
    chooseStartTheme('harbor');
    expect(useDevice.getState()).toMatchObject({ theme: 'harbor', pendingPick: true });
    // Profil (noch kein Konto) bleibt unberührt
    expect(useStore.getState().profile.theme).toBeUndefined();
    await new Promise((r) => setTimeout(r, 10));
    const saved = JSON.parse((await AsyncStorage.getItem(DEVICE_KEY))!);
    expect(saved.state).toEqual({ theme: 'harbor', pendingPick: true });
    useDevice.setState({ theme: 'candy', pendingPick: false });
    await AsyncStorage.setItem(DEVICE_KEY, JSON.stringify(saved));
    await useDevice.persist.rehydrate();
    expect(useDevice.getState()).toMatchObject({ theme: 'harbor', pendingPick: true });
  });

  test('lokaler Modus / angemeldet: Auswahl geht direkt ins Profil', () => {
    useSession.setState({ mode: 'local' });
    chooseStartTheme('harbor');
    expect(useStore.getState().profile.theme).toBe('harbor');
    expect(useDevice.getState()).toMatchObject({ theme: 'harbor', pendingPick: false });
  });
});

describe('applyLoginTheme', () => {
  test('neues Konto: Startbildschirm-Auswahl landet im Profil', async () => {
    useSession.setState({ mode: 'signedOut' });
    chooseStartTheme('harbor');
    useStore.getState().setProfile({ onboarded: false, theme: undefined });
    expect(await applyLoginTheme()).toBe('harbor');
    expect(useStore.getState().profile.theme).toBe('harbor');
    expect(useDevice.getState().pendingPick).toBe(false);
  });
  test('bestehendes Konto ohne Neuauswahl: Profilschema gilt und wird fürs Gerät gemerkt', async () => {
    useDevice.setState({ theme: 'candy', pendingPick: false });
    useStore.getState().setProfile({ onboarded: true, theme: 'harbor' });
    expect(await applyLoginTheme()).toBe('harbor');
    expect(useStore.getState().profile.theme).toBe('harbor');
    expect(useDevice.getState().theme).toBe('harbor');
  });
  test('bestehendes Konto mit bewusster Neuauswahl: Auswahl überschreibt das Profil', async () => {
    useSession.setState({ mode: 'signedOut' });
    chooseStartTheme('candy');
    useStore.getState().setProfile({ onboarded: true, theme: 'harbor' });
    expect(await applyLoginTheme()).toBe('candy');
    expect(useStore.getState().profile.theme).toBe('candy');
    // ein späterer Login ohne Neuauswahl ändert nichts mehr
    useStore.getState().setProfile({ theme: 'harbor' });
    expect(await applyLoginTheme()).toBe('harbor');
  });
});
