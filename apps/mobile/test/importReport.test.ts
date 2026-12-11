/**
 * The failed-import report: what is made of a file before it may leave the
 * phone, and the button's controller, which sends nothing until it is tapped.
 */

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { describe, expect, it, vi } from 'vitest';

import { IMPORT_REPORT_MAX_BYTES } from '@waves/core';

import { createReportFlow, type SendOutcome } from '@/lib/importReport/flow';
import { canReport, prepareReport, sentAsIs } from '@/lib/importReport/prepare';

const decode = (b64: string): string => Buffer.from(b64, 'base64').toString('utf8');
const enc = (text: string): Uint8Array => new TextEncoder().encode(text);

describe('prepareReport', () => {
  it('redacts a CSV: account numbers masked, amounts and dates kept', () => {
    const csv =
      'Date,Narration,Amount\n01/10/2026,NEFT 50100123456789 to asha@example.com,1500.00\n';
    const out = prepareReport({ name: 'HDFC_50100123456789.csv', kind: 'csv', bytes: enc(csv) });
    expect(out.ok).toBe(true);
    if (!out.ok) return;
    expect(out.payload.mime).toBe('text/csv');
    expect(out.payload.redacted).toBe(true);
    const text = decode(out.payload.base64);
    expect(text).not.toContain('50100123456789');
    expect(text).not.toContain('asha@');
    expect(text).toContain('1500.00');
    expect(text).toContain('01/10/2026');
    expect(out.payload.fileName).not.toContain('50100123456789');
  });

  it('redacts an OFX and keeps its compact dates and amounts', () => {
    const ofx = '<OFX><ACCTID>123456789012<DTPOSTED>20261001<TRNAMT>-123456.78</OFX>';
    const out = prepareReport({ name: 'x.ofx', kind: 'ofx', bytes: enc(ofx) });
    expect(out.ok && out.payload.mime).toBe('application/x-ofx');
    if (!out.ok) return;
    const text = decode(out.payload.base64);
    expect(text).not.toContain('123456789012');
    expect(text).toContain('20261001');
    expect(text).toContain('-123456.78');
  });

  it('sends a spreadsheet as its redacted cells, as CSV', () => {
    const out = prepareReport({
      name: 'statement.xlsx',
      kind: 'xlsx',
      cells: [
        ['Date', 'Narration', 'Amount'],
        ['01/10/2026', 'Card 4111111111111234', '99.00'],
      ],
    });
    expect(out.ok).toBe(true);
    if (!out.ok) return;
    expect(out.payload).toMatchObject({
      mime: 'text/csv',
      redacted: true,
      fileName: 'statement.csv',
    });
    expect(decode(out.payload.base64)).not.toContain('4111111111111234');
  });

  it('refuses a spreadsheet it has no cells for, and the button does not show', () => {
    const file = { name: 's.xlsx', kind: 'xlsx' as const, bytes: enc('PK…') };
    expect(prepareReport(file)).toEqual({ ok: false, reason: 'cannot_redact' });
    expect(canReport(file)).toBe(false);
  });

  it('sends a PDF as it is, marked unredacted', () => {
    const file = { name: 'stmt.pdf', kind: 'pdf' as const, bytes: enc('%PDF-1.7 ...') };
    const out = prepareReport(file);
    expect(out.ok && out.payload).toMatchObject({ mime: 'application/pdf', redacted: false });
    expect(sentAsIs(file)).toBe(true);
  });

  it('refuses a file over the cap, and an empty one', () => {
    const big = new Uint8Array(IMPORT_REPORT_MAX_BYTES + 1).fill(0x25);
    expect(prepareReport({ name: 'a.pdf', kind: 'pdf', bytes: big })).toEqual({
      ok: false,
      reason: 'too_large',
    });
    expect(prepareReport({ name: 'a.csv', kind: 'csv', text: '   ' })).toEqual({
      ok: false,
      reason: 'empty',
    });
    expect(canReport(null)).toBe(false);
  });
});

describe('createReportFlow', () => {
  it('never sends until pressed', async () => {
    const send = vi.fn(async (): Promise<SendOutcome> => 'received');
    const flow = createReportFlow({ send });
    await Promise.resolve();
    expect(send).not.toHaveBeenCalled();
    expect(flow.state()).toBe('idle');
    expect(await flow.press()).toBe('sent');
    expect(send).toHaveBeenCalledTimes(1);
    expect(flow.state()).toBe('sent');
  });

  it('ignores a second press while sending, and every press once sent', async () => {
    let release: (o: SendOutcome) => void = () => {};
    const send = vi.fn(() => new Promise<SendOutcome>((resolve) => (release = resolve)));
    const flow = createReportFlow({ send });
    const first = flow.press();
    expect(flow.state()).toBe('sending');
    expect(await flow.press()).toBeNull();
    release('received');
    expect(await first).toBe('sent');
    expect(await flow.press()).toBeNull();
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('lets a failed send be tried again, and maps outcomes to toasts', async () => {
    const outcomes: SendOutcome[] = ['failed', 'rate', 'duplicate'];
    const send = vi.fn(async () => outcomes.shift()!);
    const flow = createReportFlow({ send });
    expect(await flow.press()).toBe('failed');
    expect(flow.state()).toBe('failed');
    expect(await flow.press()).toBe('rate');
    expect(await flow.press()).toBe('duplicate');
    expect(flow.state()).toBe('sent');
  });

  it('treats a thrown send as a failure', async () => {
    const flow = createReportFlow({ send: () => Promise.reject(new Error('offline')) });
    expect(await flow.press()).toBe('failed');
  });
});

describe('the button is the only way a report is sent', () => {
  const read = (path: string) =>
    readFileSync(fileURLToPath(new URL(`../src/${path}`, import.meta.url)), 'utf8');

  it('only the button loads the sender, lazily', () => {
    const button = read('components/ImportReportButton.tsx');
    expect(button).toContain("await import('@/lib/importReport/send')");
    expect(button).not.toMatch(/^import .*importReport\/send/m);
    for (const screen of [
      'app/captures/statement.tsx',
      'app/settings/import.tsx',
      'app/personal/import-money-manager.tsx',
    ]) {
      const source = read(screen);
      expect(source, screen).not.toContain('importReport/send');
      expect(source, screen).not.toContain('sendImportReport');
      expect(source, screen).toContain('<ImportReportButton');
    }
  });
});
