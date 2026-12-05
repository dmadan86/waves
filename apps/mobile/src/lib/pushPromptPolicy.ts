/**
 * When to ask about notifications again, and what the button does. Pure, so the
 * cadence is testable without a clock or a phone; storage and the OS live in
 * `pushPromptStore` and `lib/push`.
 *
 * Asked only at a moment that earns it (joining or creating a group, a first
 * shared expense) — never on a timer. After a "Not now" it waits a week, after
 * the second a month, and after the third it does not ask again unprompted
 * (Settings still has the switch).
 */

// Type-only, so this stays testable without the native modules `push` loads.
import type { PushPermission } from './push';

type Permission = `${PushPermission}`;

const DAY_MS = 24 * 60 * 60 * 1000;
export const FIRST_GAP_MS = 7 * DAY_MS;
export const SECOND_GAP_MS = 30 * DAY_MS;
/** Dismissals after which it never asks unprompted. */
export const MAX_DISMISSALS = 3;

export interface PushPromptState {
  /** When the prompt was last put on screen, in ms; null if never. */
  lastShownAt: number | null;
  dismissCount: number;
}

export const EMPTY_PUSH_PROMPT_STATE: PushPromptState = { lastShownAt: null, dismissCount: 0 };

export function shouldShowPushPrompt(input: {
  now: number;
  state: PushPromptState;
  permission: Permission;
}): boolean {
  const { now, state, permission } = input;
  if (permission === 'granted') return false;
  if (state.dismissCount >= MAX_DISMISSALS) return false;
  if (state.lastShownAt === null) return true;
  const elapsed = now - state.lastShownAt;
  // A clock that moved backwards must not silence the prompt for months.
  if (elapsed < 0) return true;
  return elapsed >= (state.dismissCount >= 2 ? SECOND_GAP_MS : FIRST_GAP_MS);
}

/** Ask the system, or send them to settings where it will not show its dialog. */
export function pushCtaAction(input: {
  permission: Permission;
  canAskAgain: boolean;
}): 'request' | 'settings' {
  if (input.permission === 'granted') return 'request';
  if (input.permission === 'undetermined') return 'request';
  return input.canAskAgain ? 'request' : 'settings';
}

export function parsePushPromptState(raw: string | null): PushPromptState {
  if (!raw) return EMPTY_PUSH_PROMPT_STATE;
  try {
    const value = JSON.parse(raw) as Partial<PushPromptState> | null;
    const last = value?.lastShownAt;
    const count = value?.dismissCount;
    return {
      lastShownAt: typeof last === 'number' && Number.isFinite(last) ? last : null,
      dismissCount:
        typeof count === 'number' && Number.isFinite(count) && count > 0 ? Math.floor(count) : 0,
    };
  } catch {
    return EMPTY_PUSH_PROMPT_STATE;
  }
}
