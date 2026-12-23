import { CAL_ICON, CAL_LABEL, CalKind } from '../calendar';
// eslint-disable-next-line @typescript-eslint/no-require-imports
const glyphs: Record<string, number> = require('@expo/vector-icons/build/vendor/react-native-vector-icons/glyphmaps/Ionicons.json');

describe('Kalender-Icons', () => {
  it('jeder Eintragstyp hat ein vorhandenes Ionicons-Symbol und eine Bezeichnung', () => {
    for (const k of Object.keys(CAL_ICON) as CalKind[]) {
      expect(glyphs[CAL_ICON[k]]).toBeDefined();
      expect(CAL_LABEL[k]).toBeTruthy();
    }
  });
  it('einheitliche Symbole: Besteck, Timer, Einkaufswagen, Sport, Kalender, Personen', () => {
    expect(CAL_ICON.meal).toBe('restaurant-outline');
    expect(CAL_ICON.prep).toBe('timer-outline');
    expect(CAL_ICON.shop).toBe('cart-outline');
    expect(CAL_ICON.sport).toBe('barbell-outline');
    expect(CAL_ICON.event).toBe('calendar-outline');
    expect(CAL_ICON.family).toBe('people-outline');
  });
});
