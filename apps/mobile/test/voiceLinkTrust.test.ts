import { beforeEach, describe, expect, it } from 'vitest';

import {
  isIssuedLinkNonce,
  issueLinkNonce,
  resetIssuedLinkNonces,
} from '../src/lib/voiceLinkTrustPure';

describe('voice link nonce', () => {
  beforeEach(resetIssuedLinkNonces);

  it('trusts only a nonce the app issued', () => {
    issueLinkNonce('abc-123');
    expect(isIssuedLinkNonce('abc-123')).toBe(true);
    expect(isIssuedLinkNonce('abc-124')).toBe(false);
  });

  it('rejects a missing, empty or non-string nonce', () => {
    issueLinkNonce('');
    expect(isIssuedLinkNonce(undefined)).toBe(false);
    expect(isIssuedLinkNonce('')).toBe(false);
    expect(isIssuedLinkNonce(['abc'])).toBe(false);
  });

  it('rejects a link-supplied nonce when nothing was issued', () => {
    expect(isIssuedLinkNonce('1733700000000')).toBe(false);
  });
});
