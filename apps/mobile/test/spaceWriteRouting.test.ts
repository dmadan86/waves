/**
 * Where a reused Personal writer lands: the group's encrypted store when `space`
 * is set, Personal's synced records when it is not. A household entry saved to
 * Personal (or the reverse) is silent data in the wrong place, so every writer
 * the family screens reuse is pinned here at the data boundary: the e2ee space
 * (`e2eeSpace.upsert/del`) on one side, the sync queue (`mutate`) on the other.
 */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { beforeEach, describe, expect, it, vi } from 'vitest';

import { encodeTxn, MutationKind, personalScope } from '@waves/core';

const GROUP = 'grp-1';
const OWNER = 'user-1';

const h = vi.hoisted(() => ({
  mutate: vi.fn(async () => undefined),
  upsert: vi.fn(async () => undefined),
  del: vi.fn(async () => undefined),
  groupRecords: [] as unknown[],
}));

vi.mock('react', () => ({ useMemo: (fn: () => unknown) => fn(), useEffect: () => undefined }));
vi.mock('@tanstack/react-query', () => ({
  useMutation: (o: { mutationFn: (i: never) => unknown }) => ({
    ...o,
    isPending: false,
    mutate: (i: never) => void o.mutationFn(i),
    mutateAsync: (i: never) => o.mutationFn(i),
  }),
}));
vi.mock('expo-crypto', () => ({ randomUUID: () => 'minted-uuid' }));
vi.mock('expo-file-system', () => ({}));
vi.mock('expo-sharing', () => ({}));
vi.mock('@/lib/propertyDocs', () => ({
  readMoves: vi.fn(),
  rekeyDocs: vi.fn(),
  saveMove: vi.fn(),
}));
vi.mock('@/lib/vehicleMove', () => ({ runMove: vi.fn(), startMove: vi.fn() }));
vi.mock('@/data/personalLocalHooks', () => ({
  usePersonalLocalMode: () => 'off',
  usePersonalShadow: (server: unknown) => server,
  personalRuntime: () => ({}),
}));
vi.mock('@/lib/auth', () => ({
  useAuth: () => ({ session: { user: { id: OWNER } } }),
  useViewerId: () => 'profile-1',
}));
vi.mock('@/sync', () => ({
  useSync: () => ({ mirror: { tables: { personal_records: {} } }, queue: [], mutate: h.mutate }),
}));
vi.mock('@/data/hooks', () => ({
  useGroup: () => ({
    members: { data: [{ id: 'member-1', profile_id: 'profile-1' }] },
    group: { data: { name: 'Home', type: 'home' } },
  }),
}));
vi.mock('@/e2ee/runtime', () => ({
  e2eeSpace: { upsert: h.upsert, del: h.del },
  clockId: async () => 'clock-1',
  useE2eeRecords: (g?: string) => (g ? h.groupRecords : []),
  useAllE2eeRecords: () => [],
  useFormerCouples: () => [],
}));
vi.mock('@/e2ee/space', () => ({ isFormer: () => false }));
vi.mock('@/i18n', () => ({
  fill: (s: string) => s,
  useStrings: () => ({ t: { wealth: {} } }),
  // Kids writes settle a child's currency against the space's (useSpaceCurrency).
  deviceDefaultCurrency: () => 'INR',
}));
vi.mock('@/lib/useEntitlement', () => ({ useEntitlement: () => ({ isPro: true }) }));

const wealth = await import('@/data/personalWealth');
const vehicles = await import('@/data/vehicles');
const kids = await import('@/data/kids');
const personal = await import('@/data/personal');

const TXN = encodeTxn({
  kind: 'expense',
  amount: 1000n,
  currency: 'INR',
  category: 'food',
  note: null,
  date: '2026-09-01',
  loanId: null,
  recurringId: null,
});

beforeEach(() => {
  h.mutate.mockClear();
  h.upsert.mockClear();
  h.del.mockClear();
  h.groupRecords = [];
});

/** Exactly one store was touched, and it was the expected one. */
function expectOnly(store: 'group' | 'personal', kind: string): void {
  if (store === 'group') {
    expect(h.upsert).toHaveBeenCalledTimes(1);
    const call = h.upsert.mock.calls[0] as unknown as unknown[];
    expect(call[0]).toBe(GROUP);
    expect(call[1]).toMatchObject({ memberId: 'member-1' });
    expect(call[3]).toBe(kind);
    expect(h.mutate).not.toHaveBeenCalled();
  } else {
    expect(h.mutate).toHaveBeenCalledTimes(1);
    expect(h.mutate).toHaveBeenCalledWith(
      MutationKind.PersonalUpsert,
      personalScope(OWNER),
      expect.objectContaining({ recordKind: kind }),
    );
    expect(h.upsert).not.toHaveBeenCalled();
  }
}

describe('useRecordWrites (personal entry, loan payments)', () => {
  it('with a space, upsert and delete go to the group store only', async () => {
    const w = wealth.useRecordWrites(GROUP);
    const id = await w.upsert.mutateAsync({ recordKind: 'txn', data: TXN });
    expect(id).toBe('minted-uuid');
    expectOnly('group', 'txn');
    await w.remove.mutateAsync('rec-9');
    expect(h.del).toHaveBeenCalledWith(GROUP, expect.anything(), 'rec-9');
    expect(h.mutate).not.toHaveBeenCalled();
  });

  it('keeps an edit on its own record id', async () => {
    const w = wealth.useRecordWrites(GROUP);
    expect(await w.upsert.mutateAsync({ recordId: 'edit-1', recordKind: 'txn', data: TXN })).toBe(
      'edit-1',
    );
    expect((h.upsert.mock.calls[0] as unknown as unknown[])[2]).toBe('edit-1');
  });

  it('without a space, upsert and delete go to Personal only', async () => {
    const w = wealth.useRecordWrites();
    await w.upsert.mutateAsync({ recordKind: 'txn', data: TXN });
    expectOnly('personal', 'txn');
    await w.remove.mutateAsync('rec-9');
    expect(h.mutate).toHaveBeenLastCalledWith(MutationKind.PersonalDelete, personalScope(OWNER), {
      recordId: 'rec-9',
    });
    expect(h.del).not.toHaveBeenCalled();
  });
});

describe('usePersonalLedger', () => {
  const row = (id: string) => ({
    id,
    record_kind: 'txn',
    data: TXN,
    deleted_at: null,
    created_at: '2026-09-01T00:00:00.000Z',
  });

  it('reads the group records with a space, never Personal rows', () => {
    h.groupRecords = [row('g1')];
    expect(personal.usePersonalLedger(GROUP).txns.map((t) => t.id)).toEqual(['g1']);
  });

  it('reads Personal without a space, never the group rows', () => {
    h.groupRecords = [row('g1')];
    expect(personal.usePersonalLedger().txns).toEqual([]);
  });
});

describe('reused wealth writers', () => {
  const inv = {
    type: 'mutual_fund',
    name: 'Fund',
    currency: 'INR',
    amount: 0n,
    frequency: 'monthly',
    day: 1,
    autoPost: false,
    openingInvested: 0n,
    currentValue: null,
    taxWrapper: false,
    maturityDate: null,
    startDate: null,
    today: '2026-09-01',
  } as never;

  it('investments add: group with a space, Personal without', async () => {
    await wealth.useWealthWrites(GROUP).createInvestment(inv);
    expectOnly('group', 'investment');
    h.upsert.mockClear();
    await wealth.useWealthWrites().createInvestment(inv);
    expectOnly('personal', 'investment');
  });

  it('investment entries follow the space too', async () => {
    const i = { id: 'i1', type: 'mutual_fund', currency: 'INR' } as never;
    await wealth.useWealthWrites(GROUP).addEntry(i, 5n, 'in', '2026-09-01', '');
    expectOnly('group', 'txn');
    await wealth.useWealthWrites().addEntry(i, 5n, 'in', '2026-09-01', '');
    expect(h.mutate).toHaveBeenCalledTimes(1);
  });

  it('rentals: saveProperty follows the space', async () => {
    const prop = {
      id: 'p1',
      type: 'house',
      name: 'Flat',
      locality: null,
      address: null,
      currency: 'INR',
      status: 'active',
      note: null,
    } as never;
    await wealth.useWealthWrites(GROUP).saveProperty(prop);
    expectOnly('group', 'property');
    h.upsert.mockClear();
    await wealth.useWealthWrites().saveProperty(prop);
    expectOnly('personal', 'property');
  });

  it('vehicles: create and delete follow the space', async () => {
    const draft = { name: 'Car', currency: 'INR', renewals: [] } as never;
    const g = vehicles.useVehicleWrites(GROUP);
    await g.createVehicle(draft);
    expectOnly('group', 'vehicle');
    await g.deleteRecord('v1');
    expect(h.del).toHaveBeenCalledWith(GROUP, expect.anything(), 'v1');

    h.upsert.mockClear();
    h.mutate.mockClear();
    h.del.mockClear();
    const p = vehicles.useVehicleWrites();
    await p.createVehicle(draft);
    expectOnly('personal', 'vehicle');
    await p.deleteRecord('v1');
    expect(h.del).not.toHaveBeenCalled();
  });

  it('kids: a child, and a paid term with its tagged entry, follow the space', async () => {
    const draft = {
      name: 'Aarav',
      birthYear: null,
      birthDate: null,
      school: null,
      grade: null,
      yearStartMonth: 4,
      currency: 'INR',
    };
    const g = kids.useKidWrites(GROUP);
    await g.createChild(draft);
    expectOnly('group', 'child');

    h.upsert.mockClear();
    const term = {
      id: 't',
      name: null,
      dueDate: '2027-04-01',
      amount: null,
      paidOn: null,
      txnId: null,
    };
    const item = {
      id: 'i',
      name: 'Fee',
      preset: null,
      terms: [term],
      remindDaysBefore: 15,
      plan: null,
    };
    const child = { id: 'c', ...draft, notes: null, customFields: [], items: [item] };
    await g.payTerm(child, item.id, term.id, { amount: 500n, date: '2027-04-01', itemName: 'Fee' });
    const calls = h.upsert.mock.calls as unknown as unknown[][];
    expect(calls.map((c) => [c[0], c[3]])).toEqual([
      [GROUP, 'txn'],
      [GROUP, 'child'],
    ]);
    expect(calls[0]?.[4]).toMatchObject({ childId: 'c', childName: 'Aarav', childFor: 'Fee' });
    expect(h.mutate).not.toHaveBeenCalled();

    h.upsert.mockClear();
    await kids.useKidWrites().createChild(draft);
    expectOnly('personal', 'child');
  });
});

describe('screens keep the space on their writes (source pins)', () => {
  const src = (p: string): string => readFileSync(join(__dirname, '../src', p), 'utf8');

  it('entry: save and delete branch on space, to the group writer', () => {
    const s = src('app/personal/entry.tsx');
    expect(s).toContain('useRecordWrites(space)');
    expect(s).toMatch(/if \(space\) \{[\s\S]*?spaceWrites\.upsert\s*\.mutateAsync\(input\)/);
    expect(s).toContain('(space ? spaceWrites.remove : remove)');
    expect(s).toContain('usePersonalLedger(params.space)');
  });

  it('loans: payments and payment edits write through the space', () => {
    const s = src('app/personal/loans.tsx');
    expect(s.match(/useRecordWrites\(space\)/g)?.length).toBe(3);
    expect(s).toContain('params: { id: p.id, space }');
  });

  it('recap: the empty-state Add opens the household form, not Personal entry', () => {
    const s = src('app/personal/recap.tsx');
    expect(s).toMatch(
      /params\.space\s*\?\s*router\.replace\(\{\s*pathname: '\/group\/\[id\]\/add-expense',\s*params: \{ id: params\.space \}/,
    );
  });

  it('investments, rentals and vehicles add use the space-aware writers', () => {
    expect(src('app/investments/add.tsx')).toContain('useWealthWrites(space)');
    expect(src('app/rentals/add.tsx')).toContain('useWealthWrites(space)');
    expect(src('app/vehicles/add.tsx')).toContain('useVehicleWrites(space)');
    expect(src('app/kids/add.tsx')).toContain('useKidWrites(space)');
  });

  it('shared Personal screens start on the household currency and name the household', () => {
    for (const p of [
      'app/personal/entry.tsx',
      'app/personal/loans.tsx',
      'app/investments/add.tsx',
      'app/rentals/add.tsx',
      'app/vehicles/add.tsx',
    ])
      expect(src(p)).toContain('useSpaceCurrency(');
    expect(src('app/personal/entry.tsx')).toContain('useSpaceName(space)');
  });
});
