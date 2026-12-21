import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';

import { CompareShell, compareJsonLd, comparePageUrl } from '@/components/compare-page';
import { FaqSection, infoCard, infoH2 } from '@/components/info-page';
import { apps, areas, CHECKED, rows, type TCell, type Verdict } from '@/content/comparison-table';
import { isLocale } from '@/i18n/config';
import { getDictionary } from '@/i18n/dictionaries';
import { socialMetadata } from '@/lib/compare-seo';
import { absoluteUrl } from '@/lib/site';

// English only, like the other compare pages: only /en is built.
export const dynamicParams = false;

export function generateStaticParams() {
  return [{ locale: 'en' }];
}

const path = '/expense-splitting-app-comparison';
const title = 'Expense splitting apps compared: one table, 7 apps';
const description = `Waves, Splitwise, Tricount, Settle Up, Splid, Kittysplit and Cashinator in one sourced table: cost, accounts, ads, offline, currencies, receipts, export. Checked ${CHECKED}.`;

export const metadata: Metadata = socialMetadata({ title, description, path });

const mark: Record<Verdict, string> = { Yes: '✓', Partly: '~', No: '✗', Unclear: '?' };

const srcId = (appId: string, i: number) => `src-${appId}-${i + 1}`;

function Cell({ appId, cell }: { appId: string; cell: TCell }) {
  return (
    <>
      <span className="font-semibold text-ink">
        <span aria-hidden="true">{mark[cell.v]} </span>
        {cell.v}
      </span>
      <span className="mt-1 block text-ink-2">
        {cell.n}
        {cell.s?.map((i) => (
          <a
            key={i}
            href={`#${srcId(appId, i)}`}
            className="ms-1 align-super text-[0.65rem] text-blue"
            aria-label={`Source ${i + 1}`}
          >
            [{i + 1}]
          </a>
        ))}
      </span>
    </>
  );
}

function Table({ list }: { list: typeof rows }) {
  return (
    <div className="mt-3 overflow-x-auto rounded-xl shadow-[var(--w-shadow-sm)]">
      <table className="w-full min-w-[78rem] border-collapse bg-surface text-left text-[0.78rem]">
        <thead>
          <tr className="border-b border-line text-ink">
            <th scope="col" className="sticky start-0 z-10 w-36 bg-surface px-3 py-3 font-semibold">
              Criterion
            </th>
            {apps.map((a) => (
              <th key={a.id} scope="col" className="w-48 px-3 py-3 font-semibold">
                {a.name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {list.map((r) => (
            <tr key={r.id} className="border-b border-line align-top last:border-0">
              <th
                scope="row"
                className="sticky start-0 z-10 bg-surface px-3 py-3 font-medium text-ink"
              >
                {r.label}
              </th>
              {apps.map((a) => (
                <td key={a.id} className="px-3 py-3">
                  <Cell appId={a.id} cell={r.cells[a.id]} />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const faq = [
  {
    q: 'Which expense splitting app is free?',
    a: 'All seven have a free way to start. Tricount lists no ads and no paid tier; Splid, Kittysplit, Cashinator, Splitwise and Settle Up each have paid extras, and Waves Free is supported by ads. The table says what is paid in each.',
  },
  {
    q: 'Which app works without an account?',
    a: 'From the sources we read: Splid, Kittysplit and Cashinator say no account is needed, and Tricount can be tried without signing up. Joining a Waves group needs a free account.',
  },
  {
    q: 'Which apps work offline?',
    a: 'Waves, Splitwise, Tricount, Settle Up, Splid and Cashinator list offline entry. Kittysplit does not say, so it is marked Unclear.',
  },
  {
    q: 'Who made this comparison?',
    a: `The makers of Waves, so it is not an independent test. Every cell for another app cites a public page we read on ${CHECKED}, and where a page did not say, the cell says Unclear rather than No.`,
  },
  {
    q: 'Is there an overall score?',
    a: 'No. The best app depends on the group: how many people, how many currencies, whether anyone minds ads, and whether everyone will install an app.',
  },
];

export default async function ComparisonHub({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale) || locale !== 'en') notFound();
  const t = await getDictionary('en');

  const base = compareJsonLd({
    path,
    name: title,
    crumbs: [
      { name: 'Waves', path: '' },
      { name: 'Compare', path: '/compare' },
      { name: 'Expense splitting app comparison', path },
    ],
    faq,
    description,
  });
  const jsonLd = {
    ...base,
    '@graph': [
      ...base['@graph'],
      {
        '@type': 'ItemList',
        name: title,
        itemListElement: apps.map((a, i) => ({
          '@type': 'ListItem',
          position: i + 1,
          name: a.name,
          url: comparePageUrl(a.vs ?? '/compare'),
        })),
      },
    ],
  };

  const h2 = infoH2;
  const li = 'text-[0.9rem] leading-[1.6] text-ink-2';
  const href = (u: string) => (u.startsWith('/') ? absoluteUrl(u) : u);

  return (
    <CompareShell t={t} jsonLd={jsonLd} current>
      <article className="pt-4">
        <nav aria-label="Breadcrumb" className="text-[0.8rem] text-ink-3">
          <Link href="/en" className="hover:text-ink">
            Waves
          </Link>{' '}
          <span aria-hidden="true">/</span>{' '}
          <Link href="/en/compare" className="hover:text-ink">
            Compare
          </Link>{' '}
          <span aria-hidden="true">/</span>{' '}
          <span aria-current="page">Expense splitting apps compared</span>
        </nav>
        <h1 className="display mt-6 text-[clamp(2rem,4.5vw,3.25rem)] text-ink">
          Expense splitting apps compared
        </h1>
        <p className="mt-4 max-w-3xl text-base leading-relaxed text-ink-2">
          Seven apps, sixteen criteria, one table. Each cell says Yes, Partly, No or Unclear, with a
          short note and a link to the page it came from. There is no overall score.
        </p>
        <p className="mt-2 text-base font-medium text-ink">
          We make Waves, one of the apps in this table. This is not an independent test.
        </p>

        <section className="mt-10" aria-labelledby="glance-h">
          <h2 id="glance-h" className={h2}>
            At a glance
          </h2>
          <p className={`mt-2 ${li}`}>
            Yes (✓) means listed in full; Partly (~) means it needs a paid plan, has a limit, or
            covers only part; No (✗) means the source says it is not offered; Unclear (?) means the
            sources we read do not say. Other apps checked {CHECKED}. The last five rows are
            features Waves has; Unclear there means the other app does not list them.
          </p>
          <Table list={rows} />
        </section>

        <section className="mt-10" aria-labelledby="detail-h">
          <h2 id="detail-h" className={h2}>
            In detail
          </h2>
          {areas.map(([area, blurb]) => (
            <div key={area} className="mt-6">
              <h3 className="text-[1.05rem] font-semibold text-ink">{area}</h3>
              <p className={`mt-1 ${li}`}>{blurb}</p>
              <Table list={rows.filter((r) => r.area === area)} />
            </div>
          ))}
        </section>

        <section className="mt-10" aria-labelledby="vs-h">
          <h2 id="vs-h" className={h2}>
            Waves side by side with one app
          </h2>
          <ul className="mt-3 grid gap-3 sm:grid-cols-2">
            {apps
              .filter((a) => a.vs)
              .map((a) => (
                <li key={a.id} className={`${infoCard} ${li}`}>
                  <Link href={a.vs!} className="font-semibold text-blue underline">
                    Waves vs {a.name}
                  </Link>
                </li>
              ))}
          </ul>
        </section>

        <FaqSection faq={faq} />

        <section className="mt-10" aria-labelledby="method-h">
          <h2 id="method-h" className={h2}>
            How we checked
          </h2>
          <ol className="mt-3 list-decimal space-y-2 ps-5">
            <li className={li}>
              The facts for the six other apps come from their own public sites and App Store
              listings, read on {CHECKED}. We did not install or test them.
            </li>
            <li className={li}>
              Waves facts come from our own app and plans. Free is ad-supported (ads sit outside the
              money screens), so No ads is Partly, not Yes. Today the first 2 groups are free and
              later groups cost credits on Free.
            </li>
            <li className={li}>
              If a page did not say, the cell is Unclear, never No. A cell is No only where a source
              says so.
            </li>
            <li className={li}>
              Plans, prices and features change. Check the app’s own site before you decide, and
              tell us if something is out of date.
            </li>
            <li className={li}>
              Waves is not affiliated with the other vendors; trademarks belong to their owners.
              Format inspired by Cashinator’s own comparison, which is also published by an app
              maker.
            </li>
          </ol>
        </section>

        <section className="mt-10" aria-labelledby="sources-h">
          <h2 id="sources-h" className={h2}>
            Sources (checked {CHECKED})
          </h2>
          {apps.map((a) => (
            <div key={a.id} className="mt-4">
              <h3 className="text-[0.95rem] font-semibold text-ink">{a.name}</h3>
              <ol className="mt-1 list-decimal space-y-1 ps-5">
                {a.sources.map((s, i) => (
                  <li key={s.url} id={srcId(a.id, i)} className={li}>
                    <a href={href(s.url)} rel="noopener" className="text-blue underline">
                      {s.label}
                    </a>
                  </li>
                ))}
              </ol>
            </div>
          ))}
        </section>
      </article>
    </CompareShell>
  );
}
