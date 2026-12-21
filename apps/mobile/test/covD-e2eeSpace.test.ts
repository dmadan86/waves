/** E2eeSpace lifecycle on a real in-memory store: retire → revive, backup restore guards, clear, listeners. */
import { describe, expect, it, vi } from 'vitest';

import { e2ee } from '@waves/core';

import { E2eeSpace, FORMER } from '../src/e2ee/space';
import { MemStore } from './e2eeFake';

vi.mock('expo-secure-store', () => ({}));
vi.mock('expo-crypto', () => ({}));

const me = { memberId: 'mA', clockId: 'ca' };
function make(owner: string | null = 'pA') {
  const store = new MemStore();
  let n = 0;
  const clock = { t: 1_700_000_000_000 };
  const space = new E2eeSpace(
    store as never,
    { now: () => (clock.t += 1000), newId: () => `id-${(n += 1)}` },
    () => owner,
  );
  return { store, space, clock };
}

describe('E2eeSpace', () => {
  it('notifies listeners, unsubscribes, and clear drops in-memory state', async () => {
    const { space } = make();
    const seen = vi.fn();
    const off = space.subscribe(seen);
    await space.upsert('g', me, 'r1', 'property', { name: 'Flat' }, 'property_added');
    expect(seen).toHaveBeenCalled();
    const v = space.version;
    off();
    seen.mockClear();
    space.clear();
    expect(seen).not.toHaveBeenCalled();
    expect(space.version).toBe(v + 1);
    expect(space.groupIds()).toEqual([]);
    expect(space.records('g')).toEqual([]);
  });

  it('upsert writes only changed fields, nulls dropped keys, refuses kind changes; del tombstones', async () => {
    const { space, store } = make();
    await space.upsert('g', me, 'r1', 'property', { name: 'Flat', city: 'Pune' });
    const outboxBefore = store.outbox.size;
    await space.upsert('g', me, 'r1', 'property', { name: 'Flat', city: 'Pune' });
    expect(store.outbox.size).toBe(outboxBefore); // nothing changed, nothing sent
    await space.upsert('g', me, 'r1', 'property', { name: 'Flat 2' });
    expect(space.records('g')[0]!.data).toEqual({ name: 'Flat 2', city: null });
    await expect(space.upsert('g', me, 'r1', 'tenant', { x: 1 })).rejects.toThrow(
      'cannot change kind',
    );
    // The owner rides on every outgoing message.
    const msgs = [...store.outbox.values()].map((o) => o.msg as { owner?: string; hint: unknown });
    expect(msgs.every((m) => m.owner === 'pA')).toBe(true);

    await space.del('g', me, 'nope'); // unknown: no-op
    await space.del('g', me, 'r1');
    expect(space.records('g')).toEqual([]);
    expect(space.snapshot('g')[0]!.deleted).toBeDefined();
  });

  it('a rent income is hinted as rent_recorded', async () => {
    const { space, store } = make(null);
    await space.upsert('g', me, 't1', 'txn', { kind: 'income', category: 'inc.rent', amount: 1 });
    const msg = [...store.outbox.values()][0]!.msg as { hint: string; owner?: string };
    expect(msg.hint).toBe('rent_recorded');
    expect(msg.owner).toBeUndefined();
  });

  it('retires a left group read-only and revives it on rejoin', async () => {
    const { space, store } = make();
    await space.upsert('g', me, 'r1', 'property', { name: 'Flat' });
    await space.retire('g', 'Our home', () => true, { mA: ['Asha', 0] });
    expect(space.hasFormer('g')).toBe(true);
    expect(space.liveGroupIds()).toEqual([]);
    expect(space.formerGroups()).toEqual([
      { groupId: `${FORMER}g`, name: 'Our home', members: { mA: ['Asha', 0] } },
    ]);
    await expect(space.upsert(`${FORMER}g`, me, 'x', 'property', {})).rejects.toThrow('read-only');
    await expect(space.del(`${FORMER}g`, me, 'r1')).rejects.toThrow('read-only');
    // Retiring again (former id / empty) is a no-op.
    await space.retire(`${FORMER}g`, 'x');
    await space.retire('nothing', 'x');

    // Revive: cancelled first, then for real.
    await space.revive('g', () => false);
    expect(space.hasFormer('g')).toBe(true);
    await space.revive('g');
    expect(space.hasFormer('g')).toBe(false);
    expect(space.records('g').map((r) => r.id)).toEqual(['r1']);
    expect([...store.records.values()].some((r) => r.groupId.startsWith(FORMER))).toBe(false);
    await space.revive('never-was');
  });

  it('backs up live and former groups and restores them; rejects malformed backups', async () => {
    const a = make();
    await a.space.upsert('g1', me, 'r1', 'property', { name: 'One' });
    await a.space.upsert('g2', me, 'r2', 'property', { name: 'Two' });
    await a.space.retire('g2', 'Old place');
    const backup = a.space.backupCouple((g) => `name-${g}`);
    expect(backup.map((b) => [b.groupId, b.name, b.former ?? false])).toEqual([
      ['g1', 'name-g1', false],
      ['g2', 'Old place', true],
    ]);

    const b = make();
    // g1 is still live for this account; g2 is not, so it comes back as a former copy.
    await b.space.restoreCouple(backup, ['g1']);
    expect(b.space.records('g1').map((r) => r.id)).toEqual(['r1']);
    expect(b.space.hasFormer('g2')).toBe(true);
    // Restoring never queues anything to send.
    expect(b.store.outbox.size).toBe(0);

    await expect(
      b.space.restoreCouple([{ groupId: 'g3', name: 'x', records: e2ee.encodeJson({}) }], []),
    ).rejects.toThrow('invalid couple backup');
    const bad = e2ee.encodeJson([
      { id: '', kind: 'property', createdBy: 'mA', fields: { name: ['x', '1:0:a'] } },
    ]);
    await expect(
      b.space.restoreCouple([{ groupId: 'g4', name: 'x', records: bad }], ['g4']),
    ).rejects.toThrow();
    // Not current: nothing happens.
    const c = make();
    await c.space.restoreCouple(backup, ['g1'], () => false);
    expect(c.space.groupIds()).toEqual([]);
  });

  it('load hydrates from the store and a stale load does not commit', async () => {
    const a = make();
    await a.space.upsert('g', me, 'r1', 'property', { name: 'Flat' });
    const b = new E2eeSpace(a.store as never, { now: () => 1, newId: () => 'x' });
    await b.load(() => false);
    expect(b.groupIds()).toEqual([]);
    const p = b.load();
    b.clear(); // a sign-out during the read wins
    await p;
    expect(b.groupIds()).toEqual([]);
    await b.load();
    expect(b.records('g').map((r) => r.id)).toEqual(['r1']);
    // The same list object until the group changes.
    expect(b.records('g')).toBe(b.records('g'));
    await b.drain();
  });

  it('applyIncoming merges partner ops, refuses a cancelled commit, and drops snapshot strangers', async () => {
    const { space } = make();
    expect(await space.applyIncoming([])).toBe(true);
    const put = (id: string, by: string): e2ee.MergeOp => ({
      op: 'put',
      id,
      kind: 'property',
      createdBy: by,
      fields: { name: [id, `1700000000000:0:${by}`] },
      create: true,
    });
    expect(
      await space.applyIncoming(
        [{ groupId: 'g', ops: [put('x', 'mB')], senderMemberId: 'mB' }],
        () => false,
      ),
    ).toBe(false);
    expect(
      await space.applyIncoming([{ groupId: 'g', ops: [put('x', 'mB')], senderMemberId: 'mB' }]),
    ).toBe(true);
    expect(space.records('g').map((r) => [r.id, r.created_by])).toEqual([['x', 'mB']]);
    // Trusted snapshot: keeps the known author, drops an unknown one.
    await space.applyIncoming([
      {
        groupId: 'g',
        ops: [put('x', 'mZ'), put('y', 'mStranger'), put('z', 'mA')],
        senderMemberId: '',
        trusted: true,
        authors: new Set(['mA', 'mB']),
      } as never,
    ]);
    expect(space.records('g').map((r) => [r.id, r.created_by])).toEqual([
      ['x', 'mB'],
      ['z', 'mA'],
    ]);
  });
});
