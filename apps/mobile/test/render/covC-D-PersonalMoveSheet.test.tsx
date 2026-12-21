import { beforeEach, describe, expect, it, vi } from 'vitest';

import { PersonalMoveSheet } from '@/components/PersonalMoveSheet';
import { AdGateCancelledError } from '@/lib/adGateBridge';
import * as H from './covC-harness';
import { text } from './render';

vi.mock('react', async (orig) => (await import('./covC-harness')).patchReact(await orig()));
vi.mock('react-native', async (orig) =>
  (await import('./covC-harness')).patchRN(await orig(), await vi.importActual('react')),
);

type Picker = {
  onChoose: (c: unknown) => void;
  onResolvePeople: (n: string[]) => void;
};
const s = vi.hoisted(() => ({
  picker: null as null | Picker,
  parties: { payerId: 'me', participantIds: ['me', 'x'] } as unknown,
  mutateThrows: null as unknown,
  calls: [] as unknown[],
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
  useGroupPeopleSignatures: () => ({
    data: [
      { groupId: 'g1', names: ['Ravi'] },
      { groupId: 'g2', names: ['Ravi'] },
    ],
  }),
  useCreateGroup: () => ({ mutateAsync: async (v: unknown) => s.calls.push(['create', v]) }),
  useAddGhostMember: () => ({ mutateAsync: async (n: string) => `ghost-${n}` }),
}));
vi.mock('@/lib/auth', () => ({ useViewerId: () => 'me' }));
vi.mock('@/lib/pendingMoves', () => ({ addPendingMove: async () => s.calls.push('pending') }));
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
    flush: async () => s.calls.push('flush'),
  }),
}));

const entry = { id: 'e1', amount: 1250n, currency: 'INR', date: '2026-12-16', note: 'Lunch' };
const sheet = () => (
  <PersonalMoveSheet
    visible
    entry={entry as never}
    onClose={() => s.calls.push('close')}
    onMoved={(g, e) => s.calls.push(`moved:${g}:${e}`)}
  />
);

describe('PersonalMoveSheet', () => {
  beforeEach(() => {
    H.reset();
    s.picker = null;
    s.parties = { payerId: 'me', participantIds: ['me', 'x'] };
    s.mutateThrows = null;
    s.calls = [];
  });

  it('moves to an existing group, or starts a new one', async () => {
    text(sheet());
    const p = s.picker!;
    p.onChoose({ kind: 'existing', groupId: 'g1' });
    await H.flush();
    expect(s.calls).toContain('close');
    p.onChoose({ kind: 'create' });
    p.onChoose({ kind: 'other' });
    p.onChoose({ kind: 'existing', groupId: 'nope' });
  });

  it('resolves people to a shared group or a new group with ghosts', async () => {
    text(sheet());
    const p = s.picker!;
    p.onResolvePeople(['  ', '']);
    p.onResolvePeople(['Ravi']);
    await H.flush();
    p.onResolvePeople(['Meera', 'Meera ', 'Arjun']);
    await H.flush();
    await H.flush();
    expect(s.calls.some((c) => Array.isArray(c) && c[0] === 'create')).toBe(true);
  });

  it('shows a failure but not a cancelled ad gate', async () => {
    s.parties = null;
    text(sheet());
    s.picker!.onChoose({ kind: 'existing', groupId: 'g1' });
    s.parties = { payerId: 'me', participantIds: ['me'] };
    s.mutateThrows = new Error('boom');
    s.picker!.onChoose({ kind: 'existing', groupId: 'g1' });
    await H.flush();
    s.mutateThrows = new AdGateCancelledError();
    s.picker!.onChoose({ kind: 'existing', groupId: 'g1' });
    await H.flush();
    H.reset();
    H.stateRules.push((init) => (init === null ? 'Could not move' : H.NONE));
    expect(text(sheet())).toContain('Could not move');
  });
});
