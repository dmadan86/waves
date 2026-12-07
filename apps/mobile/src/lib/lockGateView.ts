/**
 * What the lock gate draws. Never `app` while locked, so no ledger frame can
 * render before the unlock; `brand` is the splash field held while the first
 * biometric prompt is up, `lock` the real lock screen once it has failed.
 */
export type LockGateView = 'blank' | 'app' | 'brand' | 'lock';

export function lockGateView(s: { ready: boolean; locked: boolean; tried: boolean }): LockGateView {
  if (!s.ready) return 'blank';
  if (!s.locked) return 'app';
  return s.tried ? 'lock' : 'brand';
}
