import { describe, expect, it } from 'vitest';

import { ordinalDay } from '../src/lib/ordinalDay';

describe('ordinalDay', () => {
  it('writes English ordinals', () => {
    expect([1, 2, 3, 4, 11, 12, 13, 21, 22, 23, 28].map((d) => ordinalDay(d, 'en-IN'))).toEqual([
      '1st',
      '2nd',
      '3rd',
      '4th',
      '11th',
      '12th',
      '13th',
      '21st',
      '22nd',
      '23rd',
      '28th',
    ]);
  });
  it('leaves a bare number for other languages', () => {
    expect(ordinalDay(3, 'ta-IN')).toBe('3');
  });
});
