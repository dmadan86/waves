// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { activeStrings, fill } from '@/i18n';
import { BigBills } from '@/components/home/BigBills';
import { addBillRoute, tagColor } from '@/components/home/ComingUpHome';

import { mount } from './covD-mount';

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
    expect(addBillRoute('g')).toBe('/group/g/add-bills');
    expect(addBillRoute()).toEqual({
      pathname: '/personal/entry',
      params: { repeats: '1', addRecurring: '1' },
    });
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

describe('tagColor', () => {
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
