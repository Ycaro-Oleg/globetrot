/** jest-expo with the workspace packages (TypeScript sources) and ESM-only libraries transformed. */
module.exports = {
  preset: 'jest-expo',
  // The first screen test pays for transforming the shared packages; CI runs it beside other tasks.
  testTimeout: 30000,
  setupFiles: ['./jest.setup.js'],
  testMatch: ['<rootDir>/src/**/*.test.ts?(x)'],
  moduleNameMapper: { '^@/(.*)$': '<rootDir>/src/$1' },
  transformIgnorePatterns: [
    'node_modules/(?!(\\.pnpm|((jest-)?react-native|@react-native(-community)?)|expo(nent)?|@expo(nent)?/.*|@expo-google-fonts/.*|react-navigation|@react-navigation/.*|use-intl|intl-messageformat|@formatjs/.*|@tanstack/.*|openapi-fetch|@globetrot/.*))',
  ],
};
