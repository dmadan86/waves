import { describe, expect, it } from 'vitest';
import {
  consentState,
  grantConsent,
  parseConsent,
  revokeConsent,
} from '../src/lib/voiceConsentPure';

describe('voice consent resolution', () => {
  it('uses explicit decisions and preserves pending state without a decision', () => {
    expect(consentState(grantConsent(10))).toBe('granted');
    expect(consentState(revokeConsent(11))).toBe('revoked');
    expect(consentState(parseConsent('{bad json'))).toBe('needed');
    expect(consentState(parseConsent(JSON.stringify(grantConsent(10))), 2)).toBe('needed');
  });
});
