import { describe, expect, it } from 'vitest';

import {
  activityKind,
  countByFilter,
  dayTitle,
  headlineParts,
  isDayExpanded,
  matchesFilter,
  memberChange,
  previousAmounts,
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
