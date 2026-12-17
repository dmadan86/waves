import { describe, expect, it, vi } from 'vitest';
import { ExpenseComments } from '@/components/ExpenseComments';
import { text } from './render';
const state = vi.hoisted(() => ({ comments: [] as any[] }));
vi.mock('@/data/hooks', () => ({
  useExpenseComments: () => ({ data: state.comments }),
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

describe('ExpenseComments thread', () => {
  it('shows empty invitation and populated comment with author', () => {
    const props = {
      groupId: 'g1',
      expenseId: 'e1',
      myMemberId: 'm1',
      iAmAdmin: true,
      goneIds: new Set(['m3']),
      nameOf: (id: string | null) => (id === 'm2' ? 'Asha' : 'Mina'),
    };
    expect(text(<ExpenseComments {...props} />)).toMatch(/comment/i);
    state.comments = Array.from({ length: 22 }, (_, i) => ({
      id: `c${i}`,
      expenseId: 'e1',
      groupId: 'g1',
      authorMemberId: i === 20 ? 'm1' : i === 19 ? 'm2' : 'm3',
      body: i === 21 ? 'Paid in cash' : `Comment ${i}`,
      createdAt: '2026-12-17T00:00:00Z',
      editedAt: i === 0 ? '2026-12-17T00:01:00Z' : null,
      flaggedAt: i === 1 ? '2026-12-17T00:02:00Z' : null,
      flaggedBy: null,
    })) as any[];
    const populated = text(<ExpenseComments {...props} />);
    expect(populated).toContain('Paid in cash');
    expect(populated).toContain('Show earlier');
    expect(populated).toContain('Asha');
    expect(populated).toContain('You');
  });
});
