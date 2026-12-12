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
  return (
    month >= 1 && month <= 12 && day >= 1 && new Date(Date.UTC(year, month, 0)).getUTCDate() >= day
  );
}

export function loanSchedule(principal: bigint, terms: LoanTerms): ScheduleRow[] {
  const count = instalmentCount(terms.tenureMonths, terms.frequency);
  if (principal <= 0n || count === 0 || terms.instalment <= 0n || !validDate(terms.startDate))
    return [];
  const period = monthsPerPeriod(terms.frequency);
  const i = (terms.rateBps / 10000) * (period / 12);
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
  if (instalment <= 0n)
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
  };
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
