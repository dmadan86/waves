/**
 * What a failed import is stripped of before the person sends it to us.
 *
 * When a file will not import, the person can choose to send it so the reader
 * can be fixed. Unlike the statement reader (`redactStatementText`), nothing is
 * cut here: the team needs the file's real shape (its columns, its date and
 * amount formats, the odd header line) to see why it failed. Only the things
 * that identify somebody are masked:
 *
 *  - every run of 6 or more digits, to its last four (account, card, customer
 *    and UPI ids, phone numbers),
 *  - e-mail addresses (`***@domain`),
 *  - phone numbers written with spaces, dots or a country code,
 *  - and everything `maskIdentifiers` already catches (labelled account
 *    numbers, PAN, Aadhaar, IBAN, SSN, card numbers with spaces).
 *
 * Two digit runs are kept on purpose because they are the data the reader
 * failed on, not identifiers: an amount (`123456.78`, a run followed by a
 * decimal point) and a compact date (`20261001`, `20261001120000`, the way OFX
 * writes them).
 *
 * Pure and deterministic, so the same file always redacts to the same bytes:
 * that is what lets the server refuse a second copy of the same report by hash.
 * The edge function runs this again over what it receives, so an old or buggy
 * app that forgot still cannot store an account number.
 */

import { maskIdentifiers } from './redact';

/** `1234567890` -> `XXXXXX7890`. */
function lastFour(value: string): string {
  const digits = value.replace(/\D/g, '');
  return `${'X'.repeat(Math.max(0, digits.length - 4))}${digits.slice(-4)}`;
}

/** YYYYMMDD, optionally followed by HHMMSS: the compact date OFX uses. */
const COMPACT_DATE =
  /^(?:19|20)\d{2}(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])(?:[01]\d|2[0-3])?(?:[0-5]\d){0,2}$/;

function isCompactDate(run: string): boolean {
  return (run.length === 8 || run.length === 12 || run.length === 14) && COMPACT_DATE.test(run);
}

/** +44 7700 900123, +1 (415) 555-0123, +91-98765-43210. */
const INTL_PHONE = /\+\d{1,3}(?:[\s.-]?\(?\d{1,5}\)?){2,5}(?!\d)/g;
/** (415) 555-0123, 415-555-0123, 415.555.0123. */
const LOCAL_PHONE = /(?<![\d.-])\(?\d{3}\)?[\s.-]\d{3}[\s.-]\d{4}(?![\d-])/g;
/** Six or more digits standing together. */
const DIGIT_RUN = /\d{6,}/g;

function maskRuns(text: string): string {
  return text.replace(DIGIT_RUN, (run, offset: number, whole: string) => {
    const after = whole.slice(offset + run.length, offset + run.length + 2);
    // An amount: the run is the whole part of a decimal number.
    if (/^\.\d/.test(after)) return run;
    // The fraction of a decimal number (a rate like 0.0012345678) is not an id either.
    if (offset > 0 && whole[offset - 1] === '.' && /\d/.test(whole[offset - 2] ?? '')) return run;
    if (isCompactDate(run)) return run;
    return lastFour(run);
  });
}

/** Mask the identifiers in a text file (CSV, OFX/QFX, JSON, plain text). */
export function redactReportText(text: string): string {
  // Compact dates are set aside first: `maskIdentifiers` would take a 14-digit
  // OFX timestamp for an account number. A private-use character marks the spot.
  const kept: string[] = [];
  let out = text.replace(/(?<!\d)\d{8,14}(?!\d)/g, (run) => {
    if (!isCompactDate(run)) return run;
    kept.push(run);
    return `\uE000${kept.length - 1}\uE001`;
  });
  out = maskIdentifiers(out);
  out = out.replace(INTL_PHONE, (phone) =>
    // A signed amount (+1234.56) is not a phone, and nor is anything this short.
    /^\+[\d,]*\.\d{1,2}$/.test(phone) || phone.replace(/\D/g, '').length < 8
      ? phone
      : lastFour(phone),
  );
  out = out.replace(LOCAL_PHONE, (phone) => lastFour(phone));
  return maskRuns(out).replace(
    /\uE000(\d+)\uE001/g,
    (_all, index: string) => kept[Number(index)] ?? '',
  );
}

function csvCell(value: string): string {
  return /[",\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

/**
 * A spreadsheet's cells, redacted and written out as CSV. An XLSX is a zip the
 * phone cannot rewrite safely, so what is sent for one is its cells instead.
 */
export function redactReportCells(rows: readonly (readonly string[])[]): string {
  return rows
    .map((row) => row.map((cell) => csvCell(redactReportText(String(cell ?? '')))).join(','))
    .join('\n');
}

/** The longest file name that is stored. */
export const REPORT_FILE_NAME_MAX = 80;

/**
 * A file name safe to store and show: no directory part, only plain characters,
 * no identifiers ("Statement_50100123456789.csv" names the account), and short.
 */
export function sanitiseReportFileName(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? '';
  const cleaned = redactReportText(base)
    .replace(/[^A-Za-z0-9._ -]+/g, '_')
    .replace(/\s+/g, ' ')
    .replace(/^[.\s_-]+/, '')
    .trim();
  if (cleaned === '') return 'file';
  if (cleaned.length <= REPORT_FILE_NAME_MAX) return cleaned;
  const dot = cleaned.lastIndexOf('.');
  const ext = dot > 0 && cleaned.length - dot <= 6 ? cleaned.slice(dot) : '';
  return cleaned.slice(0, REPORT_FILE_NAME_MAX - ext.length) + ext;
}

/** An error message as it is stored: masked, one line, and at most 300 characters. */
export function sanitiseReportMessage(message: string, max = 300): string {
  return redactReportText(message).replace(/\s+/g, ' ').trim().slice(0, max);
}

/** Where an import failed. Free text in the app would be a place for PII to leak. */
export const IMPORT_REPORT_SOURCES = [
  'statement',
  'group',
  'money_manager',
  'spreadsheet',
] as const;
export type ImportReportSource = (typeof IMPORT_REPORT_SOURCES)[number];

/** The largest file that may be sent, before base64. */
export const IMPORT_REPORT_MAX_BYTES = 10 * 1024 * 1024;

/** The types a report may carry. An XLSX travels as its cells, as CSV. */
export const IMPORT_REPORT_MIME_TYPES = [
  'text/csv',
  'text/plain',
  'application/json',
  'application/x-ofx',
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/webp',
] as const;
export type ImportReportMime = (typeof IMPORT_REPORT_MIME_TYPES)[number];

/** True for the types that are text, and so are redacted. */
export function isRedactableMime(mime: string): boolean {
  return mime.startsWith('text/') || mime === 'application/json' || mime === 'application/x-ofx';
}
