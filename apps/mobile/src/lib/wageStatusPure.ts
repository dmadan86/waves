/** Pay wages: each person's status and the team's working days for a period. Pure. */

export type WageStatus = 'present' | 'leave' | 'absent';

interface Mark {
  readonly memberId: string;
  readonly day: string;
  readonly status: 'present' | 'half' | 'absent';
}
interface Leave {
  readonly memberId: string;
  readonly startDay: string;
  readonly endDay: string;
  readonly status: 'pending' | 'approved' | 'rejected';
}

/** Leave: approved leave overlaps the period and no day was worked. Absent: no worked days (workedDaysText is ''). Else present. */
export function wageStatus(
  memberId: string,
  workedDays: string,
  leave: readonly Leave[],
  start: string,
  end: string,
): WageStatus {
  const worked = workedDays.trim() !== '' && Number(workedDays) !== 0;
  // Approved leave only matters when no day was worked: a part-leave week is still paid for the days worked.
  if (
    !worked &&
    leave.some(
      (l) =>
        l.memberId === memberId &&
        l.status === 'approved' &&
        l.startDay <= end &&
        l.endDay >= start,
    )
  )
    return 'leave';
  return worked ? 'present' : 'absent';
}

/** Days in the period on which at least one of these people was marked present or half. */
export function teamWorkingDays(
  marks: Iterable<Mark>,
  memberIds: ReadonlySet<string>,
  start: string,
  end: string,
): number {
  const days = new Set<string>();
  for (const m of marks)
    if (memberIds.has(m.memberId) && m.day >= start && m.day <= end && m.status !== 'absent')
      days.add(m.day);
  return days.size;
}
