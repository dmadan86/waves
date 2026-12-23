// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { activeStrings } from '@/i18n';
import { MoneyCalendar, dotColor } from '@/components/home/MoneyCalendar';

import { recurringOccurrenceId } from '@waves/core';

import { mount } from './covD-mount';

const st = vi.hoisted(() => ({
  sources: [] as unknown[],
  ledgerRules: [] as unknown[],
  txns: [] as unknown[],
  groupRules: [] as unknown[],
  post: vi.fn(async () => undefined),
  markGroup: vi.fn(async () => undefined),
  push: vi.fn(),
  toast: vi.fn(),
}));

vi.mock('@/data/useComingUp', () => ({
  personalSource: (r: { note: string }) => ({ title: r.note }),
  useComingUp: () => ({
    sources: st.sources,
    dc: 'USD',
    today: '2026-12-17',
    ledgerRules: st.ledgerRules,
    txns: st.txns,
    groupRules: st.groupRules,
  }),
}));
vi.mock('@waves/ui', async (load) => ({
  ...(await load<typeof import('@waves/ui')>()),
  Sheet: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock('@/data/personal', () => ({
  useUpsertPersonalRecord: () => ({ mutateAsync: vi.fn(async () => 'id') }),
}));
vi.mock('@/data/groupRecurring', () => ({ useMarkBillPaid: () => st.markGroup }));
vi.mock('@/data/postRecurring', () => ({ usePostRecurring: () => ({ post: st.post }) }));
vi.mock('@/lib/amountsHidden', () => ({ usePersonalAmountsHidden: () => ({ hidden: false }) }));
vi.mock('@/lib/navigation', () => ({ router: { push: (p: unknown) => st.push(p) } }));
vi.mock('@/lib/toast', () => ({ useToast: () => ({ show: st.toast }) }));
vi.mock('@/lib/clearance', () => ({ useBottomClearance: () => 0 }));

const c = activeStrings().comingUp;

const src = (id: string, over: Record<string, unknown> = {}) => ({
  id,
  title: `Item ${id}`,
  sub: `Monthly · sub ${id}`,
  kind: 'bill',
  amount: 5000n,
  currency: 'USD',
  cadence: 'monthly',
  interval: 1,
  secondDay: null,
  anchorDate: '2026-12-17',
  nextDate: '2026-12-17',
  endDate: null,
  autoPay: false,
  income: false,
  reserved: false,
  href: `/src/${id}`,
  ...over,
});

beforeEach(() => {
  st.sources = [];
  st.ledgerRules = [];
  st.txns = [];
  st.groupRules = [];
  for (const f of [st.post, st.markGroup, st.push, st.toast]) f.mockClear();
});

describe('MoneyCalendar', () => {
  it('empty month: nothing this month; add a due date', async () => {
    const m = await mount(<MoneyCalendar />);
    expect(m.text()).toContain(c.nothingThisMonth);
    await m.press(c.addDueDate);
    expect(st.push).toHaveBeenCalled();
    await m.unmount();
  });

  it('a day of items: actions, filters, next up, months', async () => {
    st.sources = [
      src('loan', { kind: 'loan' }),
      src('renew', { kind: 'renewal', amount: 0n }),
      src('auto', { autoPay: true }),
      src('pay', { title: 'Rent' }),
      src('inc', { kind: 'income', income: true }),
      src('old', { nextDate: '2026-11-20', anchorDate: '2026-11-20' }),
      src('later', { nextDate: '2026-12-24', anchorDate: '2026-12-24' }),
    ];
    st.ledgerRules = [{ id: 'loan' }];
    const m = await mount(<MoneyCalendar />);
    const t = m.text();
    expect(t).toContain('Item loan');
    expect(t).toContain(c.dueToday);
    expect(t).toContain(c.tagOverdue);
    // mark a ledger loan paid
    await m.press(`${c.actMarkPaid}, Item loan`);
    expect(st.post).toHaveBeenCalledWith({ id: 'loan' }, '2026-12-17');
    // an auto-pay bill with no rule opens its source
    await m.press(`${c.actMarkPaid}, Item auto`);
    expect(st.push).toHaveBeenLastCalledWith('/src/auto');
    await m.press(`${c.actRenew}, Item renew`);
    expect(st.push).toHaveBeenLastCalledWith('/src/renew');
    await m.press(/^Rent, /);
    expect(st.push).toHaveBeenLastCalledWith('/src/pay');
    // filters
    await m.press(new RegExp(`^${c.filterLoans}`));
    expect(m.text()).not.toContain('Rent');
    await m.press(new RegExp(`^${c.filterIncome}`));
    await m.press(new RegExp(`^${c.filterAll}`));
    // pick another day
    await m.press(/^24, /);
    expect(m.text()).toContain('Item later');
    // next up jumps back
    await m.press(new RegExp(`^${c.nextUp}`));
    // months
    await m.press(activeStrings().personal.nextMonth);
    await m.press(activeStrings().personal.prevMonth);
    await m.unmount();
  });

  it('personal bills: paid count, a card per bill, Mark paid from the card', async () => {
    const rule = (id: string, nextDate: string, anchorDate: string) => ({
      id,
      txnKind: 'expense',
      amount: 5000n,
      currency: 'USD',
      category: null,
      note: id,
      cadence: 'monthly',
      interval: 1,
      secondDay: null,
      anchorDate,
      nextDate,
      endDate: null,
      autoPost: false,
      active: true,
    });
    // Power was paid on the 5th (next is January); water is still due on the 20th.
    st.ledgerRules = [
      rule('Power', '2027-01-05', '2026-12-05'),
      rule('Water', '2026-12-20', '2026-12-20'),
    ];
    st.txns = [
      { id: recurringOccurrenceId('Power', '2026-12-05'), amount: 4900n, currency: 'USD' },
    ];
    const m = await mount(<MoneyCalendar />);
    const b = activeStrings().bills;
    expect(m.text()).toContain(b.summary.replace('{paid}', '1').replace('{total}', '2'));
    expect(m.text()).toContain(b.listTitle);
    await m.press(/^Water, /);
    expect(m.text()).toContain(b.addPayLink);
    await m.press(activeStrings().personalHome.markPaid);
    expect(st.post).toHaveBeenCalledWith(expect.objectContaining({ id: 'Water' }), '2026-12-20');
    await m.unmount();
  });

  it('group rules mark paid in the group; a failure toasts', async () => {
    st.sources = [src('gl', { kind: 'loan' }), src('pl', { kind: 'loan' })];
    st.groupRules = [{ id: 'gl' }];
    st.ledgerRules = [{ id: 'pl' }];
    st.markGroup.mockRejectedValueOnce(new Error('x'));
    const m = await mount(<MoneyCalendar groupId="g1" ledgerGroupId="g1" />);
    await m.press(`${c.actMarkPaid}, Item gl`);
    expect(st.markGroup).toHaveBeenCalledWith({ id: 'gl' }, '2026-12-17');
    expect(st.toast).toHaveBeenCalledWith(activeStrings().couldNotSave, 'negative');
    // in a group a ledger rule is not posted: it opens
    await m.press(`${c.actMarkPaid}, Item pl`);
    expect(st.post).not.toHaveBeenCalled();
    expect(st.push).toHaveBeenLastCalledWith('/src/pl');
    await m.unmount();
  });

  it('dot colours by kind', () => {
    const theme = {
      color: { warning: 'w', brand: 'b', positive: 'p', negative: 'n' },
    } as never;
    expect(dotColor(theme, 'loan')).toBe('w');
    expect(dotColor(theme, 'renewal')).toBe('b');
    expect(dotColor(theme, 'income')).toBe('p');
    expect(dotColor(theme, 'rent')).toBe('p');
    expect(dotColor(theme, 'bill')).toBe('n');
  });
});
