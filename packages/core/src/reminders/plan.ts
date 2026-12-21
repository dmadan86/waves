import { deterministicId } from '../ids';
import type { Store } from '../e2ee/merge';
import { pendingFor } from './index';

export interface ReminderAlarmPlan {
  /** Stable OS notification id: scheduling it again replaces the old one, never doubles it. */
  identifier: string;
  reminderId: string;
  date: string;
  fireAt: number;
  title: string;
  note: string;
  category: string;
}

/** The same occurrence always gets the same id on every phone and every re-plan. */
export const reminderAlarmId = (reminderId: string, date: string): string =>
  `rem-${deterministicId(`${reminderId}:${date}`)}`;

/**
 * Alarms this member should hold: assigned to them, still ahead, not done and not declined
 * (`pendingFor` applies those rules), soonest first, at most `cap`.
 */
export function planReminderAlarms(
  store: Store,
  memberId: string,
  nowMs: number,
  opts: { cap?: number; horizonDays?: number } = {},
): ReminderAlarmPlan[] {
  return pendingFor(store, memberId, nowMs, opts.horizonDays ?? 14)
    .slice(0, opts.cap ?? 60)
    .map((row) => ({
      identifier: reminderAlarmId(row.reminder.id, row.date),
      reminderId: row.reminder.id,
      date: row.date,
      fireAt: row.dueMs,
      title: row.reminder.title,
      note: row.reminder.note,
      category: row.reminder.category,
    }));
}
