import { describe, expect, it } from 'vitest';

import {
  claimDay,
  everyoneSquare,
  everyoneWord,
  owingCardSubtitle,
  sortEveryone,
} from '../src/lib/balancesSimple';

const balances = new Map<string, bigint>([
  ['you', -1_338_863n],
  ['vivin', 2_363_940n],
  ['salath', -1_025_077n],
  ['zero', 0n],
]);
const members = [{ id: 'you' }, { id: 'salath' }, { id: 'zero' }, { id: 'vivin' }];

describe('sortEveryone', () => {
  it('puts the biggest net first, whichever way it runs', () => {
    expect(sortEveryone(members, balances).map((m) => m.id)).toEqual([
      'vivin',
      'you',
      'salath',
      'zero',
    ]);
  });

  it('keeps the incoming order on a tie and does not touch the input', () => {
    const tied = new Map<string, bigint>([
      ['a', 500n],
      ['b', -500n],
      ['c', 500n],
    ]);
    const list = [{ id: 'c' }, { id: 'a' }, { id: 'b' }];
    expect(sortEveryone(list, tied).map((m) => m.id)).toEqual(['c', 'a', 'b']);
    expect(list.map((m) => m.id)).toEqual(['c', 'a', 'b']);
  });

  it('reads a member with no balance as zero', () => {
    expect(sortEveryone([{ id: 'nobody' }, { id: 'vivin' }], balances).map((m) => m.id)).toEqual([
      'vivin',
      'nobody',
    ]);
  });
});

describe('everyoneSquare', () => {
  it('is true only when every net is zero', () => {
    expect(everyoneSquare(members, balances)).toBe(false);
    expect(everyoneSquare([{ id: 'zero' }, { id: 'missing' }], balances)).toBe(true);
    expect(everyoneSquare([], balances)).toBe(true);
  });
});

describe('everyoneWord', () => {
  it('speaks to you on your own row', () => {
    expect(everyoneWord(100n, true)).toBe('youGetBack');
    expect(everyoneWord(-100n, true)).toBe('youOwe');
  });

  it('says what is true of somebody else', () => {
    expect(everyoneWord(100n, false)).toBe('getsBack');
    expect(everyoneWord(-100n, false)).toBe('owes');
  });

  it('says settled at zero, for anyone', () => {
    expect(everyoneWord(0n, true)).toBe('settled');
    expect(everyoneWord(0n, false)).toBe('settled');
  });
});

describe('owingCardSubtitle', () => {
  const settlesEverything = 'Settles everything you owe in this group';
  it('lets a status (pending, not on Waves) win', () => {
    expect(owingCardSubtitle({ status: 'pending', onlyDebt: true, settlesEverything })).toBe(
      'pending',
    );
  });

  it('claims to settle everything only for your one debt', () => {
    expect(owingCardSubtitle({ status: null, onlyDebt: true, settlesEverything })).toBe(
      settlesEverything,
    );
    expect(owingCardSubtitle({ status: null, onlyDebt: false, settlesEverything })).toBeNull();
  });
});

describe('claimDay', () => {
  it('is null with no claim', () => {
    expect(claimDay([])).toBeNull();
  });

  it("uses the payer's paid-on day when they gave one", () => {
    expect(claimDay([{ paid_at: '2026-12-15', initiated_at: '2026-12-16T08:00:00.000Z' }])).toEqual(
      { iso: '2026-12-15', dayOnly: true },
    );
  });

  it('falls back to when it was recorded', () => {
    expect(claimDay([{ paid_at: null, initiated_at: '2026-12-16T08:00:00.000Z' }])).toEqual({
      iso: '2026-12-16T08:00:00.000Z',
      dayOnly: false,
    });
  });

  it('takes the latest claim of several', () => {
    expect(
      claimDay([
        { paid_at: '2026-12-01', initiated_at: '2026-12-01T08:00:00.000Z' },
        { paid_at: '2026-12-14', initiated_at: '2026-12-14T08:00:00.000Z' },
        { initiated_at: '2026-12-10T08:00:00.000Z' },
      ]),
    ).toEqual({ iso: '2026-12-14', dayOnly: true });
  });
});
