// C0493: spreadsheet export neutralises formula cells (apps/mobile/src/data/companyExport.ts, pure).
import { describe, expect, it } from 'vitest';

import { safeCellText } from '../../../apps/mobile/src/data/companyExport';

describe('export safety', () => {
  it('C0493 a note starting with "=SUM(" is stored as text, no formula runs', () => {
    expect(safeCellText('=SUM(A1:A9)')).toBe("'=SUM(A1:A9)");
    expect(safeCellText('+1')).toBe("'+1");
    expect(safeCellText('@cmd')).toBe("'@cmd");
    expect(safeCellText('plain')).toBe('plain');
  });
});
