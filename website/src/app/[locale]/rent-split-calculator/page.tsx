import { calcMetadata, calcRoute, calcStaticParams } from '@/components/calc-page';
import { RentSplitCalculator } from '@/components/calculators';
import { bySlug } from '@/content/calculators';

export const dynamicParams = false;
export const generateStaticParams = calcStaticParams;

const calc = bySlug('rent-split-calculator');
export const metadata = calcMetadata(calc);
export default calcRoute(calc, RentSplitCalculator);
