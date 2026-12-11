// Ship only the icon glyphs the app uses.
//
// `@expo/vector-icons` carries the full Ionicons (~390 KB) and
// MaterialCommunityIcons (~1.3 MB) fonts. Every string literal in the app code
// that is a glyph name of one of them is kept, so a name picked from a map, a
// constant or a list is covered; `metro.config.js` points the two font files at
// the subsets written here. Codepoints are unchanged, so the JS glyph maps
// still work. Re-run after adding an icon:  pnpm --filter mobile icons:subset
// Needs `subset-font` installed (not a project dependency); the output is committed,
// run prettier --write on assets/icon-fonts/*.json afterwards.
import { readFileSync, readdirSync, writeFileSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');
const require = createRequire(import.meta.url);
const vi = join(
  dirname(require.resolve('@expo/vector-icons/package.json')),
  'build/vendor/react-native-vector-icons',
);

export const FONTS = {
  Ionicons: { ttf: 'Fonts/Ionicons.ttf', map: 'glyphmaps/Ionicons.json' },
  MaterialCommunityIcons: {
    ttf: 'Fonts/MaterialCommunityIcons.ttf',
    map: 'glyphmaps/MaterialCommunityIcons.json',
  },
};

const SOURCE_DIRS = [
  join(root, 'src'),
  join(root, '../../packages/core/src'),
  join(root, '../../packages/ui/src'),
];

function* files(dir) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) yield* files(p);
    else if (/\.(ts|tsx)$/.test(name) && !name.endsWith('.d.ts')) yield p;
  }
}

/** Glyph names that appear as a whole string literal anywhere in app code. */
export function usedNames(glyphs) {
  const used = new Set();
  for (const dir of SOURCE_DIRS) {
    for (const f of files(dir)) {
      for (const m of readFileSync(f, 'utf8').matchAll(/(['"`])([a-z0-9][a-z0-9-]*)\1/g)) {
        if (Object.hasOwn(glyphs, m[2])) used.add(m[2]);
      }
    }
  }
  return [...used].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
}

export function glyphMap(font) {
  return JSON.parse(readFileSync(join(vi, FONTS[font].map), 'utf8'));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { default: subsetFont } = await import('subset-font');
  for (const font of Object.keys(FONTS)) {
    const glyphs = glyphMap(font);
    const names = usedNames(glyphs);
    const text = names.map((n) => String.fromCodePoint(glyphs[n])).join('');
    const src = readFileSync(join(vi, FONTS[font].ttf));
    const out = await subsetFont(src, text, { targetFormat: 'truetype' });
    writeFileSync(join(root, 'assets/icon-fonts', `${font}.ttf`), out);
    writeFileSync(
      join(root, 'assets/icon-fonts', `${font}.json`),
      JSON.stringify(names, null, 1) + '\n',
    );
    console.log(font, names.length, 'glyphs', src.length, '->', out.length);
  }
}
