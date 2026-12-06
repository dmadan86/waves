import type { PersonBalanceRow } from '@waves/api-client';

export interface Need {
  key: string;
  name: string;
  currency: string;
  /** Always positive. */
  amount: bigint;
  /** True when they owe me, false when I owe them. */
  collect: boolean;
}

/** People I am not square with, biggest amount first, at most `limit`. */
export function rankNeeds(rows: readonly PersonBalanceRow[], limit: number): Need[] {
  return rows
    .map((row) => ({ row, net: BigInt(row.net) }))
    .filter(({ net }) => net !== 0n)
    .map(({ row, net }) => ({
      key: row.person_key,
      name: row.display_name,
      currency: row.currency,
      amount: net < 0n ? -net : net,
      collect: net > 0n,
    }))
    .sort((a, b) =>
      a.amount > b.amount ? -1 : a.amount < b.amount ? 1 : a.name.localeCompare(b.name),
    )
    .slice(0, limit);
}
