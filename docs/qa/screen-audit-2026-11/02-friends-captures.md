# Screen audit 02: Friends, settle, captures, scan, voice, receipt

Read-only audit, 2026-11-30, branch `release/1.3.4`. Paths are relative to `apps/mobile/src/app` unless they start with `components/`, `data/` or `lib/` (then `apps/mobile/src/...`).

How to read it: every finding cites file:line. Nothing here was run on a device; items marked **(verify)** are read from code and need one check on a phone before fixing. Priority tags: **P0** bug / broken / data risk, **P1** clear UX win and small, **P2** nice to have.

Standard referred to: `docs/design-standard.md` (one header via `PlainHeader`/`ScenicHeader`, `ListCard`+`ListItem`, `StandardCard`, `OverflowMenu` for every ⋮, `EmptyCard`/`EmptyStateCta`, theme tokens only, no gradients or capsule buttons on calm screens, Intl for dates and money).

---

### (tabs)/friends — everyone you have a balance with, plus add / settle / merge

- **Good:** Scenic hero with a glass balance card and hide-balance eye, as the standard asks (`(tabs)/friends.tsx:446-506`). Rows use `ListItem` with `position` in a FlashList (`:1237-1238`). Skeleton while loading (`:551-554`), a real first-run with two labelled buttons (`:1004-1050`), sort menu, direction chips, search that appears only from 8 people (`:163`, `:578`). Row accessibility label reads name, amounts, scope and status (`:1202-1204`). Inline Remind / Invite on the row (`:1297-1309`). Up to two currencies stacked with "+N more" (`:1208-1211`, `:1336-1339`).
- **Bad:**
  - A friend you are square with disappears. The list is only people with a balance: with zero rows and known people the screen says "Nobody owes you and you owe nobody" (`:555-557`, `:978-993`). There is no way to open a settled friend from this tab to add a new expense.
  - "Add by name" is not in the add menu. The menu has two rows, From contacts and Find someone (`:1614-1641`); `/friends/add-person` is reachable only from the empty state (`:1039`) or from the contacts picker's escape row (`friends/contacts.tsx:195-198`).
  - Four quick-action tiles, two of them off-topic: "Scan to join" joins a group, not a friend (`:788-793`), and "Merge" is always shown even with no duplicates (`:800-809`).
  - The add menu is a hand-built `Modal` pop-up (`:1643-1700`) instead of `OverflowMenu`.
  - Filter or search with no match shows a bare centred sentence, no "Clear filters" (`:579-589`).
  - Rows draw people with a local `VividAvatar` (`:1251`, `:1379`) though the standard says people always render through `PersonAvatar`. Hint text uses `tone="faint"` (`:1337`, `:1671`), which the standard reserves for placeholders. Title size is a literal 18 (`:427`).
  - Merge selection is entered by long press only (`:1165-1166`); nothing on screen says so.
- **Users will like / dislike:** Like: one glance shows who owes whom, with Remind right on the row, the same as Splitwise's friends list but prettier. Dislike: Splitwise keeps settled friends behind "show settled friends"; here they vanish, so "where did Priya go?" is a real question. Typing a name to add a friend, the most obvious action, is hidden.
- **Improve / add / remove:** Add a third chip "Settled" (or a "Show N settled" row at the foot). Add "Type a name" as the first row of the add menu. REMOVE the Scan tile from Friends; show the Merge tile only when `duplicateCount > 0`.
- **Priority fixes:**
  - P1 `(tabs)/friends.tsx:555-557` — list settled friends behind a "Settled" chip or a "Show settled" row instead of dropping them.
  - P1 `(tabs)/friends.tsx:1614-1641` — add a "Type a name" row that opens `/friends/add-person`.
  - P1 `(tabs)/friends.tsx:780-810` — drop the Scan tile and hide Merge when there are no duplicates.
  - P2 `(tabs)/friends.tsx:1643-1700` — replace the hand-built pop-up with `OverflowMenu` anchored to the tile.
  - P2 `(tabs)/friends.tsx:579-589` — use the standard empty card with a "Clear filters" button.
  - P2 `(tabs)/friends.tsx:1251,1337,427` — use `PersonAvatar`, `textMuted` and a typography token.

### (tabs)/me — Personal money tab root

- **Good:** Calm system as required: `PersonalTabHeader` then `PersonalToday` (`(tabs)/me.tsx:187-193`). Guests get a sign-in wall before any data is read (`:81-85`). Blank ledger shows a first run instead of a page of zeroes (`:169-182`). Recurring catch-up waits for local hydration and is idempotent (`:122-135`). Privacy line on every state (`:254`, `:195`).
- **Bad:**
  - `setupOffered` is a module-level flag (`:220-226`): after one account is offered setup, a second account signed in during the same app session never is.
  - Before hydration `blank` is false, so the dashboard renders with an empty ledger and then swaps to the first run (`:169-175`, `:184-200`). No skeleton.
  - The first run's only action is a `secondary` button inside `EmptyState` (`:242-252`); the standard asks for `EmptyStateCta` with one filled, full-width button.
  - Privacy note is `tone="faint"` micro text (`:269-270`), below the contrast rule for readable text.
  - Dead code: empty import (`:30`), a file comment describing a scenic hero that no longer exists (`:1-23`), `HERO_GLYPH` comment (`:71-72`), magic `clearance + 96` (`:190`).
- **Users will like / dislike:** Like: opens straight on today's money with a clear "only you can see this". Dislike: a brand-new user sees one grey outlined button and may not read it as the way to start (YNAB and Tricount lead with one bold "Add" action).
- **Improve / add / remove:** Make the first-run button primary. Key the setup offer by account id. REMOVE the stale header comment.
- **Priority fixes:**
  - P2 `(tabs)/me.tsx:220-226` — key the once-only flag by `ownerId` (a `Set`) so a second account is offered setup.
  - P2 `(tabs)/me.tsx:169-200` — render a skeleton until `hydrated`.
  - P2 `(tabs)/me.tsx:242-252,269-270,30` — use `EmptyStateCta` with a filled button, `textMuted` for the note, delete the empty import.

### (tabs)/captures — Review: drafts waiting to be filed

- **Good:** Empty state is honest and useful: "nothing needs you", how much was filed this week, two ways to add (`(tabs)/captures.tsx:2539-2553`). An empty tab points at the other tab with a button (`:2498-2520`). Skeleton on load (`:2485-2486`). Selection count lives in the hero, away from the destructive action (`:2364-2374`). `SegmentedTabs` with counts (`:2394-2433`). Dismiss of a typed draft asks first (`:1489-1496`).
- **Bad:**
  - Two hero icons lie about what they do. The magnifier does not search this list, it opens Bank messages (`:2203-2208`, `:2257-2261`). The filter icon opens a sheet with exactly one row, "Scan", which also opens Bank messages (`:2262-2266`, `:3050-3067`).
  - The row ⋯ opens a bottom `Sheet` of action rows (`:572`, `:722`, `:2911-2918`). The standard says every more-button opens `OverflowMenu`, never a bottom sheet. It is also drawn as ⋯ where the rest of the app uses ⋮.
  - Batch delete fires the deletes and forgets them: `void deleteCapture.mutateAsync(item.id)` in a loop with no catch, no toast and no guest guard (`:1526-1528`). The single delete next to it has all three (`:1488`, `:1498-1503`).
  - "Not an expense" on a found message removes it with no confirm and no Undo, only a toast (`:1489-1500`).
  - The row is hand-built with literal font sizes (`:299`, `:490`, `:524`, `:541`) and the empty state uses a hex gradient colour (`:906`), not `ListItem` and tokens.
  - The header is its own gradient hero (`:973`, `:2175-2180`), neither the scenic photo look nor the calm tab header.
  - One 3,073-line file; every tick re-renders through one `extraData` object (`:2037`).
- **Users will like / dislike:** Like: a single inbox of "things to file" that mostly fills itself; no competitor in `docs/competitors/research.md` offers that. Dislike: tapping search and landing on a different screen; a filter button that does not filter; losing a message with no Undo.
- **Improve / add / remove:** REMOVE the filter button and its one-row sheet; relabel the magnifier as "Bank messages" with the chat icon it already uses elsewhere (`:2090`). Move row actions into `OverflowMenu`. Add Undo to the "Not an expense" toast.
- **Priority fixes:**
  - P1 `(tabs)/captures.tsx:2203-2208,2257-2266,3050-3067` — remove the filter button and sheet; give the Bank messages button its own icon and label.
  - P1 `(tabs)/captures.tsx:572,722,2911` — open the row menu with `OverflowMenu` and a ⋮ glyph.
  - P1 `(tabs)/captures.tsx:1526-1528` — await each delete, count failures and toast them, as `dismissMany` already does (`:1576-1580`).
  - P1 `(tabs)/captures.tsx:1489-1500` — add an Undo action to the toast before the tombstone is final.
  - P2 `(tabs)/captures.tsx:299,490,524,541,906` — build the row from `ListItem` and replace the hex with a theme token.

### friends/add-person — add someone by name with an opening balance

- **Good:** One save writes group, person and expense through the offline queue (`friends/add-person.tsx:114-118`, `:197-227`). Direction is a visible choice with radio roles (`:313-346`). UPI is offered only where the device supports it (`:122-124`). Dictation on the note with the name as a hint (`:424-428`). Guest ceiling respected (`:189`).
- **Bad:**
  - The receipt card takes a photo, shows it attached, then throws it away on save. The code says so: "the bill image itself is not kept" (`:136-140`), yet the preview stays on screen (`:450-457`) and nothing tells the user. OCR fills only the note, never the amount (`:165-167`).
  - Picking from contacts keeps only the name; phone and email are dropped (`:178-181`) and the person is created from a bare string (`:204`), although `useAddGhostMember` accepts both (`data/hooks.ts:2353-2356`). The person cannot be invited or matched later without retyping.
  - Save is three chained writes with no rollback (`:197-222`). If the second or third throws, a group named after the person already exists and the screen stays open with the same ids for a retry **(verify what a retry does)**.
  - No check for an existing friend with the same name, so a second "Ravi" becomes a second group and a second person, which the Merge screen then has to clean up.
  - Seven inputs for "Ravi owes me 500": name, contacts button, amount, direction, five payment-method tiles, note with mic, receipt (`:269-461`). Payment method is preselected to cash (`:130`).
  - No currency choice: the amount is fixed to the default currency (`:120`, `:305`).
  - Own header with an icon in the title (`:237-252`); custom radio tiles instead of `SegmentedPills` (`:321-344`); `Card` not `StandardCard`. A second spinner under the Save button (`:472`). No confirmation toast on save, just `router.back()` (`:227`).
- **Users will like / dislike:** Like: an IOU with someone who does not have the app, in one screen; Splitwise needs an email or phone first. Dislike: the form is long for a two-field job, and a photographed bill that silently is not kept will feel like lost data.
- **Improve / add / remove:** REMOVE the receipt card and the payment-method row from this screen (both exist on the full expense form). Keep name, amount, direction, note. Pass the contact's phone and email through. Suggest existing friends while typing.
- **Priority fixes:**
  - P0 `friends/add-person.tsx:136-140,432-461` — remove the receipt card here, or say "photo not saved" under the preview; never show an attachment that is discarded.
  - P1 `friends/add-person.tsx:178-181,204` — keep the picked contact and call `addGhost.mutateAsync({ name, phone, email })`.
  - P1 `friends/add-person.tsx:197-222` — make a retry safe (skip steps that already succeeded) or queue the three writes as one unit.
  - P1 `friends/add-person.tsx:269-461` — cut to four fields and show existing friends with a matching name before creating a new one.
  - P2 `friends/add-person.tsx:120,305` — let the currency be changed (the capture form's `AmountHeader` + `CurrencySheet` already do this, `capture.tsx:839-845`).
  - P2 `friends/add-person.tsx:237-252,130,472` — standard header, no preselected payment method, drop the extra spinner.

### friends/contacts — pick contacts, then choose the group they join

- **Good:** Address book stays on the phone (`friends/contacts.tsx:1-23`). Both steps live in one route (`:173-243`). Already-present people are counted per group before anything is written, and a full group is dimmed with a reason rather than hidden (`:92-99`, `:316-331`). Partial failures name who did not make it (`:157`). Groups come from the local mirror (`:80`).
- **Bad:**
  - The add itself is a direct server call, `addGhostMember` (`:128`), which is `backend.rpc('waves_add_ghost_member')` (`data/api.ts:584`). The comment at `:76-79` says this screen is the one most likely to be used on a trip with no signal, and `friends/add-person` already uses the queued hook. Offline, every name comes back as "could not add".
  - On the group step the header back button leaves the whole flow (`:216`) and the picks are lost. Going back one step is the ghost button at the very bottom, "Pick different people" (`:356`).
  - There is no "New group with these people". The only route to a new group appears when there are zero groups (`:302-313`), and it drops the picks.
  - After a successful add the user is left on the contact picker with the result as a grey subtitle (`:173-190`); errors share that same grey line. No toast, no way on to the group.
  - The busy spinner is below the list (`:349`), off screen with many groups. Own header (`:215-227`), `Card` not `StandardCard` (`:282`, `:303`).
- **Users will like / dislike:** Like: tick six people, answer "which group?" once. Dislike: pressing back and losing the ticks; adding people and getting no visible "done".
- **Improve / add / remove:** Use the queued add. Make header back return to the picker. Add a first row "New group with these N people". After success, toast and go to the group.
- **Priority fixes:**
  - P1 `friends/contacts.tsx:128` — add through the offline queue (`MutationKind.MemberAddGhost`, as `data/hooks.ts:2370` does) so it works without signal.
  - P1 `friends/contacts.tsx:216` — header back calls the same handler as "Pick different people" (`:235-238`).
  - P1 `friends/contacts.tsx:173-200,302-313` — add "New group with these people" and, on success, toast and open the group.
  - P2 `friends/contacts.tsx:349,215-227` — show progress on the tapped row and use the standard header.

### friends/find — find one person by exact email or phone

- **Good:** Privacy-first by design: exact match only, one sentence for "not there" and "not findable" (`friends/find.tsx:1-18`, `:267-272`). Shows what you typed back under the result (`:293-302`). Rate-limit has its own words (`:116-118`). Input stays left-to-right in RTL (`:209-218`). Stale result is cleared when the box changes (`:193-198`).
- **Bad:**
  - Likely dead end **(verify)**: a found person opens `/friends/person/[key]` with their profile id (`:311-316`). The person page states the server returns nothing for someone you share no group with and shows "not found" with Retry (`friends/person/[key].tsx:117`, `:251-261`). So finding a stranger, the reason this screen exists, ends on an error. There is no "Add to a group" or "Add expense" on the result.
  - The phone example is hard-coded Indian, `+91 98765 43210` (`:232-233`); both examples bypass i18n.
  - The field uses the email keyboard for phone numbers too (`:204-205`).
  - `search()` never dismisses the keyboard (`:102-121`); with `keyboardShouldPersistTaps="handled"` (`:149`) a tap on the button leaves the keyboard up and the result, drawn under the button (`:265-319`), sits behind it on a small phone. The 190dp decorative art above the field (`:95`, `:157-168`) makes this worse.
  - No-match has no next step such as "Invite them" (`:267-272`). Errors are a grey card with no retry (`:274-278`).
  - Own header (`:125-139`); `Card` with a custom radius (`:177`); literal font size 18 (`:213`).
- **Users will like / dislike:** Like: clearly not a creepy people search. Dislike: typing a friend's email, seeing their face, tapping it, and getting "not found".
- **Improve / add / remove:** Make the result's action "Add to a group" (reuse the group step from `friends/contacts`). Use a region-aware example. Dismiss the keyboard on search. REMOVE the decorative art when the keyboard is open, or altogether.
- **Priority fixes:**
  - P0 `friends/find.tsx:311-316` — when `already_shared` is false, open a "which group?" step (or add-person prefilled) instead of the person page. **(verify on device first)**
  - P1 `friends/find.tsx:232-233,204-205` — take the example from the account's region via i18n; use a default keyboard so `+` and digits are easy.
  - P1 `friends/find.tsx:102-121` — call `Keyboard.dismiss()` in `search()` so the result is visible.
  - P2 `friends/find.tsx:267-278,125-139` — add "Invite them" on no-match, Retry on error, standard header.

### friends/merge — merge duplicate people

- **Good:** Uses `PlainHeader` (`friends/merge.tsx:497`), the only screen in this slice that does. Likely duplicates are suggested first (`:519-536`). Skeleton on load (`:511-512`). The danger dialog names exactly who is merged (`:416-428`). Conflicting phone / email are asked only when the picks disagree (`:746-775`). A pick that is still syncing is explained before the server can refuse it (`:664`).
- **Bad:**
  - One merge is up to four overlays in a row: "keep which" sheet (`:703`), which closes and is replaced by a danger dialog (`:432-453`), then an invite prompt sheet (`:825`), then a full-screen invite modal (`:834`). That is the opposite of "nothing jumps between steps".
  - Two unlabeled icon buttons sit beside the section label: an address-book glyph whose purpose (name the merged person from a contact) cannot be guessed, and search (`:548-577`).
  - This search field is a pill (`:580-588`); settle-up's is a rounded rectangle (`settle-up.tsx:105-116`); Bank messages uses `SearchToggle`. Three search fields in one slice.
  - Local `SectionLabel`, `Pill` and a `Card` of rows (`:617`, `:1091`, `:1110`) duplicate `SectionHeader`, `ListPill` and `ListCard`. Empty state repeats the screen title and offers no action (`:514`).
  - Merge is irreversible and there is no Undo; the warning is the only protection.
- **Users will like / dislike:** Like: the app finds the duplicates itself. Dislike: sheet, then dialog, then sheet, then page for one decision.
- **Improve / add / remove:** Put the warning sentence and the red Merge button inside the "keep which" sheet and REMOVE the separate dialog. Turn the invite prompt into a toast action ("Merged. Invite Ravi?").
- **Priority fixes:**
  - P1 `friends/merge.tsx:432-453,703,825,834` — one sheet that confirms, then a toast with an Invite action.
  - P2 `friends/merge.tsx:548-577,580-606` — give the contact button a text label and share one search field component.
  - P2 `friends/merge.tsx:514,617,1091,1110` — standard empty card with "Back to Friends", `ListCard`, `SectionHeader`.

### friends/person/[key] — one person across every group

- **Good:** Scenic hero with back and ⋮ on the photo (`friends/person/[key].tsx:152-166`); ⋮ opens `OverflowMenu` (`:406-425`). Figures come from the same source as the settle screen so the two cannot disagree (`:1-21`). Skeleton, not-found with Retry (`:249-261`). Blocked people are masked everywhere (`:181-185`). "Square overall" is worded differently from "all settled" (`:313-325`). Photo opens full screen with pinch zoom (`:430-464`).
- **Bad:**
  - The balance is not first. For someone without the app the order is: invite strip, "link to a Waves user" card, add-expense card, and only then the owes card (`:264-311`). On a 360dp phone the amount is below the fold.
  - ⋮ exists only when the person can be blocked (`:159-165`) and holds one item. A guest added by name has no menu at all: no rename, no merge, no remove.
  - Three separate one-row cards and a two-row card (`:279-301`, `:367-383`) where one grouped list would do.
  - The "on Waves" green dot is colour alone and its label sits on a non-accessible `View` (`:189-203`).
  - The "+N" groups chip looks like the tappable chips beside it but does nothing (`:231-243`).
  - With several groups only the lead currency's total is shown (`:336-350`).
- **Users will like / dislike:** Like: everything about one person in one place, with history. Dislike: having to scroll past admin rows to see "how much"; Splitwise's friend page opens on the balance and Settle up.
- **Improve / add / remove:** Move `OwesCard` to the top. Fold link / add expense / history / all groups into one `ListCard`. Give every person a ⋮ with Add expense, Settle up, Merge with…, and Block last.
- **Priority fixes:**
  - P1 `friends/person/[key].tsx:264-311` — render `OwesCard` first, admin rows after it.
  - P1 `friends/person/[key].tsx:159-165,410-423` — always show ⋮ with people actions, destructive last, `section` set.
  - P2 `friends/person/[key].tsx:189-203,231-243,279-301` — label the dot ("On Waves" text or `accessible`), make "+N" open the group picker, merge the single-row cards.

### friends/person/[key]/settle — who pays whom with one person

- **Good:** The headline amount equals the person page's by construction (`friends/person/[key]/settle.tsx:1-13`). Direction arrow is RTL-aware (`:143`). Opposite-direction currencies get separate cards (`:233-259`). Exact amounts (`:371`). Skeleton (`:161-163`).
- **Bad:**
  - This screen records nothing. It is a stop between the person page and the group's settle screen: person → "Who pays whom" → (pick a group) → group settle (`friends/person/[key].tsx:122-125`; `settle.tsx:87-92`). Three to four screens to mark one payment.
  - Three differently named things open the same destination, `settleHref(group)`: the big settle card (`:257`), every row under "View details" (`:274`), and "Full ledger" (`:93-97`, `:287`). An "or" divider separates the first two (`:261`) as if they were different choices.
  - The first card in the body is about Simplify: "Simplify off" and "Showing the actual pairwise ledger, exactly as the expenses created it." (`:165-215`). That is jargon, placed above the one action.
  - Several groups means "Settle one group at a time" (`:344`); there is no settle-all.
  - An unknown key shows the Simplify card and nothing else (`:161-292`), no not-found state.
  - Custom pressable card and `Card` instead of `StandardCard` (`:165`, `:346-357`).
- **Users will like / dislike:** Like: the arrow between two faces makes direction obvious. Dislike: Splitwise is friend → Settle up → amount → Save. Here it is two extra pages and a card about "pairwise ledgers".
- **Improve / add / remove:** With one owing group, send "Settle up" on the person page straight to that group's settle screen and skip this page. With several, keep only the per-group list. REMOVE the Simplify card, the "or" divider and the duplicate "View details" heading.
- **Priority fixes:**
  - P1 `friends/person/[key].tsx:122-125` — when exactly one group owes, open `settleHref(group)` directly.
  - P1 `friends/person/[key]/settle.tsx:242-289` — keep one list of groups; delete the "or" divider and the rows that repeat it.
  - P1 `friends/person/[key]/settle.tsx:165-215` — remove the Simplify card, or reduce it to one caption under the list.
  - P2 `friends/person/[key]/settle.tsx:161-163` — show the person page's not-found state when there is no profile and no groups.

### friends/settle-pick — choose a person to settle with

- **Good:** `ListCard` + `ListItem` with `PersonAvatar` (`friends/settle-pick.tsx:91-100`). People you owe sort first (`:41-46`). Demo people are hidden (`:40`). Blocked names are masked (`:93`).
- **Bad:**
  - A second "settle up" picker. Friends opens this one (by person); Home opens `/settle-up` (by group). Same title idea, different lists, different chips.
  - No loading state: while balances load the list is empty and the screen says "All settled" (`:36`, `:88-89`).
  - Avatars are initials only; no photo is passed (`:100`) though the Friends list shows photos.
  - Only two currencies are shown per person with no "+N more" (`:103`), unlike the Friends row.
  - Own header with a two-line title (`:51-70`); `ChipRow` where the standard asks for `SegmentedPills`; empty state is a bare title with no action (`:89`).
- **Users will like / dislike:** Like: short and obvious. Dislike: picking a person here leads to the "who pays whom" page, then a group picker, then the settle form.
- **Improve / add / remove:** Merge with `/settle-up` as one screen with a People | Groups switch, or REMOVE this route and let the Friends tile open `/settle-up`.
- **Priority fixes:**
  - P2 `friends/settle-pick.tsx:32-128` — fold into `/settle-up` behind a People | Groups segment.
  - P2 `friends/settle-pick.tsx:36,88-100` — skeleton while loading, pass the avatar URL, add "+N more".

### settle-up — choose a group to settle in

- **Good:** Totals are shown only when every group shares one currency; mixed currencies are never added (`settle-up.tsx:34-37`). A positive "all square" card (`:164-170`). Closing search clears the query so nothing stays silently filtered (`:78-82`). A narrowed-to-nothing list is told apart from an empty one (`:214`).
- **Bad:**
  - Own header with title, two-line subtitle and a custom search disc (`:60-102`).
  - With mixed currencies the summary card says only "Across N groups" (`:196-199`), no amounts at all.
  - The summary is a `StandardCard` recoloured to `brandSoft` (`:137-146`), a per-screen card style. Chips keep showing when everything is square (`:204-213`).
- **Users will like / dislike:** Like: owed and owing totals at the top, filter by direction. Dislike: nothing notable; this is the simpler of the two settle pickers.
- **Improve / add / remove:** In the mixed-currency case list one line per currency. Hide the chips when there is nothing to settle.
- **Priority fixes:**
  - P2 `settle-up.tsx:196-199` — show per-currency owed / owing lines instead of a count.
  - P2 `settle-up.tsx:60-102,204-213` — `PlainHeader` with a trailing search action; hide chips when `square`.

### link-requests — "X says you are Y in Z" confirmations

- **Good:** Reuses Home's card so the two cannot drift (`link-requests.tsx:50`). Accept / Not me with an inline result (`components/LinkRequestsCard.tsx`).
- **Bad:** Own back button and title row (`:25-45`). The empty state is one grey caption line (`components/LinkRequestsCard.tsx:42-47`), so a push notification that was already answered opens an almost blank page.
- **Users will like / dislike:** Like: a push lands directly on the question. Dislike: landing on an empty page with a single small sentence.
- **Improve / add / remove:** Standard header; standard empty card with "Back to Home".
- **Priority fixes:**
  - P2 `link-requests.tsx:25-45`, `components/LinkRequestsCard.tsx:42-47` — use `PlainHeader` and `EmptyCard` with one button.

### contact-picker — full-screen contact picker for forms

- **Good:** Thin route; the request is taken once so a stale request can never be answered (`contact-picker.tsx:41`). Permission denied shows an Open Settings button (`components/ContactPicker.tsx:478-492`).
- **Bad:** Opened with no pending request it still renders the picker for a frame before going back (`:45-47`, `:54-60`).
- **Users will like / dislike:** Like: a full-height list with search for a long address book. Dislike: nothing specific.
- **Improve / add / remove:** Return `null` when there is no request.
- **Priority fixes:**
  - P2 `contact-picker.tsx:45-60` — render nothing when `request` is null.

### capture — quick draft: amount, note, receipt, details

- **Good:** The most compact form in the slice: amount with currency, description with mic, receipt row, one dense card of facts, Save pinned above the keyboard (`capture.tsx:838-999`). Currency can be changed (`:843`, `:1041-1050`). Saved toast has an "Open" action (`:714-717`, `:782-785`). "Just me" saves to Personal with the same button (`:684-719`). A cancelled camera on the scan entry returns instead of leaving an empty form (`:597`).
- **Bad:**
  - A receipt photo that fails to upload is dropped without a word: the catch keeps the error (`:743-745`), then only the storage-full case is reported (`:778-781`); offline it shows "Saved" (`:782-786`) and the photo is gone. The comment calls this "best-effort silent" (`:771-777`).
  - On storage-full the draft is already saved, but the screen stays open showing an error (`:778-781`). Save again repeats the same failure; the only way out is ✕, which looks like abandoning.
  - Choosing a group pushes the group's add-expense form on top of this screen (`:1097`), a route change mid-flow; the capture form is still underneath on the way back **(verify it is popped after saving)**.
  - ✕ closes at once with no "discard?" even after typing (`:1348`).
  - Own header (`:1336-1357`); a spinner above the Save button as well as the disabled state (`:994-999`).
- **Users will like / dislike:** Like: amount first, save in two taps, sort it out later; faster than Splitwise's add form. Dislike: a bill photographed in a shop with no signal silently not being there later.
- **Improve / add / remove:** Tell the user when the photo did not upload and keep it for a retry. On storage-full, close with a toast instead of staying.
- **Priority fixes:**
  - P1 `capture.tsx:743-745,771-786` — on any photo failure say "Saved. The photo could not be uploaded." and close; do not report plain "Saved".
  - P2 `capture.tsx:1348,1097` — confirm before discarding typed input; `replace` rather than `push` into the group form.

### captures/messages — permission disclosure before reading SMS (Android)

- **Good:** Says what is read, where it stays and what Android will ask next, before the system dialog (`captures/messages.tsx:337-347`, `:427-429`). Gates are re-checked on open (`:253-255`). Nothing read is written to disk here (`:19-22`). Denied and blocked have their own messages (`:274-279`).
- **Bad:**
  - The illustration is hard-coded Indian sample text: "AXIS Bank", "Paid ₹2,450 at Zomato on 12 Sep", "₹2,450" (`:152-158`, `:205-206`). A user in the US or UAE sees a bank and currency that are not theirs. None of it is in i18n.
  - Gradient capsule button (`:399-424`) and hand-built pill radios (`:361-389`); the calm standard says no gradients and no capsule buttons.
  - Back chevron is labelled "close" and is not direction-aware (`:322-323`). 26sp title (`:55`).
  - "Today" and "N days ago" are UTC dates (`:46-48`), so the window is off by up to a day away from UTC.
- **Users will like / dislike:** Like: a plain promise that messages stay on the phone. Dislike: an example that is obviously from another country.
- **Improve / add / remove:** Build the sample from the account's currency and a neutral merchant, or REMOVE the amounts and draw bars.
- **Priority fixes:**
  - P1 `captures/messages.tsx:152-158,205-206` — format a sample amount with the user's currency through Intl and a neutral shop name from i18n.
  - P2 `captures/messages.tsx:399-424,361-389,322-323,46-48` — standard `Button` and `SegmentedPills`, directional back icon labelled "Back", local dates.

### captures/paste — paste bank messages to make drafts

- **Good:** Never hides what it could not use: counts for found, not payments, already added (`captures/paste.tsx:952-966`). Re-pasting is safe because ids come from the message (`:678-687`). One select-all control (`:946-950`). After adding it offers "Open Review" (`:980-981`). Empty result explains why (`:1063-1073`).
- **Bad:**
  - The Add button is the list footer (`:972-995`, `:1057`). After pasting a month it sits under every row.
  - A design of its own: hex colours for ink, muted, accent and fills (`:370`, `:455`, `:462`, `:759`, `:910`, `:488-490`), a 58dp gradient capsule (`:414-471`), a 48dp close disc and two titles, 22sp and 24sp (`:748-784`).
  - First run stacks header, hero title with art, a three-step card, optional reader button and a privacy strip around the paste box (`:780-929`). On a 360dp phone the box, the only thing to use, is below the fold.
  - Paste with an empty clipboard does nothing and says nothing (`:667-669`).
  - Disabled button is white text on `#B7BAC6` (`:427`, `:455`) while carrying the message "Nothing selected".
  - Day grouping slices the UTC timestamp (`:621`).
- **Users will like / dislike:** Like: paste five messages, get five drafts. Dislike: scrolling to the bottom to find the button; a screen that looks like a different app.
- **Improve / add / remove:** Pin the Add button above the tab bar (as `capture.tsx:979-999` does). REMOVE the hero title and art; keep the three steps only while the box is empty.
- **Priority fixes:**
  - P1 `captures/paste.tsx:972-995,1057` — move the Add button out of the list footer into a pinned bar.
  - P2 `captures/paste.tsx:370,414-471,748-784,910` — theme tokens, standard `Button`, standard header.
  - P2 `captures/paste.tsx:780-836` — drop the hero block so the paste box is on the first screen.
  - P2 `captures/paste.tsx:667-669` — toast "Nothing copied yet" when the clipboard is empty.

### captures/sms — Bank messages inbox (Android)

- **Good:** Three piles with counts: spent, received, neither (`captures/sms/index.tsx:691-703`). Total follows the selection (`:653-679`). Three different empty messages (`:774-787`). The add bar explains itself when nothing is ticked instead of greying out (`:818-823`). Same destination picker as Review (`:860-900`). Scan progress is inline (`:707-711`).
- **Bad:**
  - The ⋯ header button opens a bottom sheet (`:637-639`, `:828-832`; `components/SmsScanSheet.tsx:191`), not `OverflowMenu`.
  - No loading state: while loading the list is empty and the empty component is null (`:714`, `:762`), so the screen is blank under the header.
  - A date filter that hides everything shows "all done" (`:774-787` checks only `rows.length` and `query`); there is no "Clear filters".
  - "Set aside" has no error handling and no Undo (`:557-564`).
  - Header, total card, search, tabs and scan progress are all fixed above the list (`:619-711`) with a bar fixed below (`:805-826`); little room is left for messages on a small phone.
  - Own header; back chevron not direction-aware (`:627-629`); `tone="faint"` footer (`:749`).
- **Users will like / dislike:** Like: every card and bank debit in one list, tick and file. Dislike: a blank moment on open; filtering to an empty list and being told "all done".
- **Improve / add / remove:** Skeleton while loading. Filter-aware empty state with "Clear filters". ⋮ with `OverflowMenu`. Let the total card scroll away with the list.
- **Priority fixes:**
  - P1 `captures/sms/index.tsx:714,762` — show `InboxSkeleton` while `loading`.
  - P1 `captures/sms/index.tsx:774-787` — when `date` is not the default and nothing matches, say so and offer "Clear filters".
  - P1 `captures/sms/index.tsx:637-639,828-832` — open scan options from `OverflowMenu`.
  - P2 `captures/sms/index.tsx:557-564,627-629` — try/catch plus an Undo toast on set-aside; directional back icon.

### captures/sms/[key] — one bank message

- **Good:** Shows the bank's own words with the amount, shop and date highlighted (`captures/sms/[key].tsx:682`). Screenshots blocked (`:105`). Quick category picks before filing (`:548`). One filled action, "Create expense". Set-aside can be undone from here (`bringBack`).
- **Bad:**
  - "Copy text" does not copy the text. It copies shop · amount · date (`:271-276`, button at `:434-437`).
  - Delete appears twice under two names: the red bin in the header (`:321`) and the row "Ignore this message" (`:477`); both run `forget()`. After deleting, the toast shows the action label "Delete from Waves" (`:159`), not that it was done.
  - If the message is missing, or still loading, the screen is a header over nothing (`:170-187`).
  - Three choices where two are hard to tell apart: "Set aside" and "Ignore this message".
  - A shop is drawn with `PersonAvatar` (`:338`). "Date guessed" and "Hard to read" are red badges (`:373`, `:376`), though the standard keeps red for money states.
  - The amount cannot be corrected here before creating the expense.
- **Users will like / dislike:** Like: seeing why the app thinks a message is a spend. Dislike: copying and pasting something other than what was shown.
- **Improve / add / remove:** REMOVE the header bin (keep the labelled row) or the row (keep the bin), not both. Rename the button "Copy summary" or copy the body. Add a not-found state.
- **Priority fixes:**
  - P1 `captures/sms/[key].tsx:271-276,434` — copy `row.body`, or rename the button to match what is copied.
  - P1 `captures/sms/[key].tsx:321,477,159` — keep one delete control and toast a past-tense "Deleted".
  - P1 `captures/sms/[key].tsx:170-187` — show a loading skeleton, then an empty card with "Back to Bank messages".
  - P2 `captures/sms/[key].tsx:338,373,376` — icon tile for shops; neutral badge tone for doubts.

### captures/statement — import a bank statement (Pro; free preview)

- **Good:** PDF password is used once on the phone and cleared (`captures/statement.tsx:379-396`). Screenshots blocked (`:151`). Duplicates are detected against the ledger and open drafts (`:213-220`). Ambiguous day/month order is asked, with a one-tap "read as the other order" (`:840-855`). Size, page and row limits each have their own message (`:428-431`, `:472-481`). Nothing is posted; rows become drafts (`:1-6`).
- **Bad:**
  - Bug: the free preview rows are drawn with `currency="INR"` (`:762`) while the heading above them uses the file's currency (`:744`). A US or UK user sees their statement in rupees.
  - The "Add N" button is the list footer (`:916-925`) under up to hundreds of rows. An error is rendered twice, in the header and the footer (`:684`, `:918`).
  - PDFs take the currency from the account's region (`:339-345`) and nothing lets the user change it; a USD account imported by a UK user becomes GBP. PDFs are also never treated as date-ambiguous (`:342`), so the order switch never appears for them (known deferred item).
  - The working and saving stages have no header and no way to cancel (`:657-666`); the password stage also loses the header (`:603-655`). The screen changes shape between steps.
  - Review rows show the raw ISO date (`:903`), not a local format. "Today" is a UTC date (`:179`).
  - Hitting a Pro wall both sets a red error and pushes the paywall (`:252`, `:283`, `:370`, `:513-514`); coming back, the red error is still there.
  - Copy: "The reader declined to read that file." (`errRefused`, `:124-125`) gives no next step.
  - Own header (`:668-686`); rows are bare `Pressable`s, not `ListItem` (`:884-913`); `Card` not `StandardCard`.
- **Users will like / dislike:** Like: no competitor in the research file reads a PDF statement into drafts. Dislike: wrong currency symbol in the very preview meant to sell Pro; scrolling to the end to import.
- **Improve / add / remove:** Fix the preview currency. Pin "Add N" as a bottom bar. Add a currency `PillButton` in the review header. Keep one header with ✕ on every stage.
- **Priority fixes:**
  - P0 `captures/statement.tsx:762` — pass `stage.currency` instead of `"INR"`.
  - P1 `captures/statement.tsx:916-925,684,918` — pinned Add bar; show the error once.
  - P1 `captures/statement.tsx:339-345,219-221` — currency picker in review; re-plan on change.
  - P1 `captures/statement.tsx:603-666` — render `header` on every stage with a Cancel that calls `reset()` / `pdf.cancel()`.
  - P2 `captures/statement.tsx:903,179,124-125,252` — Intl date, local "today", actionable copy, no error banner when the paywall is shown.

### scan — scan an invite QR or paste a link

- **Good:** Three ways in: camera, paste, photo (`scan.tsx:131-136`; `components/ScannerCamera.tsx:221-223`). Clipboard is offered only when it holds a Waves link (`:78-91`). Double-navigation guard (`:61-67`). Permission refused offers Open Settings (`components/ScannerCamera.tsx:366-392`). A fresh paste sheet each time (`:93-101`).
- **Bad:** The no-camera fallback draws its own header (`:145-153`) and repeats the same title twice (`:150`, `:160`). Nothing else of note.
- **Users will like / dislike:** Like: a link received in a chat on the same phone can be pasted, which a QR-only scanner cannot do. Dislike: nothing specific.
- **Improve / add / remove:** Standard header on the fallback.
- **Priority fixes:**
  - P2 `scan.tsx:145-161` — `PlainHeader`, and drop the duplicate title in the empty state.

### voice — speak (or type) an expense, question or command

- **Good:** One screen for the whole flow; phases change in place (`voice.tsx:3207-3452`). Type-instead is always one tap away (`:3101-3112`). Auto-save shows an Undo until the write starts (`:3421-3451`). A single-step progress strip (`:3117-3120`). Hold-to-talk hint is RTL-aware (`:3579`). When the agent quota runs out it falls back to the local parser and says so (`:1559-1569`, `:3140-3144`).
- **Bad:**
  - Bug: `today()` is the UTC date (`:316-318`) and is the default expense date on save (`:1772`, `:2123`, `:3318`). In India before 05:30 a spoken expense is filed on yesterday; in the US in the evening, on tomorrow. `capture.tsx:131-147` already does this correctly with the local date.
  - An ad banner is planned on the listening screen (`:3061-3066`, `:3592-3596`). Voice capture is a core flow, and the product rule is no ads in core flows; a banner under a live microphone also invites mis-taps. Owner decision needed.
  - The upgrade link is a bare line of text (`:3133-3137`), well under the 40dp target.
  - 3,876 lines, 49 `useState` and 11 effects in one component (`:466`): every transcript tick re-renders all of it.
  - A local `IconButton` shadows the shared one (`:439-463`) with no hit slop.
- **Users will like / dislike:** Like: "paid 500 for dinner with Ravi" and it is done; no competitor in the research file has this free. Dislike: an expense dated yesterday; an ad next to the mic.
- **Improve / add / remove:** Local-date helper shared with capture. REMOVE the banner from the listening stage (keep it, if at all, on the saved stage).
- **Priority fixes:**
  - P0 `voice.tsx:316-318` — return the local calendar date (reuse `todayIso` from `capture.tsx:131`).
  - P1 `voice.tsx:3061-3066,3592-3596` — do not plan an ad while listening or reviewing.
  - P1 `voice.tsx:3133-3137` — make the upgrade link a `Button` (ghost, small) with a 40dp target.
  - P2 `voice.tsx:466,439-463` — split review / answer / agent into child components with their own state; use the shared `IconButton`.

### receipt/[id] — full-screen receipt viewer

- **Good:** Dark immersive viewer with pinch and double-tap zoom (`receipt/[id].tsx:93-94`). Retry on failure (`:109-110`). Save failure is a toast, not a blocking dialog (`:83-86`). Any group member can open it (`:19-22`).
- **Bad:**
  - The empty / error state is probably unreadable in light theme **(verify)**: the page is hard-coded black (`:90`) and `EmptyState` draws its title in the theme's text colour (`packages/ui/src/components/ListRow.tsx:118`, heading with no tone), which is near-black in light mode.
  - "Never kept", "removed" and "could not load" share one message, "load error" (`:57`, `:71`, `:109`), with a Retry that cannot help in the first two cases.
  - A successful save says nothing (`:86` reports only errors). No Share button. Hex literals (`:90`, `:97`).
- **Users will like / dislike:** Like: looks like the Photos viewer. Dislike: tapping download and getting no sign it worked.
- **Improve / add / remove:** Force light text on the empty state. Toast "Saved to Photos". Add Share.
- **Priority fixes:**
  - P0 `receipt/[id].tsx:90,109` — render the empty state with white text on the black page (or use the themed background for non-image states). **(verify on device first)**
  - P2 `receipt/[id].tsx:57,71,86` — separate "No receipt saved" from "Could not load"; toast on a successful save.

---

## Top 10 across this slice

1. **Voice files expenses on the wrong day.** `voice.tsx:316-318` uses the UTC date as the default expense date. P0.
2. **Statement preview shows rupees to everyone.** `captures/statement.tsx:762` hard-codes `INR`. P0.
3. **Find someone ends on "not found".** `friends/find.tsx:311-316` opens a page that, by its own comment, shows nothing for people you share no group with (`friends/person/[key].tsx:251-261`). P0, verify.
4. **Add person shows a receipt it then discards.** `friends/add-person.tsx:136-140,432-461`. P0.
5. **Settling with a friend takes three to four screens.** Person → "Who pays whom" → group picker → group settle (`friends/person/[key].tsx:122-125`, `friends/person/[key]/settle.tsx:87-92`), with three rows that all open the same place. P1.
6. **Settled friends vanish from Friends, and "add by name" is not in the add menu.** `(tabs)/friends.tsx:555-557,1614-1641`. P1.
7. **Review's header icons mislead.** Search opens another screen; filter opens a one-row sheet (`(tabs)/captures.tsx:2203-2266,3050-3067`). P1.
8. **Add from contacts needs signal and loses picks on back.** `friends/contacts.tsx:128,216`. P1.
9. **Long lists hide their only button at the bottom.** `captures/statement.tsx:916-925`, `captures/paste.tsx:972-995`. P1.
10. **Silent or wrong feedback on destructive and save actions.** Batch delete with no error handling (`(tabs)/captures.tsx:1526-1528`), "Not an expense" with no Undo (`:1489-1500`), receipt photo dropped silently (`capture.tsx:743-786`), "Copy text" copying something else (`captures/sms/[key].tsx:271-276`). P1.

## Cross-screen patterns

- **Hand-drawn headers almost everywhere.** Only `friends/merge.tsx:497` uses `PlainHeader`. Own back-row headers: `friends/add-person.tsx:237`, `friends/contacts.tsx:215`, `friends/find.tsx:125`, `friends/settle-pick.tsx:51`, `settle-up.tsx:60`, `link-requests.tsx:25`, `capture.tsx:1336`, `captures/messages.tsx:321`, `captures/paste.tsx:746`, `captures/sms/index.tsx:619`, `captures/sms/[key].tsx:302`, `captures/statement.tsx:668`, `scan.tsx:145`. Sizes, paddings and close-versus-back differ on each. One migration to `PlainHeader` fixes thirteen screens.
- **More-menus as bottom sheets.** `(tabs)/captures.tsx:2911`, `captures/sms/index.tsx:828`, and a hand-built pop-up at `(tabs)/friends.tsx:1643`. The standard says `OverflowMenu` only.
- **UTC "today".** `new Date().toISOString().slice(0, 10)` in `voice.tsx:317`, `captures/statement.tsx:179`, `captures/messages.tsx:46-48`, and UTC day slicing in `captures/paste.tsx:621`. `capture.tsx:131-147` has the correct local helper; share it.
- **India-only leftovers.** `captures/statement.tsx:762` (`INR`), `captures/messages.tsx:152-206` (Axis, ₹, Zomato), `friends/find.tsx:233` (`+91`). The rest of the slice formats money and dates through locale correctly.
- **Primary button at the end of a long list.** Statement review and Paste. Capture pins its Save bar; copy that.
- **`Card` from `@waves/ui` instead of `StandardCard`, and custom rows instead of `ListItem`.** `friends/add-person.tsx`, `friends/contacts.tsx:282`, `friends/find.tsx:177`, `friends/person/[key].tsx:316`, `friends/person/[key]/settle.tsx:165`, `captures/statement.tsx:700,884`, `captures/paste.tsx:807`, `captures/sms/[key].tsx`.
- **Three search fields.** `settle-up.tsx:105-134`, `friends/merge.tsx:580-606`, `SearchToggle` in `captures/sms/index.tsx:683`, plus `FriendsSearch` at `(tabs)/friends.tsx:910`.
- **Empty and loading states that are missing or bare.** Blank while loading: `captures/sms/index.tsx:714`, `captures/sms/[key].tsx:170`, `friends/settle-pick.tsx:88`. Bare text or title-only empties: `(tabs)/friends.tsx:579`, `friends/merge.tsx:514`, `components/LinkRequestsCard.tsx:42`. No "Clear filters" anywhere in the slice.
- **Destructive actions without Undo, and async handlers without a catch.** `(tabs)/captures.tsx:1500,1527`, `captures/sms/index.tsx:557-564`, `captures/sms/[key].tsx:135-139`.
- **Two ways to do one thing.** Two settle pickers (`settle-up`, `friends/settle-pick`); two delete controls on a bank message; three routes into Bank messages from the Review hero; receipt capture on both `capture` and `friends/add-person`.
- **Flows that leave their screen mid-way.** Settle with a person (three routes), merge (four overlays), capture → group add-expense (`capture.tsx:1097`), statement → paywall (`captures/statement.tsx:252,283,370,514`).
- **`tone="faint"` for real information.** `(tabs)/friends.tsx:1337,1671`, `(tabs)/me.tsx:270`, `captures/sms/index.tsx:749`. The standard keeps faint for placeholders and disabled text.
- **Very large screen files.** `voice.tsx` 3,876 lines, `(tabs)/captures.tsx` 3,073, `(tabs)/friends.tsx` 1,704. State for every phase lives in one component, so any change re-renders all of it.

## Status (1 Dec 2026, re-checked)

23 of 35 P1s fixed, 1 owner decisions, 11 still open.

- `apps/mobile/src/app/(tabs)/friends.tsx:806` Scan tile still shown and Merge tile always present (only its badge hides at 0).
- `apps/mobile/src/app/(tabs)/captures.tsx:1462` "Not an expense" toast has no Undo action.
- `apps/mobile/src/app/friends/add-person.tsx:194` three writes (group, ghost, expense) still not retry-safe as one unit.
- `apps/mobile/src/app/friends/add-person.tsx:268` form not cut down and no existing-friend name match before creating.
- `apps/mobile/src/app/friends/contacts.tsx:128` add still calls `addGhostMember` directly, not the offline queue.
- `apps/mobile/src/app/friends/contacts.tsx:216` header back still `router.back()`, not the "Pick different people" handler.
- `apps/mobile/src/app/friends/contacts.tsx:310` no "New group with these people"; New group only shown when there are no groups, with no toast or open-group.
- `apps/mobile/src/app/friends/find.tsx:204` email keyboard and `name@example.com` example not region-based.
- `apps/mobile/src/app/friends/find.tsx:102` `search()` does not call `Keyboard.dismiss()`.
- `apps/mobile/src/app/friends/merge.tsx:772` still confirm sheet then separate invite sheet, not one sheet plus an Invite toast.
- `apps/mobile/src/app/captures/sms/[key].tsx:181` missing row shows a bare header, no skeleton or empty card with "Back to Bank messages".
