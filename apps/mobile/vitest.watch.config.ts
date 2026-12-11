import { fileURLToPath } from 'node:url';

import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globals: true,
    include: ['test/*watch*.test.ts', 'test/*wear*.test.ts'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json-summary', 'lcov'],
      include: ['src/lib/watch/**/*.ts', 'src/lib/watch/**/*.tsx', 'plugins/withWavesWear.js'],
      reportsDirectory: 'coverage-watches',
    },
  },
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
      // As in vitest.config.ts: the real expo-localization reaches the Expo native
      // module (and __DEV__) at import. The watch bridge pulls it in through
      // dateTimeFormat → lib/dates/clock, so swap in the same in-process stub.
      'expo-localization': fileURLToPath(
        new URL('./test/mocks/expo-localization.ts', import.meta.url),
      ),
    },
  },
});
