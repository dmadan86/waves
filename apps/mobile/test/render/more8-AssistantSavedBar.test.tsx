import { describe, expect, it, vi } from 'vitest';

import { AssistantSavedBar } from '@/components/AssistantSavedBar';
import { html } from './render';

vi.mock('@/data/hooks', () => ({ useSyncedLoanNets: () => new Map() }));
vi.mock('@/data/personal', () => ({
  useUpsertPersonalRecord: () => ({ mutateAsync: vi.fn() }),
  useDeletePersonalRecord: () => ({ mutateAsync: vi.fn() }),
  usePersonalLedger: () => ({ loans: [], txns: [], records: [] }),
}));
vi.mock('@/lib/auth', () => ({ useViewerId: () => 'me' }));
vi.mock('@/sync', () => ({
  MutationKind: { ExpenseCreate: 'create', ExpenseUpdate: 'update' },
  useSync: () => ({ mirror: {}, queue: [], mutate: vi.fn() }),
}));
vi.mock('@/lib/reducedMotion', () => ({ useReducedMotion: () => true }));

const state = {
  kind: 'personal' as const,
  id: 'p1',
  groupId: null,
  description: 'Coffee',
  amount: 450n,
  currency: 'INR',
  category: 'food',
  categoryStated: true,
  date: '2026-12-17',
  notes: null,
  place: null,
  location: null,
  paymentMethod: null,
  payers: null,
  hasReceipt: false,
  reimbursable: false,
  participants: [],
};

describe('AssistantSavedBar', () => {
  it('shows the saved expense and undo action', () => {
    const out = html(
      <AssistantSavedBar
        context={{ state, where: 'Personal' }}
        controls={{} as never}
        groupWrite={null}
        local={{ groups: [] }}
        today="2026-12-17"
      />,
    );
    expect(out).toContain('Coffee');
    expect(out).toContain('Undo');
  });

  it('asks for confirmation before undoing a spoken delete', () => {
    const out = html(
      <AssistantSavedBar
        context={{ state, where: 'Personal' }}
        controls={{} as never}
        groupWrite={null}
        local={{ groups: [] }}
        today="2026-12-17"
        askDelete={1}
      />,
    );
    expect(out).toMatch(/delete|remove/i);
    expect(out).toContain('₹4.50');
  });
});
