/**
 * The account country reaches the paste parser: the same pasted message is a
 * US dollar payment on Dec 5 for a US user, and stays rupees for India.
 */

import { proposeFromSms, type SmsMessage } from '@waves/core';
import { describe, expect, it } from 'vitest';

import { planSmsDrafts, unreadableCount } from '@/lib/smsDrafts';
import { smsParseContext } from '@/lib/smsContext';

const BODY = 'Card ending 1234 charged 12.00 at COSTCO on 12/05/2026';
const message: SmsMessage = {
  body: BODY,
  receivedAt: '2026-12-06T10:00:00.000Z',
  sender: 'CHASE',
};

describe('smsParseContext', () => {
  it.each([
    ['US', 'US'],
    ['gb', 'GB'],
    ['UK', 'GB'],
    ['IN', 'IN'],
    ['AE', 'AE'],
    [null, null],
    ['', null],
  ])('%s -> region %s', (country, region) => {
    expect(smsParseContext(country).region).toBe(region);
  });
});

describe('pasted messages read for the user country', () => {
  it.each([
    ['US', 'USD', '2026-12-05', 'groceries'],
    ['GB', 'GBP', '2026-05-12', null],
    ['IN', 'INR', '2026-05-12', null],
    ['AE', 'AED', '2026-05-12', null],
  ])('%s: %s on %s', (country, currency, day, category) => {
    const context = smsParseContext(country);
    const candidates = proposeFromSms([message], { context });
    expect(candidates[0]?.amount.currency).toBe(currency);
    expect(candidates[0]?.at.slice(0, 10)).toBe(day);
    const [draft] = planSmsDrafts({
      candidates,
      chosen: new Set(candidates.map((item) => item.dedupeKey)),
      readKeys: new Set(),
      bodies: new Map(),
      countryCode: country,
    });
    expect(draft?.category ?? null).toBe(category);
  });

  it('counts a US message as readable with the US context', () => {
    expect(unreadableCount([BODY], smsParseContext('US'))).toBe(0);
  });
});
