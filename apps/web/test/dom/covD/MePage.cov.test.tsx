// @vitest-environment happy-dom
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import { installDom, mount } from '../harness';
import { fns, installFunctions, syncOk } from './functions';

beforeAll(async () => {
  await installDom();
  await installFunctions();
});
afterEach(() => fns.reset());

const today = new Date();
const ymd = (day: number) =>
  `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;

let seq = 0;
const record = (id: string, data: Record<string, unknown>) => ({
  table: 'personal_records',
  groupId: 'p1:personal',
  seq: ++seq,
  row: {
    id,
    owner_user_id: 'p1',
    record_kind: 'txn',
    data: {
      currency: 'INR',
      category: null,
      note: null,
      loanId: null,
      recurringId: null,
      ...data,
    },
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
    deleted_at: null,
  },
});

async function open() {
  const { MePage } = await import('../../../src/components/MePage');
  return mount(<MePage profileId="p1" />);
}
const mutations = () =>
  fns.calls.flatMap((c) => (c.body.mutations as Record<string, unknown>[] | undefined) ?? []);

describe('MePage', () => {
  it('shows the empty state once the ledger has loaded', async () => {
    fns.handlers.sync = syncOk();
    await open();
    expect(await screen.findByText('No entries yet')).toBeTruthy();
  });

  it('lists the month by category and by day, and deletes an entry', async () => {
    fns.handlers.sync = syncOk([
      record('r1', {
        kind: 'expense',
        amount: '50000',
        category: 'food',
        note: 'Groceries',
        date: ymd(2),
      }),
      record('r2', { kind: 'expense', amount: '25000', date: ymd(3) }),
      record('r3', { kind: 'income', amount: '100000', note: 'Salary', date: ymd(1) }),
    ]);
    await open();
    expect(await screen.findByText('Groceries')).toBeTruthy();
    expect(screen.getByTestId('me-spent').textContent).toMatch(/750/);
    const byCat = screen.getByRole('list', { name: 'Where it went' });
    expect(within(byCat).getByText('No category')).toBeTruthy();
    expect(document.body.textContent).toMatch(/\+.*1,000/);

    vi.stubGlobal('confirm', () => false);
    fireEvent.click(screen.getByRole('button', { name: 'Delete Groceries' }));
    expect(mutations()).toHaveLength(0);
    vi.stubGlobal('confirm', () => true);
    fireEvent.click(screen.getByRole('button', { name: 'Delete Groceries' }));
    await waitFor(() => expect(mutations()).toHaveLength(1));
    expect(mutations()[0]).toMatchObject({ kind: 'personal.delete', groupId: 'p1:personal' });
  });

  it('says so when a delete is refused', async () => {
    fns.handlers.sync = (body) => {
      const m = (body.mutations as { clientMutationId: string }[]) ?? [];
      return {
        data: {
          outcomes: m.map((x) => ({ clientMutationId: x.clientMutationId, status: 'rejected' })),
          changes: m.length
            ? []
            : [record('r1', { kind: 'expense', amount: '100', note: 'Tea', date: ymd(1) })],
          cursors: {},
        },
        error: null,
      };
    };
    vi.stubGlobal('confirm', () => true);
    await open();
    fireEvent.click(await screen.findByRole('button', { name: 'Delete Tea' }));
    expect(await screen.findByRole('alert')).toBeTruthy();
  });

  it('adds an entry, refusing a zero amount first', async () => {
    fns.handlers.sync = syncOk();
    await open();
    await screen.findByText('No entries yet');
    fireEvent.click(screen.getByRole('button', { name: 'Add entry' }));
    const form = screen.getByRole('region', { name: 'Add entry' });
    fireEvent.click(within(form).getByRole('button', { name: 'Save' }));
    expect(await within(form).findByText('Enter an amount above zero.')).toBeTruthy();
    fireEvent.click(within(form).getByRole('button', { name: 'Income' }));
    const [amount, note] = within(form).getAllByRole('textbox');
    fireEvent.change(amount!, { target: { value: '120.50' } });
    fireEvent.change(note!, { target: { value: ' Refund ' } });
    const food = within(form)
      .getAllByRole('button')
      .find((b) => b.getAttribute('aria-pressed') === 'false' && b.textContent === 'Food');
    if (food) {
      fireEvent.click(food);
      expect(food.getAttribute('aria-pressed')).toBe('true');
    }
    fireEvent.click(within(form).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(mutations()).toHaveLength(1));
    const m = mutations()[0] as { kind: string; payload: { data: Record<string, unknown> } };
    expect(m.kind).toBe('personal.upsert');
    expect(m.payload.data).toMatchObject({ kind: 'income', note: 'Refund' });
    await waitFor(() => expect(screen.queryByRole('region', { name: 'Add entry' })).toBeNull());
  });

  it('edits an existing entry and can cancel', async () => {
    fns.handlers.sync = syncOk([
      record('r1', { kind: 'expense', amount: '50000', note: 'Books', date: ymd(1) }),
    ]);
    await open();
    fireEvent.click(await screen.findByRole('button', { name: 'Edit Books' }));
    const form = screen.getByRole('region', { name: 'Edit entry' });
    expect(within(form).getByDisplayValue('500.00')).toBeTruthy();
    fireEvent.click(within(form).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('region', { name: 'Edit entry' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Edit Books' }));
    const again = screen.getByRole('region', { name: 'Edit entry' });
    fireEvent.change(within(again).getByDisplayValue('Books'), { target: { value: 'Novels' } });
    fireEvent.click(within(again).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(mutations()).toHaveLength(1));
    expect((mutations()[0] as { payload: { recordId: string } }).payload.recordId).toBe('r1');
  });

  it('reports a save the server refused, and a failed load', async () => {
    fns.handlers.sync = () => ({ data: null, error: new Error('down') });
    await open();
    await waitFor(() => expect(document.querySelector('.error')).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: 'Add entry' }));
    const form = screen.getByRole('region', { name: 'Add entry' });
    fireEvent.change(within(form).getAllByRole('textbox')[0]!, { target: { value: '10' } });
    fireEvent.click(within(form).getByRole('button', { name: 'Save' }));
    expect(await within(form).findByRole('alert')).toBeTruthy();
  });
});
