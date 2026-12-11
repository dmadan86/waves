/**
 * Failed-import reports: the shapes the console reads and the rules it applies
 * before writing. Pure, so the mapping from `waves_admin_import_report*` JSON to
 * typed rows can be tested without a database.
 *
 * A report is a file that would not import, sent by its owner on purpose (one
 * tap on the error, never automatically). Text files arrive redacted; PDFs and
 * photos cannot be redacted on the phone and arrive as they were.
 */

export const SOURCES = ['statement', 'group', 'money_manager', 'spreadsheet'] as const;
export type ImportSource = (typeof SOURCES)[number];

export const SOURCE_LABEL: Record<ImportSource, string> = {
  statement: 'Bank statement',
  group: 'Group / Splitwise',
  money_manager: 'Money Manager',
  spreadsheet: 'Spreadsheet / other app',
};

export const STATUSES = ['new', 'investigating', 'fixed', 'wontfix'] as const;
export type ImportStatus = (typeof STATUSES)[number];

export const STATUS_LABEL: Record<ImportStatus, string> = {
  new: 'New',
  investigating: 'Investigating',
  fixed: 'Fixed',
  wontfix: "Won't fix",
};

/** Badge tones (the console's `Tone` names), kept here so both pages agree. */
export const STATUS_TONE: Record<ImportStatus, 'accent' | 'warn' | 'ok' | 'neutral'> = {
  new: 'accent',
  investigating: 'warn',
  fixed: 'ok',
  wontfix: 'neutral',
};

export const NOTE_MAX = 2000;

export interface ImportReportRow {
  id: string;
  profileId: string | null;
  createdAt: string;
  source: ImportSource | null;
  /** The raw source when it is not one this console knows (a newer app). */
  sourceRaw: string;
  fileName: string;
  mime: string;
  sizeBytes: number;
  redacted: boolean;
  errorStage: string | null;
  errorCode: string | null;
  errorMessage: string | null;
  appVersion: string | null;
  platform: string | null;
  locale: string | null;
  status: ImportStatus;
  adminNote: string | null;
  expiresAt: string | null;
  isTest: boolean;
}

export interface ImportReportDetail extends ImportReportRow {
  sha256: string | null;
  r2Key: string | null;
  updatedAt: string | null;
}

export interface ImportReportPage {
  total: number;
  rows: ImportReportRow[];
}

const str = (value: unknown): string | null =>
  typeof value === 'string' && value !== '' ? value : null;

const num = (value: unknown): number => {
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) ? n : 0;
};

export function isSource(value: unknown): value is ImportSource {
  return typeof value === 'string' && (SOURCES as readonly string[]).includes(value);
}

export function isStatus(value: unknown): value is ImportStatus {
  return typeof value === 'string' && (STATUSES as readonly string[]).includes(value);
}

/** One row of the RPC's JSON, null-safe. A row without an id is dropped. */
export function parseRow(raw: unknown): ImportReportRow | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const id = str(r.id);
  if (!id) return null;
  const sourceRaw = typeof r.source === 'string' ? r.source : '';
  return {
    id,
    profileId: str(r.profile_id),
    createdAt: str(r.created_at) ?? '',
    source: isSource(sourceRaw) ? sourceRaw : null,
    sourceRaw,
    fileName: str(r.file_name) ?? 'file',
    mime: str(r.mime) ?? 'application/octet-stream',
    sizeBytes: num(r.size_bytes),
    redacted: r.redacted === true,
    errorStage: str(r.error_stage),
    errorCode: str(r.error_code),
    errorMessage: str(r.error_message),
    appVersion: str(r.app_version),
    platform: str(r.platform),
    locale: str(r.locale),
    status: isStatus(r.status) ? r.status : 'new',
    adminNote: str(r.admin_note),
    expiresAt: str(r.expires_at),
    isTest: r.is_test === true,
  };
}

/** `waves_admin_import_reports` → `{ total, rows }`. */
export function parsePage(raw: unknown): ImportReportPage {
  const payload = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const rows = Array.isArray(payload.rows)
    ? payload.rows.map(parseRow).filter((row): row is ImportReportRow => row !== null)
    : [];
  return { total: Math.max(num(payload.total), rows.length), rows };
}

/** `waves_admin_import_report` → a detail, or null when there is no such report. */
export function parseDetail(raw: unknown): ImportReportDetail | null {
  const row = parseRow(raw);
  if (!row) return null;
  const r = raw as Record<string, unknown>;
  return {
    ...row,
    sha256: str(r.sha256),
    r2Key: str(r.r2_key),
    updatedAt: str(r.updated_at),
  };
}

/** 1536 → "1.5 KB". */
export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  if (bytes < 1024 * 1024) return `${Math.round((bytes / 1024) * 10) / 10} KB`;
  return `${Math.round((bytes / (1024 * 1024)) * 10) / 10} MB`;
}

/** Whole days until the report is purged; 0 once it is due. Null when unknown. */
export function daysLeft(expiresAt: string | null, nowMs: number): number | null {
  if (!expiresAt) return null;
  const at = Date.parse(expiresAt);
  if (!Number.isFinite(at)) return null;
  return Math.max(0, Math.ceil((at - nowMs) / 86_400_000));
}

/** True for the types the phone redacts before sending (text). */
export function isTextMime(mime: string): boolean {
  return mime.startsWith('text/') || mime === 'application/json' || mime === 'application/x-ofx';
}

/** Check a triage edit before it is written. Throws with a sentence for the banner. */
export function validateTriage(
  status: unknown,
  note: unknown,
): { status: ImportStatus; note: string } {
  if (!isStatus(status)) throw new Error(`Status must be one of ${STATUSES.join(', ')}.`);
  const text = typeof note === 'string' ? note.trim() : '';
  if (text.length > NOTE_MAX) throw new Error(`The note is longer than ${NOTE_MAX} characters.`);
  return { status, note: text };
}
