import { describe, expect, it } from 'vitest';
import * as XLSX from 'xlsx';

import { companyExportSheets, type CompanyExportModel } from '../src/lib/company/export';
import { tableFromBytes } from '../src/lib/company/import';

describe('company export/import workbook IO', () => {
  it('writes displayed money as exact text, even above Number safe integer range', () => {
    const amount = '900719925474099312345';
    const model: CompanyExportModel = {
      title: 'Report',
      subtitle: 'Month',
      generatedOn: '2026-12-07',
      headline: [],
      sections: [
        { heading: 'Entries', columns: ['Amount'], rows: [[{ text: amount, value: Number.NaN }]] },
      ],
      isRtl: false,
      footer: '',
    };
    expect(companyExportSheets(model)[1]?.rows[2]?.[0]).toBe(amount);
  });

  it('reads the first workbook sheet into the same table shape as CSV', () => {
    const book = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(
      book,
      XLSX.utils.aoa_to_sheet([
        ['Name', 'Phone'],
        ['Asha', '123'],
      ]),
      'People',
    );
    const bytes = XLSX.write(book, { type: 'array', bookType: 'xlsx' });
    expect(tableFromBytes(new Uint8Array(bytes), 'people.xlsx').rows).toEqual([
      ['Name', 'Phone'],
      ['Asha', '123'],
    ]);
  });

  it('uses the exact bigint text for money cells', () => {
    const model: CompanyExportModel = {
      title: 'R',
      subtitle: '',
      generatedOn: '2026-12-07',
      headline: [],
      sections: [
        {
          heading: 'E',
          columns: ['Amount'],
          rows: [[{ text: '₹9.0e13', value: 1, exact: '90071992547409.93' }]],
        },
      ],
      isRtl: false,
      footer: '',
    };
    expect(companyExportSheets(model)[1]?.rows[2]?.[0]).toBe('90071992547409.93');
  });

  it('imports underlying values and keeps multiline cells in one cell', () => {
    const sheet = XLSX.utils.aoa_to_sheet([
      ['Name', 'Rate', 'Address'],
      ['Asha', 123.45, 'Line 1\nLine\t2'],
    ]);
    sheet['B2']!.z = '0'; // displayed as 123
    const book = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(book, sheet, 'P');
    const bytes = XLSX.write(book, { type: 'array', bookType: 'xlsx' });
    expect(tableFromBytes(new Uint8Array(bytes), 'p.xlsx').rows[1]).toEqual([
      'Asha',
      '123.45',
      'Line 1\nLine\t2',
    ]);
  });
});
