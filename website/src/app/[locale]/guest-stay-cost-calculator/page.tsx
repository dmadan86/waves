import { notFound } from 'next/navigation';

import { calcMetadata, calcStaticParams } from '@/components/calc-page';
import { GuestStayPage } from '@/components/guest-stay-page';
import { bySlug } from '@/content/calculators';

export const dynamicParams = false;
export const generateStaticParams = calcStaticParams;

const calc = bySlug('guest-stay-cost-calculator');
export const metadata = calcMetadata(calc);

export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  if ((await params).locale !== 'en') notFound();
  return <GuestStayPage calc={calc} />;
}
