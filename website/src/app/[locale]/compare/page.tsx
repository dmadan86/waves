import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';

import { CompareShell, comparePageUrl, TickList } from '@/components/compare-page';
import { AttributedLink } from '@/components/attributed-link';
import { ArrowRight } from '@/components/icons';
import { PhonePair } from '@/components/phone-pair';
import { ResourceList } from '@/components/resource-list';
import { CHECKED_MONTH, competitors, compareSlug, disclaimer } from '@/content/competitors';
import { isLocale } from '@/i18n/config';
import { getDictionary } from '@/i18n/dictionaries';
import { socialMetadata } from '@/lib/compare-seo';
import { site } from '@/lib/site';

export const dynamicParams = false;

export function generateStaticParams() {
  return [{ locale: 'en' }];
}

const title = 'Compare Waves with other split-expense apps';
const description =
  'Side-by-side comparisons of Waves with split apps, UPI apps and spreadsheets, with sources and an honest note on where each is better.';

export const metadata: Metadata = socialMetadata({ title, description, path: '/compare' });

/** The hub's app list, grouped by what each one is. */
const groups = [
  {
    id: 'splitters',
    title: 'Split-expense apps',
    note: 'Apps made for sharing costs',
    slugs: [
      'splitwise',
      'tricount',
      'settle-up',
      'splid',
      'spliit',
      'kittysplit',
      'cashinator',
      'splitkaro',
      'godutch',
    ],
  },
  {
    id: 'payments',
    title: 'Splitting inside a payments app',
    note: 'Group features in apps that move money',
    slugs: ['venmo', 'beem', 'gopay-split-bill', 'dana-split-bill', 'google-pay', 'phonepe'],
  },
  {
    id: 'other',
    title: 'Other ways people keep track',
    note: 'Budget and travel apps, and the manual way',
    slugs: ['money-manager', 'travelspend', 'spreadsheets'],
  },
];
// A comparison added later but not placed in a group still shows, under the last one.
const placed = new Set(groups.flatMap((g) => g.slugs));
groups.at(-1)!.slugs.push(...competitors.filter((c) => !placed.has(c.slug)).map((c) => c.slug));

const ticks = ['No daily limits', 'Venmo, Zelle, UPI', 'Scan receipts', 'Works globally'];

const highlights = [
  {
    title: 'Daily limits',
    symbol: '∞',
    body: 'No limit on groups, people or expenses.',
    pill: 'Waves: Unlimited expenses',
  },
  {
    title: 'Receipt scanning',
    symbol: '▤',
    body: 'Scan receipts to add expenses.',
    pill: 'Waves: 2 credits a scan',
  },
  {
    title: 'Payment apps',
    symbol: '↗',
    body: 'Settle with the exact amount filled in.',
    pill: 'Waves: Venmo, Zelle, Cash App, UPI',
  },
  {
    title: 'Multiple currencies',
    symbol: '◎',
    body: 'Every ISO 4217 currency, free.',
    pill: 'Waves: Free',
  },
  {
    title: 'Export / import',
    symbol: '↓',
    body: 'Export your data or bring a Splitwise CSV.',
    pill: 'Waves: JSON, CSV and PDF export, Splitwise CSV import',
  },
];

const choosing = [
  {
    title: 'If the group already lives in one payments app',
    body: 'Payment apps such as Venmo, Google Pay and PhonePe can split a single payment well. A dedicated splitter earns its place when the same people share costs for weeks or months, in more than one currency, or when not everyone uses the same payment app.',
  },
  {
    title: 'If you add a lot of expenses',
    body: 'Check the free plan for a daily cap on new expenses, a limit on people in a group, or ads on the screens you use most. On Waves Free, people, expenses, currencies, splits and settling up are unlimited; a few extras such as receipt scans past the monthly allowance use credits.',
  },
  {
    title: 'If you travel or lose signal',
    body: 'Offline entry matters on flights, in the mountains and abroad. Waves saves every expense on the phone first and syncs when you are back online. Several other apps work offline too, and each comparison says which.',
  },
  {
    title: 'If open source or privacy matters',
    body: 'Waves is open source under AGPL-3.0, never sells data, and says plainly that the shared ledger on its server is not end-to-end encrypted. Spliit is open source too; the comparison covers where each is better.',
  },
];

export default async function CompareIndex({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale) || locale !== 'en') notFound();
  const t = await getDictionary('en');

  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Waves', item: comparePageUrl('') },
          { '@type': 'ListItem', position: 2, name: 'Compare', item: comparePageUrl('/compare') },
        ],
      },
      {
        '@type': 'ItemList',
        itemListElement: competitors.map((c, i) => ({
          '@type': 'ListItem',
          position: i + 1,
          name: `Waves vs ${c.name}`,
          url: comparePageUrl(`/compare/${compareSlug(c)}`),
        })),
      },
    ],
  };

  return (
    <CompareShell t={t} jsonLd={jsonLd} current>
      <section className="relative grid items-center gap-6 overflow-hidden rounded-xl bg-[radial-gradient(ellipse_at_85%_40%,rgb(31_99_242_/_0.09),transparent_65%)] pt-6 lg:grid-cols-[1.05fr_1fr] lg:pt-10">
        <div className="relative z-10 pb-6 lg:pb-12">
          <p className="text-xs font-semibold tracking-[0.18em] text-blue uppercase">
            Compare expense splitting apps
          </p>
          <h1 className="display mt-4 text-[clamp(2.5rem,5vw,4rem)] text-ink">
            Find the right app
            <br />
            <span className="text-blue">for your group</span>
          </h1>
          <p className="mt-5 max-w-lg text-base leading-relaxed text-ink-2">
            How Waves stacks up against the apps and habits people use to split money, with the
            places each one is better. Every competitor fact is from their public site or store
            listing, and sourced at the bottom of its page.
          </p>
          <TickList items={ticks} />
        </div>
        <div className="relative mx-auto w-full max-w-[26rem] pb-4">
          <PhonePair
            eager
            alt="Two Waves phone screens: a Lisbon trip group with its expenses, and a dinner added by voice, split four ways"
          />
        </div>
      </section>

      <p className="mt-6 text-sm text-ink-2">
        <Link
          href="/en/expense-splitting-app-comparison"
          className="font-semibold text-blue underline"
        >
          Compare 8 apps in one table
        </Link>
        {' · '}
        <Link href="/en/best-bill-splitting-apps" className="font-semibold text-blue underline">
          See all apps in one roundup
        </Link>
        {' · '}
        <Link href="/en/best-travel-expense-apps" className="font-semibold text-blue underline">
          Best apps for travel expenses
        </Link>
      </p>

      <nav aria-label="Choose an app to compare" className="mt-4 space-y-10">
        {groups.map((group) => (
          <section key={group.title} aria-labelledby={`group-${group.id}`}>
            <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
              <h2
                id={`group-${group.id}`}
                className="text-xl font-semibold tracking-tight text-ink"
              >
                {group.title}
              </h2>
              <p className="text-sm text-ink-3">{group.note}</p>
            </div>
            <ul className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {group.slugs.map((slug) => {
                const c = competitors.find((x) => x.slug === slug);
                if (!c) return null;
                return (
                  <li key={c.slug}>
                    <Link
                      href={`/en/compare/${compareSlug(c)}`}
                      className="group flex h-full flex-col rounded-xl border border-line bg-surface p-5 transition-colors hover:border-accent/60 hover:bg-chip"
                    >
                      <span className="flex items-center gap-3">
                        <span
                          aria-hidden="true"
                          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-chip text-lg font-semibold text-ink-2 group-hover:bg-raise"
                        >
                          {c.name.charAt(0)}
                        </span>
                        <span className="min-w-0 flex-1 text-lg font-bold text-ink">
                          <span className="sr-only">Waves vs </span>
                          {c.name}
                        </span>
                        <ArrowRight className="h-5 w-5 shrink-0 text-ink-3 transition-transform group-hover:translate-x-0.5 group-hover:text-accent rtl:rotate-180" />
                      </span>
                      <span className="mt-3 block text-sm leading-relaxed text-ink-2">
                        {c.blurb}
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </nav>

      <section aria-labelledby="highlights-heading" className="pt-12 sm:pt-16">
        <div className="text-center">
          <p className="text-xs font-semibold tracking-[0.18em] text-blue uppercase">
            Quick comparison
          </p>
          <h2
            id="highlights-heading"
            className="mt-2 text-4xl font-bold tracking-[-0.04em] text-ink sm:text-5xl"
          >
            How Waves compares
          </h2>
          <p className="mt-3 text-base leading-relaxed text-ink-2">
            See the Waves features at a glance. Choose an app above for a detailed comparison.
          </p>
        </div>
        <ul className="mt-7 grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
          {highlights.map((feature) => (
            <li
              key={feature.title}
              className="flex flex-col items-center rounded-xl border border-line bg-surface p-4 text-center"
            >
              <span
                aria-hidden="true"
                className="flex h-14 w-14 items-center justify-center rounded-full bg-accent-wash text-3xl text-accent"
              >
                {feature.symbol}
              </span>
              <h3 className="mt-3 text-lg font-bold tracking-tight text-ink">{feature.title}</h3>
              <p className="mt-1 mb-4 text-sm leading-relaxed text-ink-2">{feature.body}</p>
              <p className="mt-auto flex w-full items-start justify-center gap-2 rounded-xl bg-chip p-3 text-xs leading-relaxed text-ink">
                <span
                  aria-hidden="true"
                  className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-accent text-accent-ink"
                >
                  ✓
                </span>
                <span>{feature.pill}</span>
              </p>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="choose-heading" className="mx-auto mt-14 max-w-3xl">
        <h2
          id="choose-heading"
          className="text-[1.25rem] font-semibold tracking-[-0.02em] text-ink"
        >
          How to choose an expense splitting app
        </h2>
        <p className="mt-3 text-[0.95rem] leading-[1.6] text-ink-2">
          Every app here does the basic job: record who paid, split it, and show who owes whom. The
          differences are in the limits on the free plan, how you settle up, whether it works
          without signal, and who can see your data. Each comparison page sets the two apps side by
          side in a table, lists where Waves is ahead and where the other app is better, and shows
          how to move a group across. Competitor facts come from their public site or store listing,
          and the date they were last checked is on each page.
        </p>
        <ul className="mt-4 space-y-3">
          {choosing.map((item) => (
            <li
              key={item.title}
              className="rounded-xl bg-surface px-5 py-4 shadow-[var(--w-shadow-sm)]"
            >
              <h3 className="text-[0.95rem] font-semibold text-ink">{item.title}</h3>
              <p className="mt-1 text-[0.9rem] leading-[1.6] text-ink-2">{item.body}</p>
            </li>
          ))}
        </ul>
        <ResourceList
          id="brief-heading"
          heading="Each comparison in brief"
          items={competitors.map((c) => ({
            href: `/en/compare/${compareSlug(c)}`,
            title: `Waves vs ${c.name}`,
            body: c.summary.join(' '),
          }))}
        />
      </section>

      <section className="mt-10 rounded-xl border border-line bg-surface px-6 py-9 sm:px-9">
        <h2 className="text-3xl font-bold tracking-tight text-ink sm:text-4xl">
          Find your flow with Waves
        </h2>
        <p className="mt-3 text-sm text-ink-2">Keep your groups, expenses and balances together.</p>
        <AttributedLink
          href={site.appUrl}
          kind="web"
          placement="compare-index-cta"
          className="mt-6 inline-flex min-h-12 items-center justify-center gap-2 rounded-sm bg-accent px-6 text-sm font-semibold text-accent-ink transition-opacity hover:opacity-90"
        >
          Try Waves free <ArrowRight className="h-4 w-4" />
        </AttributedLink>
        <TickList items={ticks} />
      </section>
      <p className="mt-6 text-xs text-ink-3">Last checked {CHECKED_MONTH}</p>
      <p className="mt-6 text-[0.9rem] text-ink-2">
        Looking for the biggest name?{' '}
        <Link href="/en/alternatives/splitwise-alternative" className="text-accent hover:underline">
          Splitwise alternative
        </Link>
        .
      </p>
      <p className="mt-6 text-[0.78rem] leading-[1.6] text-ink-3">{disclaimer}</p>
    </CompareShell>
  );
}
