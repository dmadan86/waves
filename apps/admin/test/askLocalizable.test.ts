import { describe, expect, it } from 'vitest';

import {
  classifyLocalizable,
  monthlyEstimate,
  normalizeQuestion,
  repeatedQuestions,
  savingScale,
  summarizeLocalizable,
} from '../src/lib/askLocalizable';

const TODAY = '2026-12-11';

describe('classifyLocalizable', () => {
  it.each([
    ['When is my car insurance due?', 'dates'],
    ['PUC renewal date for the bike', 'dates'],
    ['when does my driving licence expire', 'dates'],
    ['how much EMI do I pay every month', 'loans'],
    ['what is left on my home loan', 'loans'],
    ['list my subscriptions', 'subscriptions'],
    ['when does netflix renew', 'subscriptions'],
    ['how much did I pay for school fees', 'kids'],
    ['export my expenses to excel', 'export'],
    ['what bills are due soon', 'upcoming'],
    ['does [person] owe me anything', 'balances'],
    ['how much did I spend on food last month', 'spend'],
    ['spent this month vs last month', 'spend'],
    ['what did I spend at [merchant] this year', 'spend'],
  ])('%s → %s', (q, cls) => {
    expect(classifyLocalizable(q, TODAY)).toBe(cls);
  });

  it('prefers the narrowest class', () => {
    expect(classifyLocalizable('subscription renewal dates', TODAY)).toBe('subscriptions');
    expect(classifyLocalizable('school fees due next month', TODAY)).toBe('kids');
  });

  it('leaves open-ended questions to the model', () => {
    expect(classifyLocalizable('how can I save more for a holiday?', TODAY)).toBeNull();
    expect(classifyLocalizable('what should I invest in next year', TODAY)).toBeNull();
    expect(classifyLocalizable('   ', TODAY)).toBeNull();
  });

  it('does not read "person" as "son"', () => {
    expect(classifyLocalizable('tell me about [person]', TODAY)).toBeNull();
  });
});

describe('normalizeQuestion', () => {
  it('lowercases, folds numbers to #, collapses spacing and drops trailing punctuation', () => {
    expect(normalizeQuestion('  How much on Food in 2026?? ')).toBe('how much on food in #');
    expect(normalizeQuestion('spent 1,250.50 at  [merchant]!')).toBe('spent # at [merchant]');
  });

  it('makes the same question the same key', () => {
    expect(normalizeQuestion('Top 5 shops in 2025')).toBe(
      normalizeQuestion('top 10 shops in 2026.'),
    );
  });
});

describe('summarizeLocalizable', () => {
  const rows = [
    { question: 'when is my insurance due', created_at: '2026-12-01T10:00:00Z', cost_minor: '3' },
    { question: 'my EMIs', created_at: '2026-12-03T10:00:00Z', cost_minor: 2 },
    { question: 'my loans', created_at: '2026-12-02T10:00:00Z' },
    { question: 'how do I save more', created_at: '2026-12-04T10:00:00Z', cost_minor: 9 },
    { question: null, created_at: '2026-12-05T10:00:00Z' },
  ];

  it('counts, prices (falling back to the average) and groups by class', () => {
    const s = summarizeLocalizable(rows, TODAY, 4);
    expect(s.total).toBe(4);
    expect(s.matched).toBe(3);
    expect(s.costMinor).toBe(3 + 2 + 4);
    expect(s.estimated).toBe(1);
    expect(s.byClass).toEqual([
      { cls: 'loans', label: 'Loans and EMIs', n: 2, costMinor: 6, estimated: 1 },
      { cls: 'dates', label: 'Dates and renewals', n: 1, costMinor: 3, estimated: 0 },
    ]);
    expect(s.recent.map((r) => [r.question, r.estimated])).toEqual([
      ['my EMIs', false],
      ['my loans', true],
      ['when is my insurance due', false],
    ]);
  });

  it('caps the recent list', () => {
    expect(summarizeLocalizable(rows, TODAY, 0, 1).recent).toHaveLength(1);
  });
});

describe('repeatedQuestions', () => {
  it('groups by the normalized key, most asked first, keeping the newest wording', () => {
    const out = repeatedQuestions(
      [
        { question: 'Top 5 shops?', created_at: '2026-12-01T00:00:00Z', cost_minor: 1 },
        { question: 'top 3 shops', created_at: '2026-12-03T00:00:00Z', cost_minor: 1 },
        { question: 'TOP 9 SHOPS', created_at: '2026-12-02T00:00:00Z' },
        { question: 'my emi', created_at: '2026-12-02T00:00:00Z' },
        { question: 'My EMI', created_at: '2026-12-04T00:00:00Z' },
        { question: 'one off', created_at: '2026-12-04T00:00:00Z' },
      ],
      TODAY,
      5,
    );
    expect(out).toEqual([
      {
        key: 'top # shops',
        example: 'top 3 shops',
        n: 3,
        costMinor: 7,
        estimated: 1,
        lastAt: '2026-12-03T00:00:00Z',
        cls: null,
      },
      {
        key: 'my emi',
        example: 'My EMI',
        n: 2,
        costMinor: 10,
        estimated: 2,
        lastAt: '2026-12-04T00:00:00Z',
        cls: 'loans',
      },
    ]);
  });
});

describe('monthlyEstimate', () => {
  it('scales a period to 30 days', () => {
    expect(monthlyEstimate(70, 7)).toBe(300);
    expect(monthlyEstimate(100, 30)).toBe(100);
    expect(monthlyEstimate(100, 0)).toBe(0);
  });
});

describe('savingScale', () => {
  it('scales by AI questions in the period over questions read, not by model calls', () => {
    // 500 rows returned of 2000; 400 of them had a question. A fallback model
    // doubling the calls must not move the scale.
    expect(savingScale({ read: 400, returned: 500, total: 2000 })).toBe(5);
  });

  it('is 1 when the page held every row, or nothing was read', () => {
    expect(savingScale({ read: 40, returned: 50, total: 50 })).toBe(1);
    expect(savingScale({ read: 0, returned: 500, total: 2000 })).toBe(1);
  });
});
