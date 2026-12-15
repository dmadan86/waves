import { calcMetadata, calcRoute, calcStaticParams } from '@/components/calc-page';
import { GuestStayCalculator } from '@/components/calculators';
import { bySlug } from '@/content/calculators';

export const dynamicParams = false;
export const generateStaticParams = calcStaticParams;

const calc = bySlug('guest-stay-cost-calculator');
export const metadata = calcMetadata(calc);
export default calcRoute(calc, GuestStayCalculator);
