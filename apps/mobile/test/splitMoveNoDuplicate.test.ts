import { describe, expect, it } from 'vitest';

import { runOnce, planSplitMove } from '../src/lib/assistantInline';
import { runMove, type MoveIo, type MoveProgress } from '../src/lib/assistantMove';
import type { SavedState } from '../src/lib/followUpApply';
import type { AgentLocalData } from '../src/lib/voiceAgentPlan';

/**
 * Splitting a saved expense is a MOVE: the group entry is written, then the original
 * is removed, so there is one entry afterwards, never two. These run the real planner
 * and the real resumable move against an in-memory ledger.
 */
const saved: SavedState = {
  kind: 'personal',
  id: 'p1',
  groupId: null,
  description: 'Food',
  amount: 1000000n,
  currency: 'INR',
  category: 'food',
  categoryStated: true,
  date: '2026-12-20',
  notes: null,
  place: null,
  location: null,
  paymentMethod: null,
  payers: null,
  participants: [],
  hasReceipt: false,
  reimbursable: false,
};
const local: AgentLocalData = {
  groups: [
    {
      id: 'g',
      name: 'Trip',
      currency: 'INR',
      members: [
        { id: 'me', name: 'Me', isViewer: true, avatarUrl: null },
        { id: 'r', name: 'Ravi', isViewer: false, avatarUrl: null },
      ],
    },
  ],
};

function ledger() {
  const personal = new Map<string, string>([['p1', 'Food']]);
  const groups = new Map<string, string>();
  let failRemoveOnce = false;
  const io: MoveIo = {
    writeDestination: async (plan) => {
      if (plan.kind === 'toGroup') groups.set(plan.write.expenseId, 'Food');
      else personal.set(plan.recordId, 'Food');
    },
    removeSource: async (from) => {
      if (failRemoveOnce) {
        failRemoveOnce = false;
        throw new Error('offline');
      }
      personal.delete(from.id);
    },
    removeDestination: async (d) => {
      if (d.kind === 'group') groups.delete(d.id);
      else personal.delete(d.id);
    },
    completed: () => undefined,
  };
  return { personal, groups, io, failNextRemove: () => (failRemoveOnce = true) };
}
const total = (l: ReturnType<typeof ledger>): number => l.personal.size + l.groups.size;

describe('split an existing expense', () => {
  it('moves it: one entry afterwards, the original gone', async () => {
    const l = ledger();
    const plan = planSplitMove(saved, local, 'g', ['me', 'r'], 'new1');
    expect(plan).not.toBeNull();
    const ref: { current: MoveProgress | null } = { current: null };
    expect(await runMove(ref, plan!, saved, l.io)).toBe(true);
    expect(total(l)).toBe(1);
    expect(l.personal.has('p1')).toBe(false);
    expect([...l.groups.keys()]).toEqual(['new1']);
  });

  it('a failed removal then a retry still leaves one entry', async () => {
    const l = ledger();
    const plan = planSplitMove(saved, local, 'g', ['me', 'r'], 'new1')!;
    const ref: { current: MoveProgress | null } = { current: null };
    l.failNextRemove();
    expect(await runMove(ref, plan, saved, l.io)).toBe(false);
    expect(await runMove(ref, plan, saved, l.io)).toBe(true);
    expect(total(l)).toBe(1);
  });

  it('a double tap runs the move once', async () => {
    const l = ledger();
    const plan = planSplitMove(saved, local, 'g', ['me', 'r'], 'new1')!;
    const ref: { current: MoveProgress | null } = { current: null };
    const lock = { current: false };
    const go = () => runOnce(lock, () => runMove(ref, plan, saved, l.io));
    const [a, b] = await Promise.all([go(), go()]);
    expect([a.ran, b.ran].filter(Boolean)).toHaveLength(1);
    expect(total(l)).toBe(1);
  });

  it('changing the people after a half-done move takes the first copy back out', async () => {
    const l = ledger();
    const ref: { current: MoveProgress | null } = { current: null };
    l.failNextRemove();
    expect(await runMove(ref, planSplitMove(saved, local, 'g', ['me'], 'a')!, saved, l.io)).toBe(
      false,
    );
    expect(
      await runMove(ref, planSplitMove(saved, local, 'g', ['me', 'r'], 'b')!, saved, l.io),
    ).toBe(true);
    expect(total(l)).toBe(1);
    expect([...l.groups.keys()]).toEqual(['b']);
  });
});
