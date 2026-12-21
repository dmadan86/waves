// @vitest-environment happy-dom
import { createElement as ce, type ComponentProps } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { InlineSheetHost } from '@/components/assistant/inline/InlineSheetHost';
import { FormerCouples, NewPhoneNotice } from '@/components/couple/CoupleRentalsExtras';
import { DemoGateHost } from '@/components/demo/DemoGateHost';
import { DateField } from '@/components/goals/DateField';
import { KidsRow } from '@/components/household/KidsRow';
import { RemindersRow } from '@/components/household/RemindersRow';
import { RentalsRow } from '@/components/household/RentalsRow';
import { VehiclesRow } from '@/components/household/VehiclesRow';
import { PlannedCard } from '@/components/plan/PlannedCard';

import { flush, mount } from './covD-mount';

const h = vi.hoisted(() => ({
  push: vi.fn(),
  notices: [] as unknown[],
  former: [] as unknown[],
  dismiss: vi.fn(async () => undefined),
  kids: [] as unknown[],
  vehicles: [] as unknown[],
  remindersOn: true,
  gate: null as null | (() => void),
  confirm: vi.fn(async () => true),
  androidOpen: vi.fn(),
}));
vi.mock('@/lib/navigation', () => ({ router: { push: (...a: unknown[]) => h.push(...a) } }));
vi.mock('@/e2ee/runtime', () => ({
  useNewPhoneNotices: () => h.notices,
  useFormerCouples: () => h.former,
  dismissPhoneNotice: (...a: unknown[]) => h.dismiss(...(a as [])),
}));
vi.mock('@/data/hooks', () => ({
  useGroup: () => ({
    members: {
      data: [
        { id: 'm1', profile: { display_name: 'Ravi' } },
        { id: 'm2', profile: null, ghost_name: 'Gita' },
      ],
    },
  }),
}));
vi.mock('@/data/kids', () => ({ useKids: () => h.kids }));
vi.mock('@/data/vehicles', () => ({ usePersonalVehicles: () => ({ vehicles: h.vehicles }) }));
vi.mock('@/lib/familyReminders/enabled', () => ({
  useFamilyRemindersEnabled: () => h.remindersOn,
}));
vi.mock('@/demo/gateStore', () => ({
  subscribeDemoGate: (fn: () => void) => {
    h.gate = fn;
    return () => {
      h.gate = null;
    };
  },
}));
vi.mock('@/lib/dialog', () => ({ useDialog: () => ({ confirm: h.confirm }) }));
vi.mock('@/components/standard/DatePicker', () => ({
  default: ({ onChange }: { onChange: (e: unknown, d?: Date) => void }) =>
    ce('button', {
      'aria-label': 'ios-picker',
      onClick: () => onChange({}, new Date('2027-02-03T12:00:00')),
    }),
  DateTimePickerAndroid: {
    open: (o: { onChange: (e: { type: string }, d?: Date) => void }) => {
      h.androidOpen();
      o.onChange({ type: 'set' }, new Date('2027-02-03T12:00:00'));
      o.onChange({ type: 'dismissed' });
    },
  },
}));
vi.mock('@/components/assistant/inline/InlineItemizeSheet', () => ({
  InlineItemizeSheet: (p: { onConfirm: (c: unknown) => void }) =>
    ce('button', { 'aria-label': 'itemize-ok', onClick: () => p.onConfirm({ a: 1 }) }),
}));
vi.mock('@/components/assistant/inline/InlinePeopleSheet', () => ({
  InlinePeopleSheet: (p: { title: string; onConfirm: (g: string, ids: string[]) => void }) =>
    ce(
      'button',
      { 'aria-label': `people:${p.title}`, onClick: () => p.onConfirm('g2', ['m1']) },
      p.title,
    ),
}));

describe('F5 misc', () => {
  it('NewPhoneNotice and FormerCouples', async () => {
    const e = await mount(
      <>
        <NewPhoneNotice />
        <FormerCouples />
      </>,
    );
    expect(e.text()).toBe('');
    await e.unmount();
    h.notices = [
      { deviceId: 'd1', memberId: 'm1', removed: false },
      { deviceId: 'd2', memberId: 'm2', removed: true },
      { deviceId: 'd3', memberId: 'zz', removed: false },
    ];
    h.former = [{ groupId: 'c1', name: 'Sam' }];
    const m = await mount(
      <>
        <NewPhoneNotice groupId="g1" />
        <FormerCouples />
      </>,
    );
    expect(m.text()).toContain('Ravi');
    expect(m.text()).toContain('Gita');
    expect(m.text()).toContain('Sam');
    const dismiss = m.el.querySelectorAll('[aria-label]');
    (dismiss[0] as HTMLElement).click();
    expect(h.dismiss).toHaveBeenCalledWith('d1');
    await m.press(/Sam/);
    expect(h.push).toHaveBeenCalledWith({ pathname: '/rentals', params: { space: 'c1' } });
    await m.unmount();
  });

  it('household rows route into their screens', async () => {
    for (const setup of [
      () => {
        h.kids = [];
        h.vehicles = [];
      },
      () => {
        h.kids = [{}, {}];
        h.vehicles = [{ status: 'active' }, { status: 'sold' }];
      },
    ]) {
      setup();
      const m = await mount(
        <>
          <KidsRow groupId="g1" />
          <VehiclesRow groupId="g1" />
          <RentalsRow groupId="g1" count={0} amountText="$0" />
          <RentalsRow groupId="g1" count={2} amountText="$900" />
          <RemindersRow groupId="g1" />
        </>,
      );
      for (const b of Array.from(m.el.querySelectorAll('[role="button"]')) as HTMLElement[])
        b.click();
      await m.unmount();
    }
    expect(h.push).toHaveBeenCalledWith({ pathname: '/kids', params: { space: 'g1' } });
    expect(h.push).toHaveBeenCalledWith({ pathname: '/vehicles', params: { space: 'g1' } });
    expect(h.push).toHaveBeenCalledWith({ pathname: '/reminders', params: { space: 'g1' } });
    h.remindersOn = false;
    const off = await mount(<RemindersRow groupId="g1" />);
    expect(off.text()).toBe('');
    await off.unmount();
  });

  it('DemoGateHost asks and opens a new group only on yes', async () => {
    const m = await mount(<DemoGateHost />);
    expect(h.gate).not.toBeNull();
    h.gate!();
    await flush(2);
    expect(h.push).toHaveBeenCalledWith('/new-group');
    h.push.mockClear();
    h.confirm.mockResolvedValueOnce(false);
    h.gate!();
    await flush(2);
    expect(h.push).not.toHaveBeenCalled();
    await m.unmount();
    expect(h.gate).toBeNull();
  });

  it('DateField opens the picker and reports the day', async () => {
    const onChange = vi.fn();
    const m = await mount(
      <DateField text="Due" value={null} label="Pick due" onChange={onChange} />,
    );
    const target = m.byLabel('Pick due') ?? m.byLabel('ios-picker');
    target!.click();
    expect(onChange).toHaveBeenCalledWith('2027-02-03');
    await m.unmount();
  });

  it('PlannedCard: slices, add income tile, negative left', async () => {
    const item = (category: string | null, amount: bigint, income = false) =>
      ({
        rule: { category, currency: 'USD' },
        date: '2026-12-01',
        status: 'due',
        amount,
        income,
      }) as never;
    const onAddIncome = vi.fn();
    const m = await mount(
      <PlannedCard
        items={[
          item('food', 3000n),
          item('rent', 9000n),
          item(null, 100n),
          item('a', 1n),
          item('b', 1n),
          item('c', 1n),
        ]}
        moneyText={(n) => `$${n}`}
        onAddIncome={onAddIncome}
      />,
    );
    expect(m.text()).toContain('%');
    (m.el.querySelector('[role="button"]') as HTMLElement).click();
    expect(onAddIncome).toHaveBeenCalled();
    await m.unmount();
    const n = await mount(
      <PlannedCard
        items={[item('food', 3000n), item(null, 1000n, true)]}
        moneyText={(x) => `$${x}`}
      />,
    );
    expect(n.text()).toContain('$2000');
    await n.unmount();
    const z = await mount(
      <PlannedCard items={[item(null, 5000n, true)]} moneyText={(x) => `$${x}`} />,
    );
    expect(z.text()).toContain('$5000');
    await z.unmount();
  });

  it('InlineSheetHost routes each request kind', async () => {
    const onMove = vi.fn();
    const onAttendance = vi.fn();
    const onItemize = vi.fn();
    const base = {
      saved: { groupId: 'g1', amount: 100n, currency: 'USD', participants: ['m1'] },
      local: { groups: [], members: [] },
      amountLabel: '$1',
      busy: false,
      error: null,
      onMove,
      onAttendance,
      onItemize,
      onClose: vi.fn(),
    } as never as Record<string, unknown>;
    const n = await mount(
      <InlineSheetHost
        {...(base as unknown as ComponentProps<typeof InlineSheetHost>)}
        request={null}
      />,
    );
    expect(n.text()).toBe('');
    await n.unmount();
    for (const request of [
      { kind: 'itemize', draft: {}, receiptId: 'r1', seed: 's', from: null },
      { kind: 'attendance', from: null },
      { kind: 'trip', groupId: 'g1', from: null },
      { kind: 'group', groupId: 'g1', from: null },
      { kind: 'split', groupId: 'g1', memberIds: ['m1'], from: null },
    ]) {
      const m = await mount(
        <InlineSheetHost
          {...(base as unknown as ComponentProps<typeof InlineSheetHost>)}
          request={request as never}
        />,
      );
      (m.el.querySelector('button') as HTMLElement).click();
      await m.unmount();
    }
    expect(onItemize).toHaveBeenCalled();
    expect(onAttendance).toHaveBeenCalled();
    expect(onMove).toHaveBeenCalledTimes(3);
  });
});
