/** Whether a foregrounding should wipe the old sign-in error (not mid sign-in). */
export function shouldClearAuthError(next: string, busy: boolean): boolean {
  return next === 'active' && !busy;
}
