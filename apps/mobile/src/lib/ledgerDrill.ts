/**
 * The category + date-range narrowing Home's category rows put on a household's ledger
 * (`/group/{id}?view=ledger&category=...&from=...&to=...`): Personal's drill-in, for a shared space.
 * Dates are inclusive YYYY-MM-DD, so a week, month or year is just a from/to pair.
 */
export interface LedgerDrill {
  /** The stored category id; null with `uncategorized` means "no category". */
  readonly category: string | null;
  readonly uncategorized: boolean;
  readonly from: string | null;
  readonly to: string | null;
  readonly currency: string | null;
}

export interface LedgerDrillParams {
  readonly category?: string;
  readonly uncategorized?: string;
  readonly from?: string;
  readonly to?: string;
  readonly currency?: string;
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const day = (v: string | undefined): string | null => (v && DAY.test(v) ? v : null);

/** The drill the route params ask for, or null when they ask for none. */
export function parseLedgerDrill(p: LedgerDrillParams): LedgerDrill | null {
  const category = typeof p.category === 'string' && p.category ? p.category : null;
  const uncategorized = p.uncategorized === '1' && category === null;
  if (category === null && !uncategorized) return null;
  const currency = p.currency && /^[A-Z]{3}$/.test(p.currency) ? p.currency : null;
  return { category, uncategorized, from: day(p.from), to: day(p.to), currency };
}

/** True when an expense (its stored category, date and currency) is inside the drill. */
export function ledgerDrillMatches(
  drill: LedgerDrill,
  entry: { category: string | null | undefined; date: string; currency: string },
): boolean {
  const category = entry.category || null;
  return (
    (drill.uncategorized ? category === null : category === drill.category) &&
    (!drill.currency || entry.currency === drill.currency) &&
    (!drill.from || entry.date >= drill.from) &&
    (!drill.to || entry.date <= drill.to)
  );
}

/** Stable text for a drill, used to tell one arrival from the next. */
export const ledgerDrillKey = (d: LedgerDrill | null): string =>
  d ? [d.category ?? '', d.uncategorized, d.from, d.to, d.currency].join('|') : '';

/** The route Home's category row opens: the ledger tab with the drill in its params. */
export function ledgerDrillRoute(
  groupId: string,
  category: string | null,
  from: string,
  to: string,
  currency: string,
): string {
  const q = new URLSearchParams({ view: 'ledger', nav: 'tab' });
  if (category === null) q.set('uncategorized', '1');
  else q.set('category', category);
  q.set('from', from);
  q.set('to', to);
  q.set('currency', currency);
  return `/group/${groupId}?${q.toString()}`;
}
