// @vitest-environment happy-dom
import { screen, waitFor } from '@testing-library/react';
import { beforeAll, describe, expect, it } from 'vitest';
import { api, installDom, mount } from '../harness';
import { MEMBERS } from '../fixtures';
beforeAll(installDom);
describe('ExpenseHistory', () => {
  it('shows the saved version and requests image audit history', async () => {
    const { ExpenseHistory } = await import('../../../src/components/ExpenseHistory');
    api.handlers.expenseImageEvents = () => [
      {
        id: 'i1',
        expense_id: 'e1',
        actor_member_id: 'm1',
        kind: 'receipt',
        action: 'added',
        visibility: 'group',
        created_at: '2026-01-03T11:00:00Z',
      },
    ];
    api.handlers.allMembers = () => MEMBERS;
    const first = {
      id: 'v1',
      version_no: 1,
      description: 'Dinner at Zeta',
      amount: '90000',
      currency: 'INR',
      expense_date: '2026-01-03',
      created_at: '2026-01-03T10:00:00Z',
      author_member_id: 'm1',
      category: 'food',
      split_type: 'equal',
      split_params: {},
      payers: [],
      shares: [],
    };
    const second = {
      ...first,
      id: 'v2',
      version_no: 2,
      amount: '95000',
      created_at: '2026-01-04T10:00:00Z',
    };
    mount(
      <ExpenseHistory
        groupId="g1"
        expenseId="e1"
        versions={[second, first] as never[]}
        members={MEMBERS as never[]}
        myMemberId="m1"
      />,
    );
    await waitFor(() => expect(api.calls.some((c) => c.path === 'expenseImageEvents')).toBe(true));
    expect(document.body.textContent).toContain('History');
  });
});
