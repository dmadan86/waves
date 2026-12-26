import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';

import './calc.css';
import { AttributedLink } from '@/components/attributed-link';
import { CalcArt } from '@/components/calc-art';
import { CalcProvider, UseExample } from '@/components/calc-ui';
import { CompareShell, comparePageUrl } from '@/components/compare-page';
import { GuestStayCoast, GuestStayExamples } from '@/components/guest-stay-page';
import { ArrowRight } from '@/components/icons';
import { StoreBadges } from '@/components/store-badges';
import { common, type Calculator } from '@/content/calc-common';
import { bySlug, calculatorGroups } from '@/content/calculators';
import { isLocale } from '@/i18n/config';
import { getDictionary, type Dictionary } from '@/i18n/dictionaries';
import { calcTools } from '@/lib/calc-results';
import { socialMetadata } from '@/lib/compare-seo';
import { STAY_DEFAULTS } from '@/lib/guest-stay';
import { site } from '@/lib/site';
import { orgId, organizationNode, websiteId } from '@/lib/structured-data';

const h2 = 'text-[1.35rem] leading-tight font-semibold tracking-[-0.02em] text-ink';
const body = 'mt-3 text-[1rem] leading-[1.65] text-ink-2';
const box = 'rounded-[16px] border border-line bg-surface';
const link = 'text-blue underline underline-offset-4';
export const calcWrap = 'mx-auto w-[min(1100px,92vw)]';

const GUEST = 'guest-stay-cost-calculator';

/** What the calculator starts with. The CSV viewer starts with nothing. */
const defaultsOf = (slug: string): object =>
  slug === GUEST
    ? STAY_DEFAULTS
    : ((calcTools as Record<string, { defaults: object }>)[slug]?.defaults ?? {});

const crumbs = (items: { name: string; path: string }[]) => ({
  '@type': 'BreadcrumbList',
  itemListElement: items.map((c, i) => ({
    '@type': 'ListItem',
    position: i + 1,
    name: c.name,
    item: comparePageUrl(c.path),
  })),
});

/** A page, as part of the Waves site. The index page adds its list of calculators. */
export const webPageNode = (o: {
  type?: string;
  path: string;
  name: string;
  description: string;
}) => ({
  '@type': o.type ?? 'WebPage',
  '@id': `${comparePageUrl(o.path)}#page`,
  url: comparePageUrl(o.path),
  name: o.name,
  description: o.description,
  inLanguage: 'en',
  isPartOf: { '@type': 'WebSite', '@id': websiteId, name: 'Waves', url: comparePageUrl('') },
  publisher: { '@id': orgId },
});

export const calcCrumbs = (calc?: Calculator) =>
  crumbs([
    { name: 'Waves', path: '' },
    { name: 'Calculators', path: '/calculators' },
    ...(calc ? [{ name: calc.name, path: `/${calc.slug}` }] : []),
  ]);

const repeated = new Set(Object.values(common).map((f) => f.q));

/** Organization, page, tool, breadcrumbs, and the questions only this page answers, as one graph. */
function calcJsonLd(calc: Calculator) {
  const path = `/${calc.slug}`;
  return {
    '@context': 'https://schema.org',
    '@graph': [
      organizationNode(),
      webPageNode({ path, name: calc.title, description: calc.description }),
      {
        '@type': 'WebApplication',
        name: calc.name,
        url: comparePageUrl(path),
        description: calc.description,
        applicationCategory: 'FinanceApplication',
        operatingSystem: 'Any (runs in the browser)',
        browserRequirements: 'Requires JavaScript',
        isAccessibleForFree: true,
        offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
        publisher: { '@id': orgId },
      },
      calcCrumbs(calc),
      {
        '@type': 'FAQPage',
        mainEntity: calc.faq
          .filter((f) => !repeated.has(f.q))
          .map((f) => ({
            '@type': 'Question',
            name: f.q,
            acceptedAnswer: { '@type': 'Answer', text: f.a },
          })),
      },
    ],
  };
}

/** The panel that points at the app. */
function CalcCta({ calc, t }: { calc: Calculator; t: Dictionary }) {
  return (
    <section
      aria-labelledby="cta-h"
      className="mt-12 rounded-lg bg-[#102442] px-6 py-8 text-white sm:px-9"
    >
      <h2 id="cta-h" className="text-2xl font-bold tracking-tight">
        Doing this every week? Waves keeps a running tab
      </h2>
      <p className="mt-3 text-sm leading-relaxed text-slate-200">
        Add each expense as it happens and Waves keeps everyone&apos;s balance. Unlimited people and
        expenses on Free, offline, and settling up opens your payment app with the exact amount.
        Waves is not a bank and never holds your money.
      </p>
      <StoreBadges t={t.stores} className="mt-5" />
      <AttributedLink
        href={site.appUrl}
        kind="web"
        placement={`calculator-${calc.slug.replace('/', '-')}`}
        className="mt-4 inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-white underline underline-offset-4"
      >
        Or open the web app <ArrowRight className="h-4 w-4" />
      </AttributedLink>
    </section>
  );
}

function Examples({ calc }: { calc: Calculator }) {
  const defaults = defaultsOf(calc.slug);
  return (
    <ul className="mt-4 grid gap-3">
      {calc.examples.map((e) => (
        <li key={e.title} className={`${box} p-4`}>
          <div className="flex flex-wrap items-center justify-between gap-x-3">
            <h3 className="text-[1rem] font-semibold text-ink">{e.title}</h3>
            {e.seed ? (
              <UseExample state={{ ...defaults, ...e.seed }} title={e.title} className="-mx-2" />
            ) : null}
          </div>
          <p className="mt-1 text-[0.95rem] leading-[1.6] text-ink-2">{e.body}</p>
          <ul className="mt-3 rounded-[12px] bg-chip px-3.5 py-2.5 text-[0.92rem] leading-[1.7] tabular-nums text-ink">
            {e.lines.map((l, i) => (
              <li key={l} className={i ? '' : 'font-semibold'}>
                {l}
              </li>
            ))}
          </ul>
        </li>
      ))}
    </ul>
  );
}

function Faq({ calc }: { calc: Calculator }) {
  return (
    <div className={`${box} mt-3 divide-y divide-line`}>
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
  );
}

/** The page around every calculator: heading, tool, method, examples, questions, what to try next. */
export async function CalcPage({
  calc,
  children,
}: {
  calc: Calculator;
  children: React.ReactNode;
}) {
  const t = await getDictionary('en');
  const guest = calc.slug === GUEST;
  return (
    <CompareShell
      t={t}
      jsonLd={calcJsonLd(calc)}
      calculators
      mainClassName="calc relative overflow-clip pb-14"
    >
      <CalcProvider defaults={defaultsOf(calc.slug)}>
        {guest ? <GuestStayCoast /> : null}
        <div className={`${calcWrap} relative`}>
          <div
            className={`flex items-start justify-between gap-4 pt-4 min-[801px]:pt-6 ${guest ? 'min-h-[8.75rem] min-[801px]:min-h-[11.25rem]' : 'min-[801px]:min-h-[9.5rem]'}`}
          >
            <div className={guest ? 'max-w-[62%] min-[801px]:max-w-none' : 'min-w-0'}>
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
              <h1 className="mt-2.5 text-[clamp(1.75rem,3.6vw,2.875rem)] leading-[1.08] font-bold tracking-[-0.035em] text-ink">
                {calc.h1}
              </h1>
              <p className="mt-2 text-[0.95rem] leading-snug text-ink-2 min-[801px]:max-w-[36rem] min-[801px]:text-[1.0625rem]">
                {calc.intro}
              </p>
            </div>
            {guest ? null : (
              <CalcArt
                slug={calc.slug}
                className="mt-1 w-[5.25rem] shrink-0 min-[801px]:w-[10.5rem]"
              />
            )}
          </div>

          <div id="calculator" className="scroll-mt-4 pt-4">
            {children}
          </div>

          <div className="mx-auto mt-14 max-w-3xl">
            <section aria-labelledby="answer-h">
              <h2 id="answer-h" className={h2}>
                {calc.question}
              </h2>
              <p className={body}>{calc.answer}</p>
            </section>

            <section className="mt-11" aria-labelledby="how-h">
              <h2 id="how-h" className={h2}>
                How it is worked out
              </h2>
              <dl className="mt-3 space-y-2">
                {calc.how.map(([name, rule]) => (
                  <div key={name} className={`${box} px-4 py-3`}>
                    <dt className="text-[0.95rem] font-semibold text-ink">{name}</dt>
                    <dd className="mt-0.5 text-[0.95rem] leading-[1.6] text-ink-2">{rule}</dd>
                  </div>
                ))}
              </dl>
            </section>

            <section className="mt-11" aria-labelledby="examples-h">
              <h2 id="examples-h" className={h2}>
                {calc.examplesTitle}
              </h2>
              {guest ? <GuestStayExamples /> : <Examples calc={calc} />}
            </section>

            <section className="mt-11" aria-labelledby="limits-h">
              <h2 id="limits-h" className={h2}>
                Good to know
              </h2>
              <p className={body}>{calc.limits}</p>
              {calc.sources ? (
                <ul className="mt-3 space-y-2 text-[0.95rem] leading-[1.6] text-ink-2">
                  {calc.sources.map((x) => (
                    <li key={x.href}>
                      Source:{' '}
                      <a href={x.href} rel="noopener" className={link}>
                        {x.label}
                      </a>
                      . {x.note}
                    </li>
                  ))}
                </ul>
              ) : null}
            </section>

            <section className="mt-11" aria-labelledby="faq-h">
              <h2 id="faq-h" className={h2}>
                Common questions
              </h2>
              <Faq calc={calc} />
            </section>

            <section className="mt-11" aria-labelledby="related-h">
              <h2 id="related-h" className={h2}>
                What to try next
              </h2>
              <ul className="mt-3 grid gap-3 sm:grid-cols-3">
                {calc.related.map(([slug, why]) => (
                  <li key={slug}>
                    <Link href={`/en/${slug}`} className={`${box} block h-full p-4 hover:bg-chip`}>
                      <span className="block font-semibold text-ink">{bySlug(slug).name}</span>
                      <span className="mt-1 block text-[0.88rem] leading-snug text-ink-2">
                        {why}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>

            <CalcCta calc={calc} t={t} />

            <section className="mt-11" aria-labelledby="more-h">
              <h2 id="more-h" className={h2}>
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
      </CalcProvider>
    </CompareShell>
  );
}

export const calcStaticParams = () => [{ locale: 'en' }];

export const calcMetadata = (calc: Calculator): Metadata =>
  socialMetadata({ title: calc.title, description: calc.description, path: `/${calc.slug}` });

/** The route component for a calculator page: English only, 404 for any other locale. */
export function calcRoute(calc: Calculator, Tool: () => React.ReactNode) {
  return async function Page({ params }: { params: Promise<{ locale: string }> }) {
    const { locale } = await params;
    if (!isLocale(locale) || locale !== 'en') notFound();
    return (
      <CalcPage calc={calc}>
        <Tool />
      </CalcPage>
    );
  };
}
