/**
 * Local reminders for instalment loans: a notification at 10:00 on (or 2 days before) each of a
 * loan's next unpaid instalments, when the loan asks for one. Never asks permission. No amount is
 * put in the text: it shows on the lock screen, where the hide-amounts setting cannot mask it.
 */

import { useEffect } from 'react';
import * as Notifications from 'expo-notifications';

import { usePersonalLedger } from '@/data/personal';
import { fill, useStrings } from '@/i18n';
import { planLoanReminders, type LoanReminder } from '@/lib/loanPlan';
import { ensureAndroidChannel, localNotificationsAllowed, pushSupported } from '@/lib/push';

const KEY = 'waves.loan.reminder';
let generation = 0;
async function replaceAll(
  items: { r: LoanReminder; title: string; body: string }[],
  version: number,
): Promise<void> {
  if (!pushSupported) return;
  try {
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
        content: { title, body, data: { key: KEY, url: 'waves://personal/loans' } },
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.DATE,
          date: new Date(r.fireAt),
          channelId: 'default',
        },
      });
    }
  } catch {
    // The loan screen still shows what is due.
  }
}

/** Re-plans the loan reminders whenever loans or payments change. Mount once on the Personal home. */
export function useLoanReminders(): void {
  const { t } = useStrings();
  const { loans, txns } = usePersonalLedger();
  useEffect(() => {
    const lt = t.loanTerms;
    const version = ++generation;
    const items = planLoanReminders(loans, txns, Date.now()).map((r) => ({
      r,
      title: lt.reminderTitle,
      body: fill(lt.reminderBody, { name: r.name, when: r.days > 0 ? lt.inTwoDays : lt.today }),
    }));
    void replaceAll(items, version);
  }, [loans, txns, t]);
}
