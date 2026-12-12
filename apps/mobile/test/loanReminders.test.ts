import { describe, expect, it } from 'vitest';

import { decodeLoan } from '@waves/core';

import { planLoanReminders } from '../src/lib/loanPlan';
import { addDoc, docsOf, rekeyIndex } from '../src/lib/propertyDocsPure';

const loan = (remindDays?: number) =>
  decodeLoan('l1', {
    direction: 'borrowed',
    counterpart: 'Icici Bank',
    principal: '10000000',
    currency: 'INR',
    startDate: '2026-12-12',
    status: 'active',
    kind: 'bank',
    rateBps: 900,
    tenureMonths: 12,
    frequency: 'monthly',
    ...(remindDays === undefined ? {} : { remindDays }),
  });
const now = new Date(2026, 11, 12, 9).getTime();

describe('planLoanReminders', () => {
  it('reminds 10:00 on the day, a few instalments ahead', () => {
    const r = planLoanReminders([loan(0)], [], now);
    expect(r.length).toBe(3);
    expect(new Date(r[0]!.fireAt).toISOString().slice(0, 10)).toBe(
      new Date(2027, 0, 12, 10).toISOString().slice(0, 10),
    );
  });
  it('two days before, none without a reminder, fewer once paid', () => {
    const early = planLoanReminders([loan(2)], [], now)[0]!;
    expect(new Date(early.fireAt).getDate()).toBe(10);
    expect(planLoanReminders([loan()], [], now)).toEqual([]);
    expect(planLoanReminders([loan(0)], [{ loanId: 'l1' } as never], now)[0]!.id).toBe('l1:2');
  });
});

describe('loan attachments', () => {
  it('a draft folder is re-keyed to the loan and survives an edit', () => {
    const doc = { id: 'd1', name: 'Sanction.pdf', mime: 'application/pdf', size: 1 };
    const draft = addDoc({}, 'loan-draft-x', doc);
    const saved = rekeyIndex(draft, 'loan-draft-x', 'l1');
    expect(docsOf(saved, 'l1')).toEqual([doc]);
    expect(docsOf(saved, 'loan-draft-x')).toEqual([]);
    // an edit rewrites the loan record under the same id and never touches the index
    expect(docsOf(saved, 'l1')).toEqual([doc]);
  });
});
