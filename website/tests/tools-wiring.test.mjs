// Self-check: node --experimental-strip-types website/tests/tools-wiring.test.mjs
// Reads the sources as text: the content files use the @/ alias, which plain node cannot resolve.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { existsSync, readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const slugs = (s) => [...s.matchAll(/^ {4}slug: '([^']+)'/gm)].map((m) => m[1]);
const calculators = read('src/content/calculators.ts');
const tools = slugs(read('src/content/tools.ts'));
const own = slugs(calculators);

test('every calculator is in exactly one group on the index page', () => {
  const groups = calculators.slice(calculators.indexOf('export const calculatorGroups'));
  const listed = [...groups.matchAll(/^ {6}'([^']+)',$/gm)].map((m) => m[1]);
  assert.deepEqual([...listed].sort(), [...own, ...tools].sort());
});

test('every tool has a page', () => {
  const route = read('src/app/[locale]/tools/[slug]/page.tsx');
  for (const slug of tools) {
    const name = slug.replace('tools/', '');
    assert.ok(
      route.includes(`'${name}':`) ||
        existsSync(new URL(`../src/app/[locale]/tools/${name}/page.tsx`, import.meta.url)),
      `no page for ${slug}`,
    );
  }
});

test('the short names of older calculators lead to a page that exists', () => {
  const config = read('next.config.ts');
  for (const name of ['bill-splitter', 'trip-splitter', 'rent-splitter']) {
    const to = new RegExp(`/tools/${name}',\\s+destination: '/en/([^']+)'`).exec(config);
    assert.ok(to && own.includes(to[1]), `${name} leads nowhere`);
  }
});
