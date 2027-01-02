import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';

import { CompareShell, comparePageUrl } from '@/components/compare-page';
import { ResourceList } from '@/components/resource-list';
import { useCases, type UseCase } from '@/content/use-cases';
import { isLocale } from '@/i18n/config';
import { getDictionary } from '@/i18n/dictionaries';
import { socialMetadata } from '@/lib/compare-seo';

export const dynamicParams = false;

export function generateStaticParams() {
  return [{ locale: 'en' }];
}

const title = 'Use cases: who splits costs with Waves, and how | Waves';
const description =
  'Roommates, couples, trips, nights out, weddings, clubs and small teams: how Waves fits each one, with the features that matter and the plan facts that apply.';

export const metadata: Metadata = socialMetadata({ title, description, path: '/use-cases' });

/** The hub's sections, by slug. A use case missing here still shows, under "More". */
const sections: { id: string; heading: string; slugs: string[] }[] = [
  {
    id: 'home-h',
    heading: 'Living together',
    slugs: [
      'split-bills-with-roommates',
      'couple-expense-tracker',
      'college-student-expense-splitter',
      'share-house-bills-australia',
      'split-rent-dubai-uae',
      'split-rent-india',
    ],
  },
  {
    id: 'trips-h',
    heading: 'Travel and trips',
    slugs: [
      'trip-expense-splitter',
      'road-trip-expense-splitter',
      'europe-trip-expense-splitter',
      'bali-trip-expense-splitter',
    ],
  },
  {
    id: 'social-h',
    heading: 'Friends, nights out and celebrations',
    slugs: [
      'split-expenses-with-friends',
      'split-restaurant-bill',
      'wedding-event-expense-tracker',
      'bachelor-bachelorette-party-expenses',
    ],
  },
  {
    id: 'groups-h',
    heading: 'Clubs and teams',
    slugs: ['club-team-expense-tracker', 'small-team-contractor-expenses'],
  },
];

const toItem = (u: UseCase) => ({
  href: `/en/use-cases/${u.slug}`,
  eyebrow: u.eyebrow,
  title: u.h1,
  body: u.description,
});

export default async function UseCasesIndex({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale) || locale !== 'en') notFound();
  const t = await getDictionary('en');

  const listed = new Set(sections.flatMap((s) => s.slugs));
  const groups = [
    ...sections.map((s) => ({
      ...s,
      items: s.slugs.flatMap((slug) => useCases.filter((u) => u.slug === slug)),
    })),
    { id: 'more-h', heading: 'More', items: useCases.filter((u) => !listed.has(u.slug)) },
  ].filter((g) => g.items.length > 0);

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
            name: 'Use cases',
            item: comparePageUrl('/use-cases'),
          },
        ],
      },
      {
        '@type': 'ItemList',
        itemListElement: groups
          .flatMap((g) => g.items)
          .map((u, i) => ({
            '@type': 'ListItem',
            position: i + 1,
            name: u.eyebrow,
            url: comparePageUrl(`/use-cases/${u.slug}`),
          })),
      },
    ],
  };

  return (
    <CompareShell t={t} jsonLd={jsonLd}>
      <section className="mx-auto max-w-3xl pt-4">
        <nav aria-label="Breadcrumb" className="text-[0.8rem] text-ink-3">
          <Link href="/en" className="hover:text-ink">
            Waves
          </Link>{' '}
          <span aria-hidden="true">/</span> <span aria-current="page">Use cases</span>
        </nav>
        <p className="mt-6 text-xs font-semibold tracking-[0.18em] text-blue uppercase">
          Use cases
        </p>
        <h1 className="display mt-3 text-[clamp(2rem,4.5vw,3.25rem)] text-ink">
          One app for every group that shares costs
        </h1>
        <p className="mt-4 text-base leading-relaxed text-ink-2">
          A flat, a couple, a trip, a dinner, a wedding or a weekly game. Each page shows how Waves
          fits that group: how to set it up, which splits help, and what the Free plan covers.
        </p>
        {groups.map((g) => (
          <ResourceList key={g.id} id={g.id} heading={g.heading} items={g.items.map(toItem)} />
        ))}
        <p className="mt-10 text-[0.9rem] text-ink-2">
          Choosing between apps?{' '}
          <Link href="/en/compare" className="text-blue underline">
            See how Waves compares
          </Link>{' '}
          or try the{' '}
          <Link href="/en/calculators" className="text-blue underline">
            free calculators
          </Link>
          .
        </p>
      </section>
    </CompareShell>
  );
}
