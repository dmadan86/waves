import * as FileSystem from 'expo-file-system';

/**
 * expo-print names its file with a random id ("3554d4ec-….pdf"), and that is the
 * name the recipient sees and saves. Move the printed file into the cache under
 * `fileName` and return it to share; if the move fails, share the printer's file.
 */
export function renamePrintedPdf(printedUri: string, fileName: string): FileSystem.File {
  const printed = new FileSystem.File(printedUri);
  try {
    const named = new FileSystem.File(FileSystem.Paths.cache, fileName);
    if (named.exists) named.delete();
    printed.move(named);
    return named;
  } catch {
    return printed;
  }
}
