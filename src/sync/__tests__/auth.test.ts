import { authErrorText, INVITE_ONLY_TEXT } from '../auth';

test('Registrierung abgeschaltet: freundlicher Hinweis „nur auf Einladung“', () => {
  expect(authErrorText({ code: 'auth/admin-restricted-operation' })).toBe(INVITE_ONLY_TEXT);
  expect(INVITE_ONLY_TEXT).toMatch(/nur auf Einladung/);
});
