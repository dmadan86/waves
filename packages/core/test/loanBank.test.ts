import { describe, expect, it } from 'vitest';

import { fixedCosts } from '../src/forecast/baseline';
import { loanTermsOf } from '../src/personal/loanTerms';
import { decodeLoan, encodeLoan } from '../src/personal/types';

const bank = encodeLoan({
  direction: 'borrowed',
  counterpart: 'Icici Bank',
  principal: 10000000n,
  currency: 'INR',
  note: 'Home',
  startDate: '2026-12-12',
  status: 'active',
  kind: 'bank',
  loanType: 'home',
  rateBps: 900,
  tenureMonths: 12,
  frequency: 'monthly',
  autoDebit: 'HDFC savings',
  remindDays: 2,
  carried: { emiAmount: '875000' },
});

describe('bank loan blob', () => {
  it('round-trips the terms and keeps carried fields', () => {
    const back = decodeLoan('l1', bank);
    expect(back).toMatchObject({
      kind: 'bank',
      loanType: 'home',
      rateBps: 900,
      tenureMonths: 12,
      frequency: 'monthly',
      autoDebit: 'HDFC savings',
      remindDays: 2,
    });
    expect(back.carried).toEqual({ emiAmount: '875000' });
    expect(encodeLoan(back)).toEqual(bank);
  });

  it('reads an old loan as a friend loan with no terms', () => {
    const old = decodeLoan('l0', {
      direction: 'lent',
      counterpart: 'Ravi',
      principal: '500000',
      currency: 'INR',
      startDate: '2026-10-21',
      status: 'active',
    });
    expect(old.kind).toBe('friend');
    expect(old.rateBps).toBeUndefined();
    expect(loanTermsOf(old)).toBeNull();
    expect(encodeLoan(old)).not.toHaveProperty('kind');
  });
});

describe('forecast fixed costs from loans', () => {
  const loan = decodeLoan('l1', bank);
  it('adds unpaid instalments inside the window, fewer once one is paid', () => {
    const all = fixedCosts([], [], [], '2026-12-12', 100, 'INR', undefined, [loan]);
    expect(all.length).toBe(3);
    expect(all.every((f) => f.source === 'loan' && f.amount === 875000n)).toBe(true);
    const paid = fixedCosts(
      [],
      [],
      [{ loanId: 'l1' } as never],
      '2026-12-12',
      100,
      'INR',
      undefined,
      [loan],
    );
    expect(paid.length).toBe(2);
  });
  it('ignores lent, closed and other-currency loans', () => {
    for (const l of [
      { ...loan, direction: 'lent' as const },
      { ...loan, status: 'closed' as const },
      { ...loan, currency: 'USD' },
    ])
      expect(fixedCosts([], [], [], '2026-12-12', 100, 'INR', undefined, [l])).toEqual([]);
  });
});

describe('forecast with a co-borrower and prepayment', () => {
  const base = decodeLoan('l1', {
    ...bank,
    coBorrower: { name: 'Asha', sharePct: 40 },
  });
  it('counts only my share of each instalment', () => {
    const out = fixedCosts([], [], [], '2026-12-12', 100, 'INR', undefined, [base]);
    expect(out.every((f) => f.amount === 525000n)).toBe(true);
  });
  it('a prepayment shortens what is left to pay', () => {
    const pre = decodeLoan('l1', {
      ...bank,
      events: [{ id: 'e1', type: 'prepay', date: '2026-12-20', amount: '9000000', mode: 'tenure' }],
    });
    const out = fixedCosts([], [], [], '2026-12-12', 400, 'INR', undefined, [pre]);
    expect(out.length).toBeLessThan(12);
    expect(decodeLoan('l1', encodeLoan(pre)).events).toEqual(pre.events);
  });
});
