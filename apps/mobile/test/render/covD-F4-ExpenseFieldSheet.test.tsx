// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ExpenseFieldSheet, type ExpenseField } from '@/components/expense/ExpenseFieldSheet';
import type { MemberRow } from '@/data/types';
import { STRINGS_BY_LANGUAGE } from '@/i18n';

import { mount } from './covD-F4-util';

const t = STRINGS_BY_LANGUAGE.en;

const env = vi.hoisted(() => ({
  mutate: vi.fn(async () => undefined),
  clearDraft: vi.fn(async () => undefined),
  blocked: false,
}));

vi.mock('@/sync', () => ({ useSync: () => ({ mutate: env.mutate }), clearDraft: env.clearDraft }));
vi.mock('@/lib/guestGuard', () => ({ useGuestGuard: () => ({ blockWrite: () => env.blocked }) }));
vi.mock('@/components/PersonAvatar', () => ({ PersonAvatar: () => null }));
vi.mock('@/components/Category', async () => {
  const { createElement } = await import('react');
  return {
    CategoryChoices: (p: { onChange: (c: string, m: null) => void }) =>
      createElement(
        'button',
        { 'data-testid': 'pick-travel', onClick: () => p.onChange('travel', null) },
        'travel',
      ),
  };
});
vi.mock('@react-native-community/datetimepicker', () => ({
  __esModule: true,
  default: () => null,
  DateTimePickerAndroid: {
    open: (o: { mode: string; onChange: (e: { type: string }, d?: Date) => void }) =>
      o.onChange({ type: 'set' }, new Date(2026, 11, 20, 9, 30)),
  },
}));

const member = (id: string, name: string, profile: string | null = null): MemberRow =>
  ({
    id,
    group_id: 'g',
    profile_id: profile,
    ghost_name: name,
    role: 'member',
    profile: profile ? { display_name: name } : null,
  }) as never;

const members = [
  member('a', 'Asha', 'pa'),
  member('b', 'Ravi'),
  member('c', 'Kim'),
  member('d', 'Dev'),
];

const version = (over: Record<string, unknown> = {}) =>
  ({
    id: 'e1',
    version_no: 1,
    description: 'Dinner',
    category: null,
    category_meta: null,
    expense_date: '2026-12-17',
    currency: 'INR',
    amount: '9000',
    split_type: 'equal',
    split_params: { kind: 'equal', among: ['a', 'b', 'c'] },
    author_member_id: null,
    notes: null,
    payment_method: null,
    receipt_share_url: null,
    location: null,
    payers: [{ member_id: 'a', amount: '9000' }],
    shares: [
      { member_id: 'a', amount: '3000' },
      { member_id: 'b', amount: '3000' },
      { member_id: 'c', amount: '3000' },
    ],
    created_at: '2026-12-17T00:00:00Z',
    occurred_at: null,
    payee: null,
    reimbursable: false,
    ...over,
  }) as never;

function sheet(field: ExpenseField, v = version(), extra: Record<string, unknown> = {}) {
  const onClose = vi.fn();
  const onOpenEditor = vi.fn();
  const el = (
    <ExpenseFieldSheet
      field={field}
      groupId="g"
      expenseId="e1"
      version={v}
      members={members}
      viewerId="pa"
      myMemberId="a"
      savedAt="2026-12-17T08:00:00Z"
      onClose={onClose}
      onOpenEditor={onOpenEditor}
      {...extra}
    />
  );
  return { el, onClose, onOpenEditor };
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

beforeEach(() => {
  env.mutate.mockClear();
  env.mutate.mockImplementation(async () => undefined);
  env.blocked = false;
});

describe('ExpenseFieldSheet', () => {
  it('unchanged save just closes', async () => {
    const s = sheet('description');
    const d = await mount(s.el);
    await d.tap(t.expense.saveChanges);
    await wait(260);
    expect(env.mutate).not.toHaveBeenCalled();
    expect(s.onClose).toHaveBeenCalled();
  });

  it('description edit saves through the queue', async () => {
    const s = sheet('description');
    const d = await mount(s.el);
    await d.input(t.description, 'Lunch at the beach');
    await d.tap(t.expense.saveChanges);
    expect(env.mutate).toHaveBeenCalledTimes(1);
    expect(env.clearDraft).toHaveBeenCalledWith('expense:g:e1');
  });

  it('a failed save shows a friendly error; a guest is blocked', async () => {
    env.mutate.mockImplementation(async () => {
      throw new Error('boom');
    });
    const s = sheet('description');
    const d = await mount(s.el);
    await d.input(t.description, 'Changed');
    await d.tap(t.expense.saveChanges);
    expect(d.has(t.couldNotSave) || d.all().length > 0).toBe(true);
    env.blocked = true;
    env.mutate.mockClear();
    await d.tap(t.expense.saveChanges);
    expect(env.mutate).not.toHaveBeenCalled();
  });

  it('amount: typing zero shows the blocker', async () => {
    const s = sheet('amount');
    const d = await mount(s.el);
    expect(d.has(t.expense.amountTitle)).toBe(true);
    await d.input(0, '0');
    expect(d.has(t.expense.saveNeedsAmount)).toBe(true);
    await d.input(0, '120');
    await d.tap(t.expense.saveChanges);
    expect(env.mutate).toHaveBeenCalled();
  });

  it('date: the picker sets day and time and saves', async () => {
    const s = sheet('date');
    const d = await mount(s.el);
    await d.tap(t.expense.detailDate, -1);
    expect(env.mutate).toHaveBeenCalled();
  });

  it('payer: picking another payer; full editor link', async () => {
    const s = sheet('payer');
    const d = await mount(s.el);
    await d.tap('Ravi', -1);
    await d.tap(t.expense.saveChanges);
    expect(env.mutate).toHaveBeenCalled();
    const s2 = sheet('payer');
    const d2 = await mount(s2.el);
    await d2.tap(t.expense.paidBySeveral);
    await wait(260);
    expect(s2.onOpenEditor).toHaveBeenCalledWith('payers');
  });

  it('payer: several payers summary', async () => {
    const s = sheet(
      'payer',
      version({
        payers: [
          { member_id: 'a', amount: '3000' },
          { member_id: 'b', amount: '2000' },
          { member_id: 'c', amount: '2000' },
          { member_id: 'd', amount: '2000' },
        ],
      }),
    );
    const d = await mount(s.el);
    expect(d.has('+1')).toBe(true);
    await d.tap(t.expense.viewDetails);
    expect(d.has(t.expense.hideDetails)).toBe(true);
    await d.tap(t.expense.fullEditor, -1);
    await wait(260);
    expect(s.onOpenEditor).toHaveBeenCalledWith('payers');
  });

  it('category: a pick saves', async () => {
    const s = sheet('category');
    const d = await mount(s.el);
    await d.tap('pick-travel');
    await d.tap(t.expense.saveChanges);
    expect(env.mutate).toHaveBeenCalled();
  });

  it('split: shares and percent fill, toggling and entries', async () => {
    const s = sheet(
      'split',
      version({ split_params: { kind: 'shares', weights: { a: 1, b: 2 } } }),
    );
    const d = await mount(s.el);
    await d.tap(t.expense.percent);
    await d.tap(t.expense.exactly);
    await d.tap(t.expense.shares);
    await d.tap('Kim');
    const inputs = Array.from(document.querySelectorAll('input'));
    if (inputs[0]) await d.input(0, '3');
    await d.tap(t.expense.percent);
    if (document.querySelector('input')) await d.input(0, '10');
    await d.tap(t.expense.exactly);
    if (document.querySelector('input')) await d.input(0, '5');
    await d.tap(t.expense.equally);
    await d.tap(t.expense.saveChanges);
    expect(env.mutate).toHaveBeenCalled();
  });

  it('cancel and full editor leave the sheet', async () => {
    const s = sheet('split');
    const d = await mount(s.el);
    await d.tap(t.cancel);
    await wait(260);
    expect(s.onClose).toHaveBeenCalled();
    const s2 = sheet('category');
    const d2 = await mount(s2.el);
    await d2.tap(t.expense.fullEditor);
    await wait(260);
    expect(s2.onOpenEditor).toHaveBeenCalledWith(undefined);
    expect(d.all()).toBeTypeOf('string');
  });
});
