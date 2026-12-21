// @vitest-environment happy-dom
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeAll, describe, expect, it } from 'vitest';

import { api, installDom, mount } from '../harness';
import { MEMBERS } from '../fixtures';

beforeAll(installDom);

const comment = (over: Record<string, unknown>) => ({
  id: 'c1',
  group_id: 'g1',
  expense_id: 'e1',
  author_member_id: 'm1',
  body: 'Mine',
  edited_at: null,
  flagged_at: null,
  flagged_by: null,
  created_at: '2026-01-03T10:00:00Z',
  ...over,
});
const calls = (path: string) => api.calls.filter((c) => c.path === path);

async function render(myMemberId: string | null = 'm1', canModerate = false) {
  const { ExpenseComments } = await import('../../../src/components/ExpenseComments');
  mount(
    <ExpenseComments
      groupId="g1"
      expenseId="e1"
      members={MEMBERS as never[]}
      myMemberId={myMemberId}
      canModerate={canModerate}
    />,
  );
}

describe('ExpenseComments', () => {
  it('lists a thread with authors, edits and reports', async () => {
    api.handlers.expenseComments = () => [
      comment({ edited_at: '2026-01-03T11:00:00Z' }),
      comment({
        id: 'c2',
        author_member_id: 'm2',
        body: 'Theirs',
        flagged_at: '2026-01-04T00:00:00Z',
      }),
    ];
    await render();
    expect(await screen.findByText('Theirs')).toBeTruthy();
    expect(screen.getByText('You')).toBeTruthy();
    expect(screen.getByText('Bo')).toBeTruthy();
    expect(screen.getByText('· edited')).toBeTruthy();
    expect(screen.getByText('Reported')).toBeTruthy();
    // only my own comment can be edited; without moderation only mine can be deleted
    expect(screen.getAllByRole('button', { name: /Edit/ })).toHaveLength(1);
    expect(screen.getAllByRole('button', { name: /Delete/ })).toHaveLength(1);
  });

  it('edits my comment and leaves the editor once saved', async () => {
    api.handlers.expenseComments = () => [comment({})];
    api.handlers.editExpenseComment = () => ({ id: 'c1' });
    await render();
    fireEvent.click(await screen.findByRole('button', { name: /Edit/ }));
    const box = screen.getByLabelText('Edit') as HTMLTextAreaElement;
    expect(box.value).toBe('Mine');
    fireEvent.change(box, { target: { value: '   ' } });
    expect((screen.getByRole('button', { name: 'Save' }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(box, { target: { value: 'Mine, fixed' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() =>
      expect(calls('editExpenseComment')[0]?.args).toEqual(['c1', 'Mine, fixed']),
    );
    await waitFor(() => expect(screen.queryByLabelText('Edit')).toBeNull());
    expect(calls('expenseComments').length).toBeGreaterThan(1);
  });

  it('cancels an edit', async () => {
    api.handlers.expenseComments = () => [comment({})];
    await render();
    fireEvent.click(await screen.findByRole('button', { name: /Edit/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByLabelText('Edit')).toBeNull();
  });

  it('confirms before deleting, and a moderator can delete anyone’s', async () => {
    api.handlers.expenseComments = () => [comment({ author_member_id: 'm2' })];
    api.handlers.deleteExpenseComment = () => undefined;
    await render('m1', true);
    fireEvent.click(await screen.findByRole('button', { name: /Delete/ }));
    expect(screen.getByText('Delete this comment?')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByText('Delete this comment?')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Delete/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(calls('deleteExpenseComment')[0]?.args).toEqual(['c1']));
  });

  it('reports and resolves, saying so when the write fails', async () => {
    api.handlers.expenseComments = () => [comment({ flagged_at: '2026-01-04T00:00:00Z' })];
    api.handlers.flagExpenseComment = () => {
      throw new Error('denied');
    };
    await render();
    fireEvent.click(await screen.findByRole('button', { name: /Resolve/ }));
    await waitFor(() => expect(calls('flagExpenseComment')[0]?.args).toEqual(['c1', false]));
    expect(await screen.findByText(/didn.t save|couldn|try again/i)).toBeTruthy();
  });

  it('puts the text back when a post fails, and posts with Ctrl+Enter', async () => {
    api.handlers.expenseComments = () => [];
    api.handlers.addExpenseComment = () => {
      throw new Error('offline');
    };
    await render();
    const box = (await screen.findByLabelText('Add a comment…')) as HTMLTextAreaElement;
    fireEvent.change(box, { target: { value: 'x'.repeat(1900) } });
    expect(await screen.findByText(/left$/)).toBeTruthy();
    fireEvent.change(box, { target: { value: 'Hello there' } });
    fireEvent.keyDown(box, { key: 'Enter', ctrlKey: true });
    await waitFor(() => expect(calls('addExpenseComment')).toHaveLength(1));
    await waitFor(() => expect(box.value).toBe('Hello there'));
    expect(screen.getByText('No comments yet')).toBeTruthy();
  });

  it('says the thread could not load, and hides the composer for a non-member', async () => {
    api.handlers.expenseComments = () => {
      throw new Error('down');
    };
    await render(null);
    expect(await screen.findByText(/couldn.t load|could not load/i)).toBeTruthy();
    expect(screen.queryByLabelText('Add a comment…')).toBeNull();
  });
});
