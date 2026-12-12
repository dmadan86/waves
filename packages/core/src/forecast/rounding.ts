import { minorUnitScale, type CurrencyCode } from '../money/currency';

/** Major-unit step for a daily/weekly target under 1,000 (₹10, £1, $1, AED 5). */
const TARGET_STEP: Readonly<Record<string, bigint>> = { INR: 10n, AED: 5n };
/** Major-unit step for a trim or a goal amount (₹100, £5, $5, AED 20). */
const TRIM_STEP: Readonly<Record<string, bigint>> = { INR: 100n, AED: 20n };

function scaled(base: bigint, major: bigint): bigint {
  // Coarser once the figure is big, so "₹84,730" reads as "₹84,700".
  return major >= 100_000n ? base * 100n : major >= 1_000n ? base * 10n : base;
}

/** Round a (non-negative) target DOWN to a friendly step for the currency. */
export function roundTarget(amount: bigint, currency: CurrencyCode): bigint {
  if (amount <= 0n) return 0n;
  const unit = minorUnitScale(currency);
  const step = scaled(TARGET_STEP[currency] ?? 1n, amount / unit) * unit;
  return (amount / step) * step;
}

/** The step for trim / lower-target maths. */
export function trimStep(currency: CurrencyCode): bigint {
  return (TRIM_STEP[currency] ?? 5n) * minorUnitScale(currency);
}
export const roundDownTo = (amount: bigint, step: bigint): bigint =>
  amount <= 0n ? 0n : (amount / step) * step;
export const roundUpTo = (amount: bigint, step: bigint): bigint =>
  amount <= 0n ? 0n : ((amount + step - 1n) / step) * step;
