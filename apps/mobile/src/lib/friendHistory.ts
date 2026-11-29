import type { TimelineEntry } from '@/lib/timeline';

/** One shared group and the other person's member id in it. */
export interface PairRef {
  groupId: string;
  otherMemberId: string;
}

/**
 * Every bill you share with one person, across all the groups you share, newest
 * first. A bill counts only when that person is on it, in the group where they
 * are that member.
 */
export function personHistory(
  entries: readonly TimelineEntry[],
  pairs: readonly PairRef[],
): TimelineEntry[] {
  const member = new Map(pairs.map((p) => [p.groupId, p.otherMemberId]));
  return entries
    .filter((e) => {
      const id = member.get(e.groupId);
      return id !== undefined && (e.memberIds?.includes(id) ?? false);
    })
    .sort(
      (a, b) =>
        (a.day < b.day ? 1 : a.day > b.day ? -1 : 0) ||
        (b.at ?? 0) - (a.at ?? 0) ||
        (a.id < b.id ? 1 : -1),
    );
}
