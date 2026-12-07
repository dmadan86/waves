/** Renders HTML to a PDF and opens the share sheet, deleting the temp file after. False when expo-print is not in this build. */
import * as FileSystem from 'expo-file-system';
import * as Sharing from 'expo-sharing';

import { printHtmlToFile } from '@/lib/print';

export async function shareTxnPdf(html: string, dialogTitle: string): Promise<boolean> {
  const uri = await printHtmlToFile(html);
  if (!uri) return false;
  const pdf = new FileSystem.File(uri);
  try {
    if (await Sharing.isAvailableAsync()) {
      await Sharing.shareAsync(uri, {
        mimeType: 'application/pdf',
        dialogTitle,
        UTI: 'com.adobe.pdf',
      });
    }
  } finally {
    try {
      if (pdf.exists) pdf.delete();
    } catch {
      // The PDF holds the person's entries; a failed clean-up must not hide the share result.
    }
  }
  return true;
}
