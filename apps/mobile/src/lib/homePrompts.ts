/**
 * Which "ask" gets a row on Home's "Needs your attention", and when.
 *
 * These used to open as modals (backup, restore, daily tip, guest sign-up).
 * App lock is no longer asked for here: it lives in Settings › Security. Its
 * place is a reminder for a permission that is off and matters
 * (`lib/permissionReminders`). None of them is urgent, so each is now a dismissible row and at most
 * one shows at a time: calm beats a stack. Pure rules here; the storage and the
 * rows are `components/home/HomePromptRows`.
 */

import AsyncStorage from '@react-native-async-storage/async-storage';

export const GUEST_MIN_EXPENSES = 3;
export const BACKUP_MIN_RECORDS = 10;
export const BACKUP_MIN_DAYS = 7;
export const TIP_FROM_DAY = 3;
/** The coach-marks wait for the second Home visit: the first one is for looking. */
export const TOUR_MIN_VISIT = 2;

const DAY_MS = 86_400_000;

/** Whole days since the account was created; 0 when the date is unknown. */
export function daysUsed(createdAt: string | null | undefined, now: number): number {
  const at = createdAt ? Date.parse(createdAt) : NaN;
  return Number.isFinite(at) ? Math.max(0, Math.floor((now - at) / DAY_MS)) : 0;
}

/** The daily tip row: from day 3, one tip, hidden for the rest of the day once closed. */
export const wantsTipRow = (i: {
  daysUsed: number;
  hasTip: boolean;
  hiddenOn: string | null;
  today: string;
}): boolean => i.hasTip && i.daysUsed >= TIP_FROM_DAY && i.hiddenOn !== i.today;

export const wantsGuestRow = (i: {
  isGuest: boolean;
  expenses: number;
  hiddenOn: string | null;
  today: string;
}): boolean => i.isGuest && i.expenses >= GUEST_MIN_EXPENSES && i.hiddenOn !== i.today;

/** Enough in the ledger, or enough days in, for a backup to be worth a mention. */
export const backupWorthAsking = (recordCount: number, days: number): boolean =>
  recordCount >= BACKUP_MIN_RECORDS || days >= BACKUP_MIN_DAYS;

export const tourDue = (visits: number | null): boolean =>
  visits !== null && visits >= TOUR_MIN_VISIT;

export type PromptRowKey = 'restore' | 'backup' | 'permission' | 'tip' | 'guest';
const ORDER: readonly PromptRowKey[] = ['restore', 'backup', 'permission', 'guest', 'tip'];

/** The one row to show: the most useful of those that want to. */
export function pickPromptRow(wants: Readonly<Record<PromptRowKey, boolean>>): PromptRowKey | null {
  return ORDER.find((key) => wants[key]) ?? null;
}

const slot = (name: string, ownerId: string): string => `waves.homePrompt.${name}.${ownerId}`;

export async function loadPromptStamp(name: string, ownerId: string): Promise<string | null> {
  return ownerId ? AsyncStorage.getItem(slot(name, ownerId)).catch(() => null) : null;
}

export async function savePromptStamp(name: string, ownerId: string, value: string): Promise<void> {
  if (ownerId) await AsyncStorage.setItem(slot(name, ownerId), value).catch(() => {});
}

/** Count one more Home visit for this account and return the new total. */
export async function bumpHomeVisits(ownerId: string): Promise<number> {
  const before = Number(await loadPromptStamp('visits', ownerId)) || 0;
  await savePromptStamp('visits', ownerId, String(before + 1));
  return before + 1;
}
