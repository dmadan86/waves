// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { activeStrings, fill } from '@/i18n';
import { BigBills } from '@/components/home/BigBills';
import {
  ComingUpHome,
  DueRow,
  tagColor,
  addBillRoute,
  bigBillsRoute,
  calendarRoute,
} from '@/components/home/ComingUpHome';

import { mount } from './covD-mount';
import { text } from './render';

const st = vi.hoisted(() => ({
  sources: [] as unknown[],
  fund: 0n,
  fundRules: new Set<string>(),
  hidden: false,
  push: vi.fn(),
  toast: vi.fn(),
  upsert: vi.fn(async () => undefined),
}));

vi.mock('@/data/useComingUp', () => ({
  useComingUp: () => ({
    sources: st.sources,
    dc: 'USD',
    today: '2026-12-21',
    fund: st.fund,
    fundRules: st.fundRules,
  }),
}));
vi.mock('@/data/personalWealth', () => ({ useRentalStore: () => ({ upsert: st.upsert }) }));
vi.mock('@/lib/amountsHidden', () => ({
  usePersonalAmountsHidden: () => ({ hidden: st.hidden }),
}));
vi.mock('@/lib/navigation', () => ({ router: { push: (p: unknown) => st.push(p) } }));
vi.mock('@/lib/toast', () => ({ useToast: () => ({ show: st.toast }) }));
vi.mock('@/lib/clearance', () => ({ useBottomClearance: () => 0 }));

const c = activeStrings().comingUp;

const src = (id: string, over: Record<string, unknown> = {}) => ({
  id,
  title: `Bill ${id}`,
  sub: `sub ${id}`,
  kind: 'bill',
  amount: 5000n,
  currency: 'USD',
  cadence: 'monthly',
  interval: 1,
  secondDay: null,
  anchorDate: '2026-12-21',
  nextDate: '2026-12-21',
  endDate: null,
  autoPay: false,
  income: false,
  reserved: false,
  href: `/personal/source/${id}`,
  ...over,
});

const month = { label: 'Dec', income: '$10', spent: '$5', left: '-$1', leftNegative: true };

beforeEach(() => {
  st.sources = [];
  st.fund = 0n;
  st.fundRules = new Set();
  st.hidden = false;
  st.push.mockClear();
  st.toast.mockClear();
  st.upsert.mockReset();
});

describe('routes', () => {
  it('build space and personal paths', () => {
    expect(calendarRoute('g')).toBe('/group/g/calendar');
    expect(calendarRoute()).toBe('/personal/calendar');
    expect(bigBillsRoute('g')).toBe('/group/g/bigbills');
    expect(bigBillsRoute()).toBe('/personal/bigbills');
    expect(addBillRoute('g')).toBe('/group/g/add-bills');
    expect(addBillRoute()).toEqual({
      pathname: '/personal/entry',
      params: { repeats: '1', addRecurring: '1' },
    });
  });
});

describe('ComingUpHome', () => {
  it('empty: no big bills card, month cells, tiles press', async () => {
    const onPress = vi.fn();
    const m = await mount(
      <ComingUpHome
        tiles={[{ key: 'a', icon: 'add', label: 'Add a bill', onPress }]}
        month={month}
      />,
    );
    expect(m.text()).toContain(c.bigEmptyHelp);
    expect(m.text()).toContain(c.thisMonth);
    expect(m.text()).toContain('-$1');
    await m.press('Add a bill');
    expect(onPress).toHaveBeenCalled();
    await m.unmount();
  });

  it('with bills: next rows, big bills card, presses', async () => {
    st.sources = [
      src('rent', { amount: 100000n }),
      src('ins', { cadence: 'yearly', amount: 600000n, nextDate: '2027-01-10' }),
      src('pay', { income: true }),
    ];
    st.fund = 1n;
    const m = await mount(<ComingUpHome groupId="g1" tiles={[]} month={month} />);
    const t = m.text();
    expect(t).toContain('Bill rent');
    expect(t).toContain(c.bigTitle);
    expect(t).toContain(c.behind);
    await m.press(c.bigTitle);
    expect(st.push).toHaveBeenCalledWith('/group/g1/bigbills');
    await m.press('Bill rent');
    expect(st.push).toHaveBeenCalledWith('/personal/source/rent');
    await m.unmount();
  });

  it('on track when the fund covers what is near', async () => {
    st.sources = [src('ins', { cadence: 'yearly', amount: 600000n, nextDate: '2027-01-10' })];
    st.fund = 10_000_000n;
    st.hidden = true;
    const m = await mount(<ComingUpHome tiles={[]} month={{ ...month, leftNegative: false }} />);
    expect(m.text()).toContain(c.onTrack);
    expect(m.text()).toContain('••••');
    await m.unmount();
  });
});

describe('BigBills', () => {
  it('empty: add and example presets, personal and space', async () => {
    const m = await mount(<BigBills />);
    expect(m.text()).toContain(c.nothingBig);
    await m.press(c.addBigBill);
    expect(st.push).toHaveBeenLastCalledWith({
      pathname: '/personal/entry',
      params: { repeats: '1', addRecurring: '1', bigBill: '1', note: '' },
    });
    await m.press(c.exInsurance);
    expect(st.push).toHaveBeenLastCalledWith(
      expect.objectContaining({ params: expect.objectContaining({ note: c.exInsurance }) }),
    );
    await m.unmount();

    const g = await mount(<BigBills groupId="g1" ledgerGroupId="g1" />);
    await g.press(c.exSchool);
    expect(st.push).toHaveBeenLastCalledWith({
      pathname: '/group/[id]/add-bills',
      params: { id: 'g1', preset: 'childcare_school' },
    });
    await g.press(c.exTax);
    expect(st.push).toHaveBeenLastCalledWith('/group/g1/add-bills');
    await g.unmount();
  });

  it('with big bills: totals, months, rows and start saving', async () => {
    st.sources = [
      src('ins', { cadence: 'yearly', amount: 600000n, nextDate: '2027-01-10' }),
      src('tax', { cadence: 'monthly', interval: 6, amount: 120000n, nextDate: '2027-03-01' }),
    ];
    const m = await mount(<BigBills />);
    expect(m.text()).toContain('Bill ins');
    expect(m.text()).toContain(c.byMonth);
    await m.press(c.startSaving);
    expect(st.upsert).toHaveBeenCalledWith(expect.any(String), 'recurring', expect.anything());
    await m.unmount();
  });

  it('a failed save toasts', async () => {
    st.sources = [src('ins', { cadence: 'yearly', amount: 600000n, nextDate: '2027-01-10' })];
    st.upsert.mockRejectedValueOnce(new Error('x'));
    const m = await mount(<BigBills />);
    await m.press(c.startSaving);
    expect(st.toast).toHaveBeenCalledWith(activeStrings().couldNotSave, 'negative');
    await m.unmount();
  });

  it('already saving: links to the rule', async () => {
    st.sources = [src('ins', { cadence: 'yearly', amount: 600000n, nextDate: '2027-01-10' })];
    st.fundRules = new Set(['rule1']);
    st.fund = 1000n;
    const m = await mount(<BigBills />);
    expect(m.text()).toContain(fill(c.setAsideSoFar, { amount: '$10', pct: 0 }).slice(0, 4));
    await m.press(c.savingOn);
    expect(st.push).toHaveBeenLastCalledWith('/personal/source/rule1');
    await m.unmount();
  });
});

describe('DueRow', () => {
  const item = (over: Record<string, unknown>) =>
    ({
      key: 'k',
      sourceId: 's',
      kind: 'bill',
      title: 'Power',
      sub: 'Monthly',
      date: '2026-12-25',
      amount: 4200n,
      currency: 'USD',
      income: false,
      autoPay: false,
      inDays: 4,
      href: '/x',
      ...over,
    }) as never;
  const fmt = (n: bigint) => `$${n}`;

  it('tags each kind of due row', () => {
    expect(text(<DueRow item={item({ inDays: -2 })} fmt={fmt} first />)).toContain(c.tagOverdue);
    expect(text(<DueRow item={item({ autoPay: true })} fmt={fmt} first />)).toContain(c.tagAuto);
    expect(text(<DueRow item={item({ covered: true })} fmt={fmt} first={false} />)).toContain(
      c.tagSetAside,
    );
    expect(text(<DueRow item={item({ kind: 'renewal' })} fmt={fmt} first />)).toContain(c.tagRenew);
    expect(text(<DueRow item={item({ inDays: 0 })} fmt={fmt} first />)).toContain(c.tagToday);
    const inc = text(<DueRow item={item({ income: true })} fmt={fmt} first />);
    expect(inc).toContain('+$4200');
    expect(inc).toContain('4');
    expect(text(<DueRow item={item({ amount: 0n })} fmt={fmt} first />)).not.toContain('$0');
  });

  it('colours tags', () => {
    const theme = {
      color: {
        negative: 'n',
        positive: 'p',
        brand: 'b',
        warning: 'w',
        textMuted: 'm',
      },
    } as never;
    expect(tagColor(theme, 'overdue')).toBe('n');
    expect(tagColor(theme, 'setAside')).toBe('p');
    expect(tagColor(theme, 'renew')).toBe('b');
    expect(tagColor(theme, 'inDays')).toBe('w');
    expect(tagColor(theme, 'auto')).toBe('m');
  });
});
