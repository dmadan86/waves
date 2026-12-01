import { SyncTable } from '@waves/core';

/**
 * The big mirror tables Home never reads. Hydration loads everything else first
 * (so `hydrated` flips early) and these right after, off the launch path.
 * Screens that read them wait on `deferredLoaded`.
 */
export const DEFERRED_TABLES: readonly SyncTable[] = [
  SyncTable.CompanyAttendance,
  SyncTable.ActivityLog,
  SyncTable.Captures,
];
