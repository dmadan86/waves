import { describe, expect, it } from 'vitest';

import { regionSeed } from '@/lib/seedRegionPure';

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
