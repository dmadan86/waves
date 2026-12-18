import { describe, expect, it, vi } from 'vitest';

import { GroupHero } from '@/components/GroupHero';
import { html } from './render';

vi.mock('@/data/hooks', () => ({
  useConfirmSettlement: () => ({ isPending: false, mutate: vi.fn() }),
  useDisputeSettlement: () => ({ isPending: false, mutate: vi.fn() }),
  useSettlementProof: () => ({ data: null }),
}));
vi.mock('@/data/blocked', () => ({ useBlockedUsers: () => ({ blockedIds: new Set() }) }));
vi.mock('@/lib/balanceHidden', () => ({
  useBalanceHidden: () => ({ hidden: false, ready: true }),
}));
vi.mock('@/lib/useHomeHero', () => ({ useHomeHero: () => 'morning' }));
vi.mock('@/components/GroupTypeTag', () => ({
  GroupTypeTag: () => null,
  useGroupTypeTag: () => null,
}));
vi.mock('@/components/SyncBanner', () => ({ SyncStatusIcon: () => null }));
vi.mock('@/lib/navigation', () => ({ router: { push: vi.fn() }, useGoBack: () => vi.fn() }));
vi.mock('@/lib/dialog', () => ({ useDialog: () => ({ confirm: vi.fn() }) }));
vi.mock('@/lib/toast', () => ({ useToast: () => ({ show: vi.fn() }) }));

describe('GroupHero', () => {
  it('shows the group identity and balance actions', () => {
    const out = html(
      <GroupHero
        groupId="g1"
        group={
          {
            id: 'g1',
            name: 'Weekend trip',
            type: 'trip',
            created_at: '2026-12-01T00:00:00Z',
            default_currency: 'INR',
            start_date: '2026-12-10',
            end_date: '2026-12-12',
          } as never
        }
        members={[]}
        profileId="me"
        currency="INR"
        myBalance={1250n}
        pending={0n}
        pendingForMe={[]}
        nameOf={() => 'Asha'}
        onOpenMenu={() => {}}
      />,
    );
    expect(out).toContain('Weekend trip');
    expect(out).toContain('aria-label="Group settings"');
    expect(out).toContain('Expense');
  });

  it('keeps a settled balance private when balance masking is enabled', () => {
    const out = html(
      <GroupHero
        groupId="g1"
        group={
          {
            id: 'g1',
            name: 'Weekend trip',
            type: 'trip',
            created_at: '2026-12-01T00:00:00Z',
            default_currency: 'INR',
            start_date: '2026-12-10',
            end_date: '2026-12-12',
          } as never
        }
        members={[]}
        profileId="me"
        currency="INR"
        myBalance={0n}
        pending={0n}
        pendingForMe={[]}
        nameOf={() => 'Asha'}
        hidden
        onOpenMenu={() => {}}
      />,
    );
    expect(out).toContain('All settled');
    expect(out).toContain('••••');
  });

  it('shows inline expense search without the invite button when search is open', () => {
    const out = html(
      <GroupHero
        groupId="g1"
        group={
          {
            id: 'g1',
            name: 'Weekend trip',
            type: 'trip',
            created_at: '2026-12-01T00:00:00Z',
            default_currency: 'INR',
            start_date: '2026-12-10',
            end_date: '2026-12-12',
          } as never
        }
        members={[]}
        profileId="me"
        currency="INR"
        myBalance={0n}
        pending={0n}
        pendingForMe={[]}
        nameOf={() => 'Asha'}
        onOpenMenu={() => {}}
        searchOpen
        query=""
        onQuery={() => {}}
        onCloseSearch={() => {}}
      />,
    );
    expect(out).toContain('Search expenses');
    expect(out).not.toContain('Invite people');
  });
});
