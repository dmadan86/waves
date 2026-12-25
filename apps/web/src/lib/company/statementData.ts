import {
  formatCompanyStatement,
  minorUnitExponent,
  type CurrencyCode,
  type CompanyEntry,
  type CompanyStatement,
} from '@waves/core';

import { fillText } from './wagesStrings';
import type { CompanyStrings } from '@/i18n-company';

/** shortcut: web has no custom-tag hook yet, so a tag key reads as its words; upgrade when tags are ported. */
export function kindLabel(s: CompanyStrings['wages'], entry: CompanyEntry): string {
  switch (entry.kind) {
    case 'expense':
      return entry.category ? entry.category.replace(/[_-]+/g, ' ') : s.kOther;
    case 'allowance':
      return s.kBata;
    case 'advance':
      return s.kAdvance;
    case 'advance_writeoff':
      return s.kWriteoff;
    case 'wages':
    case 'wage_payment':
      return s.kWages;
    case 'allocation':
      return s.kAllocation;
    case 'pool_return':
      return s.kPoolReturn;
    case 'pool_adjustment':
      return s.kPoolAdjustment;
    case 'pool_request':
      return s.kAsk;
    case 'reimbursement':
      return entry.direction === 'employee_to_company' ? s.kCashReturned : s.kReimbursement;
  }
}

export function statementText(
  statement: CompanyStatement,
  company: string,
  employee: string,
  fmt: (minor: bigint) => string,
): string {
  return formatCompanyStatement(statement, { company, employee, money: fmt });
}

const csvCell = (v: string): string => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);

/** Date, type, note, amount, running balance: plain numbers so a spreadsheet can add them. */
export function statementCsv(
  statement: CompanyStatement,
  currency: string,
  s: CompanyStrings['wages'],
): string {
  const minorUnit = (m: bigint): string => {
    const exp = minorUnitExponent(currency as CurrencyCode);
    const neg = m < 0n;
    const digits = (neg ? -m : m).toString().padStart(exp + 1, '0');
    const out = exp ? `${digits.slice(0, -exp)}.${digits.slice(-exp)}` : digits;
    return neg ? `-${out}` : out;
  };
  const rows = statement.rows.map(({ entry, delta, running }) =>
    [entry.occurredOn, kindLabel(s, entry), entry.note ?? '', minorUnit(delta), minorUnit(running)]
      .map(csvCell)
      .join(','),
  );
  return ['Date,Type,Note,Amount,Balance', ...rows].join('\n');
}

export function saveText(name: string, mime: string, text: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: mime }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}

export { fillText };
