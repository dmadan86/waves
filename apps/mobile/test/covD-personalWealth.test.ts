import { beforeEach, describe, expect, it, vi } from 'vitest';

import { render, resetHarness } from './support/hookHarness';

vi.mock('react', async () => {
  const h = await import('./support/hookHarness');
  return { ...h.fakeReact, default: h.fakeReact };
});

const s = vi.hoisted(() => ({
  personal: [] as { id: string; record_kind: string; data: Record<string, unknown> }[],
  writes: [] as { recordId: string; recordKind: string; data: Record<string, unknown> }[],
  deleted: [] as string[],
  isPro: false,
  ownProps: 0,
  uuid: 0,
  members: [] as unknown[],
  group: { name: 'Flat', default_currency: 'USD', type: 'home' } as Record<string, unknown> | null,
  former: false,
  formerCouples: [] as { groupId: string; name: string }[],
  gate: null as null | (() => void),
}));

vi.mock('@tanstack/react-query', () => ({
  useMutation: ({ mutationFn }: { mutationFn: (v: unknown) => unknown }) => ({
    isPending: false,
    mutateAsync: (v: unknown) => mutationFn(v),
  }),
}));
vi.mock('expo-crypto', () => ({ randomUUID: () => `id${++s.uuid}` }));
vi.mock('@waves/core', async (orig) => {
  const tag = (kind: string) => (d: Record<string, unknown>) => ({ __enc: kind, ...d });
  return {
    ...(await orig<typeof import('@waves/core')>()),
    decodeInvestment: (_id: string, data: { status: string }) => ({ status: data.status }),
    encodeInvestment: tag('investment'),
    encodeProperty: tag('property'),
    encodeRecurring: tag('recurring'),
    encodeTenancy: tag('tenancy'),
    encodeTxn: tag('txn'),
  };
});
vi.mock('@/data/hooks', () => ({
  useGroup: () => ({ members: { data: s.members }, group: { data: s.group } }),
}));
vi.mock('@/i18n', () => ({
  fill: (str: string, vars: Record<string, string>) => str.replace('{name}', vars.name ?? ''),
  useStrings: () => ({ t: { wealth: { formerCouple: 'Former {name}' } } }),
}));
vi.mock('@/data/personal', () => ({
  useDeletePersonalRecord: () => ({
    mutateAsync: async (id: string) => void s.deleted.push(id),
  }),
  useGroupRecords: () => [],
  usePersonalRecords: () => s.personal,
  useUpsertPersonalRecord: () => ({
    isPending: false,
    mutateAsync: async (w: (typeof s.writes)[number]) => {
      if (s.gate) await new Promise<void>((r) => (s.gate = r));
      s.writes.push(w);
    },
  }),
  todayIso: () => '2026-12-17',
}));
vi.mock('@/lib/auth', () => ({ useViewerId: () => 'viewer' }));
vi.mock('@/lib/rentalScope', () => ({
  decodeWealth: (records: unknown[]) => ({ count: records.length }),
  myMemberIdFrom: (rows: unknown[]) => (rows.length ? 'member' : null),
  ownActiveProperties: () => s.ownProps,
  rentEntryId: (group: boolean, ruleId: string, date: string | null, fresh: () => string) =>
    group && date ? `fixed:${ruleId}:${date}` : fresh(),
  selectRentalRecords: (_g: string | undefined, personal: unknown[]) => personal,
}));
vi.mock('@/e2ee/runtime', () => ({
  clockId: async () => 'clock',
  e2eeSpace: { upsert: vi.fn(), del: vi.fn() },
  useFormerCouples: () => s.formerCouples,
}));
vi.mock('@/e2ee/space', () => ({ isFormer: () => s.former }));
vi.mock('@/lib/currency', () => ({ useDefaultCurrency: () => 'INR' }));
vi.mock('@/lib/wealthPlan', () => ({
  cadenceFor: (f: string) => ({ cadence: f, interval: 1 }),
  firstDue: (today: string, day: number) => `${today.slice(0, 8)}${String(day).padStart(2, '0')}`,
  pastTenancyPlan: (input: { from: string; to: string; propertyId: string; kept?: bigint }) => ({
    tenancy: { propertyId: input.propertyId, status: 'closed', depositKept: input.kept ?? 0n },
    rule: { txnKind: 'income', endDate: input.to },
    paymentDates: [input.from, input.to],
  }),
  rentAnchor: (start: string) => start,
  investmentCategory: (type: string) => `inv.${type}`,
  raiseRuleId: (tenancyId: string | null, due: string) =>
    tenancyId ? `raise:${tenancyId}:${due}` : null,
  rentDueOn: (_r: unknown, day: number) => ({
    anchorDate: `2026-12-${day}`,
    nextDate: `2026-12-${day}`,
  }),
  rentRaiseDates: (_old: unknown, from: string) => ({ due: from, oldEnd: '2026-12-31' }),
  rulesToCloseOnLeave: (rules: { id: string; endDate: string | null }[]) =>
    rules.filter((r) => r.endDate === null),
}));
vi.mock('@/lib/useEntitlement', () => ({ useEntitlement: () => ({ isPro: s.isPro }) }));

const w = await import('../src/data/personalWealth');

const draft = {
  type: 'sip',
  name: 'Index fund',
  currency: 'INR',
  amount: 5000n,
  frequency: 'monthly',
  day: 5,
  autoPost: true,
  openingInvested: 0n,
  currentValue: null,
  taxWrapper: false,
  maturityDate: null,
  startDate: null,
  today: '2026-12-17',
} as never;

const property = { id: 'prop', name: 'Flat 2B', currency: 'INR' } as never;
const tenant = {
  name: 'Asha',
  phone: '  ',
  rent: 20000n,
  frequency: 'monthly' as const,
  day: 1,
  deposit: 40000n,
  startDate: '2026-12-01',
  endDate: null,
  escalationPct: 5,
};
const rule = {
  id: 'rule',
  amount: 20000n,
  currency: 'INR',
  active: true,
  tenancyId: 'ten',
  endDate: null,
} as never;

beforeEach(() => {
  resetHarness();
  s.personal = [];
  s.writes = [];
  s.deleted = [];
  s.isPro = false;
  s.ownProps = 0;
  s.uuid = 0;
  s.members = [];
  s.former = false;
  s.formerCouples = [];
  s.gate = null;
  s.group = { name: 'Flat', default_currency: 'USD', type: 'home' };
});

const kinds = () => s.writes.map((x) => x.recordKind);

describe('space reads', () => {
  it('member id, own property count, names and the wealth decode', () => {
    expect(render(() => w.useMyMemberId())).toBeNull();
    s.members = [{ id: 'member' }];
    expect(render(() => w.useMyMemberId('g'))).toBe('member');
    s.ownProps = 2;
    expect(render(() => w.useOwnPropertyCount())).toBe(2);
    expect(render(() => w.useSpaceName())).toBeUndefined();
    expect(render(() => w.useSpaceName('g'))).toBe('Flat');
    s.group = null;
    expect(render(() => w.useSpaceName('g'))).toBeUndefined();
    s.former = true;
    s.formerCouples = [{ groupId: 'old', name: 'Ravi' }];
    expect(render(() => w.useSpaceName('old'))).toBe('Former Ravi');
    expect(render(() => w.useSpaceName('nope'))).toBe('Former ');
    s.personal = [{ id: 'a', record_kind: 'investment', data: {} }];
    expect(render(() => w.usePersonalWealth())).toEqual({ count: 1 });
  });

  it('record writes mint an id when none is given, and remove through the store', async () => {
    const rw = render(() => w.useRecordWrites());
    await expect(rw.upsert.mutateAsync({ recordKind: 'loan', data: { a: 1 } })).resolves.toBe(
      'id1',
    );
    await expect(
      rw.upsert.mutateAsync({ recordId: 'L', recordKind: 'loan', data: {} }),
    ).resolves.toBe('L');
    await rw.remove.mutateAsync('L');
    expect(s.writes.map((x) => x.recordId)).toEqual(['id1', 'L']);
    expect(s.deleted).toEqual(['L']);
  });
});

describe('investments', () => {
  it('creates an investment and its monthly contribution rule', async () => {
    const ww = render(() => w.useWealthWrites());
    await expect(ww.createInvestment(draft)).resolves.toBe('id1');
    expect(kinds()).toEqual(['investment', 'recurring']);
    expect(s.writes[0]!.data).toMatchObject({
      openingAsOf: null,
      valueAsOf: null,
      status: 'active',
    });
    expect(s.writes[1]!.data).toMatchObject({
      category: 'inv.sip',
      anchorDate: '2026-12-05',
      autoPost: true,
      investmentId: 'id1',
    });
  });

  it('no rule for a zero amount; opening and value dates when given', async () => {
    const ww = render(() => w.useWealthWrites());
    await ww.createInvestment({
      ...(draft as object),
      amount: 0n,
      openingInvested: 100n,
      currentValue: 120n,
    } as never);
    expect(kinds()).toEqual(['investment']);
    expect(s.writes[0]!.data).toMatchObject({ openingAsOf: '2026-12-17', valueAsOf: '2026-12-17' });
  });

  it('the free plan stops at three active investments, counting ones in flight', async () => {
    s.personal = [
      { id: 'a', record_kind: 'investment', data: { status: 'active' } },
      { id: 'b', record_kind: 'investment', data: { status: 'active' } },
      { id: 'c', record_kind: 'investment', data: { status: 'closed' } },
      { id: 'd', record_kind: 'property', data: {} },
    ];
    const ww = render(() => w.useWealthWrites());
    s.gate = () => undefined;
    const first = ww.createInvestment(draft);
    await expect(ww.createInvestment(draft)).rejects.toThrow(w.FREE_CAP_ERROR);
    s.gate?.();
    s.gate = null;
    await first;
    s.isPro = true;
    s.personal.push({ id: 'e', record_kind: 'investment', data: { status: 'active' } });
    await expect(render(() => w.useWealthWrites()).createInvestment(draft)).resolves.toBeTruthy();
  });

  it('a plain bill is one rule with no category, and nothing for zero', async () => {
    const ww = render(() => w.useWealthWrites());
    await ww.createPlainBill({ ...(draft as object), amount: 0n } as never);
    expect(s.writes).toEqual([]);
    await ww.createPlainBill({ ...(draft as object), startDate: '2026-12-03' } as never);
    expect(s.writes[0]!.data).toMatchObject({ category: null, anchorDate: '2026-12-03' });
  });

  it('saves records and books money in and out of an investment', async () => {
    const ww = render(() => w.useWealthWrites());
    await ww.saveInvestment({ id: 'i', name: 'X' } as never);
    await ww.saveProperty({ id: 'p', name: 'Y' } as never);
    await ww.saveTenancy({ id: 't', tenantName: 'Z' } as never);
    const inv = { id: 'i', currency: 'INR', type: 'fd' } as never;
    await ww.addEntry(inv, 100n, 'in', '2026-12-01', 'top up');
    await ww.addEntry(inv, 50n, 'out', '2026-12-02', 'withdraw');
    await ww.setRuleActive(rule, false);
    await ww.setRentDueDay(rule, 9);
    expect(kinds()).toEqual([
      'investment',
      'property',
      'tenancy',
      'txn',
      'txn',
      'recurring',
      'recurring',
    ]);
    expect(s.writes[3]!.data).toMatchObject({
      kind: 'expense',
      category: 'inv.fd',
      investmentId: 'i',
    });
    expect(s.writes[4]!.data).toMatchObject({ kind: 'income' });
    expect(s.writes[5]!.data).toMatchObject({ active: false });
    expect(s.writes[6]!.data).toMatchObject({ anchorDate: '2026-12-9' });
    await ww.deleteRecord('p');
    expect(s.deleted).toEqual(['p']);
  });
});

describe('rentals', () => {
  it('creates a property with a tenant and a rent rule that never auto-posts', async () => {
    const ww = render(() => w.useWealthWrites());
    await expect(
      ww.createRental({
        type: 'flat',
        name: 'Flat 2B',
        currency: 'INR',
        today: '2026-12-17',
        tenant,
      } as never),
    ).resolves.toBe('id1');
    expect(kinds()).toEqual(['property', 'tenancy', 'recurring']);
    expect(s.writes[1]!.data).toMatchObject({
      tenantPhone: null,
      propertyId: 'id1',
      status: 'active',
    });
    expect(s.writes[2]!.data).toMatchObject({
      txnKind: 'income',
      category: 'inc.rent',
      autoPost: false,
      tenancyId: 'id2',
      note: 'Rent · Flat 2B',
    });
  });

  it('the free plan has one property; a vacant one writes only the property', async () => {
    s.ownProps = 1;
    const ww = render(() => w.useWealthWrites());
    await expect(ww.createRental({ name: 'X', tenant: null } as never)).rejects.toThrow(
      w.FREE_CAP_ERROR,
    );
    s.ownProps = 0;
    await ww.createRental({ name: 'X', currency: 'INR', tenant: null } as never);
    expect(kinds()).toEqual(['property']);
  });

  it('adds a tenant to a vacant property', async () => {
    await render(() => w.useWealthWrites()).addTenant(
      property,
      { ...tenant, phone: '98' },
      '2026-12-17',
    );
    expect(kinds()).toEqual(['tenancy', 'recurring']);
    expect(s.writes[0]!.data).toMatchObject({ tenantPhone: '98' });
  });

  it('records a past tenant: closed tenancy, ended rule, each payment and a kept deposit', async () => {
    const ww = render(() => w.useWealthWrites());
    await ww.addPastTenant(property, {
      from: '2025-01-01',
      to: '2025-12-01',
      rent: 15000n,
      kept: 5000n,
    } as never);
    expect(kinds()).toEqual(['tenancy', 'recurring', 'txn', 'txn', 'txn']);
    expect(s.writes[1]!.data).toMatchObject({ tenancyId: 'id1' });
    expect(s.writes[2]!.data).toMatchObject({
      amount: 15000n,
      recurringId: 'id2',
      occurrenceDate: '2025-01-01',
    });
    expect(s.writes[4]!.data).toMatchObject({ amount: 5000n, note: 'Deposit kept · Flat 2B' });
    s.writes = [];
    await ww.addPastTenant(property, { from: 'a', to: 'b', rent: 1n } as never);
    expect(kinds()).toEqual(['tenancy', 'recurring', 'txn', 'txn']);
  });

  it('records rent: a fresh id per payment, the due date on a full payment', async () => {
    const ww = render(() => w.useWealthWrites());
    await ww.recordRent(rule, 'prop', 100n, '2026-12-02', 'Flat 2B');
    expect(s.writes[0]!.data).toMatchObject({ recurringId: 'rule', note: 'Rent · Flat 2B' });
    expect(s.writes[0]!.data).not.toHaveProperty('occurrenceDate');
    await ww.recordRent(rule, 'prop', 100n, '2026-12-02', 'Flat', {
      date: '2026-12-01',
      ruleId: 'r2',
    });
    expect(s.writes[1]!.data).toMatchObject({ occurrenceDate: '2026-12-01', recurringId: 'r2' });
  });

  it('a property expense falls back to the property name for a note', async () => {
    const ww = render(() => w.useWealthWrites());
    await ww.addExpense(property, 900n, '2026-12-01', '  ', 'home.repair');
    await ww.addExpense(property, 900n, '2026-12-01', ' Plumber ', null);
    expect(s.writes[0]!.data).toMatchObject({ note: 'Flat 2B', category: 'home.repair' });
    expect(s.writes[1]!.data).toMatchObject({ note: 'Plumber' });
  });

  it('a rent raise writes the new rule then ends the old one', async () => {
    const ww = render(() => w.useWealthWrites());
    await ww.changeRent(rule, 22000n, '2027-01-01', '2027');
    expect(s.writes.map((x) => x.recordId)).toEqual(['raise:ten:2027-01-01', 'rule']);
    expect(s.writes[0]!.data).toMatchObject({ amount: 22000n, carried: { raiseFor: '2027' } });
    expect(s.writes[1]!.data).toMatchObject({ endDate: '2026-12-31', active: true });
    s.writes = [];
    await ww.changeRent({ ...(rule as object), tenancyId: null } as never, 1n, '2027-01-01');
    expect(s.writes[0]!.recordId).toMatch(/^id/);
    expect(s.writes[0]!.data.carried).toBeUndefined();
  });

  it('a tenant leaving closes the tenancy and open rules, and books a kept deposit', async () => {
    const ww = render(() => w.useWealthWrites());
    const rules = [rule, { ...(rule as object), id: 'ended', endDate: '2026-01-01' }] as never;
    await ww.tenantLeft(
      { id: 'ten', tenantName: 'A' } as never,
      property,
      rules,
      30000n,
      10000n,
      '2026-12-17',
    );
    expect(kinds()).toEqual(['tenancy', 'recurring', 'txn']);
    expect(s.writes[0]!.data).toMatchObject({ status: 'closed', depositReturned: 30000n });
    expect(s.writes[1]!.data).toMatchObject({ active: false, endDate: '2026-12-17' });
    s.writes = [];
    await ww.tenantLeft({ id: 'ten' } as never, property, [] as never, 0n, 0n, '2026-12-17');
    expect(kinds()).toEqual(['tenancy']);
  });

  it('deleting a tenancy blanks the personal details before the tombstone', async () => {
    await render(() => w.useWealthWrites()).deleteTenancy({
      id: 'ten',
      tenantName: 'Asha',
      tenantPhone: '98',
    } as never);
    expect(s.writes[0]!.data).toMatchObject({ tenantName: '', tenantPhone: null, contacts: [] });
    expect(s.deleted).toEqual(['ten']);
  });
});
