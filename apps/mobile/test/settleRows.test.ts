import { describe, expect, it } from 'vitest';

import { otherRowLabel, rowPosition, transferLabel } from '../src/lib/settleRowLabels';

describe('rowPosition', () => {
  it('draws the right slice of the card', () => {
    expect(rowPosition(true, true)).toBe('only');
    expect(rowPosition(true, false)).toBe('first');
    expect(rowPosition(false, false)).toBe('middle');
    expect(rowPosition(false, true)).toBe('last');
  });
});

describe('transferLabel', () => {
  it('says the sentence, then the amount in the row currency', () => {
    expect(transferLabel('You pay Ravi', 150000n, 'INR', 'en-IN')).toMatch(
      /^You pay Ravi\. .*1,500/,
    );
    expect(transferLabel('Ravi pays you', 2500n, 'USD', 'en-US')).toBe('Ravi pays you. $25.00');
  });
});

describe('otherRowLabel', () => {
  const base = { who: 'A pays B', amount: 1000n, currency: 'USD', locale: 'en-US' };
  it('a row that opens something is one button: who, amount', () => {
    expect(otherRowLabel({ ...base, dateText: '3 Nov 2026', pressable: true })).toBe(
      'A pays B. $10.00',
    );
  });
  it('a read-only row also says its date', () => {
    expect(otherRowLabel({ ...base, dateText: '3 Nov 2026', pressable: false })).toBe(
      'A pays B. $10.00. 3 Nov 2026',
    );
    expect(otherRowLabel({ ...base, dateText: null, pressable: false })).toBe('A pays B. $10.00');
  });
});
