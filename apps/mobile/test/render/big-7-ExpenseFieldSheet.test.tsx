import { describe, expect, it, vi } from 'vitest';
import { ExpenseFieldSheet } from '@/components/expense/ExpenseFieldSheet';
import { html } from './render';
vi.mock('@/sync/provider', () => ({ useSync: () => ({ mutate: vi.fn() }) }));
vi.mock('@/sync', () => ({ useSync: () => ({ mutate: vi.fn() }), clearDraft: vi.fn() }));
vi.mock('@/lib/auth', () => ({
  useViewerId: () => 'viewer-1',
  useAuth: () => ({ profile: { id: 'viewer-1' }, session: null, isGuest: false }),
}));
vi.mock('@/lib/guestGuard', () => ({ useGuestGuard: () => ({ guard: () => true }) }));
vi.mock('@/components/Category', () => ({ CategoryChoices: () => <span>Categories</span> }));
vi.mock('@waves/ui', async (load) => ({
  ...(await load<typeof import('@waves/ui')>()),
  Sheet: ({ children }: { children: React.ReactNode }) => children,
}));

describe('ExpenseFieldSheet', () => {
  it('renders the description editor for the selected expense', () => {
    const out = html(
      <ExpenseFieldSheet
        field="description"
        groupId="g1"
        expenseId="e1"
        version={
          {
            id: 'e1',
            version_no: 1,
            description: 'Dinner',
            category: null,
            category_meta: null,
            expense_date: '2026-12-17',
            currency: 'USD',
            amount: '2500',
            split_type: 'equal',
            split_params: { kind: 'equal', among: [] },
            author_member_id: null,
            notes: null,
            payment_method: null,
            receipt_share_url: null,
            location: null,
            payers: [],
            shares: [],
            created_at: '2026-12-17T00:00:00Z',
            occurred_at: null,
            payee: null,
            reimbursable: false,
          } as never
        }
        members={[]}
        viewerId="viewer-1"
        myMemberId={null}
        onClose={() => {}}
        onOpenEditor={() => {}}
      />,
    );
    expect(out).toContain('dinner');
    expect(out).toContain('Save changes');
  });
});
