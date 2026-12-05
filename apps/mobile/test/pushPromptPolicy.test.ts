import { describe, expect, it } from 'vitest';
import {
  FIRST_GAP_MS,
  parsePushPromptState,
  pushCtaAction,
  SECOND_GAP_MS,
  shouldShowPushPrompt,
} from '@/lib/pushPromptPolicy';

const NOW = 1_800_000_000_000;
const state = (agoMs: number | null, dismissCount: number) => ({
  lastShownAt: agoMs === null ? null : NOW - agoMs,
  dismissCount,
});
const show = (agoMs: number | null, dismissCount: number, permission = 'denied' as const) =>
  shouldShowPushPrompt({ now: NOW, state: state(agoMs, dismissCount), permission });

describe('shouldShowPushPrompt', () => {
  it('never shows once permission is granted', () => {
    expect(show(null, 0, 'granted' as never)).toBe(false);
  });

  it('shows at a moment that earns it when it has never been shown', () => {
    expect(show(null, 0)).toBe(true);
  });

  it('waits a week after the first Not now', () => {
    expect(show(FIRST_GAP_MS - 1, 1)).toBe(false);
    expect(show(FIRST_GAP_MS, 1)).toBe(true);
  });

  it('waits 30 days after the second', () => {
    expect(show(SECOND_GAP_MS - 1, 2)).toBe(false);
    expect(show(SECOND_GAP_MS, 2)).toBe(true);
  });

  it('stops asking after the third', () => {
    expect(show(SECOND_GAP_MS * 10, 3)).toBe(false);
  });

  it('is not silenced by a clock that moved backwards', () => {
    expect(show(-FIRST_GAP_MS, 1)).toBe(true);
  });
});

describe('pushCtaAction', () => {
  it('asks while the system will still show its dialog', () => {
    expect(pushCtaAction({ permission: 'undetermined', canAskAgain: true })).toBe('request');
    expect(pushCtaAction({ permission: 'denied', canAskAgain: true })).toBe('request');
  });

  it('opens settings once the system will not ask again', () => {
    expect(pushCtaAction({ permission: 'denied', canAskAgain: false })).toBe('settings');
  });
});

describe('parsePushPromptState', () => {
  it('reads what was saved and survives junk', () => {
    expect(parsePushPromptState(JSON.stringify({ lastShownAt: 5, dismissCount: 2 }))).toEqual({
      lastShownAt: 5,
      dismissCount: 2,
    });
    const empty = { lastShownAt: null, dismissCount: 0 };
    expect(parsePushPromptState(null)).toEqual(empty);
    expect(parsePushPromptState('{nope')).toEqual(empty);
    expect(parsePushPromptState('{"lastShownAt":"x","dismissCount":-1}')).toEqual(empty);
  });
});
