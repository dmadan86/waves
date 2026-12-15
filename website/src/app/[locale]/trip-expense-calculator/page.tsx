import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

import { CalcPage } from '@/components/calc-page';
import { TripExpenseCalculator } from '@/components/calculators';
import { bySlug } from '@/content/calculators';
import { isLocale } from '@/i18n/config';
import { socialMetadata } from '@/lib/compare-seo';

export const dynamicParams = false;

export function generateStaticParams() {
  return [{ locale: 'en' }];
}

const calc = bySlug('trip-expense-calculator');

export const metadata: Metadata = socialMetadata({
  title: calc.title,
  description: calc.description,
  path: '/trip-expense-calculator',
});

export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale) || locale !== 'en') notFound();
  return (
    <CalcPage calc={calc}>
      <TripExpenseCalculator />
    </CalcPage>
  );
}
