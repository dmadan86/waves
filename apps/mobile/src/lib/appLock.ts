/**
 * The pure decisions of the one app-wide lock. No React, no react-native: the
 * wiring (biometrics, AppState, auth) is in `lib/lock.tsx`; this is what is
 * unit-tested (test/appLock.test.ts).
 */

/**
 * Seconds away before the lock asks again. Fixed, not a choice (owner, 2026-12-11):
 * long enough to pay in a UPI app and come back, short enough to guard a phone left out.
 */
export const DEFAULT_GRACE_SECONDS = 120;

/** Can this device lock at all: biometric hardware AND biometrics or a passcode set up. */
export function canDeviceLock(
  hasHardware: boolean,
  enrolled: boolean,
  levelNone: boolean,
): boolean {
  return hasHardware && (enrolled || !levelNone);
}

/**
 * Default OFF: on only after the user said yes (the one-time ask, or Settings).
 * Nothing stored means "not asked yet", which `LockPrompt` turns into a question.
 */
export function resolveLockEnabled(stored: string | null, canLock: boolean): boolean {
  return canLock && stored === 'true';
}

/** Back from being away: ask again once the absence reaches the grace window. */
export function shouldRelock(awayMs: number, graceSeconds: number): boolean {
  return awayMs >= graceSeconds * 1000;
}

/**
 * What an `AppState` value means to the lock: gone, back, or neither.
 * `inactive` counts as leaving (the iOS app switcher reports it before
 * `background`); our own biometric sheet also reports it and is excluded by
 * `beginCheck`/`checking`.
 */
export function lockAwayTransition(state: string): 'away' | 'back' | 'ignore' {
  if (state === 'background' || state === 'inactive') return 'away';
  if (state === 'active') return 'back';
  return 'ignore';
}

/**
 * Biometric checks currently up. The OS sheet turns the app `inactive` (iOS) or
 * pauses the activity (Android); counting our own prompt as the user leaving
 * would re-lock the app because we asked it to unlock.
 */
let checks = 0;
export const beginCheck = (): void => {
  checks += 1;
};
export const endCheck = (): void => {
  checks = Math.max(0, checks - 1);
};
export const checking = (): boolean => checks > 0;
