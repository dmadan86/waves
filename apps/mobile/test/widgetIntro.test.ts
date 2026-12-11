import { describe, expect, it } from 'vitest';

import {
  afterNever,
  afterNotNow,
  afterShown,
  EMPTY_INTRO_STATE,
  MAX_SHOWS,
  MIN_OPEN_DAYS,
  MIN_TYPED_EXPENSES,
  noteLaunch,
  parseIntroState,
  parseLaunchLog,
  SNOOZE_DAYS,
  widgetIntroEligible,
  type IntroFacts,
} from '@/lib/widgetIntro';
import {
  BEAT_ORDER,
  BEATS,
  introMotion,
  LOOP_MS,
  RESET,
  STILL_AT,
  STILL_FRAMES,
} from '@/lib/widgetIntroMotion';

const TODAY = '2026-12-11';

/** Everything in place: the intro may show. */
const ready: IntroFacts = {
  signedIn: true,
  isGuest: false,
  openDays: MIN_OPEN_DAYS,
  typedExpenses: MIN_TYPED_EXPENSES,
  freshSession: false,
  hasWidget: false,
  state: EMPTY_INTRO_STATE,
  today: TODAY,
};
const eligible = (over: Partial<IntroFacts>): boolean => widgetIntroEligible({ ...ready, ...over });

describe('widget intro eligibility', () => {
  it('shows once every rule holds', () => {
    expect(widgetIntroEligible(ready)).toBe(true);
  });

  it('waits for the app to be opened on two different days', () => {
    expect(eligible({ openDays: 1 })).toBe(false);
    expect(eligible({ openDays: 2 })).toBe(true);
  });

  it('waits for three typed expenses', () => {
    expect(eligible({ typedExpenses: 0 })).toBe(false);
    expect(eligible({ typedExpenses: 2 })).toBe(false);
    expect(eligible({ typedExpenses: 3 })).toBe(true);
  });

  it('never shows to a guest or to somebody signed out', () => {
    expect(eligible({ isGuest: true })).toBe(false);
    expect(eligible({ signedIn: false })).toBe(false);
  });

  it('never shows when the Speak widget is already on the home screen', () => {
    expect(eligible({ hasWidget: true })).toBe(false);
  });

  it('never shows in the first session after an install or update', () => {
    expect(eligible({ freshSession: true })).toBe(false);
  });

  it('"Not now" rests it seven days', () => {
    const state = afterNotNow(EMPTY_INTRO_STATE, TODAY);
    expect(state.snoozeUntil).toBe('2026-12-18');
    expect(SNOOZE_DAYS).toBe(7);
    expect(eligible({ state, today: '2026-12-12' })).toBe(false);
    expect(eligible({ state, today: '2026-12-17' })).toBe(false);
    expect(eligible({ state, today: '2026-12-18' })).toBe(true);
  });

  it('"Don\'t show again" (or adding the widget) ends it for good', () => {
    const state = afterNever(EMPTY_INTRO_STATE);
    expect(eligible({ state })).toBe(false);
    expect(eligible({ state, today: '2027-12-11' })).toBe(false);
  });

  it('shows at most twice', () => {
    expect(MAX_SHOWS).toBe(2);
    const once = afterShown(EMPTY_INTRO_STATE);
    expect(eligible({ state: once })).toBe(true);
    const twice = afterShown(once);
    expect(twice.shows).toBe(2);
    expect(eligible({ state: twice })).toBe(false);
    // Even after a snooze runs out.
    expect(eligible({ state: afterNotNow(twice, TODAY), today: '2027-01-30' })).toBe(false);
  });
});

describe('launch log', () => {
  it('a first launch is fresh and counts one day', () => {
    const { log, fresh } = noteLaunch(null, TODAY, '1.3.9:abc');
    expect(fresh).toBe(true);
    expect(log.days).toEqual([TODAY]);
  });

  it('the same build on a later day is not fresh and adds the day once', () => {
    const first = noteLaunch(null, '2026-12-10', 'b').log;
    const again = noteLaunch(first, '2026-12-10', 'b');
    expect(again.fresh).toBe(false);
    expect(again.log.days).toEqual(['2026-12-10']);
    const next = noteLaunch(again.log, TODAY, 'b');
    expect(next.fresh).toBe(false);
    expect(next.log.days).toEqual(['2026-12-10', TODAY]);
  });

  it('a new version or OTA update makes the launch fresh again', () => {
    const before = noteLaunch(null, '2026-12-10', '1.3.9:old').log;
    expect(noteLaunch(before, TODAY, '1.3.9:new').fresh).toBe(true);
    expect(noteLaunch(before, TODAY, '1.4.0:old').fresh).toBe(true);
  });

  it('keeps only the last week of distinct days', () => {
    let log = noteLaunch(null, '2026-12-01', 'b').log;
    for (let d = 2; d <= 11; d++)
      log = noteLaunch(log, `2026-12-${String(d).padStart(2, '0')}`, 'b').log;
    expect(log.days).toHaveLength(7);
    expect(log.days.at(-1)).toBe(TODAY);
  });
});

describe('stored state', () => {
  it('reads garbage as a fresh start', () => {
    expect(parseIntroState(null)).toEqual(EMPTY_INTRO_STATE);
    expect(parseIntroState('{nope')).toEqual(EMPTY_INTRO_STATE);
    expect(parseIntroState('"x"')).toEqual(EMPTY_INTRO_STATE);
    expect(parseLaunchLog('{nope')).toBeNull();
  });

  it('round-trips', () => {
    const state = afterNotNow(afterShown(EMPTY_INTRO_STATE), TODAY);
    expect(parseIntroState(JSON.stringify(state))).toEqual(state);
    const log = noteLaunch(null, TODAY, 'b').log;
    expect(parseLaunchLog(JSON.stringify(log))).toEqual(log);
  });
});

describe('widget intro film', () => {
  it('loops every few seconds when motion is allowed', () => {
    const motion = introMotion(false);
    expect(motion.kind).toBe('loop');
    expect(LOOP_MS).toBeGreaterThanOrEqual(3000);
    expect(LOOP_MS).toBeLessThanOrEqual(6000);
  });

  it('shows still frames, and no loop, under reduced motion', () => {
    const motion = introMotion(true);
    expect(motion).toEqual({ kind: 'still', frames: STILL_FRAMES });
    // The tap, the spoken line and the saved row: the whole story without moving.
    expect(STILL_FRAMES).toEqual(['tap', 'said', 'row']);
  });

  it('runs the beats in order, inside the loop, before it resets', () => {
    let start = -1;
    for (const beat of BEAT_ORDER) {
      const [from, to] = BEATS[beat];
      expect(from).toBeGreaterThanOrEqual(start);
      expect(to).toBeGreaterThan(from);
      expect(to).toBeLessThanOrEqual(RESET[0]);
      start = from;
    }
  });

  it('draws each still frame inside its own beat', () => {
    for (const beat of STILL_FRAMES) {
      const [from, to] = BEATS[beat];
      // The row stays on screen from its beat until the reset.
      const end = beat === 'row' ? RESET[0] : beat === 'said' ? BEATS.listen[1] : to;
      expect(STILL_AT[beat]).toBeGreaterThanOrEqual(from);
      expect(STILL_AT[beat]).toBeLessThanOrEqual(end);
    }
  });
});
