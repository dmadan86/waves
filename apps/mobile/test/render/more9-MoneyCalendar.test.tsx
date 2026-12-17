import { describe, expect, it, vi } from 'vitest';
import { actionFor, dotColor, MoneyCalendar } from '@/components/home/MoneyCalendar';
import type { DueItem } from '@/lib/moneyCalendar';
import { html } from './render';
vi.mock('@/data/useComingUp', () => ({
  useComingUp: () => ({
    sources: [],
    dc: 'USD',
    today: '2026-12-17',
    ledgerRules: [],
    groupRules: [],
  }),
}));
vi.mock('@/data/groupRecurring', () => ({ useMarkBillPaid: () => vi.fn() }));
vi.mock('@/data/postRecurring', () => ({ usePostRecurring: () => ({ post: vi.fn() }) }));
vi.mock('@/lib/clearance', () => ({ useBottomClearance: () => 0 }));
vi.mock('@/lib/toast', () => ({ useToast: () => ({ show: vi.fn() }) }));
vi.mock('@/components/home/ComingUpHome', () => ({
  useDueMoney: () => () => '$0',
  useTagText: () => () => '',
  tagColor: () => 'gray',
  addBillRoute: vi.fn(),
}));

const item = (patch: Partial<DueItem> = {}): DueItem => ({
  key: 'r1',
  sourceId: 's1',
  kind: 'bill',
  title: 'Power',
  sub: 'Home',
  date: '2026-12-17',
  amount: 2500n,
  currency: 'USD',
  income: false,
  autoPay: false,
  inDays: 0,
  href: '/bill',
  ...patch,
});

describe('MoneyCalendar populated helpers', () => {
  it('selects actions for bills, income, renewals, and autopay', () => {
    expect(actionFor(item())).toBe('pay');
    expect(actionFor(item({ income: true }))).toBe('remind');
    expect(actionFor(item({ kind: 'renewal' }))).toBe('renew');
    expect(actionFor(item({ autoPay: true }))).toBe('markPaid');
  });
  it('assigns a dot color for each due kind', () => {
    const theme = {
      color: { positive: 'green', warning: 'amber', negative: 'red', brand: 'blue' },
    } as never;
    expect(dotColor(theme, 'loan')).toBe('amber');
    expect(dotColor(theme, 'income')).toBe('green');
    expect(dotColor(theme, 'renewal')).toBe('blue');
    expect(dotColor(theme, 'bill')).toBe('red');
  });
  it('draws the month grid, filters, and empty selected-day state', () => {
    const out = html(<MoneyCalendar groupId="g1" ledgerGroupId="g1" currency="USD" />);
    expect(out).toContain('December');
    expect(out).toMatch(/Bill|Loan|Renewal|Income/i);
  });
});
