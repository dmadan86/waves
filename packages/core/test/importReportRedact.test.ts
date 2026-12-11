import { describe, expect, it } from 'vitest';

import {
  isRedactableMime,
  redactReportCells,
  redactReportText,
  REPORT_FILE_NAME_MAX,
  sanitiseReportFileName,
  sanitiseReportMessage,
} from '../src';

describe('redactReportText', () => {
  it('masks every run of six or more digits to its last four', () => {
    expect(redactReportText('Acct 50100123456789 ref 123456')).not.toContain('50100123456789');
    expect(redactReportText('ref 123456')).toBe('ref XX3456');
    expect(redactReportText('UPI/412345678901/Asha')).toBe('UPI/XXXXXXXX8901/Asha');
    expect(redactReportText('cust 98765432')).toContain('5432');
    expect(redactReportText('cust 98765432')).not.toContain('98765432');
  });

  it('leaves short numbers alone', () => {
    expect(redactReportText('chq 12345, 4 items')).toBe('chq 12345, 4 items');
  });

  it('keeps amounts, so the reader can still be debugged', () => {
    expect(redactReportText('Salary,1234567.89,')).toBe('Salary,1234567.89,');
    expect(redactReportText('<TRNAMT>-123456.78')).toBe('<TRNAMT>-123456.78');
    expect(redactReportText('+1234.56')).toBe('+1234.56');
    expect(redactReportText('1,23,456.00')).toBe('1,23,456.00');
  });

  it('keeps compact OFX dates', () => {
    expect(redactReportText('<DTPOSTED>20261001')).toBe('<DTPOSTED>20261001');
    expect(redactReportText('<DTPOSTED>20261001120000')).toBe('<DTPOSTED>20261001120000');
  });

  it('masks e-mail addresses', () => {
    const out = redactReportText('Paid to asha.k@example.com');
    expect(out).not.toContain('asha.k');
    expect(out).toContain('***@example.com');
  });

  it('masks phone numbers written with separators or a country code', () => {
    for (const phone of [
      '+44 7700 900123',
      '+1 (415) 555-0123',
      '(415) 555-0123',
      '415-555-0123',
    ]) {
      const out = redactReportText(`call ${phone} now`);
      expect(out, phone).not.toContain(phone);
      expect(out, phone).toMatch(/\d{4} now$/);
    }
    expect(redactReportText('9876543210@ybl')).not.toContain('9876543210');
  });

  it('masks card numbers with spaces and labelled account numbers', () => {
    expect(redactReportText('card 4111 1111 1111 1234')).not.toContain('4111 1111');
    expect(redactReportText('A/c No: 5010-0123-4567')).not.toContain('0123');
  });

  it('is deterministic and idempotent, so the hash dedupes', () => {
    const text = 'x 1234567890 y@z.com +44 7700 900123';
    const once = redactReportText(text);
    expect(redactReportText(text)).toBe(once);
    expect(redactReportText(once)).toBe(once);
  });

  it('keeps the shape of a CSV', () => {
    const csv = 'Date,Narration,Amount\n01/10/2026,NEFT 50100123456789 Asha,1500.00\n';
    const out = redactReportText(csv);
    expect(out.split('\n')).toHaveLength(3);
    expect(out).toContain('Date,Narration,Amount');
    expect(out).toContain('01/10/2026');
    expect(out).toContain('1500.00');
    expect(out).not.toContain('50100123456789');
  });
});

describe('redactReportCells', () => {
  it('writes redacted cells as CSV, quoting where needed', () => {
    const out = redactReportCells([
      ['Date', 'Narration', 'Amount'],
      ['01/10/2026', 'To 9876543210, "rent"', '1500.00'],
    ]);
    expect(out.split('\n')[0]).toBe('Date,Narration,Amount');
    expect(out).not.toContain('9876543210');
    expect(out).toContain('"To XXXXXX3210, ""rent"""');
  });
});

describe('sanitiseReportFileName', () => {
  it('drops the directory part and identifiers', () => {
    expect(sanitiseReportFileName('/storage/emulated/0/Statement_50100123456789.csv')).toBe(
      'Statement_XXXXXXXXXX6789.csv',
    );
  });

  it('replaces odd characters and never returns an empty name', () => {
    expect(sanitiseReportFileName('../..')).toBe('file');
    expect(sanitiseReportFileName('bank<>|stmt.ofx')).toBe('bank_stmt.ofx');
  });

  it('caps the length and keeps the extension', () => {
    const name = sanitiseReportFileName(`${'a'.repeat(200)}.csv`);
    expect(name.length).toBe(REPORT_FILE_NAME_MAX);
    expect(name.endsWith('.csv')).toBe(true);
  });
});

describe('sanitiseReportMessage', () => {
  it('masks, flattens and truncates', () => {
    const out = sanitiseReportMessage(`bad row\nacct 50100123456789 ${'x'.repeat(400)}`);
    expect(out).not.toContain('\n');
    expect(out).not.toContain('50100123456789');
    expect(out.length).toBe(300);
  });
});

describe('isRedactableMime', () => {
  it('is true for text types and false for PDFs and photos', () => {
    expect(isRedactableMime('text/csv')).toBe(true);
    expect(isRedactableMime('application/x-ofx')).toBe(true);
    expect(isRedactableMime('application/json')).toBe(true);
    expect(isRedactableMime('application/pdf')).toBe(false);
    expect(isRedactableMime('image/jpeg')).toBe(false);
  });
});
