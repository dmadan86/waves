import { describe, expect, it } from 'vitest';

import {
  addDays,
  daysFrom,
  EMPTY_REMINDER_STATE,
  ESCALATED_REST_DAYS,
  forgetGranted,
  isEscalated,
  markActed,
  markClosed,
  markShown,
  parseReminderState,
  pickReminder,
  reminderGapDays,
  reminderMatters,
  seededRandom,
  type ReminderKind,
  type ReminderState,
} from '../src/lib/permissionReminders';

const D0 = '2026-12-01';
const low = () => 0.1; // gap 3
const high = () => 0.9; // gap 4

describe('day arithmetic', () => {
  it('adds and counts whole days across a month end', () => {
    expect(addDays('2026-12-30', 3)).toBe('2027-01-02');
    expect(daysFrom('2026-12-30', '2027-01-02')).toBe(3);
    expect(daysFrom('2026-12-05', '2026-12-01')).toBe(-4);
  });
});

describe('the gap', () => {
  it('is 3 or 4 days, from the injected rng', () => {
    expect(reminderGapDays(low)).toBe(3);
    expect(reminderGapDays(high)).toBe(4);
  });
  it('a seeded draw is stable per seed and varies across seeds', () => {
    expect(reminderGapDays(seededRandom('a:2026-12-01'))).toBe(
      reminderGapDays(seededRandom('a:2026-12-01')),
    );
    const gaps = new Set<number>();
    for (let d = 0; d < 40; d++) gaps.add(reminderGapDays(seededRandom(`acct:${addDays(D0, d)}`)));
    expect([...gaps].sort()).toEqual([3, 4]);
  });
  it('seeded values stay in [0, 1)', () => {
    const rng = seededRandom('x');
    for (let i = 0; i < 100; i++) {
      const v = rng();
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });
});

describe('pickReminder', () => {
  it('nothing off, nothing shown', () => {
    expect(pickReminder([], EMPTY_REMINDER_STATE, D0)).toBeNull();
  });

  it('first time: the first kind that is off, plain text', () => {
    expect(pickReminder(['mic', 'location'], EMPTY_REMINDER_STATE, D0)).toEqual({
      kind: 'location',
      escalated: false,
    });
  });

  it('stays on the same row all day, until closed or acted on', () => {
    const shown = markShown(EMPTY_REMINDER_STATE, { kind: 'mic', escalated: false }, D0, low);
    expect(pickReminder(['notifications', 'mic'], shown, D0)?.kind).toBe('mic');
    expect(pickReminder(['notifications', 'mic'], markClosed(shown, D0), D0)).toBeNull();
    expect(pickReminder(['notifications', 'mic'], markActed(shown, D0), D0)).toBeNull();
  });

  it('hides today’s row once that permission is back on', () => {
    const shown = markShown(EMPTY_REMINDER_STATE, { kind: 'mic', escalated: false }, D0, low);
    expect(pickReminder(['notifications'], shown, D0)).toBeNull();
  });

  it('waits the 3 or 4 day gap after a showing, closed or not', () => {
    const three = markShown(EMPTY_REMINDER_STATE, { kind: 'location', escalated: false }, D0, low);
    expect(pickReminder(['location'], three, addDays(D0, 1))).toBeNull();
    expect(pickReminder(['location'], three, addDays(D0, 2))).toBeNull();
    expect(pickReminder(['location'], three, addDays(D0, 3))?.kind).toBe('location');

    const four = markShown(EMPTY_REMINDER_STATE, { kind: 'location', escalated: false }, D0, high);
    expect(pickReminder(['location'], four, addDays(D0, 3))).toBeNull();
    expect(pickReminder(['location'], four, addDays(D0, 4))?.kind).toBe('location');
  });

  it('rotates between the kinds that are off', () => {
    const off: ReminderKind[] = ['notifications', 'location', 'mic'];
    let state = EMPTY_REMINDER_STATE;
    let day = D0;
    const seen: ReminderKind[] = [];
    for (let i = 0; i < 4; i++) {
      const pick = pickReminder(off, state, day)!;
      seen.push(pick.kind);
      state = markClosed(markShown(state, pick, day, low), day);
      day = addDays(day, 3);
    }
    expect(seen).toEqual(['notifications', 'location', 'mic', 'notifications']);
  });

  it('rotation skips kinds that are on', () => {
    const shown = markShown(
      EMPTY_REMINDER_STATE,
      { kind: 'notifications', escalated: false },
      D0,
      low,
    );
    expect(pickReminder(['notifications', 'mic'], shown, addDays(D0, 3))?.kind).toBe('mic');
  });
});

describe('escalation', () => {
  /** One kind off, closed every time it shows, gap always 3 days. */
  function closeEveryTime(days: number): { day: string; escalated: boolean }[] {
    let state: ReminderState = EMPTY_REMINDER_STATE;
    const shows: { day: string; escalated: boolean }[] = [];
    for (let d = 0; d <= days; d++) {
      const day = addDays(D0, d);
      const pick = pickReminder(['notifications'], state, day);
      if (!pick) continue;
      shows.push({ day, escalated: pick.escalated });
      state = markClosed(markShown(state, pick, day, low), day);
    }
    return shows;
  }

  it('turns to "what you will miss" after about a week of closing, then backs off and stops', () => {
    const shows = closeEveryTime(120);
    expect(shows.slice(0, 3).every((s) => !s.escalated)).toBe(true);
    // Day 0, 3, 6 plain; day 9 is past both thresholds (3 closes, 7 days).
    expect(shows[3]).toEqual({ day: addDays(D0, 9), escalated: true });
    // Rests two weeks, shows the escalation once more, then never again.
    expect(shows[4]).toEqual({ day: addDays(D0, 9 + ESCALATED_REST_DAYS), escalated: true });
    expect(shows).toHaveLength(5);
  });

  it('escalates on three closes or seven days since the first close', () => {
    const base = { closes: 0, firstClosedOn: null, escalations: 0, restUntil: null };
    expect(isEscalated(base, D0)).toBe(false);
    expect(isEscalated({ ...base, closes: 3, firstClosedOn: D0 }, D0)).toBe(true);
    expect(isEscalated({ ...base, closes: 1, firstClosedOn: D0 }, addDays(D0, 6))).toBe(false);
    expect(isEscalated({ ...base, closes: 1, firstClosedOn: D0 }, addDays(D0, 7))).toBe(true);
  });

  it('a showing that is ignored (not closed) does not count as a close', () => {
    const shown = markShown(EMPTY_REMINDER_STATE, { kind: 'mic', escalated: false }, D0, low);
    expect(shown.kinds.mic).toEqual({
      closes: 0,
      firstClosedOn: null,
      escalations: 0,
      restUntil: null,
    });
    expect(markActed(shown, D0).kinds.mic?.closes).toBe(0);
    expect(markClosed(shown, D0).kinds.mic?.closes).toBe(1);
  });

  it('a retired kind lets the others keep their turn', () => {
    const retired: ReminderState = {
      ...EMPTY_REMINDER_STATE,
      kinds: { notifications: { closes: 5, firstClosedOn: D0, escalations: 2, restUntil: null } },
    };
    expect(pickReminder(['notifications'], retired, D0)).toBeNull();
    expect(pickReminder(['notifications', 'mic'], retired, D0)?.kind).toBe('mic');
  });
});

describe('markShown', () => {
  it('is a no-op the second time the same row is shown the same day', () => {
    const pick = { kind: 'mic' as const, escalated: true };
    const once = markShown(EMPTY_REMINDER_STATE, pick, D0, low);
    expect(markShown(once, pick, D0, high)).toBe(once);
    expect(once.kinds.mic?.escalations).toBe(1);
  });
});

describe('forgetGranted', () => {
  it('drops the history of a kind that is back on, and keeps identity when nothing changes', () => {
    const closed = markClosed(
      markShown(EMPTY_REMINDER_STATE, { kind: 'location', escalated: false }, D0, low),
      D0,
    );
    expect(forgetGranted(closed, ['mic'])).toBe(closed);
    expect(forgetGranted(closed, ['location']).kinds.location).toBeUndefined();
  });
});

describe('parseReminderState', () => {
  it('reads what was saved and survives junk', () => {
    const state = markShown(EMPTY_REMINDER_STATE, { kind: 'mic', escalated: false }, D0, low);
    expect(parseReminderState(JSON.stringify(state))).toEqual(state);
    expect(parseReminderState(null)).toEqual(EMPTY_REMINDER_STATE);
    expect(parseReminderState('{oops')).toEqual(EMPTY_REMINDER_STATE);
    expect(parseReminderState('null')).toEqual(EMPTY_REMINDER_STATE);
  });
});

describe('reminderMatters', () => {
  it('notifications always; location and mic only once used', () => {
    const none = { usedLocation: false, usedVoice: false };
    expect(reminderMatters('notifications', none)).toBe(true);
    expect(reminderMatters('location', none)).toBe(false);
    expect(reminderMatters('mic', none)).toBe(false);
    expect(reminderMatters('location', { ...none, usedLocation: true })).toBe(true);
    expect(reminderMatters('mic', { ...none, usedVoice: true })).toBe(true);
  });
});
