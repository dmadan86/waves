// Checks the calculator pages as a crawler gets them, without running any script.
// Build and start the site, then: node --import ./tests/alias.mjs tests/calculators-html.mjs [port]
import assert from 'node:assert/strict';

const port = Number(process.argv[2] ?? 3000);
assert.ok(Number.isInteger(port) && port > 0 && port < 65536, 'the port the site runs on');
const { calculators } = await import('@/content/calculators');
const { absoluteUrl } = await import('@/lib/site');

/** What a reader sees: comments go, a tag becomes a space, script bodies are left out. */
const visible = (html) =>
  html
    .split('<')
    .map((part, i) => {
      if (i === 0) return part;
      if (/^script/i.test(part)) return ' ';
      const rest = part.slice(part.indexOf('>') + 1);
      return part.startsWith('!--') ? rest : ` ${rest}`;
    })
    .join('');

const decode = (s) =>
  s
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
const get = async (path) => {
  const res = await fetch(new URL(path, `http://localhost:${port}`), { redirect: 'manual' });
  return { status: res.status, headers: res.headers, html: await res.text() };
};
const all = (html, re) => [...html.matchAll(re)].map((m) => decode(m[1]));

const sitemap = (await get('/sitemap.xml')).html;
const problems = [];
const seen = { title: new Map(), description: new Map(), h1: new Map() };
const paths = ['calculators', ...calculators.map((c) => c.slug)];
const links = new Map();

await Promise.all(
  paths.map(async (slug) => {
    const c = calculators.find((x) => x.slug === slug);
    const check = (ok, what) => ok || problems.push(`${slug}: ${what}`);
    const { status, headers, html } = await get(`/en/${slug}`);
    check(status === 200, `status ${status}`);
    check(!/noindex/i.test(headers.get('x-robots-tag') ?? ''), 'noindex header');
    const url = absoluteUrl(`/en/${slug}`);
    const main = html.slice(html.indexOf('<main'), html.indexOf('</main>'));
    const flat = decode(visible(main)).replace(/\s+/g, ' ');

    check(/<html[^>]* lang="en(-US)?"/.test(html), 'lang');
    check(/<html[^>]* dir="ltr"/.test(html), 'dir');
    const one = (name, list) => {
      check(list.length === 1 && list[0].trim(), `${name}: ${list.length} found`);
      if (seen[name]) {
        check(!seen[name].has(list[0]), `same ${name} as ${seen[name].get(list[0])}`);
        seen[name].set(list[0], slug);
      }
      return list[0];
    };
    one('title', all(html.slice(0, html.indexOf('</head>')), /<title>(.*?)<\/title>/g));
    one('description', all(html, /<meta name="description" content="(.*?)"/g));
    one('h1', all(html, /<h1[^>]*>([\s\S]*?)<\/h1>/g));
    check(one('canonical', all(html, /<link rel="canonical" href="(.*?)"/g)) === url, 'canonical');
    check(!/<meta name="robots" content="[^"]*noindex/.test(html), 'noindex');
    check(
      !/hrefLang=/i.test(html.slice(0, html.indexOf('</head>'))),
      'hreflang on an English page',
    );
    check(/<meta property="og:image" content="https:/.test(html), 'share image');
    check(/og:image:width/.test(html) && /og:image:alt/.test(html), 'share image size and alt');
    check(sitemap.includes(`<loc>${url}</loc>`), 'not in the sitemap');
    links.set(slug, all(main, /<a [^>]*href="\/en\/([^"#?]*)"/g));

    const graph = all(html, /<script type="application\/ld\+json">([\s\S]*?)<\/script>/g).flatMap(
      (s) => JSON.parse(s)['@graph'] ?? [],
    );
    const type = (t) => graph.filter((n) => n['@type'] === t);
    check(type('BreadcrumbList').length === 1, 'one BreadcrumbList');
    check(type(c ? 'WebPage' : 'CollectionPage')[0]?.url === url, 'page node');
    check(!JSON.stringify(graph).includes('aggregateRating'), 'rating');

    if (!c) {
      const listed = type('CollectionPage')[0].mainEntity.itemListElement.map((i) => i.url);
      check(listed.length === calculators.length, `${listed.length} in ItemList`);
      return;
    }
    const has = (s, what) =>
      check(flat.includes(s.replace(/\s+/g, ' ')), `${what} not in the HTML`);
    has(c.question, 'question');
    has(c.answer, 'answer');
    has(c.limits, 'limits');
    for (const [, rule] of c.how) has(rule, `rule "${rule}"`);
    for (const f of c.faq) has(f.a, `answer to "${f.q}"`);
    for (const e of c.examples) for (const l of e.lines) has(l, `example line "${l}"`);
    for (const q of type('FAQPage')[0]?.mainEntity ?? []) has(q.name, `FAQ "${q.name}"`);
    check(type('FAQPage')[0]?.mainEntity.length > 0, 'FAQ of its own');
    check(type('WebApplication').length === 1, 'one WebApplication');
  }),
);

for (const c of calculators) {
  const from = [...links].filter(([slug, to]) => slug !== c.slug && to.includes(c.slug));
  if (!links.get('calculators').includes(c.slug)) problems.push(`${c.slug}: not on the index page`);
  if (from.length !== calculators.length)
    problems.push(`${c.slug}: linked from ${from.length} of ${calculators.length} pages`);
  if (!links.get(c.slug).includes('calculators')) problems.push(`${c.slug}: no link to the index`);
}
await Promise.all(
  ['ta', 'hi', 'ar', 'de', 'id'].map(async (l) => {
    const { status } = await get(`/${l}/rent-split-calculator`);
    if (status === 200) problems.push(`/${l} serves an English calculator`);
  }),
);

assert.deepEqual(problems, []);
console.log(`${paths.length} pages checked, no problems.`);
