import { useMemo } from 'react';

import { materialiseCaptures, materialiseCategoryTags, openCaptures } from '@waves/core';

import { useFlagEnabled } from '@/lib/flags';
import { useSync } from '@/sync';

import { capturesToBackup, tagsToBackup } from './extras';

/**
 * Captures and tags as the backup sees them. `bodyV2` is set only with the
 * `personal_local_backup` flag on (default off); a restore reads `captureRows`
 * and `tagRows` either way, so a version 2 body always restores.
 */
export function useBackupExtras(ownerId: string) {
  const { mirror, queue } = useSync();
  const on = useFlagEnabled('personal_local_backup');
  const everyCapture = useMemo(
    () => (ownerId ? materialiseCaptures(mirror, queue, { ownerId }) : []),
    [mirror, queue, ownerId],
  );
  // Restore skips any id this phone already has, assigned ones included.
  const allCaptureIds = useMemo(() => everyCapture.map((c) => c.id), [everyCapture]);
  const captureRows = useMemo(() => openCaptures(everyCapture), [everyCapture]);
  const tagRows = useMemo(
    () => (ownerId ? materialiseCategoryTags(mirror, queue, { ownerId }) : []),
    [mirror, queue, ownerId],
  );
  const bodyV2 = useMemo(
    () =>
      on ? { captures: capturesToBackup(captureRows), tags: tagsToBackup(tagRows) } : undefined,
    [on, captureRows, tagRows],
  );
  return { bodyV2, allCaptureIds, hasExtras: captureRows.length + tagRows.length > 0, tagRows };
}
