import { describe, expect, it } from 'vitest';

import { e2ee } from '@waves/core';

import { E2eeSpace } from '../src/e2ee/space';
import type { E2eeOutboxRow, E2eeRecordRow } from '../src/sync/store';

const A = 'aaaaaaaa-0000-4000-8000-000000000001';
const B = 'bbbbbbbb-0000-4000-8000-000000000002';

class Io {
  records: E2eeRecordRow[] = [];
  sent: E2eeOutboxRow[] = [];
  async readE2eeRecords() {
    return this.records;
  }
  async readE2eePending() {
    return [] as [string, e2ee.PendingOp[]][];
  }
  async writeE2eeRecords(rows: readonly E2eeRecordRow[], outbox: readonly E2eeOutboxRow[] = []) {
    for (const r of rows) this.records = [...this.records.filter((x) => x.id !== r.id), r];
    this.sent.push(...outbox);
  }
  async writePending() {}
}
const clock = () => ({ now: () => Date.now(), newId: () => crypto.randomUUID() });

describe('Family money through the E2EE space (flag on path)', () => {
  it('add on A, deliver, see on B: same balances and settle-up; edit, settle, delete follow', async () => {
    const ioA = new Io();
    const ioB = new Io();
    const a = new E2eeSpace(ioA as never, clock());
    const b = new E2eeSpace(ioB as never, clock());
    const meA = { memberId: A, clockId: 'pa' };
    const ship = async (from: Io) => {
      const msgs = from.sent.splice(0);
      await b.applyIncoming(
        msgs.map((m) => ({
          groupId: m.groupId,
          senderMemberId: A,
          ops: (m.msg as { plaintext: { ops: e2ee.MergeOp[] } }).plaintext.ops,
        })),
      );
    };
    const expense = (amount: bigint, shares: Record<string, bigint>) =>
      e2ee.expenseRecordData({
        id: 'e1',
        description: 'Dinner',
        date: '2026-12-20',
        currency: 'INR',
        amount,
        payers: { [A]: amount },
        shares,
      });

    await a.upsert('g', meA, 'e1', 'expense', expense(1000n, { [A]: 500n, [B]: 500n }));
    await ship(ioA);
    const read = (s: E2eeSpace) =>
      Object.fromEntries(s.snapshot('g').map((r) => [r.id, r])) as e2ee.Store;
    expect(e2ee.familyBalances(read(b)).get('INR')?.get(B)).toBe(-500n);
    expect(e2ee.familySettleUp(read(b))).toEqual(e2ee.familySettleUp(read(a)));

    // Edit to an uneven split: B's phone follows.
    await a.upsert('g', meA, 'e1', 'expense', expense(1000n, { [A]: 250n, [B]: 750n }));
    // A partial settlement, confirmed.
    await a.upsert(
      'g',
      meA,
      's1',
      'settlement',
      e2ee.settlementRecordData({
        from_member_id: B,
        to_member_id: A,
        currency: 'INR',
        amount: 300n,
        date: '2026-12-21',
        status: 'confirmed',
      }),
    );
    await ship(ioA);
    expect(e2ee.familyBalances(read(b)).get('INR')?.get(B)).toBe(-450n);
    expect(e2ee.familyBalances(read(b))).toEqual(e2ee.familyBalances(read(a)));

    await a.del('g', meA, 'e1');
    await ship(ioA);
    // Only the (confirmed) settlement is left: B is owed 300, A owes 300.
    expect(e2ee.familyBalances(read(b)).get('INR')?.get(B)).toBe(300n);
  });
});
