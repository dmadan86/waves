import {
  convertWithRecord,
  displayRate,
  fromFxRecord,
  rateToDecimal,
  type CurrencyCode,
  type FxRecord,
} from '@waves/core';

export type RowFilter = 'all' | 'mine' | 'others';

interface Involvement {
  readonly payers: readonly { readonly member_id: string }[];
  readonly shares: readonly { readonly member_id: string }[];
}

/** Mine = I paid or I owe a share. Without a member id nothing is mine. */
export function involvesMember(version: Involvement, memberId: string | null): boolean {
  if (!memberId) return false;
  return (
    version.payers.some((p) => p.member_id === memberId) ||
    version.shares.some((s) => s.member_id === memberId)
  );
}

export function matchesRowFilter(
  filter: RowFilter,
  version: Involvement,
  memberId: string | null,
): boolean {
  if (filter === 'all') return true;
  return involvesMember(version, memberId) === (filter === 'mine');
}

/**
 * What a bill in another currency comes to at its stored rate, as exact minor
 * units, plus the rate worded the larger-side-first way ("1 EUR = 91.25 INR").
 * Null for same-currency, rate-less or non-positive bills.
 */
export function fxView(
  amount: bigint,
  currency: string,
  homeCurrency: string,
  fx: FxRecord | null | undefined,
): { minor: bigint; currency: string; rate: string } | null {
  if (!fx || currency === homeCurrency || amount <= 0n) return null;
  try {
    const converted = convertWithRecord({ minor: amount, currency: currency as CurrencyCode }, fx);
    const { rate } = displayRate(fromFxRecord(fx));
    return {
      minor: converted.minor,
      currency: converted.currency,
      rate: `1 ${rate.from} = ${rateToDecimal(rate, 2)} ${rate.to}`,
    };
  } catch {
    return null;
  }
}
