/** Pro-trial numbers from raw subscription rows. Pure, so the window maths is testable. */

const DAY = 86_400_000;

export interface TrialSub {
  profile_id: string;
  status: string;
  /** When the trial row was granted: the trial's start. */
  created_at: string;
  current_period_end: string | null;
}
export interface PaidSub {
  profile_id: string;
  created_at: string;
}
export interface TrialStats {
  active: number;
  ended: number;
  converted: number;
}

/**
 * Active = trial still running. Ended = ran out in the last 30 days. Converted = of those, bought a
 * store plan (play/appstore) by 7 days after the trial ended (buying during the trial counts).
 */
export function trialStats(
  trials: TrialSub[],
  paid: PaidSub[],
  testIds: Set<string>,
  now: number,
): TrialStats {
  const boughtAt = new Map<string, number[]>();
  for (const p of paid) {
    const list = boughtAt.get(p.profile_id) ?? [];
    list.push(Date.parse(p.created_at));
    boughtAt.set(p.profile_id, list);
  }
  const out: TrialStats = { active: 0, ended: 0, converted: 0 };
  for (const t of trials) {
    if (testIds.has(t.profile_id) || !t.current_period_end) continue;
    const end = Date.parse(t.current_period_end);
    if (end > now) {
      if (t.status === 'active' || t.status === 'grace') out.active += 1;
    } else if (end >= now - 30 * DAY) {
      out.ended += 1;
      const start = Date.parse(t.created_at);
      // A purchase before the trial began is not a conversion; one during it is.
      const bought = (boughtAt.get(t.profile_id) ?? []).some(
        (at) => at >= start && at <= end + 7 * DAY,
      );
      if (bought) out.converted += 1;
    }
  }
  return out;
}
