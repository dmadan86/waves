import { parseLooseAmount } from '../src/import/amount';
import { parseMinorInput, sanitiseMinorInput } from '../src/money/input';

const CURRENCIES = ['INR', 'USD', 'JPY', 'KWD', 'EUR'];

/** Money text from CSVs and form fields: integer minor units, no NaN, no throw. */
export function fuzz(data: Buffer): void {
  if (data.length < 2) return;
  const currency = CURRENCIES[data[0]! % CURRENCIES.length]!;
  const style = (['auto', 'dot', 'comma'] as const)[data[1]! % 3]!;
  const text = data.subarray(2).toString('utf8');

  const loose = parseLooseAmount(text, currency, style);
  if (loose.ok && typeof loose.minor !== 'bigint') throw new Error('minor is not a bigint');
  if (!loose.ok && !['empty', 'unreadable', 'too_many_decimals'].includes(loose.reason)) {
    throw new Error('unknown failure reason');
  }

  const typed = parseMinorInput(sanitiseMinorInput(text, currency), currency);
  if (typeof typed !== 'bigint' || typed < 0n)
    throw new Error('typed amount is not a non-negative bigint');
}
