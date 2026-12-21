// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ExpenseHistory } from '@/components/ExpenseHistory';
import { Language, STRINGS_BY_LANGUAGE } from '@/i18n';
import { cleanup, mount } from './covA-dom';

const changes = vi.hoisted(() => ({ list: [] as unknown[] }));
vi.mock('@waves/core', async (orig) => ({
  ...(await orig<typeof import('@waves/core')>()),
  diffExpenseVersions: () => changes.list,
}));

const t = STRINGS_BY_LANGUAGE[Language.En];
afterEach(cleanup);

const base = {
  id: 'v1',
  version_no: 1,
  description: '  ',
  amount: '1250',
  currency: 'INR',
  created_at: '2026-12-16T10:00:00.000Z',
  author_member_id: 'm1',
  split_type: 'equal',
  category: null,
  category_meta: null,
  expense_date: '2026-12-16',
};
const edit = { ...base, id: 'v2', version_no: 2, created_at: '2026-12-17T10:00:00.000Z' };

const dep = (isDeposit: boolean, minor: bigint | null, date: string | null) => ({
  isDeposit,
  balanceDueMinor: minor,
  balanceDueDate: date,
});

const all = [
  {
    field: 'stake',
    kind: 'money',
    oldAmount: 100n,
    newAmount: -200n,
    oldCurrency: 'INR',
    newCurrency: 'INR',
    balance: true,
  },
  {
    field: 'amount',
    kind: 'money',
    oldAmount: 100n,
    newAmount: 200n,
    oldCurrency: 'INR',
    newCurrency: 'INR',
    balance: false,
  },
  { field: 'description', kind: 'text', oldText: '', newText: 'Dinner' },
  { field: 'notes', kind: 'text', oldText: 'n1', newText: '' },
  { field: 'payee', kind: 'text', oldText: 'Shop', newText: 'Mall' },
  { field: 'reimbursable', kind: 'flag', oldValue: false, newValue: true },
  {
    field: 'category',
    kind: 'category',
    oldCategory: 'food',
    newCategory: 'zzz',
    oldLabel: null,
    newLabel: 'My tag',
  },
  { field: 'split', kind: 'split', oldSplit: 'equal', newSplit: 'weird' },
  { field: 'date', kind: 'date', oldIso: '2026-12-01', newIso: '2026-12-02' },
  {
    field: 'location',
    kind: 'location',
    oldLocation: null,
    newLocation: { lat: 12.5, lng: 77.5, name: 'Cafe Blue' },
  },
  {
    field: 'payers',
    kind: 'payers',
    oldPayers: [{ member_id: 'm1', amount: '100' }],
    newPayers: [],
    oldCurrency: 'INR',
    newCurrency: 'INR',
  },
  { field: 'paymentMethod', kind: 'paymentMethod', oldMethod: null, newMethod: 'upi' },
  { field: 'time', kind: 'time', oldIso: null, newIso: '2026-12-17T08:30:00.000Z' },
  { field: 'receipt', kind: 'receipt', oldHasReceipt: true, newHasReceipt: true, replaced: true },
  {
    field: 'deposit',
    kind: 'deposit',
    oldDeposit: dep(false, null, null),
    newDeposit: dep(true, 5000n, '2026-12-30'),
    oldCurrency: 'INR',
    newCurrency: 'INR',
  },
  { field: 'subEvent', kind: 'subEvent', oldId: null, newId: 'custom-x' },
  { field: 'splitDetails', kind: 'splitDetails' },
  {
    field: 'participants',
    kind: 'members',
    oldShares: [{ member_id: 'm1', amount: '1' }],
    newShares: [],
    membersChanged: true,
    oldCurrency: 'INR',
    newCurrency: 'INR',
  },
];

function render(extraImages: unknown[] = []) {
  return mount(
    <ExpenseHistory
      versions={[edit, base] as never}
      imageEvents={extraImages as never}
      nameOf={(id) => (id === 'm1' ? 'Asha' : 'Ravi')}
      myMemberId={'m1' as never}
      groupName="Trip"
      t={t}
      locale="en-IN"
    />,
  );
}

describe('ExpenseHistory change lines', () => {
  it('spells out every kind of change', async () => {
    changes.list = all;
    const m = await render([
      {
        id: 'i1',
        actorMemberId: 'm2',
        kind: 'receipt',
        action: 'added',
        visibility: 'group',
        createdAt: '2026-12-17T11:00:00.000Z',
      },
      {
        id: 'i2',
        actorMemberId: 'm2',
        kind: 'receipt',
        action: 'removed',
        visibility: 'parties',
        createdAt: '2026-12-17T12:00:00.000Z',
      },
      {
        id: 'i3',
        actorMemberId: 'm1',
        kind: 'attachment',
        action: 'removed',
        visibility: 'group',
        createdAt: null,
      },
      {
        id: 'i4',
        actorMemberId: 'm1',
        kind: 'attachment',
        action: 'added',
        visibility: 'group',
        createdAt: 'not a date',
      },
    ]);
    const s = m.text();
    expect(s).toContain(t.expense.audit.yourShare);
    expect(s).toContain('Dinner');
    expect(s).toContain('My tag');
    expect(s).toContain('weird');
    expect(s).toContain('Cafe Blue');
    expect(s).toContain(t.captures.payUpi);
    expect(s).toContain(t.expense.audit.receiptReplaced);
    expect(s).toContain(t.expense.audit.depositOff);
    expect(s).toContain('custom-x');
    expect(s).toContain(t.expense.audit.splitDetails);
    expect(s).toContain(t.expense.reimbursable.yes);
    expect(s).toContain(t.imageAudit.partyOnly);
    // The created node lists its starting facts, the group among them.
    expect(s).toContain('Trip');
  });

  it('covers the other wording branches', async () => {
    changes.list = [
      {
        field: 'receipt',
        kind: 'receipt',
        oldHasReceipt: false,
        newHasReceipt: true,
        replaced: false,
      },
      {
        field: 'deposit',
        kind: 'deposit',
        oldDeposit: dep(true, null, null),
        newDeposit: dep(true, 700n, null),
        oldCurrency: 'INR',
        newCurrency: 'INR',
      },
      { field: 'paymentMethod', kind: 'paymentMethod', oldMethod: 'cash', newMethod: 'barter' },
      {
        field: 'location',
        kind: 'location',
        oldLocation: { lat: 1, lng: 2, name: ' ' },
        newLocation: null,
      },
      { field: 'time', kind: 'time', oldIso: 'bad', newIso: null },
      {
        field: 'participants',
        kind: 'members',
        oldShares: [{ member_id: 'm1', amount: '100' }],
        newShares: [{ member_id: 'm2', amount: '100' }],
        membersChanged: false,
        oldCurrency: 'INR',
        newCurrency: 'INR',
      },
      {
        field: 'category',
        kind: 'category',
        oldCategory: null,
        newCategory: 'food',
        oldLabel: null,
        newLabel: null,
      },
    ];
    const m = await render();
    expect(m.text()).toContain(t.expense.audit.receiptAttached);
    expect(m.text()).toContain(t.eventOrganizer.depositOn);
    expect(m.text()).toContain('barter');
  });

  it('says when an edit changed nothing visible', async () => {
    changes.list = [];
    const m = await render();
    expect(m.text()).toContain(t.expense.noChanges);
  });
});
