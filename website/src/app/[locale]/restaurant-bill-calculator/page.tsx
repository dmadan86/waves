import { calcMetadata, calcRoute, calcStaticParams } from '@/components/calc-page';
import { RestaurantBillCalculator } from '@/components/calculators';
import { bySlug } from '@/content/calculators';

export const dynamicParams = false;
export const generateStaticParams = calcStaticParams;

const calc = bySlug('restaurant-bill-calculator');
export const metadata = calcMetadata(calc);
export default calcRoute(calc, RestaurantBillCalculator);
