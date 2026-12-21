// @vitest-environment happy-dom
import { createElement } from 'react';
import { Text } from 'react-native';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { CategoryRows } from '@/components/personal/CategoryRows';
import { CurrencyPickField } from '@/components/personal/CurrencyPickField';
import { MarkPaidButton } from '@/components/personal/MarkPaidButton';
import { PeriodBars } from '@/components/personal/PeriodBars';
import { PersonalTabScreen } from '@/components/personal/PersonalTabScreen';
import { filterCount, TxnFilterSheet } from '@/components/personal/TxnFilterSheet';
import { TxnRow } from '@/components/personal/TxnRow';
import { MoneyBox, YesNoPills } from '@/components/wealth/FormParts';
import { activeStrings } from '@/i18n';

import { flush, mountB, skipTapGates } from './covD-F3-util';

const h = vi.hoisted(() => ({
  post: vi.fn(async (..._a: unknown[]) => undefined),
  toast: vi.fn(),
}));
vi.mock('@/data/postRecurring', () => ({
  usePostRecurring: () => ({ post: h.post, isPending: false }),
}));
vi.mock('@/lib/toast', () => ({ useToast: () => ({ show: h.toast }) }));
vi.mock('@/components/Category', async () => {
  const rn = await import('react-native');
  return {
    CategoryBadge: () => null,
    CategoryPicker: ({ onChange }: { onChange: (k: string) => void }) =>
      createElement(rn.Pressable, {
        accessibilityRole: 'button',
        accessibilityLabel: 'pick-travel',
        onPress: () => onChange('travel'),
      }),
  };
});
vi.mock('@/components/expense/CurrencySheet', async () => {
  const rn = await import('react-native');
  return {
    CurrencySheet: ({ onPick, onClose }: { onPick: (c: string) => void; onClose: () => void }) =>
      createElement(
        rn.View,
        null,
        createElement(rn.Pressable, {
          accessibilityRole: 'button',
          accessibilityLabel: 'pick-usd',
          onPress: () => onPick('USD'),
        }),
        createElement(rn.Pressable, {
          accessibilityRole: 'button',
          accessibilityLabel: 'close-cur',
          onPress: onClose,
        }),
      ),
  };
});
vi.mock('@/components/personal/PersonalTabHeader', () => ({
  usePersonalDashboardHeader: ({ subtitle }: { subtitle: string }) => ({
    header: () => createElement(Text, null, `header:${subtitle}`),
    overlays: createElement(Text, null, 'head-overlay'),
  }),
}));
vi.mock('@/components/dashboard/DashboardScreen', async () => {
  const react = await import('react');
  return {
    DashboardScreen: ({ header, card, overlays, children }: Record<string, never>) =>
      react.createElement(
        react.Fragment,
        null,
        (header as (i: string, s: boolean) => unknown)('#000', true) as never,
        (card as (r: unknown) => unknown)({ current: null }) as never,
        overlays,
        children,
      ),
  };
});

const t = activeStrings();
const f = t.personalTools.filters;

beforeEach(() => {
  vi.restoreAllMocks();
  skipTapGates();
  h.post.mockReset();
  h.toast.mockReset();
});

const rule = (txnKind: string) => ({
  id: 'r1',
  txnKind,
  amount: 1000n,
  currency: 'INR',
  category: null,
  note: 'Phone',
  cadence: 'monthly',
  interval: 1,
  secondDay: null,
  anchorDate: '2026-05-10',
  nextDate: '2026-06-10',
  endDate: null,
  autoPost: false,
  active: true,
});

describe('MarkPaidButton', () => {
  it('posts, toasts the next date, and reports a failure', async () => {
    const posted = vi.fn();
    h.post.mockResolvedValueOnce(undefined);
    const m = await mountB(
      <MarkPaidButton
        rule={rule('expense') as never}
        date="2026-06-10"
        today="2026-06-11"
        onPosted={posted}
      />,
    );
    await m.press(t.personalHome.markPaid);
    await flush(2);
    expect(posted).toHaveBeenCalled();
    expect(h.toast).toHaveBeenCalledTimes(1);
    h.post.mockRejectedValueOnce(new Error('x'));
    await m.press(t.personalHome.markPaid);
    await flush(2);
    expect(h.toast).toHaveBeenLastCalledWith(expect.any(String), 'negative');
    await m.rerender(
      <MarkPaidButton
        compact
        rule={rule('income') as never}
        date="2026-06-10"
        today="2026-06-11"
      />,
    );
    expect(m.text()).toContain(t.personal.postNow);
    await m.unmount();
  });
});

describe('small rows', () => {
  it('PeriodBars press a past day, TxnRow and CategoryRows render', async () => {
    const press = vi.fn();
    const row = vi.fn();
    const m = await mountB(
      <>
        <PeriodBars
          onPress={press}
          bars={[
            {
              date: '2026-06-15',
              letter: 'M',
              spent: 0n,
              future: false,
              today: false,
              label: 'Mon',
            },
            {
              date: '2026-06-16',
              letter: 'T',
              spent: 500n,
              future: false,
              today: true,
              label: 'Tue',
            },
            {
              date: '2026-06-17',
              letter: 'W',
              spent: 0n,
              future: true,
              today: false,
              label: 'Wed',
            },
          ]}
        />
        <TxnRow
          category="food"
          title="Lunch"
          amount={-500n}
          currency="INR"
          caption="today"
          overdue
        />
        <TxnRow
          category={null}
          title="Pay"
          amount={500n}
          currency="INR"
          income
          paused
          selected={false}
          action={<Text>act</Text>}
        />
        <CategoryRows
          rows={
            [
              { category: 'food', spent: 900n, share: 0.6 },
              { category: null, spent: 100n, share: 0.004 },
            ] as never
          }
          locale="en"
          labelFor={(c) => c ?? 'none'}
          amountFor={(s) => `₹${s}`}
          onPressRow={row}
        />
      </>,
    );
    await m.press('Tue');
    expect(press).toHaveBeenCalledWith('2026-06-16');
    expect(m.text()).toContain('60%');
    expect(m.find(/^Lunch, −/)).toBeTruthy();
    await m.press('none');
    expect(row).toHaveBeenCalledWith(null);
    await m.unmount();
  });
});

describe('TxnFilterSheet', () => {
  it('counts filters and edits each one', async () => {
    const value = {
      category: null,
      method: 'upi',
      minMajor: '',
      maxMajor: '',
      reimbursable: false,
      hasReceipt: false,
    };
    expect(filterCount(value)).toBe(1);
    expect(
      filterCount({ ...value, category: 'x', minMajor: '1', reimbursable: true, hasReceipt: true }),
    ).toBe(5);
    const change = vi.fn();
    const clear = vi.fn();
    const close = vi.fn();
    const m = await mountB(
      <TxnFilterSheet
        visible
        value={value}
        onChange={change}
        onClose={close}
        onClear={clear}
        methods={['upi', 'card']}
        methodLabel={(id) => id.toUpperCase()}
      />,
    );
    await m.press('pick-travel');
    expect(change).toHaveBeenCalledWith({ category: 'travel' });
    await m.press('UPI');
    expect(change).toHaveBeenCalledWith({ method: null });
    await m.press('CARD');
    expect(change).toHaveBeenCalledWith({ method: 'card' });
    await m.type(f.min, '12a');
    await m.type(f.max, '99');
    expect(change).toHaveBeenCalledWith(expect.objectContaining({ maxMajor: '99' }));
    for (const sw of document.querySelectorAll<HTMLElement>(
      'input[type="checkbox"], [role="switch"]',
    ))
      sw.click();
    await flush(2);
    await m.press(t.personal.clearFilters);
    await m.press(t.common.done);
    expect(clear).toHaveBeenCalled();
    expect(close).toHaveBeenCalled();
    await m.unmount();
  });
});

describe('CurrencyPickField, FormParts, PersonalTabScreen', () => {
  it('opens the currency sheet and picks', async () => {
    const pick = vi.fn();
    const m = await mountB(<CurrencyPickField value="INR" onPick={pick} />);
    await m.press(new RegExp('INR'));
    await m.press('pick-usd');
    expect(pick).toHaveBeenCalledWith('USD');
    await m.unmount();
  });

  it('MoneyBox edits, YesNoPills picks', async () => {
    const money = vi.fn();
    const yes = vi.fn();
    const m = await mountB(
      <>
        <MoneyBox currency="INR" value={0n} onChange={money} />
        <YesNoPills
          value="no"
          onChange={yes}
          options={[
            { value: 'yes', label: 'Yes' },
            { value: 'no', label: 'No' },
          ]}
        />
      </>,
    );
    await m.type(0, '5');
    expect(money).toHaveBeenCalled();
    await m.press('Yes');
    expect(yes).toHaveBeenCalledWith('yes');
    await m.unmount();
  });

  it('PersonalTabScreen wires the header, card and children', async () => {
    const m = await mountB(
      <PersonalTabScreen
        title="Loans"
        icon="cash-outline"
        card={() => <Text>the-card</Text>}
        overlays={<Text>extra</Text>}
      >
        <Text>kids</Text>
      </PersonalTabScreen>,
    );
    expect(m.text()).toContain('header:Loans');
    expect(m.text()).toContain('the-card');
    expect(m.text()).toContain('kids');
    expect(m.text()).toContain('head-overlay');
    await m.unmount();
  });
});
