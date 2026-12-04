import { describe, expect, it } from 'vitest';
import { companyEntryFromRow, leavingSettlement, outstandingAdvance, owedByMember } from '../src';

const row = (id: string, member: string, kind: string, amount: string, extra = {}) =>
  companyEntryFromRow({
    id,
    group_id: 'g',
    member_id: member,
    paid_by_company: false,
    entry_kind: kind,
    category: 'travel',
    amount,
    currency: 'INR',
    occurred_on: '2026-10-05',
    status: 'approved',
    ...extra,
  });

describe('owedByMember', () => {
  it('lists only people the company owes, net, skipping other ids and deleted rows', () => {
    const e = [
      row('a', 'm1', 'expense', '500'),
      row('b', 'm1', 'expense', '700'),
      row('c', 'm2', 'expense', '900'),
      row('d', 'm3', 'expense', '100', { deleted_at: '2026-10-06T00:00:00Z' }),
    ];
    const owed = owedByMember(e, ['m1', 'm3']);
    expect(owed.get('m1')).toBe(1200n);
    expect(owed.has('m2')).toBe(false);
    expect(owed.has('m3')).toBe(false);
    expect(owedByMember([], ['m1']).size).toBe(0);
  });
});

describe('leavingSettlement and write-offs', () => {
  it('shows one side only, and a write-off moves what they owe to nothing', () => {
    const adv = row('a', 'm1', 'advance', '4200');
    const claim = row('b', 'm1', 'expense', '1000');
    expect(leavingSettlement([adv, claim], 'm1')).toEqual({
      companyOwes: 0n,
      theyOwe: 3200n,
      writeOffMax: 3200n,
    });
    const off = row('c', 'm1', 'advance_writeoff', '3200');
    expect(leavingSettlement([adv, claim, off], 'm1')).toEqual({
      companyOwes: 0n,
      theyOwe: 0n,
      writeOffMax: 0n,
    });
    expect(outstandingAdvance([adv, claim, off], 'm1', '9999-12-31')).toBe(1000n);
    expect(leavingSettlement([claim], 'm1').companyOwes).toBe(1000n);
  });
});
