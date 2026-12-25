import { SyncTable } from '@waves/core';

/**
 * The big mirror tables Home never reads. Hydration loads everything else first
 * (so `hydrated` flips early) and these right after, off the launch path.
 * Screens that read them wait on `deferredLoaded`.
 */
export const DEFERRED_TABLES: readonly SyncTable[] = [
  SyncTable.CompanyAttendance,
  SyncTable.ActivityLog,
  // Not Captures: Review and the tab badge read it at once, and it is a few hundred rows, so it
  // loads with Home instead of waiting behind the activity log and attendance.
];
