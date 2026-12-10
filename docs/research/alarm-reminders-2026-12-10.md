# Reminders that ring: research

Written 10 December 2026. Code read at `006cdc557` (main). No code was changed.

**The ask (owner):** "User can set reminders for each and everything, like the alarm / calendar reminders on the phone. When a reminder fires he must know it: it should ring (make noise), vibrate, like an alarm or calendar event." Use cases: fee due, save-up nudges (Kids, in progress), vehicle renewals, rent, bills, loans, custom personal reminders, settle-ups.

**Short answer:**

- Today every reminder in Waves is a quiet, fixed-time notification on one shared `default` channel. There is no reminder you can attach to anything, no time you choose, no snooze, and no "make noise" setting.
- Everything the owner asked for, up to "rings like a calendar event", can ship with the library we already have (`expo-notifications`). It needs **one new native build** (new channels, sound files, an iOS entitlement, the exact-alarm permission) and the rest by OTA.
- **Decided (owner, 10 Dec):** the user chooses, per reminder, how to be reminded: **Silent**, **Vibrate only**, **Normal** or **Loud**. A per-user default is set in Settings. See 3.2.
- A **true alarm** (full-screen, rings until stopped) is offered **only where store policy allows it**: on iOS 26+ through AlarmKit, in a later phase. **On Android it is not offered.** Google Play reserves `USE_FULL_SCREEN_INTENT` and `USE_EXACT_ALARM` for alarm-clock, calendar and calling apps, and Waves is a money app, so declaring either is a **critical store-policy risk**.

---

## 1. What the app does today

### 1.1 Every reminder in the code

All of them are **local** (the phone schedules them on itself with `scheduleNotificationAsync` and a `DATE` trigger), except settle-up nudges, which come from the server.

| Reminder                                  | Where                                                              | When it fires                                                                        | Who sets the time    |
| ----------------------------------------- | ------------------------------------------------------------------ | ------------------------------------------------------------------------------------ | -------------------- |
| Vehicle renewals and licence              | `lib/vehicleReminders.ts`, `lib/vehiclePlan.ts`                    | `remindDaysBefore` days ahead (default from `@waves/core`), at 10:00 (`REMIND_HOUR`) | Days: yes. Hour: no  |
| SIP, rent, lease end, maturity            | `lib/wealthReminders.ts`, `lib/wealthPlan.ts` (`REMIND_HOUR = 10`) | 10:00 on the day (or the day before for auto-posted SIPs). Up to 40 held             | No                   |
| Personal bills, weekly/monthly recap      | `lib/planNudge/*`                                                  | Bill: 19:00 the evening before. Capped at 1 a day and 3 a week, next 7 days only     | Only on/off per kind |
| Private dates (birthdays, "other")        | `lib/dateReminders/*`                                              | 10:00, 5 days ahead (21 for festivals). **Only one held at a time**                  | No                   |
| Household shared bills I pay              | `lib/householdBillReminders.ts`                                    | 3 days before and on the day, 10:00                                                  | No                   |
| Company follow-ups                        | `lib/followUpReminders.ts`                                         | 09:00 on the day                                                                     | No                   |
| Capture inbox nudge                       | `lib/captureNudge/*`                                               | Evening, when unfiled captures pile up                                               | On/off               |
| Watch clip waiting                        | `lib/watch/nudge.ts`                                               | Immediately                                                                          | n/a                  |
| Settle-up nudge (someone asks you to pay) | server: `waves_nudge_to_settle` → `notify-fanout` → Expo push      | When the other person taps Remind (one a day)                                        | The other person     |

"Add reminder" (`components/personal/AddReminderSheet.tsx`, also opened from Loans) does not create a reminder object. With an amount it saves a manual recurring expense rule. Without one it saves a private date of kind `other`. The rule is then reminded only through the plan nudge, at 19:00 the evening before, and it can be dropped by the 1-a-day / 3-a-week cap. The date is reminded only if it is the single soonest one, and only 5 days ahead.

### 1.2 How they sound

- **One channel for everything.** `ensureAndroidChannel()` (`lib/push.ts:59`) creates `default` with `AndroidImportance.DEFAULT`, vibration `[0,200,100,200]`, and the system default sound. On Android `DEFAULT` importance plays a sound but **does not pop up as a heads-up banner**. Every local reminder and every server push (`packages/core/src/notifications/push.ts`: `sound: 'default'`, `priority: 'high'`, `channelId: 'default'`) shares this channel. A person who mutes "Waves" in system settings mutes all of it, rent and marketing-adjacent recaps alike.
- **iOS local reminders are silent.** None of the local `content` objects set `sound`, so iOS delivers them without a sound. Only server pushes carry `sound: 'default'`.
- **In the foreground the app mutes them.** `setNotificationHandler` in `app/_layout.tsx:162` returns `shouldPlaySound: false`.
- **No interruption level.** Nothing sets iOS `interruptionLevel`, so Focus modes hold everything back.

### 1.3 Timing and reliability

- **Exact time is luck.** `expo-notifications` 57.0.26 (installed) uses `setExactAndAllowWhileIdle` only if `canScheduleExactAlarms()` is true. The app does not declare `SCHEDULE_EXACT_ALARM`, so on Android 12+ it falls back to `setAndAllowWhileIdle`: the system may deliver it minutes late, more in Doze. On vivo the battery manager can also kill or defer it (see 2.1).
- **Reboot:** fine on Android. The library's manifest already has `RECEIVE_BOOT_COMPLETED` and a receiver that re-arms alarms on `BOOT_COMPLETED`, `QUICKBOOT_POWERON` and `MY_PACKAGE_REPLACED`.
- **Re-planning only happens on some screens.** Vehicle and wealth reminders re-plan only when the Me tab mounts (`app/(tabs)/me.tsx:110`). Household bills re-plan from `data/groupRecurring.ts`, follow-ups from `data/companyClients.ts`. Nothing re-plans everything on app open.
- **No shared budget for iOS's 64 pending limit.** Each module schedules on its own (wealth alone up to 40, plus vehicles, plan nudges, dates, bills). On a busy iPhone the later ones are silently dropped by iOS.
- **No snooze, no "Done" button, no repeat.** Every one fires once. Tapping opens a deep link.
- **Permission is never asked for by reminders.** They schedule only if notifications are already granted (`localNotificationsAllowed()`). Good for trust, but someone who never turned on notifications gets nothing, and nothing tells them.

### 1.4 Gaps against the owner's ask

| Owner wants                                  | Today                                                                                |
| -------------------------------------------- | ------------------------------------------------------------------------------------ |
| A reminder on **anything** (or standalone)   | No. Reminders are hard-coded per feature. "Add reminder" makes a bill rule or a date |
| Pick date **and time**                       | Days-before for vehicles only. Hour is always fixed (09/10/19)                       |
| Lead times ("3 days before at 9am")          | Vehicles only. Fixed elsewhere                                                       |
| Repeat                                       | Via the underlying rule only. No repeat on the reminder itself                       |
| Snooze / Done from the notification          | No                                                                                   |
| **Rings and vibrates** like a calendar event | Android: sound, no heads-up, shared channel. iOS: silent                             |
| Fires on time                                | Inexact on Android 12+; vivo may delay or drop                                       |
| Settle-up reminder to myself                 | No. Only the other person's nudge                                                    |
| Fee due / Kids save-up                       | No (Kids is not on main yet)                                                         |

---

## 2. What the platforms allow

### 2.1 Android

**Channels.** Since Android 8, the sound, vibration and pop-up behaviour belong to the channel, not the notification, and once created only the user can change them. To offer "Normal" and "Loud", Waves needs two (or more) channels from day one. `expo-notifications` supports everything we need on a channel: `importance` (`HIGH` gives a heads-up banner and sound; `MAX` is the same on most phones), custom `sound` (file bundled through the config plugin's `sounds` option), `vibrationPattern`, `audioAttributes.usage` (`ALARM` plays through the alarm stream, so it rings even when the ringer is on vibrate; `NOTIFICATION` follows the ringer), `bypassDnd` (only honoured if the user grants Do Not Disturb access to the app; we should not ask) and `lockscreenVisibility`.

**Exact time.**

| Permission             | Who may use it                                                                   | How it is granted                                                                                | Waves?                                                               |
| ---------------------- | -------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------- |
| `USE_EXACT_ALARM`      | Play policy: alarm-clock, timer and calendar apps only. Needs a Play declaration | Automatic at install, cannot be revoked                                                          | **No.** A finance app claiming this is a likely rejection or removal |
| `SCHEDULE_EXACT_ALARM` | Any app with a user-facing feature that needs precise timing                     | Denied by default on fresh installs on Android 14+. The user turns it on in "Alarms & reminders" | **Yes**, asked only when the user picks "Loud" / exact time          |
| neither                | everyone                                                                         | n/a                                                                                              | Today. Inexact, can be late                                          |

With exact-alarm access, `expo-notifications` 57 already uses `setExactAndAllowWhileIdle`. The SDK 58 docs add `delivery: 'alarmClock'` (uses `AlarmManager.setAlarmClock()`: never deferred by Doze, shows an alarm icon in the status bar until it fires) plus `getExactAlarmPermissionsAsync` / `requestExactAlarmPermissionsAsync`. **The installed 57.0.26 has none of those three** (checked in `node_modules`). Options: wait for the SDK 58 upgrade, or a small local Expo module (about 40 lines of Kotlin) for the permission check and settings intent. Using `setAlarmClock` for reminders is allowed but shows the alarm-clock icon, which suggests "this is an alarm". Recommendation: `bestEffort` exact plus HIGH importance. Keep `alarmClock` for later, and only for the Loud tier.

**Full-screen intent** (the screen lights up and shows a full-page "ringing" UI). On Android 14+, `USE_FULL_SCREEN_INTENT` is granted by default only to calling and alarm apps. Play revokes it at install for other apps and requires a Play Console declaration. Waves does not qualify, so this is out.

**Doze and vivo.** vivo (Funtouch / OriginOS) is among the most aggressive OEMs (dontkillmyapp.com rates it badly). Alarms set with `AllowWhileIdle` can still be deferred or dropped if the app is not allowed to run in the background. What helps, in order:

1. Exact-alarm access (above).
2. Battery: Settings → Battery → Background power consumption management → Waves → "Allow high background power consumption" (path varies by OriginOS version).
3. Autostart on (Settings → Apps → Autostart, or i Manager).
4. Locking the app in Recents.

Apps can request `ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS`, but Play allows that permission only for a narrow list of use cases. The safe way is to open the battery settings page (`ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS`) with a short explainer and no new permission. vivo's own autostart screen has no public intent, so it is a written how-to.

**Other.** `POST_NOTIFICATIONS` (Android 13+ runtime permission) is already handled by `lib/permissionFlow`. `RECEIVE_BOOT_COMPLETED` comes with the library.

**Libraries in 2026.** Notifee was archived by Invertase on 7 April 2026. Its README points to `expo-notifications` or the community fork `react-native-notify-kit`, which adds full-screen intents and foreground services. `react-native-push-notification` is archived too. We need neither: `expo-notifications` covers channels, sounds, exact scheduling, categories (action buttons for Snooze/Done) and iOS interruption levels. Adding a second notification library would mean two owners of the same channels and alarms.

### 2.2 iOS

- **Time-sensitive** (`interruptionLevel: 'timeSensitive'`, supported by `expo-notifications`): breaks through Focus and notification summary, lights the screen and plays the sound. It needs the `com.apple.developer.usernotifications.time-sensitive` entitlement (self-service capability, no Apple approval). The user can turn it off per app. Apple's guidance is that it must really be time-sensitive. A bill due today is; a weekly recap is not.
- **Critical alerts** (ignore the mute switch and DND): need a special Apple entitlement granted on request for health, safety and security apps. A money app will not get it. Out.
- **Custom sounds:** bundled `.caf`/`.wav`/`.aiff`, **30 seconds or less** (longer falls back to the default sound). They play at ringer volume and respect the mute switch. A notification cannot ring "until dismissed".
- **64 pending local notifications** per app. iOS keeps the 64 soonest and silently drops the rest. A repeating trigger counts as one. Answer: a rolling window (schedule the soonest N, re-plan on app open, background fetch and each delivery). `UIBackgroundModes: fetch` is already on.
- **AlarmKit (iOS 26)** is real. Third-party apps can schedule true alarms and countdowns that ring through silent mode and Focus with a full-screen/Lock Screen alarm UI. It needs user authorization (`NSAlarmKitUsageDescription`). Apple's own Reminders app uses it for "Urgent" reminders (iOS 26.2), so "an urgent reminder rings like an alarm" is a pattern Apple itself has shipped. It needs a native Swift module (only community React Native wrappers exist), iOS 26+ only. There are developer reports of late or missed alarms on locked devices in 26.x. App Review would likely expect alarms to be something the user explicitly asked for. Worth a later spike, not phase 1.
- **Focus modes:** Normal reminders wait for the Focus to end. Time-sensitive ones break through unless the user turned that off.

### 2.3 Store compliance

| Thing                                  | Status for Waves                                                                                                                              |
| -------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `USE_EXACT_ALARM`                      | **Critical risk. Do not declare.** Play limits it to alarm/timer/calendar apps. A money app with reminders is not one                         |
| `USE_FULL_SCREEN_INTENT`               | **Critical risk. Do not declare.** Only calling/alarm apps                                                                                    |
| `REQUEST_IGNORE_BATTERY_OPTIMIZATIONS` | Risk (Play-restricted use cases). Use the settings-page intent instead, no permission                                                         |
| `SCHEDULE_EXACT_ALARM`                 | Allowed for a user-facing precise-time feature. Ask only when the user chooses an exact or loud reminder. Must still work (late) if refused   |
| `bypassDnd` / DND access               | Don't ask. Allowed but intrusive and hard to justify                                                                                          |
| iOS time-sensitive                     | Fine for real deadlines (due today, renewal expires). Not for recaps, tips or marketing (App Store 4.5.4: no promotional push without opt-in) |
| iOS critical alerts                    | Not obtainable                                                                                                                                |
| AlarmKit                               | Possible later. Only for reminders the user explicitly set to "Alarm"                                                                         |

What Waves can honestly claim: "Reminders for your bills, renewals and dues, with sound and vibration, at the time you choose." Not: "alarm app". This doc does not make Waves compliant. The app-store-compliance audit must still be run before submission, and the Play Data safety / permissions declarations updated when `SCHEDULE_EXACT_ALARM` is added.

---

## 3. Recommended design

### 3.1 One Reminder model

A small record, separate from what it reminds about:

```
Reminder {
  id
  title, note?
  target?          // { kind: 'vehicle' | 'bill' | 'loan' | 'rent' | 'fee' | 'saveUp' | 'settle' | 'date' | ..., id } — null = standalone
  at               // first due moment: local date + time (wall clock, re-computed if the time zone changes)
  repeat           // none | daily | weekly(days) | monthly(day or last) | yearly | every N days
  leads            // e.g. [ {days: 3, time: '09:00'}, {days: 0, time: '09:00'} ]
  style?           // 'silent' | 'vibrate' | 'normal' | 'loud' (| 'alarm' on iOS 26+ later) — null = use my default
  snoozedUntil?, doneFor?   // per occurrence
  active
}
```

- **Attach to anything:** each record screen (vehicle, bill rule, loan, rent, fee, Kids goal, a person you owe) gets a "Remind me" row that opens one shared sheet with the target pre-filled. A standalone reminder is the same sheet from the Personal "+" menu.
- **Existing automatic reminders** (vehicle, wealth, household bills, plan nudge) keep working as defaults. Over time they become reminders the user can see, edit, re-time or turn off, instead of fixed 10:00 alarms.
- **Done** marks that occurrence done and cancels its other leads. If the target is a bill, "Done" can offer "Mark as paid".
- **Snooze** options: 10 min, 1 hour, tonight 8pm, tomorrow 9am. It schedules a one-off and records `snoozedUntil`.

### 3.2 "How to remind": the user picks, per reminder (decided)

Every reminder sheet has a **How to remind** picker. It starts on the user's default, which is set in Settings → Notifications → "Remind me by" (proposed default: Normal). Changing the default does not rewrite reminders that already have their own choice.

| Style                                        | What the person gets                                                                      | Android channel (one per style)                                                                                                                                             | iOS                                                                                                                                            | Asks for                                   |
| -------------------------------------------- | ----------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------ |
| **Silent**                                   | No sound, no buzz. Shows in the notification list and the app's reminder list, plus badge | `reminders_silent` — LOW importance, no sound, no vibration                                                                                                                 | no `sound`, `interruptionLevel: 'passive'`, badge                                                                                              | Notifications only                         |
| **Vibrate only**                             | Buzz and pop-up, no sound                                                                 | `reminders_vibrate` — HIGH importance, `sound: null`, vibration pattern                                                                                                     | iOS cannot vibrate without sound: falls back to `passive` + badge, or Normal. Shown in the picker as "Vibrate (Android only)" or hidden on iOS | Notifications only                         |
| **Normal**                                   | Pop-up with the default notification sound and a short buzz                               | `reminders` — HIGH importance, default sound, short vibration                                                                                                               | `sound: 'default'`, `interruptionLevel: 'active'`                                                                                              | Notifications only                         |
| **Loud**                                     | Chime at alarm volume (rings even on vibrate), long buzz, exact time                      | `reminders_loud` — HIGH, bundled ~5–10 s chime, `audioAttributes.usage = ALARM`, long vibration pattern, public on lock screen; exact scheduling                            | custom ≤30 s sound, `interruptionLevel: 'timeSensitive'` (breaks through Focus)                                                                | + exact alarms on Android, explained first |
| **Alarm** (rings until stopped, full screen) | A real alarm screen                                                                       | **Not offered on Android.** It needs `USE_FULL_SCREEN_INTENT` (and in practice `USE_EXACT_ALARM`), which Google Play allows only for alarm-clock, calendar and calling apps | **iOS 26+ only, later phase**, through AlarmKit with the user's alarm permission. Not shown on older iOS                                       | AlarmKit authorization                     |

**Android channels.** One channel per style, because sound, vibration and importance belong to the channel and cannot be changed by the app once the channel exists. Consequences:

- Changing a reminder's style means posting it on a different channel, never editing a channel.
- Fixing a wrong channel setting after release means a new channel id (for example `reminders_loud_v2`) and deleting the old one. So pick the ids and settings carefully in phase 1.
- The user can still open system settings and change any channel's sound, vibration or importance (for example, mute "Loud reminders"). The app cannot override that. The check-up screen (3.5) reads the channel back (`getNotificationChannelAsync`) and says "You turned off sound for Loud reminders in system settings" with a button to open the channel's settings page.

Keep `default` for pushes and recaps, so muting recaps never mutes rent. Also set `shouldPlaySound` per style in the foreground handler, so Normal and Loud sound while the app is open too.

### 3.3 The scheduler

- **One scheduler owns all reminder notifications**, tagged `data.key = 'waves.reminder'`, the same full-replace pattern the existing modules use (`getAllScheduledNotificationsAsync` → cancel ours → schedule plan).
- **Rolling window:** expand repeats and leads into occurrences, take the soonest that fit a budget (iOS: 40 for reminders, leaving room for the other modules and pushes; Android: same budget, to keep behaviour alike), within the next 30 days.
- **Global iOS budget:** fold the existing modules into a shared allocator (or at least cap each) so the total never passes 64.
- **Re-plan triggers:** app start (from `_layout`, not just the Me tab), app returning to the foreground, any reminder or target change, a notification delivered or acted on, background fetch, time-zone change. Boot is handled natively on Android. iOS keeps its pending list across reboots.
- **Action buttons:** a notification category with Snooze and Done (`setNotificationCategoryAsync`). Both handled without opening the app where the platform allows.

### 3.4 Privacy

Personal, Couple and Family reminders stay **on the phone**: stored in the local encrypted mirror (personal records), scheduled locally, never written to `notifications` or sent through `notify-fanout`. This matches `docs/notifications-and-email-strategy.md` §1 and the owner's rule. A Couple or Family reminder lives in that space's E2EE records, and each member's phone schedules its own copy if they opted in. Notification text names the reminder title and amount only, nothing more (no account numbers, as vehicles already do). A "Hide amounts on lock screen" option sets `lockscreenVisibility: PRIVATE`.

Settle-up reminders to myself are local too. The existing server nudge (someone asks me) stays as is, but should move to the `reminders` channel so it pops up.

### 3.5 Reliability on vivo

- On first "Loud" reminder: a one-screen check-up: notifications ✓, exact alarms (opens the system page), battery (opens the battery optimisation settings page with a picture of what to tap on vivo), autostart how-to for vivo/Xiaomi/Oppo (shown only on those brands, from `expo-device` manufacturer).
- A "Test reminder" button that fires one in 1 minute with the chosen sound, so the person hears it once before relying on it.
- Settings → Notifications shows "Reminders may be late" when exact alarms or battery are not allowed.

### 3.6 Test plan (owner's vivo, local `assemblePreview` + adb)

1. One reminder of each style (Silent, Vibrate, Normal, Loud) 2 min ahead, app in foreground, background, swiped away: each behaves as in 3.2, every time. Change the Settings default and check new reminders pick it up while old ones keep their own style.
2. Ringer on vibrate, then silent: Loud still sounds (alarm stream); Normal follows the ringer.
3. Screen off for 30+ min (Doze: `adb shell dumpsys deviceidle force-idle`), reminder fires within 1 min with exact access, and note the delay without it.
4. Battery "restricted" vs "allowed", autostart off vs on: record delivery and delay.
5. Reboot with 3 pending reminders: all fire.
6. Snooze 10 min and Done from the shade, with the app killed.
7. Change phone time zone: the 09:00 reminder still fires at 09:00 local.
8. Repeat monthly on the 31st: lands on the last day of short months.
9. App update over adb (`install -r`): reminders survive (`MY_PACKAGE_REPLACED`).
10. iPhone (when available): Focus on → time-sensitive breaks through; schedule 80 occurrences → the soonest 64 hold and the window refills on open.

### 3.7 Phases

| Phase | What                                                                                                                                                                                                                                                                                                                    | Effort | Ships by                                |
| ----- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ | --------------------------------------- |
| 0     | Quick wins: `sound: 'default'` on all local reminders (iOS), foreground `shouldPlaySound` for reminders, re-plan vehicle/wealth from `_layout`                                                                                                                                                                          | S      | **OTA**                                 |
| 1     | Native groundwork: the four style channels (`reminders_silent`, `reminders_vibrate`, `reminders`, `reminders_loud`), bundled sound file(s) via the plugin `sounds`, `SCHEDULE_EXACT_ALARM` in the manifest, iOS time-sensitive entitlement, tiny module for exact-alarm check + settings intent (or the SDK 58 upgrade) | M      | **New native build** (and store update) |
| 2     | Reminder model, shared "Remind me" sheet with the How to remind picker, the Settings default, standalone reminders, scheduler with rolling window, Snooze/Done actions, move existing modules onto the new channels                                                                                                     | L      | OTA once phase 1's binary is out        |
| 3     | Attach to every target: bills, loans, rent, fees, vehicles (migrate), Kids save-up, settle-up to self; reliability check-up screen; test button                                                                                                                                                                         | M      | OTA                                     |
| 4     | iOS AlarmKit "Alarm" style for iOS 26+ (Android: never). Optional: Android `alarmClock` delivery for Loud                                                                                                                                                                                                               | M      | New native build                        |

Phase 2 code must check at runtime that the channel, sound and permission exist (they won't on an older binary) and fall back to `default`, per the native-module rule: never a crash on an old build.

---

## 4. Open questions for the owner

1. ~~**Is "Loud" enough, or must it be a real alarm?**~~ **Resolved (owner, 10 Dec):** the user chooses per reminder: Silent, Vibrate only, Normal or Loud, with a per-user default in Settings. A full-screen Alarm is offered only on iOS 26+ through AlarmKit, later, and never on Android because of Play policy. See 3.2.
2. **Should Loud ring when the phone is on vibrate?** Recommended: yes for Loud (alarm stream), no for Normal. The person chose Loud for that reason.
3. **Default time for new reminders?** Recommended: 09:00, changeable per reminder and as a default in Settings.
4. **Do automatic reminders (vehicles, SIP, rent, bills) become editable reminders?** Recommended: yes. They use the person's Settings default, and each can be given its own style.
5. **Shared space reminders (Couple/Family): just me, or everyone in the space?** Recommended: just me by default. "Remind everyone" is an option, and each phone still schedules its own copy locally.

---

## Sources

- Expo notifications docs, SDK 57 and SDK 58 (channels, `sounds`, exact alarms, `delivery: 'alarmClock'`, `interruptionLevel`): https://docs.expo.dev/versions/v57.0.0/sdk/notifications/ · https://docs.expo.dev/versions/v58.0.0/sdk/notifications/
- Installed library checked directly: `expo-notifications@57.0.26` `ExpoSchedulingDelegate.kt` (exact only if `canScheduleExactAlarms()`), its `AndroidManifest.xml` (boot receiver).
- Android 14 exact alarms denied by default: https://developer.android.com/about/versions/14/changes/schedule-exact-alarms
- Schedule alarms (USE_EXACT_ALARM for alarm/calendar apps): https://developer.android.com/training/scheduling/alarms
- Full-screen intent limits: https://source.android.com/docs/core/permissions/fsi-limits · Play declaration: https://support.google.com/googleplay/android-developer/answer/13392821
- Play exact alarm policy: https://support.google.com/googleplay/android-developer/answer/13161072
- vivo background limits: https://dontkillmyapp.com/vivo
- AlarmKit: https://developer.apple.com/documentation/alarmkit · WWDC25 session 230 · iOS 26.2 Reminders urgent alarms: https://9to5mac.com/2025/11/04/ios-26-2-alarms-and-timers-in-reminders/ · late-fire report: https://developer.apple.com/forums/thread/825427
- Notifee archived, alternatives: https://dev.to/marco_crupi/notifee-is-archived-heres-a-maintained-new-architecture-drop-in-replacement-3ib5
- iOS 64 pending limit, 30 s sounds, time-sensitive entitlement, critical alerts: Apple UserNotifications docs (from memory, not re-fetched for this doc).
