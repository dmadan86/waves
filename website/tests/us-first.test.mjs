// Self-check (the website has no test runner):
//   node --experimental-strip-types website/tests/us-first.test.mjs
// The English site leads with the US: dollars, en-US, and no rupee sign on any page that is not legal.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const src = fileURLToPath(new URL('../src/', import.meta.url));

function walk(dir) {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}

// Legal pages state company facts (India governing law, rupee price) and stay as they are.
// plans.ts and the ta/hi/ar dictionaries carry rupees for the regional languages on purpose.
const allowed = [
  /app\/\[locale\]\/(terms|privacy|refund)\//,
  /lib\/plans\.ts$/,
  /i18n\/dictionaries\/(ta|hi|ar)\.json$/,
  /\.css$/,
];
test('English site leads with the US', () => {
  const offenders = walk(src)
    .map((p) => relative(src, p).replaceAll('\\', '/'))
    .filter((p) => /\.(ts|tsx|json|md)$/.test(p) && !allowed.some((re) => re.test(p)))
    .filter((p) => /₹|\\u20b9/i.test(readFileSync(join(src, p), 'utf8')));
  assert.deepEqual(
    offenders,
    [],
    `English page strings must not contain the rupee sign: ${offenders}`,
  );

  const en = JSON.parse(readFileSync(join(src, 'i18n/dictionaries/en.json'), 'utf8'));
  assert.equal(en.meta.priceCurrency, 'USD');

  const config = readFileSync(join(src, 'i18n/config.ts'), 'utf8');
  assert.match(config, /en: 'en-US'/);
  assert.match(config, /en: 'en_US'/);

  // Every use-case page is linked from the footer, which is on the home page.
  const footer = readFileSync(join(src, 'components/site-footer.tsx'), 'utf8');
  const slugs = [
    ...readFileSync(join(src, 'content/use-cases.ts'), 'utf8').matchAll(/slug: '([^']+)'/g),
  ];
  assert.ok(slugs.length >= 9, 'expected the US use-case pages');
  for (const [, slug] of slugs)
    assert.ok(footer.includes(`/use-cases/${slug}'`), `footer misses ${slug}`);
});
