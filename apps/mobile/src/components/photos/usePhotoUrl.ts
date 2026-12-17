/**
 * Where a grid picture can be drawn from: the copy on this phone when there is
 * one (asked during render, so a picture the phone holds never flashes a
 * spinner), else a short-lived signed URL through its own bucket's door. A bill
 * attachment is signed by its expense (party-only rows are checked again by
 * the server); a group photo and a kept bill by path.
 */

import { useQuery } from '@tanstack/react-query';

import type { GridPhoto } from '@/lib/groupPhotoGrid';
import { imageUrl, restrictedImageUrl } from '@/lib/storage';
import { cacheImage, cachedImageUri } from '@/lib/storage/imageCache';
import { localThumbUri } from '@/lib/storage/thumbStore';

type Source = Pick<GridPhoto, 'bucket' | 'path' | 'subjectId' | 'kind'>;

/** The full-size copy on this phone, or null. */
export function localPhotoUri(photo: Source): string | null {
  return cachedImageUri(photo.bucket, photo.path);
}

/** The small copy on this phone (`thumbStore`), or null. */
export function localPhotoThumb(photo: Source): string | null {
  return localThumbUri(photo.bucket, photo.path);
}

async function mint(photo: Source): Promise<string | null> {
  const url =
    photo.bucket === 'expense-attachments'
      ? await restrictedImageUrl('expense-attachments', photo.subjectId, photo.path)
      : await imageUrl(photo.bucket, photo.path);
  // Keep the bytes so the next view, offline included, reads them from disk.
  if (url && photo.kind === 'image') void cacheImage(photo.bucket, photo.path, url);
  return url;
}

/** The query that mints a picture's signed URL (shared by tiles and the viewer, so one ask serves both). */
export function photoUrlQuery(photo: Source | null, wanted: boolean) {
  return {
    queryKey: ['photo-url', photo?.bucket, photo?.path, photo?.subjectId],
    queryFn: () => (photo ? mint(photo) : Promise.resolve(null)),
    enabled: wanted && photo !== null,
    // A signed URL lives an hour; ask again well before.
    staleTime: 40 * 60_000,
    gcTime: 50 * 60_000,
    retry: 1,
  };
}

/**
 * A signed URL for a picture, only when `wanted` (nothing local to draw). The
 * answer is `undefined` while asking and null when there is nothing to show
 * (offline, or the object is gone).
 */
export function useRemotePhotoUrl(
  photo: Source | null,
  wanted: boolean,
): string | null | undefined {
  const query = useQuery(photoUrlQuery(photo, wanted));
  if (!wanted || !photo) return null;
  if (query.isPending) return undefined;
  return query.data ?? null;
}
