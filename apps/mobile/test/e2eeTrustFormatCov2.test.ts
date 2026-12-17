import { describe, it, expect } from 'vitest';
import { deviceFingerprint, fingerprintMatches, formatSafetyNumber } from '@/e2ee/trustFormat';
describe('device trust formatting', () => {
  it('makes stable full fingerprints and accepts QR or typed form', () => {
    const fp = deviceFingerprint('device', Uint8Array.of(1, 2), Uint8Array.of(3));
    expect(fp.hex).toHaveLength(64);
    expect(fp.digits).toHaveLength(60);
    expect(deviceFingerprint('device', Uint8Array.of(1, 2), Uint8Array.of(3))).toEqual(fp);
    expect(fingerprintMatches(` ${fp.hex.toUpperCase()} `, fp)).toBe(true);
    expect(fingerprintMatches(fp.digits.match(/.{5}/g)!.join(' '), fp)).toBe(true);
    expect(fingerprintMatches('bad', fp)).toBe(false);
  });
  it('groups exactly sixty digits in five digit blocks', () => {
    expect(formatSafetyNumber('12345 '.repeat(12).trim())).toBe('12345 '.repeat(11) + '12345');
    expect(() => formatSafetyNumber('123')).toThrow();
  });
});
