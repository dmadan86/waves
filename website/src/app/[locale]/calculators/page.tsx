import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';

import '@/components/calc.css';
import { CalcArt } from '@/components/calc-art';
import { CalcDirectory } from '@/components/calc-directory';
import { calcCrumbs, calcStaticParams, calcWrap, webPageNode } from '@/components/calc-page';
import { CompareShell, comparePageUrl } from '@/components/compare-page';
import { bySlug, calculatorGroups } from '@/content/calculators';
import { getDictionary } from '@/i18n/dictionaries';
import { socialMetadata } from '@/lib/compare-seo';
import { organizationNode } from '@/lib/structured-data';

export const dynamicParams = false;
export const generateStaticParams = calcStaticParams;

const title = 'Free calculators for splitting money and sharing a home | Waves';
const description =
  'Free calculators for restaurant bills, trips, rent, power, fuel, couples, weddings and settling up, plus a currency converter and a Splitwise file viewer. No sign-in.';
const path = '/calculators';

export const metadata: Metadata = socialMetadata({ title, description, path });

const groups = calculatorGroups.map((g) => ({
  title: g.title,
  items: g.slugs.map(bySlug).map((c) => ({
    slug: c.slug,
    name: c.name,
    intro: c.intro,
    text: `${c.name} ${c.intro} ${c.question} ${c.description} ${g.title}`.toLowerCase(),
    art: <CalcArt slug={c.slug} className="w-[4.75rem] shrink-0" />,
  })),
}));

const jsonLd = {
  '@context': 'https://schema.org',
  '@graph': [
    organizationNode(),
    {
      ...webPageNode({ type: 'CollectionPage', path, name: title, description }),
      mainEntity: {
        '@type': 'ItemList',
        itemListElement: calculatorGroups
          .flatMap((g) => g.slugs)
          .map((slug, i) => ({
            '@type': 'ListItem',
            position: i + 1,
            name: bySlug(slug).name,
            url: comparePageUrl(`/${slug}`),
          })),
      },
    },
    calcCrumbs(),
  ],
};

export default async function CalculatorsIndex({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  if ((await params).locale !== 'en') notFound();
  const t = await getDictionary('en');
  return (
    <CompareShell
      t={t}
      jsonLd={jsonLd}
      calculators
      mainClassName="calc relative overflow-clip pb-14"
    >
      <div className={`${calcWrap} pt-4 min-[801px]:pt-8`}>
        <h1 className="max-w-[44rem] text-[clamp(1.75rem,3.6vw,2.875rem)] leading-[1.08] font-bold tracking-[-0.035em] text-ink">
          Calculators for splitting money and sharing a home
        </h1>
        <p className="mt-2 mb-6 max-w-[40rem] text-[0.95rem] leading-snug text-ink-2 min-[801px]:text-[1.0625rem]">
          Free tools that run in your browser, with no sign-in and any currency. Totals add up
          exactly, down to the last cent.
        </p>
        <CalcDirectory groups={groups} />
        <p className="mt-10 text-[0.95rem] text-ink-2">
          Splitting money every week?{' '}
          <Link href="/en/compare" className="text-blue underline underline-offset-4">
            See how Waves compares with other apps
          </Link>
          .
        </p>
      </div>
    </CompareShell>
  );
}
