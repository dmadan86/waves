import { calcMetadata, calcRoute, calcStaticParams } from '@/components/calc-page';
import { SplitBillCalculator } from '@/components/calculators';
import { bySlug } from '@/content/calculators';

export const dynamicParams = false;
export const generateStaticParams = calcStaticParams;

const calc = bySlug('split-bill-calculator');
export const metadata = calcMetadata(calc);
export default calcRoute(calc, SplitBillCalculator);
