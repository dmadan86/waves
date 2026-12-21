// @vitest-environment happy-dom
import { act } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { PersonalMoveSheet } from '@/components/PersonalMoveSheet';
import { STRINGS_BY_LANGUAGE } from '@/i18n';
import { AdGateCancelledError } from '@/lib/adGateBridge';
import { flushAll, mount } from './covB-dom';

type Picker = { onChoose: (c: unknown) => void };
const s = vi.hoisted(() => ({
  picker: null as null | Picker,
  parties: { payerId: 'me', participantIds: ['me'] } as unknown,
  mutateThrows: null as unknown,
}));

vi.mock('@/components/DestinationPicker', () => ({
  DestinationPicker: (p: Picker) => {
    s.picker = p;
    return null;
  },
}));
vi.mock('@/data/hooks', () => ({
  useGroupLabeller: () => () => 'Group',
  useExpenseGroups: () => ({ data: [{ id: 'g1' }] }),
  useAllGroupMembers: () => [],
  useOneToOneGroupIds: () => ({ data: [] }),
  useGroupPeopleSignatures: () => ({ data: [] }),
  useCreateGroup: () => ({ mutateAsync: async () => undefined }),
  useAddGhostMember: () => ({ mutateAsync: async (n: string) => `ghost-${n}` }),
}));
vi.mock('@/lib/auth', () => ({ useViewerId: () => 'me' }));
vi.mock('@/lib/pendingMoves', () => ({ addPendingMove: async () => undefined }));
vi.mock('@/lib/personalMove', () => ({
  friendChoices: () => [],
  movableGroups: (g: unknown[]) => g,
  partiesFor: () => s.parties,
  pendingMoveFor: () => ({}),
  personalMoveWrite: () => ({}),
}));
vi.mock('@/sync', () => ({
  useSync: () => ({
    mutate: async () => {
      if (s.mutateThrows) throw s.mutateThrows;
      return 'cmid';
    },
    flush: async () => undefined,
  }),
}));

const en = STRINGS_BY_LANGUAGE.en;
const entry = { id: 'e1', amount: 1250n, currency: 'INR', date: '2026-12-16', note: 'Lunch' };

const choose = async () => {
  await act(async () => {
    s.picker!.onChoose({ kind: 'existing', groupId: 'g1' });
  });
  await flushAll();
};

describe('PersonalMoveSheet (stateful)', () => {
  beforeEach(() => {
    s.picker = null;
    s.parties = { payerId: 'me', participantIds: ['me'] };
    s.mutateThrows = null;
  });

  it('shows a failed move, clears it on retry, and stays quiet for a cancelled ad gate', async () => {
    const m = await mount(
      <PersonalMoveSheet visible entry={entry as never} onClose={vi.fn()} onMoved={vi.fn()} />,
    );
    expect(m.text()).not.toContain(en.household.moveFailed);

    // No parties for the group: refused before any write.
    s.parties = null;
    await choose();
    expect(m.text()).toContain(en.household.moveFailed);

    // An ordinary write failure.
    s.parties = { payerId: 'me', participantIds: ['me'] };
    s.mutateThrows = new Error('boom');
    await choose();
    expect(m.text()).toContain(en.household.moveFailed);

    // A cancelled ad gate: the retry clears the old error and sets none.
    s.mutateThrows = new AdGateCancelledError();
    await choose();
    expect(m.text()).not.toContain(en.household.moveFailed);
    await m.unmount();
  });
});
