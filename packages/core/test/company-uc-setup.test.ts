// Area C core-level rows (docs/qa/company-usecases-2026-12.md): import, wage-day calendar, dashboard, export safety.
import { describe, expect, it } from 'vitest';

import {
  buildImportRows,
  companyEntryFromRow,
  countRows,
  dashboardStats,
  defaultDateOrder,
  detectImportDateOrder,
  matchColumns,
  parseImportDate,
  readTable,
  toCsv,
  workedDaysText,
  type CompanyEntry,
  type CompanyEntryRow,
  type ImportContext,
} from '../src';
import { safeCellText } from '../../../apps/mobile/src/data/companyExport';
import { escapeHtml } from '../../../apps/mobile/src/data/groupExportHtml';

const ctx = (over: Partial<ImportContext> = {}): ImportContext => ({
  entity: 'employee',
  groupId: 'g1',
  currency: 'INR',
  dialCode: '+91',
  existing: [],
  ...over,
});
let n = 0;
const e = (row: Partial<CompanyEntryRow> & { entry_kind: string; amount: string | number }): CompanyEntry =>
  companyEntryFromRow({
    id: `e${++n}`, group_id: 'g', member_id: 'emp', currency: 'INR', occurred_on: '2026-11-01',
    status: 'approved', created_at: `2026-11-01T00:00:${String(n % 60).padStart(2, '0')}Z`, ...row,
  });

describe('import', () => {
  it('C0029 40 workers from a CSV: preview counts new, duplicate, invalid', () => {
    const lines = ['Name,Phone,Daily Rate'];
    for (let i = 0; i < 36; i++) lines.push(`Worker ${i},98${String(10000000 + i)},${800 + i}`);
    lines.push('Worker 0 again,9810000000,800'); // duplicate phone
    lines.push(',9811111111,800'); // invalid: no name
    lines.push('Bad Phone,12,800'); // invalid phone
    lines.push('Bad Rate,9822222222,lots'); // invalid rate
    const table = readTable(lines.join('\n'));
    const mapping = matchColumns(table.rows[0] ?? [], 'employee');
    const body = table.rows.slice(1);
    const rows = buildImportRows(body, body.map((_, i) => i + 2), mapping, ctx());
    expect(body).toHaveLength(40);
    expect(countRows(rows)).toEqual({ added: 36, duplicates: 1, errors: 3 });
  });
  it('C0030 Tamil headers matched automatically', () => {
    expect(matchColumns(['பெயர்', 'தொலைபேசி'], 'employee')).toMatchObject({ name: 0, phone: 1 });
  });
  it('C0031 sheet where 3 phone numbers repeat: duplicates flagged and skipped', () => {
    const rows = buildImportRows(
      [['A', '9000000001'], ['B', '9000000001'], ['C', '9000000001'], ['D', '9000000002']],
      [2, 3, 4, 5], { name: 0, phone: 1 }, ctx());
    expect(rows.map((r) => r.status)).toEqual(['new', 'duplicate', 'duplicate', 'new']);
  });
  it('C0034 US sheet 03/04/2026: order is read by region or from the data, not always day-first', () => {
    expect(defaultDateOrder('US')).toBe('mdy');
    expect(defaultDateOrder('IN')).toBe('dmy');
    expect(parseImportDate('03/04/2026', 'mdy')).toBe('2026-03-04');
    expect(parseImportDate('03/04/2026', 'dmy')).toBe('2026-04-03');
    expect(detectImportDateOrder(['03/04/2026', '12/25/2026'], 'dmy')).toBe('mdy');
  });
});

describe('wage days and dashboard', () => {
  it('C0038 paid holidays on, paid leave off: wage days count holidays, not unpaid leave', () => {
    const rule = {
      holidays: [{ startDay: '2026-11-02', endDay: '2026-11-02' }],
      leave: [{ memberId: 'a', startDay: '2026-11-03', endDay: '2026-11-03', halfDay: false, kind: 'casual' as const, status: 'approved' as const }],
      paidHolidays: true,
      paidLeave: false,
    };
    expect(workedDaysText([], 'a', '2026-11-02', '2026-11-03', rule)).toBe('1');
    expect(workedDaysText([], 'a', '2026-11-02', '2026-11-03', { ...rule, paidLeave: true })).toBe('2');
    expect(workedDaysText([], 'a', '2026-11-02', '2026-11-03', { ...rule, paidHolidays: false })).toBe('');
  });
  it('C0131 Raju left owing a 3,000 advance: stays in Advances out on the dashboard', () => {
    const adv = e({ entry_kind: 'advance', amount: 3000, member_id: 'raju' });
    // the dashboard is computed over the viewer's people ids, which keep left people (history stays)
    const s = dashboardStats([adv], ['raju'], '2026-11-10');
    expect(s.advancesOutstanding).toBe(3000n);
    expect(s.advanceHolders).toBe(1);
  });
});

describe('export safety', () => {
  it('C1187 formula injection through a vendor name stored as text', () => {
    expect(safeCellText('=cmd|calc')).toBe("'=cmd|calc");
    expect(safeCellText('+1')).toBe("'+1");
    expect(safeCellText('-2')).toBe("'-2");
    expect(safeCellText('@SUM(A1)')).toBe("'@SUM(A1)");
    expect(safeCellText('Ravi Steel')).toBe('Ravi Steel');
    expect(toCsv([['=cmd']])).toBe("'=cmd");
  });
  it('C1188 HTML in a note is escaped in the PDF export', () => {
    expect(escapeHtml('<script>alert(1)</script>')).toBe('&lt;script&gt;alert(1)&lt;/script&gt;');
  });
});
