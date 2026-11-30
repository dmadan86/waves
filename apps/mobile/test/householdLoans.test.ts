import { decodeTxn, loanOutstanding, type PersonalLoan } from '@waves/core';
import { describe, expect, it } from 'vitest';

import { buildActionSections, type ActionsContext } from '../src/lib/allActions';
import { loanPaymentRecord } from '../src/lib/loanPayment';

const loan = (direction: PersonalLoan['direction']): PersonalLoan => ({
  id: 'l1',
  direction,
  counterpart: 'Bank',
  principal: 100_000n,
  currency: 'INR',
  note: null,
  startDate: '2026-01-01',
  status: 'active',
  synced: null,
});

describe('household loan repayments', () => {
  it('a borrowed loan is repaid with money out, linked and uncategorised', () => {
    const txn = decodeTxn('t1', loanPaymentRecord(loan('borrowed'), 25_000n, '2026-12-01'));
    expect(txn).toMatchObject({ kind: 'expense', amount: 25_000n, loanId: 'l1', category: null });
  });

  it('a lent loan is repaid with money in, and the balance shrinks', () => {
    const l = loan('lent');
    const txn = decodeTxn('t1', loanPaymentRecord(l, 40_000n, '2026-12-01'));
    expect(txn.kind).toBe('income');
    expect(loanOutstanding(l, [txn])).toBe(60_000n);
  });

  it('the Family section of All actions opens loans inside the space', () => {
    const ctx = {
      family: [{ id: 'h1', type: 'home', name: 'Home' }],
    } as unknown as ActionsContext;
    const tiles = buildActionSections(ctx).find((s) => s.id === 'family:h1')!.tiles;
    const target = tiles.find((t) => t.key === 'loans')?.target;
    expect(target).toEqual({ kind: 'route', href: '/personal/loans?space=h1' });
  });
});
