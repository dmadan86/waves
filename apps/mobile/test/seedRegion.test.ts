import { describe, expect, it } from 'vitest';

import { currencyForCountry, dialingCodeForCountry } from '@waves/core';

import { sampleDinnerAmount } from '@/lib/firstRunFlow';
import { accountDefaultCurrency, isIndiaRegion, regionSeed } from '@/lib/seedRegionPure';

describe('isIndiaRegion', () => {
  it('profile country wins, else device, unknown is no', () => {
    expect(isIndiaRegion('IN', 'US')).toBe(true);
    expect(isIndiaRegion(null, 'in')).toBe(true);
    expect(isIndiaRegion('US', 'IN')).toBe(false);
    expect(isIndiaRegion(null, null)).toBe(false);
  });
});

const now = Date.parse('2026-11-30T12:00:00Z');
const base = {
  countryCode: null,
  currency: 'INR',
  accountCreatedAt: '2026-11-30T10:00:00Z',
  now,
  groupCount: 0,
  personalCount: 0,
  deviceCountry: 'US',
  deviceCurrency: 'USD',
};
describe('regionSeed', () => {
  it('US phone, fresh account -> USD and US', () => {
    expect(regionSeed(base)).toEqual({ country_code: 'US', default_currency: 'USD' });
  });
  it('India phone stays INR, country filled', () => {
    expect(regionSeed({ ...base, deviceCountry: 'IN', deviceCurrency: 'INR' })).toEqual({
      country_code: 'IN',
    });
  });
  it('a user who picked EUR keeps it', () => {
    expect(regionSeed({ ...base, currency: 'EUR' })).toEqual({ country_code: 'US' });
  });
  it('existing data in INR keeps INR', () => {
    expect(regionSeed({ ...base, groupCount: 2 })).toEqual({ country_code: 'US' });
  });
  it('existing personal records keep INR', () => {
    expect(regionSeed({ ...base, personalCount: 1 })).toEqual({ country_code: 'US' });
  });
  it('never overwrites a country or touches an old account', () => {
    expect(regionSeed({ ...base, countryCode: 'IN' })).toBeNull();
    expect(regionSeed({ ...base, accountCreatedAt: '2026-10-01T10:00:00Z' })).toBeNull();
  });
});

describe('accountDefaultCurrency (before the region seed lands)', () => {
  const fresh = { accountCreatedAt: '2026-11-30T10:00:00Z', now };
  const newProfile = { default_currency: 'INR', country_code: null };
  it.each([
    ['US', 'USD'],
    ['GB', 'GBP'],
    ['AE', 'AED'],
    ['AU', 'AUD'],
    ['IN', 'INR'],
  ])('%s phone, fresh account -> %s', (country, expected) => {
    const device = currencyForCountry(country);
    expect(device).toBe(expected);
    expect(accountDefaultCurrency(newProfile, device, device, fresh)).toBe(expected);
  });
  it('a chosen country or currency is kept', () => {
    expect(
      accountDefaultCurrency({ default_currency: 'INR', country_code: 'IN' }, 'USD', 'INR', fresh),
    ).toBe('INR');
    expect(
      accountDefaultCurrency({ default_currency: 'EUR', country_code: null }, 'USD', null, fresh),
    ).toBe('EUR');
  });
  it('an old account keeps its stored currency', () => {
    const old = { accountCreatedAt: '2026-01-01T00:00:00Z', now };
    expect(accountDefaultCurrency(newProfile, 'USD', null, old)).toBe('INR');
  });
  it('unknown device region falls back to the stored value', () => {
    expect(accountDefaultCurrency(newProfile, null, null, fresh)).toBe('INR');
  });
});

describe('per-market locale defaults', () => {
  it.each([
    ['US', '+1'],
    ['GB', '+44'],
    ['AE', '+971'],
    ['AU', '+61'],
    ['IN', '+91'],
  ])('%s dials %s', (country, code) => {
    expect(dialingCodeForCountry(country)).toBe(code);
  });
  it('the sample dinner is sized to the currency, never a foreign amount', () => {
    expect(sampleDinnerAmount('INR')).toBe(1200);
    expect(sampleDinnerAmount('AED')).toBe(150);
    for (const c of ['USD', 'GBP', 'AUD']) expect(sampleDinnerAmount(c)).toBe(48);
  });
});
