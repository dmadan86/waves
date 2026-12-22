import { notFound } from 'next/navigation';

import { CalcPage, calcMetadata, calcStaticParams } from '@/components/calc-page';
import { CurrencyConverter } from '@/components/tools';
import { bySlug } from '@/content/calculators';
import { getRates } from '@/lib/rates';

export const dynamicParams = false;
export const generateStaticParams = calcStaticParams;
// The one page here that is not built once: the rates are refreshed every 6 hours.
export const revalidate = 21600;

const calc = bySlug('tools/currency');
export const metadata = calcMetadata(calc);

export default async function CurrencyPage({ params }: { params: Promise<{ locale: string }> }) {
  if ((await params).locale !== 'en') notFound();
  return (
    <CalcPage calc={calc}>
      <CurrencyConverter data={await getRates()} />
    </CalcPage>
  );
}
