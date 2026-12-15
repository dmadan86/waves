import { parseOfx } from '../src/statement/ofx';

/** OFX / QFX bank statement files: a result object, never an exception. */
export function fuzz(data: Buffer): void {
  const r = parseOfx(data.toString('utf8'));
  if (!r.ok) return;
  if (!Number.isInteger(r.skipped) || r.skipped < 0) throw new Error('bad skipped count');
  if (r.closingBalance !== null && !/^-?\d+$/.test(r.closingBalance)) {
    throw new Error('closing balance is not integer minor units');
  }
  for (const row of r.rows) {
    if (!/^\d+$/.test(row.amount))
      throw new Error('row amount is not unsigned integer minor units');
  }
}
