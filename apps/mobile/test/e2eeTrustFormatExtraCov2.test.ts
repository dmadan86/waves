import { describe, it, expect } from 'vitest';
import { formatSafetyNumber, fingerprintMatches } from '@/e2ee/trustFormat';
describe('safety number edge cases', () => {
  it('strips punctuation before validation and normalizes proof text', () => {
    const digits = '12345'.repeat(12);
    expect(formatSafetyNumber(digits.replace(/(.{5})/g, '$1-'))).toBe(
      digits.match(/.{5}/g)!.join(' '),
    );
    expect(fingerprintMatches(' ABC ', { hex: 'abc', digits })).toBe(true);
  });
});
