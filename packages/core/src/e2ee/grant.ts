import { parseHlc } from './hlc';
import type { RecordState } from './merge';

export type HistoryGrant =
  | { readonly mode: 'all' }
  | { readonly mode: 'none'; readonly since: string | number }
  | { readonly mode: 'from'; readonly from: number };

function creationTime(record: RecordState): number {
  if (record.createdHlc) return parseHlc(record.createdHlc).wall;
  let earliest = Number.POSITIVE_INFINITY;
  for (const [, hlc] of Object.values(record.fields))
    earliest = Math.min(earliest, parseHlc(hlc).wall);
  return earliest;
}

function boundary(grant: Exclude<HistoryGrant, { mode: 'all' }>): number {
  if (grant.mode === 'from') return grant.from;
  return typeof grant.since === 'number' ? grant.since : parseHlc(grant.since).wall;
}

export function filterByGrant<T extends RecordState>(
  records: readonly T[],
  grant: HistoryGrant,
): T[] {
  if (grant.mode === 'all') return [...records];
  const since = boundary(grant);
  return records.filter((record) => creationTime(record) >= since);
}

export function refuseOutsideGrant(records: readonly RecordState[], grant: HistoryGrant): boolean {
  return filterByGrant(records, grant).length !== records.length;
}
