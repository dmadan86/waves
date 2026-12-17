import { describe, expect, it, vi } from 'vitest';
import './setup-extra-more8';

import { ExpenseReceipts } from '@/components/ExpenseReceipts';
import { html } from './render';

const scenario = vi.hoisted(() => ({ attachments: [] as any[], pending: [] as any[] }));
vi.mock('@tanstack/react-query', () => ({
  useQuery: () => ({ data: null, isLoading: false, isError: false }),
  useQueryClient: () => ({ invalidateQueries: vi.fn() }),
}));
vi.mock('@/data/hooks', () => ({
  useExpenseAttachments: () => ({ data: scenario.attachments }),
  useRemoveExpenseAttachment: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useRemoveExpenseReceipt: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useAnnotateExpenseAttachment: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useReplaceExpenseAttachmentImage: () => ({ mutateAsync: vi.fn(), isPending: false }),
}));
vi.mock('@/sync', () => ({
  SyncStatus: { Offline: 'offline', Metered: 'metered' },
  useSync: () => ({ status: 'online', flush: vi.fn(), mutate: vi.fn() }),
}));
vi.mock('@/lib/receiptQueue', () => ({
  usePendingReceipts: () => scenario.pending,
  settledPast: () => false,
  pendingReceiptUri: () => 'file://pending',
  SETTLED_MAX_AGE_MS: 3_600_000,
}));
vi.mock('@/lib/dialog', () => ({
  useDialog: () => ({ confirm: vi.fn(), choose: vi.fn(), notify: vi.fn() }),
}));
vi.mock('@/lib/toast', () => ({ useToast: () => ({ show: vi.fn() }) }));

describe('ExpenseReceipts', () => {
  it('shows the add affordance for an editable empty gallery', () => {
    scenario.attachments = [];
    scenario.pending = [];
    const out = html(
      <ExpenseReceipts
        groupId="g1"
        expenseId="e1"
        canManage
        canRemoveLegacy={false}
        legacyReceiptPath={null}
      />,
    );
    expect(out).toMatch(/Add receipt|Take photo|Choose photo/i);
  });

  it('renders nothing for a read-only empty gallery', () => {
    scenario.attachments = [];
    scenario.pending = [];
    expect(
      html(
        <ExpenseReceipts
          groupId="g1"
          expenseId="e1"
          canManage={false}
          canRemoveLegacy={false}
          legacyReceiptPath={null}
        />,
      ),
    ).toBe('');
  });

  it('keeps an existing legacy receipt visible in a read-only gallery', () => {
    scenario.attachments = [];
    scenario.pending = [];
    const out = html(
      <ExpenseReceipts
        groupId="g1"
        expenseId="e1"
        canManage={false}
        canRemoveLegacy={false}
        legacyReceiptPath="e1/receipt.jpg"
        legacyReceiptUri="file://receipt.jpg"
      />,
    );
    expect(out).toContain('Receipt');
  });

  it('marks a private attachment in the editable gallery', () => {
    scenario.pending = [];
    scenario.attachments = [
      {
        id: 'a1',
        expenseId: 'e1',
        groupId: 'g1',
        storagePath: 'a1.jpg',
        visibility: 'parties',
        uploaderMemberId: 'm1',
        annotations: null,
        preview: 'data:image/png;base64,AA==',
        createdAt: '2026-12-16T10:00:00Z',
      },
    ];
    const out = html(
      <ExpenseReceipts
        groupId="g1"
        expenseId="e1"
        canManage
        canRemoveLegacy={false}
        legacyReceiptPath={null}
      />,
    );
    expect(out).toContain('Private');
  });

  it('offers a retry for a failed local receipt upload', () => {
    scenario.attachments = [];
    scenario.pending = [
      {
        attachmentId: 'a2',
        expenseId: 'e1',
        groupId: 'g1',
        visibility: 'group',
        storagePath: 'a2.jpg',
        contentType: 'image/jpeg',
        fileName: 'a2.jpg',
        preview: null,
        createdAt: new Date().toISOString(),
        attempts: 1,
        lastError: 'offline',
        status: 'failed',
      },
    ];
    const out = html(
      <ExpenseReceipts
        groupId="g1"
        expenseId="e1"
        canManage
        canRemoveLegacy={false}
        legacyReceiptPath={null}
      />,
    );
    expect(out).toMatch(/Try again|Retry/i);
  });
});
