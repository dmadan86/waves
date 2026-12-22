import {
  detectRecurring,
  monthlyEquivalent,
  type Cadence,
  type PersonalTxn,
  type RecurringCandidate,
} from '@waves/core';

export type SubscriptionRow = {
  key: string;
  name: string;
  amount: bigint;
  currency: string;
  cadence: Cadence;
  interval: number;
  amountVaries: boolean;
  nextDate: string;
  lastDate: string;
  monthly: bigint;
  confidence: RecurringCandidate['confidence'];
};

export function subscriptionRows(
  txns: readonly PersonalTxn[],
  opts: { today: string; dismissed: ReadonlySet<string> },
): SubscriptionRow[] {
  const entries = txns.flatMap((txn) => {
    const merchant = txn.note?.trim();
    if (txn.kind !== 'expense' || !merchant || txn.loanId != null || txn.recurringId != null) {
      return [];
    }
    return [{ ...txn, merchant }];
  });

  return detectRecurring(entries, { today: opts.today })
    .filter((candidate) => candidate.txnKind === 'expense' && !opts.dismissed.has(candidate.key))
    .map((candidate) => ({
      key: candidate.key,
      name: candidate.name,
      amount: candidate.amount,
      currency: candidate.currency,
      cadence: candidate.cadence,
      interval: candidate.interval,
      amountVaries: candidate.amountVaries,
      nextDate: candidate.nextDate,
      lastDate: candidate.lastDate,
      monthly: monthlyEquivalent(candidate),
      confidence: candidate.confidence,
    }))
    .sort(
      (a, b) =>
        (a.monthly > b.monthly ? -1 : a.monthly < b.monthly ? 1 : 0) ||
        (a.name < b.name ? -1 : a.name > b.name ? 1 : 0),
    );
}

export function monthlyTotals(
  rows: readonly SubscriptionRow[],
): { currency: string; total: bigint }[] {
  const totals = new Map<string, bigint>();
  for (const row of rows) totals.set(row.currency, (totals.get(row.currency) ?? 0n) + row.monthly);
  return [...totals]
    .map(([currency, total]) => ({ currency, total }))
    .sort((a, b) =>
      a.total > b.total
        ? -1
        : a.total < b.total
          ? 1
          : a.currency < b.currency
            ? -1
            : a.currency > b.currency
              ? 1
              : 0,
    );
}
