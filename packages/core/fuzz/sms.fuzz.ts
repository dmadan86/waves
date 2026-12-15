import { parseSms } from '../src/sms';

/** Bank SMS text arrives from any sender; the parser returns null or a well-formed result. */
export function fuzz(data: Buffer): void {
  const p = parseSms(data.toString('utf8'));
  if (p === null) return;
  if (typeof p.amount.minor !== 'bigint') throw new Error('amount is not a bigint');
  if (!(p.confidence >= 0 && p.confidence <= 1)) throw new Error('confidence out of range');
}
