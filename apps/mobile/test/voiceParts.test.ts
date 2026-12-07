/**
 * The voice review shows one card per "<amount> for <thing>" clause (`parts`), while `items`
 * keeps the summed expense the inbox filing and the agent path use.
 */

import { describe, expect, it } from 'vitest';

import { parseVoiceExpenses } from '@/lib/voiceExpense';

const cards = (say: string) => {
  const result = parseVoiceExpenses(say, [], {});
  return (result.parts ?? result.items).map((item) => [item.note, item.amountMajor]);
};

describe('one card per clause', () => {
  it('"500 for food and 800 for petrol" is two', () => {
    expect(cards('500 for food and 800 for petrol')).toEqual([
      ['food', 500],
      ['petrol', 800],
    ]);
  });
  it('the owner sentence, with its full stops and "split equally"', () => {
    expect(cards('500 rupees for food. And 800 rupees for petrol. Split equally.')).toEqual([
      ['food', 500],
      ['petrol', 800],
    ]);
  });
  it('commas and "and" in one list: three', () => {
    expect(cards('₹300 for auto, 450 for lunch and 90 for tea')).toEqual([
      ['auto', 300],
      ['lunch', 450],
      ['tea', 90],
    ]);
  });
  it('Indian number forms: 1.5k, 1 lakh, "then"', () => {
    expect(cards('1.5k for taxi then 1 lakh for rent')).toEqual([
      ['taxi', 1500],
      ['rent', 100000],
    ]);
  });
});

describe('what stays one expense', () => {
  it('"and" joining people is not a second amount', () => {
    const rows = cards('1,200 for dinner with Priya and Ravi');
    expect(rows).toHaveLength(1);
    expect(rows[0]?.[1]).toBe(1200);
  });
  it('a bare amount with no thing of its own adds up: 2000 and 500 tip is 2500', () => {
    const rows = cards('paid 2000 and 500 tip for dinner');
    expect(rows).toHaveLength(1);
    expect(rows[0]?.[1]).toBe(2500);
  });
  it('a count before a noun is never added to the price: 3 beers for 600, 2 coffees for 100', () => {
    for (const [say, price, wrong] of [
      ['3 beers for 600', 600, 603],
      ['2 coffees for 100', 100, 102],
    ] as const) {
      const result = parseVoiceExpenses(say, [], {});
      const amounts = (result.parts ?? result.items).map((item) => item.amountMajor);
      expect(amounts).toContain(price);
      expect(amounts).not.toContain(wrong);
    }
  });
  it('the summed expense is still what filing uses', () => {
    const result = parseVoiceExpenses('500 for food and 800 for petrol', [], {});
    expect(result.items).toHaveLength(1);
    expect(result.items[0]?.amountMajor).toBe(1300);
  });
});
