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
});
