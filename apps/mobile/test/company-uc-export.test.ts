// C0493: spreadsheet export neutralises formula cells (apps/mobile/src/data/companyExport.ts, pure).
import { describe, expect, it } from 'vitest';

import { toCsv } from '@waves/core';
import { escapeHtml } from '../src/data/groupExportHtml';
import { safeCellText } from '../src/data/companyExport';

describe('export safety', () => {
  it('C0493 a note starting with "=SUM(" is stored as text, no formula runs', () => {
    expect(safeCellText('=SUM(A1:A9)')).toBe("'=SUM(A1:A9)");
    expect(safeCellText('+1')).toBe("'+1");
    expect(safeCellText('@cmd')).toBe("'@cmd");
    expect(safeCellText('plain')).toBe('plain');
  });
});

describe('export safety 2', () => {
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
