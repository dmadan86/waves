import { describe, expect, it, vi } from 'vitest';
import { NeedsYouCard } from '@/components/home/HomeToday';
import { text } from './render';
const state = vi.hoisted(() => ({
  people: [] as any[],
  bills: [] as any[],
  captures: [] as any[],
}));
vi.mock('@/data/hooks', () => ({
  usePeopleBalances: () => ({ data: state.people }),
  useCaptures: () => ({ data: state.captures }),
}));
vi.mock('@/data/homeSpaces', () => ({ useHomeSpaceFigures: () => ({ myBills: state.bills }) }));
vi.mock('@/data/postRecurring', () => ({ usePostRecurring: () => ({ post: async () => {} }) }));
vi.mock('@/components/IncomeSource', () => ({ useSourceLabel: () => () => 'Other' }));
vi.mock('@/lib/nudge', () => ({ useNudge: () => ({ remind: async () => {} }) }));
vi.mock('@/lib/useUndoableAction', () => ({
  useUndoableAction: () => ({ run: async () => {}, undo: async () => {}, isPending: () => false }),
}));
vi.mock('@/lib/toast', () => ({ useToast: () => ({ show: () => {} }) }));
vi.mock('@/lib/auth', () => ({
  useViewerId: () => 'viewer-1',
  useAuth: () => ({ profile: { id: 'viewer-1' }, session: null, isGuest: false }),
}));

const ledger = { txns: [], recurrings: [], currency: 'USD', today: '2026-12-17' } as never;
describe('HomeToday populated needs', () => {
  it('shows both directions of balances and honors side/currency filters', () => {
    state.people = [
      {
        person_key: 'asha',
        display_name: 'Asha',
        net: '4200',
        currency: 'USD',
        only_group_id: 'g1',
        member_id: 'm1',
        is_demo: false,
      },
      {
        person_key: 'ravi',
        display_name: 'Ravi',
        net: '-1800',
        currency: 'USD',
        only_group_id: 'g1',
        member_id: 'm2',
        is_demo: false,
      },
      { person_key: 'demo', display_name: 'Demo', net: '9900', currency: 'USD', is_demo: true },
    ];
    const all = text(<NeedsYouCard ledger={ledger} viewerId="v1" hidden={false} all />);
    expect(all).toContain('Asha');
    expect(all).toContain('Ravi');
    expect(all).not.toContain('Demo');
    expect(
      text(<NeedsYouCard ledger={ledger} viewerId="v1" hidden currency="EUR" only="owed" />),
    ).not.toContain('Asha');
    expect(text(<NeedsYouCard ledger={ledger} viewerId="v1" hidden only="owe" />)).toContain(
      'Ravi',
    );
  });
});
