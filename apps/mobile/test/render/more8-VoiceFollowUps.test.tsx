import { describe, expect, it, vi } from 'vitest';

import { VoiceFollowUps } from '@/components/VoiceFollowUps';
import { html } from './render';

vi.mock('@waves/core', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@waves/core')>();
  return {
    ...actual,
    materialiseGroups: () => [],
    materialiseMembers: () => [],
    materialiseExpenses: () => [],
  };
});
vi.mock('@/data/hooks', () => ({
  useDeleteExpense: () => ({ mutateAsync: vi.fn() }),
  useOpenReceipts: () => [],
  useWriteExpense: () => ({ mutateAsync: vi.fn() }),
}));
vi.mock('@/data/personal', () => ({
  useUpsertPersonalRecord: () => ({ mutateAsync: vi.fn() }),
  useDeletePersonalRecord: () => ({ mutateAsync: vi.fn() }),
  usePersonalLedger: () => ({ txns: [], loans: [], recurrings: [] }),
}));
vi.mock('@/data/groupRecurring', () => ({
  useCreateGroupRecurring: () => ({ mutateAsync: vi.fn() }),
}));
vi.mock('@/components/assistant/inline/useInlineReceipt', () => ({ useInlineReceipt: () => ({}) }));
vi.mock('@/components/assistant/inline/InlineReceiptStatus', () => ({
  InlineReceiptStatus: () => null,
}));
vi.mock('@/lib/followUpPrefs', () => ({ useFollowUpPrefs: () => ({ prefs: {} }) }));
vi.mock('@/lib/useVoiceReply', () => ({ useVoiceReply: () => ({ send: vi.fn() }) }));
vi.mock('@/lib/auth', () => ({ useViewerId: () => 'me' }));
vi.mock('@/lib/toast', () => ({ useToast: () => ({ show: vi.fn() }) }));
vi.mock('@/sync', () => ({
  MutationKind: { ExpenseCreate: 'create', ExpenseUpdate: 'update', ExpenseDelete: 'delete' },
  useSync: () => ({ mirror: {}, queue: [], mutate: vi.fn() }),
}));

const initial = {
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

describe('VoiceFollowUps', () => {
  it('shows the saved local expense and available follow-up actions', () => {
    const out = html(
      <VoiceFollowUps
        initial={initial}
        groupWrite={null}
        local={{ groups: [] }}
        today="2026-12-17"
        onClose={() => {}}
        addNow
        heard="Coffee 450"
      />,
    );
    expect(out).toContain('₹4.50');
    expect(out).toContain('+ Note');
  });
});
