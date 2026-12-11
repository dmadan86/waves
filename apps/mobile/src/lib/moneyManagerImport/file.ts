/**
 * An export file (.xlsx, .xls or .csv) as rows of cells for the core parser.
 *
 * SheetJS is loaded here, on demand, the first time somebody picks a
 * spreadsheet: it is a large module and nothing at launch needs it. Cells come
 * back raw: a date cell is the Excel serial number (the parser knows which
 * column is dates), an amount is a number, text is text. A CSV goes through
 * core's own reader instead (`decodeBytes` + `readTable`): any delimiter,
 * quoted fields, a byte-order mark, UTF-8, UTF-16 or Windows-1252.
 */

import { decodeBytes, LEDGER_MAX_ROWS, readTable, type MmCell } from '@waves/core';

/** Larger than any real export; a decade of entries is a few MB. */
export const MM_MAX_FILE_BYTES = 15 * 1024 * 1024;

export type MmFileFailure = 'too_large' | 'empty' | 'unreadable' | 'too_many_rows';

/** Why a file could not be read; the screen turns `failure` into a sentence. */
export class MmFileError extends Error {
  constructor(readonly failure: MmFileFailure) {
    super(`import file: ${failure}`);
    this.name = 'MmFileError';
  }
}

/** `.xlsx` (and the older `.xls`), judged by name first since pickers label them loosely. */
export function isMmSpreadsheet(name: string, mimeType?: string | null): boolean {
  if (/\.xlsx?$/i.test(name)) return true;
  if (/\.[a-z0-9]+$/i.test(name)) return false;
  return /spreadsheetml|ms-excel/i.test(mimeType ?? '');
}

/** A delimited text file: `.csv`, `.tsv` or `.txt`, or a text/csv type with no extension. */
export function isCsvFile(name: string, mimeType?: string | null): boolean {
  if (/\.(?:csv|tsv|txt)$/i.test(name)) return true;
  if (/\.[a-z0-9]+$/i.test(name)) return false;
  return /csv|tab-separated|text\/plain/i.test(mimeType ?? '');
}

/** One sheet of a workbook (a CSV is one sheet with no name). */
export interface ImportSheet {
  readonly name: string;
  readonly rows: MmCell[][];
}

/** Rows beyond the entries themselves: a title, a header, a footer or two. */
const ROW_SLACK = 100;

const hasText = (rows: readonly (readonly MmCell[])[]): boolean =>
  rows.some((row) => row.some((cell) => cell !== null && String(cell).trim() !== ''));

/** Every sheet with anything on it, as rows of raw cells. Throws {@link MmFileError}. */
export async function sheetsFromWorkbook(bytes: Uint8Array): Promise<ImportSheet[]> {
  if (bytes.byteLength === 0) throw new MmFileError('empty');
  if (bytes.byteLength > MM_MAX_FILE_BYTES) throw new MmFileError('too_large');
  const XLSX = await import('xlsx');
  let workbook: ReturnType<typeof XLSX.read>;
  // Money Manager writes zip entries with a zero "uncompressed size", and SheetJS
  // says so on console.error for every entry while reading them fine. In a dev
  // build that is a red error toast per entry for a file that is perfectly good,
  // so that one complaint is muted for the length of the read.
  const consoleError = console.error;
  console.error = (...args: unknown[]) => {
    if (typeof args[0] === 'string' && args[0].startsWith('Bad uncompressed size')) return;
    consoleError(...args);
  };
  try {
    workbook = XLSX.read(bytes, { type: 'array', cellDates: false, cellNF: false });
  } catch {
    throw new MmFileError('unreadable');
  } finally {
    console.error = consoleError;
  }
  const sheets: ImportSheet[] = [];
  for (const name of workbook.SheetNames) {
    const sheet = workbook.Sheets[name];
    if (!sheet?.['!ref']) continue;
    const range = XLSX.utils.decode_range(sheet['!ref']);
    // Refuse before walking a sheet of a million rows cell by cell.
    if (range.e.r - range.s.r > LEDGER_MAX_ROWS + ROW_SLACK) {
      // Only fatal when no other sheet could hold the entries instead.
      if (workbook.SheetNames.length === 1) throw new MmFileError('too_many_rows');
      continue;
    }
    const rows = XLSX.utils.sheet_to_json<MmCell[]>(sheet, {
      header: 1,
      raw: true,
      defval: null,
      blankrows: true,
    });
    if (hasText(rows)) sheets.push({ name, rows });
  }
  if (sheets.length === 0) throw new MmFileError('empty');
  return sheets;
}

/** The first sheet with anything on it, as rows of raw cells. Throws {@link MmFileError}. */
export async function rowsFromWorkbook(bytes: Uint8Array): Promise<MmCell[][]> {
  const [first] = await sheetsFromWorkbook(bytes);
  return first!.rows;
}

/** A CSV (any delimiter, any of the usual encodings) as rows. Throws {@link MmFileError}. */
export function rowsFromCsv(bytes: Uint8Array): MmCell[][] {
  if (bytes.byteLength === 0) throw new MmFileError('empty');
  if (bytes.byteLength > MM_MAX_FILE_BYTES) throw new MmFileError('too_large');
  const decoded = decodeBytes(bytes);
  // A zip or a PDF renamed .csv decodes to control characters, not text.
  const controls = decoded.text.slice(0, 2000).match(/[\u0000-\u0008\u000e-\u001f]/g);
  if (controls && controls.length > 20) throw new MmFileError('unreadable');
  const table = readTable(decoded.text);
  if (table.rows.length > LEDGER_MAX_ROWS + ROW_SLACK) throw new MmFileError('too_many_rows');
  const rows = table.rows.map((row) => [...row] as MmCell[]);
  if (!hasText(rows)) throw new MmFileError('empty');
  return rows;
}

/** A picked file's sheets, by its name: a workbook's, or the CSV's one. */
export async function sheetsFromFile(
  bytes: Uint8Array,
  name: string,
  mimeType?: string | null,
): Promise<ImportSheet[]> {
  if (isCsvFile(name, mimeType)) return [{ name: '', rows: rowsFromCsv(bytes) }];
  if (isMmSpreadsheet(name, mimeType)) return sheetsFromWorkbook(bytes);
  throw new MmFileError('unreadable');
}
