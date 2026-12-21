import { describe, expect, it } from 'vitest';

import { repairExpenseWords } from '../src/lib/voice/repairHeardExpense';
import { parseVoiceExpenses } from '../src/lib/voiceExpense';

const first = (t: string) => parseVoiceExpenses(t, []).items[0];

describe('words in a neighbouring sentence attach to the amount (on-device parser)', () => {
  it('10,000 rupees. For food.', () => {
    const item = first('10,000 rupees. For food.');
    expect(item?.amountMajor).toBe(10000);
    expect(item?.note).toBe('food');
    expect(item?.category).toBe('food');
  });
  it('For food, 10,000', () => {
    expect(first('For food, 10,000')).toMatchObject({
      amountMajor: 10000,
      note: 'food',
      category: 'food',
    });
  });
  it('10k rupees. Lunch.', () => {
    expect(first('10k rupees. Lunch.')).toMatchObject({
      amountMajor: 10000,
      note: 'Lunch',
      category: 'food',
    });
  });
  it('Paid 500. It was for auto.', () => {
    expect(first('Paid 500. It was for auto.')).toMatchObject({ amountMajor: 500, note: 'auto' });
  });
});

describe('repairing an agent expense that came back without words', () => {
  const bare = { type: 'add_personal', description: '', amountMinor: '1000000', currency: 'INR' };
  it('fills the description and category from the transcript', () => {
    const fixed = repairExpenseWords(bare, '10,000 rupees. For food.');
    expect(fixed.description).toBe('food');
    expect((fixed as { category?: string }).category).toBe('food');
  });
  it('treats "An expense" as no words', () => {
    expect(
      repairExpenseWords({ ...bare, description: 'An expense' }, '10k rupees. Lunch.').description,
    ).toBe('Lunch');
  });
  it('never replaces what the agent gave', () => {
    const given = { ...bare, description: 'Dinner', category: 'food' };
    expect(repairExpenseWords(given, '10,000 rupees. For fuel.')).toBe(given);
  });
  it('adds only the category when the words are there', () => {
    const fixed = repairExpenseWords({ ...bare, description: 'Lunch' }, '10,000 rupees. Lunch.');
    expect(fixed.description).toBe('Lunch');
    expect((fixed as { category?: string }).category).toBe('food');
  });
  it('leaves other actions alone', () => {
    const income = { type: 'add_income', description: '' };
    expect(repairExpenseWords(income, 'salary 5000')).toBe(income);
  });
});
