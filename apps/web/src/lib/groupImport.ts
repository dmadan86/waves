/**
 * Reading a file into a group, in the browser. The parsing, layout detection,
 * name resolution and duplicate check are @waves/core's (the phone runs the same);
 * this file is the file reader, the people match and the chunked write around
 * them. Amounts are bigint until the wire, where they are decimal strings.
 */

import * as XLSX from 'xlsx';

import {
  GHOST,
  IMPORT_CHUNK_SIZE,
  MAX_IMPORT_BYTES,
  MAX_IMPORT_ROWS,
  decodeBytes,
  excelSerialToIso,
  findDuplicates,
  readTable,
  resolveDraft,
  type CurrencyCode,
  type DedupeRow,
  type DetectedLayout,
  type ExistingExpense,
  type FieldKey,
  type GroupMemberRef,
  type ImportDraft,
  type ImportDuplicateMatch,
  type ImportIssue,
  type PersonColumn,
  type ResolvedExpense,
  type ResolvedRow,
  type TableRead,
} from '@waves/core';
import type { Expense } from '@waves/api-client';

export { GHOST };

export type FileFailure = 'too_large' | 'too_many_rows' | 'empty' | 'encoding' | 'unreadable';

export class GroupImportFileError extends Error {
  constructor(readonly failure: FileFailure) {
    super(`import file: ${failure}`);
    this.name = 'GroupImportFileError';
  }
}

/** The table's rows without blank lines, numbered as the file numbered them. */
export function tableFromRows(rows: readonly (readonly string[])[]): TableRead {
  const kept: string[][] = [];
  const lines: number[] = [];
  rows.forEach((row, index) => {
    const cells = row.map((cell) => cell.trim());
    if (cells.every((cell) => cell === '')) return;
    kept.push(cells);
    lines.push(index + 1);
  });
  return { rows: kept, lines, delimiter: ',' };
}

function withinRows(table: TableRead): TableRead {
  if (table.rows.length === 0) throw new GroupImportFileError('empty');
  if (table.rows.length - 1 > MAX_IMPORT_ROWS) throw new GroupImportFileError('too_many_rows');
  return table;
}

interface Cell {
  t?: string;
  v?: unknown;
  z?: string | number;
}

function cellText(cell: Cell | undefined): string {
  if (!cell || cell.v === undefined || cell.v === null || cell.t === 'e') return '';
  if (cell.t === 'n' && typeof cell.v === 'number') {
    // A date cell is read as its day, not SheetJS's month-first display string.
    if (typeof cell.z === 'string' && XLSX.SSF.is_date(cell.z)) {
      const iso = excelSerialToIso(Math.floor(cell.v));
      if (iso) return iso;
    }
    return String(Number(cell.v.toPrecision(15)));
  }
  if (cell.t === 'd' && cell.v instanceof Date) return cell.v.toISOString().slice(0, 10);
  return String(cell.v);
}

function tableFromWorkbook(bytes: Uint8Array): TableRead {
  let workbook: XLSX.WorkBook;
  try {
    workbook = XLSX.read(bytes, { type: 'array', cellNF: true, cellDates: false });
  } catch {
    throw new GroupImportFileError('unreadable');
  }
  for (const name of workbook.SheetNames) {
    const sheet = workbook.Sheets[name];
    if (!sheet?.['!ref']) continue;
    const range = XLSX.utils.decode_range(sheet['!ref']);
    if (range.e.r - range.s.r > MAX_IMPORT_ROWS + 50) {
      throw new GroupImportFileError('too_many_rows');
    }
    const rows: string[][] = [];
    for (let r = range.s.r; r <= range.e.r; r += 1) {
      const row: string[] = [];
      for (let c = range.s.c; c <= range.e.c; c += 1) {
        row.push(cellText(sheet[XLSX.utils.encode_cell({ r, c })] as Cell | undefined));
      }
      rows.push(row);
    }
    const table = tableFromRows(rows);
    if (table.rows.length > 0) return withinRows(table);
  }
  throw new GroupImportFileError('empty');
}

/** A picked file's bytes to a table; throws {@link GroupImportFileError}. */
export function tableFromBytes(
  bytes: Uint8Array,
  name: string,
): { table: TableRead; kind: 'csv' | 'xlsx' } {
  if (bytes.byteLength > MAX_IMPORT_BYTES) throw new GroupImportFileError('too_large');
  if (bytes.byteLength === 0) throw new GroupImportFileError('empty');
  if (/\.xlsx?$/i.test(name)) return { table: tableFromWorkbook(bytes), kind: 'xlsx' };
  const decoded = decodeBytes(bytes);
  // A guessed character in a name would become a person who does not exist.
  if (decoded.lossy) throw new GroupImportFileError('encoding');
  return { table: withinRows(readTable(decoded.text)), kind: 'csv' };
}

// ── columns ─────────────────────────────────────────────────────────────────

export const COLUMN_CHOICES = [
  'date',
  'description',
  'amount',
  'currency',
  'paid_by',
  'split',
  'category',
  'type',
  'person',
  'ignore',
] as const;
export type ColumnChoice = (typeof COLUMN_CHOICES)[number];

const FIELD_CHOICES: ReadonlySet<string> = new Set(
  COLUMN_CHOICES.filter((choice) => choice !== 'person' && choice !== 'ignore'),
);

export function choiceForColumn(layout: DetectedLayout, column: number): ColumnChoice {
  if (layout.personColumns.some((entry) => entry.column === column)) return 'person';
  for (const [field, index] of Object.entries(layout.columns)) {
    if (index === column && FIELD_CHOICES.has(field)) return field as ColumnChoice;
  }
  return 'ignore';
}

/** The layout with `column` told to be `choice`; a new layout, the old is not mutated. */
export function remapColumn(
  layout: DetectedLayout,
  header: readonly string[],
  column: number,
  choice: ColumnChoice,
): DetectedLayout {
  const columns: Partial<Record<FieldKey, number>> = {};
  for (const [field, index] of Object.entries(layout.columns)) {
    if (index !== column) columns[field as FieldKey] = index;
  }
  const personColumns: PersonColumn[] = layout.personColumns.filter(
    (entry) => entry.column !== column,
  );
  if (choice === 'person') {
    personColumns.push({ name: (header[column] ?? '').trim() || `#${column + 1}`, column });
  } else if (choice !== 'ignore') {
    columns[choice as FieldKey] = column;
  }
  return { ...layout, columns, personColumns };
}

export function layoutIsReadable(layout: DetectedLayout): boolean {
  return (
    layout.headerRow >= 0 &&
    (layout.columns.amount !== undefined || layout.personColumns.length > 0)
  );
}

// ── people ──────────────────────────────────────────────────────────────────

export function foldName(name: string): string {
  return name
    .normalize('NFD')
    .replace(/\p{M}+/gu, '')
    .normalize('NFC')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

/** File name to member id, only where exactly one member has that name. */
export function matchByName(
  people: readonly string[],
  members: readonly GroupMemberRef[],
): Record<string, string> {
  const byName = new Map<string, GroupMemberRef[]>();
  for (const member of members) {
    const key = foldName(member.name);
    if (key !== '') byName.set(key, [...(byName.get(key) ?? []), member]);
  }
  const matched: Record<string, string> = {};
  const taken = new Set<string>();
  for (const person of people) {
    const found = byName.get(foldName(person));
    if (found?.length !== 1) continue;
    const only = found[0]!;
    if (taken.has(only.id)) continue;
    taken.add(only.id);
    matched[person] = only.id;
  }
  return matched;
}

// ── review ──────────────────────────────────────────────────────────────────

export function existingFromExpenses(rows: readonly Expense[]): ExistingExpense[] {
  const existing: ExistingExpense[] = [];
  for (const row of rows) {
    const version = row.currentVersion;
    if (row.deleted_at || !version) continue;
    try {
      existing.push({
        id: row.id,
        date: version.expense_date,
        currency: version.currency,
        amount: BigInt(version.amount),
        description: version.description,
      });
    } catch {
      // An amount that is not an integer cannot be compared.
    }
  }
  return existing;
}

export type RowStatus = 'ok' | 'attention' | 'wont' | 'duplicate';

export interface ReviewRow {
  readonly key: string;
  readonly line: number | null;
  readonly kind: 'expense' | 'settlement';
  readonly date: string | null;
  readonly description: string;
  readonly amount: bigint | null;
  readonly currency: string;
  readonly status: RowStatus;
  readonly selectable: boolean;
  readonly ticked: boolean;
  readonly issues: readonly ImportIssue[];
  readonly duplicate: ImportDuplicateMatch['level'] | null;
}

export interface ReviewModel {
  readonly rows: readonly ReviewRow[];
  readonly selected: readonly ResolvedRow[];
  readonly people: readonly { name: string; memberId: string | null }[];
  readonly equal: ReadonlySet<string>;
  /** Ticked expenses in the group's currency, summed exactly. */
  readonly total: bigint;
}

export interface ReviewInput {
  readonly draft: ImportDraft;
  readonly mapping: Readonly<Record<string, string>>;
  readonly members: readonly GroupMemberRef[];
  readonly groupCurrency: CurrencyCode;
  readonly importerMemberId: string | null;
  readonly existing: readonly ExistingExpense[];
  readonly ticks: Readonly<Record<string, boolean>>;
}

export function buildReview(input: ReviewInput): ReviewModel {
  const { draft } = input;
  const resolved = resolveDraft(draft, input.mapping, {
    groupCurrency: input.groupCurrency,
    members: input.members,
    importerMemberId: input.importerMemberId,
  });
  const accepted = new Map(resolved.rows.map((row) => [row.key, row]));
  const rejected = new Map(resolved.rejected.map((row) => [row.row.key, row]));
  const dupRows: DedupeRow[] = resolved.rows
    .filter((row): row is ResolvedExpense => row.kind === 'expense')
    .map((row) => ({
      key: row.key,
      date: row.date,
      currency: row.currency,
      amount: row.amount,
      description: row.description,
    }));
  const report = findDuplicates(dupRows, input.existing);

  const rows: ReviewRow[] = [];
  for (const source of draft.rows) {
    const fail = rejected.get(source.key);
    if (fail) {
      rows.push({
        key: source.key,
        line: source.row,
        kind: source.kind,
        date: source.date,
        description: source.description,
        amount: source.amount,
        currency: source.currency ?? input.groupCurrency,
        status: 'wont',
        selectable: false,
        ticked: false,
        issues: fail.issues,
        duplicate: null,
      });
      continue;
    }
    const row = accepted.get(source.key);
    if (!row) continue;
    const match = report.existing.get(row.key);
    const duplicate = match ? match.level : null;
    const warned =
      row.issues.some((issue) => issue.severity === 'warning') ||
      row.currency !== input.groupCurrency;
    rows.push({
      key: row.key,
      line: row.row,
      kind: row.kind,
      date: row.date,
      description: row.description,
      amount: row.amount,
      currency: row.currency,
      status: duplicate ? 'duplicate' : warned ? 'attention' : 'ok',
      selectable: true,
      // A likely duplicate starts unticked; the person may tick it back.
      ticked: input.ticks[row.key] ?? duplicate !== 'likely',
      issues: row.issues,
      duplicate,
    });
  }

  const tickedKeys = new Set(rows.filter((row) => row.ticked).map((row) => row.key));
  const selected = resolved.rows.filter((row) => tickedKeys.has(row.key));
  let total = 0n;
  const used = new Set<string>();
  for (const row of selected) {
    if (row.kind === 'expense') {
      if (row.currency === input.groupCurrency) total += row.amount;
      for (const name of [...Object.keys(row.payers), ...Object.keys(row.shares)]) used.add(name);
    } else {
      used.add(row.from).add(row.to);
    }
  }
  return {
    rows,
    selected,
    // People no ticked row mentions are left out, so no stray ghost is made.
    people: resolved.people
      .filter((person) => used.has(person.name))
      .map((person) => ({ name: person.name, memberId: person.memberId })),
    equal: new Set(draft.rows.filter((row) => row.split?.kind === 'equal').map((row) => row.key)),
    total,
  };
}

// ── the write ───────────────────────────────────────────────────────────────

export type ImportSource = 'csv' | 'splitwise' | 'waves_csv' | 'xlsx';

export function importSourceFor(layoutKind: string, fileKind: 'csv' | 'xlsx'): ImportSource {
  if (layoutKind === 'splitwise') return 'splitwise';
  if (layoutKind === 'waves_csv') return 'waves_csv';
  return fileKind === 'xlsx' ? 'xlsx' : 'csv';
}

/** The wire rows: minor units as strings, never a double. */
export function importRows(
  model: ReviewModel,
  ids: Readonly<Record<string, string>>,
): { expenses: Record<string, unknown>[]; settlements: Record<string, unknown>[] } {
  const strings = (record: Readonly<Record<string, bigint>>) =>
    Object.fromEntries(Object.entries(record).map(([name, value]) => [name, value.toString()]));
  const expenses: Record<string, unknown>[] = [];
  const settlements: Record<string, unknown>[] = [];
  for (const row of model.selected) {
    if (row.kind === 'expense') {
      expenses.push({
        clientMutationId: ids[row.key],
        description: row.description,
        category: row.category,
        date: row.date,
        currency: row.currency,
        amount: row.amount.toString(),
        payers: strings(row.payers),
        shares: strings(row.shares),
        ...(model.equal.has(row.key) ? { splitHint: 'equal' } : {}),
      });
    } else {
      settlements.push({
        clientMutationId: ids[row.key],
        from: row.from,
        to: row.to,
        currency: row.currency,
        amount: row.amount.toString(),
        method: 'other',
        status: 'confirmed',
        note: row.description,
        at: row.date,
      });
    }
  }
  return { expenses, settlements };
}

/** One id per key, keeping any already chosen: a retry must replay, not duplicate. */
export function ensureIds(
  keys: readonly string[],
  existing: Readonly<Record<string, string>>,
  make: () => string,
): Record<string, string> {
  const ids: Record<string, string> = { ...existing };
  for (const key of keys) ids[key] ??= make();
  return ids;
}

export interface RpcLike {
  rpc: (
    name: string,
    params: Record<string, unknown>,
  ) => PromiseLike<{ data: unknown; error: { message: string } | null }>;
}

export class ImportChunkError extends Error {
  constructor(
    message: string,
    readonly done: number,
    readonly total: number,
  ) {
    super(message);
    this.name = 'ImportChunkError';
  }
}

/**
 * `waves_import_into_group`, one chunk at a time under one batch id. Expenses go
 * first, then settlements; the last chunk is the only one marked final.
 */
export async function writeImport(
  client: RpcLike,
  input: {
    groupId: string;
    batchId: string;
    source: ImportSource;
    people: readonly { name: string; memberId: string | null }[];
    expenses: Record<string, unknown>[];
    settlements: Record<string, unknown>[];
    chunkSize?: number;
    onProgress?: (done: number, total: number) => void;
  },
): Promise<{ expenses: number; settlements: number; ghosts: number }> {
  const total = input.expenses.length + input.settlements.length;
  const size = Math.max(1, Math.floor(input.chunkSize ?? IMPORT_CHUNK_SIZE));
  const chunks = Math.max(1, Math.ceil(total / size));
  let totals = { expenses: 0, settlements: 0, ghosts: 0 };
  let done = 0;
  for (let index = 0; index < chunks; index += 1) {
    const from = index * size;
    const to = Math.min(total, from + size);
    const { data, error } = await client.rpc('waves_import_into_group', {
      p_group_id: input.groupId,
      p_batch_id: input.batchId,
      p_source: input.source,
      p_people: input.people,
      p_expenses: input.expenses.slice(
        Math.min(from, input.expenses.length),
        Math.min(to, input.expenses.length),
      ),
      p_settlements: input.settlements.slice(
        Math.max(0, from - input.expenses.length),
        Math.max(0, to - input.expenses.length),
      ),
      p_final: index === chunks - 1,
    });
    if (error) throw new ImportChunkError(error.message, done, total);
    totals = (data as { totals: typeof totals }).totals;
    done = to;
    input.onProgress?.(done, total);
  }
  return totals;
}
