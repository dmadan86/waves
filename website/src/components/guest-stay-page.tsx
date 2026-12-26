import Image from 'next/image';
import Link from 'next/link';

import './guest-stay.css';
import { CalcCta, calcJsonLd } from '@/components/calc-page';
import { CompareShell, comparePageUrl } from '@/components/compare-page';
import {
  GuestStayCalculator,
  GuestStayProvider,
  UseExample,
} from '@/components/guest-stay-calculator';
import type { Calculator } from '@/content/calc-common';
import { bySlug, calculatorGroups } from '@/content/calculators';
import { getDictionary } from '@/i18n/dictionaries';
import { ROOM_LABEL, STAY_EXAMPLES, computeStay, stayMoney } from '@/lib/guest-stay';
import { orgId, websiteId } from '@/lib/structured-data';

const h2 = 'text-[1.5rem] leading-tight font-semibold tracking-[-0.02em] text-ink';
const body = 'mt-3 text-[1rem] leading-[1.65] text-ink-2';
const link = 'text-blue underline underline-offset-4';
const wrap = 'mx-auto w-[min(1100px,92vw)]';

const usd = (minor: number) => stayMoney(minor, 'USD');
/** "$1,800" for a typed whole amount in the fixed examples. */
const typed = (text: string) => `$${Number(text || 0).toLocaleString('en-US')}`;

// The table and its sentence come from the calculator's own code, so they cannot drift from it.
const examples = STAY_EXAMPLES.map((o) => ({ o, r: computeStay(o).result! }));
const first = examples[0];

const formulas: [string, string][] = [
  [
    'Rent',
    'monthly rent ÷ 30 nights ÷ everyone in the home × nights stayed × the room’s weight (full, half or a quarter)',
  ],
  ['Utilities', 'monthly utilities ÷ 30 nights ÷ everyone in the home × nights stayed'],
  ['Groceries', 'daily groceries for the home ÷ everyone in the home × nights stayed'],
];

const related: [string, string][] = [
  ['rent-split-calculator', 'Split a regular rent between roommates, equally or by room size.'],
  ['split-bill-calculator', 'Split any one bill equally, by shares or by percent.'],
  ['trip-expense-calculator', 'Share the costs of a trip and see who owes whom.'],
];

export async function GuestStayPage({ calc }: { calc: Calculator }) {
  const t = await getDictionary('en');
  const url = comparePageUrl(`/${calc.slug}`);
  const base = calcJsonLd(calc);
  const jsonLd = {
    ...base,
    '@graph': [
      ...base['@graph'],
      {
        '@type': 'WebPage',
        '@id': `${url}#page`,
        url,
        name: calc.title,
        description: calc.description,
        inLanguage: 'en',
        isPartOf: { '@type': 'WebSite', '@id': websiteId, name: 'Waves', url: comparePageUrl('') },
        publisher: { '@id': orgId },
      },
    ],
  };

  return (
    <CompareShell t={t} jsonLd={jsonLd} calculators mainClassName="gs relative overflow-clip pb-14">
      <GuestStayProvider>
        <Image
          src="/calculators/guest-stay-coast.webp"
          alt=""
          width={2172}
          height={724}
          sizes="(max-width: 800px) 520px, 940px"
          loading="eager"
          fetchPriority="low"
          className="gs-art"
        />
        <div className={`${wrap} relative`}>
          <div className="min-h-[8.75rem] pt-4 min-[801px]:min-h-[11.25rem] min-[801px]:pt-6">
            <nav aria-label="Breadcrumb" className="text-[0.8rem] text-ink-2">
              <Link href="/en" className="hover:text-ink">
                Waves
              </Link>{' '}
              <span aria-hidden="true">/</span>{' '}
              <Link href="/en/calculators" className="hover:text-ink">
                Calculators
              </Link>{' '}
              <span aria-hidden="true">/</span> <span aria-current="page">{calc.name}</span>
            </nav>
            <h1 className="mt-2.5 max-w-[62%] text-[clamp(1.75rem,3.6vw,2.875rem)] leading-[1.08] font-bold tracking-[-0.035em] text-ink min-[801px]:max-w-none">
              {calc.h1}
            </h1>
            <p className="mt-2 max-w-[62%] text-[0.95rem] leading-snug text-ink-2 min-[801px]:max-w-[34rem] min-[801px]:text-[1.0625rem]">
              {calc.intro}
            </p>
          </div>

          <div id="calculator" className="scroll-mt-4 pt-3">
            <GuestStayCalculator />
          </div>

          <div className="mx-auto mt-14 max-w-3xl">
            <section aria-labelledby="gs-how-much">
              <h2 id="gs-how-much" className={h2}>
                How much should a house guest contribute?
              </h2>
              <p className={body}>
                A guest can contribute their share of utilities and groceries for the nights they
                stay. If you include rent, Waves suggests a full per-person rent share for a private
                room, half for a shared room and a quarter for a sofa. The host and guest can agree
                on a different amount.
              </p>
            </section>

            <section className="mt-11" aria-labelledby="gs-works">
              <h2 id="gs-works" className={h2}>
                How does the guest stay calculator work?
              </h2>
              <p className={body}>
                Waves counts a month as 30 nights, counts the guest once, and divides household
                costs across everyone in the home. Each share is worked out like this:
              </p>
              <dl className="mt-3 space-y-2">
                {formulas.map(([name, how]) => (
                  <div
                    key={name}
                    className="rounded-[14px] border border-line bg-surface px-4 py-3"
                  >
                    <dt className="text-[0.95rem] font-semibold text-ink">{name}</dt>
                    <dd className="mt-0.5 text-[0.95rem] leading-[1.6] text-ink-2">{how}</dd>
                  </div>
                ))}
              </dl>
              <p className={body}>
                The room weights are Waves’ own estimates. They are not a legal requirement or a
                rule of etiquette.
              </p>
            </section>

            <section className="mt-11" aria-labelledby="gs-five">
              <h2 id="gs-five" className={h2}>
                What would a five-night stay cost?
              </h2>
              <p className={body}>
                With {Number(first.o.residents) + 1} people in the home, five nights of rent cost
                the guest {typed(first.o.rent)} × {first.o.nights} ÷ 30 ÷{' '}
                {Number(first.o.residents) + 1} = {usd(first.r.rent)}. Utilities add{' '}
                {usd(first.r.utilities)}, bringing the total to {usd(first.r.total)}.
              </p>
              <div
                role="region"
                aria-labelledby="gs-table"
                tabIndex={0}
                className="mt-4 overflow-x-auto rounded-[16px] border border-line bg-surface"
              >
                <table className="w-full min-w-[46rem] text-[0.9rem] tabular-nums">
                  <caption
                    id="gs-table"
                    className="px-4 pt-3 pb-2 text-start text-[0.85rem] leading-snug text-ink-2"
                  >
                    Two residents and one guest, {typed(first.o.rent)} monthly rent,{' '}
                    {typed(first.o.utilities)} monthly utilities, five nights, in US dollars.
                  </caption>
                  <thead>
                    <tr className="border-y border-line text-[0.8rem] text-ink-2">
                      <th scope="col" className="px-4 py-2.5 text-start font-medium">
                        Sleeping arrangement
                      </th>
                      {[
                        'Groceries per day',
                        'Guest rent',
                        'Guest utilities',
                        'Guest groceries',
                        'With rent',
                        'Without rent',
                      ].map((c) => (
                        <th key={c} scope="col" className="px-2 py-2.5 text-end font-medium">
                          {c}
                        </th>
                      ))}
                      <th scope="col" className="px-2 py-2.5">
                        <span className="sr-only">Try it</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {examples.map(({ o, r }, i) => (
                      <tr key={o.room} className="border-b border-line text-ink last:border-0">
                        <th scope="row" className="px-4 py-2 text-start font-semibold">
                          {ROOM_LABEL[o.room]}
                        </th>
                        <td className="px-2 text-end">{typed(o.groceries)}</td>
                        <td className="px-2 text-end">{usd(r.rent)}</td>
                        <td className="px-2 text-end">{usd(r.utilities)}</td>
                        <td className="px-2 text-end">{usd(r.groceries)}</td>
                        <td className="px-2 text-end font-semibold">{usd(r.total)}</td>
                        <td className="px-2 text-end font-semibold">{usd(r.utilitiesOnly)}</td>
                        <td className="px-2 text-end">
                          <UseExample index={i} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            <section className="mt-11" aria-labelledby="gs-faq">
              <h2 id="gs-faq" className={h2}>
                Common questions
              </h2>
              <div className="mt-3 divide-y divide-line rounded-[16px] border border-line bg-surface">
                {calc.faq.map((f) => (
                  <details key={f.q} className="group px-4">
                    <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 py-3 text-[0.98rem] font-semibold text-ink [&::-webkit-details-marker]:hidden">
                      {f.q}
                      <span
                        aria-hidden="true"
                        className="text-xl leading-none text-blue transition-transform group-open:rotate-45"
                      >
                        +
                      </span>
                    </summary>
                    <p className="pb-4 text-[0.95rem] leading-[1.6] text-ink-2">
                      {f.a}
                      {f.link ? (
                        <>
                          {' '}
                          <Link href={f.link.href} className={link}>
                            {f.link.label}
                          </Link>
                        </>
                      ) : null}
                    </p>
                  </details>
                ))}
              </div>
            </section>

            <section className="mt-11" aria-labelledby="gs-related">
              <h2 id="gs-related" className={h2}>
                Related calculators
              </h2>
              <ul className="mt-3 grid gap-3 sm:grid-cols-3">
                {related.map(([slug, what]) => (
                  <li key={slug}>
                    <Link
                      href={`/en/${slug}`}
                      className="block h-full rounded-[16px] border border-line bg-surface p-4 hover:bg-chip"
                    >
                      <span className="block font-semibold text-ink">{bySlug(slug).name}</span>
                      <span className="mt-1 block text-[0.88rem] leading-snug text-ink-2">
                        {what}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>

            <CalcCta calc={calc} t={t} />

            <section className="mt-11" aria-labelledby="gs-more">
              <h2 id="gs-more" className={h2}>
                More free tools
              </h2>
              <div className="mt-3 grid gap-5 sm:grid-cols-3">
                {calculatorGroups.map((g) => (
                  <div key={g.title}>
                    <h3 className="text-[0.9rem] font-semibold text-ink">{g.title}</h3>
                    <ul className="mt-1.5 text-[0.88rem]">
                      {g.slugs
                        .filter((slug) => slug !== calc.slug)
                        .map((slug) => (
                          <li key={slug}>
                            <Link
                              href={`/en/${slug}`}
                              className="inline-block py-1 text-ink-2 hover:text-blue hover:underline"
                            >
                              {bySlug(slug).name}
                            </Link>
                          </li>
                        ))}
                    </ul>
                  </div>
                ))}
              </div>
              <p className="mt-4 text-[0.9rem] text-ink-2">
                <Link href="/en/calculators" className={link}>
                  See all calculators
                </Link>{' '}
                or{' '}
                <Link href="/en/compare" className={link}>
                  compare Waves with other apps
                </Link>
                .
              </p>
            </section>
          </div>
        </div>
      </GuestStayProvider>
    </CompareShell>
  );
}
