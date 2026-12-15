import { importSplitwiseCsv } from '../src/import/splitwise';

const sum = (r: Readonly<Record<string, bigint>>) => Object.values(r).reduce((a, b) => a + b, 0n);

/** Splitwise CSV export: documented as "never throws", shares and payers sum to the total. */
export function fuzz(data: Buffer): void {
  const out = importSplitwiseCsv(data.toString('utf8'));
  for (const e of out.expenses) {
    if (typeof e.amount !== 'bigint') throw new Error('amount is not a bigint');
    if (sum(e.shares) !== e.amount) throw new Error('shares do not sum to the total');
    if (sum(e.payers) !== e.amount) throw new Error('payers do not sum to the total');
  }
}
