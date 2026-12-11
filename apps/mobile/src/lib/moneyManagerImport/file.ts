/**
 * A Money Manager export (.xlsx), as rows of cells for the core parser.
 *
 * SheetJS is loaded here, on demand, the first time somebody picks a file: it
 * is a large module and nothing at launch needs it. Cells come back raw: a date
 * cell is the Excel serial number (the parser knows which column is dates),
 * an amount is a number, text is text.
 */

import { MM_MAX_ROWS, type MmCell } from '@waves/core';

/** Larger than any real export; a decade of entries is a few MB. */
export const MM_MAX_FILE_BYTES = 15 * 1024 * 1024;

export type MmFileFailure = 'too_large' | 'empty' | 'unreadable' | 'too_many_rows';

/** Why a file could not be read; the screen turns `failure` into a sentence. */
export class MmFileError extends Error {
  constructor(readonly failure: MmFileFailure) {
    super(`money manager file: ${failure}`);
    this.name = 'MmFileError';
  }
}

/** `.xlsx` (and the older `.xls`), judged by name first since pickers label them loosely. */
export function isMmSpreadsheet(name: string, mimeType?: string | null): boolean {
  if (/\.xlsx?$/i.test(name)) return true;
  if (/\.[a-z0-9]+$/i.test(name)) return false;
  return /spreadsheetml|ms-excel/i.test(mimeType ?? '');
}

/** Rows beyond the entries themselves: a title, a header, a footer or two. */
const ROW_SLACK = 100;

/** The first sheet with anything on it, as rows of raw cells. Throws {@link MmFileError}. */
export async function rowsFromWorkbook(bytes: Uint8Array): Promise<MmCell[][]> {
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
  for (const name of workbook.SheetNames) {
    const sheet = workbook.Sheets[name];
    if (!sheet?.['!ref']) continue;
    const range = XLSX.utils.decode_range(sheet['!ref']);
    // Refuse before walking a sheet of a million rows cell by cell.
    if (range.e.r - range.s.r > MM_MAX_ROWS + ROW_SLACK) throw new MmFileError('too_many_rows');
    const rows = XLSX.utils.sheet_to_json<MmCell[]>(sheet, {
      header: 1,
      raw: true,
      defval: null,
      blankrows: true,
    });
    if (rows.some((row) => row.some((cell) => cell !== null && String(cell).trim() !== ''))) {
      return rows;
    }
  }
  throw new MmFileError('empty');
}
