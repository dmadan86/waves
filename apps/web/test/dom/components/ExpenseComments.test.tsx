// @vitest-environment happy-dom
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeAll, describe, expect, it } from 'vitest';
import { api, installDom, mount } from '../harness';
import { MEMBERS } from '../fixtures';
beforeAll(installDom);
describe('ExpenseComments', () => {
  it('loads an empty thread and reports a posted comment', async () => {
    const { ExpenseComments } = await import('../../../src/components/ExpenseComments');
    api.handlers.expenseComments = () => [];
    api.handlers.addExpenseComment = () => ({
      id: 'c9',
      body: 'Please share the receipt',
      author_profile_id: 'p1',
    });
    mount(
      <ExpenseComments
        groupId="g1"
        expenseId="e1"
        members={MEMBERS as never[]}
        myMemberId="m1"
        canModerate
      />,
    );
    const input = await screen.findByRole('textbox');
    fireEvent.change(input, { target: { value: 'Please share the receipt' } });
    fireEvent.click(screen.getByRole('button', { name: /send|post/i }));
    await waitFor(() => expect(api.calls.some((c) => c.path === 'addExpenseComment')).toBe(true));
    expect((input as HTMLTextAreaElement).value).toBe('');
    expect(JSON.stringify(api.calls.find((c) => c.path === 'addExpenseComment')?.args)).toContain(
      'Please share the receipt',
    );
  });
});
