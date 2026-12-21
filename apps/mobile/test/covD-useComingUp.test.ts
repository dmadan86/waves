import { beforeEach, describe, expect, it, vi } from 'vitest';

import { render, resetHarness } from './support/hookHarness';

vi.mock('react', async () => {
  const h = await import('./support/hookHarness');
  return { ...h.fakeReact, default: h.fakeReact };
});

const s = vi.hoisted(() => ({
  ledgers: {} as Record<string, { recurrings: unknown[]; txns: unknown[] }>,
  groupRules: [] as unknown[],
  tenancies: [] as { id: string; propertyId: string }[],
  vehicles: [] as unknown[],
  kids: [] as unknown[],
  ledgerCalls: [] as (string | undefined)[],
}));

vi.mock('@/data/personal', () => ({
  todayIso: () => '2026-12-17',
  usePersonalLedger: (space?: string) => {
    s.ledgerCalls.push(space);
    return s.ledgers[space ?? 'me'] ?? { recurrings: [], txns: [] };
  },
}));
vi.mock('@/data/personalWealth', () => ({ usePersonalWealth: () => ({ tenancies: s.tenancies }) }));
vi.mock('@/data/vehicles', () => ({ usePersonalVehicles: () => ({ vehicles: s.vehicles }) }));
vi.mock('@/data/kids', () => ({ useKids: () => s.kids }));
vi.mock('@/data/groupRecurring', () => ({ useGroupRecurring: () => ({ rules: s.groupRules }) }));
vi.mock('@/lib/auth', () => ({ useAuth: () => ({ profile: { country_code: 'IN' } }) }));
vi.mock('@/lib/currency', () => ({ useDefaultCurrency: () => 'INR' }));
vi.mock('@/lib/frequencyLabel', () => ({
  frequencyLabel: (_t: unknown, f: string, n: number) => `${f}/${n}`,
}));
vi.mock('@/lib/vehicleText', () => ({
  kindName: (_t: unknown, kind: string, region: string, label?: string) =>
    `${kind}@${region}${label ? `:${label}` : ''}`,
}));
vi.mock('@/lib/kidsText', () => ({ itemName: (_t: unknown, i: { name: string }) => i.name }));
vi.mock('@/lib/kidsPlan', () => ({
  kidSources: (
    kids: { item: { name: string }; term: { name: string } }[],
    _today: string,
    _dc: string,
    label: (c: unknown, i: { name: string }, term: { name: string }) => string,
    space?: string,
  ) => kids.map((k) => ({ id: `kid:${label(k, k.item, k.term)}`, space })),
}));
vi.mock('@/lib/moneyCalendar', async (orig) => ({
  ...(await orig<typeof import('../src/lib/moneyCalendar')>()),
  vehicleSources: (
    vehicles: { kind: string; label?: string }[],
    _t: string,
    _dc: string,
    label: (v: unknown, r: { kind: string; label?: string }) => string,
  ) => vehicles.map((v) => ({ id: `veh:${label(v, v)}` })),
}));
vi.mock('@/i18n', () => ({
  useStrings: () => ({
    t: {
      categories: { 'home.rent': 'Rent', 'inv.bigbills': 'Big bills', 'fin.loan': 'Loan EMI' },
      comingUp: { addDueDate: 'Add a due date' },
      vehicles: {},
      kids: {},
    },
  }),
}));

const { useComingUp, personalSource, groupSource } = await import('../src/data/useComingUp');

const rule = (id: string, extra: Record<string, unknown> = {}) => ({
  id,
  active: true,
  txnKind: 'expense',
  category: null,
  note: null,
  amount: 100n,
  currency: 'INR',
  cadence: 'monthly',
  interval: 1,
  secondDay: null,
  anchorDate: '2026-12-01',
  nextDate: '2026-12-20',
  endDate: null,
  autoPost: false,
  tenancyId: null,
  ...extra,
});

beforeEach(() => {
  resetHarness();
  s.ledgers = {};
  s.groupRules = [];
  s.tenancies = [];
  s.vehicles = [];
  s.kids = [];
  s.ledgerCalls = [];
});

describe('sources', () => {
  it('words a personal rule from its note, category or the fallback', () => {
    const t = {
      categories: { 'home.rent': 'Rent', 'inv.bigbills': 'Big bills' },
      comingUp: { addDueDate: 'Add a due date' },
    } as never;
    const a = personalSource(rule('a', { note: ' Netflix ' }) as never, t);
    expect(a).toMatchObject({
      title: 'Netflix',
      sub: 'monthly/1',
      kind: 'bill',
      income: false,
      reserved: false,
      href: '/personal/entry?recurringId=a',
    });
    const b = personalSource(
      rule('b', { category: 'inv.bigbills', txnKind: 'income', tenancyId: 't1' }) as never,
      t,
      '/rentals/p1',
    );
    expect(b).toMatchObject({
      title: 'Big bills',
      sub: 'Big bills · monthly/1',
      kind: 'rent',
      income: true,
      reserved: true,
      href: '/rentals/p1',
    });
    expect(personalSource(rule('c', { category: 'unknown' }) as never, t).title).toBe(
      'Add a due date',
    );
  });
  it('words a group rule and links its edit screen', () => {
    const t = { categories: { 'home.rent': 'Rent' } } as never;
    expect(
      groupSource(
        { ...rule('r'), groupId: 'g1', description: '  ', category: 'home.rent' } as never,
        t,
      ),
    ).toMatchObject({
      title: 'Rent',
      autoPay: false,
      href: '/group/g1/recurring-edit?ruleId=r',
    });
  });
});

describe('useComingUp', () => {
  it('Personal: live rules, rent linked to its property, vehicles, kids and the fund', () => {
    s.ledgers.me = {
      recurrings: [
        rule('rent', { txnKind: 'income', tenancyId: 't1', category: 'home.rent' }),
        rule('fund', { category: 'inv.bigbills' }),
        rule('off', { active: false }),
        rule('orphan', { tenancyId: 'missing' }),
      ],
      txns: [
        { recurringId: 'fund', amount: 300n, currency: 'INR' },
        { recurringId: 'fund', amount: 5n, currency: 'USD' },
        { recurringId: 'rent', amount: 999n, currency: 'INR' },
      ],
    };
    s.tenancies = [{ id: 't1', propertyId: 'p9' }];
    s.vehicles = [{ kind: 'car', label: 'Swift' }];
    s.kids = [{ item: { name: 'Fees' }, term: { name: 'Term 1' } }];
    s.groupRules = [{ ...rule('g'), status: 'active', groupId: 'x', description: 'Ignored' }];
    const out = render(() => useComingUp({}));
    expect(out.sources.map((x) => x.id)).toEqual([
      'rent',
      'fund',
      'orphan',
      'veh:car@IN:Swift',
      'kid:Fees · Term 1',
    ]);
    expect(out.sources[0]!.href).toBe('/rentals/p9');
    expect(out.sources[2]!.href).toBe('/personal/entry?recurringId=orphan');
    expect(out.dc).toBe('INR');
    expect(out.today).toBe('2026-12-17');
    expect([...out.fundRules]).toEqual(['fund']);
    expect(out.fund).toBe(300n);
  });

  it('a space without shared records: only its active group bills, never Personal', () => {
    s.ledgers.me = { recurrings: [rule('mine')], txns: [] };
    s.vehicles = [{ kind: 'bike' }];
    s.groupRules = [
      { ...rule('g1'), status: 'active', groupId: 'grp', description: 'Wifi' },
      { ...rule('g2'), status: 'paused', groupId: 'grp', description: 'Gym' },
    ];
    const out = render(() => useComingUp({ groupId: 'grp', currency: 'USD' }));
    expect(out.sources.map((x) => x.id)).toEqual(['g1']);
    expect(out.ledgerRules).toEqual([]);
    expect(out.dc).toBe('USD');
  });

  it('a space with shared records reads its own ledger, rent links carry the space', () => {
    s.ledgers.sp = {
      recurrings: [rule('rent', { txnKind: 'income', tenancyId: 't1' })],
      txns: [],
    };
    s.tenancies = [{ id: 't1', propertyId: 'p1' }];
    s.kids = [{ item: { name: 'Bus' }, term: { name: '' } }];
    const out = render(() => useComingUp({ groupId: 'grp', ledgerGroupId: 'sp' }));
    expect(s.ledgerCalls).toContain('sp');
    expect(out.sources[0]!.href).toBe('/rentals/p1?space=sp');
    expect(out.sources.at(-1)).toEqual({ id: 'kid:Bus', space: 'sp' });
  });
});
