/**
 * Statement import failures: which sentence a thrown error gets, what may be
 * reported about it, the server refusals that have a sentence of their own, and
 * the spreadsheet pages that no longer outgrow one request.
 */

import { describe, expect, it, vi } from 'vitest';

import { STATEMENT_MAX_CHARS_PER_REQUEST, chunkPages } from '@waves/core';

import { STRINGS_BY_LANGUAGE } from '@/i18n';
import {
  classifyStatementError,
  fileExtension,
  safeErrorSummary,
  scrubMessage,
  sizeBucket,
  statementErrorText,
} from '@/lib/statementImport/failure';
import { tableToPages } from '@/lib/statementImport/tablePages';

vi.mock('@/lib/backend', () => ({ backend: { functions: { invoke: vi.fn() } } }));

const { refusalKind } = await import('@/lib/statementImport/client');

const s = STRINGS_BY_LANGUAGE.en.statementImport;

const coded = (message: string, code: string, name = 'Error'): Error =>
  Object.assign(new Error(message), { code, name });

describe('classifyStatementError', () => {
  it('a native module the build lacks asks for an update, at any step', () => {
    expect(
      classifyStatementError('read', new Error("Cannot find native module 'ExpoFileSystem'")),
    ).toBe('native_missing');
    expect(
      classifyStatementError('pdf', new Error('TurboModuleRegistry.getEnforcing(...): RNCWebView')),
    ).toBe('native_missing');
  });

  it('a missing constructor while touching the file is a missing native module', () => {
    const error = new TypeError("undefined is not a constructor (evaluating 'new File(uri)')");
    expect(classifyStatementError('read', error)).toBe('native_missing');
    // The same words from the parser are a bug, not an old build.
    expect(classifyStatementError('parse', error)).toBe('unknown');
  });

  it('the OS refusing the file is "could not open"', () => {
    expect(
      classifyStatementError(
        'read',
        new Error('The file “x.xlsx” couldn’t be opened because there is no such file.'),
      ),
    ).toBe('file_open');
    expect(
      classifyStatementError(
        'pick',
        new Error('Different document picking in progress. Await other document picking first'),
      ),
    ).toBe('file_open');
    expect(
      classifyStatementError('read', coded('Unable to read file', 'ERR_FILE_SYSTEM_READ')),
    ).toBe('file_open');
  });

  it('running out of memory is "too large"', () => {
    expect(classifyStatementError('parse', new RangeError('Invalid array length'))).toBe(
      'too_large',
    );
    expect(classifyStatementError('read', new Error('Out of memory'))).toBe('too_large');
  });

  it('anything else stays generic', () => {
    expect(classifyStatementError('finish', new Error('boom'))).toBe('unknown');
    expect(classifyStatementError('parse', 'a string')).toBe('unknown');
    expect(classifyStatementError('finish', null)).toBe('unknown');
  });
});

describe('statementErrorText', () => {
  it('maps each kind to an existing, specific sentence', () => {
    expect(statementErrorText('native_missing', s)).toBe(s.errUpdateApp);
    expect(statementErrorText('file_open', s)).toBe(s.errOpenFile);
    expect(statementErrorText('too_large', s)).toBe(s.errTooLarge);
    expect(statementErrorText('unknown', s)).toBe(s.errGeneric);
  });

  it('every language has the new sentences', () => {
    for (const strings of Object.values(STRINGS_BY_LANGUAGE)) {
      expect(strings.statementImport.errUpdateApp.length).toBeGreaterThan(0);
      expect(strings.statementImport.errOpenFile.length).toBeGreaterThan(0);
    }
  });
});

describe('what a report may carry', () => {
  it('takes amounts, quoted cells, paths and addresses out of the message', () => {
    const message = scrubMessage(
      'Cannot convert "SWIGGY 450.00" to BigInt at file:///var/mobile/Containers/x.xlsx for a@b.co 1234',
    );
    expect(message).not.toMatch(/\d/);
    expect(message).not.toContain('SWIGGY');
    expect(message).not.toContain('/var/mobile');
    expect(message).not.toContain('a@b.co');
    expect(message).toContain('Cannot convert');
  });

  it('keeps the class and a well-formed code only', () => {
    expect(safeErrorSummary(coded('x', 'ERR_FILE_NOT_FOUND', 'FileError'))).toEqual({
      name: 'FileError',
      code: 'ERR_FILE_NOT_FOUND',
      message: 'x',
    });
    expect(safeErrorSummary(coded('x', 'has spaces in it', 'not a name!')).code).toBeNull();
    expect(safeErrorSummary(coded('x', 'c', 'not a name!')).name).toBe('Error');
    expect(safeErrorSummary(undefined)).toEqual({ name: 'Error', code: null, message: '' });
  });

  it('a file is described by extension and size bucket, never its name', () => {
    expect(fileExtension('Money Manager 2026-12-11.XLSX')).toBe('xlsx');
    expect(fileExtension('statement.pdf')).toBe('pdf');
    expect(fileExtension('my-secret-name.weird')).toBe('other');
    expect(fileExtension('no extension')).toBe('none');
    expect(fileExtension(null)).toBe('none');
    expect(sizeBucket(undefined)).toBe('unknown');
    expect(sizeBucket(0)).toBe('0');
    expect(sizeBucket(50_000)).toBe('<100KB');
    expect(sizeBucket(600_000)).toBe('<1MB');
    expect(sizeBucket(3_000_000)).toBe('<5MB');
    expect(sizeBucket(10 * 1024 * 1024)).toBe('<=10MB');
    expect(sizeBucket(20_000_000)).toBe('>10MB');
  });
});

describe('refusalKind', () => {
  it('pages too large for one request are "dense", so the reader splits them', () => {
    expect(refusalKind(413, 'PAGES_TOO_LARGE').kind).toBe('dense');
    expect(refusalKind(413, 'BODY_TOO_LARGE').kind).toBe('dense');
    expect(refusalKind(422, 'TOO_MANY_ROWS_IN_PAGES').kind).toBe('dense');
  });

  it('keeps the refusals it already knew', () => {
    expect(refusalKind(402, '').kind).toBe('paid');
    expect(refusalKind(429, '').kind).toBe('rate');
    expect(refusalKind(503, '').kind).toBe('unavailable');
    expect(refusalKind(403, 'INVALID_CONTINUATION').kind).toBe('expired');
    expect(refusalKind(422, 'STATEMENT_SCAN_REFUSED').kind).toBe('refused');
    expect(refusalKind(429, 'STATEMENT_QUOTA_REACHED', { used: 3, limit: 3 })).toEqual({
      kind: 'quota',
      used: 3,
      limit: 3,
    });
  });

  it('anything else is still an error', () => {
    expect(refusalKind(401, 'NOT_AUTHENTICATED').kind).toBe('error');
    expect(refusalKind(502, 'STATEMENT_SCAN_FAILED').kind).toBe('error');
  });
});

describe('tableToPages keeps every page within one request', () => {
  it('a wide sheet is split by text as well as by rows', () => {
    const header = ['Date', 'Account', 'Category', 'Note', 'Amount'];
    const note = 'lunch with the team at the usual place '.repeat(20);
    const rows = [
      header,
      ...Array.from({ length: 120 }, (_, i) => [
        `2026-11-${String((i % 28) + 1).padStart(2, '0')}`,
        'Cash',
        'Food',
        note,
        '250',
      ]),
    ];
    const pages = tableToPages(rows);
    expect(pages.length).toBeGreaterThan(1);
    for (const page of pages) {
      expect(page.kind).toBe('text');
      if (page.kind === 'text') {
        expect(page.text.length).toBeLessThanOrEqual(STATEMENT_MAX_CHARS_PER_REQUEST / 2);
        expect(page.text.startsWith(header.join(' | '))).toBe(true);
      }
    }
    // Every row is still there, once.
    const bodyLines = pages.flatMap((p) => (p.kind === 'text' ? p.text.split('\n').slice(1) : []));
    expect(bodyLines).toHaveLength(120);
    // And every request is within the server's limit.
    for (const chunk of chunkPages(pages)) {
      const chars = chunk.reduce((n, p) => n + (p.kind === 'text' ? p.text.length : 0), 0);
      expect(chars).toBeLessThanOrEqual(STATEMENT_MAX_CHARS_PER_REQUEST);
    }
  });

  it('a narrow sheet still pages at 120 rows', () => {
    const rows = [
      ['Date', 'Description', 'Amount'],
      ...Array.from({ length: 250 }, () => ['2026-11-01', 'Tea', '20']),
    ];
    const pages = tableToPages(rows);
    expect(pages).toHaveLength(3);
    expect(pages.map((p) => p.page)).toEqual([1, 2, 3]);
  });
});
