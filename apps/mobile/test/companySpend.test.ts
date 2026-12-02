import type { CompanyEntry } from '@waves/core';
import { describe, expect, it } from 'vitest';

import { STRINGS_BY_LANGUAGE } from '../src/i18n';
import { companySpendAnswer } from '../src/lib/voiceCompany';

const entry = (id: string, memberId: string, category: string, amount: bigint, on: string) =>
  ({
    id,
    memberId,
    paidByCompany: false,
    kind: 'expense',
    category,
    amount,
    currency: 'INR',
    occurredOn: on,
    status: 'approved',
    deleted: false,
  }) as unknown as CompanyEntry;

const base = {
  today: '2026-12-02',
  entries: [
    entry('1', 'm-ravi', 'fuel', 200000n, '2026-12-01'),
    entry('2', 'm-ravi', 'food', 50000n, '2026-12-01'),
    entry('3', 'm-suresh', 'fuel', 300000n, '2026-12-02'),
    entry('4', 'm-suresh', 'fuel', 900000n, '2026-11-02'),
  ],
  currency: 'INR',
  locale: 'en-IN',
  names: new Map([
    ['m-ravi', 'Ravi'],
    ['m-suresh', 'Suresh'],
  ]),
  categoryName: (key: string) => key,
  strings: STRINGS_BY_LANGUAGE.en.company,
};
const owner = { meId: 'm-owner', isAdmin: true };
const ask = (text: string, as: { meId: string; isAdmin: boolean }) =>
  companySpendAnswer({ ...base, ...as, text });

describe('companySpendAnswer', () => {
  it('totals a category for an owner or manager', () => {
    expect(ask('how much did we spend on fuel this month', owner)).toMatch(
      /^Total spent on fuel: ₹5,000 · /,
    );
  });
  it('names who spent most', () => {
    expect(ask('who spent the most this month', owner)).toContain('Suresh spent the most: ₹3,000');
  });
  it('answers an employee from their own entries only, never naming a colleague', () => {
    const own = { meId: 'm-ravi', isAdmin: false };
    expect(ask('how much did we spend on fuel this month', own)).toContain(
      'You spent ₹2,000 on fuel',
    );
    const top = ask('who spent the most this month', own);
    expect(top).toContain('You spent ₹2,500');
    expect(top).not.toContain('Suresh');
  });
  it('says so when there is nothing, and leaves other sentences alone', () => {
    expect(ask('spend on office last month', owner)).toMatch(/^No spending found/);
    expect(ask('diesel 2200', owner)).toBeNull();
  });
  it('has the strings in every language', () => {
    for (const language of ['en', 'hi', 'ta', 'ar'] as const) {
      const company = STRINGS_BY_LANGUAGE[language].company;
      expect(company.voiceSpendAll).toContain('{amount}');
      expect(company.voiceSpendAllCat).toContain('{category}');
      expect(company.voiceSpendTop).toContain('{name}');
    }
  });
});
