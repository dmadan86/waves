/**
 * A scanned bill, as the itemiser's starting lines. The scan is read out of the
 * add form's hand-off (sessionStorage, one use) and only taken when it is in the
 * group's own currency, since the itemiser has no rate to apply.
 */

import {
  money as coreMoney,
  toMajorString,
  type CurrencyCode,
  type ParsedReceipt,
} from '@waves/core';

export interface SeedLine {
  label: string;
  amountText: string;
}

export interface ItemizeSeed {
  description: string;
  lines: SeedLine[];
  extras: { taxes: string; serviceCharge: string; tip: string; discounts: string };
}

export function seedFromScan(parsed: ParsedReceipt, currency: CurrencyCode): ItemizeSeed | null {
  if (parsed.currency !== currency || parsed.items.length === 0) return null;
  const major = (minor: number) => toMajorString(coreMoney(BigInt(minor), currency));
  const sum = (rows: readonly { amount: number }[]) =>
    rows.reduce((total, row) => total + BigInt(row.amount), 0n);
  const extra = (minor: bigint) => (minor === 0n ? '' : toMajorString(coreMoney(minor, currency)));
  return {
    description: parsed.merchant?.trim() ?? '',
    lines: parsed.items.map((item) => ({ label: item.label, amountText: major(item.total) })),
    extras: {
      taxes: extra(sum(parsed.taxes)),
      serviceCharge: extra(BigInt(parsed.serviceCharge ?? 0)),
      tip: extra(BigInt(parsed.tip ?? 0)),
      discounts: extra(sum(parsed.discounts.map((row) => ({ amount: Math.abs(row.amount) })))),
    },
  };
}
