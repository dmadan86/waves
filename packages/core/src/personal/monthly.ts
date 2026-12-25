import type { Cadence } from './types';

/**
 * What a repeating amount comes to in an average month: its yearly amount over 12,
 * rounded half up once. Weekly is 52 weeks a year. Twice a month is twice whatever
 * the interval, which that cadence ignores (see `PersonalRecurring.interval`).
 */
export function monthlyEquivalent(rule: {
  readonly amount: bigint;
  readonly cadence: Cadence;
  readonly interval: number;
}): bigint {
  const every = BigInt(Math.max(1, Math.trunc(rule.interval)));
  switch (rule.cadence) {
    case 'weekly':
      return divRound(rule.amount * 52n, 12n * every);
    case 'semimonthly':
      return rule.amount * 2n;
    case 'yearly':
      return divRound(rule.amount, 12n * every);
    default:
      return divRound(rule.amount, every);
  }
}

/** Round-half-up integer division for non-negative values. */
function divRound(numerator: bigint, denominator: bigint): bigint {
  return (numerator * 2n + denominator) / (denominator * 2n);
}
