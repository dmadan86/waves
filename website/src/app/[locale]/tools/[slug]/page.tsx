import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

import { CalcPage, calcMetadata } from '@/components/calc-page';
import { SplitwiseViewer } from '@/components/splitwise-viewer';
import {
  AirbnbSplitCalculator,
  CoupleSplitCalculator,
  ElectricitySplitCalculator,
  FamilyTripCalculator,
  FuelCostCalculator,
  IncomeSplitCalculator,
  SettleUpCalculator,
  TravelBudgetPlanner,
  TripWrappedCalculator,
  WeddingBudgetCalculator,
} from '@/components/tools';
import { bySlug } from '@/content/calculators';

/** Every tool except the currency converter, which fetches rates and has its own route. */
const TOOLS: Record<string, () => React.ReactNode> = {
  'family-trip': FamilyTripCalculator,
  'airbnb-split': AirbnbSplitCalculator,
  'fuel-cost': FuelCostCalculator,
  'electricity-split': ElectricitySplitCalculator,
  'couple-split': CoupleSplitCalculator,
  'income-split': IncomeSplitCalculator,
  'settle-up': SettleUpCalculator,
  'wedding-budget': WeddingBudgetCalculator,
  'travel-budget': TravelBudgetPlanner,
  'trip-wrapped': TripWrappedCalculator,
  'splitwise-viewer': SplitwiseViewer,
};

type Props = { params: Promise<{ locale: string; slug: string }> };

export const dynamicParams = false;
export const generateStaticParams = () =>
  Object.keys(TOOLS).map((slug) => ({ locale: 'en', slug }));

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  return TOOLS[slug] ? calcMetadata(bySlug(`tools/${slug}`)) : {};
}

export default async function ToolPage({ params }: Props) {
  const { locale, slug } = await params;
  const Tool = TOOLS[slug];
  if (locale !== 'en' || !Tool) notFound();
  return (
    <CalcPage calc={bySlug(`tools/${slug}`)}>
      <Tool />
    </CalcPage>
  );
}
