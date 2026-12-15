import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';

import { AttributedLink } from '@/components/attributed-link';
import { CompareShell, comparePageUrl } from '@/components/compare-page';
import { ArrowRight } from '@/components/icons';
import { StoreBadges } from '@/components/store-badges';
import { apps, byRowSlug, cell, slugs, text, wavesCells } from '@/content/best-apps';
import { CHECKED_MONTH, CHECKED_ON, compareSlug, disclaimer } from '@/content/competitors';
import { isLocale } from '@/i18n/config';
import { getDictionary } from '@/i18n/dictionaries';
import { socialMetadata } from '@/lib/compare-seo';
import { site } from '@/lib/site';
import { organizationNode } from '@/lib/structured-data';

export const dynamicParams = false;

export function generateStaticParams() {
  return [{ locale: 'en' }];
}

const title = 'Best bill splitting apps in 2026: free options compared';
const description =
  'An honest roundup of free bill splitting apps: Waves, Splitwise, Tricount, Settle Up, Splid, Spliit, Splitkaro and Venmo Groups, with who each suits and where each falls short.';

export const metadata: Metadata = socialMetadata({
  title,
  description,
  path: '/best-bill-splitting-apps',
});

const first = (c: ReturnType<typeof byRowSlug>, features: string[]) => {
  for (const f of features) {
    const v = cell(c, f);
    if (v !== undefined) return text(v);
  }
  return 'Not listed';
};

const tableRows = slugs.map((slug) => {
  const c = byRowSlug(slug);
  const platforms = text(cell(c, 'Platforms'));
  const price = text(cell(c, 'Price'));
  return {
    name: c.name,
    cells: [
      first(c, ['Free plan limits', 'Ads and limits', 'Group size', 'Price']),
      first(c, ['Ads', 'Ads and limits']),
      first(c, ['Multi-currency']),
      first(c, ['Receipt scanning']),
      first(c, ['Works offline']),
      /web/i.test(platforms) ? 'Yes' : 'Not listed',
      /open source/i.test(price) ? 'Yes' : 'Not listed',
    ],
  };
});
const wavesRow = {
  name: 'Waves',
  cells: [
    wavesCells.limits,
    wavesCells.ads,
    wavesCells.currency,
    wavesCells.receipts,
    wavesCells.offline,
    /web/i.test(wavesCells.platforms) ? 'Yes' : 'Not listed',
    'Yes (AGPL-3.0)',
  ],
};
const heads = [
  'Free plan',
  'Ads',
  'Currencies',
  'Receipt scanning',
  'Works offline',
  'Web app',
  'Open source',
];

const differs = [
  [
    'Free limits',
    `Splitwise has a daily limit on new expenses on its free plan. Tricount lists no ads and no daily cap, and Venmo Groups caps a group at 30 members. Waves: ${wavesCells.limits}.`,
  ],
  [
    'Ads',
    `Settle Up's free version contains ads and Premium removes them. Tricount and Spliit list none. Waves: ${wavesCells.ads}.`,
  ],
  [
    'Itemised bills and receipts',
    `Splitwise scanning is Pro only, Spliit has an AI receipt scan in beta on the web, and Settle Up and Tricount list receipt photos rather than scanning. Waves: ${wavesCells.receipts}.`,
  ],
  [
    'Currencies',
    `Splid lists 150+ currencies with automatic conversion, and Splitwise lists 100+ with conversion on Pro. Waves: ${wavesCells.currency}.`,
  ],
  [
    'Sign-up',
    `Tricount can be tried without signing up, Splid needs no sign-up and Spliit needs no account. Venmo Groups needs a Venmo account. Waves: ${wavesCells.signup}.`,
  ],
];

const faq = [
  {
    q: 'What is the best free bill splitting app?',
    a: 'It depends on the group. Tricount, Splid and Spliit list no ads or no sign-up on their free versions, Splitwise is the one friends most often already have, and Waves has no limit on people or expenses on Free. The comparison above says where each one falls short.',
  },
  {
    q: 'Do bill splitting apps have limits on the free plan?',
    a: 'Some do. Splitwise has a daily limit on new expenses on its free plan, Settle Up has ads on its free version, and Splitkaro lists 3 scans a month on Free. Check each app’s own page, because plans change.',
  },
  {
    q: 'Which app works without signing up?',
    a: 'Tricount can be tried without signing up, Splid needs no sign-up and Spliit needs no account. Waves lets a friend open a group link in a browser, but joining needs a free account.',
  },
  {
    q: 'Which app is best for trips abroad?',
    a: 'Look for offline entry and currency handling. Splid lists 150+ currencies, Settle Up and Tricount handle several currencies, and Waves supports every ISO 4217 currency, free, with a rate you can fix per bill, person or trip, and works offline.',
  },
  {
    q: 'Is Waves free?',
    a: `Yes to start. ${wavesCells.limits}. Free is ad-supported, and Pro removes ads.`,
  },
  {
    q: 'Which app is open source?',
    a: 'Spliit and Waves are both open source. Waves is under the AGPL-3.0 licence, and its code is on GitHub.',
  },
  {
    q: 'Are these comparisons up to date?',
    a: `Competitor details are from their public sites and app-store listings as of ${CHECKED_ON}. Plans and prices change, so check an app’s own site before you decide.`,
  },
];

const picks = [
  ['Everyone already has Splitwise', 'Stay where your friends are.'],
  ['A US group that all uses Venmo', 'Venmo Groups keeps tracking and paying in one place.'],
  ['One trip, nothing to set up', 'Tricount or Splid: no ads or no sign-up, and light to learn.'],
  ['You want open source and no account', 'Spliit.'],
  ['A group in India that pays by UPI', 'Splitkaro, or Waves if you also want voice and scanning.'],
  [
    'No daily cap, with scanning, voice and offline in one app',
    'Waves, as long as ads on the free plan are fine with you.',
  ],
];

export default async function BestAppsPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale) || locale !== 'en') notFound();
  const t = await getDictionary('en');
  const path = '/best-bill-splitting-apps';
  const names = ['Waves', ...slugs.map((s) => byRowSlug(s).name)];

  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      organizationNode(),
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { name: 'Waves', path: '' },
          { name: 'Compare', path: '/compare' },
          { name: 'Best bill splitting apps', path },
        ].map((c, i) => ({
          '@type': 'ListItem',
          position: i + 1,
          name: c.name,
          item: comparePageUrl(c.path),
        })),
      },
      {
        '@type': 'ItemList',
        name: title,
        itemListElement: names.map((name, i) => ({
          '@type': 'ListItem',
          position: i + 1,
          name,
          url:
            i === 0
              ? comparePageUrl('/compare')
              : comparePageUrl(`/compare/${compareSlug(byRowSlug(slugs[i - 1]))}`),
        })),
      },
      {
        '@type': 'FAQPage',
        mainEntity: faq.map((f) => ({
          '@type': 'Question',
          name: f.q,
          acceptedAnswer: { '@type': 'Answer', text: f.a },
        })),
      },
    ],
  };
  const h2 = 'text-[1.25rem] font-semibold tracking-[-0.02em] text-ink';
  const card = 'rounded-xl bg-surface px-4 py-3 shadow-[var(--w-shadow-sm)]';
  const li = 'text-[0.9rem] leading-[1.6] text-ink-2';
  const lists = (pros: string[], cons: string[]) => (
    <div className="mt-3 grid gap-3 sm:grid-cols-2">
      <div>
        <h4 className="text-[0.85rem] font-semibold text-ink">Pros</h4>
        <ul className="mt-1 list-disc space-y-1 ps-5">
          {pros.map((p) => (
            <li key={p} className={li}>
              {p}
            </li>
          ))}
        </ul>
      </div>
      <div>
        <h4 className="text-[0.85rem] font-semibold text-ink">Cons</h4>
        <ul className="mt-1 list-disc space-y-1 ps-5">
          {cons.map((p) => (
            <li key={p} className={li}>
              {p}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );

  return (
    <CompareShell t={t} jsonLd={jsonLd} current>
      <article className="mx-auto max-w-4xl pt-4">
        <nav aria-label="Breadcrumb" className="text-[0.8rem] text-ink-3">
          <Link href="/en" className="hover:text-ink">
            Waves
          </Link>{' '}
          <span aria-hidden="true">/</span>{' '}
          <Link href="/en/compare" className="hover:text-ink">
            Compare
          </Link>{' '}
          <span aria-hidden="true">/</span>{' '}
          <span aria-current="page">Best bill splitting apps</span>
        </nav>
        <h1 className="display mt-6 text-[clamp(2rem,4.5vw,3.25rem)] text-ink">
          Best bill splitting apps in 2026: free options compared
        </h1>
        <p className="mt-4 text-base leading-relaxed text-ink-2">
          A bill splitting app keeps track of who paid for what in a group, works out who owes whom,
          and helps you settle up. The free ones differ in limits, ads, scanning and sign-up.
        </p>
        <p className="mt-2 text-base font-medium text-ink">We make Waves, one of the apps below.</p>

        <section className="mt-10" aria-labelledby="short-h">
          <h2 id="short-h" className={h2}>
            The short answer
          </h2>
          <ul className="mt-3 space-y-2">
            <li className={`${card} ${li}`}>
              <strong className="text-ink">Waves</strong>: no limit on people or expenses on Free,
              with scanning, voice entry, offline use and a hand-off to your payment app. It is
              newer and smaller than the best-known apps.
            </li>
            {slugs.map((s) => (
              <li key={s} className={`${card} ${li}`}>
                <strong className="text-ink">{byRowSlug(s).name}</strong>: {apps[s].short}
              </li>
            ))}
          </ul>
        </section>

        <section className="mt-10" aria-labelledby="differs-h">
          <h2 id="differs-h" className={h2}>
            What actually differs
          </h2>
          <ul className="mt-3 space-y-3">
            {differs.map(([k, v]) => (
              <li key={k} className={card}>
                <h3 className="text-[0.95rem] font-semibold text-ink">{k}</h3>
                <p className={`mt-1 ${li}`}>{v}</p>
              </li>
            ))}
          </ul>
        </section>

        <section className="mt-10" aria-labelledby="table-h">
          <h2 id="table-h" className={h2}>
            Side by side
          </h2>
          <div className="mt-3 overflow-x-auto rounded-xl shadow-[var(--w-shadow-sm)]">
            <table className="w-full min-w-[56rem] border-collapse bg-surface text-left text-[0.8rem]">
              <thead>
                <tr className="border-b border-line text-ink">
                  <th scope="col" className="px-3 py-3 font-semibold">
                    App
                  </th>
                  {heads.map((h) => (
                    <th key={h} scope="col" className="px-3 py-3 font-semibold">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {[wavesRow, ...tableRows].map((r) => (
                  <tr key={r.name} className="border-b border-line align-top last:border-0">
                    <th scope="row" className="px-3 py-3 font-medium text-ink">
                      {r.name}
                    </th>
                    {r.cells.map((c, i) => (
                      <td key={i} className="px-3 py-3 text-ink-2">
                        {c}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-2 text-[0.8rem] text-ink-3">
            “Not listed” means we did not find it in the sources we checked, not that it is missing.
          </p>
        </section>

        <section className="mt-10" aria-labelledby="waves-h">
          <h2 id="waves-h" className={h2}>
            Waves
          </h2>
          <div className={`mt-3 ${card}`}>
            <p className={li}>
              <strong className="text-ink">Best for</strong> groups that want no daily cap, with
              receipt scanning, voice entry, offline use and a hand-off to the payment app they
              already use.
            </p>
            {lists(
              [
                `Currencies: ${wavesCells.currency}`,
                `Works offline: ${wavesCells.offline}`,
                `Receipt scanning: ${wavesCells.receipts}`,
                'Open source under the AGPL-3.0 licence',
              ],
              [
                `Ads: ${wavesCells.ads}`,
                `Limits: ${wavesCells.limits}`,
                `Privacy: ${wavesCells.privacy}`,
              ],
            )}
            <p className="mt-3 text-[0.85rem]">
              <AttributedLink
                href={site.appUrl}
                kind="web"
                placement="best-apps-waves"
                className="font-semibold text-blue underline"
              >
                Try Waves free
              </AttributedLink>
            </p>
          </div>
        </section>

        {slugs.map((s) => {
          const c = byRowSlug(s);
          const a = apps[s];
          return (
            <section key={s} className="mt-10" aria-labelledby={`${s}-h`}>
              <h2 id={`${s}-h`} className={h2}>
                {c.name}
              </h2>
              <div className={`mt-3 ${card}`}>
                <p className={li}>
                  <strong className="text-ink">Best for</strong> {a.bestFor}
                </p>
                {lists(a.pros, a.cons)}
                <p className="mt-3 text-[0.85rem] text-ink-2">
                  <Link href={`/en/compare/${compareSlug(c)}`} className="text-blue underline">
                    Waves vs {c.name}
                  </Link>
                  {' · Sources: '}
                  {c.sources.slice(0, 2).map((src, i) => (
                    <span key={src.url}>
                      {i ? ', ' : ''}
                      <a href={src.url} rel="noopener" className="text-blue underline">
                        {src.label}
                      </a>
                    </span>
                  ))}
                </p>
              </div>
            </section>
          );
        })}

        <section className="mt-10" aria-labelledby="pick-h">
          <h2 id="pick-h" className={h2}>
            Which one should you pick?
          </h2>
          <ul className="mt-3 space-y-3">
            {picks.map(([k, v]) => (
              <li key={k} className={card}>
                <h3 className="text-[0.95rem] font-semibold text-ink">{k}</h3>
                <p className={`mt-1 ${li}`}>{v}</p>
              </li>
            ))}
          </ul>
        </section>

        <section className="mt-10" aria-labelledby="faq-h">
          <h2 id="faq-h" className={h2}>
            Questions
          </h2>
          <dl className="mt-3 space-y-3">
            {faq.map((f) => (
              <div key={f.q} className={card}>
                <dt className="text-[0.95rem] font-semibold text-ink">{f.q}</dt>
                <dd className={`mt-1 ${li}`}>{f.a}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section className="mt-10 rounded-lg bg-[#102442] px-6 py-8 text-white sm:px-9">
          <h2 className="text-2xl font-bold tracking-tight">Try Waves with your group</h2>
          <p className="mt-3 text-sm text-slate-200">
            Free to start. Waves is not a bank and never holds your money.
          </p>
          <StoreBadges t={t.stores} className="mt-5" />
          <AttributedLink
            href={site.appUrl}
            kind="web"
            placement="best-apps-cta"
            className="mt-4 inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-white underline underline-offset-4"
          >
            Or open the web app <ArrowRight className="h-4 w-4" />
          </AttributedLink>
        </section>

        <p className="mt-6 text-xs text-ink-3">Last checked {CHECKED_MONTH}</p>
        <p className="mt-2 text-[0.78rem] leading-[1.6] text-ink-3">{disclaimer}</p>
        <p className="mt-4 text-[0.9rem] text-ink-2">
          <Link href="/en/compare" className="text-blue underline">
            See every comparison
          </Link>
          .
        </p>
      </article>
    </CompareShell>
  );
}
