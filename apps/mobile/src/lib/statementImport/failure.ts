/**
 * Why a statement import failed, in words a person can act on, and in a form a
 * crash report can carry without carrying the statement.
 *
 * The screen used to catch everything into one "something went wrong" with no
 * trace anywhere, so a failure on one phone (an iPhone, in the report that led
 * here) could not be told apart from a server refusal or a bad file. Each catch
 * now names the step it was in (`StatementStage`) and hands the error here:
 *
 *   * `classifyStatementError` picks the sentence: the app needs updating (a
 *     native piece the installed build lacks), the file could not be opened, the
 *     file is too big for the phone, or, failing all of those, the generic one.
 *   * `safeErrorSummary` is what may be reported: the error's class, a code if it
 *     has one, and its message with numbers, quoted text and paths taken out, so
 *     an amount or a description from a cell never leaves the phone.
 *
 * Everything here is pure; the screen does the reporting.
 */

import type { UiStrings } from '@/i18n';

/** The step a statement import was in when it failed. */
export type StatementStage =
  | 'pick' // the document picker
  | 'read' // the picked file's bytes
  | 'pdf' // the PDF reader
  | 'parse' // bytes to rows, on the phone
  | 'finish' // rows to the preview, the plan, or the AI reader
  | 'password' // unlocking a PDF
  | 'photo'; // a screenshot to the AI reader

export type StatementFailureKind = 'native_missing' | 'file_open' | 'too_large' | 'unknown';

interface ErrorLike {
  readonly name: string;
  readonly message: string;
  readonly code: string | null;
}

function asErrorLike(error: unknown): ErrorLike {
  if (error && typeof error === 'object') {
    const e = error as { name?: unknown; message?: unknown; code?: unknown };
    return {
      name: typeof e.name === 'string' && e.name !== '' ? e.name : 'Error',
      message: typeof e.message === 'string' ? e.message : '',
      code: typeof e.code === 'string' ? e.code : null,
    };
  }
  return { name: 'Error', message: typeof error === 'string' ? error : '', code: null };
}

/** A native module the installed binary does not have (an OTA bundle ahead of its build). */
const NATIVE_MISSING =
  /cannot find native module|native module[^.]*(?:not found|not available|unavailable|is null|doesn't exist|does not exist)|requireNativeModule|Expo(?:FileSystem|DocumentPicker)|RNCWebView|TurboModuleRegistry/i;

/** Calling into a native object that is not there: only meaningful while touching the file. */
const NOT_CALLABLE =
  /is not a (?:constructor|function)|undefined is not an object|cannot read propert/i;

/** The OS refused or lost the file. */
const FILE_OPEN =
  /no such file|couldn.t be (?:opened|read)|could not be (?:opened|read)|permission|not readable|does not exist|doesn't exist|unable to (?:get|read|open)|ENOENT|NSCocoaErrorDomain|NSPOSIXErrorDomain|security.?scoped|document picking in progress|file.*not found/i;

const TOO_LARGE =
  /out of memory|allocation failed|array buffer allocation|maximum call stack|string length|invalid (?:typed )?array length/i;

/** Which sentence a thrown error deserves, given the step it was thrown in. */
export function classifyStatementError(
  stage: StatementStage,
  error: unknown,
): StatementFailureKind {
  const e = asErrorLike(error);
  const text = `${e.code ?? ''} ${e.message}`;
  if (NATIVE_MISSING.test(text)) return 'native_missing';
  if ((stage === 'pick' || stage === 'read') && NOT_CALLABLE.test(e.message)) {
    return 'native_missing';
  }
  if (e.name === 'RangeError' || TOO_LARGE.test(text)) return 'too_large';
  if ((stage === 'pick' || stage === 'read') && (FILE_OPEN.test(text) || e.code !== null)) {
    return 'file_open';
  }
  return 'unknown';
}

/** The sentence for a kind; strings that already exist wherever one fits. */
export function statementErrorText(
  kind: StatementFailureKind,
  s: UiStrings['statementImport'],
): string {
  switch (kind) {
    case 'native_missing':
      return s.errUpdateApp;
    case 'file_open':
      return s.errOpenFile;
    case 'too_large':
      return s.errTooLarge;
    default:
      return s.errGeneric;
  }
}

/** The file's extension, lowercased, or `none` / `other`: never the name. */
export function fileExtension(name: string | null | undefined): string {
  const match = /\.([A-Za-z0-9]{1,5})$/.exec(name ?? '');
  if (!match) return 'none';
  const ext = match[1]!.toLowerCase();
  return ['csv', 'tsv', 'txt', 'xls', 'xlsx', 'ofx', 'qfx', 'pdf', 'numbers'].includes(ext)
    ? ext
    : 'other';
}

/** A size as a coarse bucket, so a report says "big file" without fingerprinting it. */
export function sizeBucket(bytes: number | null | undefined): string {
  if (bytes === null || bytes === undefined || !Number.isFinite(bytes) || bytes < 0) {
    return 'unknown';
  }
  if (bytes === 0) return '0';
  if (bytes < 100 * 1024) return '<100KB';
  if (bytes < 1024 * 1024) return '<1MB';
  if (bytes < 5 * 1024 * 1024) return '<5MB';
  if (bytes <= 10 * 1024 * 1024) return '<=10MB';
  return '>10MB';
}

/**
 * The message with anything that could be the statement's content taken out:
 * quoted text, paths and URLs, e-mail addresses, and every digit.
 */
export function scrubMessage(message: string): string {
  return message
    .replace(/(["'`]).*?\1/g, '"…"')
    .replace(/\b[a-z][a-z0-9+.-]*:\/\/\S+/gi, '<url>')
    .replace(/(?:\/[^\s/]+){2,}\/?/g, '<path>')
    .replace(/\S+@\S+/g, '<email>')
    .replace(/\d/g, '#')
    .slice(0, 160);
}

/** What may be reported about an error: its class, its code, and its scrubbed message. */
export function safeErrorSummary(error: unknown): {
  name: string;
  code: string | null;
  message: string;
} {
  const e = asErrorLike(error);
  const code = e.code !== null && /^[A-Za-z0-9_.-]{1,64}$/.test(e.code) ? e.code : null;
  return {
    name: /^[A-Za-z][A-Za-z0-9_]{0,40}$/.test(e.name) ? e.name : 'Error',
    code,
    message: scrubMessage(e.message),
  };
}
