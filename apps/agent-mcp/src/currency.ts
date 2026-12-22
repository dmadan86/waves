/**
 * How many decimals an amount in minor units carries, per currency.
 *
 * The ledger stores ISO 4217 minor units, so this is `minorUnitExponent` from
 * `@waves/core` (`packages/core/src/money/currency.ts`), inlined because this
 * server deliberately depends on nothing in the workspace. currency.test.ts
 * holds the two tables equal. Never ask `Intl` instead: CLDR displays PKR, IDR,
 * COP and others with no decimals, which reads 150000 paisa as Rs 150,000.
 */
export const MINOR_UNIT_EXPONENTS: Readonly<Record<string, number>> = Object.freeze({
  BIF: 0,
  CLP: 0,
  DJF: 0,
  GNF: 0,
  ISK: 0,
  JPY: 0,
  KMF: 0,
  KRW: 0,
  PYG: 0,
  RWF: 0,
  UGX: 0,
  UYI: 0,
  VND: 0,
  VUV: 0,
  XAF: 0,
  XOF: 0,
  XPF: 0,
  BHD: 3,
  IQD: 3,
  JOD: 3,
  KWD: 3,
  LYD: 3,
  OMR: 3,
  TND: 3,
});

/** Digits after the point in a currency's major unit (JPY 0, KWD 3); 2 for anything not listed. */
export function currencyDigits(currency: string): number {
  return MINOR_UNIT_EXPONENTS[currency] ?? 2;
}
