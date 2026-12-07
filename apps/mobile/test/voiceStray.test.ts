import { expect, it } from 'vitest';

import { parseVoiceExpenses } from '@/lib/voiceExpense';

it('a stray bare number does not fold two clear clauses into one total', () => {
  const result = parseVoiceExpenses('500 for food and 800 for petrol to testing 1', [], {});
  const cards = result.parts ?? result.items;
  const total = cards.reduce((sum, item) => sum + item.amountMajor, 0);
  // Whatever the stray "1" becomes, food and petrol are never summed into one 1,301 card.
  expect(cards.some((item) => item.amountMajor === 500)).toBe(true);
  expect(cards.some((item) => item.amountMajor === 800)).toBe(true);
  expect(total).toBeLessThanOrEqual(1301);
});
