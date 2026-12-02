/** Writes CSV text to a temp file and opens the share sheet, as Settings > Export does. */
import * as FileSystem from 'expo-file-system';
import * as Sharing from 'expo-sharing';

export async function shareCsv(filename: string, text: string, dialogTitle: string): Promise<void> {
  const file = new FileSystem.File(FileSystem.Paths.cache, filename);
  if (file.exists) file.delete();
  file.create();
  file.write(text);
  try {
    if (!(await Sharing.isAvailableAsync())) throw new Error('SHARE_UNAVAILABLE');
    await Sharing.shareAsync(file.uri, {
      mimeType: 'text/csv',
      dialogTitle,
      UTI: 'public.comma-separated-values-text',
    });
  } finally {
    try {
      if (file.exists) file.delete();
    } catch {
      // A stale temp file is harmless.
    }
  }
}
