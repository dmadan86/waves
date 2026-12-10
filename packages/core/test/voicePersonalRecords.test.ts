import { describe, expect, it } from 'vitest';

import {
  detectPersonalRecord,
  isQuestionPhrase,
  dueDateForDay,
  incomeCategoryFor,
  nextDueDate,
} from '../src/voice/personalRecords.js';

describe('due dates', () => {
  it('resolves "the 10th" to the next 10th', () => {
    expect(dueDateForDay('2026-12-02', 10)).toBe('2026-12-10');
    expect(dueDateForDay('2026-12-10', 10)).toBe('2026-12-10');
    expect(dueDateForDay('2026-12-15', 10)).toBe('2027-01-10');
    expect(dueDateForDay('2026-01-31', 30)).toBe('2026-02-28');
    expect(dueDateForDay('2026-02-10', 31)).toBe('2026-02-28');
  });

  it('keeps a future date and rolls a past one to the next such day', () => {
    expect(nextDueDate('2026-12-02', '2027-03-05')).toBe('2027-03-05');
    expect(nextDueDate('2026-12-15', '2026-12-10')).toBe('2027-01-10');
    expect(nextDueDate('2026-01-31', '2026-01-30')).toBe('2026-02-28');
  });
});

describe('detectPersonalRecord', () => {
  const today = '2026-12-02';
  it('reads income', () => {
    expect(detectPersonalRecord('got 5000 from Kumar', today)).toEqual({
      kind: 'income',
      amountMajor: 5000,
      currency: null,
      note: 'Kumar',
      category: 'inc.other',
      date: today,
    });
    expect(detectPersonalRecord('salary 60000 came in', today)).toMatchObject({
      kind: 'income',
      amountMajor: 60000,
      category: 'inc.salary',
    });
    expect(detectPersonalRecord('received 2.5k interest', today)).toMatchObject({
      amountMajor: 2500,
      category: 'inc.interest',
    });
  });

  it('reads a bill due on a day', () => {
    expect(detectPersonalRecord('electricity 2400 due on the 10th', today)).toEqual({
      kind: 'bill',
      amountMajor: 2400,
      currency: null,
      note: 'electricity',
      dueDate: '2026-12-10',
    });
    expect(detectPersonalRecord('wifi 999 due 1st', '2026-12-02')).toMatchObject({
      dueDate: '2027-01-01',
    });
  });

  it('keeps the currency the sentence names, out of the note', () => {
    expect(detectPersonalRecord('got 50 USD salary', today)).toMatchObject({
      currency: 'USD',
      note: 'salary',
    });
    expect(detectPersonalRecord('got 50 dollars bonus', today)).toMatchObject({ currency: 'USD' });
    expect(detectPersonalRecord('netflix €9 due on the 5th', today)).toMatchObject({
      currency: 'EUR',
    });
    // Lower-case three-letter words are words, not codes.
    expect(detectPersonalRecord('got 50 to try', today)).toMatchObject({ currency: null });
  });

  it('dates income on the day the sentence names', () => {
    expect(detectPersonalRecord('got 500 salary yesterday', '2026-10-19')).toMatchObject({
      date: '2026-10-18',
      note: 'salary',
    });
    expect(detectPersonalRecord('got 500 day before yesterday', '2026-11-01')).toMatchObject({
      date: '2026-10-30',
    });
    expect(detectPersonalRecord('salary 60000 came in on the 1st', '2026-10-19')).toMatchObject({
      date: '2026-10-01',
    });
    expect(detectPersonalRecord('got 500 on the 25th', '2026-01-19')).toMatchObject({
      date: '2025-12-25',
    });
  });

  it('reads a question as a question, never a record (#2559)', () => {
    for (const text of [
      'Was 5000 credited yesterday?',
      'was 5000 credited yesterday',
      'did I get 20000 salary',
      'is electricity 2400 due on the 10th',
      'salary 60000 came in?',
    ])
      expect(detectPersonalRecord(text, today), text).toBeNull();
    expect(isQuestionPhrase('Was 5000 credited yesterday?')).toBe(true);
    expect(isQuestionPhrase('got 5000 from Kumar')).toBe(false);
  });

  it('cuts the spoken currency out of the note by its own place (#2559)', () => {
    expect(detectPersonalRecord('got 50 for audit aud', today)).toMatchObject({
      currency: 'AUD',
      note: 'for audit',
    });
  });

  it('leaves expenses and money between people alone', () => {
    for (const text of [
      'lunch 500',
      'paid 500 for dinner',
      'Kumar paid me 5000',
      'I lent Kumar 5000',
      'got a refund of 500',
      'dinner 5000 on the 10th',
    ])
      expect(detectPersonalRecord(text, today)).toBeNull();
  });
});

describe('incomeCategoryFor', () => {
  it('maps a source word to a stored id and anything else to other', () => {
    expect(incomeCategoryFor('salary')).toBe('inc.salary');
    expect(incomeCategoryFor('inc.bonus')).toBe('inc.bonus');
    expect(incomeCategoryFor('lottery')).toBe('inc.other');
    expect(incomeCategoryFor(undefined)).toBe('inc.other');
  });
});
