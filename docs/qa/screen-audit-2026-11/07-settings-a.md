# Screen audit 07: Settings A (account … licenses) + settings information architecture

Read-only audit, 2026-11-30, branch `release/1.3.4`. Paths are relative to `apps/mobile/src/app/` unless they start with another folder. Line numbers are from the files as they stand on this branch.

How this was checked: every screen file in the slice was read (the three largest, `account.tsx`, `backup.tsx` and `import.tsx`, were read in full for logic and scanned for the render half). Nothing was run on a device, so layout claims are from code, not screenshots.

Priority tags: **P0** bug / broken / data or privacy risk · **P1** clear UX win, small · **P2** nice-to-have.

---

## Part 1: Settings information architecture

### How people get to settings

- The Me tab (`(tabs)/me.tsx`) is the Personal money ledger, not a settings screen. Settings is `/profile` (`profile.tsx`), opened from the Home avatar (`(tabs)/index.tsx:387,619`), the Personal header's ⋮ › Settings (`components/personal/PersonalTabHeader.tsx:59`, adds `?space=personal`) and the company dashboard menu (`components/company/dashboard/parts.tsx:428`).
- The only direct link from the Me tab into settings is the privacy pill at the foot, which opens Backup (`(tabs)/me.tsx:291`). It passes `?space=personal`, which `settings/backup.tsx` never reads (it only reads `restore`, line 260).
- The hub is one long scroll: up to 4 Personal rows, then Account (up to 6 rows), an ad, Preferences (up to 7), Privacy & security (2), Data & backup (6), Help (4), Sign out + Delete. Around 27 rows before the Personal block.

### Problems in the hub (`profile.tsx`)

- **Same row twice when opened from Personal.** "Tags & categories" appears at line 249 and again at 472; "App lock" at 255 and again at 456. Same destination, two labels each.
- **"Data & backup" starts with "Tags & categories"** (lines 466–473). Categories are a preference, not data or backup.
- **Credits sits under Preferences** (389–397), between Language and Appearance. It is money/plan, and belongs next to Plan.
- **An ad sits above Language** (368–373). The comment at 375–379 says Language must be reachable by someone who cannot read the rows; the banner pushes it further down.
- **"Recent on your watch" is shown to everyone** (432–437), with no check that a watch is paired.
- **Five separate data screens**: Your data (hub of two rows), Sync, Backup, Your phones, Archived groups, plus Pending changes hidden under App updates and Storage under Account. A non-technical user cannot tell Sync from Backup from Your data.
- **"Privacy & security" is two rows** (449–464) that each open another hub (Security has Devices, Two-step, Connected apps; Privacy has Discovery, Blocked, Network activity, Export). Discovery, Blocked, Devices and Connected apps are three taps deep.

### Duplicates found

| Pair                                                                                          | What differs                                                                                                                                                                     | Recommendation                                                                                                            |
| --------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `settings/language` vs `/language`                                                            | Same `LanguageChoiceList`; only the frame differs (signed-in vs front door).                                                                                                     | Keep both. This is the right kind of duplicate (42 and 52 lines).                                                         |
| `settings/export` vs `group/[id]/export`                                                      | Settings: server-built JSON/CSV/PDF, all groups or one, ad-gated. Group: built on the phone, PDF/Excel, works offline. Two engines, two format lists, for "export this group".   | Keep one group-export engine. Settings Export becomes "everything" only and links to the group screen for a single group. |
| `settings/import` vs `group/[id]/import`                                                      | Settings: Splitwise CSV or Waves JSON, tap-to-cycle people mapping, new or existing group. Group: a step machine (Source › Columns › People › Review) that also reads Splitwise. | Merge onto the group step machine; keep the settings entry as a door that first asks "new group or which group".          |
| `settings/import` vs statement import (`captures/statement`, Personal ⋮ "Import a statement") | Different data (group ledger vs bank statement) but both are called "Import".                                                                                                    | Rename the settings row to "Import from Splitwise or Waves".                                                              |
| `settings/devices` vs `settings/phones`                                                       | Devices: where the account is signed in. Phones: which phones can read shared rentals.                                                                                           | Merge into one "Devices" screen with a second section.                                                                    |
| `settings/sync` vs `settings/pending-changes`                                                 | Which networks sync may use, vs what has not synced yet. Pending changes is reached from App updates (`settings/app-updates.tsx:195–199`).                                       | One "Sync" screen with both.                                                                                              |
| `settings/theme` vs `settings/scene`                                                          | Light/dark vs hero background.                                                                                                                                                   | One "Appearance" screen.                                                                                                  |
| `settings/redeem` vs the code box on `settings/invite` (lines 341–395)                        | Promo code vs referral code: two "enter a code" places.                                                                                                                          | One code field that accepts either.                                                                                       |
| `settings/security` vs `settings/lock`                                                        | `security.tsx` is a 2-line re-export for the deep link.                                                                                                                          | Keep.                                                                                                                     |

### All 38 settings screens

| #   | Route (`/settings/…`) | Reached from                                 | Recommendation                                                      |
| --- | --------------------- | -------------------------------------------- | ------------------------------------------------------------------- |
| 1   | account               | Hub › Account                                | **Keep**                                                            |
| 2   | app-updates           | Hub › Help                                   | **Merge** into one "About" screen with licenses and the build stamp |
| 3   | archived              | Hub › Data & backup                          | **Keep**, but move the door to the groups list; it is not a setting |
| 4   | backup                | Hub › Data & backup; Me tab pill             | **Keep**                                                            |
| 5   | blocked               | Privacy                                      | **Merge** into Privacy as an inline list                            |
| 6   | categories            | Hub (twice from Personal)                    | **Keep**; list it once, under Preferences                           |
| 7   | connected-apps        | Security                                     | **Keep**                                                            |
| 8   | credits               | Hub › Preferences                            | **Keep**; move the row beside Plan                                  |
| 9   | data                  | Hub › Data & backup                          | **Remove**; put Export and Import as two rows in the hub            |
| 10  | delete-account        | Hub foot                                     | **Keep**                                                            |
| 11  | devices               | Security                                     | **Keep**; absorb phones                                             |
| 12  | discovery             | Privacy                                      | **Merge** into Privacy (three controls)                             |
| 13  | dollar                | Hub › Preferences                            | **Merge** into Account beside Currency                              |
| 14  | export                | Your data, Privacy, Delete account           | **Keep** as "export everything"                                     |
| 15  | feedback              | Hub › Help                                   | **Keep**                                                            |
| 16  | import                | Your data                                    | **Merge** onto the group import engine                              |
| 17  | invite                | Hub › Account                                | **Keep**                                                            |
| 18  | language              | Hub › Preferences                            | **Keep**                                                            |
| 19  | licenses              | Hub › Help                                   | **Merge** into About                                                |
| 20  | lock                  | Hub (twice from Personal)                    | **Keep**; rename the row "Security" to match the screen             |
| 21  | network-activity      | Privacy                                      | **Keep** (advanced, low traffic)                                    |
| 22  | notifications         | Hub › Preferences                            | **Keep**                                                            |
| 23  | packs                 | Categories footer                            | **Keep** as a child of categories                                   |
| 24  | paying                | Account                                      | **Keep** as a child of account                                      |
| 25  | pending-changes       | App updates                                  | **Merge** into Sync                                                 |
| 26  | phones                | Hub › Data & backup                          | **Merge** into Devices                                              |
| 27  | privacy               | Hub › Privacy & security                     | **Keep**; absorb discovery and blocked                              |
| 28  | purchases             | Hub › Account                                | **Merge** into Plan (upgrade)                                       |
| 29  | recent                | Hub › Preferences                            | **Keep**, but show the row only when a watch is paired              |
| 30  | redeem                | Plan (upgrade)                               | **Merge** with the invite code field                                |
| 31  | scene                 | Hub (Personal block)                         | **Merge** with theme into Appearance                                |
| 32  | security              | Deep link only                               | **Keep** (alias of lock)                                            |
| 33  | storage               | Hub › Account                                | **Merge** into Plan                                                 |
| 34  | sync                  | Hub › Data & backup                          | **Keep**; absorb pending-changes                                    |
| 35  | theme                 | Hub › Preferences (hidden by `THEME_HIDDEN`) | **Merge** with scene                                                |
| 36  | two-step              | Security; sync banner                        | **Keep**                                                            |
| 37  | upgrade               | Hub › Account and 17 other places            | **Keep**; absorb purchases, storage, redeem                         |
| 38  | voice-recorder        | Hub › Preferences (testers)                  | **Remove** from settings; move to `/dev`                            |

Result: 38 screens become about 22, and the hub drops from about 27 rows to about 18.

**Priority fixes (hub):**

- **P1** `profile.tsx:245–256` — drop the Categories and Lock rows from the Personal block; they already exist below.
- **P1** `profile.tsx:466–479` — move Tags & categories to Preferences; replace the "Your data" hub row with two rows, Export and Import.
- **P1** `profile.tsx:389–397` — move Credits to the Account section, after Plan.
- **P2** `profile.tsx:368–373` — move the ad below Preferences so Language stays near the top.
- **P2** `profile.tsx:432–437` — hide the watch row unless a watch is paired.
- **P2** `(tabs)/me.tsx:291` — drop the unused `?space=personal`.

---

## Part 2: Screen by screen

### /settings/account — name, photo, country, currency, address, and the ways to sign in

- **Good:** Guest keeps everything when adding email/phone. Unlink is guarded (last way in, one-week rule) and says when it unlocks (`settings/account.tsx:256–265`). Country save is serialised and rolls back on failure (312–339). Name sheet closes only after the write lands (297–299).
- **Bad:**
  - Phone country falls back to India: `profile?.country_code ?? deviceCountry() ?? 'IN'` (157). The design standard says an unknown country gets a neutral default, never India.
  - While the profile loads the screen is an empty `<View />` with no header and no back button; the error state also has no header (80–93).
  - `fetchContactUnlinks().then(...)` has no catch (196–199): an unhandled rejection offline, and the "you can unlink from …" dates silently go missing.
  - Not the standard look: light mode uses a private palette (`SPEC_INK/SPEC_MUTED/SPEC_ACCENT`, 66, 429–431), two decorative lavender washes (450–475), and local `SoftCard`, `PillButton`, `DetailRow` (930, 1028, 1080) that shadow the standard components of the same names.
  - Picking a country leaves the screen for `/country` (544–549).
  - Row errors show as one red caption (586–590) with no live region.
- **Users will like / dislike:** Like: one place for "who am I", and clear Linked / Link pills. Dislike: a blank screen for a moment on open; an Indian +91 guess for someone abroad with no region set.
- **Improve / add / remove:** Use the profile's country, then the device's, then no preselection. Render `PlainHeader` in the loading and error states. Replace the local card/row/pill with the standard ones.
- **Priority fixes:**
  - **P1** `settings/account.tsx:157` — remove the `'IN'` fallback; open the country picker empty when nothing is known.
  - **P1** `settings/account.tsx:80–93` — show `PlainHeader` and a spinner or skeleton instead of an empty view.
  - **P1** `settings/account.tsx:196` — add `.catch(() => undefined)` so offline does not throw.
  - **P2** `settings/account.tsx:930,1028,1080` — swap local `SoftCard`/`PillButton`/`DetailRow` for `StandardCard`/`PillButton`/`DetailRow` from `components/standard`.
  - **P2** `settings/account.tsx:429–475` — use theme tokens and drop the background washes (calm system).

### /settings/app-updates — is this phone up to date, and a button to check

- **Good:** Checks once on open, so the card answers instead of asking (54–59). Live region on the status title (109). Honest "not available in this build" state.
- **Bad:**
  - "Channel" and "Runtime version" rows (86–87) are developer words on a screen for everyone.
  - "Pending changes" lives here (195–199), though it is about sync, not app updates.
  - Hand-drawn hero illustration and a capsule pill with `borderRadius: 999` (104, 128, 146, 250–292): calm screens have no decorative art and no capsules.
  - Custom `ActionRow` (207–247) instead of `Button`.
  - `void updates?.reloadAsync()` (183) has no catch; a failed restart does nothing visible.
  - A failed check says only "failed"; it does not say "check your connection".
- **Users will like / dislike:** Like: "You're up to date" at a glance. Dislike: "Runtime version: native-2" means nothing; the store version, which they do know, is not shown here.
- **Improve / add / remove:** Show the app version and build here (it is only in the faint stamp at the foot of the hub). Hide Channel and Runtime behind a tap on the version, or leave them to the hub stamp.
- **Priority fixes:**
  - **P1** `settings/app-updates.tsx:195–199` — move the Pending changes row to the Sync screen.
  - **P2** `settings/app-updates.tsx:86–87` — replace Channel/Runtime with one "Version" row.
  - **P2** `settings/app-updates.tsx:104–148` — plain `StandardCard`, no art, no capsule.
  - **P2** `settings/app-updates.tsx:183` — catch a failed reload and show the failed state.

### /settings/archived — archived groups and the button that brings each back

- **Good:** Uses `ListCard` + `ListItem` (94–147). Row opens the group so an archived ledger is still readable. Date is formatted with `Intl` (129–133).
- **Bad:**
  - Unarchive is instant with no confirmation, toast or undo (54–56); the row just vanishes, and `void mutate(...)` ignores a failure.
  - The Unarchive pill is a pressable inside a pressable row (104, 139–145): easy to open the group when aiming for the pill, and awkward for a screen reader.
  - Empty state is a bespoke image and text (72–92) instead of `EmptyCard`; calm screens carry no decorative illustration.
  - No top padding in the scroll container (64–68), unlike most sibling screens.
- **Users will like / dislike:** Like: one tap to bring a trip back. Dislike: "where did it go?" after tapping Unarchive, with nothing saying it is back on Home.
- **Improve / add / remove:** Show a toast "Back on Home" with Undo. Put a link to this screen at the foot of the groups list, where people look for a missing group.
- **Priority fixes:**
  - **P1** `settings/archived.tsx:54–56` — toast with Undo after unarchive.
  - **P2** `settings/archived.tsx:72–92` — use `EmptyCard`.

### /settings/backup — back up the private ledger to Google Drive, and restore it

- **Good:** The best-reasoned screen in the slice. One status card that never claims a backup that has not landed; one outstanding step with one button; blocked controls say why. Overwrite is refused and offers Restore or Replace (434–446). The pressed button carries the spinner (`PendingAction`). Honest about Standard vs Extra protection.
- **Bad:**
  - Hardcoded English: `Code: {errorCode}` (988).
  - Every error shows only in a callout at the top (985); the file has no `scrollTo`, so an error from Restore or Extra protection near the bottom can be off-screen.
  - `fontFamily: 'monospace'` (1506, 1678) is not an iOS font name, so the recovery key will not be monospaced on iPhone; `settings/invite.tsx:213` already does this correctly with `Platform.select`.
  - Google Drive is the only provider (168). iPhone users must link a Google account; no iCloud.
  - The header subtitle "Keep your data safe and accessible across devices" (`t.backup.subtitle`) reads as all data, but this backs up the private ledger (and couple records); groups live on the server.
  - Not the standard look: hex literals (1867–1868, 1983, 1992, 2131), `SPEC_*` palette, and its own `SoftCard` (1873), `StatusPill`, `ChoiceList`.
  - One 2,175-line file with a single ~1,600-line component (248–1857).
- **Users will like / dislike:** Like: link Google, done, like WhatsApp. Dislike: an iPhone owner with no Google account has no backup; "Backup", "Sync" and "Your data" look like three names for one thing.
- **Improve / add / remove:** Say in the subtitle what is covered ("Your Personal money. Groups are already saved online."). Scroll to the error when one is set.
- **Priority fixes:**
  - **P1** `settings/backup.tsx:985` — scroll to top (or show the error beside the pressed button) when `error` is set.
  - **P1** `settings/backup.tsx:988` — move "Code:" into i18n.
  - **P1** `i18n/index.ts` `backup.subtitle` — say what is backed up.
  - **P2** `settings/backup.tsx:1506,1678` — `Platform.select({ ios: 'Menlo', default: 'monospace' })`.
  - **P2** `settings/backup.tsx:1867–2131` — theme tokens instead of hex.
  - **P2** `settings/backup.tsx:168` — plan an iCloud provider for iPhone.

### /settings/blocked — people you have blocked, with Unblock

- **Good:** Says plainly that blocking is on this phone and display-only. Uses `PersonAvatar`. Has an empty state.
- **Bad:**
  - Rows are a `Card` with hand-made dividers (70–79) instead of `ListCard` + `ListItem`.
  - The explanatory note shows above the empty state too (53–55), so the empty screen has two explanations.
  - Unblock is instant with no undo (105).
  - Blocking is device-local, so a blocked person is unblocked on a second phone; the note says "this phone" but nothing offers to sync it.
  - Three taps deep: Settings › Privacy › Blocked.
- **Users will like / dislike:** Like: real names here, so you can tell who you are unblocking. Dislike: "blocked" that does not stop the person seeing you or adding you to a group is weaker than the word suggests.
- **Improve / add / remove:** Fold into the Privacy screen as a section. Hide the note when the list is empty.
- **Priority fixes:**
  - **P2** `settings/blocked.tsx:70–79` — use `ListCard` + `ListItem` with a `ListPill` for Unblock.
  - **P2** `settings/blocked.tsx:53–55` — show the note only when there are rows.

### /settings/categories — make, hide and reorder tags

- **Good:** One list for built-ins and custom tags. Reorder writes only the rows that moved (110–123). Second drag is blocked while the first saves, to avoid duplicate override rows.
- **Bad:**
  - A reorder that fails part-way is silent: `void commitOrder(data)` (213) has no catch, the list keeps the new order on screen, and nothing tells the user.
  - Drag handle is a 20dp glyph with 4dp padding and no `hitSlop` (141–155): well under the 40dp minimum, and drag is long-press only with no move-up / move-down accessibility actions (the standard requires them for reorderable lists).
  - One `Card` per row (127–136), against the "no card per row" rule.
  - The header is wrapped in an extra horizontal padding (197–206), so the back button and title sit further in than on every other settings screen.
  - The show/hide toggle's label is the action ("Hide"/"Show", 184), not the tag's name, so a screen reader hears "Hide, switch, on" with no tag.
  - `ListEmptyComponent` (233–237) can never show, since built-ins are always in the list.
  - Row is labelled "Tags & categories": two words for one thing.
- **Users will like / dislike:** Like: hiding categories they never use. Dislike: not obvious that you hold the ≡ to drag; the hint is at the very bottom of a long list (240–244).
- **Improve / add / remove:** Move the reorder hint to the top. Pick one word, "Categories".
- **Priority fixes:**
  - **P1** `settings/categories.tsx:211–214` — catch a failed reorder, snap back to the catalog order and show one line.
  - **P1** `settings/categories.tsx:141–155` — add `hitSlop` to reach 40dp and add move up / move down accessibility actions.
  - **P1** `settings/categories.tsx:197` — remove the wrapper padding around `PlainHeader`.
  - **P2** `settings/categories.tsx:184` — label the toggle with the tag name.
  - **P2** `settings/categories.tsx:233–237` — delete the dead empty state.

### /settings/connected-apps — AI assistants allowed to use the account, and Disconnect

- **Good:** A failed load is not shown as "none connected" (49–51, 108–119). Confirms before disconnecting, and the row leaves only after the server agrees. Pull to refresh.
- **Bad:**
  - Permission scopes are printed raw: `app.scopes.join(' · ')` (209). Users see developer strings rather than "Can read and add expenses".
  - `Linking.openURL(CONNECT_GUIDE_URL)` has no catch (134).
  - The result message is a muted caption under the list (154–158), with no live region; on a long list it is off-screen.
  - Rows are a `Card` with dividers (139–151), not `ListCard`.
  - Three taps deep (Settings › Security › Connected apps).
- **Users will like / dislike:** Like: one red button ends access straight away. Dislike: cannot tell what an assistant is allowed to do.
- **Improve / add / remove:** Map each scope to a short sentence; show last-used time if the server has it.
- **Priority fixes:**
  - **P1** `settings/connected-apps.tsx:207–211` — translate scopes to plain sentences.
  - **P2** `settings/connected-apps.tsx:134` — add `.catch(() => undefined)`.
  - **P2** `settings/connected-apps.tsx:154–158` — use a toast or a live region for the result.

### /settings/credits — credit balance, earn by watching an ad, what things cost, buy packs

- **Good:** A blocked tile opens a pop-up saying why, instead of sitting grey (54–62). Costs are read from the server (`s.costs`). Prices come from the store (`pack.priceString`), so no hardcoded currency.
- **Bad:**
  - A successful purchase shows nothing: only "pending" sets a message (97); the balance just refetches, and if the grant lags the user paid and sees no change.
  - If the wallet query fails there is no error state: balance shows "–" for ever, and tapping Watch says "ad blocked" (76–78), which is the wrong reason.
  - Pack size is parsed out of the product id: `Number(pack.identifier.split(':')[0]?.split('_')[1])` (213). Any id that does not match renders "NaN credits", and "popular" is hardcoded to 200 (214).
  - "6" is hardcoded as the per-ad fallback (160, 163), shown before the server answers.
  - Help icon is a 20dp glyph with `hitSlop` 8 (120–127): 36dp, under the 40dp minimum, and not the header's round action button.
  - The header "?" and the card's "Learn more" (187–190) open the same one-sentence sheet (272–277).
  - Balance is a raw 34sp `Text` (141) rather than `StatCard`; tiles are hand-drawn (106–113, 150–181).
  - The status message (183) has no live region.
- **Users will like / dislike:** Like: clear price list ("Receipt scan: N credits"), credits never expire. Dislike: buying a pack with no "thank you, N credits added".
- **Improve / add / remove:** Confirm a purchase with the new balance. Remove one of the two help entry points.
- **Priority fixes:**
  - **P1** `settings/credits.tsx:93–104` — on `'purchased'`, show "Added. You have N credits" (and "arriving shortly" if the balance has not moved).
  - **P1** `settings/credits.tsx:40–45,74–79` — add an error + Retry state for the wallet query.
  - **P1** `settings/credits.tsx:213` — skip packs whose size does not parse instead of rendering NaN.
  - **P2** `settings/credits.tsx:120–127` — use `IconButton` so the target is 40dp.
  - **P2** `settings/credits.tsx:160` — hide the count until the server value is known.

### /settings/data — a hub with two rows: Export and Import

- **Good:** Standard components throughout (`SectionHeader`, `StandardCard`, `ListRow`, `RowTile`).
- **Bad:**
  - The whole screen is two rows (42–74), each under its own section title that repeats the row: an extra tap for nothing.
  - Hints are in file-format words: "Save as JSON, CSV or PDF", "Bring in a Splitwise CSV or Waves JSON file" (`t.yourData.exportHint/importHint`).
  - No top padding in the scroll container (31–35).
- **Users will like / dislike:** Like: nothing much; it is a signpost. Dislike: one more screen between them and the thing.
- **Improve / add / remove:** Remove the screen; list Export and Import directly in the hub.
- **Priority fixes:**
  - **P1** `profile.tsx:474–479` — replace the "Your data" row with Export and Import rows; delete `settings/data.tsx`.
  - **P2** `i18n/index.ts` `yourData.exportHint/importHint` — plain words ("A file you can keep or open in Excel", "Bring your groups from Splitwise").

### /settings/delete-account — what deletion removes, what stays, export first, type DELETE

- **Good:** Leads with what stays and why. Warns that a store subscription keeps billing and offers Manage (190–202). Typed word, so one tap never erases. Sign-out happens after the data is gone, on purpose (85–91). Offered to guests too.
- **Bad:**
  - If the server deletes the account and `signOut()` then throws, the catch shows the generic "That did not save. Please try again" (91–94). The data is already gone; a retry calls delete again on an account that no longer exists, and the user is left signed in to nothing.
  - The success view (100–112) has no button. If the auth guard does not redirect at once, it is a dead end.
  - The copy never mentions Personal money, Family/Couple spaces, a company the person owns, or the Google Drive backup (`t.privacy.deleteGoesBody/deleteStaysBody`). A sole company owner gets no warning. I did not find company handling by keyword in `supabase/functions/account-delete/index.ts`; this needs a server check.
  - Unsettled balances show only as "2 currencies · INR, USD" (142–155): no amounts, no link to settle.
  - The preview has no loading or error state (58, 115–158): offline, the stats and the unsettled warning silently vanish.
  - "Export your data first" (299–303) opens an export that is ad-gated for Free users (see Export).
  - The confirm word is Latin "DELETE" in Tamil, Hindi and Arabic too (`i18n/index.ts:25980,34619,44121`), so those users must switch keyboard.
  - Hex literals (227, 271, 373–377), raw radius 12 (319, 345), a hand-drawn button (355–380) and decorative art (445–510).
- **Users will like / dislike:** Like: honesty about what stays in groups. Dislike: a long wall of text; no "delete in 30 days, change your mind" grace period.
- **Improve / add / remove:** State what happens to Personal money, family spaces, companies and the Drive backup. Add a Done button on the success view.
- **Priority fixes:**
  - **P0** `settings/delete-account.tsx:74–97` — split the try: once `deleteMyAccount` succeeds, always show the done state and clear the local session even if `signOut()` throws; never offer a retry of the delete.
  - **P1** `settings/delete-account.tsx:100–112` — add a Done button that goes to `/welcome`.
  - **P1** `i18n/index.ts` `privacy.deleteGoesBody` — name Personal money, family/couple spaces, owned companies and the Drive backup; verify the server handles a sole company owner.
  - **P1** `settings/delete-account.tsx:58,219` — show a loading line and, on failure, "Could not check your balances".
  - **P2** `settings/delete-account.tsx:142–155` — show amounts and a "Settle up first" link.
  - **P2** `settings/delete-account.tsx:227,271,373–377` — theme tokens instead of hex.

### /settings/devices — where the account is signed in, and sign out the others

- **Good:** Never claims "only this device" before the list has loaded or when it failed (128–143, 250–255). This phone is marked and listed first. Relative times through `Intl.RelativeTimeFormat`. A null revoke count gets a plain acknowledgement rather than "0 devices" (182–186).
- **Bad:**
  - You cannot sign out one device. The only action is "all others" (297–327); device cards have no action (439–495).
  - "Add device" is the screen's filled primary button and only opens a sheet of text (331–348, 389–398). The standard says an action is drawn only when it does something.
  - The confirm pop-up has two red buttons, "Sign out others" and "Sign out and erase other devices" (400–433). Erase destroys unsynced changes on those devices and sits one tap away with no second confirmation.
  - `LIVE_GREEN = '#16A34A'` (50): a hex literal, and green is not a theme money or status token.
  - One `StandardCard` per device (195–203, 455) instead of `ListCard` + `ListItem`.
  - "Sort by" opens `OverflowMenu` from a text link with no anchor and no tick on the current choice (275–290, 365–372).
  - "Learn more" and "Sort by" are caption-size text with `hitSlop` 8 (228–232, 275–279): about 32dp tall.
  - Hand-drawn buttons (299–348) instead of `Button`.
- **Users will like / dislike:** Like: seeing an unknown phone and kicking everything out. Dislike: kicking out the family tablet too because there is no per-device button.
- **Improve / add / remove:** Per-row "Sign out". Remove "Add device" or make it a quiet text link. Put Erase behind its own confirm.
- **Priority fixes:**
  - **P1** `settings/devices.tsx:427–432` — move Erase to a second confirmation (or a typed word).
  - **P1** `settings/devices.tsx:439–495` — add a per-device Sign out (needs a server call if none exists).
  - **P1** `settings/devices.tsx:331–348` — replace the filled "Add device" with a muted line of help text.
  - **P2** `settings/devices.tsx:50` — use a theme token.
  - **P2** `settings/devices.tsx:195–203` — `ListCard` + `ListItem`.
  - **P2** `settings/devices.tsx:365–372` — anchor the menu to the trigger and tick the current sort.

### /settings/discovery — who can find you by phone or email, and who sees your contact details

- **Good:** Each control says what it does, including that turning discovery off does not remove you from groups. Radios for the two-way choice, with `accessibilityState` set (209–214). A failed save puts the switch back (88–91).
- **Bad:**
  - **A failed load shows the defaults as if they were the user's settings.** State starts at `DEFAULT_DISCOVERY` (59; all open: `data/api.ts:1989–1993`); on a load error the catch only sets a status line and `loading` goes false (70–74), so the three controls render with "findable by phone, findable by email, visible to groups". `apply` then writes all three columns (`data/api.ts:2015–2021`), so touching one switch resets the other two to open. Someone who had chosen "Nobody" can be made visible again without knowing.
  - If there is no `profile.id` the effect returns early (64) and `loading` stays true: an endless spinner.
  - Two quick toggles race: each captures `previous` (83), so a late failure on the first reverts the second.
  - "Saved" / error is a muted caption at the very bottom (158–162), no live region.
  - Uses `Card` and `SectionHeader` from `@waves/ui` (30–40), not the standard components.
  - Three taps deep.
- **Users will like / dislike:** Like: plain sentences under every switch. Dislike: nothing visible happens on toggle unless they scroll down to see "Saved".
- **Improve / add / remove:** Fold the three controls into the Privacy screen.
- **Priority fixes:**
  - **P0** `settings/discovery.tsx:63–79,110–164` — on load failure render an error + Retry and no controls; never allow a save before a successful load.
  - **P1** `settings/discovery.tsx:64` — set `loading` false (and show the error state) when there is no profile.
  - **P2** `settings/discovery.tsx:81–91` — send only the changed field, or serialise saves.
  - **P2** `settings/discovery.tsx:158–162` — toast or live region.

### /settings/dollar — which dollar a bare "$" means

- **Good:** Short list, check on the chosen row, a footnote that explains when it applies. Currency names come from the locale.
- **Bad:**
  - Hardcoded English in the screen-reader label: `', selected'` (58).
  - Uses `Card` + `ListRow` from `@waves/ui` with hand-made dividers (46–71), not `ListCard` + `ListItem`.
  - A whole hub row and screen for a setting most users (INR, GBP, AED) never need; the title "Dollar ($) means" is not a sentence.
- **Users will like / dislike:** Like: Australians and Canadians stop getting US dollars. Dislike: everyone else wonders what the row is for.
- **Improve / add / remove:** Move it under Currency in Account, and show the hub row only when the user's country or currency is a dollar one.
- **Priority fixes:**
  - **P1** `settings/dollar.tsx:58` — use `accessibilityState={{ selected: chosen }}` and drop the English suffix.
  - **P2** `profile.tsx:409–414` — show the row only for dollar regions.
  - **P2** `settings/dollar.tsx:46–71` — `ListCard` + `ListItem`.

### /settings/export — export all groups or one as JSON, CSV or PDF

- **Good:** One button. Says so when the phone has no share sheet rather than claiming "ready" (93–95). Temp file is deleted after sharing (101–108). Standard cards and rows.
- **Bad:**
  - Default format is JSON (56). A non-technical user's first export is a file they cannot open.
  - The badge under the button says "No paywall. 100% free." (254, `t.exportForm.freeBadge`), but the first line of `run` is `adGate.requireAd('export_rewarded')` (73) and Credits lists Export with a price (`settings/credits.tsx:29`). The owner's rule is that ad gates fail closed, so a Free user with no ad fill may be unable to export, including on the way to deleting the account. Data export is also a legal right in the UK/EU, so gating it behind an ad is a risk. I did not trace how often the gate fires.
  - "Ready" shows even when the user dismissed the share sheet without saving (96–109).
  - The size line is built by hand, `Math.ceil(sizeBytes / 1024) KB` (109), and counts characters, not bytes, for text.
  - Scope says "All my groups" (207). It does not say whether Personal money or company data is included; the "what is included" sheet lists only group data.
  - With no groups, the "One group" row looks tappable but does nothing (221).
  - Format tiles use `selected` but not `checked` for a radio role (164–165).
  - Stale header comment promises an import row that is not there (9); hand-drawn Export button (227–252).
- **Users will like / dislike:** Like: PDF they can print or send to a flatmate. Dislike: "JSON (lossless)" as the preselected option; "100% free" followed by an ad.
- **Improve / add / remove:** Default to PDF. Exempt export from the ad gate, or change the badge. Add "Personal money" to the scope list, or say it is not included.
- **Priority fixes:**
  - **P1** `settings/export.tsx:73` — drop the ad gate for export (or at least never fail closed here); otherwise remove the "100% free" badge at 253–255.
  - **P1** `settings/export.tsx:56` — default to `Format.Pdf`.
  - **P1** `settings/export.tsx:207–208` — say exactly what "everything" covers.
  - **P2** `settings/export.tsx:109,257–264` — say "Shared" only when the share completed, and format the size with `Intl.NumberFormat`.
  - **P2** `settings/export.tsx:221` — grey the row and say "No groups yet" when the list is empty.

### /settings/feedback — rate, pick topics, write a message

- **Good:** Raw server errors are never shown (83–87). App version and platform ride along, and the screen says so (235–237). "Sent" fills the screen with Done and Send another. Stars have plural-aware labels and a clear-on-second-tap hint (153–155).
- **Bad:**
  - Send is disabled unless there is a message (246), so a star rating or topic alone cannot be sent, although both are presented first.
  - The only required field is third, below a star card and an illustrated topic grid; Send is likely below the fold on a small phone.
  - The counter is hand-built, `${message.length}/4000` (228).
  - Section titles are `Text variant="subheading"` (134, 180) and cards are `Card` (132, 207), not `SectionHeader` / `StandardCard`.
  - Topic cards use fetched illustrations with a visible credit line (198–204): decoration in a calm screen, and a network dependency.
  - A failed send keeps the text (good) but there is no offline queue, and "Contact us" is a separate hub row.
- **Users will like / dislike:** Like: quick stars and pictures to tap. Dislike: tapping five stars and finding Send is still grey.
- **Improve / add / remove:** Put the message box first, or allow sending a rating alone.
- **Priority fixes:**
  - **P1** `settings/feedback.tsx:246` — enable Send when there is a rating, a topic or a message.
  - **P2** `settings/feedback.tsx:132–237` — move the message card above the topics.
  - **P2** `settings/feedback.tsx:134,180` — `SectionHeader`.

### /settings/import — bring a Splitwise CSV or Waves JSON into a new or existing group

- **Good:** Honest that Splitwise files do not say who paid. Mutation ids are fixed per file, so a retry is a replay, not a duplicate (192–196, 433–437). Guesses which name is "you" and says it is a guess. Tapping Import before answering "which one is you" scrolls to the question (396–402). The write runs in the background and the user goes Home to a progress banner.
- **Bad:**
  - Choosing an existing group calls `await fetchMembers(groupId)` with no catch (343). Offline, that is an unhandled rejection: the target is selected, `members` is stale or empty, and Import later fails with "could not find you", which is the wrong reason.
  - Matching a file name to an existing member is tap-to-cycle (376–393): one tap per member, in order, then back to "new person". In a ten-person group that is up to ten taps per name, and nothing on the chip says it cycles.
  - A Waves file with several groups imports one group per run (163–170); each run goes Home (601) and, for a new group, through the group-create ad gate (452). A Splitwise switcher with five groups repeats the whole flow five times.
  - The `done` state is dead: `setDone` is only ever called with `null` (237), so the result block around line 1040 never renders.
  - After importing into an existing group the user lands on Home, not on that group (601).
  - Not the standard look: `SPEC_*` palette (65, 1170), local `SoftCard` (1187), `SectionTitle` (1191), `PillButton` (1206).
  - The row is labelled "Import your data" from a key named `importSplitwise`; the hint says "Splitwise CSV or Waves JSON file".
  - Import sits three taps deep (Settings › Your data › Import), though switching from Splitwise is a first-day job.
- **Users will like / dislike:** Like: balances arrive correct to the smallest unit. Dislike: the mapping chips; doing it once per group.
- **Improve / add / remove:** Replace cycling with a small picker sheet. Offer import on the empty Home state and in new-group. Reuse the group import step machine.
- **Priority fixes:**
  - **P1** `settings/import.tsx:332–344` — catch a failed member fetch, show a line, and reset the target to New group.
  - **P1** `settings/import.tsx:376–393` — open a picker listing the members instead of cycling.
  - **P1** `settings/import.tsx:163–170` — after one group finishes, offer "Import the next group" from the same file without re-picking it.
  - **P2** `settings/import.tsx:203–209,1040` — delete the dead `done` state and its block.
  - **P2** `settings/import.tsx:601` — `router.replace('/group/<id>')` when the target was an existing group.

### /settings/invite — your referral code and link, what it has earned, and a box to enter a friend's code

- **Good:** A timeout on the load so it cannot hang (96–108). Skeleton, then an error with Retry (187–189, 334–338). Copy confirms with a live region (220–224). The progress bar has a proper value and label (285–291). Refusals are specific ("that is your own code", "already used").
- **Bad:**
  - When referrals are not live the screen still shows the headline and body promising a reward, then nothing but the hills picture (174–185, 399–406): a dead end if reached by link.
  - "Have a code?" is always shown (341–395), including to accounts that can never claim (not new, already claimed), and it is a second code-entry place beside `/settings/redeem`.
  - `Share.share` is awaited with no catch (157–163).
  - If `data.code` is empty the code row is hidden but Share still sends a link built from the empty code (156, 191).
  - Not calm: a soft shadow on the progress card (413–419), two decorative images (312, 399), a hand-drawn Share button (237–271).
  - The header comment and the hub comment still describe the reward as plan days; the reward is now credits.
- **Users will like / dislike:** Like: "3 of 10 friends joined · 150 credits earned" is clear. Dislike: typing a code and being told "not a new user" when the box could have been hidden.
- **Improve / add / remove:** Hide the code box once the account cannot claim. Return nothing but a short "not available" line when not live.
- **Priority fixes:**
  - **P1** `settings/invite.tsx:174–185` — when `!live`, show one line and a Back button instead of the reward pitch.
  - **P1** `settings/invite.tsx:341–395` — hide "Have a code?" when the server says the account cannot claim.
  - **P2** `settings/invite.tsx:156–163` — disable Share when the code is empty; catch the share error.
  - **P2** `settings/invite.tsx:413–419` — `StandardCard`, no shadow.

### /settings/language — choose the app language

- **Good:** 42 lines; all the work is in the shared `LanguageChoiceList`, so the front-door `/language` and this screen cannot drift. Standard header.
- **Bad:** Nothing in the screen file itself. Its gutter token (`spacing.xl`, 31) differs from `data`, `export` and others (`spacing.lg`); see cross-screen patterns.
- **Users will like / dislike:** Like: language is first under Preferences. Dislike: the ad banner sits just above it in the hub.
- **Improve / add / remove:** None here.
- **Priority fixes:** none.

### /settings/licenses — open-source credits

- **Good:** Uses `ListCard` + `ListItem`. Credits the artwork as its licence requires.
- **Bad:**
  - The list is incomplete and its claim is wrong. The file says every direct dependency is MIT (20–24), but `apps/mobile/package.json` has direct dependencies that are not listed, and four of them are Apache-2.0 in the installed tree: `react-native-google-mobile-ads`, `@react-native-firebase/*`, `pdfjs-dist`, `xlsx`. Also missing: `react-native-purchases`, `react-native-maps`, `react-native-webview`, `react-native-view-shot`, `react-native-pager-view`, `react-native-draggable-flatlist`, the two QR libraries, `@noble/ciphers`, `@siteed/audio-studio`, Google Sign-In, the `@formatjs` polyfills. Apache-2.0 asks for attribution.
  - `'Free with attribution'` is hardcoded English (95).
  - "Artwork" title is `Text variant="subheading"` (133), not `SectionHeader`.
  - 56 rows of non-tappable text; no link to the licence text.
- **Users will like / dislike:** Nobody reads this, but the stores and licence holders do.
- **Improve / add / remove:** Generate the list from `package.json` at build time so it cannot go stale.
- **Priority fixes:**
  - **P1** `settings/licenses.tsx:26–83` — add the missing packages with their real licences (four Apache-2.0), ideally generated.
  - **P2** `settings/licenses.tsx:95` — move the string to i18n.

---

## Top 10 across this slice

1. **P0 Discovery can silently re-open someone's privacy.** A failed load shows the open defaults, and any toggle then saves all three (`settings/discovery.tsx:59–91`).
2. **P0 Delete account can end in a broken state.** Data deleted, sign-out fails, the screen says "did not save, try again" (`settings/delete-account.tsx:74–97`).
3. **P1 Export says "100% free" and then asks for an ad**, and it is the export offered before deletion (`settings/export.tsx:73,254`).
4. **P1 Delete-account copy says nothing about Personal money, family spaces, owned companies or the Drive backup**; sole company owners get no warning.
5. **P1 The hub has duplicate and misplaced rows**: Categories and Lock twice from Personal, Categories under "Data & backup", Credits under Preferences (`profile.tsx:245–256,389–397,466–473`).
6. **P1 India is the fallback phone country** on the Account screen (`settings/account.tsx:157`).
7. **P1 Devices: no per-device sign-out, a primary "Add device" button that only shows text, and one-tap Erase** (`settings/devices.tsx:331–348,427–432`).
8. **P1 Import mapping is tap-to-cycle and runs once per group**, and an offline group pick throws (`settings/import.tsx:343,376–393`).
9. **P1 Licenses screen is incomplete and mislabels Apache-2.0 packages as "all MIT"** (`settings/licenses.tsx:20–83`).
10. **P1 Credits: no confirmation after buying a pack, and no error state for the wallet** (`settings/credits.tsx:93–104`).

## Cross-screen patterns

- **Three card systems in one settings area.** `StandardCard`/`ListCard` (data, export, archived, app-updates, licenses, credits, devices), `Card` from `@waves/ui` with hand-made dividers (blocked, dollar, connected-apps, discovery, feedback, delete-account, categories), and private `SoftCard` copies (account 930, backup 1873, import 1187). The one-card rule is not met here.
- **Gutters and top padding drift.** Side gutter is `spacing.xl` on language, dollar, blocked, connected-apps, discovery, feedback, licenses, categories and the hub; `spacing.lg` on data, archived, app-updates, export, delete-account, account, backup, import, invite; `ScenicBody` on credits and devices. Top padding is `lg`, `md`, `sm` or none depending on the screen.
- **Hand-drawn buttons** instead of `Button`: export 227, delete-account 355, invite 237, devices 299 and 331, app-updates 207, credits 150 and 167.
- **Hex literals and a private palette**: `SPEC_*` in account, backup, import; hex in backup (1867–2131), delete-account (227, 271, 373), devices (50).
- **Decorative art in calm screens**: archived 77, invite 312 and 399, app-updates 250, delete-account 445, account 450, feedback topic art.
- **Result messages as a muted caption at the bottom** with no live region: connected-apps 154, devices 353, discovery 158, credits 183. A toast would be seen and announced.
- **Promises fired with `void` and no catch**: account 196, import 343, categories 213, connected-apps 134, invite 157, app-updates 183.
- **Small touch targets**: categories drag handle 141, credits help icon 120, devices "Learn more" 228 and "Sort by" 275.
- **File-format and developer words in copy**: JSON / CSV / "lossless" (export, data, import), Channel / Runtime version (app-updates), raw OAuth scopes (connected-apps).
- **Hardcoded English**: dollar 58, backup 988, licenses 95.
- **Global-first**: the one India default found in this slice is account 157. Dates and relative times use `Intl` throughout. The Latin "DELETE" confirm word is the one place non-Latin keyboards are made to switch. (Outside this slice: `upgradeScreen.freePrice` is the literal "₹0 • Free forever" in the English strings.)
- **Sync-error rule**: no "server refused this change" text was found in these 19 screens; errors go through `friendlyError` with a screen-specific fallback.
- **OverflowMenu rule**: none of these screens has a ⋮ button. Devices uses `OverflowMenu` for a sort picker from a text link, without an anchor (365–372).

## Status (1 Dec 2026, re-checked)

21 of 37 P1s fixed, 3 owner decisions, 13 still open.

- settings/app-updates.tsx:197 Pending changes row still sits on the app-updates screen
- i18n/index.ts:14803 `backup.subtitle` still generic, does not say what is backed up
- settings/categories.tsx:150 drag grip has no hitSlop and no move up / move down accessibility actions
- settings/categories.tsx:202 PlainHeader still wrapped in extra horizontal padding
- i18n/index.ts:17293 `privacy.deleteGoesBody` still omits Personal money, family/couple spaces, owned companies and Drive backup
- settings/devices.tsx:452 no per-device Sign out (needs server function)
- settings/devices.tsx:346 "Add device" is still a filled brand button
- settings/export.tsx:73 ad gate still blocks export while the "100% free" badge shows
- settings/export.tsx:56 default format is still CSV, not PDF
- settings/export.tsx:208 "Export everything" still does not say what is covered
- settings/feedback.tsx:246 Send still needs message text; a rating or topic alone does not enable it
- settings/import.tsx:625 no "Import the next group" after a group finishes (chips hidden once done)
- settings/invite.tsx:348 "Have a code?" still shown even if the account cannot claim
