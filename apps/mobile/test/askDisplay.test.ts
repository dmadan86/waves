import { describe, expect, it } from 'vitest';

import {
  answerParts,
  capitalizeFirst,
  changePercent,
  factTiles,
  localizeIsoDates,
} from '../src/lib/askDisplay';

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
  it('keeps the size of an amount in a currency Intl shows without decimals', () => {
    const shown = (text: string) =>
      answerParts(text, 'en-US')
        .filter((x) => x.bold)
        .map((x) => x.text)
        .join();
    expect(shown('You spent PKR 1500.00.')).toMatch(/\D1,500$/);
    expect(shown('You spent IDR 250000.00.')).toMatch(/\D250,000$/);
    expect(shown('You spent JPY 1500.')).toBe('¥1,500');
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

describe('localizeIsoDates', () => {
  const day = (locale: string, iso: string) =>
    new Intl.DateTimeFormat(locale, {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      timeZone: 'UTC',
    }).format(new Date(`${iso}T00:00:00Z`));

  it('writes a date the Indian English way', () => {
    expect(localizeIsoDates('Your insurance is due on 2026-12-01.', 'en-IN')).toBe(
      'Your insurance is due on 1 Dec 2026.',
    );
  });
  it('writes a date the US English way', () => {
    expect(localizeIsoDates('Due 2026-12-01.', 'en-US')).toBe('Due Dec 1, 2026.');
  });
  it('writes a date in Arabic and in Tamil', () => {
    const ar = localizeIsoDates('الموعد 2026-12-01', 'ar');
    expect(ar).toBe(`الموعد ${day('ar', '2026-12-01')}`);
    expect(ar).not.toMatch(/2026-12-01/);
    const ta = localizeIsoDates('தேதி 2026-12-01', 'ta-IN');
    expect(ta).toBe(`தேதி ${day('ta-IN', '2026-12-01')}`);
    expect(ta).not.toMatch(/2026-12-01/);
  });
  it('makes a range compact, dropping the from/between', () => {
    const phone =
      'Your records show income of ₹3,55,500 for the period from 2026-12-01 to 2026-12-11, but';
    expect(localizeIsoDates(phone, 'en-IN')).toBe(
      'Your records show income of ₹3,55,500 for the period 1–11 Dec 2026, but',
    );
    expect(localizeIsoDates('between 2026-12-01 and 2026-12-11', 'en-IN')).toBe('1–11 Dec 2026');
    expect(localizeIsoDates('2026-11-28 – 2026-12-03', 'en-IN')).toBe(
      localizeIsoDates('2026-11-28 to 2026-12-03', 'en-IN'),
    );
    expect(localizeIsoDates('2026-12-01 to 2026-12-11', 'en-US')).not.toMatch(/\d{4}-\d{2}/);
  });
  it('leaves a day that does not exist as written', () => {
    expect(localizeIsoDates('On 2026-02-30 you paid.', 'en-IN')).toBe('On 2026-02-30 you paid.');
    expect(localizeIsoDates('from 2026-02-30 to 2026-03-02', 'en-IN')).toBe(
      'from 2026-02-30 to 2 Mar 2026',
    );
  });
  it('leaves text with no dates unchanged', () => {
    const text = 'You spent INR 1,200.00 on 3 things, up 12% in 2026.';
    expect(localizeIsoDates(text, 'en-IN')).toBe(text);
  });
  it('does not touch dates inside numbers or ids', () => {
    for (const text of [
      'ref order-2026-12-01',
      'id 12026-12-01',
      'at 2026-12-01T10:00',
      'txn 2026-12-01-77',
      'code A2026-12-01',
    ]) {
      expect(localizeIsoDates(text, 'en-IN')).toBe(text);
    }
  });
  it('returns the text when the locale is unusable', () => {
    expect(localizeIsoDates('on 2026-12-01', '!!')).toBe('on 2026-12-01');
  });
});

describe('capitalizeFirst', () => {
  it('capitalises a lower-case fact label', () => {
    expect(capitalizeFirst('home: change', 'en-IN')).toBe('Home: change');
    expect(capitalizeFirst('Top merchant', 'en-IN')).toBe('Top merchant');
  });
  it('leaves scripts without case and empty text alone', () => {
    expect(capitalizeFirst('வீடு: மாற்றம்', 'ta-IN')).toBe('வீடு: மாற்றம்');
    expect(capitalizeFirst('المنزل: التغيير', 'ar')).toBe('المنزل: التغيير');
    expect(capitalizeFirst('', 'en')).toBe('');
  });
});
