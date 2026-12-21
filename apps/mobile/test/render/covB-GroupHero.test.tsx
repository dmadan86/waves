// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { fill, STRINGS_BY_LANGUAGE } from '@/i18n';
import { GroupHero } from '@/components/GroupHero';
import { PaymentWithdrawnError } from '@/lib/paymentWithdrawn';
import { mount } from './covB-dom';

type Cb = { onSuccess?: () => void; onError?: (e: unknown) => void };
const env = vi.hoisted(() => ({
  push: vi.fn(),
  back: vi.fn(),
  toasts: [] as unknown[][],
  confirmOk: true,
  confirmed: [] as string[],
  disputed: [] as string[],
  confirmError: null as unknown,
  proof: null as unknown,
  hidden: false,
}));

vi.mock('@/data/hooks', () => ({
  useConfirmSettlement: () => ({
    isPending: false,
    mutate: (id: string, cb: Cb) => {
      env.confirmed.push(id);
      if (env.confirmError) cb.onError?.(env.confirmError);
      else cb.onSuccess?.();
    },
  }),
  useDisputeSettlement: () => ({
    isPending: false,
    mutate: (id: string) => env.disputed.push(id),
  }),
  useSettlementProof: () => ({ data: env.proof }),
}));
vi.mock('@/data/blocked', () => ({ useBlockedUsers: () => ({ blockedIds: new Set() }) }));
vi.mock('@/lib/balanceHidden', () => ({
  useBalanceHidden: () => ({ hidden: env.hidden, ready: true }),
}));
vi.mock('@/lib/useHomeHero', () => ({ useHomeHero: () => 'morning' }));
vi.mock('@/components/GroupTypeTag', () => ({
  GroupTypeTag: () => <span>TAG</span>,
  useGroupTypeTag: (type: string) => (type === 'trip' ? { label: 'Trip' } : null),
}));
vi.mock('@/components/SyncBanner', () => ({ SyncStatusIcon: () => null }));
vi.mock('@/components/GroupPhoto', () => ({ GroupPhoto: () => null }));
vi.mock('@/components/PersonAvatar', () => ({ PersonAvatar: () => null }));
vi.mock('@/lib/navigation', () => ({ router: { push: env.push }, useGoBack: () => env.back }));
vi.mock('@/lib/dialog', () => ({ useDialog: () => ({ confirm: async () => env.confirmOk }) }));
vi.mock('@/lib/toast', () => ({
  useToast: () => ({ show: (...a: unknown[]) => env.toasts.push(a) }),
}));

const en = STRINGS_BY_LANGUAGE.en;
const group = {
  id: 'g1',
  name: 'Weekend trip',
  type: 'trip',
  created_at: '2026-12-01T00:00:00Z',
  default_currency: 'INR',
  start_date: '2026-12-10',
  end_date: '2026-12-12',
} as never;
const members = ['a', 'b', 'c', 'd', 'e', 'f'].map((id) => ({
  id,
  group_id: 'g1',
  profile_id: id,
  display_name: id.toUpperCase(),
})) as never;
const claim = (id: string, currency = 'INR') =>
  ({
    id,
    from_member_id: 'a',
    amount: '5000',
    currency,
    initiated_at: new Date(Date.now() - 2 * 86_400_000).toISOString(),
  }) as never;

function hero(extra: Record<string, unknown> = {}) {
  return (
    <GroupHero
      groupId="g1"
      group={group}
      members={members}
      profileId="a"
      currency="INR"
      myBalance={1250n}
      pending={0n}
      pendingForMe={[]}
      nameOf={() => 'Asha'}
      onOpenMenu={() => env.push('menu')}
      {...extra}
    />
  );
}

beforeEach(() => {
  env.toasts = [];
  env.confirmed = [];
  env.disputed = [];
  env.confirmError = null;
  env.confirmOk = true;
  env.proof = null;
  env.hidden = false;
  vi.clearAllMocks();
});

describe('GroupHero (mounted)', () => {
  it('routes each top control and action', async () => {
    const onSearch = vi.fn();
    const m = await mount(
      hero({
        onSearch,
        leftOwing: 1,
        convertedFrom: ['USD'],
        spend: [{ currency: 'INR', total: 840000n, share: 210000n }],
        pending: 100n,
      }),
    );
    expect(m.text()).toContain('Weekend trip');
    expect(m.text()).toContain('TAG');
    expect(m.text()).toContain('+2');
    expect(m.text()).toContain(en.pendingConfirmation);
    await m.press(en.common.back);
    expect(env.back).toHaveBeenCalled();
    await m.press(en.group.settings);
    await m.press(en.activity);
    await m.press(en.group.more);
    await m.press(en.group.membersLabel);
    await m.press(en.people.inviteTitle);
    await m.press(en.addExpense);
    await m.press(en.group.searchExpenses);
    expect(onSearch).toHaveBeenCalled();
    await m.press(/8,400/);
    const routes = env.push.mock.calls.map((c) => c[0]);
    expect(routes).toEqual([
      '/group/g1/settings',
      { pathname: '/activity', params: { group: 'g1' } },
      'menu',
      '/group/g1/members',
      '/group/g1/invite',
      '/group/g1/add-expense',
      '/group/g1/insights',
    ]);
    await m.unmount();
  });

  it('the family spend line and a masked figure', async () => {
    env.hidden = true;
    const m = await mount(
      hero({
        myBalance: -50n,
        spendForFamily: true,
        spend: [{ currency: 'INR', total: 100n, share: 50n }],
        verdict: { label: 'Ravi settles', showAmount: true },
      }),
    );
    expect(m.text()).toContain('Ravi settles');
    expect(m.text()).toContain('••••');
    await m.unmount();
  });

  it('search mode clears and filters, with a count badge', async () => {
    const onCloseSearch = vi.fn();
    const onOpenFilter = vi.fn();
    const onQuery = vi.fn();
    const m = await mount(
      hero({
        searchOpen: true,
        query: '',
        onQuery,
        onCloseSearch,
        onOpenFilter,
        filterCount: 3,
        group: { ...(group as object), type: 'home', name: '  ' },
      }),
    );
    expect(m.text()).toContain('3');
    await m.press(en.group.clearExpenseSearch);
    await m.press(en.group.filterTitle);
    expect(onCloseSearch).toHaveBeenCalled();
    expect(onOpenFilter).toHaveBeenCalled();
    await m.type(en.group.searchExpenses, 'tea');
    expect(onQuery).toHaveBeenCalledWith('tea');
    await m.unmount();
  });

  it('one claim: confirm it, see a withdrawn payment, open the proof, reject it', async () => {
    env.proof = { url: 'x' };
    const m = await mount(hero({ pendingForMe: [claim('s1')] }));
    expect(m.text()).toContain('Asha');
    await m.press(en.group.confirmReceived);
    expect(env.confirmed).toEqual(['s1']);
    expect(env.toasts[0]).toEqual([en.group.paymentConfirmedToast]);
    env.confirmError = new PaymentWithdrawnError('Bala');
    await m.press(en.group.confirmReceived);
    expect(env.toasts[1]).toEqual([fill(en.group.paymentWithdrawnToast, { name: 'Bala' }), 'info']);
    env.confirmError = new Error('other');
    await m.press(en.group.confirmReceived);
    expect(env.toasts).toHaveLength(2);
    await m.press(en.proof.view);
    await m.press(en.group.rejectSettlement);
    expect(env.disputed).toEqual(['s1']);
    env.confirmOk = false;
    await m.press(en.group.rejectSettlement);
    expect(env.disputed).toEqual(['s1']);
    await m.press(fill(en.group.reviewClaims, { count: 1 }));
    expect(env.push).toHaveBeenCalledWith('/group/g1/pending');
    await m.unmount();
  });

  it('several claims: a summary, totalled only in one currency, masked when hidden', async () => {
    const one = await mount(hero({ pendingForMe: [claim('s1'), claim('s2')] }));
    expect(one.text()).toContain('100');
    await one.unmount();
    const mixed = await mount(hero({ pendingForMe: [claim('s1'), claim('s2', 'USD')] }));
    expect(mixed.text()).toContain('2');
    await mixed.unmount();
    env.hidden = true;
    const masked = await mount(hero({ pendingForMe: [claim('s1'), claim('s2')], myBalance: 0n }));
    expect(masked.text()).toContain('••••');
    await masked.unmount();
    const sole = await mount(
      hero({ pendingForMe: [{ ...(claim('s3') as object), initiated_at: 'junk' }] }),
    );
    expect(sole.text()).toContain('••••');
    await sole.unmount();
  });
});
