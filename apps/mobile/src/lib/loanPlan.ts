/** Which loan instalments to remind about, and when. Pure: the scheduling is in loanReminders. */
import {
  loanPaidCount,
  loanScheduleWithEvents,
  loanTermsOf,
  type PersonalLoan,
  type PersonalTxn,
} from '@waves/core';

const HOUR = 10;
const PER_LOAN = 3;
const LIMIT = 20;

export interface LoanReminder {
  readonly id: string;
  readonly fireAt: number;
  readonly name: string;
  readonly days: number;
}

/** Future reminders only, soonest first, a few per loan and at most `LIMIT` in all. */
export function planLoanReminders(
  loans: readonly PersonalLoan[],
  txns: readonly PersonalTxn[],
  now: number,
): LoanReminder[] {
  const out: LoanReminder[] = [];
  for (const loan of loans) {
    const terms = loanTermsOf(loan);
    if (!terms || loan.remindDays === undefined || loan.status !== 'active') continue;
    if (loan.direction !== 'borrowed') continue;
    const rows = loanScheduleWithEvents(loan.principal, terms, loan.events ?? []).slice(
      loanPaidCount(loan.id, txns),
    );
    let n = 0;
    for (const row of rows) {
      const [y, m, d] = shiftDays(row.date, -loan.remindDays).split('-').map(Number) as [
        number,
        number,
        number,
      ];
      const fireAt = new Date(y, m - 1, d, HOUR, 0, 0, 0).getTime();
      if (fireAt <= now) continue;
      out.push({
        id: `${loan.id}:${row.n}`,
        fireAt,
        name: loan.counterpart,
        days: loan.remindDays,
      });
      if (++n >= PER_LOAN) break;
    }
  }
  return out.sort((a, b) => a.fireAt - b.fireAt).slice(0, LIMIT);
}

function shiftDays(date: string, delta: number): string {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  const t = new Date(Date.UTC(y, m - 1, d + delta));
  return t.toISOString().slice(0, 10);
}
