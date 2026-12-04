import { describe, expect, it } from 'vitest';

import { companyEntryFromRow, entryDelta } from '../_shared/core.js';
import { downlevelEntryRow } from './index.ts';
import {
  oldBalance,
  oldEntryFromRow,
  oldOutstandingAdvance,
  oldWageBase,
} from './legacyCompanyMath.ts';

const M = 'm1';
const base = {
  group_id: 'g',
  member_id: M,
  paid_by_company: false,
  currency: 'INR',
  status: 'approved',
  direction: null,
  reimbursement_id: null,
  reimbursement_details: null,
  deleted_at: null,
};
const advance = {
  ...base,
  id: 'a1',
  entry_kind: 'advance',
  amount: 4200,
  occurred_on: '2026-11-01',
};
const writeoff = {
  ...base,
  id: 'w1',
  entry_kind: 'advance_writeoff',
  amount: 3200,
  occurred_on: '2026-12-04',
};
// Wage 10000 kept back 4000 (paid 6000), then 1500 of it paid later with no new period.
const part = {
  ...base,
  id: 'p1',
  entry_kind: 'wage_payment',
  amount: 6000,
  occurred_on: '2026-11-30',
  gross_minor: 10000,
  claims_minor: 0,
  recovery_minor: 0,
  period_start: '2026-11-01',
  period_end: '2026-11-30',
  wage_due_minor: 4000,
  due_paid_minor: null,
};
const duePay = {
  ...base,
  id: 'p2',
  entry_kind: 'wage_payment',
  amount: 1500,
  occurred_on: '2026-12-03',
  gross_minor: 0,
  claims_minor: 0,
  recovery_minor: 0,
  period_start: '2026-11-01',
  period_end: '2026-11-30',
  wage_due_minor: null,
  due_paid_minor: 1500,
};
// One line that recovers an advance, claims bata, pays 1000 of earlier due and keeps 700 back.
const mixed = {
  ...base,
  id: 'p3',
  entry_kind: 'wage_payment',
  amount: 7300,
  occurred_on: '2026-12-31',
  gross_minor: 9000,
  claims_minor: 1000,
  recovery_minor: 500,
  period_start: '2026-12-01',
  period_end: '2026-12-31',
  wage_due_minor: 700,
  due_paid_minor: 1000,
};

/** What the current app (which declares the cap and gets rows as stored) shows. */
const newBalance = (rows: Record<string, unknown>[]) =>
  rows.reduce((sum, r) => sum + entryDelta(companyEntryFromRow(r as never)), 0n);
const old = (rows: Record<string, unknown>[]) => rows.map(downlevelEntryRow);

describe('rows for a client without caps (builds 1.3.4 to 1.3.6)', () => {
  it('a part wage payment still shows what is owed, using the old app maths', () => {
    expect(oldBalance([part], M)).toBe(0n); // the bug: the raw row reads as nothing owed
    expect(oldBalance(old([part]), M)).toBe(4000n);
    expect(newBalance([part])).toBe(4000n);
  });

  it('paying some of it later brings the balance down in step', () => {
    expect(oldBalance(old([part, duePay]), M)).toBe(2500n);
    expect(oldBalance(old([part, duePay]), M)).toBe(newBalance([part, duePay]));
  });

  it('a line that does several things at once agrees with the current app', () => {
    const rows = [advance, mixed];
    expect(oldBalance(old(rows), M)).toBe(newBalance(rows));
  });

  it('a written-off advance clears what is owed without showing cash returned', () => {
    const projected = old([writeoff])[0] as Record<string, unknown>;
    expect(projected.entry_kind).toBe('wage_payment');
    expect(projected.direction).toBeNull();
    expect(oldBalance(old([advance, writeoff]), M)).toBe(-1000n);
    expect(oldBalance(old([advance, writeoff]), M)).toBe(newBalance([advance, writeoff]));
    // The advance is cleared as far as the old app can see too (it feeds the next wage run's recovery).
    const entries = old([advance, writeoff]).map(oldEntryFromRow);
    expect(oldOutstandingAdvance(entries, M, '9999-12-31')).toBe(1000n);
    // It is not a payment of wages: nothing is paid out and no wage base is added.
    expect(projected.amount).toBe(0);
    expect(oldWageBase(projected)).toBe(0n);
  });

  it('keeps the wage base, and sends no wage-due columns to a build that does not read them', () => {
    for (const r of [part, duePay, mixed]) {
      const projected = downlevelEntryRow(r);
      expect(oldWageBase(projected)).toBe(oldWageBase(r));
      expect(projected.wage_due_minor).toBeNull();
      expect(projected.due_paid_minor).toBeNull();
    }
  });

  it('leaves a plain wage payment, other kinds and string columns right', () => {
    const plain = { ...part, wage_due_minor: null };
    expect(downlevelEntryRow(plain)).toBe(plain);
    const expense = {
      ...base,
      id: 'x',
      entry_kind: 'expense',
      amount: 10,
      occurred_on: '2026-12-01',
    };
    expect(downlevelEntryRow(expense)).toBe(expense);
    const strings = { ...part, gross_minor: '10000', claims_minor: '0', wage_due_minor: '4000' };
    expect(oldBalance([downlevelEntryRow(strings)], M)).toBe(4000n);
  });
});
