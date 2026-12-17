import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderHook } from './support/fakeReact';

import { useSmsRowPlacement } from '../src/lib/useSmsRowPlacement';

vi.mock('react', async () => (await import('./support/fakeReact')).reactModule());
const state = vi.hoisted(() => ({
  toast: vi.fn(),
  mutate: vi.fn(),
  placePersonal: vi.fn(),
  settle: vi.fn(),
  reload: vi.fn(),
  create: vi.fn(),
  ghost: vi.fn(),
  block: false,
  plan: { writes: [{ captureId: 'cap-1', expenseId: 'exp-1', payload: { amount: 100 } }] },
}));
vi.mock('expo-crypto', () => ({ randomUUID: () => 'generated-id' }));
vi.mock('@waves/core', () => ({
  MutationKind: { ExpenseCreate: 'expense.create' },
  peopleSignatureKey: (names: string[]) => [...names].sort().join('|'),
}));
vi.mock('@/data/hooks', () => ({
  useExpenseGroups: () => ({
    data: [
      { id: 'g1', name: 'Trip', default_currency: 'INR' },
      { id: 'g2', name: 'Not mine' },
    ],
  }),
  useHomeSummary: () => ({
    membersFor: (id: string) => (id === 'g1' ? [{ id: 'm1', profile_id: 'viewer' }] : []),
  }),
  usePeopleBalances: () => ({
    data: [
      { person_key: 'p2', display_name: 'Alex', only_group_id: 'g1' },
      { person_key: 'p3', display_name: 'Sam', only_group_id: 'g2' },
    ],
  }),
  useOneToOneGroupIds: () => ({ data: new Set(['g1']) }),
  useGroupPeopleSignatures: () => ({ data: [] }),
  useCreateGroup: () => ({ mutateAsync: (...a: unknown[]) => state.create(...a) }),
  useAssignCapture: () => ({ mutateAsync: vi.fn() }),
  useCaptures: () => ({ data: [] }),
  useAddGhostMember: () => ({ mutateAsync: (...a: unknown[]) => state.ghost(...a) }),
}));
vi.mock('@/data/types', () => ({
  groupLabel: (g: { name: string }) => g.name,
  GroupType: { Other: 'other' },
  isViewer: (m: { profile_id?: string }, viewer: string | null) => Object.is(m.profile_id, viewer),
}));
vi.mock('@/i18n', () => ({
  plural: (_locale: string, _n: number, s: string) => s,
  useStrings: () => ({
    locale: 'en',
    t: { captures: { couldNotSave: 'Could not save' }, smsInbox: { placed: 'Placed {name}' } },
  }),
}));
vi.mock('@/lib/errors', () => ({ friendlyError: (_e: unknown, fallback: string) => fallback }));
vi.mock('@/lib/guestGuard', () => ({ useGuestGuard: () => ({ blockWrite: () => state.block }) }));
vi.mock('@/lib/captureBulkAssign', () => ({ planCaptureAssign: () => state.plan }));
vi.mock('@/lib/smsCaptureId', () => ({
  smsCaptureId: async (_owner: string, key: string) => `cap-${key}`,
}));
vi.mock('@/lib/smsMessages', () => ({ reloadMessages: (...a: unknown[]) => state.reload(...a) }));
vi.mock('@/lib/smsPlacement', () => ({
  smsRowAsCapture: (row: { dedupeKey: string }, owner: string, id: string) => ({
    id,
    owner,
    dedupeKey: row.dedupeKey,
    category: 'guess',
  }),
  splitPlaceable: (rows: unknown[]) => ({ placeable: rows }),
}));
vi.mock('@/lib/smsMessageStore', () => ({
  settleMessages: (...a: unknown[]) => state.settle(...a),
}));
vi.mock('@/lib/smsMessageTypes', () => ({ SmsSettlement: { Placed: 'placed' } }));
vi.mock('@/lib/toast', () => ({ useToast: () => ({ show: state.toast }) }));
vi.mock('@/lib/usePlaceInPersonal', () => ({
  usePlaceInPersonal:
    () =>
    (...a: unknown[]) =>
      state.placePersonal(...a),
}));
vi.mock('@/sync', () => ({ useSync: () => ({ mutate: (...a: unknown[]) => state.mutate(...a) }) }));

const row = { dedupeKey: 'row-1', currency: 'INR', amountMinor: 100 } as never;

describe('SMS row placement hook', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    state.block = false;
    state.mutate.mockResolvedValue(undefined);
    state.placePersonal.mockResolvedValue(['expense-1']);
    state.create.mockResolvedValue(undefined);
    state.ghost.mockResolvedValue('ghost-1');
    state.settle.mockResolvedValue(undefined);
    state.reload.mockResolvedValue(undefined);
  });
  it('filters groups to current membership and people to one-to-one groups', () => {
    const hook = renderHook(() => useSmsRowPlacement('owner', 'viewer'));
    expect(hook.result.current.assignableGroups.map((g: { id: string }) => g.id)).toEqual(['g1']);
    expect(hook.result.current.peopleChoices.map((p: { name: string }) => p.name)).toEqual([
      'Alex',
    ]);
    hook.unmount();
  });
  it('settles a personal placement and honors the chosen category', async () => {
    const hook = renderHook(() => useSmsRowPlacement('owner', 'viewer'));
    await expect(hook.result.current.placePersonal(row, { id: 'food', meta: null })).resolves.toBe(
      true,
    );
    expect(state.placePersonal).toHaveBeenCalledWith(
      expect.objectContaining({ items: [expect.objectContaining({ category: 'food' })] }),
    );
    expect(state.settle).toHaveBeenCalledWith('owner', ['row-1'], 'placed', expect.any(Function));
    hook.unmount();
  });
  it('creates a group expense and reports an unplaceable row', async () => {
    const hook = renderHook(() => useSmsRowPlacement('owner', 'viewer'));
    await expect(hook.result.current.chooseExistingGroup(row, 'g1')).resolves.toBe(true);
    expect(state.mutate).toHaveBeenCalledWith('expense.create', 'g1', { amount: 100 });
    state.plan = { writes: [] };
    // A second placement sees no writes and reports a safe error to the person.
    await expect(hook.result.current.chooseExistingGroup(row, 'g1')).resolves.toBe(false);
    expect(state.toast).toHaveBeenCalledWith('Could not save', 'negative');
    hook.unmount();
  });
});
