/**
 * Writes a chat export to a temp file and opens the share sheet, deleting the
 * file afterwards, exactly as the other exports do (Settings > Export, the
 * company export). Two steps, so the caller charges the export only once the
 * file exists: `prepare*` makes the file (or says this build cannot),
 * `shareFile` hands it over and deletes it, `discardFile` deletes it unshared.
 * The PDF goes through the soft-failing expo-print seam, so a build without it
 * says so instead of crashing.
 */

import { decode } from 'base64-arraybuffer';
import * as FileSystem from 'expo-file-system';
import * as Sharing from 'expo-sharing';

import { workbookToBase64 } from '@/data/groupExportXlsx';
import { printHtmlToFile } from '@/lib/print';

import type { WorkBook } from 'xlsx';

const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const XLSX_UTI = 'org.openxmlformats.spreadsheetml.sheet';

export interface PreparedFile {
  file: FileSystem.File;
  mimeType: string;
  UTI: string;
}

/** Whether this phone can open a share sheet at all. */
export function canShare(): Promise<boolean> {
  return Sharing.isAvailableAsync().catch(() => false);
}

/** The spreadsheet written to the cache. Throws when it cannot be written. */
export function prepareXlsx(workbook: WorkBook, filename: string): PreparedFile {
  const bytes = new Uint8Array(decode(workbookToBase64(workbook)));
  const file = new FileSystem.File(FileSystem.Paths.cache, filename);
  if (file.exists) file.delete();
  file.create();
  file.write(bytes);
  return { file, mimeType: XLSX_MIME, UTI: XLSX_UTI };
}

/** The page printed to a PDF; null when this build has no printer (expo-print not linked). */
export async function preparePdf(html: string): Promise<PreparedFile | null> {
  const uri = await printHtmlToFile(html);
  if (!uri) return null;
  return { file: new FileSystem.File(uri), mimeType: 'application/pdf', UTI: 'com.adobe.pdf' };
}

/** Deletes a prepared file; the file holds the person's entries. */
export function discardFile(prepared: PreparedFile): void {
  try {
    if (prepared.file.exists) prepared.file.delete();
  } catch {
    // A failed clean-up must not hide the result.
  }
}

/** Opens the share sheet for a prepared file, then deletes it. */
export async function shareFile(prepared: PreparedFile, dialogTitle: string): Promise<void> {
  try {
    await Sharing.shareAsync(prepared.file.uri, {
      mimeType: prepared.mimeType,
      dialogTitle,
      UTI: prepared.UTI,
    });
  } finally {
    discardFile(prepared);
  }
}
