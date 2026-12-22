/**
 * The pure pieces behind the foreign-currency rate card.
 *
 * `currencyMark` and `currencyName` label the currency chips; `parseMinor` is
 * how the card reads "what your bank charged" before implying a rate from it.
 * It must read digits, never a float — `4562.50` is 456250 paise exactly — and
 * refuse anything that is not plainly an amount, so the card can say so rather
 * than store a rate implied by garbage. The rest of the card (the effect that
 * recomputes the rate when the expense amount changes) is React state and is
 * left to the device flows.
 */

import { describe, expect, it, vi } from 'vitest';

import { money, rateFromAmounts, rateToDecimal } from '@waves/core';

import { currencyMark, currencyName } from '../src/lib/tripRates';

// The component module pulls React Native, the UI kit and the network in at
// import time; none of that is under test here.
vi.mock('react-native', () => ({ TextInput: () => null, View: () => null }));
vi.mock('expo-linear-gradient', () => ({ LinearGradient: () => null }));
vi.mock('@waves/ui', () => ({
  Button: () => null,
  Callout: () => null,
  Card: () => null,
  ChipRow: () => null,
  Row: () => null,
  Text: () => null,
  useTheme: () => ({}),
}));
vi.mock('@/i18n', () => ({ useStrings: () => ({ t: {} }) }));
vi.mock('@/lib/errors', () => ({ friendlyError: (error: unknown) => String(error) }));
vi.mock('@/data/api', () => ({ fetchFxRate: vi.fn() }));

const { parseMinor } = await import('../src/components/CurrencyRate');

describe('currencyMark', () => {
  it('gives a currency’s own symbol', () => {
    expect(currencyMark('INR')).toBe('₹');
    expect(currencyMark('USD')).toBe('$');
    expect(currencyMark('EUR')).toBe('€');
  });

  it('is empty when the only "symbol" is the code itself, so a chip never reads "AED AED"', () => {
    expect(currencyMark('AED')).toBe('');
    expect(currencyMark('SGD')).toBe('');
    expect(currencyMark('ZZZ')).toBe('');
  });
});

describe('currencyName', () => {
  it('names a currency in the reader’s language', () => {
    // Case-insensitive: ICU releases have differed on "Dong" vs "dong".
    expect(currencyName('VND', 'en')).toMatch(/^vietnamese dong$/i);
    expect(currencyName('INR', 'en')).toMatch(/^indian rupee$/i);
  });

  it('is null — not the code again — where the platform has no name for it', () => {
    expect(currencyName('ZZZ', 'en')).toBeNull();
  });

  it('is null rather than a crash for a code or locale the platform rejects', () => {
    expect(currencyName('not-a-code', 'en')).toBeNull();
    expect(currencyName('INR', '!!')).toBeNull();
  });

  it('is null when the runtime has no Intl.DisplayNames at all', () => {
    const original = Intl.DisplayNames;
    try {
      (Intl as { DisplayNames?: unknown }).DisplayNames = undefined;
      expect(currencyName('INR', 'en')).toBeNull();
    } finally {
      (Intl as { DisplayNames?: unknown }).DisplayNames = original;
    }
  });
});

describe('parseMinor (the charged amount)', () => {
  it('reads decimal text as exact minor units', () => {
    expect(parseMinor('4562.50', 'INR')).toBe(456_250n);
    expect(parseMinor('4562.5', 'INR')).toBe(456_250n);
    expect(parseMinor('4562', 'INR')).toBe(456_200n);
    expect(parseMinor('  0.07 ', 'INR')).toBe(7n);
  });

  it('ignores thousands separators', () => {
    expect(parseMinor('1,23,456.78', 'INR')).toBe(12_345_678n);
  });

  // A phone set to German types the decimal point as a comma: this read ₹1,250, a rate 100x out.
  it('reads a lone decimal comma as the expense amount does, and localised digits', () => {
    expect(parseMinor('12,50', 'EUR')).toBe(1250n);
    expect(parseMinor('12,5', 'EUR')).toBe(1250n);
    expect(parseMinor('1,250', 'EUR')).toBe(125_000n);
    expect(parseMinor('1,250', 'KWD')).toBe(1250n);
    expect(parseMinor('1,500', 'JPY')).toBe(1500n);
    expect(parseMinor('١٢٫٥٠', 'EUR')).toBe(1250n);
  });

  it('uses the currency’s own exponent', () => {
    expect(parseMinor('1500', 'JPY')).toBe(1_500n);
    expect(parseMinor('1.234', 'KWD')).toBe(1_234n);
  });

  // A rate built from "10.999" read as ₹10.99 would be for a figure nobody typed.
  it('refuses a charged amount with more decimals than the currency has', () => {
    expect(() => parseMinor('10.999', 'INR')).toThrow('not an amount');
    expect(() => parseMinor('1500.9', 'JPY')).toThrow('not an amount');
    // Trailing zeros past the currency's decimals change nothing.
    expect(parseMinor('1500.00', 'JPY')).toBe(1500n);
    expect(parseMinor('10.990', 'INR')).toBe(1099n);
  });

  it('refuses anything that is not plainly an amount', () => {
    for (const text of ['', '   ', 'abc', '-5', '1e3', '.5', '5.', '12.3.4', '₹100']) {
      expect(() => parseMinor(text, 'INR'), text).toThrow('not an amount');
    }
  });

  it('implies the rate the card stores from what the bank charged', () => {
    // $50.00 charged as ₹4,150.00 → 83 rupees to the dollar.
    const rate = rateFromAmounts(
      money(5_000n, 'USD' as never),
      money(parseMinor('4,150.00', 'INR'), 'INR' as never),
    );
    expect(Number(rateToDecimal(rate))).toBe(83);
  });
});
