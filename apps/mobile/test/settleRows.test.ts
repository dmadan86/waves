import { describe, expect, it } from 'vitest';

import {
  otherRowLabel,
  rowPosition,
  stacksActions,
  transferLabel,
} from '../src/lib/settleRowLabels';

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

describe('stacksActions', () => {
  it('keeps short rows on one line', () => {
    expect(stacksActions('Ravi'.length + '₹1,500.00'.length, 1)).toBe(false);
    expect(stacksActions(10, 2)).toBe(false);
  });
  it('drops the actions under a long name or a big amount so the name keeps its width', () => {
    expect(stacksActions(32 + 12, 1)).toBe(true);
    expect(stacksActions(5 + 12, 2)).toBe(true);
  });
  it('has nothing to stack without actions', () => {
    expect(stacksActions(80, 0)).toBe(false);
  });
});
