# Personal moments (proposal, nothing built)

Five moments that bring a person back to the verdict card on Personal Home. This PR builds no
notification. Each moment below says what it shows, what it needs, and whether it needs a server.

## Rules every moment obeys

- Personal money is an opaque blob that only the phone can read (`personal_records`), so a moment
  that names an amount or a verdict is **local**: a device-side check, never server text. The
  server may only send content-free pushes ("Open Waves"), as the strategy doc requires.
- In-app moments go through `lib/promptQueue.tsx`: one per launch, at most `DAY_CAP` a day and
  `WEEK_CAP` a week per account, nothing before the account's first saved expense, and never in
  the first session. Priority sits below the first-run tour and any essential gate.
- Local notifications follow `docs/notifications-and-email-strategy.md` section 4.0: one shared
  scheduler, a global cap of 48 pending requests (iOS allows 64), cancelled on sign-out, never
  inside the user's quiet hours, and at most **1 a day and 3 a week** across all personal moments
  together. A person who dismisses a moment twice in a row stops getting it.
- Every moment fires only at **good coverage** (the same rule as the verdict card). A moment never
  says a number the card would not show.

## 1. Payday

- **Says:** "Salary landed. Your month starts at {amount}. See where it should go."
- **Fires:** a local check on app open when an income entry of 50% or more of the monthly income
  arrives, or when a recurring income rule's `nextDate` is today (a local notification scheduled
  for 09:00 on that date, rescheduled whenever the rule changes).
- **Needs:** the recurring income rule (exists). No server, no cron.
- **Lands on:** Home, with the verdict card.

## 2. Bill due

- **Says:** "{bill} of {amount} is due {tomorrow|today}. Safe to spend is {amount} after it."
- **Fires:** one local notification per recurring expense rule, the evening before its due date,
  skipped when the rule auto-posts. Shares the existing bill reminder slot; this moment only
  adds the safe-to-spend sentence at open time (the notification itself stays content-light).
- **Needs:** recurring rules (exist). No server, no cron.
- **Lands on:** the bill, with Mark paid.

## 3. Sunday 30-second check-in

- **Says:** "30 seconds: how did this week go?" In app it opens a one-card sheet: the week's spend
  against its even pace, one nudge, one tap to add anything missing.
- **Fires:** Sunday 18:00 local, only after a week with at least 3 entries. In-app prompt first;
  a local notification only if the person has opted in to reminders.
- **Needs:** `weekRecap` (exists in `personal/plan.ts`). No server, no cron.
- **Lands on:** Home with the breakdown open on Week.

## 4. Month-end recap

- **Says:** "{Month} is done: {amount} left over." or "{Month} ran {amount} over. Here is what
  moved."
- **Fires:** on the 1st at 10:00 local, from the existing `monthRecap` / `recapTarget` helpers
  (already in core). In-app prompt; notification only for opted-in people.
- **Needs:** `monthRecap` (exists). No server, no cron.
- **Lands on:** the recap screen (`/personal/recap`).

## 5. Statement on the 1st

- **Says:** "Upload November's statement to see your month." (use the month that just ended)
- **Fires:** in-app on the 1st to the 3rd of a month, only when the month that ended has low
  coverage (the card would be in its "Show Waves your month" state) and the person has not
  uploaded a statement for it. One prompt, then not again that month.
- **Needs:** the coverage rule from `monthVerdict` run on the previous month (no new data), plus
  a remembered "statement uploaded for {month}" flag on the device. No server, no cron.
- **Lands on:** `/captures/statement`.
- **Open decision (owner):** whether the first statement import is free for Free users. Today the
  import is Pro with a Free preview, and this moment keeps that gating. If the first import
  becomes free, this moment can also run on the person's very first day.

## Summary

| Moment               | Local or server | Cron | New data                           |
| -------------------- | --------------- | ---- | ---------------------------------- |
| Payday               | local           | no   | none                               |
| Bill due             | local           | no   | none                               |
| Sunday check-in      | local           | no   | none                               |
| Month-end recap      | local           | no   | none                               |
| Statement on the 1st | in-app          | no   | "uploaded for {month}" device flag |

Nothing here needs a migration or an edge function. The only server involvement is the existing
content-free push, if a person has push on and the device is asleep.
