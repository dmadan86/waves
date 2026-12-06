import { describe, expect, it } from 'vitest';
import {
  buildGroupExportRows,
  csvCell,
  neutraliseCell,
  renderExportHtml,
  safeRows,
} from '../src/lib/groupExport';

describe('buildGroupExportRows', () => {
  it('respects section toggles and formats bigint minor units without precision loss', () => {
    const rows = buildGroupExportRows({
      include: { expenses: true, balances: false, settlements: false },
      expenses: [
        { date: '2026-12-07', description: 'Large', currency: 'INR', amount: 9007199254740993n },
      ],
      balances: [],
      settlements: [],
    });
    expect(rows[0]?.amount).toBe('90,071,992,547,409.93');
  });
});

describe('spreadsheet safety and totals', () => {
  it('prefixes a quote on every formula starter', () => {
    for (const start of ['=', '+', '-', '@', '\t', '\r'])
      expect(neutraliseCell(`${start}SUM(A1)`)).toBe(`'${start}SUM(A1)`);
    expect(neutraliseCell('Dinner')).toBe('Dinner');
    expect(neutraliseCell(' =1+1')).toBe("' =1+1");
    expect(neutraliseCell('-12.50')).toBe('-12.50');
    expect(neutraliseCell('-1+2')).toBe("'-1+2");
    expect(csvCell('=HYPERLINK("x")')).toBe(`"'=HYPERLINK(""x"")"`);
  });

  it('neutralises every text cell of the rows used for Excel', () => {
    const [row] = safeRows(
      buildGroupExportRows({
        include: { expenses: true, balances: false, settlements: false },
        expenses: [{ date: '2026-12-07', description: '=1+1', currency: 'INR', amount: 100n }],
        balances: [],
        settlements: [],
      }),
    );
    expect(row?.description).toBe("'=1+1");
  });

  it('keeps each currency on its own rows and totals each one', () => {
    const rows = buildGroupExportRows({
      include: { expenses: true, balances: false, settlements: true },
      expenses: [
        { date: 'd', description: 'a', currency: 'INR', amount: 10000n },
        { date: 'd', description: 'b', currency: 'USD', amount: 500n },
        { date: 'd', description: 'c', currency: 'INR', amount: 5000n },
      ],
      balances: [],
      settlements: [{ date: 'd', currency: 'USD', amount: 100n, from: 'A', to: 'B' }],
    });
    const totals = rows
      .filter((row) => row.kind === 'total')
      .map((row) => `${row.section}:${row.amount} ${row.currency}`);
    expect(totals).toEqual([
      'Total Expense:150.00 INR',
      'Total Expense:5.00 USD',
      'Total Settlement:1.00 USD',
    ]);
  });

  it('escapes HTML and sets direction for the printable statement', () => {
    const html = renderExportHtml(
      [
        {
          kind: 'expense',
          section: 'Expense',
          date: '',
          description: '<b>x</b>',
          currency: 'INR',
          amount: '1.00',
          from: '',
          to: '',
        },
      ],
      {
        title: 'T',
        generated: 'g',
        kinds: { expense: 'E', balance: 'B', settlement: 'S', total: 'T' },
        colDate: 'd',
        colDescription: 'x',
        colAmount: 'a',
        colFromTo: 'f',
      },
      'ar',
      true,
    );
    expect(html).toContain('dir="rtl"');
    expect(html).toContain('&lt;b&gt;x&lt;/b&gt;');
  });
});
