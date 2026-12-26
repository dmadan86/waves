// Self-check: node --import ./website/tests/alias.mjs --test website/tests/calculators.test.mjs
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';

const { calculators, calculatorGroups, bySlug } = await import('@/content/calculators');
const { calcTools, answer } = await import('@/lib/calc-results');
const { STAY_DEFAULTS, STAY_EXAMPLES, stayOutcome } = await import('@/lib/guest-stay');
const { routeLocales } = await import('@/lib/route-locales');

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const baseline = JSON.parse(read('tests/fixtures/calculator-baseline.json'));
const text = (o) =>
  [
    o.label,
    o.value,
    o.sub,
    o.note,
    ...o.sections.flatMap((s) => s.rows.map((r) => `${r.k} ${r.v}`)),
  ]
    .filter(Boolean)
    .join('\n');
/** Every figure in a text, without separators, so "USD 1,250.00" and "$1,250.00" are the same. */
const figures = (s) =>
  (s.replace(/(\d),(?=\d{3})/g, '$1').match(/\d+(?:\.\d+)?/g) ?? []).map(Number);
const run = (slug, patch = {}) => answer(slug, patch);
const people = ['Ana', 'Ben', 'Cy'];
/** Adds up a money column in minor units, for a currency with two decimals. */
const cents = (rows) =>
  rows.reduce((a, r) => a + Math.round(Number(r.v.replace(/[^\d.-]/g, '')) * 100), 0);

/* ----------------------------------------------------------------- the registry */

const slugs = calculators.map((c) => c.slug);

test('there are 20 calculators, each listed once and in exactly one group', () => {
  assert.equal(slugs.length, 20);
  assert.equal(new Set(slugs).size, slugs.length);
  assert.deepEqual(calculatorGroups.flatMap((g) => g.slugs).sort(), [...slugs].sort());
});

test('titles, descriptions, headings, questions and intros are all different', () => {
  for (const key of ['name', 'title', 'description', 'h1', 'question', 'intro']) {
    const all = calculators.map((c) => c[key]);
    assert.equal(new Set(all).size, all.length, `two pages share a ${key}`);
  }
});

const route = read('src/app/[locale]/tools/[slug]/page.tsx');
const art = read('src/components/calc-art.tsx');
for (const c of calculators) {
  test(`${c.slug} is complete`, () => {
    assert.ok(c.title && c.description && c.h1 && c.intro, 'copy');
    assert.ok(c.question.endsWith('?') && c.answer.length > 80, 'question and answer');
    assert.ok(c.how.length >= 2 && c.limits, 'method and limits');
    assert.ok(c.faq.length, 'questions');
    assert.ok(c.related.length >= 2, 'related tools');
    for (const [slug] of c.related) {
      assert.ok(slugs.includes(slug) && slug !== c.slug, `related tool ${slug}`);
    }
    if (c.slug !== 'guest-stay-cost-calculator') assert.ok(c.examples.length, 'worked example');
    for (const e of c.examples) assert.ok(e.lines.length && e.lines.every(Boolean), e.title);
    const own = existsSync(new URL(`../src/app/[locale]/${c.slug}/page.tsx`, import.meta.url));
    assert.ok(own || route.includes(`'${c.slug.replace('tools/', '')}':`), 'route');
    assert.ok(art.includes(`'${c.slug}': (`), 'drawing');
    assert.deepEqual(routeLocales(`/${c.slug}`), ['en'], 'listed as an English-only route');
  });
}

/* ------------------------------------------ the same answers as before the redesign */

// Figures that are said differently now: a head count, a repeated input, a row that was split in three.
const reworded = {
  'rent-split-calculator': [3],
  'tools/travel-budget': [1050],
};
// Old example titles that changed: the new title, or the inputs of an example that was dropped.
const renamed = {
  'By agreed percent': [
    'split-bill-calculator',
    { people, total: '2400', mode: 'percent', percent: ['40', '35', '25'] },
  ],
  'Tax and tip, split equally': 'Three people, split equally',
  'A fair condition mattress': 'A mattress in fair condition',
  'A quarter of mild disturbance': [
    'noisy-neighbour-cost-calculator',
    { nights: '5', hours: '1', months: '3', rate: '25' },
  ],
  'Low chance of a claim': ['contents-insurance-calculator', { chance: 'low' }],
  'The published rate': 'At a rate of 0.90',
  'From percent to money': '$20,000 and 80 guests',
  'What one more guest costs': '$15,000 and 60 guests',
};

let paired = 0;
for (const [slug, examples] of Object.entries(baseline)) {
  test(`${slug} still gives its published answers`, () => {
    for (const old of examples) {
      const to = renamed[old.title] ?? old.title;
      const now = Array.isArray(to)
        ? { lines: [], body: '', inputs: Object.values(to[1]).flat(), of: to[0], seed: to[1] }
        : bySlug(slug).examples.find((e) => e.title === to);
      assert.ok(now, `nothing checks "${old.title}"`);
      const { defaults } = calcTools[now.of ?? slug];
      const inputs = [...(now.inputs ?? []), ...Object.values({ ...defaults, ...now.seed })];
      const got = figures(
        [text(run(now.of ?? slug, now.seed)), now.body, ...now.lines, ...inputs].join('\n'),
      );
      // "Ana: $33.34" and "Ben pays Ana $40.00": the right amount next to the right people.
      const o = run(now.of ?? slug, now.seed);
      const rows = [{ k: o.label, v: o.value ?? '' }, ...o.sections.flatMap((x) => x.rows)];
      for (const line of old.lines.filter((l) =>
        /^(Ana|Ben|Cy)( pays (Ana|Ben|Cy) |: )\D*[\d.,]+$/.test(l),
      )) {
        const names = line.match(/Ana|Ben|Cy/g).join();
        const found = rows.some(
          (r) =>
            (r.k.match(/Ana|Ben|Cy/g) ?? []).join() === names &&
            figures(r.v).includes(figures(line)[0]),
        );
        assert.ok(found, `${old.title}: "${line}" is missing`);
        paired += 1;
      }
      for (const n of figures(old.lines.join('\n'))) {
        if (reworded[slug]?.includes(n) || (slug === 'tools/wedding-budget' && n === 80)) continue;
        assert.ok(got.includes(n), `${old.title}: ${n} is missing. Was: ${old.lines.join(' | ')}`);
      }
    }
  });
}

test('the published answers were compared person by person', () => {
  assert.ok(paired >= 20, `${paired} lines`);
});

/* --------------------------------------------------------- every tool, every edge */

const VIEWER = 'tools/splitwise-viewer';
test('every calculator but the file viewer has its sum in one place', () => {
  assert.deepEqual(
    [...Object.keys(calcTools), 'guest-stay-cost-calculator', VIEWER].sort(),
    [...slugs].sort(),
  );
});

for (const [slug, tool] of Object.entries(calcTools)) {
  test(`${slug}: starts with an answer`, () => {
    const o = run(slug, slug === 'tools/currency' ? { own: '0.9' } : {});
    assert.ok(o.value && o.sections.length, text(o));
    assert.ok(o.share?.length);
  });

  test(`${slug}: never invents an answer from bad input`, () => {
    for (const key of Object.keys(tool.defaults)) {
      if (
        typeof tool.defaults[key] !== 'string' ||
        ['currency', 'from', 'to', 'title'].includes(key)
      )
        continue;
      if (/^(mode|type|condition|chance|unit|economyUnit|per|trip|taxMode|tipOn)$/.test(key))
        continue;
      for (const bad of ['abc', '-5', '1,50', '1e3', 'NaN']) {
        const o = run(slug, { [key]: bad });
        const all = text(o);
        assert.ok(!/NaN|Infinity|undefined|null/.test(all), `${key}=${bad}: ${all}`);
      }
      const huge = run(slug, { [key]: '9'.repeat(20) });
      assert.ok(!/NaN|Infinity|undefined|e\+/.test(text(huge)), `${key} huge: ${text(huge)}`);
    }
  });

  test(`${slug}: works in yen and Kuwaiti dinar`, () => {
    if (!('currency' in tool.defaults)) return;
    const yen = text(run(slug, { currency: 'JPY' }));
    assert.ok(!/¥[\d,]+\.\d/.test(yen), yen);
    assert.ok(!/NaN|undefined/.test(text(run(slug, { currency: 'KWD' }))));
  });
}

/* --------------------------------------------------------------- parts add up */

test('a bill: every way to split hands out the exact total', () => {
  const items = [
    { amount: '10', people: [true, true, true] },
    { amount: '0.05', people: [true, false, true] },
  ];
  const cases = [
    [{ total: '100' }, 10000],
    [{ total: '0.01' }, 1],
    [{ total: '99.99', mode: 'shares', shares: ['1', '2', '4'] }, 9999],
    [{ total: '33.33', mode: 'percent', percent: ['33.33', '33.33', '33.34'] }, 3333],
    [{ total: '30', mode: 'amounts', amounts: ['10', '15', '5'] }, 3000],
    [{ mode: 'items', items }, 1005],
  ];
  for (const [patch, total] of cases) {
    const o = run('split-bill-calculator', { people, ...patch });
    assert.equal(cents(o.sections[0].rows), total, JSON.stringify(patch));
  }
});

test('a bill: money left to assign is said, not hidden', () => {
  for (const patch of [
    { mode: 'amounts', amounts: ['10', '10', ''] },
    { mode: 'percent', percent: ['50', '30', ''] },
  ]) {
    const o = run('split-bill-calculator', { people, total: '90', ...patch });
    assert.equal(o.value, null);
    assert.ok(/\d/.test(o.note), o.note);
  }
});

test('rent, airbnb, power and income splits add up to the bill', () => {
  const uneven = { people, total: '100.01', fixed: '10' };
  for (const [slug, patch, total] of [
    [
      'rent-split-calculator',
      { people, rent: '1000.01', mode: 'size', sizes: ['7', '11', '13'] },
      100001,
    ],
    ['tools/airbnb-split', { ...uneven, a: ['1', '2', '4'] }, 10001],
    ['tools/electricity-split', { ...uneven, mode: 'b', b: ['1.5', '2', '4'] }, 10001],
    ['tools/income-split', { people, cost: '100.01', pay: ['1000', '3', '77'] }, 10001],
  ]) {
    const rows = run(slug, patch).sections[0].rows;
    assert.equal(
      rows.reduce((a, r) => a + r.part, 0),
      total,
      slug,
    );
  }
});

test('restaurant: tax and tip bases, equal and by food', () => {
  const o = { people, food: '100', foods: ['20', '30', '50'] };
  assert.match(run('restaurant-bill-calculator', o).value, /42\.00/);
  assert.match(run('restaurant-bill-calculator', { ...o, tipOn: 'post' }).value, /42\.48/);
  const food = run('restaurant-bill-calculator', { ...o, mode: 'food' });
  assert.equal(cents(food.sections[0].rows), 12600);
});

test('settling: circles cancel, zero balances pay nothing, everyone ends even', () => {
  const circle = [0, 1, 2].map((i) => ({ from: i, to: (i + 1) % 3, amount: '10' }));
  const o = run('tools/settle-up', { people, debts: circle });
  assert.equal(o.value, '0');
  assert.match(run('tools/settle-up', { people }).sections[0].rows[0].k, /Ana pays Cy/);
});

test('incomes stay out of what is shared', () => {
  const pay = run('tools/income-split', { people: ['Ana', 'Ben'], pay: ['5123', '3077'] });
  assert.ok(!/5,?123|3,?077|%/.test(pay.share.join('\n')), pay.share.join('\n'));
  const couple = run('tools/couple-split', { mode: 'income', incomes: ['4123', '3077'] });
  assert.ok(!/4,?123|3,?077|%/.test(couple.share.join('\n')), couple.share.join('\n'));
});

test('income: nobody earning gives a reason, not a division by zero', () => {
  const o = run('tools/income-split', { people, pay: ['0', '0', '0'] });
  assert.equal(o.value, null);
  assert.ok(o.note);
});

test('currency: published, typed and missing rates', () => {
  const data = { date: '2026-12-23', rates: { USD: 1, EUR: 0.8, GBP: 0.7 } };
  const { defaults, compute } = calcTools['tools/currency'];
  const eur = compute(defaults, data);
  assert.match(eur.value, /80\.00/);
  assert.ok(text(eur).includes('2026') || text(eur).includes('December'), text(eur));
  assert.match(compute({ ...defaults, own: '0.9' }, data).value, /90\.00/);
  assert.equal(compute(defaults, null).value, null);
  assert.equal(compute({ ...defaults, to: 'XXX' }, data).value, null);
  assert.equal(compute({ ...defaults, own: '0' }, data).value, null);
});

test('noise: hours come first, and money only when an hour has a value', () => {
  assert.ok(!text(run('noisy-neighbour-cost-calculator')).includes('$'));
  assert.ok(text(run('noisy-neighbour-cost-calculator', { rate: '15' })).includes('$'));
  assert.equal(run('noisy-neighbour-cost-calculator', { nights: '8' }).value, null);
});

test('wedding: under, exact and over the budget are told apart', () => {
  const row = (percent) => ({ budget: '1000', guests: '10', rows: [{ what: 'Food', percent }] });
  const [under, exact, over] = ['60', '100', '120'].map((p) =>
    text(run('tools/wedding-budget', row(p))),
  );
  assert.notEqual(under, exact);
  assert.match(under, /400\.00/);
  assert.match(over, /200\.00/);
});

test('fuel: a round trip doubles the distance and not the tolls', () => {
  const one = run('tools/fuel-cost', { people: '1', extra: '10' });
  const back = run('tools/fuel-cost', { people: '1', extra: '10', trip: 'return' });
  assert.match(one.value, /45\.00/);
  assert.match(back.value, /80\.00/);
});

test('guest stay: the shared result is the tested one', () => {
  assert.equal(stayOutcome(STAY_DEFAULTS).value, '$108.33');
  assert.match(text(stayOutcome(STAY_DEFAULTS)), /Without rent \$8\.33/);
  assert.equal(stayOutcome(STAY_EXAMPLES[2]).value, '$53.33');
  assert.match(text(stayOutcome(STAY_EXAMPLES[2])), /Without rent \$28\.33/);
  assert.equal(stayOutcome({ ...STAY_DEFAULTS, nights: '0' }).value, null);
});
