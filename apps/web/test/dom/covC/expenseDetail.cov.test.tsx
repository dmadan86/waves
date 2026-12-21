// @vitest-environment happy-dom
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeAll, describe, expect, it } from 'vitest';

import { api, installDom, mount } from '../harness';
import { EXPENSES, seedGroup } from '../fixtures';

beforeAll(installDom);

async function open() {
  const Page = (await import('../../../src/app/g/[groupId]/expense/[expenseId]/page')).default;
  return mount(<Page />);
}

const calls = (name: string) => api.calls.filter((c) => c.path === name);
const button = (name: string) => screen.getByRole('button', { name });

describe('expense detail', () => {
  it('raises a dispute with a reason, then deletes on the second tap', async () => {
    seedGroup();
    await open();
    expect(await screen.findByText('Disagreements')).toBeTruthy();
    fireEvent.change(screen.getByLabelText("What's wrong with it? (optional)"), {
      target: { value: 'Wrong total' },
    });
    fireEvent.click(button('Flag as wrong'));
    await waitFor(() =>
      expect(calls('disputeExpense')[0]!.args[0]).toEqual({
        expenseId: 'e1',
        reason: 'Wrong total',
      }),
    );
    fireEvent.click(button('Delete'));
    expect(calls('deleteExpense')).toHaveLength(0);
    fireEvent.click(button('Tap again to delete'));
    await waitFor(() => expect(calls('deleteExpense')[0]!.args).toEqual(['e1']));
    await waitFor(() => expect(api.router.replace).toHaveBeenCalledWith('/g/g1'));
  });

  it('lets the raiser withdraw their dispute', async () => {
    seedGroup();
    api.handlers.disputes = () => [
      { id: 'd1', expense_id: 'e1', member_id: 'm1', status: 'open', reason: 'Too much' },
    ];
    await open();
    expect(await screen.findByText('“Too much”')).toBeTruthy();
    fireEvent.click(button('Take it back'));
    await waitFor(() => expect(calls('withdrawDispute')[0]!.args).toEqual(['e1']));
    fireEvent.click(button('Agree it needs fixing'));
    await waitFor(() =>
      expect(calls('resolveDispute')[0]!.args[0]).toEqual({ disputeId: 'd1', accept: true }),
    );
    fireEvent.click(button('It is correct'));
    await waitFor(() =>
      expect(calls('resolveDispute')[1]!.args[0]).toEqual({ disputeId: 'd1', accept: false }),
    );
  });

  it('restores a deleted expense and reports a failed action', async () => {
    seedGroup();
    api.handlers.expense = () => ({ ...EXPENSES[0], deleted_at: '2026-01-05T00:00:00Z' });
    let fail = true;
    api.handlers.restoreExpense = () => {
      if (fail) throw new Error('no');
      return {};
    };
    await open();
    expect(await screen.findByText('Deleted')).toBeTruthy();
    fireEvent.click(button('Restore'));
    expect(await screen.findByText(/couldn.t|could not|try again/i)).toBeTruthy();
    fail = false;
    fireEvent.click(button('Restore'));
    await waitFor(() => expect(calls('restoreExpense')).toHaveLength(2));
  });

  it('lists an itemized bill line by line', async () => {
    seedGroup();
    api.handlers.expense = () => ({
      ...EXPENSES[0],
      currentVersion: {
        ...EXPENSES[0]!.currentVersion,
        split_type: 'itemized',
        split_params: {
          kind: 'itemized',
          items: [{ label: 'Pizza', total: '60000' }, { total: '30000' }],
          claims: { 0: ['m1', 'm2'], 1: ['m3'] },
        },
      },
    });
    await open();
    expect(await screen.findByText('Pizza')).toBeTruthy();
  });

  it('says when the expense is not there', async () => {
    seedGroup();
    api.handlers.expense = () => null;
    await open();
    expect(await screen.findByText(/This expense is not here/)).toBeTruthy();
    expect(screen.queryByText('Disagreements')).toBeNull();
  });

  it('says the load failed, not that the expense is gone, when a read fails', async () => {
    seedGroup();
    api.handlers.expenseVersions = () => {
      throw new Error('down');
    };
    await open();
    expect(await screen.findByText(/couldn.t|could not|try again|offline/i)).toBeTruthy();
    expect(screen.queryByText(/This expense is not here/)).toBeNull();
  });
});
