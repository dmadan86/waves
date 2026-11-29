import { describe, expect, it } from 'vitest';

import { answerParts, changePercent, factTiles } from '../src/lib/askDisplay';

describe('answerParts', () => {
  it('rewrites INR x.xx as whole units, bold, and leaves other text', () => {
    const p = answerParts(
      'You spent INR 1,12,750.00, down from INR 2,14,404.00 (−INR 1,01,654.00).',
      'en-IN',
    );
    expect(p.filter((x) => x.bold).map((x) => x.text)).toEqual([
      '₹1,12,750',
      '₹2,14,404',
      '−₹1,01,654',
    ]);
    expect(p.map((x) => x.text).join('')).not.toMatch(/INR|\.00/);
  });
  it('leaves text without an amount alone', () => {
    expect(answerParts('No data.', 'en-IN')).toEqual([{ text: 'No data.', bold: false }]);
  });
});

describe('facts', () => {
  const facts = [
    { label: 'Spent this period', amountMinor: '11275000', currency: 'INR' },
    { label: 'Spent in the previous period', amountMinor: '21440400', currency: 'INR' },
    { label: 'Change', amountMinor: '-10165400', currency: 'INR' },
    { label: 'home: change', amountMinor: '2575000', currency: 'INR' },
    { label: 'Top merchant: Loan', amountMinor: '9100000', currency: 'INR' },
  ];
  it('computes the percent change', () => expect(changePercent(facts)).toBe(-47));
  it('drops a merchant that is really a category', () => {
    expect(factTiles(facts).map((t) => t.kind)).toEqual([
      'spent',
      'previous',
      'change',
      'category',
      'merchant',
    ]);
    expect(
      factTiles([
        ...facts.slice(0, 3),
        { label: 'loan: change', amountMinor: '1', currency: 'INR' },
        facts[4]!,
      ]).map((t) => t.kind),
    ).not.toContain('merchant');
  });
});
