import { formatMinor } from '@waves/core';

export interface ExportInclude {
  expenses: boolean;
  balances: boolean;
  settlements: boolean;
}
export interface ExportRow {
  section: string;
  date: string;
  description: string;
  currency: string;
  amount: string;
  from: string;
  to: string;
}
export interface ExportExpense {
  date: string;
  description: string;
  currency: string;
  amount: bigint | number | string;
}
export interface ExportSettlement {
  date: string;
  currency: string;
  amount: bigint | number | string;
  from: string;
  to: string;
}
export interface ExportBalance {
  currency: string;
  amount: bigint | number | string;
  member: string;
}
export function buildGroupExportRows(input: {
  include: ExportInclude;
  expenses: ExportExpense[];
  balances: ExportBalance[];
  settlements: ExportSettlement[];
}): ExportRow[] {
  const rows: ExportRow[] = [];
  if (input.include.expenses)
    for (const row of input.expenses)
      rows.push({
        section: 'Expense',
        date: row.date,
        description: row.description,
        currency: row.currency,
        amount: formatMinor(row.amount, row.currency),
        from: '',
        to: '',
      });
  if (input.include.balances)
    for (const row of input.balances)
      rows.push({
        section: 'Balance',
        date: '',
        description: row.member,
        currency: row.currency,
        amount: formatMinor(row.amount, row.currency),
        from: '',
        to: '',
      });
  if (input.include.settlements)
    for (const row of input.settlements)
      rows.push({
        section: 'Settlement',
        date: row.date,
        description: '',
        currency: row.currency,
        amount: formatMinor(row.amount, row.currency),
        from: row.from,
        to: row.to,
      });
  return rows;
}
