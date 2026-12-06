/**
 * The same message read for four countries. The parser is told the user's
 * region by the app; with none it falls back to rupees and day-first dates, so
 * these pin that a US, UK or UAE user is no longer read as Indian while India
 * stays exactly as it was.
 */

import { describe, expect, it } from 'vitest';

import { guessCategory, parseSms, proposeFromSms } from '../src/index.js';

const day = (body: string, region: string) =>
  parseSms(body, { region })?.occurredAt?.slice(0, 10) ?? null;

describe('a date written 12/05/2026', () => {
  const body = 'Card ending 1234 charged 12.00 at TARGET on 12/05/2026';

  it.each([
    ['US', '2026-12-05'], // December 5
    ['GB', '2026-05-12'], // 12 May
    ['IN', '2026-05-12'],
    ['AE', '2026-05-12'],
  ])('is read for %s as %s', (region, expected) => {
    expect(day(body, region)).toBe(expected);
  });
});

describe('a message that names no currency', () => {
  const body = 'Card ending 1234 charged 12.00 at TARGET';

  it.each([
    ['US', 'USD'],
    ['GB', 'GBP'],
    ['IN', 'INR'],
    ['AE', 'AED'],
  ])('is in the region currency for %s: %s', (region, currency) => {
    expect(parseSms(body, { region })?.amount.currency).toBe(currency);
  });

  it('is still rupees with no region at all (the old default)', () => {
    expect(parseSms(body)?.amount.currency).toBe('INR');
  });
});

describe('a bare $ sign', () => {
  it('is dollars for a US user', () => {
    const parsed = parseSms('You spent $12.00 at STARBUCKS with card ending 4471', {
      region: 'US',
    });
    expect(parsed?.amount.currency).toBe('USD');
    expect(parsed?.amount.minor).toBe(1200n);
  });
});

describe('proposeFromSms with the user region', () => {
  it('files a US message on the day it names, in dollars', () => {
    const [candidate] = proposeFromSms(
      [
        {
          body: 'Card ending 1234 charged 12.00 at TARGET on 12/05/2026',
          receivedAt: '2026-12-06T10:00:00.000Z',
          sender: 'CHASE',
        },
      ],
      { context: { region: 'US' } },
    );
    expect(candidate?.amount.currency).toBe('USD');
    expect(candidate?.at.slice(0, 10)).toBe('2026-12-05');
  });
});

describe('category words by country', () => {
  it('knows US shop names only when told the country', () => {
    expect(guessCategory('costco', 'US')).toBe('groceries');
    expect(guessCategory('costco')).not.toBe('groceries');
  });

  it('treats gas as fuel for a US user', () => {
    expect(guessCategory('gas', 'US')).toBe('travel');
  });

  it('leaves India as it was and knows Gulf chains in the UAE', () => {
    expect(guessCategory('swiggy', 'IN')).toBe(guessCategory('swiggy'));
    expect(guessCategory('talabat', 'AE')).toBe('food');
  });
});
