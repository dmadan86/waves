/**
 * Writes a chat export to a temp file and opens the share sheet, deleting the
 * file afterwards, exactly as the other exports do (Settings > Export, the
 * company export). The PDF goes through the soft-failing expo-print seam, so a
 * build without it says so instead of crashing.
 */

import { decode } from 'base64-arraybuffer';
import * as FileSystem from 'expo-file-system';
import * as Sharing from 'expo-sharing';

import { workbookToBase64 } from '@/data/groupExportXlsx';
import { shareTxnPdf } from '@/lib/shareTxnPdf';

import type { WorkBook } from 'xlsx';

const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const XLSX_UTI = 'org.openxmlformats.spreadsheetml.sheet';

export async function shareXlsx(
  workbook: WorkBook,
  filename: string,
  dialogTitle: string,
): Promise<void> {
  const bytes = new Uint8Array(decode(workbookToBase64(workbook)));
  const file = new FileSystem.File(FileSystem.Paths.cache, filename);
  if (file.exists) file.delete();
  file.create();
  file.write(bytes);
  try {
    if (!(await Sharing.isAvailableAsync())) throw new Error('SHARE_UNAVAILABLE');
    await Sharing.shareAsync(file.uri, { mimeType: XLSX_MIME, dialogTitle, UTI: XLSX_UTI });
  } finally {
    try {
      if (file.exists) file.delete();
    } catch {
      // The file holds the person's entries; a failed clean-up must not hide the share result.
    }
  }
}

/** False when this build has no PDF printer (expo-print not linked). */
export function sharePdf(html: string, dialogTitle: string): Promise<boolean> {
  return shareTxnPdf(html, dialogTitle);
}
