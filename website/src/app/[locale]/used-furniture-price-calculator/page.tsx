import { calcMetadata, calcRoute, calcStaticParams } from '@/components/calc-page';
import { UsedFurnitureCalculator } from '@/components/calculators';
import { bySlug } from '@/content/calculators';

export const dynamicParams = false;
export const generateStaticParams = calcStaticParams;

const calc = bySlug('used-furniture-price-calculator');
export const metadata = calcMetadata(calc);
export default calcRoute(calc, UsedFurnitureCalculator);
