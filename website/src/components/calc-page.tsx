import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';

import { AttributedLink } from '@/components/attributed-link';
import { ArrowRight } from '@/components/icons';
import { CompareShell, comparePageUrl } from '@/components/compare-page';
import { StoreBadges } from '@/components/store-badges';
import type { Calculator } from '@/content/calc-common';
import { calculators } from '@/content/calculators';
import { isLocale } from '@/i18n/config';
import { getDictionary, type Dictionary } from '@/i18n/dictionaries';
import { socialMetadata } from '@/lib/compare-seo';
import { site } from '@/lib/site';
import { orgId, organizationNode } from '@/lib/structured-data';

const h2 = 'text-[1.25rem] font-semibold tracking-[-0.02em] text-ink';
const card = 'rounded-xl bg-surface px-4 py-3 shadow-[var(--w-shadow-sm)]';

/** Organization, the tool, breadcrumbs and questions, as one graph. */
export function calcJsonLd(calc: Calculator) {
  const path = `/${calc.slug}`;
  return {
    '@context': 'https://schema.org',
    '@graph': [
      organizationNode(),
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
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { name: 'Waves', path: '' },
          { name: 'Calculators', path: '/calculators' },
          { name: calc.name, path },
        ].map((c, i) => ({
          '@type': 'ListItem',
          position: i + 1,
          name: c.name,
          item: comparePageUrl(c.path),
        })),
      },
      {
        '@type': 'FAQPage',
        mainEntity: calc.faq.map((f) => ({
          '@type': 'Question',
          name: f.q,
          acceptedAnswer: { '@type': 'Answer', text: f.a },
        })),
      },
    ],
  };
}

/** The panel that points at the app. */
export function CalcCta({ calc, t }: { calc: Calculator; t: Dictionary }) {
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

/** Shared layout for the free calculator pages: tool, worked examples, Waves CTA, FAQ, links. */
export async function CalcPage({
  calc,
  children,
}: {
  calc: Calculator;
  children: React.ReactNode;
}) {
  const t = await getDictionary('en');
  return (
    <CompareShell t={t} jsonLd={calcJsonLd(calc)}>
      <article className="mx-auto max-w-3xl pt-4">
        <nav aria-label="Breadcrumb" className="text-[0.8rem] text-ink-3">
          <Link href="/en" className="hover:text-ink">
            Waves
          </Link>{' '}
          <span aria-hidden="true">/</span>{' '}
          <Link href="/en/calculators" className="hover:text-ink">
            Calculators
          </Link>{' '}
          <span aria-hidden="true">/</span> <span aria-current="page">{calc.name}</span>
        </nav>
        <p className="mt-6 text-xs font-semibold tracking-[0.18em] text-blue uppercase">
          Free calculator
        </p>
        <h1 className="display mt-3 text-[clamp(2rem,4.5vw,3.25rem)] text-ink">{calc.h1}</h1>
        <p className="mt-4 text-base leading-relaxed text-ink-2">{calc.intro}</p>

        <div className="mt-8">{children}</div>

        <section className="mt-12" aria-labelledby="ways-h">
          <h2 id="ways-h" className={h2}>
            {calc.examplesTitle ?? '3 ways to split'}
          </h2>
          <ol className="mt-3 space-y-3">
            {calc.examples.map((e, i) => (
              <li key={e.title} className={card}>
                <h3 className="text-[0.95rem] font-semibold text-ink">
                  {i + 1}. {e.title}
                </h3>
                <p className="mt-1 text-[0.9rem] leading-[1.6] text-ink-2">{e.body}</p>
                <ul className="mt-2 rounded-md bg-chip px-3 py-2 text-[0.85rem] tabular-nums text-ink">
                  {e.lines.map((l) => (
                    <li key={l}>{l}</li>
                  ))}
                </ul>
              </li>
            ))}
          </ol>
        </section>

        <CalcCta calc={calc} t={t} />

        <section className="mt-12" aria-labelledby="faq-h">
          <h2 id="faq-h" className={h2}>
            Questions
          </h2>
          <dl className="mt-3 space-y-3">
            {calc.faq.map((f) => (
              <div key={f.q} className={card}>
                <dt className="text-[0.95rem] font-semibold text-ink">{f.q}</dt>
                <dd className="mt-1 text-[0.9rem] leading-[1.6] text-ink-2">{f.a}</dd>
              </div>
            ))}
          </dl>
        </section>

        <p className="mt-8 text-[0.9rem] text-ink-2">
          More free tools:{' '}
          {calculators
            .filter((o) => o.slug !== calc.slug)
            .map((o, i) => (
              <span key={o.slug}>
                {i ? ', ' : ''}
                <Link href={`/en/${o.slug}`} className="text-blue underline">
                  {o.name}
                </Link>
              </span>
            ))}
          . Or{' '}
          <Link href="/en/compare" className="text-blue underline">
            compare Waves with other apps
          </Link>
          .
        </p>
      </article>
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
