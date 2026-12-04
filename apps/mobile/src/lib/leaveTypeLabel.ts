import type { UiStrings } from '@/i18n';

/** The starter leave types are stored by their English names; show them in the reader's language. */
export function leaveTypeLabel(name: string, t: UiStrings): string {
  const key = name
    .trim()
    .toLowerCase()
    .replace(/ leave$/, '');
  if (key === 'casual') return t.calendar.leaveCasual;
  if (key === 'sick') return t.calendar.leaveSick;
  if (key === 'earned') return t.calendar.leaveEarned;
  return name;
}
