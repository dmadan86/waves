import { daysInMonth } from '../time/calendar';
import { addToDate } from './compute';
import type { PersonalLoan } from './types';

export type LoanKind =
  'home' | 'personal' | 'vehicle' | 'education' | 'gold' | 'business' | 'other';
export const LOAN_KINDS = [
  'home',
  'personal',
  'vehicle',
  'education',
  'gold',
  'business',
  'other',
] as const;

export type LoanFrequency = 'monthly' | 'quarterly' | 'halfyearly' | 'yearly';
export type InterestType = 'reducing' | 'flat';
export const LOAN_FREQUENCIES = ['monthly', 'quarterly', 'halfyearly', 'yearly'] as const;

export function monthsPerPeriod(f: LoanFrequency): 1 | 3 | 6 | 12 {
  switch (f) {
    case 'monthly':
      return 1;
    case 'quarterly':
      return 3;
    case 'halfyearly':
      return 6;
    case 'yearly':
      return 12;
  }
}

export function instalmentCount(tenureMonths: number, f: LoanFrequency): number {
  if (!Number.isFinite(tenureMonths) || tenureMonths <= 0) return 0;
  return Math.ceil(tenureMonths / monthsPerPeriod(f));
}

function roundHalfUp(value: number): bigint {
  return BigInt(Math.floor(value + 0.5));
}

// Compounding uses Number and is exact for balances below 2^53 minor units.
export function calcInstalment(
  principal: bigint,
  rateBps: number,
  tenureMonths: number,
  f: LoanFrequency,
  interestType: InterestType = 'reducing',
): bigint {
  const n = instalmentCount(tenureMonths, f);
  if (principal <= 0n || n === 0) return 0n;
  if (interestType === 'flat') {
    const years = tenureMonths / 12;
    const total = Number(principal) + Number(principal) * (rateBps / 10000) * years;
    return roundHalfUp(total / n);
  }
  const i = (rateBps / 10000) * (monthsPerPeriod(f) / 12);
  if (i === 0) return (principal * 2n + BigInt(n)) / (2n * BigInt(n));
  const factor = (1 + i) ** n;
  return roundHalfUp((Number(principal) * (i * factor)) / (factor - 1));
}

export interface LoanTerms {
  rateBps: number;
  tenureMonths: number;
  frequency: LoanFrequency;
  instalment: bigint;
  startDate: string;
  interestType?: InterestType;
  bullet?: boolean;
}

export interface ScheduleRow {
  n: number;
  date: string;
  payment: bigint;
  interest: bigint;
  principalPart: bigint;
  balance: bigint;
}

function validDate(date: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const [year, month, day] = date.split('-').map(Number) as [number, number, number];
  return month >= 1 && month <= 12 && day >= 1 && daysInMonth(year, month) >= day;
}

export function loanSchedule(principal: bigint, terms: LoanTerms): ScheduleRow[] {
  const count = instalmentCount(terms.tenureMonths, terms.frequency);
  if (principal <= 0n || count === 0 || terms.instalment <= 0n || !validDate(terms.startDate))
    return [];
  const period = monthsPerPeriod(terms.frequency);
  const i = (terms.rateBps / 10000) * (period / 12);
  if (terms.bullet) {
    const interest = roundHalfUp(
      Number(principal) * (terms.rateBps / 10000) * (terms.tenureMonths / 12),
    );
    return [
      {
        n: count,
        date: addToDate(terms.startDate, 'monthly', period * count),
        payment: principal + interest,
        interest,
        principalPart: principal,
        balance: 0n,
      },
    ];
  }
  if (terms.interestType === 'flat') {
    const totalInterest = roundHalfUp(
      Number(principal) * (terms.rateBps / 10000) * (terms.tenureMonths / 12),
    );
    const regularInterest = totalInterest / BigInt(count);
    let interestRemainder = totalInterest;
    let balance = principal;
    const rows: ScheduleRow[] = [];
    for (let n = 1; n <= count; n += 1) {
      const interest = n === count ? interestRemainder : regularInterest;
      interestRemainder -= interest;
      const payment = n === count ? balance + interest : terms.instalment;
      const principalPart = payment > interest ? payment - interest : 0n;
      balance = n === count ? 0n : balance > principalPart ? balance - principalPart : 0n;
      rows.push({
        n,
        date: addToDate(terms.startDate, 'monthly', period * n),
        payment,
        interest,
        principalPart,
        balance,
      });
    }
    return rows;
  }
  let balance = principal;
  const rows: ScheduleRow[] = [];
  for (let n = 1; n <= count && balance > 0n; n += 1) {
    const interest = roundHalfUp(Number(balance) * i);
    const due = balance + interest;
    const payment = n === count || due <= terms.instalment ? due : terms.instalment;
    const principalPart = payment - interest;
    balance -= principalPart;
    rows.push({
      n,
      date: addToDate(terms.startDate, 'monthly', period * n),
      payment,
      interest,
      principalPart,
      balance: balance < 0n ? 0n : balance,
    });
  }
  return rows;
}

export function loanTermsOf(loan: PersonalLoan): LoanTerms | null {
  if (loan.kind !== 'bank' || !(loan.tenureMonths! > 0) || !loan.startDate) return null;
  const rateBps = loan.rateBps ?? 0;
  const frequency = loan.frequency ?? 'monthly';
  let instalment = 0n;
  try {
    const carried = loan.carried?.emiAmount;
    if (carried !== undefined && carried !== null) {
      const parsed = BigInt(carried as string | number | bigint);
      if (parsed > 0n) instalment = parsed;
    }
  } catch {
    /* malformed carried values fall back to calculated terms */
  }
  const bullet = (loan as { repayment?: string }).repayment === 'atEnd';
  if (bullet) {
    const months = loan.tenureMonths!;
    const interest = roundHalfUp(Number(loan.principal) * (rateBps / 10000) * (months / 12));
    instalment = loan.principal + interest;
  } else if (instalment <= 0n)
    instalment = calcInstalment(
      loan.principal,
      rateBps,
      loan.tenureMonths!,
      frequency,
      loan.interestType ?? 'reducing',
    );
  return {
    rateBps,
    tenureMonths: loan.tenureMonths!,
    frequency,
    instalment,
    startDate: loan.startDate,
    interestType: loan.interestType,
    bullet,
  };
}

export type LoanEvent = { id: string; date: string } & (
  | { type: 'prepay'; amount: bigint; mode: 'tenure' | 'emi' }
  | { type: 'rate'; rateBps: number; mode: 'emi' | 'tenure' }
);

export function loanScheduleWithEvents(
  principal: bigint,
  terms: LoanTerms,
  events: readonly LoanEvent[],
): ScheduleRow[] {
  if (events.length === 0 || terms.bullet) return loanSchedule(principal, terms);
  const count = instalmentCount(terms.tenureMonths, terms.frequency);
  if (principal <= 0n || count === 0 || terms.instalment <= 0n || !validDate(terms.startDate))
    return [];
  const period = monthsPerPeriod(terms.frequency),
    cap = 2 * count + 1200;
  const pending = [...events].sort((a, b) => a.date.localeCompare(b.date));
  const rows: ScheduleRow[] = [];
  let balance = principal,
    rate = terms.rateBps,
    payment = terms.instalment,
    cursor = 0;
  while (balance > 0n && rows.length < cap) {
    const n = rows.length + 1;
    const date = addToDate(terms.startDate, 'monthly', period * n);
    const interest = roundHalfUp((Number(balance) * (rate / 10000) * period) / 12);
    const due = balance + interest;
    const paid = due < payment ? due : payment;
    const principalPart = paid - interest;
    balance = principalPart >= balance ? 0n : balance - principalPart;
    rows.push({ n, date, payment: paid, interest, principalPart, balance });
    while (cursor < pending.length && pending[cursor]!.date <= date && balance > 0n) {
      const event = pending[cursor++]!;
      const remaining = Math.max(1, count - rows.length);
      if (event.type === 'prepay') {
        const amount = event.amount > balance ? balance : event.amount > 0n ? event.amount : 0n;
        balance -= amount;
        const last = rows[rows.length - 1]!;
        rows[rows.length - 1] = { ...last, principalPart: last.principalPart + amount, balance };
        if (event.mode === 'emi' && balance > 0n)
          payment = calcInstalment(balance, rate, remaining * period, terms.frequency);
      } else {
        rate = event.rateBps;
        if (event.mode === 'emi' && balance > 0n)
          payment = calcInstalment(balance, rate, remaining * period, terms.frequency);
      }
    }
    if (rows.length === cap && balance > 0n) {
      const last = rows[rows.length - 1]!;
      const extra = balance;
      rows[rows.length - 1] = {
        ...last,
        payment: last.payment + extra,
        principalPart: last.principalPart + extra,
        balance: 0n,
      };
    }
  }
  return rows;
}

export function myShare(amount: bigint, sharePct: number): bigint {
  const pct = Number.isNaN(sharePct) ? 0 : Math.max(0, Math.min(100, sharePct));
  const numerator = BigInt(Math.round((100 - pct) * 1000000));
  return (amount * numerator * 2n + 100000000n) / 200000000n;
}

export interface PayoffLoan {
  id: string;
  balance: bigint;
  rateBps: number;
  instalment: bigint;
}
export function payoffPlan(
  loans: readonly PayoffLoan[],
  extraPerMonth: bigint,
  strategy: 'snowball' | 'avalanche',
): { order: string[]; months: number; totalInterest: bigint } {
  const states = loans.map((loan) => ({
    ...loan,
    balance: loan.balance > 0n ? loan.balance : 0n,
    cleared: false,
  }));
  const order: string[] = [];
  let totalInterest = 0n;
  for (let month = 1; month <= 1200; month++) {
    if (states.every((x) => x.balance === 0n)) return { order, months: month - 1, totalInterest };
    const interest = states.map((x) =>
      x.balance > 0n ? roundHalfUp((Number(x.balance) * x.rateBps) / 120000) : 0n,
    );
    states.forEach((x, i) => {
      if (x.balance > 0n) {
        x.balance += interest[i]!;
        totalInterest += interest[i]!;
        const pay = x.instalment < x.balance ? x.instalment : x.balance;
        x.balance -= pay;
      }
    });
    let extra = extraPerMonth > 0n ? extraPerMonth : 0n;
    for (const x of states) if (x.cleared) extra += x.instalment;
    while (extra > 0n) {
      const active = states
        .filter((x) => x.balance > 0n)
        .sort((a, b) =>
          strategy === 'snowball'
            ? a.balance < b.balance
              ? -1
              : a.balance > b.balance
                ? 1
                : a.id.localeCompare(b.id)
            : a.rateBps > b.rateBps
              ? -1
              : a.rateBps < b.rateBps
                ? 1
                : a.id.localeCompare(b.id),
        );
      const target = active[0];
      if (!target) break;
      const paid = extra < target.balance ? extra : target.balance;
      target.balance -= paid;
      extra -= paid;
    }
    for (const x of states)
      if (!x.cleared && x.balance === 0n) {
        x.cleared = true;
        order.push(x.id);
      }
  }
  return { order, months: 1200, totalInterest };
}

export function loanPaidCount(loanId: string, txns: readonly { loanId?: string | null }[]): number {
  return txns.filter((txn) => txn.loanId === loanId).length;
}

export interface LoanSummary {
  instalment: bigint;
  next: ScheduleRow | null;
  balance: bigint;
  left: number;
  totalInterest: bigint;
}

export function loanSummary(principal: bigint, terms: LoanTerms, paid: number): LoanSummary {
  const rows = loanSchedule(principal, terms);
  const countPaid = Number.isFinite(paid)
    ? Math.min(rows.length, Math.max(0, Math.floor(paid)))
    : 0;
  return {
    instalment: terms.instalment,
    next: rows[countPaid] ?? null,
    balance: countPaid === 0 ? principal : (rows[countPaid - 1]?.balance ?? 0n),
    left: rows.length - countPaid,
    totalInterest: rows.reduce((sum, row) => sum + row.interest, 0n),
  };
}
