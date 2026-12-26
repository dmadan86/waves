/**
 * Buying materials through the cnote marketplace: the plain shapes the `market` edge function
 * returns, and how an accepted quote becomes a vendor and an order here. Prices are per unit in
 * paise and leave GST out, unless the seller said it is included.
 */
import { deterministicId } from '../ids';
import { VENDOR_ORDER_UNITS, type VendorOrderUnit } from './vendorOrders';

export interface MarketRequestLine {
  readonly id: string;
  readonly name: string;
  readonly quantity: number;
  readonly unit: string;
}
export interface MarketQuoteLine {
  readonly lineId: string;
  readonly unitPrice: number | null;
  readonly gstPct: number | null;
  readonly cannotSupply: boolean;
}
export interface MarketQuote {
  readonly id: string;
  readonly sellerId: string;
  readonly sellerName: string;
  readonly sellerCity: string | null;
  readonly verified: boolean;
  readonly lines: readonly MarketQuoteLine[];
  /** What the seller asks in all, GST included. */
  readonly total: number;
  readonly gst: number;
  readonly gstIncluded: boolean;
  readonly validUntil: string | null;
  readonly leadTimeDays: number | null;
  readonly notes: string | null;
}
export interface MarketAward {
  readonly orderId: string;
  readonly quoteId: string;
  readonly sellerId: string;
}
export interface MarketRequestSummary {
  readonly id: string;
  readonly title: string;
  readonly status: string;
  readonly createdAt: string;
  readonly sellers: number;
}
export interface MarketRequest extends MarketRequestSummary {
  readonly city: string | null;
  readonly lines: readonly MarketRequestLine[];
  readonly quotes: readonly MarketQuote[];
  readonly awards: readonly MarketAward[];
}

const asUnit = (unit: string): VendorOrderUnit =>
  VENDOR_ORDER_UNITS.find((u) => u === unit) ?? 'other';

/** The seller as a vendor of this company. The same seller always gives the same vendor. */
export const marketVendorId = (groupId: string, sellerId: string): string =>
  deterministicId(`market-vendor:${groupId}:${sellerId}`);
export const marketOrderId = (groupId: string, cnoteOrderId: string): string =>
  deterministicId(`market-order:${groupId}:${cnoteOrderId}`);

export interface MarketOrderDraft {
  readonly vendorId: string;
  readonly vendorName: string;
  readonly orderId: string;
  readonly items: readonly {
    readonly name: string;
    readonly qty: string;
    readonly unit: VendorOrderUnit;
    readonly unitPrice: bigint;
  }[];
}

/**
 * An accepted quote as a vendor order. Null when the quote has nothing priced. Ids come from what
 * was bought, so saving it again after a dropped connection changes nothing.
 */
export function marketOrderDraft(
  groupId: string,
  request: MarketRequest,
  award: MarketAward,
): MarketOrderDraft | null {
  const quote = request.quotes.find((q) => q.id === award.quoteId);
  if (!quote) return null;
  const priced = new Map(
    quote.lines.filter((l) => !l.cannotSupply && l.unitPrice != null).map((l) => [l.lineId, l]),
  );
  const items = request.lines.flatMap((line) => {
    const q = priced.get(line.id);
    if (!q) return [];
    const unit = asUnit(line.unit);
    return [
      {
        name: (unit === 'other' && line.unit !== 'other'
          ? `${line.name} (${line.unit})`
          : line.name
        ).slice(0, 120),
        qty: String(line.quantity),
        unit,
        unitPrice: BigInt(q.unitPrice!),
      },
    ];
  });
  if (items.length === 0) return null;
  return {
    vendorId: marketVendorId(groupId, quote.sellerId),
    vendorName: quote.sellerName.slice(0, 80),
    orderId: marketOrderId(groupId, award.orderId),
    items,
  };
}

/** Quotes that can still be accepted, cheapest first; a quote that covers more lines comes before one that covers fewer. */
export function rankMarketQuotes(request: MarketRequest, today: string): MarketQuote[] {
  const covered = (q: MarketQuote) =>
    q.lines.filter((l) => !l.cannotSupply && l.unitPrice != null).length;
  return request.quotes
    .filter((q) => covered(q) > 0 && (!q.validUntil || q.validUntil.slice(0, 10) >= today))
    .sort((a, b) => covered(b) - covered(a) || a.total - b.total);
}
