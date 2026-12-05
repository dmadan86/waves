/** One local notification now: a watch clip is waiting for Waves to be opened (Free transcribes on the phone). */
import * as Notifications from 'expo-notifications';

import { localNotificationsAllowed } from '@/lib/push';

export async function nudgeOpenWaves(title: string, body: string): Promise<void> {
  try {
    if (!(await localNotificationsAllowed())) return;
    await Notifications.scheduleNotificationAsync({
      content: { title, body, data: { url: '/captures' } },
      trigger: null,
    });
  } catch {
    // The watch still says it is queued.
  }
}
