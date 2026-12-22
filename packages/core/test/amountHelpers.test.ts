import { describe, expect, it } from 'vitest';

import { minorFromDigits } from '../src/money/currency';
import { minorInputOrZero, parseMinorInput, typedAmountText } from '../src/money/input';

describe('minorFromDigits', () => {
  it('joins digits by the currency exponent and drops what is past it', () => {
    expect(minorFromDigits('12', '5', 0)).toBe(12n);
    expect(minorFromDigits('12', '5', 2)).toBe(1250n);
    expect(minorFromDigits('12', '5', 3)).toBe(12500n);
    expect(minorFromDigits('10', '999', 2)).toBe(1099n);
    expect(minorFromDigits('', '', 2)).toBe(0n);
    expect(minorFromDigits('', '05', 2)).toBe(5n);
  });

  it('keeps figures a float cannot hold', () => {
    expect(minorFromDigits('90071992547409931', '01', 2)).toBe(9007199254740993101n);
  });
});

describe('minorInputOrZero', () => {
  it('is parseMinorInput, and zero for text or a currency it cannot read', () => {
    expect(minorInputOrZero('1,234.50', 'INR')).toBe(parseMinorInput('1,234.50', 'INR'));
    expect(minorInputOrZero('1.234', 'KWD')).toBe(1234n);
    expect(minorInputOrZero('', 'INR')).toBe(0n);
    expect(minorInputOrZero('12', '')).toBe(0n);
  });
});

describe('typedAmountText', () => {
  it('turns a lone decimal comma into a point, by the currency', () => {
    expect(typedAmountText(' 12,50 ', 'EUR')).toBe('12.50');
    expect(typedAmountText('1,250', 'KWD')).toBe('1.250');
  });

  it('leaves grouping, points and junk for the strict parser to judge', () => {
    expect(typedAmountText('1,250', 'INR')).toBe('1,250');
    expect(typedAmountText('1,23,456.78', 'INR')).toBe('1,23,456.78');
    expect(typedAmountText('12,50', 'JPY')).toBe('12,50');
    expect(typedAmountText('12.', 'EUR')).toBe('12.');
    expect(typedAmountText('-5', 'EUR')).toBe('-5');
  });

  it('reads native digits and Arabic separators', () => {
    expect(typedAmountText('١٢٫٥٠', 'EUR')).toBe('12.50');
    expect(typedAmountText('१२,५', 'INR')).toBe('12.5');
  });

  it('agrees with the forgiving field wherever it converts a comma', () => {
    for (const currency of ['JPY', 'INR', 'KWD'])
      for (const text of ['1,2', '12,50', '1,250'])
        if (typedAmountText(text, currency).includes('.'))
          expect(parseMinorInput(typedAmountText(text, currency), currency)).toBe(
            parseMinorInput(text, currency),
          );
  });
});
