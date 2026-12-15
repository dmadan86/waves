# Project status and decision history

The two binding specs live in this repo: [`waves-adr.md`](../../waves-adr.md) (14
accepted architecture decisions) and [`waves-tdr.md`](../../waves-tdr.md) (how to
build them, milestone by milestone). **The ADRs are constraints, not
suggestions** — if code and ADR disagree, the ADR wins.

Current state, as of 2026-09-08. [TDR §10](../../waves-tdr.md) carries the evidence
for each line; this is the summary.

| Milestone               | State                                                                                                      |
| ----------------------- | ---------------------------------------------------------------------------------------------------------- |
| M0 Foundations          | Complete                                                                                                   |
| M1 Core ledger          | Complete, verified against the live project                                                                |
| M2 Offline sync         | Built — SQLite mirror, mutation queue, `/sync`, draft autosave                                             |
| M3 Growth loop          | **Complete.** 56 live checks across three harnesses, all against the deployed project                      |
| M4 UPI + notifications  | **Live** (updated 2026-12-04). Settle/confirm, reminders, push and email all shipped — see the note below. |
| M5 AI receipts + export | **Complete.** All four parts of the criterion have a proof behind them                                     |

**Update 2026-12-04.** This milestone is now live. The settle/confirm state
machine, 7-day auto-confirm, trip nudges, disputes, the push fan-out and email
are all built and running against production. Both things that had not reached a
device when the lines below were written now have:

- **Push reaches devices.** Android and iOS both register for push and receive
  it; production holds 68 registered devices (5 of them iOS) and 516
  notifications sent. (The paragraphs below are the September 2026 state, kept
  for history.)
- **Mail is live.** Sign-in codes, sign-up confirmations and address-change
  mail go out through Resend; product notifications go out from the fan-out.

<details><summary>September 2026 status (historical)</summary>

M4 is still the largest incomplete block, but the shortfall has halved since
this line was first written. The settle/confirm state machine, the 7-day
auto-confirm, trip nudges, disputes, the push fan-out and the email half are all
built and tested against a real database. Of the two things that had never
reached anybody, one now has:

- **Mail leaves the building.** `wavs.co.in` was verified in Resend on
  2026-09-07 and **auth mail is live** — the sign-in code, the sign-up
  confirmation and an address change go out as GoTrue SMTP through the same
  Resend account, from the five templates in `supabase/templates/`, and a send
  was watched through to `delivered`. **Product mail** — the notifications the
  app raises itself — has its secrets set and its cron behind it, and no first
  delivery is recorded here. The two halves are configured in completely
  different places and neither reaches the other: see "Turning on email".

</details>
- **No push has ever reached a device.** Android's half of the credentials was
  finished on 2026-08-09 — Firebase project `baaki-43455`, its service account
  key uploaded to EAS, and that key proved live against FCM v1 rather than
  assumed to be. iOS still has no APNs key at all. And no build has yet been made
  that contains `google-services.json`, so no phone has been able to ask for a
  token, which is what reaching a device would take. `push_tokens` is empty in
  consequence, which is also why the fan-out's clean runs prove nothing about
  delivery.

`account-delete` is no longer outstanding: the erasure RPC runs as the caller and
the edge function beside it removes the `auth.users` row with the service key
(TDR A22).

