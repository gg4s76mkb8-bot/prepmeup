// Integrationstests gegen die Firebase-Emulatoren (Auth + Firestore).
// Start: npm run test:emulator  (benötigt Java und firebase-tools)
module.exports = {
  preset: 'jest-expo/node',
  testMatch: ['**/__emulator__/**/*.emu.test.ts'],
  testTimeout: 60000,
  maxWorkers: 1,
};
