import { describe, expect, it, vi } from 'vitest';
import { VoiceSplitSheet } from '@/components/voice/VoiceSplitSheet';
import { html } from './render';
vi.mock('@waves/ui', async (load) => ({
  ...(await load<typeof import('@waves/ui')>()),
  Sheet: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock('@/data/hooks', () => ({
  useGroup: () => ({
    members: { data: [{ id: 'm1', left_at: null, name: 'Asha', display_name: 'Asha' }] },
  }),
}));
vi.mock('@/lib/auth', () => ({
  useViewerId: () => 'm1',
  useAuth: () => ({ profile: { id: 'user-1' }, session: null, isGuest: false }),
}));
vi.mock('@/components/expense/PayersEditor', () => ({
  PayersEditor: () => <span>Choose who paid</span>,
  usePayersState: () => ({
    payers: new Map([['m1', 2500n]]),
    paidText: '$25.00',
    many: false,
    toggle: vi.fn(),
    entry: vi.fn(),
    evenly: vi.fn(),
    setManyPayers: vi.fn(),
  }),
}));

describe('VoiceSplitSheet', () => {
  it('shows the split summary and available participant', () => {
    const out = html(
      <VoiceSplitSheet
        visible
        groupId="g1"
        currency="USD"
        amount={2500n}
        seed={{ kind: 'equal', participants: ['m1'], payerId: 'm1', entries: {} } as never}
        onApply={() => {}}
        onClose={() => {}}
      />,
    );
    expect(out).toContain('Split with');
    expect(out).toContain('Paid by');
  });
});
