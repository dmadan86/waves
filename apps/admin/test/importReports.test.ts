import { describe, expect, it } from 'vitest';

import {
  daysLeft,
  formatBytes,
  isTextMime,
  NOTE_MAX,
  parseDetail,
  parsePage,
  parseRow,
  validateTriage,
} from '@/lib/importReports';

const RAW = {
  id: 'r1',
  profile_id: 'p1',
  created_at: '2026-12-01T10:00:00Z',
  source: 'statement',
  file_name: 'stmt.csv',
  mime: 'text/csv',
  size_bytes: '2048',
  redacted: true,
  error_stage: 'parse',
  error_code: 'errUnknown',
  error_message: 'unknown layout',
  app_version: '1.2.3',
  platform: 'android',
  locale: 'en',
  status: 'investigating',
  admin_note: null,
  expires_at: '2026-12-31T10:00:00Z',
  is_test: false,
};

describe('parseRow', () => {
  it('maps the RPC json to a typed row, coercing numbers', () => {
    const row = parseRow(RAW)!;
    expect(row).toMatchObject({
      id: 'r1',
      profileId: 'p1',
      source: 'statement',
      fileName: 'stmt.csv',
      sizeBytes: 2048,
      redacted: true,
      errorCode: 'errUnknown',
      status: 'investigating',
      adminNote: null,
      isTest: false,
    });
  });

  it('is null-safe and keeps an unknown source raw', () => {
    const row = parseRow({ id: 'r2', source: 'csv_v9', status: 'weird', size_bytes: 'x' })!;
    expect(row.source).toBeNull();
    expect(row.sourceRaw).toBe('csv_v9');
    expect(row.status).toBe('new');
    expect(row.sizeBytes).toBe(0);
    expect(row.fileName).toBe('file');
    expect(row.redacted).toBe(false);
  });

  it('drops rows without an id', () => {
    expect(parseRow({ source: 'statement' })).toBeNull();
    expect(parseRow(null)).toBeNull();
  });
});

describe('parsePage', () => {
  it('reads total and rows', () => {
    const page = parsePage({ total: '7', rows: [RAW, { nope: 1 }] });
    expect(page.total).toBe(7);
    expect(page.rows).toHaveLength(1);
  });

  it('survives an empty or missing payload', () => {
    expect(parsePage(null)).toEqual({ total: 0, rows: [] });
    expect(parsePage({ rows: 'x' })).toEqual({ total: 0, rows: [] });
  });
});

describe('parseDetail', () => {
  it('adds the hash, key and updated time', () => {
    const detail = parseDetail({
      ...RAW,
      sha256: 'a'.repeat(64),
      r2_key: 'import-reports/p1/r1.csv',
      updated_at: '2026-12-02T00:00:00Z',
    })!;
    expect(detail.sha256).toBe('a'.repeat(64));
    expect(detail.r2Key).toBe('import-reports/p1/r1.csv');
    expect(detail.updatedAt).toBe('2026-12-02T00:00:00Z');
  });

  it('is null for no report', () => {
    expect(parseDetail(null)).toBeNull();
  });
});

describe('formatting', () => {
  it('formats bytes', () => {
    expect(formatBytes(0)).toBe('0 B');
    expect(formatBytes(512)).toBe('512 B');
    expect(formatBytes(1536)).toBe('1.5 KB');
    expect(formatBytes(10 * 1024 * 1024)).toBe('10 MB');
  });

  it('counts days left, never negative', () => {
    const now = Date.parse('2026-12-01T10:00:00Z');
    expect(daysLeft('2026-12-31T10:00:00Z', now)).toBe(30);
    expect(daysLeft('2026-11-01T10:00:00Z', now)).toBe(0);
    expect(daysLeft(null, now)).toBeNull();
    expect(daysLeft('nope', now)).toBeNull();
  });

  it('knows which types were redacted', () => {
    expect(isTextMime('text/csv')).toBe(true);
    expect(isTextMime('application/x-ofx')).toBe(true);
    expect(isTextMime('application/pdf')).toBe(false);
    expect(isTextMime('image/png')).toBe(false);
  });
});

describe('validateTriage', () => {
  it('accepts a known status and trims the note', () => {
    expect(validateTriage('fixed', '  patched  ')).toEqual({ status: 'fixed', note: 'patched' });
    expect(validateTriage('new', undefined)).toEqual({ status: 'new', note: '' });
  });

  it('refuses an unknown status or a long note', () => {
    expect(() => validateTriage('done', '')).toThrow(/Status/);
    expect(() => validateTriage('fixed', 'x'.repeat(NOTE_MAX + 1))).toThrow(/longer/);
  });
});
