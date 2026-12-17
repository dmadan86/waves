import { describe, expect, it } from 'vitest';
import { createOfferGuard } from '../src/lib/rewardedAdOfferGuard';

describe('createOfferGuard', () => {
  it('requires focus and invalidates pending work on blur/refocus', () => {
    const guard = createOfferGuard();
    const request = guard.begin();
    expect(guard.isCurrent(request)).toBe(false);
    guard.setFocused(true);
    const focusedRequest = guard.begin();
    expect(guard.isCurrent(focusedRequest)).toBe(true);
    guard.setFocused(false);
    guard.setFocused(true);
    expect(guard.isCurrent(focusedRequest)).toBe(false);
  });
  it('keeps current work across redundant focus updates', () => {
    const guard = createOfferGuard();
    guard.setFocused(true);
    const request = guard.begin();
    guard.setFocused(true);
    expect(guard.isCurrent(request)).toBe(true);
    expect(guard.isCurrent(guard.begin())).toBe(true);
    expect(guard.isCurrent(request)).toBe(false);
  });
});
