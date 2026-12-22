import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';

import { CompareShell, comparePageUrl } from '@/components/compare-page';
import { ArrowRight } from '@/components/icons';
import { bySlug, calculatorGroups, calculators } from '@/content/calculators';
import { isLocale } from '@/i18n/config';
import { getDictionary } from '@/i18n/dictionaries';
import { socialMetadata } from '@/lib/compare-seo';

export const dynamicParams = false;

export function generateStaticParams() {
  return [{ locale: 'en' }];
}

const title = 'Free calculators for splitting money and sharing a home | Waves';
const description =
  'Free calculators for restaurant bills, trips, rent, power, fuel, couples, weddings and settling up, plus a currency converter and a Splitwise file viewer. No sign-in.';

export const metadata: Metadata = socialMetadata({ title, description, path: '/calculators' });

export default async function CalculatorsIndex({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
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
          {
            '@type': 'ListItem',
            position: 2,
            name: 'Calculators',
            item: comparePageUrl('/calculators'),
          },
        ],
      },
      {
        '@type': 'ItemList',
        itemListElement: calculators.map((c, i) => ({
          '@type': 'ListItem',
          position: i + 1,
          name: c.name,
          url: comparePageUrl(`/${c.slug}`),
        })),
      },
    ],
  };
  return (
    <CompareShell t={t} jsonLd={jsonLd}>
      <section className="mx-auto max-w-3xl pt-4">
        <p className="text-xs font-semibold tracking-[0.18em] text-blue uppercase">
          Free calculators
        </p>
        <h1 className="display mt-3 text-[clamp(2rem,4.5vw,3.25rem)] text-ink">
          Calculators for splitting money and sharing a home
        </h1>
        <p className="mt-4 text-base leading-relaxed text-ink-2">
          Free tools that run in your browser, with no sign-in and any currency. Totals add up
          exactly, down to the last cent.
        </p>
        {calculatorGroups.map((g) => (
          <section key={g.title} className="mt-10">
            <h2 className="text-[1.25rem] font-semibold tracking-[-0.02em] text-ink">{g.title}</h2>
            <ul className="mt-3 grid gap-4 sm:grid-cols-2">
              {g.slugs.map(bySlug).map((c) => (
                <li key={c.slug}>
                  <Link
                    href={`/en/${c.slug}`}
                    className="flex h-full items-center gap-4 rounded-xl border border-line bg-paper p-5 transition-colors hover:bg-chip"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block text-lg font-bold text-ink">{c.name}</span>
                      <span className="mt-1 block text-sm leading-relaxed text-ink-2">
                        {c.intro}
                      </span>
                    </span>
                    <ArrowRight className="h-5 w-5 shrink-0 text-ink-2" />
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ))}
        <p className="mt-8 text-[0.9rem] text-ink-2">
          Splitting money every week?{' '}
          <Link href="/en/compare" className="text-blue underline">
            See how Waves compares with other apps
          </Link>
          .
        </p>
      </section>
    </CompareShell>
  );
}
