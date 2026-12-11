import { describe, expect, it } from 'vitest';

import {
  ACTIVITY_FILTERS,
  activityKind,
  countByFilter,
  dayTitle,
  feedDays,
  headlineParts,
  isDayExpanded,
  matchesFilter,
  memberChange,
  previousAmounts,
  priorFigures,
  rowAmount,
} from '@/lib/activityFilterPure';

describe('activityKind', () => {
  it('sorts bill events into the four chips', () => {
    expect(activityKind('added')).toBe('added');
    expect(activityKind('edited')).toBe('edited');
    expect(activityKind('superseded')).toBe('edited');
    expect(activityKind('deleted')).toBe('deleted');
    expect(activityKind('resplit')).toBe('split');
    expect(activityKind('resplit_undone')).toBe('split');
    expect(activityKind('left_out')).toBe('split');
  });

  it('leaves everything else to All only', () => {
    for (const verb of [
      'restored',
      'comment_deleted',
      'commented',
      'settled',
      'joined',
      'member_added',
      'member_removed',
      'group_updated',
      'a_verb_from_a_newer_build',
    ]) {
      expect(activityKind(verb)).toBeNull();
      expect(matchesFilter(verb, 'all')).toBe(true);
      expect(matchesFilter(verb, 'added')).toBe(false);
    }
  });
});

describe('countByFilter', () => {
  it('counts every event under All and each bill event under its chip', () => {
    const verbs = [
      'added',
      'added',
      'edited',
      'superseded',
      'deleted',
      'resplit',
      'left_out',
      'member_added',
      'settled',
      'restored',
    ];
    expect(countByFilter(verbs.map((verb) => ({ verb })))).toEqual({
      all: 10,
      added: 2,
      edited: 2,
      deleted: 1,
      split: 2,
    });
  });

  it('is all zeros for an empty feed', () => {
    expect(countByFilter([])).toEqual({ all: 0, added: 0, edited: 0, deleted: 0, split: 0 });
  });
});

describe('memberChange', () => {
  it('words joins as added and departures as removed', () => {
    expect(memberChange('joined')).toBe('added');
    expect(memberChange('member_added')).toBe('added');
    expect(memberChange('member_removed')).toBe('removed');
    expect(memberChange('member_left')).toBe('removed');
    expect(memberChange('added')).toBeNull();
  });
});

describe('headlineParts', () => {
  it('puts the verb where the language does', () => {
    expect(headlineParts('{verb} {noun}', 'Added', 'expense')).toEqual([
      { text: 'Added', verb: true },
      { text: ' ', verb: false },
      { text: 'expense', verb: false },
    ]);
    expect(headlineParts('{noun} {verb}', 'जोड़ा गया', 'खर्च')).toEqual([
      { text: 'खर्च', verb: false },
      { text: ' ', verb: false },
      { text: 'जोड़ा गया', verb: true },
    ]);
  });
});

describe('previousAmounts', () => {
  const row = (
    id: string,
    verb: string,
    amount: string,
    objectId = 'e1',
    currency: string | undefined = 'INR',
  ) => ({
    id,
    verb,
    object_type: 'expense',
    object_id: objectId,
    payload: { amount, currency },
  });

  it('finds what each edit changed from, newest-first input', () => {
    const feed = [
      row('r4', 'edited', '1400'),
      row('r3', 'edited', '1200'), // rename only: same amount as before
      row('r2', 'added', '500', 'e2'),
      row('r1', 'added', '1200'),
    ];
    const prev = previousAmounts(feed);
    expect(prev.get('r4')).toBe('1200');
    expect(prev.has('r3')).toBe(false);
    expect(prev.has('r2')).toBe(false);
  });

  it('skips an edit that also changed currency', () => {
    const feed = [row('r2', 'edited', '10', 'e1', 'USD'), row('r1', 'added', '800')];
    expect(previousAmounts(feed).size).toBe(0);
  });
});

describe('day sections', () => {
  const now = new Date(2026, 11, 7, 15, 0).getTime();

  it('titles today and yesterday with the date beside the word, older days with the date', () => {
    expect(dayTitle('en-US', new Date(2026, 11, 7, 11, 26).toISOString(), now)).toBe(
      'Today · Dec 7, 2026',
    );
    expect(dayTitle('en-US', new Date(2026, 11, 6, 9, 0).toISOString(), now)).toBe(
      'Yesterday · Dec 6, 2026',
    );
    expect(dayTitle('en-US', new Date(2026, 11, 5, 20, 24).toISOString(), now)).toBe('Dec 5, 2026');
  });

  it('opens the newest two days unless the reader toggled one', () => {
    expect(isDayExpanded(0, undefined)).toBe(true);
    expect(isDayExpanded(1, undefined)).toBe(true);
    expect(isDayExpanded(2, undefined)).toBe(false);
    expect(isDayExpanded(0, false)).toBe(false);
    expect(isDayExpanded(5, true)).toBe(true);
  });
});

describe('feedDays', () => {
  const at = (id: string, verb: string, day: number, hour: number) => ({
    id,
    verb,
    created_at: new Date(2026, 11, day, hour).toISOString(),
  });
  const feed = [
    at('a', 'added', 11, 13),
    at('b', 'deleted', 11, 12),
    at('c', 'added', 11, 11),
    at('d', 'commented', 11, 10),
    at('e', 'edited', 10, 9),
    at('f', 'added', 10, 8),
  ];

  it('counts each day from exactly the rows shown under the chip', () => {
    for (const filter of ACTIVITY_FILTERS) {
      const days = feedDays(feed, filter);
      const shown = feed.filter((e) => matchesFilter(e.verb, filter));
      expect(days.flatMap((d) => d.entries)).toEqual(shown);
      for (const day of days) {
        expect(day.entries.every((e) => matchesFilter(e.verb, filter))).toBe(true);
      }
      expect(days.reduce((n, d) => n + d.entries.length, 0)).toBe(countByFilter(feed)[filter]);
    }
  });

  it('drops a day the chip leaves empty', () => {
    const days = feedDays(feed, 'deleted');
    expect(days).toHaveLength(1);
    expect(days[0]!.entries.map((e) => e.id)).toEqual(['b']);
    expect(feedDays(feed, 'added').map((d) => d.entries.length)).toEqual([2, 1]);
  });
});

describe('priorFigures and rowAmount', () => {
  const row = (id: string, verb: string, payload: Record<string, unknown>, objectId = 'e1') => ({
    id,
    verb,
    object_type: 'expense',
    object_id: objectId,
    payload,
  });
  const none = new Map<string, string>();

  it("shows the amount on someone else's bill as on your own", () => {
    // Nothing about the actor feeds the amount: the payload's figure is shown.
    const theirs = row('r1', 'added', { amount: '15000', currency: 'INR' });
    expect(rowAmount(theirs, 'INR', none, new Map())).toEqual({
      amount: 15000n,
      currency: 'INR',
      previous: null,
      strike: false,
    });
  });

  it("finds a deleted bill's last amount and name from before the delete", () => {
    const feed = [
      row('r4', 'deleted', {}),
      row('r3', 'edited', { amount: '2500', currency: 'USD', description: '' }),
      row('r2', 'added', { amount: '900', currency: 'INR', description: 'Taxi' }, 'e2'),
      row('r1', 'added', { amount: '2000', currency: 'USD', description: 'Lunch' }),
    ];
    const prior = priorFigures(feed);
    expect(prior.get('r4')).toEqual({ amount: '2500', currency: 'USD', description: 'Lunch' });
    expect(rowAmount(feed[0]!, 'INR', none, prior)).toEqual({
      amount: 2500n,
      currency: 'USD',
      previous: null,
      strike: true,
    });
  });

  it('strikes a delete whose payload still carries its figure', () => {
    const del = row('r2', 'deleted', { amount: '700', currency: 'INR' });
    expect(rowAmount(del, 'INR', none, new Map())?.strike).toBe(true);
  });

  it('has no amount for a delete with nothing before it on the phone', () => {
    const feed = [row('r1', 'deleted', {})];
    expect(priorFigures(feed).size).toBe(0);
    expect(rowAmount(feed[0]!, 'INR', none, priorFigures(feed))).toBeNull();
  });

  it('only looks before the delete, not at a later restore', () => {
    const feed = [
      row('r3', 'restored', { amount: '999', currency: 'INR' }),
      row('r2', 'deleted', {}),
      row('r1', 'added', { amount: '100', currency: 'INR' }),
    ];
    expect(priorFigures(feed).get('r2')?.amount).toBe('100');
  });

  it('keeps the from-amount on an edit and gives a re-split no total', () => {
    const edit = row('r2', 'edited', { amount: '1400', currency: 'INR' });
    const prev = new Map([['r2', '1200']]);
    expect(rowAmount(edit, 'INR', prev, new Map())?.previous).toBe(1200n);
    const resplit = row('r3', 'resplit', { amount: '300' });
    expect(rowAmount(resplit, 'INR', none, new Map())).toBeNull();
  });
});
