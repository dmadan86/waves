import { fileURLToPath } from 'node:url';

import { defineConfig } from 'vitest/config';

const here = (p: string) => fileURLToPath(new URL(p, import.meta.url));

/**
 * Two projects share one coverage report.
 *
 * `pure` — modules with no React Native in them (src/data, src/lib ...). No
 * Metro, no native modules.
 *
 * `render` — components. `react-native` is aliased to `react-native-web` and
 * every native module is stubbed in test/render/setup.tsx, so a component can be
 * server-rendered (react-dom/server) and its visible output asserted. This
 * covers each component's branches (empty / populated / error) cheaply; touch
 * and gesture behaviour, real layout and native modules stay with the Maestro
 * flows under e2e/.
 */
const alias = {
  '@/lib/backup/native': here('./test/mocks/backup-native.ts'),
  '@': here('./src'),
  // The v3 async-storage ESM build can't be resolved by Node under vitest;
  // swap in an in-memory stub so importing it doesn't crash collection.
  '@react-native-async-storage/async-storage': here('./test/mocks/async-storage.ts'),
  // Ionicons pulls the native font pipeline; the pure icon-list module only
  // needs its `glyphMap` shape (in a type position), so a bare stub loads it.
  '@expo/vector-icons/Ionicons': here('./test/mocks/ionicons.ts'),
  // expo-localization calls into the Expo native module which is unavailable
  // in Node; replace it with an in-process stub for vitest runs.
  'expo-localization': here('./test/mocks/expo-localization.ts'),
};

/** `src/i18n/index.ts` `require`s the other languages' tables on demand (Metro); Node cannot require .ts,
 *  so under test the requires become static imports. */
const i18nRequires = {
  name: 'i18n-lazy-requires',
  enforce: 'pre' as const,
  transform(code: string, id: string) {
    if (!id.endsWith('src/i18n/index.ts')) return null;
    const langs = ['ta', 'hi', 'ar', 'de', 'id'];
    const imports = langs.map((l) => `import * as __lang_${l} from './${l}';`).join('\n');
    let out = code;
    for (const l of langs) out = out.replace(`require('./${l}')`, `__lang_${l}`);
    return `${imports}\n${out}`;
  },
};

export default defineConfig({
  test: {
    globals: true,
    // Source-scanning guard tests read the whole tree; 5s is tight on a busy CI box.
    testTimeout: 20_000,
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json-summary', 'lcov'],
      include: ['src/**/*.{ts,tsx}'],
      exclude: [
        'src/**/*.d.ts',
        'src/app/**',
        'src/**/*.test.{ts,tsx}',
        'test/**',
        'assets/**',
        'modules/**',
      ],
    },
    projects: [
      {
        plugins: [i18nRequires],
        resolve: { alias },
        test: { name: 'pure', globals: true, testTimeout: 20_000, include: ['test/**/*.test.ts'] },
      },
      {
        plugins: [
          i18nRequires,
          {
            // Metro's `require('./x.png')` returns an asset id; Node would try to
            // execute the binary. A string stands in for it.
            name: 'asset-require',
            enforce: 'pre',
            transform(code: string) {
              const re =
                /require\((['"])([^'"]+\.(?:png|jpe?g|webp|gif|ttf|otf|mp3|wav|m4a|mp4))\1\)/g;
              return re.test(code) ? code.replace(re, '"asset:$2"') : null;
            },
          },
        ],
        resolve: {
          // packages/ui has its own node_modules; one React for everyone.
          dedupe: ['react', 'react-dom', 'react-native-web'],
          alias: [
            // Exact match only: `react-native-svg` etc. must not be rewritten.
            { find: /^react-native$/, replacement: 'react-native-web' },
            // Used from packages/ui too, where vi.mock paths don't line up.
            {
              find: /^react-native-safe-area-context$/,
              replacement: here('./test/mocks/safe-area.tsx'),
            },
            ...Object.entries(alias).map(([find, replacement]) => ({ find, replacement })),
          ],
        },
        test: {
          name: 'render',
          globals: true,
          testTimeout: 20_000,
          include: ['test/render/**/*.test.tsx'],
          setupFiles: ['./test/render/setup.tsx'],
          server: { deps: { inline: [/react-native-web/, /@waves\//] } },
        },
      },
    ],
  },
});
