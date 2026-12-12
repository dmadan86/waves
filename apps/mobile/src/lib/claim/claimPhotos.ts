/**
 * Bill photos for a claim PDF, resized to inline JPEGs. A photo on this phone is read in place;
 * a server photo (a company entry, or an older Personal one) is downloaded to the cache first and
 * the copy deleted straight after. A photo that cannot be read is left out, never a failure.
 */
import { randomUUID } from 'expo-crypto';
import * as FileSystem from 'expo-file-system';

import { claimPhotoDataUri } from '@/lib/image';

export async function claimPhotoSources(uris: readonly string[]): Promise<string[]> {
  const out: string[] = [];
  for (const uri of uris) {
    const remote = /^https?:/i.test(uri);
    const temp = remote
      ? new FileSystem.File(FileSystem.Paths.cache, `claim-${randomUUID()}.jpg`)
      : null;
    try {
      if (temp) await FileSystem.File.downloadFileAsync(uri, temp, { idempotent: true });
      const inline = await claimPhotoDataUri(temp ? temp.uri : uri);
      if (inline) out.push(inline);
    } catch {
      // Left out: the table then says "No" for the bill.
    } finally {
      try {
        if (temp?.exists) temp.delete();
      } catch {
        // A stray cache file is cleared with the cache.
      }
    }
  }
  return out;
}
