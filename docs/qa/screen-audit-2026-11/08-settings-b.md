# Screen audit 08: Settings B (money, security, preferences, diagnostics)

Read-only audit, 2026-11-30, branch `release/1.3.4`. Paths are relative to `apps/mobile/src/app/` unless they start with `lib/`, `i18n/` or `components/` (then relative to `apps/mobile/src/`). Nothing was run on a device; layout findings marked "likely" are read from code, not seen on screen.

Two corrections to the brief: `settings/packs` is **category packs** (free word lists), not a purchase screen, and `settings/paying` is **how people pay you** (payment handle), not billing. The real money screens here are upgrade, purchases, redeem and storage (which upsells).

---

### settings/upgrade — the Free vs Pro plan screen and the buy button

- **Good:** Price comes from the store (`chosen.priceString`, upgrade.tsx:327), never hardcoded. Restore, Terms, Privacy and the auto-renew note are all on the screen (upgrade.tsx:504-575), which is what Apple and Google ask for. Cancelled purchase is silent, pending purchase gets its own toast (upgrade.tsx:147). Loading and error states with Retry exist (upgrade.tsx:354-380). Ads are quieted here (upgrade.tsx:61).
- **Bad:**
  - `freePrice` is `'₹0 • Free forever'` (i18n/index.ts:16725, shown at upgrade.tsx:265): a rupee sign for every country.
  - The visible button says a hardcoded `'Upgrade to Pro'` with no price (upgrade.tsx:494); the price is only a small muted caption beside "Pro" (upgrade.tsx:326-329). Apple wants the billed amount to be the most prominent price element.
  - The button's screen-reader label is built from `ctaGetPro: 'Get Pro · {price}/{period}'` with `period = '/mo'` (upgrade.tsx:181-188, i18n/index.ts:16668,16717), so it reads "Get Pro · $1.49//mo".
  - `'Free'` and `'Pro'` are hardcoded (upgrade.tsx:248, 324).
  - On the 15-day trial the Free card carries the "Current plan" badge (upgrade.tsx:249) because `isPaid` is forced false for trial users (upgrade.tsx:75); the trial itself is never mentioned.
  - When billing is off (`plansLive` false) the Pro card shows features and then nothing: no button, no sentence (upgrade.tsx:468-497). When the offering loads empty, the button is greyed with no reason (upgrade.tsx:190).
  - Period switch is hand-drawn, not `SegmentedPills`, with a capsule track and string-built colour `${theme.color.brand}10` (upgrade.tsx:599-606); about 32dp tall, under the 40dp target.
  - Footer has four text links in one non-wrapping `Row` (upgrade.tsx:519); likely clips at 360dp and in Tamil/Hindi. Each link is caption text with 8dp hitSlop, about 32dp tall.
  - Restore is hidden once `isPaid` (upgrade.tsx:520); fine, but it is also the only place a promo-code Pro user could re-link a store purchase.
  - Default period is monthly (upgrade.tsx:81) although yearly is the better deal and the fallback is yearly (upgrade.tsx:109).
- **Users will like / dislike:** Like: two cards, plain list of what you get, one button. Dislike: cannot see the price on the button, "₹0" outside India, "Current plan: Free" while enjoying trial Pro.
- **Improve / add / remove:** Put the price on the button ("Get Pro · $1.49/month"). Replace `freePrice` with "Free forever". Add one trial line ("Pro trial ends 12 Dec"). Show "Plans are not available in this version" when billing is off. Use `SegmentedPills`. Let the footer wrap.
- **Priority fixes:**
  - P1 i18n/index.ts:16725 — drop "₹0 •" from `freePrice` in all four languages.
  - P1 upgrade.tsx:494 — show `ctaLabel` (with price) as the visible button text instead of the hardcoded string.
  - P1 upgrade.tsx:187 — pass the period without the leading slash (or remove the slash from `ctaGetPro`) so the label is not "//mo".
  - P1 upgrade.tsx:249 — on trial show "Pro trial" as current plan, not Free.
  - P1 upgrade.tsx:468 — add a message when `plansLive` is false or the offering is empty.
  - P2 upgrade.tsx:519 — add `flexWrap: 'wrap'` and 40dp targets to the footer links.
  - P2 upgrade.tsx:599 — swap the custom toggle for `SegmentedPills`.
  - P2 upgrade.tsx:248,324 — move "Free"/"Pro" into i18n.

### settings/purchases — your plan, renewal date, receipts and restore

- **Good:** Uses the standard pieces (`PlainHeader`, `StandardCard`, `SectionHeader`, `ListRow`). Price formatted with `Intl` and the right minor units (purchases.tsx:115-116). Clear statuses (active, trial, billing issue, promo, refunded). Manage is disabled with a reason when the plan was bought on the other platform (purchases.tsx:199-207). Restore is offered even on the empty state.
- **Bad:**
  - No loading state: `query.isLoading` is never read, so a paying user offline or on a slow start can see "no purchases" plus "See plans" (purchases.tsx:166-172).
  - After a successful restore, the `mySubscription` query is not invalidated (purchases.tsx:132), so price and order id stay stale for up to 5 minutes (staleTime, purchases.tsx:71).
  - Error state is a lone "Retry" word at the very bottom with no explanation (purchases.tsx:252-258).
  - A billing issue shows "Renews {date}" (purchases.tsx:108-109), which is the opposite of what is happening, and gives no "fix payment" hint.
  - Product title is always "Pro monthly/yearly" even for a promo grant (purchases.tsx:177).
- **Users will like / dislike:** Like: one card says what they pay and when. Dislike: a flash of "no purchases" for someone who pays; "Order ID" row is jargon.
- **Improve / add / remove:** Add a skeleton while loading. For billing issue say "Payment failed. Update it in the store by {date}". Keep the order id but label it "Copy order number for support".
- **Priority fixes:**
  - P1 purchases.tsx:166 — show a loading card while `query.isLoading` or CustomerInfo is unread, not the empty state.
  - P1 purchases.tsx:132 — invalidate `['mySubscription']` and `['myPlan']` after restore.
  - P1 purchases.tsx:108 — give `billingIssue` its own date line and message.
  - P2 purchases.tsx:252 — replace the bare Retry with the standard error card.

### settings/redeem — type a promo code to get Pro

- **Good:** Each refusal has its own sentence (redeem.tsx:48-59). Raw server errors never reach the user (redeem.tsx:85). The grant is server-side only. Success copy is honest: "Nothing was charged, and nothing renews."
- **Bad:**
  - After a successful grant nothing refreshes the plan: `['myPlan']` (lib/useEntitlement.ts:50, 5-minute staleTime) and `['voiceAgentEnabled']` are not invalidated (redeem.tsx:80). The user closes the screen and still sees Free and the Upgrade button.
  - Store-policy risk on iOS: a self-made code that unlocks paid features, linked from the paywall footer (upgrade.tsx:565-574). Apple guideline 3.1.1 disallows unlocking with own codes; Apple's route is offer codes. Google is more tolerant. This needs an owner decision, not a guess.
  - Hex literals and the mockup palette in a calm screen: `#D9D3F6`, `#E4E1F0`, `#FFFFFF`, `SPEC_INK` (redeem.tsx:66-68, 143, 152, 227). Hand-drawn button instead of `Button` (redeem.tsx:195-231).
  - Date uses `toLocaleDateString` (redeem.tsx:117) while purchases uses the `dateTimeFormat` helper.
- **Users will like / dislike:** Like: one field, one button, clear answer. Dislike: "it said Pro is on, but the app still says Free".
- **Improve / add / remove:** Refresh the plan on success. On iOS, either hide the entry or move to Apple offer codes. Use the standard `Button`.
- **Priority fixes:**
  - P1 redeem.tsx:80 — on `outcome.ok` call `entitlement.refresh()` and invalidate `voiceAgentEnabled` and `mySubscription`.
  - P1 upgrade.tsx:565 — decide the iOS policy: hide "Have a code?" on iOS or switch to offer codes.
  - P2 redeem.tsx:143,152,227 — replace hex literals with theme tokens and the hand-drawn button with `Button`.

### settings/storage — how much photo storage is used, with a Pro upsell

- **Good:** Skeleton that matches the final shape, error card with Retry, a fallback so the screen never hangs (storage.tsx:60, 97-107). Bytes formatted by locale.
- **Bad:**
  - Claims do not match the plan screen. Storage sells "Automatic backup" and "Access from all devices" (storage.tsx:157-170, i18n/index.ts:14671-14673), while Pro is capped at `PRO_DEVICE_LIMIT` devices (upgrade.tsx:207-208). The plan screen never lists unlimited storage as a Pro benefit, and never tells Free users about the 10 MB cap (storage.tsx:4).
  - Dead end when full: the only action is Upgrade (storage.tsx:171-198). No way to see or delete what uses the space.
  - A Free user is told "Unlimited" while R2 is off (storage.tsx:82), which later becomes a cap.
  - Hex literals (`#2F6FE4`, `#F29A1F`, `#FFFFFF`, `#ECEAF4`, storage.tsx:159-167, 193-194, 282, 425), an uppercase label (storage.tsx:294; the standard bans uppercase labels), and two private card components instead of `StandardCard` (storage.tsx:240, 260). Perk lines are cut to one line (storage.tsx:483-487), which will truncate in Tamil and Hindi.
- **Users will like / dislike:** Like: one clear meter. Dislike: 10 MB fills after a few receipts and the only answer is "pay".
- **Improve / add / remove:** Make the three perks the same words as the plan screen. Add "Free up space" (largest photos, delete). Remove the uppercase.
- **Priority fixes:**
  - P1 storage.tsx:164-170 — replace "Access from all devices" with the real limit (`PRO_DEVICE_LIMIT`), and add unlimited storage to the Pro list at upgrade.tsx:202.
  - P1 storage.tsx:171 — add a second action to manage or delete photos when full.
  - P2 storage.tsx:82 — say "No limit right now" rather than "Unlimited" for Free users when R2 is off.
  - P2 storage.tsx:240,260,294 — use `StandardCard`, drop hex and uppercase.

### settings/paying — how people pay you (country, payment method, your handle)

- **Good:** Truly global: rails come from the country (`railsFor`, paying.tsx:115), the country is changeable, handle is validated per rail with a plain hint (paying.tsx:117, 346-353). Radio roles and labels on the tiles. Old UPI IDs are carried over so nobody retypes.
- **Bad:**
  - While the profile loads, and when it fails, the screen has no header and no back button (paying.tsx:62-76); loading is an empty `<View />`.
  - Picking a rail that needs a handle and leaving it empty saves `payment_rail: null` and still says "Saved" (paying.tsx:136, 144); the choice silently disappears.
  - "Saved" stays on screen while the user keeps editing (paying.tsx:99, 370-378). Save has no busy state, so it can be tapped twice (paying.tsx:363-369).
  - Decorative wallet drawing in the header with hex colours (paying.tsx:161, 431-438); the calm system bans decorative illustrations and it makes the header tall.
  - A `StandardCard` inside a `Card` (paying.tsx:233, 293), and `Card` rather than `StandardCard` for the outer ones.
  - Picking a country leaves the screen for `/country` (paying.tsx:111), a route jump mid-form.
  - No keyboard type per rail (email, phone) on the handle field (paying.tsx:309).
- **Users will like / dislike:** Like: sees their own country's payment apps first. Dislike: chose PayPal, pressed Save, came back and it is gone.
- **Improve / add / remove:** Keep the header in every state. Disable Save (or ask for the handle) when a rail needs one. Remove the wallet art. Use a toast for Saved.
- **Priority fixes:**
  - P1 paying.tsx:62 — render `PlainHeader` and a skeleton in the loading and error states.
  - P1 paying.tsx:367 — disable Save when the rail needs a handle and the field is empty, with the hint shown.
  - P2 paying.tsx:161 — remove `WalletArt`.
  - P2 paying.tsx:363 — add a busy state and clear the status on edit.
  - P2 paying.tsx:293 — flatten the card-in-card.

### settings/packs — the shelf of category packs

- **Good:** Shows real chips from each pack, an "Added" tick, an offline message with Retry (packs.tsx:73-81), and a quiet "ask for a pack" link.
- **Bad:**
  - While loading, the list is empty so the empty-state text ("no packs") flashes (packs.tsx:55, 76); `packs.isLoading` is not checked.
  - One `Card` per row with its own margin (packs.tsx:134) instead of `ListCard` + `ListItem`; 24dp gutters (packs.tsx:60) instead of 16.
  - The ask-sheet text field has no `accessibilityLabel` (packs.tsx:219).
- **Users will like / dislike:** Like: ready-made categories for a landlord or freelancer. Dislike: the word "pack" and "install" sound like software; hard to find (only from Categories, categories.tsx:251).
- **Improve / add / remove:** Rename to "Category sets" / "Add". Add a loading skeleton.
- **Priority fixes:**
  - P1 packs.tsx:76 — show loading, not the empty text, while `packs.isLoading`.
  - P2 packs.tsx:134 — move rows to `ListCard`/`ListItem` and 16dp gutters.
  - P2 packs.tsx:219 — add an accessibility label to the request field.

### settings/packs/[slug] — one pack: what is in it, add or remove

- **Good:** Tells the truth about what was added ("2 added" vs "you already have these", [slug].tsx:110-114). Uninstall is confirmed and explains that categories stay.
- **Bad:**
  - Install and uninstall have no `onError` ([slug].tsx:71, 82): a failure does nothing visible.
  - Not-found/offline state has no Retry or way forward ([slug].tsx:57-62).
  - `Card` with a muted caption as the section title ([slug].tsx:153-156) instead of `StandardCard` + `SectionHeader`; hand-sized 36dp disc instead of `RowTile` ([slug].tsx:160-169).
  - The uninstall explanation is shown twice, under the button and again in the dialog ([slug].tsx:78, 132).
- **Users will like / dislike:** Like: sees exactly what will be added. Dislike: tap Install offline and nothing happens.
- **Improve / add / remove:** Toast on failure. Remove the duplicate uninstall text under the button.
- **Priority fixes:**
  - P1 [slug].tsx:71,82 — add `onError` with a friendly toast.
  - P2 [slug].tsx:57 — add Retry when `packs.isError`.
  - P2 [slug].tsx:153 — use `StandardCard`, `SectionHeader`, `RowTile`.

### settings/lock and settings/security — the Security hub (app lock, sign-in details, devices, data)

`security.tsx` only re-exports `lock.tsx`, which is correct.

- **Good:** Built from standard components. Turning the lock on **and off** both need biometric proof (lib/lock.tsx:201-209). "Ask again after" is a clear picker. Verified badges on email and phone. Rows appear only when the thing exists.
- **Bad:**
  - The biometric prompt text is hardcoded English: `'Confirm to turn on app lock'` (lib/lock.tsx:204).
  - When the phone has no screen lock, the user sees a disabled switch and a loose `Badge` dropped into the card (lock.tsx:164, 171), with no hint to set up a phone passcode.
  - The hub mixes four ideas: lock, contact details, devices, and a "Your data" card holding Backup, Hide amounts, Connected apps, Two-step and Delete account (lock.tsx:289-354). Two-step login is filed under "data" and is the fourth row down.
  - Device row shows the raw `platform` value as subtitle (lock.tsx:253, 276).
  - "Learn more" is caption text with 8dp hitSlop (lock.tsx:193), under 40dp.
  - The file's header comment says there is no two-factor row (lock.tsx:6-7) but there is one (lock.tsx:334).
  - Picking a delay does not close the sheet (lock.tsx:389-391).
- **Users will like / dislike:** Like: one place for "is my money app safe". Dislike: long page; Delete account sitting two rows under Backup.
- **Improve / add / remove:** Move Two-step up beside the lock under one "Sign-in" card. Move Connected apps and Delete account out (both already live in Settings). Translate the prompt.
- **Priority fixes:**
  - P1 lib/lock.tsx:204 — take the prompt from i18n.
  - P1 lock.tsx:171 — replace the badge with one line: "Set a screen lock on your phone first" and an Open settings action.
  - P2 lock.tsx:334 — move the two-step row into the first card.
  - P2 lock.tsx:253 — show a friendly platform name.
  - P2 lock.tsx:389 — close the sheet on pick.

### settings/two-step — the code this phone makes, approving a new phone, authenticator app

- **Good:** One screen that changes in place, as the single-screen rule asks. Specific messages for wrong code, locked, rate-limited, update needed (two-step.tsx:67-78). Silent on open when offline, loud only after a tap.
- **Bad:**
  - The login code is shown in 40sp to anyone who opens the screen (two-step.tsx:186). The comment says the app lock covers it (two-step.tsx:4), but the app lock is optional and off by default (lib/lock.tsx:75). "Replace authenticator" is also one tap with no local proof (two-step.tsx:247-256).
  - No way to turn the authenticator off, and no recovery path explained if the only phone is lost.
  - "Open authenticator" swallows the failure when no authenticator app is installed (two-step.tsx:235).
  - No Cancel once setup starts (two-step.tsx:212-245).
  - Pull-to-refresh spinner is pinned to `refreshing={false}` (two-step.tsx:151), so the pull gives no feedback. First open shows nothing in the code slot until the check returns; no loading indicator.
  - `check` and `confirm` set `busy` without `try/finally` (two-step.tsx:48-52, 107-109); a thrown error would leave every button disabled.
  - The secret is copied to the clipboard with no warning (two-step.tsx:226).
  - No opening sentence saying what two-step is; a personal user who lands here sees only "Authenticator app". Copy speaks of "your company" and "your owner" (i18n/index.ts:10564, 10570).
- **Users will like / dislike:** Like: big code, countdown, copy button. Dislike: no idea what happens if the phone is lost; nothing to press when the authenticator app is missing.
- **Improve / add / remove:** Ask for biometrics before showing the code or replacing the authenticator when the app lock is off. Add Cancel, Remove authenticator, and one line on recovery.
- **Priority fixes:**
  - P1 two-step.tsx:186,255 — require device authentication before revealing the code or starting a replace.
  - P1 two-step.tsx:235 — toast "No authenticator app found. Copy the key instead." on failure.
  - P1 two-step.tsx:245 — add a Cancel button to setup.
  - P2 two-step.tsx:151 — drive `refreshing` from `busy`.
  - P2 two-step.tsx:48,107 — wrap in `try/finally`.
  - P2 two-step.tsx:160 — add a one-line explainer and a recovery note.

### settings/phones — the phones that can read your encrypted shared rentals

- **Good:** Standard `ListCard` + `ListItem`. Removal is confirmed. You cannot remove the phone you are holding.
- **Bad:**
  - A failed removal shows the button label as the error: the fallback passed to `friendlyError` is `t.wealth.removePhone` (phones.tsx:55), so the message reads "Remove phone".
  - Every other phone is titled "Your phones" (phones.tsx:89): no model or name, so two old phones cannot be told apart.
  - No loading state and no empty state (phones.tsx:72-114); errors are muted text with no Retry (phones.tsx:68-71).
  - Date is the full `toLocaleString` with seconds (phones.tsx:91).
  - This is a second device list. Settings has "Your phones" (profile.tsx:493-496) and Security has "Devices" (lock.tsx:237-241). A normal user cannot know the difference.
- **Users will like / dislike:** Like: simple list. Dislike: "which phone is this?", and two different device screens.
- **Improve / add / remove:** REMOVE as a top-level Settings row; fold it into `settings/devices` as a line per device ("can read shared rentals"). If kept, store and show a device name.
- **Priority fixes:**
  - P1 phones.tsx:55 — use a real fallback sentence ("Could not remove this phone. Try again.").
  - P1 phones.tsx:89 — show a device label instead of "Your phones".
  - P1 profile.tsx:493 — merge into Devices or move under Security.
  - P2 phones.tsx:68-72 — add loading, empty and Retry states.
  - P2 phones.tsx:91 — short date and time through the shared helper.

### settings/privacy — who can find you, what is recorded, and the policy

- **Good:** A clear rule for what belongs here (privacy.tsx:25-73). Session recording is an opt-in switch that rolls back if it fails to save (privacy.tsx:106-112). Works signed out as the legal page. Policy points open in a sheet, not a new page. Dated.
- **Bad:**
  - `PlainHeader` is inside the `ScrollView` (privacy.tsx:192), so the back button scrolls away; every other screen in this slice keeps it fixed.
  - "Follow-up questions" (privacy.tsx:278-294) is an assistant behaviour stored on the phone, which breaks the screen's own rule.
  - Seven policy rows plus up to six controls makes a long page; the two voice rows appear for every signed-in user now that Free has voice.
  - No link to the full web policy (the plan screen has one via `openLegal`, upgrade.tsx:555).
  - `POLICY_UPDATED` is a constant in code (privacy.tsx:76) and can drift from the text.
- **Users will like / dislike:** Like: plain rows, a real off switch for recording. Dislike: length.
- **Improve / add / remove:** Fix the header. Move Follow-up questions to the assistant/voice settings. Add "Read the full policy".
- **Priority fixes:**
  - P1 privacy.tsx:192 — move `PlainHeader` above the `ScrollView`.
  - P2 privacy.tsx:278 — move the follow-ups switch out of Privacy.
  - P2 privacy.tsx:345 — add a full-policy link.

### settings/notifications — which alerts and emails you get

- **Good:** Permission is asked only after a tap, and the button becomes "Open settings" once the system will not ask again (notifications.tsx:363-368). The screen re-reads permission when the app returns (notifications.tsx:216). Switches roll back when a save fails.
- **Bad:**
  - **Data risk.** If the first read fails, there is no `catch` (notifications.tsx:247-253): `loading` turns off and the screen shows `DEFAULT_NOTIFICATION_PREFS` as if they were the user's. The next switch saves the whole object (notifications.tsx:330, 337; data/api.ts:1600), overwriting every stored choice with defaults (for example turning email back on).
  - With no profile id the spinner never ends (notifications.tsx:245).
  - "Saved" and all errors appear as small text at the bottom of a long page (notifications.tsx:530-534), far from the switch that was tapped.
  - Weekly email stays active when the email master switch is off (notifications.tsx:526), and both email rows show for accounts with no email.
  - Eleven switches in three groups; not granny-simple.
  - Design drift: bell illustration and lavender banner (notifications.tsx:387-410, 616-666), hex literals (`#EEEBFC`, `#E1DCFA`, `#7B6CF0`, `#EEECF7`, `#FFFFFF`), mockup palette `SPEC_*`, private `SoftCard`, `Disc` and an 18sp/800 `SectionHead` (notifications.tsx:557-613) instead of `StandardCard`, `RowTile`, `SectionHeader`.
  - Switches below stay bright when phone permission is denied.
- **Users will like / dislike:** Like: the promise "only important, never spam" and a clear on/off for the phone. Dislike: too many switches; no confirmation near the finger.
- **Improve / add / remove:** Show an error card with Retry when the read fails. Use a toast. Collapse the four on-phone reminders behind one "Reminders" row. Remove the bell art.
- **Priority fixes:**
  - P0 notifications.tsx:247-253 — catch the load error, show Retry, and keep switches disabled until real prefs are loaded.
  - P1 notifications.tsx:530 — use a toast for save results.
  - P1 notifications.tsx:526 — disable Weekly email when Email is off; hide the email card when the account has no email.
  - P1 notifications.tsx:245 — end loading when there is no profile.
  - P2 notifications.tsx:557-666 — move to the standard components and delete `BellArt`.
  - P2 notifications.tsx:476 — dim the push switches while permission is denied.

### settings/theme — light, dark or follow the phone

- **Good:** Three clear choices, shows what the phone is currently set to, applies at once.
- **Bad:** Screen-reader label uses a hardcoded English `', selected'` (theme.tsx:85) while Sync uses `t.sync.selected` (sync.tsx:82). `Card` and `ListRow` from `@waves/ui` with 24dp gutters and a hand-drawn divider (theme.tsx:66, 73, 94) instead of the standard card and row. No radio role.
- **Users will like / dislike:** Like: obvious. Nothing to dislike.
- **Improve / add / remove:** Share one "pick one" list component across Theme, Sync, Scene and Recent.
- **Priority fixes:**
  - P1 theme.tsx:85 — use a translated "selected", or `accessibilityRole="radio"` with state as Scene does.
  - P2 theme.tsx:66-94 — standard card, row and 16dp gutters.

### settings/scene — the photo behind Home

- **Good:** Thumbnails for each scene, "Automatic" first, radio role and state (scene.tsx:69-70).
- **Bad:** Same non-standard `Card`/`ListRow`/24dp layout as Theme (scene.tsx:49, 56). Reached from two places (profile.tsx:261, (tabs)/index.tsx:371). Households are calm now, so this only affects the scenic screens; the footnote should say so.
- **Users will like / dislike:** Like: seeing the pictures. Dislike: none.
- **Improve / add / remove:** Keep. Move to the shared picker list.
- **Priority fixes:**
  - P2 scene.tsx:49-56 — standard card, row and gutters.

### settings/sync — which networks may sync

- **Good:** Three plain choices, translated "selected" label, default is both networks (lib/syncNetwork.ts:47).
- **Bad:** Same non-standard layout (sync.tsx:62, 69, 91). No radio role (sync.tsx:74-82). Choosing "Wi-Fi only" in a shared-money app means friends do not see new expenses until Wi-Fi; the hint should say that in plain words. This is an advanced setting sitting at top level in Settings (profile.tsx:480-485).
- **Users will like / dislike:** Like: saves mobile data. Dislike: may forget it is on and wonder why nothing updates.
- **Improve / add / remove:** Move under an "Advanced" or "Data" group.
- **Priority fixes:**
  - P2 sync.tsx:74 — add `accessibilityRole="radio"` and state.
  - P2 sync.tsx:62-91 — standard card, row and gutters.

### settings/recent — how many recent expenses the watch shows

- **Good:** Three choices, radio roles, device-local.
- **Bad:** Shown to every user in Settings (profile.tsx:433-437) whether or not they have a watch. The hint says "Apple Watch and Wear OS apps" (i18n/index.ts:10507) but Wear OS is not released (docs/competitors/research.md, "Wear OS not yet"). Hand-drawn rows (recent.tsx:54-79), muted caption as a section title (recent.tsx:44), 24dp gutters, every row has the same list icon.
- **Users will like / dislike:** Like: nothing wrong for watch owners. Dislike: a mystery row for everyone else.
- **Improve / add / remove:** REMOVE from the main Settings list unless a watch is paired; otherwise place under a "Watch" group. Drop "Wear OS" from the hint until it ships.
- **Priority fixes:**
  - P1 profile.tsx:433 — show the row only when a watch is paired.
  - P2 i18n/index.ts:10507 — remove the Wear OS mention in all languages.
  - P2 recent.tsx:44-79 — standard list rows.

### settings/network-activity — every connection the app made in the last 7 days

- **Good:** A real trust feature: calls are named in plain words, never by URL; kept on the phone; works signed out; filters appear only for what exists; clear confirm before clearing.
- **Bad:**
  - The "services this app uses" list is hand-written (network-activity.tsx:107-135) and has no ad service, although the app ships the Google Mobile Ads SDK (apps/mobile/package.json) and earns from ads. A transparency list that omits ads is the wrong thing to get wrong.
  - Host names in monospace (network-activity.tsx:234) are for engineers, not for the people the motto names.
  - Call rows sit bare on the page while the services sit in a `ListCard` (network-activity.tsx:226, 344); section title is a `subheading` not `SectionHeader` (network-activity.tsx:225); 24dp gutters (network-activity.tsx:277).
  - Day heading built with `toLocaleDateString` (network-activity.tsx:83).
- **Users will like / dislike:** Like: proof the app is not hiding anything. Dislike: most will not understand it.
- **Improve / add / remove:** Keep, but only where it is now (Privacy › Your data); do not promote it. Add Google AdMob to the list. Hide host names behind "Show technical details".
- **Priority fixes:**
  - P1 network-activity.tsx:107 — add the ads service (and any voice provider called directly) to `services()`.
  - P2 network-activity.tsx:234 — collapse host names by default.
  - P2 network-activity.tsx:225,277,344 — `SectionHeader`, 16dp gutters, rows in a `ListCard`.

### settings/pending-changes — changes waiting to sync, with Retry and Discard

- **Good:** The copy-report leaves out payloads and titles (pending-changes.tsx:62). Discard is confirmed. Useful for support.
- **Bad:**
  - Breaks the owner's "never show server refused" rule: the raw `code: message` from the server is printed in red (pending-changes.tsx:58, 254), the card title is the internal mutation kind (pending-changes.tsx:223), and ids are shown as 8-character fragments (pending-changes.tsx:226). It is reachable by any user from App updates (settings/app-updates.tsx:198).
  - Every queued change is labelled "Not synced" in red with a red alert badge on the hero (pending-changes.tsx:197, 234-241), even one made ten seconds ago offline, which is normal.
  - Discard has the same size as Retry on every card (pending-changes.tsx:264-267); it deletes money data that never reached the server.
  - No "Retry all".
  - 112dp cloud illustration (pending-changes.tsx:171-206), `#FFFFFF`, `${red}1A`, capsule pill, one card per row, 24dp gutters, and `IconDisc` imported from the company dashboard kit (pending-changes.tsx:18).
  - The copy row has a forward chevron but copies (pending-changes.tsx:289).
  - "Stuck" is computed once on open (pending-changes.tsx:51).
- **Users will like / dislike:** Like: "All synced" reassurance. Dislike: scary red technical cards; a Discard button they should almost never press.
- **Improve / add / remove:** Show normal users one calm line ("3 changes waiting. They will send when you are online.") with Retry all. Put the technical cards, raw errors and Discard behind "Show details for support".
- **Priority fixes:**
  - P1 pending-changes.tsx:58,254 — hide raw server text by default; show a plain sentence.
  - P1 pending-changes.tsx:234 — use a neutral "Waiting" for items with no error; red only for real failures.
  - P1 pending-changes.tsx:264 — add "Retry all" at the top and demote Discard to a text link inside details.
  - P2 pending-changes.tsx:171 — replace the 112dp art with a one-line summary.
  - P2 pending-changes.tsx:223 — map `item.kind` to words ("New expense").
  - P2 pending-changes.tsx:289 — use a copy icon, not a chevron.

### settings/voice-recorder — tester tool that records voice samples

- **Good:** Everything stays on the phone until the tester shares. Consent comes first. The Settings row is dev-only (profile.tsx:129).
- **Bad:**
  - The route is registered for all builds (app/_layout.tsx:1072), unlike `dev/local-privacy` which sits behind `Stack.Protected guard={__DEV__}` (app/_layout.tsx:1116). A deep link opens a microphone-recording tool in production.
  - The comment at profile.tsx:421 says "the server flag for advanced voice, or a dev build" but the code is only `__DEV__`.
  - Hardcoded English `'Could not write the manifest.'` (voice-recorder.tsx:130).
  - Accent choices are India-heavy (three Indian options, Gulf, British, American) with no Australian (voice-recorder.tsx:68-76), although Australia is a target market.
- **Users will like / dislike:** Normal users should never see it.
- **Improve / add / remove:** REMOVE from production routing. Keep for dev and tester builds only.
- **Priority fixes:**
  - P1 app/_layout.tsx:1072 — move the screen inside the `__DEV__` guard (or a tester flag).
  - P2 voice-recorder.tsx:68 — add Australian and a neutral "Other English".
  - P2 voice-recorder.tsx:130 — move the string to i18n.

### dev/local-privacy — dev-only check that sign-out wiped local data

- **Good:** Correctly fenced: `Stack.Protected guard={__DEV__}` (app/_layout.tsx:1116) and `isDevOnlyRoute` (lib/routeAccess.ts:53). Shows counts only, no names or ids.
- **Bad:** The audit runs before the `__DEV__` check (local-privacy.tsx:17-21). The "Not available" fallback has no header or back button and is hardcoded English (local-privacy.tsx:21-28); it should be unreachable, so this is tidiness only.
- **Users will like / dislike:** Never seen by users.
- **Improve / add / remove:** Keep as is; it is already invisible to normal users.
- **Priority fixes:**
  - P2 local-privacy.tsx:17 — skip the audit when not `__DEV__`.

---

## Top 10 across this slice

1. **P0 notifications.tsx:247-253** — a failed load shows default switches, and the next tap overwrites all saved notification choices.
2. **P1 i18n/index.ts:16725** — "₹0 • Free forever" on the plan screen in every country.
3. **P1 upgrade.tsx:494** — the buy button shows no price; and its screen-reader label reads "//mo" (upgrade.tsx:187).
4. **P1 redeem.tsx:80** — a redeemed code does not refresh the plan, so the app keeps saying Free; plus the iOS policy question for own promo codes (upgrade.tsx:565).
5. **P1 storage.tsx:164-170** — storage upsell promises "Access from all devices" and "Automatic backup" that do not match the plan screen; and a full Free user has no way to free space.
6. **P1 pending-changes.tsx:58,234,254** — raw server refusal text and red "Not synced" on healthy queued items, reachable by any user.
7. **P1 two-step.tsx:186,255** — login code and "Replace authenticator" shown with no local proof when the app lock is off; no cancel, no turn-off, no recovery note.
8. **P1 app/\_layout.tsx:1072** — the tester voice recorder route is open in production builds.
9. **P1 phones.tsx:55,89 and profile.tsx:493** — error reads "Remove phone", phones have no names, and it duplicates Devices.
10. **P1 purchases.tsx:166 and paying.tsx:62** — missing loading states: a paying user sees "no purchases"; the paying screen is blank with no back button.

## Cross-screen patterns

- **Two families of screens.** Lock, purchases, privacy, phones and two-step use `components/standard`. Notifications, storage, redeem, paying and pending-changes still carry the old mockup look: `SPEC_INK`/`SPEC_MUTED` palette, hex literals, private `SoftCard`/`Disc`/`SectionHead`, hand-drawn buttons and decorative art (bell, wallet, cloud). These are the per-screen drift the owner dislikes.
- **Four "pick one" screens, four implementations.** Theme, Sync, Scene and Recent each draw their own rows, with three different accessibility patterns (hardcoded "selected", translated "selected", radio role). One shared picker list would fix all four, plus the 24dp gutters they share with packs, network-activity and pending-changes (standard is 16dp).
- **Loading shown as empty.** Purchases, packs, phones, paying and two-step show an empty or blank state while data loads.
- **Save feedback is inline text, often off-screen.** Notifications and paying print "Saved" as a caption that then goes stale; the rest of the app uses toasts.
- **Mutations without error handling.** Pack install/uninstall, notifications load, and `busy` flags in two-step have no failure path.
- **Plan state is not refreshed after it changes.** Redeem and restore leave `myPlan`/`mySubscription` stale for up to five minutes.
- **Pro is described three different ways.** Plan screen, storage upsell and docs/pricing.md list different benefits; the Free storage cap is on no pricing surface.
- **Dates formatted three ways.** `dateTimeFormat` helper (purchases), `toLocaleDateString` (lock, redeem, privacy, network-activity) and bare `toLocaleString` (phones, pending-changes).
- **Hardcoded English:** upgrade.tsx:248,324,494; theme.tsx:85; lib/lock.tsx:204; voice-recorder.tsx:130; local-privacy.tsx:25.
- **Diagnostics and niche rows in the main Settings list.** Sync networks, Your phones and Recent-on-watch sit at top level for everyone; pending-changes is one tap from App updates. Suggested: one "Advanced" group, and REMOVE Your phones (merge into Devices), Recent (unless a watch is paired) and the voice recorder route from production. Keep network-activity where it is (Privacy), and keep dev/local-privacy as is.
- **Small tap targets on text links:** upgrade footer links, lock "Learn more", purchases Retry, period toggle (all about 32dp).

Not checked: nothing was run on a device or in a simulator; `settings/devices.tsx` (named in the brief's security list but not in the file list) was not audited; the Tamil, Hindi and Arabic strings were not read beyond the lines cited; RTL layout was not verified.

## Status (1 Dec 2026, re-checked)

21 of 35 P1s fixed, 3 owner decisions, 11 still open.

- apps/mobile/src/app/settings/upgrade.tsx:497 — buy button still shows hardcoded "Upgrade to Pro", no price
- apps/mobile/src/app/settings/upgrade.tsx:251 — on the Pro trial the Free card still says "Current plan"
- apps/mobile/src/app/settings/upgrade.tsx:471 — no message when plans are not live or the offering is empty
- apps/mobile/src/app/settings/purchases.tsx:110 — billingIssue still gets the normal "renews" line, no own message
- apps/mobile/src/app/settings/storage.tsx:165 — full Free user only gets Upgrade, no way to manage or delete photos
- apps/mobile/src/app/settings/paying.tsx:370 — Save not disabled when the rail needs a handle and it is empty
- apps/mobile/src/app/settings/packs.tsx:73 — empty text shown while packs load, no loading state
- apps/mobile/src/app/settings/notifications.tsx:530 — save result is inline text, not a toast
- apps/mobile/src/app/settings/notifications.tsx:741 — Weekly email disabled now, but email card still shown for accounts with no email
- apps/mobile/src/app/profile.tsx:434 — Watch row shown even when no watch is paired
- apps/mobile/src/app/settings/pending-changes.tsx:266 — no "Retry all"; Discard is still a full button
