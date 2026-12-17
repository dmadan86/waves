import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderHook } from './support/fakeReact';

import { useRentalStore, useSpaceCurrency, useSpaceType } from '../src/data/personalWealth';

vi.mock('react', async () => (await import('./support/fakeReact')).reactModule());
const state = vi.hoisted(() => ({
  personal: [{ id: 'p', record_kind: 'property' }],
  group: [{ id: 'g', record_kind: 'rental' }],
  viewer: 'viewer',
  groupCurrency: 'USD',
  upsertPersonal: vi.fn(),
  deletePersonal: vi.fn(),
  spaceUpsert: vi.fn(),
  spaceDelete: vi.fn(),
}));
vi.mock('@tanstack/react-query', () => ({
  useMutation: ({ mutationFn }: { mutationFn: (v: unknown) => unknown }) => ({
    isPending: false,
    mutateAsync: (v: unknown) => mutationFn(v),
  }),
}));
vi.mock('expo-crypto', () => ({ randomUUID: () => 'new-id' }));
vi.mock('@waves/core', () => ({
  decodeInvestment: vi.fn(),
  encodeInvestment: vi.fn(),
  encodeProperty: vi.fn(),
  encodeRecurring: vi.fn(),
  encodeTenancy: vi.fn(),
  encodeTxn: vi.fn(),
}));
vi.mock('@/data/hooks', () => ({
  useGroup: () => ({
    members: { data: [] },
    group: { data: { default_currency: state.groupCurrency, type: 'home', name: 'Flat' } },
  }),
}));
vi.mock('@/i18n', () => ({
  fill: (s: string) => s,
  useStrings: () => ({ t: { wealth: { formerCouple: 'Former {name}' } } }),
}));
vi.mock('@/data/personal', () => ({
  useDeletePersonalRecord: () => ({ mutateAsync: (...a: unknown[]) => state.deletePersonal(...a) }),
  useGroupRecords: () => state.group,
  usePersonalRecords: () => state.personal,
  useUpsertPersonalRecord: () => ({ mutateAsync: (...a: unknown[]) => state.upsertPersonal(...a) }),
  todayIso: () => '2026-12-17',
}));
vi.mock('@/lib/auth', () => ({ useViewerId: () => state.viewer }));
vi.mock('@/lib/rentalScope', () => ({
  decodeWealth: (records: unknown[]) => ({ records }),
  myMemberIdFrom: () => 'member',
  ownActiveProperties: () => 1,
  rentEntryId: vi.fn(),
  selectRentalRecords: (groupId: string | undefined, personal: unknown[], group: unknown[]) =>
    groupId ? group : personal,
}));
vi.mock('@/e2ee/runtime', () => ({
  clockId: async () => 'clock',
  e2eeSpace: {
    upsert: (...a: unknown[]) => state.spaceUpsert(...a),
    del: (...a: unknown[]) => state.spaceDelete(...a),
  },
  useFormerCouples: () => [],
}));
vi.mock('@/e2ee/space', () => ({ isFormer: () => false }));
vi.mock('@/lib/currency', () => ({ useDefaultCurrency: () => 'INR' }));
vi.mock('@/lib/wealthPlan', () => ({
  cadenceFor: vi.fn(),
  firstDue: vi.fn(),
  pastTenancyPlan: vi.fn(),
  rentAnchor: vi.fn(),
  investmentCategory: vi.fn(),
  raiseRuleId: vi.fn(),
  rentDueOn: vi.fn(),
  rentRaiseDates: vi.fn(),
  rulesToCloseOnLeave: vi.fn(),
}));
vi.mock('@/lib/useEntitlement', () => ({ useEntitlement: () => ({ isPaid: false }) }));

describe('personal wealth store routing', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    state.groupCurrency = 'USD';
  });
  it('selects each space currency with a safe default for blank household currency', () => {
    expect(renderHook(() => useSpaceCurrency()).result.current).toBe('INR');
    expect(renderHook(() => useSpaceCurrency('g1')).result.current).toBe('USD');
    state.groupCurrency = '';
    expect(renderHook(() => useSpaceCurrency('g1')).result.current).toBe('INR');
    expect(renderHook(() => useSpaceType('g1')).result.current).toBe('home');
  });
  it('routes personal writes to personal mutations and household writes to E2EE', async () => {
    const personal = renderHook(() => useRentalStore());
    expect(personal.result.current.records).toEqual(state.personal);
    await personal.result.current.upsert('p1', 'property', { name: 'Home' });
    await personal.result.current.del('p1');
    expect(state.upsertPersonal).toHaveBeenCalled();
    expect(state.deletePersonal).toHaveBeenCalledWith('p1');
    const group = renderHook(() => useRentalStore('g1'));
    expect(group.result.current.records).toEqual(state.group);
    await group.result.current.upsert('g1', 'property', { name: 'Flat' });
    await group.result.current.del('g1');
    expect(state.spaceUpsert).toHaveBeenCalledWith(
      'g1',
      { memberId: 'member', clockId: 'clock' },
      'g1',
      'property',
      { name: 'Flat' },
    );
    expect(state.spaceDelete).toHaveBeenCalledWith(
      'g1',
      { memberId: 'member', clockId: 'clock' },
      'g1',
    );
    personal.unmount();
    group.unmount();
  });
});
