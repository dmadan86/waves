/**
 * Headless: keeps the OS holding a notification for each upcoming reminder assigned to me, in every
 * Family space on this phone. Content comes from the decrypted records; nothing is sent anywhere.
 */

import { useEffect, useMemo, useSyncExternalStore } from 'react';
import * as Notifications from 'expo-notifications';

import { planReminderAlarms } from '@waves/core';

import { useMyMemberId } from '@/data/personalWealth';
import { e2eeSpace } from '@/e2ee/runtime';
import { useStrings } from '@/i18n';
import { useFamilyRemindersEnabled } from '@/lib/familyReminders/enabled';
import { ensureAndroidChannel, localNotificationsAllowed, pushSupported } from '@/lib/push';

const KEY = 'family.reminder';
// iOS holds at most 64 scheduled notifications for the whole app; leave room for the others.
const CAP = 30;

export interface ReminderAlarm {
  /** Deterministic: the same occurrence is the same OS notification, so re-planning replaces it. */
  id: string;
  fireAt: number;
  title: string;
  body: string;
}

const plans = new Map<string, readonly ReminderAlarm[]>();
// One replacement at a time: two spaces syncing together must not cancel each other's alarms.
let queue: Promise<void> = Promise.resolve();

/** Cancel what is scheduled and schedule every space's plan together under the cap. */
async function replaceAll(): Promise<void> {
  if (!pushSupported) return;
  try {
    const next = [...plans.values()]
      .flat()
      .sort((a, b) => a.fireAt - b.fireAt)
      .slice(0, CAP);
    const allowed = next.length > 0 && (await localNotificationsAllowed());
    const keep = new Set(allowed ? next.map((a) => a.id) : []);
    const all = await Notifications.getAllScheduledNotificationsAsync();
    for (const r of all)
      if ((r.content.data as { key?: unknown } | undefined)?.key === KEY && !keep.has(r.identifier))
        await Notifications.cancelScheduledNotificationAsync(r.identifier).catch(() => {});
    if (!allowed) return;
    await ensureAndroidChannel();
    // Same identifier replaces the held notification, so nothing is ever doubled.
    for (const a of next)
      await Notifications.scheduleNotificationAsync({
        identifier: a.id,
        content: { title: a.title, body: a.body, data: { key: KEY, id: a.id } },
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.DATE,
          date: new Date(a.fireAt),
          channelId: 'default',
        },
      });
  } catch {
    // The Reminders list still shows what is due; nothing to retry here.
  }
}

const run = (): Promise<void> => (queue = queue.then(replaceAll));

/** Replace what one Family space contributes. */
export function syncReminderNotifications(
  groupId: string,
  alarms: readonly ReminderAlarm[],
): Promise<void> {
  plans.set(groupId, alarms);
  return run();
}

/** Keep only the spaces still live (none when the feature is off) and re-plan. */
export function pruneReminderNotifications(live: readonly string[]): Promise<void> {
  for (const g of [...plans.keys()]) if (!live.includes(g)) plans.delete(g);
  return run();
}

function GroupAlarms({ groupId }: { groupId: string }) {
  const { t } = useStrings();
  const version = useSyncExternalStore(
    e2eeSpace.subscribe,
    () => e2eeSpace.version,
    () => 0,
  );
  const memberId = useMyMemberId(groupId);
  useEffect(() => {
    const store = Object.fromEntries(e2eeSpace.snapshot(groupId).map((r) => [r.id, r]));
    const alarms = memberId
      ? planReminderAlarms(store, memberId, Date.now()).map((a) => ({
          id: a.identifier,
          fireAt: a.fireAt,
          title: a.title,
          body: a.note || t.reminders.categories[a.category as keyof typeof t.reminders.categories],
        }))
      : [];
    void syncReminderNotifications(groupId, alarms);
    // `version` is the store's change counter: re-plan whenever a record changes.
  }, [groupId, memberId, version, t]);
  return null;
}

export function ReminderScheduler() {
  const on = useFamilyRemindersEnabled();
  const version = useSyncExternalStore(
    e2eeSpace.subscribe,
    () => e2eeSpace.version,
    () => 0,
  );
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const groups = useMemo(() => e2eeSpace.liveGroupIds(), [version]);
  useEffect(() => {
    void pruneReminderNotifications(on ? groups : []);
  }, [on, groups]);
  if (!on) return null;
  return (
    <>
      {groups.map((g) => (
        <GroupAlarms key={g} groupId={g} />
      ))}
    </>
  );
}
