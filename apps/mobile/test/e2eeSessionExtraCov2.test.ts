import { describe, it, expect } from 'vitest';
import { SessionGeneration } from '@/e2ee/session';
describe('session generation snapshots', () => {
  it('only matches the current snapshot', () => {
    const s = new SessionGeneration();
    const initial = s.snapshot();
    s.invalidate();
    expect(s.matches(initial)).toBe(false);
  });
});
