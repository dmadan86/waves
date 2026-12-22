import { runInNewContext } from 'node:vm';

import { describe, expect, it } from 'vitest';

import {
  KNOWN_MINOR_UNIT_EXPONENTS,
  minorUnitExponent,
} from '../../../packages/core/src/money/currency';
import { CARD_SCRIPT } from './cardView';
import { currencyDigits, MINOR_UNIT_EXPONENTS } from './currency';

describe('currency decimals', () => {
  it('match the table in @waves/core, in both directions', () => {
    const codes = new Set([
      ...Object.keys(KNOWN_MINOR_UNIT_EXPONENTS),
      ...Object.keys(MINOR_UNIT_EXPONENTS),
    ]);
    for (const code of codes)
      expect([code, currencyDigits(code)]).toEqual([code, minorUnitExponent(code)]);
  });

  it('are the ISO 4217 ones where Intl may show fewer', () => {
    for (const code of ['PKR', 'IDR', 'COP', 'HUF', 'LBP', 'MMK']) {
      expect([code, currencyDigits(code)]).toEqual([code, 2]);
    }
    expect(currencyDigits('IQD')).toBe(3);
  });
});

describe('the card page', () => {
  /** An Intl whose currency data has no decimals for any currency, as CLDR has for PKR. */
  const zeroDecimalIntl = {
    NumberFormat: function (_locale: unknown, options: Intl.NumberFormatOptions) {
      return new Intl.NumberFormat('en-US', {
        minimumFractionDigits: 0,
        maximumFractionDigits: 0,
        ...options,
      });
    },
  };
  const formatMinor = (minor: string, currency: string): string => {
    const ctx: Record<string, unknown> = { Intl: zeroDecimalIntl };
    runInNewContext(CARD_SCRIPT, ctx);
    return (ctx.formatMinor as (m: string, c: string) => string)(minor, currency);
  };

  it("formats by the ledger's decimals, whatever the browser's currency data says", () => {
    expect(formatMinor('150000', 'PKR')).toMatch(/1,500\.00$/);
    expect(formatMinor('-150050', 'IDR')).toMatch(/^-.*1,500\.50$/);
    expect(formatMinor('1500', 'IQD')).toMatch(/1\.500$/);
    expect(formatMinor('1500', 'JPY')).toMatch(/1,500$/);
  });
});
