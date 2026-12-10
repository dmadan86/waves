/**
 * Local reminders for Kids: a fee-due notification N days before each unpaid term, and save-up
 * nudges (when saving starts, then every period) with that period's amount. Never asks permission.
 */

import { useEffect, useMemo } from 'react';
import * as Notifications from 'expo-notifications';

import { decodeChild, type CurrencyCode, type PersonalChild } from '@waves/core';

import { useWealthMoney } from '@/components/wealth/parts';
import { localIsoDate, useAllGroupRecords, usePersonalRecords } from '@/data/personal';
import { isFormer } from '@/e2ee/space';
import { fill, useStrings } from '@/i18n';
import { planKidReminders, type InSpace, type KidReminder } from '@/lib/kidsPlan';
import { itemName } from '@/lib/kidsText';
import { ensureAndroidChannel, localNotificationsAllowed, pushSupported } from '@/lib/push';

const KEY = 'waves.kids.reminder';
let replacement = Promise.resolve();
let generation = 0;

async function replaceAll(
  items: { r: KidReminder; title: string; body: string }[],
  version: number,
): Promise<void> {
  if (!pushSupported) return;
  try {
    if (version !== generation) return;
    const held = await Notifications.getAllScheduledNotificationsAsync();
    if (version !== generation) return;
    for (const n of held) {
      if ((n.content.data as { key?: unknown } | undefined)?.key === KEY)
        await Notifications.cancelScheduledNotificationAsync(n.identifier).catch(() => {});
    }
    if (items.length === 0 || !(await localNotificationsAllowed()) || version !== generation)
      return;
    await ensureAndroidChannel();
    for (const { r, title, body } of items) {
      if (version !== generation) return;
      await Notifications.scheduleNotificationAsync({
        content: { title, body, data: { key: KEY, url: r.url } },
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.DATE,
          date: new Date(r.fireAt),
          channelId: 'default',
        },
      });
    }
  } catch {
    // The Upcoming list still says it.
  }
}

/** Re-plans the Kids reminders whenever the records change. Mount once on the Personal home. */
export function useKidReminders(): void {
  const { t } = useStrings();
  const fmt = useWealthMoney();
  const personal = usePersonalRecords();
  const groups = useAllGroupRecords();
  // Every space the person is in, so a couple's or family's child reminds too.
  const kids = useMemo(() => {
    const out: InSpace<PersonalChild>[] = [];
    for (const r of personal) if (r.record_kind === 'child') out.push(decodeChild(r.id, r.data));
    for (const r of groups)
      if (r.record_kind === 'child' && !isFormer(r.group_id))
        out.push({ ...decodeChild(r.id, r.data), space: r.group_id });
    return out;
  }, [personal, groups]);
  useEffect(() => {
    const k = t.kids;
    const version = ++generation;
    const items = planKidReminders({
      children: kids,
      now: Date.now(),
      today: localIsoDate(new Date()),
      itemName: (i) => itemName(k, i),
    }).map((r) => {
      const item = [r.itemName, r.termName].filter(Boolean).join(' · ');
      return {
        r,
        title: r.kind === 'due' ? k.reminderTitle : k.saveReminderTitle,
        // The save-up nudge names this period's amount (asked for); it is masked while amounts are hidden.
        body:
          r.kind === 'due'
            ? fill(k.reminderBody, { child: r.childName, item, n: r.days })
            : fill(k.saveReminderBody, {
                child: r.childName,
                item,
                amount: r.amount ? fmt(r.amount, r.currency as CurrencyCode) : '',
              }),
      };
    });
    const work = replacement.then(() => replaceAll(items, version));
    replacement = replacement.then(
      () => work,
      () => work,
    );
    // fmt is rebuilt each render; its inputs (locale, hidden amounts) ride on t.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kids, t]);
}
