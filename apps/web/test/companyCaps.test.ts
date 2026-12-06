import { describe, expect, it } from 'vitest';

import { capWords } from '../src/lib/company/b511Strings';
import { newCapRule, newCapitalRule } from '../src/lib/company/settings';

describe('capital and cap rules', () => {
  it('builds a capital top-up with an exact string amount', () => {
    const r = newCapitalRule('a', 9007199254740993n, 'out', 'm', '2026-12-07T00:00:00Z');
    expect(r).toMatchObject({ type: 'capital', limitMinor: '9007199254740993', direction: 'out' });
  });
  it('maps presets to days or a period and rejects bad input', () => {
    expect(newCapRule('a', 100n, 'week', 0)).toMatchObject({ period: 'week' });
    expect(newCapRule('a', 100n, '3', 0)).toMatchObject({ period: 'days', days: 3 });
    expect(newCapRule('a', 100n, 'n', 10000)).toBeNull();
    expect(newCapRule('a', 0n, 'month', 0)).toBeNull();
  });
  it('has every word in all four languages', () => {
    const keys = Object.keys(capWords.en);
    for (const l of ['ta', 'hi', 'ar'] as const) expect(Object.keys(capWords[l])).toEqual(keys);
  });
});
