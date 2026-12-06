# Feature gap plan (December 2026)

Sources: groups.md, personal.md, capture.md, company.md and shell-and-motion.md in this folder.
OTA means JS only, so it can ship as an over-the-air update. Native means it needs a store build.
DB means it needs a production migration, which requires the owner's OK.

## Principle

The motion kit already exists (`src/lib/anim.tsx`: PressableScale, ValueTick, ListPresence, Stagger), but most screens don't use it. Build the shared feedback once, inside the shared components, and every screen gets it. Don't hand-animate screen by screen. Motion is for feedback and continuity, never decoration. Every animation has a reduced-motion fallback.

## Batch 1: motion and feedback foundation (OTA, first, because everything else uses it)

1. A haptic vocabulary (select, light, success, warning, toggle), fired from Toast, Toggle, SwipeRow, Button and the mic. Never on scroll or plain navigation.
2. Press feedback built into ListItem, ListRow, Button and Chip: rows highlight, buttons scale to 0.97, cards to 0.98 (spring damping 18, stiffness 280, mass 0.5). This replaces three different opacity dims.
3. A `DoneMoment` (check pops in 400 ms with a success haptic and the figure ticks) and a save-button-to-tick morph.
4. One reduced-motion source. Today it starts as "reduced", so first-frame entrances never play.
5. Bottom sheets keep the release velocity, so they follow the finger.
6. Skeleton plus a 180 ms crossfade instead of the root spinners and the blank Home frame.

## Batch 2: capture, both correctness and speed (OTA; item 1 may also need an edge deploy)

1. **Bug:** "Scan a bill" outside a group reads nothing. `capture.tsx` calls the OCR that is switched off. Route it to the server scan.
2. Pass the user's country to the SMS, paste and typed parsers. Today they default to rupees and day-first dates.
3. Save moment on every save path: quick sheet, full form, capture and Review (from Batch 1).
4. Smart defaults: remember the last payment method, stop defaulting to Food, and add "Again" repeat chips.
5. A duplicate warning on typed adds. The checker exists but nothing calls it.
6. Review queue: tap the suggested chip, "File all suggested", and Undo.

## Batch 3: groups (OTA; the money bugs need DB)

1. Reopen the trip recap and trip budget, now hidden behind `PLAN_HIDDEN`. Wire up or remove the orphaned recap.tsx and map.tsx.
2. Share the "who pays whom" plan and the recap as a card for WhatsApp that carries the join link.
3. Prefill each new bill from the group's last split and payer.
4. A "payment recorded" done moment, plus a calm "All settled" card.
5. Trip total and "your share" on the group hero.
6. Long-press an expense to duplicate or delete it, and Restore in Activity.
7. Money bugs: the last admin can leave (B-242), the same payment is recorded twice offline (B-259), and the part-payment notice is wrong under simplify (B-368). These need DB.

## Batch 4: personal, family and couple (OTA)

1. A Subscriptions view built from the unused `detectRecurring` detector.
2. Export the filtered transactions as CSV or PDF.
3. Transactions: the summary follows the filters, one filter sheet, multi-select and swipe.
4. Show the insights that are already computed (`PersonalPlanCards.tsx` is orphaned).
5. Make the iOS date picker close (the same inline block appears in 3 files).
6. Budget bars and goal rings animate from the old value to the new, with a haptic when crossing the limit.
7. Then: budgets with rollover, pay-cycle periods and 80%/100% alerts; "Safe to spend until pay day"; category memory.

## Batch 5: company (OTA unless noted)

1. Motion and haptics on company screens. None of the roughly 110 files use the kit.
2. Swipe to approve, "Approve all shown", and Undo.
3. Attendance: a sliding Present/Absent control, a ticking count, and "Mark all".
4. "Earned so far this week" on the worker's home.
5. A payslip PDF to share on WhatsApp.
6. Reminders for pending claims, overdue tasks, overdue client bills and unmarked attendance. This is a function-only DB change.
7. **Bug:** a deleted company is never purged (the purge job skips `type = 'company'`). DB/cron.

## Later (native or bigger)

- Wear OS drops an expense when the phone app is closed (needs a store build).
- "Log expense" from Apple Pay Shortcuts, step 2 (iOS store build).
- Android predictive back, receipt scan for company claims (needs a privacy review), Supervisor and Accountant roles, and client-accepted estimates plus a tax line (DB).

## How it runs

- Design: screenshots of each screen being redesigned (the done moment, the All settled card, the share card, Subscriptions, the Review queue, the group hero) go to Codex/OpenAI for a design, checked against `docs/design-standard.md`. Then it gets built.
- Build: Batch 1 first. Then Batches 2 to 5 run in parallel worktrees (Sonnet plus Codex slices). Each PR gets a Codex review, CI must pass, and CodeRabbit comments are answered before merge.
- Test: every merged batch goes onto the Android and iOS emulators and gets an end-to-end pass through the flows touched.
- Ship: only after the owner's OK (an OTA to 1.3.8 once both stores are live).
