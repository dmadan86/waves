import { describe, expect, it, vi } from 'vitest';
import { NeedsYouCard } from '@/components/home/HomeToday';
import { text } from './render';

vi.mock('@/data/hooks', () => ({
  usePeopleBalances: () => ({ data: [] }),
  useCaptures: () => ({ data: [] }),
}));
vi.mock('@/data/homeSpaces', () => ({ useHomeSpaceFigures: () => ({ myBills: [] }) }));
vi.mock('@/data/postRecurring', () => ({ usePostRecurring: () => ({ post: async () => {} }) }));
vi.mock('@/components/IncomeSource', () => ({ useSourceLabel: () => () => 'Other' }));
vi.mock('@/lib/nudge', () => ({ useNudge: () => ({ remind: async () => {} }) }));
vi.mock('@/lib/useUndoableAction', () => ({ useUndoableAction: () => ({ run: async () => {} }) }));
vi.mock('@/lib/toast', () => ({ useToast: () => ({ show: () => {} }) }));

describe('NeedsYouCard', () => {
  it('shows its empty state when there are no bills or people to act on', () => {
    const out = text(
      <NeedsYouCard
        ledger={{ txns: [], recurrings: [], currency: 'USD', today: '2026-12-17' }}
        viewerId="viewer-1"
        hidden={false}
      />,
    );
    expect(out).toContain('Nothing needs you');
  });
});
