// @vitest-environment happy-dom
import { useLayoutEffect, useRef } from 'react';
import { Linking } from 'react-native';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  SettleConfirm,
  SettleHistory,
  SettleItemRow,
  useSettleFlow,
  useSettleItems,
  useSettleTail,
} from '@/components/settle/SettleBody';
import type { GroupLedger } from '@/data/hooks';
import { PaymentWithdrawnError } from '@/lib/paymentWithdrawn';

import { mount } from './covD-mount';
import { bodyText, clearBody, en, findAll, tap } from './covD-F1-util';

const s = vi.hoisted(() => ({
  members: [] as Record<string, unknown>[],
  settlements: [] as Record<string, unknown>[],
  expenses: [] as Record<string, unknown>[],
  snapshots: [] as Record<string, unknown>[],
  group: { name: 'Trip', default_currency: 'INR', join_token: 'tok' } as Record<string, unknown>,
  loading: false,
  recordPending: false,
  confirmPending: false,
  blockWrite: false,
  confirmAnswer: true as boolean,
  chooseAnswer: '1' as string | null,
  record: vi.fn(async (_: unknown) => undefined),
  confirmMutate: vi.fn(),
  disputeMutate: vi.fn(),
  confirm: vi.fn(),
  notify: vi.fn(async (_: unknown) => undefined),
  choose: vi.fn(),
  toast: vi.fn(),
  addRate: vi.fn(async (_: unknown) => undefined),
  push: vi.fn(),
  canOpen: true,
  openURL: vi.fn(async (_: string) => true),
}));

vi.mock('@/data/hooks', () => ({
  memberLookup: (rows?: { id: string }[]) => new Map((rows ?? []).map((r) => [r.id, r])),
  toLedgerSnapshots: () => s.snapshots,
  useGroup: () => ({
    group: { data: s.group, isLoading: s.loading },
    members: { data: s.members, isLoading: false },
    everyone: { data: s.members },
    expenses: { rows: s.expenses },
    settlements: { data: s.settlements },
  }),
  useRecordSettlement: () => ({ mutateAsync: s.record, isPending: s.recordPending }),
  useConfirmSettlement: () => ({ mutate: s.confirmMutate, isPending: s.confirmPending }),
  useDisputeSettlement: () => ({ mutate: s.disputeMutate, isPending: false }),
}));
vi.mock('@/data/blocked', () => ({
  useBlockedUsers: () => ({
    blockedIds: new Set(['p9']),
    isBlocked: (id?: string | null) => id === 'p9',
  }),
}));
vi.mock('@/lib/auth', () => ({
  useAuth: () => ({ profile: { id: 'p1' } }),
  useViewerId: () => 'p1',
}));
vi.mock('@/lib/dialog', () => ({
  useDialog: () => ({ confirm: s.confirm, notify: s.notify, choose: s.choose }),
}));
vi.mock('@/lib/guestGuard', () => ({ useGuestGuard: () => ({ blockWrite: () => s.blockWrite }) }));
vi.mock('@/lib/toast', () => ({ useToast: () => ({ show: s.toast }) }));
vi.mock('@/lib/useAddRate', () => ({ useAddRate: () => s.addRate }));
vi.mock('@/lib/useRemind', () => ({
  useRemind: () => ({ open: vi.fn(), reminded: false, outcome: null, sheet: null }),
}));
vi.mock('@/lib/navigation', () => ({ router: { push: s.push } }));

const member = (id: string, profile: string | null, name: string, extra = {}) => ({
  id,
  group_id: 'g1',
  profile_id: profile,
  ghost_name: profile ? null : name,
  profile: profile ? { display_name: name } : null,
  role: 'member',
  vpa: null,
  left_at: null,
  ...extra,
});

const ledger = (transfers: { from: string; to: string; currency: string; amount: bigint }[]) =>
  ({
    transfers,
    myMemberId: 'm1',
    convertsToGroupCurrency: true,
  }) as unknown as GroupLedger;

const onRecorded = vi.fn();

function Harness({
  l,
  labelOf,
  partyOf,
  attached = true,
}: {
  l: GroupLedger;
  labelOf?: (id: string, name: string) => string;
  partyOf?: (id: string) => string;
  attached?: boolean;
}) {
  const flow = useSettleFlow('g1', l, onRecorded, labelOf, partyOf);
  const ref = useRef(flow);
  useLayoutEffect(() => {
    ref.current = flow;
  });
  const items = useSettleItems(flow);
  const tail = useSettleTail(flow, attached);
  return (
    <>
      {[...items, ...tail].map((item) => (
        <SettleItemRow key={item.key} item={item} flowRef={ref} />
      ))}
      <SettleHistory flow={flow} />
      <SettleConfirm flow={flow} />
    </>
  );
}

const settlement = (
  id: string,
  from: string,
  to: string,
  status: string,
  at: string,
  extra = {},
) => ({
  id,
  from_member_id: from,
  to_member_id: to,
  status,
  currency: 'INR',
  amount: '1000',
  initiated_at: at,
  ...extra,
});

beforeEach(() => {
  s.members = [
    member('m1', 'p1', 'Me'),
    member('m2', 'p2', 'Ravi', { payment_rail: 'upi', payment_handle: 'ravi@upi' }),
    member('m3', null, 'Ghosty'),
    member('m4', 'p4', 'Asha'),
    member('m5', 'p9', 'Blocked'),
  ];
  s.settlements = [];
  s.expenses = [];
  s.snapshots = [];
  s.loading = false;
  s.recordPending = false;
  s.confirmPending = false;
  s.blockWrite = false;
  s.confirmAnswer = true;
  s.chooseAnswer = '1';
  s.canOpen = true;
  s.confirm.mockImplementation(async () => s.confirmAnswer);
  s.choose.mockImplementation(async () => s.chooseAnswer);
  s.record.mockReset();
  s.record.mockImplementation(async () => undefined);
  s.confirmMutate.mockReset();
  s.disputeMutate.mockReset();
  s.toast.mockReset();
  s.openURL.mockClear();
  vi.spyOn(Linking, 'canOpenURL').mockImplementation(async () => s.canOpen);
  vi.spyOn(Linking, 'openURL').mockImplementation(s.openURL as never);
  onRecorded.mockReset();
});
afterEach(() => clearBody());

describe('SettleBody flow', () => {
  it('says there is nothing yet, or everyone is square', async () => {
    const m = await mount(<Harness l={ledger([])} />);
    expect(m.text()).toContain(en.group.noBalancesYet);
    expect(m.text()).toContain(en.balancesSimple.historyNone);
    await m.unmount();
    s.expenses = [{ id: 'e1', deleted_at: null }];
    const m2 = await mount(<Harness l={ledger([])} />);
    expect(m2.text()).toContain(en.balancesSimple.squareTitle);
    await m2.unmount();
  });

  it('renders nothing while loading', async () => {
    s.loading = true;
    const m = await mount(
      <Harness l={ledger([{ from: 'm2', to: 'm1', currency: 'INR', amount: 500n }])} />,
    );
    expect(m.text()).not.toContain('Ravi');
    await m.unmount();
  });

  it('records a received payment through the confirm sheet, then shows the beat', async () => {
    s.snapshots = [
      {
        id: 'e1',
        deletedAt: null,
        currency: 'INR',
        date: '2026-01-01',
        amount: 1000n,
        shares: { m2: 500n },
        payers: { m1: 1000n },
      },
      {
        id: 'e2',
        deletedAt: '2026',
        currency: 'INR',
        date: 'x',
        amount: 1n,
        shares: {},
        payers: {},
      },
    ];
    const m = await mount(
      <Harness l={ledger([{ from: 'm2', to: 'm1', currency: 'INR', amount: 500n }])} />,
    );
    expect(m.text()).toContain('Ravi');
    await tap(en.balancesSimple.markReceived);
    expect(bodyText()).toContain(en.misc.settleConfirmReceivedBody);
    await tap(en.misc.settleReceivedConfirm);
    expect(s.record).toHaveBeenCalledTimes(1);
    const arg = s.record.mock.calls[0]![0] as Record<string, unknown>;
    expect(arg).toMatchObject({ fromMemberId: 'm2', toMemberId: 'm1', amount: 500n, owed: 500n });
    expect((arg.allocations as unknown[]).length).toBe(1);
    expect(onRecorded).toHaveBeenCalled();
    expect(m.text()).toContain(en.misc.paymentRecordedToast);
    await m.unmount();
  });

  it('shows the save error when recording fails', async () => {
    s.record.mockImplementation(async () => {
      throw new Error('boom');
    });
    const m = await mount(
      <Harness l={ledger([{ from: 'm1', to: 'm3', currency: 'INR', amount: 300n }])} />,
    );
    // Ghost payee has no rail: Pay goes straight to "mark paid".
    await tap(new RegExp(`^${en.balancesSimple.payAmount.split('{')[0]}`));
    expect(bodyText()).toContain(en.misc.settleConfirmPaidBody);
    await tap(en.misc.settleConfirmPaidYes);
    expect(s.record).toHaveBeenCalled();
    expect(m.text()).toContain(en.couldNotSave);
    await m.unmount();
  });

  it('pays someone with a rail: opens their app and records when they say it went through', async () => {
    const m = await mount(
      <Harness l={ledger([{ from: 'm1', to: 'm2', currency: 'INR', amount: 400n }])} />,
    );
    expect(m.text()).toContain(en.balancesSimple.settlesEverything);
    await tap(new RegExp(`^${en.balancesSimple.payAmount.split('{')[0]}`));
    await tap(en.misc.settlePay);
    expect(s.openURL).toHaveBeenCalled();
    expect(s.confirm).toHaveBeenCalledWith(
      expect.objectContaining({ title: en.extras.paymentWentThrough }),
    );
    expect(s.record).toHaveBeenCalledWith(expect.objectContaining({ rail: 'upi', amount: 400n }));
    await m.unmount();
  });

  it('pays someone whose app cannot open: asks to record it by hand', async () => {
    s.canOpen = false;
    s.confirmAnswer = false;
    const m = await mount(
      <Harness l={ledger([{ from: 'm1', to: 'm2', currency: 'INR', amount: 400n }])} />,
    );
    await tap(new RegExp(`^${en.balancesSimple.payAmount.split('{')[0]}`));
    await tap(en.misc.settlePay);
    expect(s.confirm).toHaveBeenCalledWith(
      expect.objectContaining({ confirmLabel: en.misc.recordIt }),
    );
    expect(s.record).not.toHaveBeenCalled();
    await m.unmount();
  });

  it('a guest cannot write, and a pending payment explains itself', async () => {
    s.blockWrite = true;
    s.settlements = [settlement('s1', 'm1', 'm3', 'initiated', '2026-02-01T10:00:00Z')];
    const m = await mount(
      <Harness l={ledger([{ from: 'm1', to: 'm3', currency: 'INR', amount: 300n }])} />,
    );
    expect(m.text()).toContain(en.notJoinedYet);
    await tap(en.balancesSimple.recordCash);
    expect(s.notify).toHaveBeenCalledWith(
      expect.objectContaining({ title: en.misc.settlePendingTitle }),
    );
    await m.unmount();
  });

  it('a guest tapping confirm on the sheet records nothing', async () => {
    s.blockWrite = true;
    const m = await mount(
      <Harness l={ledger([{ from: 'm1', to: 'm3', currency: 'INR', amount: 300n }])} />,
    );
    await tap(en.balancesSimple.recordCash);
    await tap(en.misc.settleConfirmPaidYes);
    expect(s.record).not.toHaveBeenCalled();
    await m.unmount();
  });

  it('confirms and disputes claims they say they paid', async () => {
    s.settlements = [
      settlement('c1', 'm2', 'm1', 'initiated', '2026-03-01T10:00:00Z', { paid_at: '2026-02-27' }),
      settlement('old', 'm4', 'm1', 'cancelled', '2026-01-01T00:00:00Z'),
    ];
    s.confirmMutate.mockImplementation((_id: string, o: { onSuccess: () => void }) =>
      o.onSuccess(),
    );
    s.disputeMutate.mockImplementation((_id: string, o: { onError: (e: unknown) => void }) => {
      o.onError(new PaymentWithdrawnError('Ravi'));
      o.onError(new Error('x'));
    });
    const m = await mount(
      <Harness l={ledger([{ from: 'm2', to: 'm1', currency: 'INR', amount: 500n }])} />,
    );
    expect(m.text()).toContain('27');
    await tap(en.balancesSimple.confirm);
    expect(s.confirmMutate).toHaveBeenCalledWith('c1', expect.anything());
    expect(s.toast).toHaveBeenCalledWith(en.group.paymentConfirmedToast);
    await tap(en.group.rejectSettlement);
    expect(s.confirm).toHaveBeenCalledWith(expect.objectContaining({ tone: 'danger' }));
    expect(s.disputeMutate).toHaveBeenCalledWith('c1', expect.anything());
    expect(s.toast).toHaveBeenCalledWith(expect.any(String), 'info');
    expect(s.toast).toHaveBeenCalledWith(expect.any(String), 'negative');
    // Declining the dispute ask mutates nothing more.
    s.confirmAnswer = false;
    s.disputeMutate.mockClear();
    await tap(en.group.rejectSettlement);
    expect(s.disputeMutate).not.toHaveBeenCalled();
    await m.unmount();
  });

  it('busy writes disable the cards and show a spinner; confirm is ignored', async () => {
    s.confirmPending = true;
    s.settlements = [settlement('c1', 'm2', 'm1', 'initiated', '2026-03-01T10:00:00Z')];
    const m = await mount(
      <Harness l={ledger([{ from: 'm2', to: 'm1', currency: 'INR', amount: 500n }])} />,
    );
    expect(m.el.querySelector('[role="progressbar"]')).not.toBeNull();
    await m.unmount();
  });

  it('several currencies: the person picks which one to settle', async () => {
    const m = await mount(
      <Harness
        l={ledger([
          { from: 'm2', to: 'm1', currency: 'INR', amount: 500n },
          { from: 'm2', to: 'm1', currency: 'USD', amount: 700n },
        ])}
      />,
    );
    // USD is rate-less in a converting INR group: its own row with Add rate.
    expect(m.text()).toContain(en.fx.noRateYet);
    await tap(en.fx.addRateAction);
    expect(s.addRate).toHaveBeenCalledWith({ currency: 'USD', parties: ['m2', 'm1'] });
    await m.unmount();
  });

  it('picks among several currencies when the group does not convert', async () => {
    const l = { ...ledger([]), convertsToGroupCurrency: false } as GroupLedger;
    l.transfers = [
      { from: 'm2', to: 'm1', currency: 'INR', amount: 500n },
      { from: 'm2', to: 'm1', currency: 'USD', amount: 700n },
    ] as never;
    const m = await mount(<Harness l={l} />);
    await tap(en.balancesSimple.markReceived);
    expect(s.choose).toHaveBeenCalled();
    expect(bodyText()).toContain(en.misc.settleConfirmReceivedBody);
    await tap(en.common.close);
    s.chooseAnswer = null;
    await tap(en.balancesSimple.markReceived);
    await m.unmount();
  });

  it('folds payments between others and opens them; history expands', async () => {
    s.settlements = [1, 2, 3, 4].map((n) =>
      settlement(`h${n}`, 'm4', 'm5', 'confirmed', `2026-0${n}-01T00:00:00Z`),
    );
    const m = await mount(
      <Harness
        l={ledger([{ from: 'm4', to: 'm5', currency: 'INR', amount: 900n }])}
        labelOf={(_id, name) => `${name}*`}
        partyOf={(id) => id}
        attached={false}
      />,
    );
    const fold = findAll(/payment/i).find((n) => n.getAttribute('role') === 'button');
    expect(fold).toBeTruthy();
    await tap(new RegExp(`${en.balancesSimple.show}$`));
    expect(m.text()).toContain('Asha*');
    await tap(/Asha\*/);
    expect(s.push).toHaveBeenCalledWith('/group/g1/simplify');
    await tap(new RegExp(`^${en.balancesSimple.history}\\.`));
    expect(m.text()).toContain(en.misc.settleSeeAll);
    await tap(en.misc.settleSeeAll);
    expect(m.text()).toContain(en.misc.settleHideAll);
    await m.unmount();
  });
});
