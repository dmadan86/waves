/** Sorting and totals for the Groups and Friends lists. Pure; money stays bigint. */

export type Net = { currency: string; net: bigint };

const abs = (n: bigint): bigint => (n < 0n ? -n : n);

/** The currency a row is furthest from square in, or null when settled. */
export function topNet(nets: readonly Net[]): Net | null {
  let best: Net | null = null;
  for (const n of nets) if (n.net !== 0n && (!best || abs(n.net) > abs(best.net))) best = n;
  return best;
}

export type ListSort = 'money' | 'name' | 'recent';

export interface Sortable {
  name: string;
  /** ISO timestamp; missing sorts last under "recent". */
  at?: string | null;
  nets: readonly Net[];
}

/** A new sorted copy. "money" puts the biggest unsettled amount first, settled last. */
export function sortRows<T extends Sortable>(rows: readonly T[], mode: ListSort): T[] {
  const byName = (a: T, b: T) => a.name.localeCompare(b.name);
  const copy = [...rows];
  if (mode === 'name') return copy.sort(byName);
  if (mode === 'recent')
    return copy.sort((a, b) => (b.at ?? '').localeCompare(a.at ?? '') || byName(a, b));
  return copy.sort((a, b) => {
    const x = topNet(a.nets);
    const y = topNet(b.nets);
    if (!x || !y) return x ? -1 : y ? 1 : byName(a, b);
    const d = abs(y.net) - abs(x.net);
    return d > 0n ? 1 : d < 0n ? -1 : byName(a, b);
  });
}

/** Totals per currency for a header: what others owe me, and what I owe. */
export function splitTotals(rows: readonly { nets: readonly Net[] }[]): {
  owedToMe: Map<string, bigint>;
  iOwe: Map<string, bigint>;
} {
  const owedToMe = new Map<string, bigint>();
  const iOwe = new Map<string, bigint>();
  for (const row of rows)
    for (const { currency, net } of row.nets) {
      if (net === 0n) continue;
      const target = net > 0n ? owedToMe : iOwe;
      target.set(currency, (target.get(currency) ?? 0n) + abs(net));
    }
  return { owedToMe, iOwe };
}
