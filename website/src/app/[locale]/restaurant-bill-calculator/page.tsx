import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

import { CalcPage } from '@/components/calc-page';
import { RestaurantBillCalculator } from '@/components/calculators';
import { bySlug } from '@/content/calculators';
import { isLocale } from '@/i18n/config';
import { socialMetadata } from '@/lib/compare-seo';

export const dynamicParams = false;

export function generateStaticParams() {
  return [{ locale: 'en' }];
}

const calc = bySlug('restaurant-bill-calculator');

export const metadata: Metadata = socialMetadata({
  title: calc.title,
  description: calc.description,
  path: '/restaurant-bill-calculator',
});

export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale) || locale !== 'en') notFound();
  return (
    <CalcPage calc={calc}>
      <RestaurantBillCalculator />
    </CalcPage>
  );
}
