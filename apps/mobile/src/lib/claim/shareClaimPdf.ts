import * as FileSystem from 'expo-file-system';
import * as Sharing from 'expo-sharing';

import { printHtml, printHtmlToFile } from '@/lib/print';
import { renamePrintedPdf } from '@/lib/namedPdf';

/** Render the claim to a named PDF and open the share sheet; false when printing is not in this build. */
export async function shareClaimPdf(
  html: string,
  fileName: string,
  dialogTitle: string,
): Promise<boolean> {
  const printed = await printHtmlToFile(html);
  if (!printed) return false;
  const pdf = renamePrintedPdf(printed, fileName);
  try {
    if (await Sharing.isAvailableAsync()) {
      await Sharing.shareAsync(pdf.uri, {
        mimeType: 'application/pdf',
        dialogTitle,
        UTI: 'com.adobe.pdf',
      });
    }
  } finally {
    try {
      if ((pdf as FileSystem.File).exists) pdf.delete();
    } catch {
      // The PDF holds the person's bills; a failed clean-up must not hide the share result.
    }
  }
  return true;
}

/** The system print dialog for the claim; false when printing is not in this build. */
export const printClaim = (html: string): Promise<boolean> => printHtml(html);
