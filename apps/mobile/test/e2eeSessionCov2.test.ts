import { describe, it, expect } from 'vitest';
import { canAdoptLegacyOwner, ownerMismatch, SessionGeneration } from '@/e2ee/session';
describe('E2EE session guards', () => {
  it('keeps accounts isolated and permits only the same legacy owner', () => {
    expect(ownerMismatch(null, 'a')).toBe(false);
    expect(ownerMismatch('a', 'b')).toBe(true);
    expect(canAdoptLegacyOwner('a', 'a')).toBe(true);
    expect(canAdoptLegacyOwner(null, 'a')).toBe(false);
  });
  it('invalidates captured asynchronous work on bump and invalidate', () => {
    const s = new SessionGeneration();
    const first = s.bump();
    expect(first()).toBe(true);
    const second = s.bump();
    expect(first()).toBe(false);
    expect(second()).toBe(true);
    s.invalidate();
    expect(second()).toBe(false);
    expect(s.matches(s.snapshot())).toBe(true);
  });
});
