import { describe, expect, it } from 'vitest';

import { pdfFileName } from '@/lib/pdfFileName';

describe('pdfFileName', () => {
  it('names the file after the title', () => {
    expect(pdfFileName('Receipt #R-4')).toBe('Receipt R-4.pdf');
  });
  it('drops path and reserved characters', () => {
    expect(pdfFileName('Statement a/b: c?')).toBe('Statement a b c.pdf');
  });
  it('keeps non-Latin titles', () => {
    expect(pdfFileName('ரசீது R-4')).toBe('ரசீது R-4.pdf');
  });
  it('never returns an empty name', () => {
    expect(pdfFileName(' / ')).toBe('document.pdf');
  });
});
