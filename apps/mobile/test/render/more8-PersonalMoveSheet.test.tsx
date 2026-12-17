import { describe, expect, it, vi } from 'vitest';
import './setup-extra-more8';

import { PersonalMoveSheet } from '@/components/PersonalMoveSheet';
import { html } from './render';

const scenario = vi.hoisted(() => ({ groups: [] as any[], members: [] as any[] }));
vi.mock('@/data/hooks', () => ({
  useGroupLabeller: () => () => 'Group',
  useExpenseGroups: () => ({ data: scenario.groups }),
  useAllGroupMembers: () => scenario.members,
  useOneToOneGroupIds: () => ({ data: [] }),
  useGroupPeopleSignatures: () => ({ data: [] }),
  useCreateGroup: () => ({ mutateAsync: vi.fn() }),
  useAddGhostMember: () => ({ mutateAsync: vi.fn() }),
}));
vi.mock('@/lib/auth', () => ({
  useViewerId: () => 'me',
  useAuth: () => ({ profile: null, session: null, isGuest: false }),
}));
vi.mock('@/lib/guestGuard', () => ({
  useGuestGuard: () => ({ blockWrite: () => false }),
  usePersonalOffered: () => true,
}));
vi.mock('@/sync', () => ({ useSync: () => ({ mutate: vi.fn(), flush: vi.fn() }) }));

describe('PersonalMoveSheet', () => {
  it('shows the destination picker when moving a personal expense', () => {
    scenario.groups = [];
    scenario.members = [];
    const out = html(
      <PersonalMoveSheet
        visible
        entry={{
          id: 'e1',
          amount: 1250n,
          currency: 'INR',
          date: '2026-12-16',
          note: 'Lunch',
          category: 'food',
        }}
        onClose={() => {}}
        onMoved={() => {}}
      />,
    );
    expect(out).toMatch(/Lunch|Split with friends|Personal/i);
  });

  it('offers a matching group as a move destination', () => {
    scenario.groups = [
      { id: 'g1', name: 'Weekend trip', type: 'trip', default_currency: 'INR', archived_at: null },
    ];
    scenario.members = [
      { id: 'm1', group_id: 'g1', profile_id: 'me', role: 'admin', left_at: null },
    ];
    const out = html(
      <PersonalMoveSheet
        visible
        entry={{
          id: 'e2',
          amount: 1250n,
          currency: 'INR',
          date: '2026-12-16',
          note: null,
          category: null,
        }}
        onClose={() => {}}
        onMoved={() => {}}
      />,
    );
    expect(out).toContain('Group');
  });
});
