import { describe, expect, it, vi } from 'vitest';

import { ExpenseComments } from '@/components/ExpenseComments';
import { text } from './render';

vi.mock('@/data/hooks', () => ({
  useExpenseComments: () => ({ data: [] }),
  useAddExpenseComment: () => ({ isPending: false, mutate: vi.fn() }),
  useEditExpenseComment: () => ({ isPending: false, mutate: vi.fn() }),
  useDeleteExpenseComment: () => ({ mutate: vi.fn() }),
  useFlagExpenseComment: () => ({ mutate: vi.fn() }),
}));
vi.mock('@/lib/dialog', () => ({ useDialog: () => ({ confirm: vi.fn(), choose: vi.fn() }) }));
vi.mock('@/lib/toast', () => ({ useToast: () => vi.fn() }));
vi.mock('@/sync', () => ({ syncEngine: { flush: vi.fn().mockResolvedValue(undefined) } }));
vi.mock('@/data/blocked', () => ({ useBlockedUsers: () => ({ isBlocked: () => false }) }));
vi.mock('@/lib/auth', () => ({ useViewerId: () => 'viewer' }));
vi.mock('@/lib/viewerIdentity', () => ({ useViewerIdentity: () => ({ avatarUrl: null }) }));

describe('ExpenseComments', () => {
  it('shows the comment composer and empty-thread invitation', () => {
    const out = text(
      <ExpenseComments
        groupId="g1"
        expenseId="e1"
        myMemberId="m1"
        iAmAdmin={false}
        nameOf={() => 'Mina'}
      />,
    );
    expect(out).toMatch(/comment/i);
  });
});
