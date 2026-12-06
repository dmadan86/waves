import { describe, expect, it } from 'vitest';

import { computeShares, familyStatement, type GroupUnits, type NetBalances } from '@waves/core';

import {
  awaitingMyConfirm,
  balanceVerdict,
  createFamily,
  familyBalanceItems,
  familyEmoji,
  familyLabel,
  familyOf,
  familyRows,
  familyTransfers,
  hasFamilies,
  placeMember,
  warningTransfers,
  withFamily,
} from '../src/lib/families';
import { editStateFromVersion, splitKindOf, splitParamsFor } from '../src/lib/expenseEdit';
import { SplitKind } from '../src/lib/split';
import type { ExpenseVersionRow } from '../src/data/types';

const UNITS: GroupUnits = {
  sharma: { name: 'Sharma family', members: ['ravi', 'priya', 'anu'], head: 'priya' },
  patel: { name: 'Patel family', members: ['sam', 'meera'] },
};
const m = (id: string, left_at: string | null = null) => ({ id, left_at });
const MEMBERS = [m('ravi'), m('priya'), m('anu'), m('sam'), m('meera'), m('zara'), m('bo')];

describe('family rows and balances', () => {
  it('lists families with their members, then everyone on their own', () => {
    const { families, onTheirOwn } = familyRows(UNITS, MEMBERS);
    expect(families.map((f) => [f.id, f.members.map((x) => x.id)])).toEqual([
      ['sharma', ['ravi', 'priya', 'anu']],
      ['patel', ['sam', 'meera']],
    ]);
    expect(onTheirOwn.map((x) => x.id)).toEqual(['zara', 'bo']);
    expect(hasFamilies(UNITS)).toBe(true);
    expect(hasFamilies(null)).toBe(false);
    expect(familyOf(UNITS, 'anu')?.name).toBe('Sharma family');
    expect(familyOf(UNITS, 'zara')).toBeNull();
  });

  it('adds a family’s balances up and leaves singles as they are', () => {
    const balances = new Map([
      ['ravi', 500n],
      ['priya', -200n],
      ['anu', 100n],
      ['sam', -300n],
      ['zara', -100n],
    ]);
    // A departed member with no balance is already filtered out by the tab.
    const items = familyBalanceItems(
      UNITS,
      MEMBERS.filter((x) => x.id !== 'meera'),
      balances,
    );
    expect(items).toMatchObject([
      { kind: 'family', id: 'sharma', balance: 400n },
      { kind: 'family', id: 'patel', balance: -300n },
      { kind: 'person', member: { id: 'zara' }, balance: -100n },
      { kind: 'person', member: { id: 'bo' }, balance: 0n },
    ]);
  });

  it('names each family by its settler, never a viewer who is not one', () => {
    const net: NetBalances = new Map([
      [
        'INR',
        new Map([
          ['ravi', 500n],
          ['priya', -200n],
          ['anu', 100n],
          ['sam', -300n],
          ['meera', 0n],
          ['zara', -100n],
        ]),
      ],
    ]);
    // Meera is in the paying Patel family but not its settler (Sam, its first
    // member), and Anu is in Sharma but not its settler (Priya): neither is named.
    expect(familyTransfers(net, UNITS)).toEqual([
      { from: 'sam', to: 'priya', currency: 'INR', amount: 300n },
      { from: 'zara', to: 'priya', currency: 'INR', amount: 100n },
    ]);
  });

  it('settles family to family, said as the two heads', () => {
    const net: NetBalances = new Map([
      [
        'INR',
        new Map([
          ['ravi', 500n],
          ['priya', -200n],
          ['anu', 100n],
          ['sam', -300n],
          ['meera', 0n],
          ['zara', -100n],
        ]),
      ],
    ]);
    const transfers = familyTransfers(net, UNITS);
    // Sharma +400, Patel −300, zara −100 → Patel pays Sharma 300, zara pays Sharma 100.
    const statement = familyStatement(
      { name: 'Trip', currency: 'INR' },
      UNITS,
      'sharma',
      [
        {
          id: 'bill',
          description: 'Dinner',
          date: '2026-10-22',
          currency: 'INR',
          amount: 600n,
          payers: { ravi: 500n, anu: 100n },
          shares: { priya: 200n, sam: 300n, zara: 100n },
        },
      ],
      [],
    );
    expect(statement.transfers).toEqual(transfers);
    expect(transfers).toEqual([
      { from: 'sam', to: 'priya', currency: 'INR', amount: 300n },
      { from: 'zara', to: 'priya', currency: 'INR', amount: 100n },
    ]);
    expect(familyLabel(UNITS, 'priya', 'Priya')).toBe('Sharma family (Priya)');
    expect(familyLabel(UNITS, 'zara', 'Zara')).toBe('Zara');
  });
});

describe('warningTransfers', () => {
  const inr = (pairs: [string, bigint][]): NetBalances => new Map([['INR', new Map(pairs)]]);
  const t = (from: string, to: string, amount: bigint) => ({ from, to, currency: 'INR', amount });

  it('never names nothing while the group is not square', () => {
    // Ravi owes Priya inside the Sharma family: family netting hides it.
    const ledger = {
      net: inr([
        ['ravi', -1000n],
        ['priya', 1000n],
      ]),
    };
    expect(warningTransfers(ledger, UNITS)).toEqual([t('ravi', 'priya', 1000n)]);
  });

  it('does not list a debt the family settler has paid again', () => {
    // Sam (Patel's settler) paid Priya for Meera's share: Meera now owes Sam,
    // not Priya, and nothing is left between the families.
    const ledger = {
      net: inr([
        ['sam', 500n],
        ['meera', -500n],
      ]),
    };
    expect(warningTransfers(ledger, UNITS)).toEqual([t('meera', 'sam', 500n)]);
  });

  it('lists the family lines and the intra-family debts together', () => {
    const ledger = {
      net: inr([
        ['ravi', -1000n],
        ['priya', 1300n],
        ['sam', -300n],
      ]),
      transfers: [t('sam', 'priya', 300n), t('ravi', 'priya', 1000n)],
      groupSettled: false,
    };
    expect(warningTransfers(ledger, UNITS)).toEqual([
      t('sam', 'priya', 300n),
      t('ravi', 'priya', 1000n),
    ]);
  });

  it('is empty for a square group', () => {
    expect(warningTransfers({ net: inr([]) }, UNITS)).toEqual([]);
  });
});

describe('editing families', () => {
  it('creates a family out of people already in other families', () => {
    const next = createFamily(UNITS, 'new', 'Newlyweds', ['priya', 'sam']);
    expect(next?.new).toEqual({ name: 'Newlyweds', members: ['priya', 'sam'] });
    expect(next?.sharma).toEqual({ name: 'Sharma family', members: ['ravi', 'anu'], head: 'ravi' });
    expect(next?.patel?.members).toEqual(['meera']);
    expect(createFamily(null, 'solo', 'Solo', ['zara'])).toEqual({
      solo: { name: 'Solo', members: ['zara'] },
    });
  });

  it('moves a member between families, re-heading a family whose head left', () => {
    const moved = placeMember(UNITS, 'priya', 'patel');
    expect(moved?.sharma).toEqual({
      name: 'Sharma family',
      members: ['ravi', 'anu'],
      head: 'ravi',
    });
    expect(moved?.patel?.members).toEqual(['sam', 'meera', 'priya']);
    const alone = placeMember(moved, 'priya', null);
    expect(alone?.patel?.members).toEqual(['sam', 'meera']);
    // The last member out deletes the family.
    const gone = placeMember(placeMember(UNITS, 'sam', null), 'meera', null);
    expect(gone?.patel).toBeUndefined();
    expect(withFamily({ only: { name: 'x', members: ['a'] } }, 'only', null)).toBeNull();
  });
});

describe('a malformed families map', () => {
  it('reads as families with nobody in them rather than crashing', () => {
    const bad = {
      u: {},
      v: null,
      w: { name: 'Odd', members: 'ravi' },
      ok: { name: 'Patel family', members: ['sam', 3, 'meera'] },
    } as unknown as GroupUnits;
    const { families, onTheirOwn } = familyRows(bad, MEMBERS);
    expect(families.map((f) => [f.id, f.members.map((x) => x.id)])).toEqual([
      ['ok', ['sam', 'meera']],
    ]);
    expect(onTheirOwn.map((x) => x.id)).toEqual(['ravi', 'priya', 'anu', 'zara', 'bo']);
    expect(familyOf(bad, 'ravi')).toBeNull();
    expect(familyBalanceItems(bad, MEMBERS, new Map([['sam', 5n]]))[0]).toMatchObject({
      kind: 'family',
      id: 'ok',
      balance: 5n,
    });
    expect(placeMember(bad, 'zara', 'u')?.u).toEqual({ members: ['zara'] });
  });
});

describe('split by family in the editor', () => {
  const base = {
    weights: {},
    percents: {},
    exacts: {},
    currency: 'INR',
    participants: ['ravi', 'anu', 'zara'],
  };

  it('snapshots the families for equal and custom splits', () => {
    expect(splitParamsFor({ ...base, splitKind: SplitKind.Equal, byFamily: UNITS })).toEqual({
      kind: 'units',
      units: { sharma: ['ravi', 'anu'], zara: ['zara'] },
    });
    expect(splitParamsFor({ ...base, splitKind: SplitKind.Equal, byFamily: null })).toEqual({
      kind: 'equal',
    });
    expect(
      splitParamsFor({
        ...base,
        splitKind: SplitKind.Shares,
        byFamily: UNITS,
        weights: { ravi: '1' },
      }).kind,
    ).toBe('units');
  });

  it('keeps a saved by-family bill’s own composition until the split is touched', () => {
    const saved = { kind: 'units', units: { fam: ['anu', 'ravi'], zara: ['zara'] } } as const;
    const version = {
      amount: '300',
      currency: 'INR',
      description: 'Dinner',
      expense_date: '2026-10-25',
      split_type: 'units',
      split_params: saved,
      payers: [{ member_id: 'zara', amount: '300' }],
      shares: [
        { member_id: 'anu', amount: '75' },
        { member_id: 'ravi', amount: '75' },
        { member_id: 'zara', amount: '150' },
      ],
    } as unknown as ExpenseVersionRow;
    const state = editStateFromVersion(version, null);
    expect(state.splitKind).toBe(SplitKind.Equal);
    expect(state.savedUnits).toEqual(saved);
    // Flag off (no families offered) and families since changed: still the bill's own.
    expect(splitParamsFor({ ...state, byFamily: null })).toEqual(saved);
    expect(splitParamsFor({ ...state, byFamily: UNITS })).toEqual(saved);
    // The split touched: rebuilt from today's families, or per person.
    expect(splitParamsFor({ ...state, savedUnits: null, byFamily: UNITS })).toEqual({
      kind: 'units',
      units: { sharma: ['ravi', 'anu'], zara: ['zara'] },
    });
    expect(splitParamsFor({ ...state, savedUnits: null, byFamily: null })).toEqual({
      kind: 'equal',
    });
  });

  it('reopens a by-family bill as equal and an unknown kind as exact from the saved shares', () => {
    expect(splitKindOf('units')).toBe(SplitKind.Equal);
    expect(splitKindOf('something_new')).toBe(SplitKind.Exact);
    const version = {
      amount: '300',
      currency: 'INR',
      description: 'Dinner',
      expense_date: '2026-10-25',
      split_type: 'something_new',
      split_params: { kind: 'something_new' },
      payers: [{ member_id: 'ravi', amount: '300' }],
      shares: [
        { member_id: 'ravi', amount: '100' },
        { member_id: 'anu', amount: '200' },
      ],
    } as unknown as ExpenseVersionRow;
    const state = editStateFromVersion(version, null);
    expect(state.splitKind).toBe(SplitKind.Exact);
    expect(state.exacts).toEqual({ ravi: '1.00', anu: '2.00' });
    expect(state.participants).toEqual(['ravi', 'anu']);
  });
});

describe('familyEmoji', () => {
  it('picks by size', () => {
    expect([0, 1, 2, 3, 6].map(familyEmoji)).toEqual(['🏠', '🏠', '👫', '👨‍👩‍👧', '👨‍👩‍👧']);
  });
});

describe('weighted family choices', () => {
  const units: GroupUnits = {
    sharma: { ...UNITS.sharma!, weights: { anu: 0.5 } },
    patel: UNITS.patel!,
  };
  const base = {
    byFamily: units,
    currency: 'INR',
    participants: ['ravi', 'priya', 'anu', 'sam', 'meera'],
    weights: {},
    percents: {},
    exacts: {},
  };

  it('defaults to same per family and lets by-size count a child as half', () => {
    const same = splitParamsFor({ ...base, splitKind: SplitKind.Equal });
    const size = splitParamsFor({ ...base, splitKind: SplitKind.Equal, familyBySize: true });
    expect(same).toMatchObject({ kind: 'units', memberWeights: { anu: 0.5 } });
    expect(size).toMatchObject({ kind: 'units', bySize: true });
    const calculate = (params: typeof same) =>
      computeShares({
        amount: 900n,
        currency: 'INR',
        params,
        participants: base.participants,
        seed: 'bill',
      });
    expect(calculate(same).get('anu')).toBe(90n);
    expect(calculate(size).get('anu')).toBe(100n);
  });

  it.each([SplitKind.Shares, SplitKind.Exact, SplitKind.Percent])(
    'uses family fields for %s and keeps the total exact',
    (splitKind) => {
      const params = splitParamsFor({
        ...base,
        splitKind,
        familyBySize: true,
        weights: { sharma: '2', patel: '1' },
        exacts: { sharma: '6', patel: '3' },
        percents: { sharma: '66.67', patel: '33.33' },
      });
      expect(params.kind).toBe('units');
      const shares = computeShares({
        amount: 900n,
        currency: 'INR',
        params,
        participants: base.participants,
        seed: 'bill',
      });
      expect([...shares.values()].reduce((sum, amount) => sum + amount, 0n)).toBe(900n);
      expect(shares.get('anu')).toBe(120n);
      if (params.kind === 'units') expect(params.bySize).toBeUndefined();
    },
  );

  it.each(['weights', 'exact', 'percent'] as const)(
    'reopens %s with the saved fields and membership',
    (mode) => {
      const snapshot = {
        kind: 'units' as const,
        units: { old: ['ravi', 'anu'] },
        memberWeights: { anu: 0.5 },
        mode,
        ...(mode === 'exact'
          ? { amounts: { old: 300n } }
          : mode === 'percent'
            ? { basisPoints: { old: 10000 } }
            : { weights: { old: 2 } }),
      };
      const state = editStateFromVersion(
        {
          amount: '300',
          currency: 'INR',
          description: 'Dinner',
          expense_date: '2026-10-25',
          split_type: 'units',
          split_params: snapshot,
          payers: [{ member_id: 'ravi', amount: '300' }],
          shares: [
            { member_id: 'ravi', amount: '200' },
            { member_id: 'anu', amount: '100' },
          ],
        } as unknown as ExpenseVersionRow,
        null,
      );
      expect(state.splitKind).toBe(
        mode === 'weights'
          ? SplitKind.Shares
          : mode === 'exact'
            ? SplitKind.Exact
            : SplitKind.Percent,
      );
      expect(splitParamsFor({ ...state, byFamily: units })).toEqual(snapshot);
      expect(
        mode === 'weights'
          ? state.weights.old
          : mode === 'exact'
            ? state.exacts.old
            : state.percents.old,
      ).toBe(mode === 'weights' ? '2' : mode === 'exact' ? '3.00' : '100');
    },
  );
});

describe('the group header verdict with families', () => {
  const t = {
    allSettled: 'All settled',
    youAreOwed: 'You are owed',
    youOwe: 'You owe',
    families: {
      settlesForYou: '{name} settles for your family',
      familyOwes: 'Your family owes',
      familyIsOwed: 'Your family is owed',
    },
  };
  const none = { settlerName: null, forFamily: false };

  it('tells a non-settler who settles, and speaks for the family to the settler', () => {
    expect(balanceVerdict(0n, { settlerName: 'Ravi', forFamily: false }, t)).toBe(
      'Ravi settles for your family',
    );
    expect(balanceVerdict(-10384n, { settlerName: null, forFamily: true }, t)).toBe(
      'Your family owes',
    );
    expect(balanceVerdict(10384n, { settlerName: null, forFamily: true }, t)).toBe(
      'Your family is owed',
    );
    expect(balanceVerdict(0n, { settlerName: null, forFamily: true }, t)).toBe('All settled');
  });

  it('is unchanged without families', () => {
    expect(balanceVerdict(-5n, none, t)).toBe('You owe');
    expect(balanceVerdict(5n, none, t)).toBe('You are owed');
    expect(balanceVerdict(0n, none, t)).toBe('All settled');
  });
});

describe('payments waiting on my confirmation', () => {
  const row = (id: string, from: string, to: string, status = 'initiated') => ({
    id,
    status,
    from_member_id: from,
    to_member_id: to,
  });
  // Maya confirms for Mother A, her family's settler with no account.
  const ledger = { myMemberId: 'maya', confirmsFor: new Set(['maya', 'motherA']) };

  it('includes payments to me and to my account-less settler', () => {
    const rows = [row('1', 'ravi', 'maya'), row('2', 'ravi', 'motherA')];
    expect(awaitingMyConfirm(rows, ledger).map((r) => r.id)).toEqual(['1', '2']);
  });

  it('leaves out a payment I made to my own settler, and settled or others’ ones', () => {
    const rows = [
      row('mine', 'maya', 'motherA'),
      row('done', 'ravi', 'maya', 'confirmed'),
      row('elsewhere', 'ravi', 'sam'),
    ];
    expect(awaitingMyConfirm(rows, ledger)).toEqual([]);
  });
});
