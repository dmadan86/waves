import { describe, expect, it } from 'vitest';

import type { ChildItem, ChildTerm, PersonalChild, PersonalTxn, SavePlan } from '@waves/core';

import {
  calendarYear,
  childTxns,
  dueSoon,
  itemProgress,
  kidSources,
  paidVsDue,
  planKidReminders,
  planStatus,
  saveDates,
  savedVsNeeded,
  schoolYear,
  setTermPaid,
  spendBy,
  startBefore,
  termNote,
  unpaidTerms,
  unpaidTotal,
  upcomingByMonth,
} from '@/lib/kidsPlan';

const term = (
  id: string,
  dueDate: string,
  amount: bigint | null,
  paidOn: string | null = null,
): ChildTerm => ({
  id,
  name: `T${id}`,
  dueDate,
  amount,
  paidOn,
  txnId: paidOn ? `x${id}` : null,
});

const plan = (over: Partial<SavePlan> = {}): SavePlan => ({
  target: 120_000n,
  dueDate: '2027-07-01',
  startFrom: '2027-01-01',
  cadence: 'monthly',
  nudge: true,
  termId: null,
  setAside: [],
  ...over,
});

const item = (over: Partial<ChildItem> = {}): ChildItem => ({
  id: 'fee',
  name: 'School fee',
  preset: 'school_fee',
  terms: [
    term('1', '2027-04-01', 50_000n, '2027-03-30'),
    term('2', '2027-09-01', 30_000n),
    term('3', '2028-01-05', null),
  ],
  remindDaysBefore: 15,
  plan: null,
  ...over,
});

const kid = (over: Partial<PersonalChild> = {}): PersonalChild => ({
  id: 'c1',
  name: 'Aarav',
  birthYear: null,
  birthDate: null,
  school: null,
  grade: null,
  yearStartMonth: 4,
  currency: 'INR',
  notes: null,
  customFields: [],
  items: [item()],
  ...over,
});

const txn = (date: string, amount: bigint, extra: Partial<PersonalTxn> = {}): PersonalTxn => ({
  id: `${date}:${amount}`,
  kind: 'expense',
  amount,
  currency: 'INR',
  category: 'other',
  note: null,
  date,
  loanId: null,
  recurringId: null,
  childId: 'c1',
  childFor: 'School fee',
  ...extra,
});

describe('terms', () => {
  it('lists unpaid terms soonest first and only those in their window as due soon', () => {
    const kids = [kid()];
    expect(unpaidTerms(kids, '2027-08-01').map((d) => d.term.id)).toEqual(['2', '3']);
    expect(dueSoon(kids, '2027-08-01')).toEqual([]);
    expect(dueSoon(kids, '2027-08-20').map((d) => [d.term.id, d.inDays])).toEqual([['2', 12]]);
    // Overdue stays visible for the grace period, then drops.
    expect(dueSoon(kids, '2027-10-01').map((d) => d.inDays)).toEqual([-30]);
    expect(dueSoon(kids, '2027-12-01')).toEqual([]);
  });
  it('counts progress and the unpaid total of known amounts', () => {
    expect(itemProgress(item())).toMatchObject({ paid: 1, total: 3, next: { id: '2' } });
    expect(unpaidTotal(item())).toBe(30_000n);
  });
  it('marks one term paid or unpaid without touching the others', () => {
    const paid = setTermPaid(item(), '2', { on: '2027-08-30', txnId: 'tx' });
    expect(paid.terms.map((t) => t.paidOn)).toEqual(['2027-03-30', '2027-08-30', null]);
    expect(paid.terms[1]?.txnId).toBe('tx');
    const back = setTermPaid(paid, '2', null);
    expect(back.terms[1]).toMatchObject({ paidOn: null, txnId: null });
  });
  it('writes a readable note', () => {
    expect(termNote('School fee', 'Term 1', 'Aarav')).toBe('School fee · Term 1 · Aarav');
    expect(termNote('Van', null, 'Aarav')).toBe('Van · Aarav');
  });
});

describe('save-up', () => {
  it('counts the saving days before the due date', () => {
    expect(saveDates('monthly', '2027-01-31', '2027-05-01')).toEqual([
      '2027-01-31',
      '2027-02-28',
      '2027-03-31',
      '2027-04-30',
    ]);
    expect(saveDates('weekly', '2027-01-01', '2027-01-20')).toEqual([
      '2027-01-01',
      '2027-01-08',
      '2027-01-15',
    ]);
  });
  it('spreads what is left over the periods left, rounding up', () => {
    // Jan..Jun: six months to save 1,200.00 → 200.00 a month.
    expect(planStatus(plan(), '2026-12-01')).toMatchObject({
      saved: 0n,
      remaining: 120_000n,
      periodsLeft: 6,
      perPeriod: 20_000n,
      started: false,
      done: false,
    });
    const s = planStatus(
      plan({ setAside: [{ id: 'a', date: '2027-01-02', amount: 20_001n }] }),
      '2027-03-15',
    );
    // 15 Mar, 15 Apr, 15 May, 15 Jun remain: 99,999 / 4 rounds up to 25,000.
    expect(s).toMatchObject({ saved: 20_001n, periodsLeft: 4, perPeriod: 25_000n, started: true });
    expect(s.progress).toBeCloseTo(0.166, 2);
  });
  it('asks for the rest at once when the due date has come, and is done when saved', () => {
    expect(planStatus(plan(), '2027-07-01')).toMatchObject({ periodsLeft: 1, perPeriod: 120_000n });
    const full = planStatus(
      plan({ setAside: [{ id: 'a', date: '2027-02-01', amount: 130_000n }] }),
      '2027-03-01',
    );
    expect(full).toMatchObject({ done: true, remaining: 0n, perPeriod: 0n, progress: 1 });
  });
  it('starts N months before the due date, never in the past', () => {
    expect(startBefore('2027-07-31', 3, '2027-01-01')).toBe('2027-04-30');
    expect(startBefore('2027-03-15', 12, '2027-01-01')).toBe('2027-01-01');
  });
});

describe('reminders', () => {
  const now = new Date(2027, 0, 1, 12).getTime();
  it('schedules a due reminder per unpaid term and the next save-up nudges', () => {
    const r = planKidReminders({
      children: [
        {
          ...kid({
            items: [
              item({
                plan: plan({ startFrom: '2027-02-01', dueDate: '2027-06-01', target: 40_000n }),
              }),
            ],
          }),
          space: 'g1',
        },
      ],
      now,
      today: '2027-01-01',
      itemName: (i) => i.name,
    });
    const due = r.filter((x) => x.kind === 'due');
    expect(due.map((x) => x.termName)).toEqual(['T2', 'T3']);
    expect(due[0]?.url).toBe('waves://kids/c1?space=g1');
    const save = r.filter((x) => x.kind === 'save');
    // Feb..May is four months for 400.00; only the next three are held at a time.
    expect(save).toHaveLength(3);
    expect(save.every((x) => x.amount === 10_000n)).toBe(true);
    expect(new Date(save[0]?.fireAt ?? 0).getDate()).toBe(1);
  });
  it('leaves out past moments, paid terms, quiet plans and finished plans', () => {
    const r = planKidReminders({
      children: [
        kid({
          items: [
            item({ terms: [term('9', '2026-12-01', 1n)], plan: plan({ nudge: false }) }),
            item({
              id: 'b',
              terms: [],
              plan: plan({ setAside: [{ id: 's', date: '2027-01-01', amount: 999_999n }] }),
            }),
          ],
        }),
      ],
      now,
      today: '2027-01-01',
      itemName: (i) => i.name,
    });
    expect(r).toEqual([]);
  });
});

describe('calendar sources', () => {
  it('turns unpaid terms into one-off due items with their amounts', () => {
    const s = kidSources([kid()], '2027-08-01', 'INR', (_c, i, t) => `${i.name} ${t.name}`, 'g1');
    expect(s.map((x) => [x.id, x.amount, x.nextDate, x.href])).toEqual([
      ['c1:fee:2', 30_000n, '2027-09-01', '/kids/c1?space=g1'],
      ['c1:fee:3', 0n, '2028-01-05', '/kids/c1?space=g1'],
    ]);
  });
});

describe('report', () => {
  const txns = [
    txn('2027-03-30', 50_000n),
    txn('2027-05-02', 2_000n, { childFor: 'Books' }),
    txn('2026-12-20', 9_000n, { childFor: null }),
    txn('2027-05-03', 700n, { currency: 'AED' }),
    txn('2027-05-04', 100n, { childId: 'other' }),
    txn('2027-05-05', 100n, { childId: null }),
  ];
  it('picks this child, or any child', () => {
    expect(childTxns(txns, 'c1')).toHaveLength(4);
    expect(childTxns(txns, null)).toHaveLength(5);
  });
  it('knows the school year and the calendar year', () => {
    expect(schoolYear('2027-03-10', 4)).toEqual({ from: '2026-04-01', to: '2027-03-31' });
    expect(schoolYear('2027-04-01', 4)).toEqual({ from: '2027-04-01', to: '2028-03-31' });
    expect(schoolYear('2027-05-01', 1)).toEqual({ from: '2027-01-01', to: '2027-12-31' });
    expect(calendarYear('2027-05-01')).toEqual({ from: '2027-01-01', to: '2027-12-31' });
  });
  it('totals by what it was for, in one currency', () => {
    const r = spendBy(childTxns(txns, 'c1'), schoolYear('2027-05-10', 4), 'INR', 'Other');
    expect(r.total).toBe(2_000n);
    const y = spendBy(
      childTxns(txns, 'c1'),
      { from: '2026-04-01', to: '2027-12-31' },
      'INR',
      'Other',
    );
    expect(y.rows).toEqual([
      { label: 'School fee', total: 50_000n },
      { label: 'Other', total: 9_000n },
      { label: 'Books', total: 2_000n },
    ]);
  });
  it('buckets the next 12 months, overdue in this one', () => {
    const m = upcomingByMonth([kid()], '2027-10-15', 'INR');
    expect(m).toHaveLength(12);
    expect(m[0]).toEqual({ month: '2027-10', total: 30_000n });
    expect(m[11]?.month).toBe('2028-09');
    expect(m.reduce((s, x) => s + x.total, 0n)).toBe(30_000n);
    expect(
      upcomingByMonth([kid({ currency: 'AED' })], '2027-10-15', 'INR').every((x) => x.total === 0n),
    ).toBe(true);
  });
  it('sets paid against due for the year, counting terms with no amount apart', () => {
    expect(paidVsDue([kid()], () => ({ from: '2027-04-01', to: '2028-03-31' }), 'INR')).toEqual({
      due: 80_000n,
      paid: 50_000n,
      unknown: 1,
    });
  });
  it('sets saved against needed', () => {
    const k = kid({
      items: [
        item({ plan: plan({ setAside: [{ id: 'a', date: '2027-01-02', amount: 30_000n }] }) }),
      ],
    });
    expect(savedVsNeeded([k], 'INR', '2027-02-01')).toEqual({
      saved: 30_000n,
      needed: 120_000n,
      plans: 1,
    });
  });
});
