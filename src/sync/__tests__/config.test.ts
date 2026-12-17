import { readConfig } from '../config';

test('Firebase-Konfiguration: typische Eingabefehler werden bereinigt', () => {
  const c = readConfig({
    EXPO_PUBLIC_FIREBASE_API_KEY: ' "AIzaTest" ',
    EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN: 'https://demo-1a2b.firebaseapp.com/',
    EXPO_PUBLIC_FIREBASE_PROJECT_ID: 'demo-1a2b',
    EXPO_PUBLIC_FIREBASE_APP_ID: '1:1:web:1',
    EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID: '123',
  });
  expect(c).toEqual({ apiKey: 'AIzaTest', authDomain: 'demo-1a2b.firebaseapp.com', projectId: 'demo-1a2b', appId: '1:1:web:1', messagingSenderId: '123' });
  expect(readConfig({ EXPO_PUBLIC_FIREBASE_API_KEY: 'k', EXPO_PUBLIC_FIREBASE_PROJECT_ID: 'p', EXPO_PUBLIC_FIREBASE_APP_ID: 'a' })?.authDomain).toBe('p.firebaseapp.com');
  expect(readConfig({})).toBeUndefined();
});
