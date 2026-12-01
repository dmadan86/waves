# Screen audit 03: groups (non-company)

Date: 2026-11-30. Branch: `release/1.3.4`. Read-only audit; no code was changed.

Scope: `new-group`, `clone-group`, `add-from-another-group` and the 28 non-company screens under `group/[id]/`. Paths are relative to `apps/mobile/src/app` unless a folder is given.

Method: every screen file was read together with the main components it renders, against `docs/design-standard.md` and `docs/competitors/research.md`. Nothing was run on a device, so layout claims (360dp fit, keyboard cover) come from the code. Items marked "unverified" were not traced to the end. The three P0 items were re-checked in the source by a second read.

Totals: **3 P0, 106 P1, 54 P2.**

### /new-group — Create a group (name, icon, people, kind, optional currency/dates/budget/rates), also the clone and assign-capture target

- **Good:** Nothing is written until Create; everything is queued in one ordered burst after the group exists (`new-group.tsx:576-791`), so backing out leaves no half group. Blank name is allowed (`:585`). Kind and emoji are guessed from the name (`:523-528`). People can come from typed names, spoken lists ("Anu, Ravi and Priya", `:807-820`), contacts, or one-tap Suggested faces from other groups (`:1171-1246`). Currency defaults from the account, not India (`:173-176`, `:364`). A pinned trip rate is dropped if the group currency changes under it (`:399-402`). Pinned Create button with spinner and error callout (`:1682-1704`). Most rows are disc `DetailRow`s as the standard says (`:1336-1650`).
- **Bad:**
  - Not the standard it claims to be the reference for: own hand-drawn header (`:1786-1835`, listed as legacy in `test/uiStandardGuard.test.ts:110`), photo/scenic hero behind a calm form (`:916-926`), `FormCard` with 22pt radius and a soft shadow (`:1758-1779`) where the standard says 12dp, 14dp, no shadow (design-standard.md "Forms and cards"). The doc and the code disagree.
  - Not on the standard button: Create is a capsule gradient with an arrow and divider (`:1975-2004`, radius 25, rgba literal at `:2000`); TypeTile, AddContactsButton and the name box use `radius.xxl`/pill (`:1861`, `:2136`, `:1624`). Standard: no gradients, no capsules, 10dp buttons.
  - Off-palette colours: `SPEC_ACCENT #0A66C2` (`lib/specPalette.ts:6`) replaces the brand indigo for links, tiles and the Create wash (`:1714`, `:1308`), so this screen is blue while the app is indigo.
  - Dead Company code still ships: Company is never selectable (`:231-236`, `NEW_GROUP_TILES`) and redirects away (`:207-209`, `:489-492`), yet daily-rate and logo rows, upload, and settings mutation remain (`:601-622`, `:1411-1462`, `:408-412`). `SuggestedPersonButton` `more` branch is unused (`:2018`, `:2055`).
  - Cloning a "Share it" group silently creates a Split group: `ledgerMode` is never seeded from the source (`:498-516`) and the question is skipped when cloning (`:1697`). Source `ledger_mode` not checked, hence unverified.
  - Hardcoded English / emoji: "🏢" prefix (`:1312`), "✓" as logo value (`:1444`), fallback zone `'Asia/Kolkata'` (`:128`, India default for an unknown zone), `' ' + optional` composed by string concat (`:1281`).
  - A keyboard pops up immediately (`autoFocus`, `:1005`) over a long form; Create sits under it until it is dismissed (`automaticallyAdjustKeyboardInsets` helps only the scroll, `:913`).
  - Two paths to "type a person": the search box doubles as add box, and the Add friends title is a hidden toggle for the note (`:1091-1097`); the ⓘ is not drawn, so most users never find the "placeholder until they join" explanation.
  - Tap targets: "Add contacts" 30dp (`:2134`), "Add" and "See all" text with hitSlop 8 only (`:1151-1205`); Create button is 48dp but chips are 36/38dp (`:1566`, `:1912`).
  - Re-render cost: every keystroke in name/description re-renders the whole 2k-line screen including `suggestions` filter map and all rows (`:339-354`); not memoised sub-cards.
  - If any queued follow-up throws after the group is created (`:630-706`, not in a try like the rates at `:741-752`), `error` shows and Create stays enabled, so a second tap makes a duplicate group. `enqueue` is a local write so rare; unverified.
- **Users will like / dislike:** Like: type a name and get the right icon and kind; faces from other groups; voice names; nothing required. Dislike: a scenic photo and a pile of cards before they reach Create on a small phone; five kind tiles plus "optional" labels plus a Trip default they did not pick (`:524`, lit tile `:1290`); ledger question for Home/Couple/Other adds a second screen (`:849-904`, `:1697`). Splitwise and Tricount ask for a name and a type, then go in; Settle Up asks name and currency only.
- **Improve / add / remove:** Move to `PlainHeader`, `StandardCard`, brand indigo and the standard Button, then update design-standard.md so one thing is the reference. Remove the Company branches (`:408-412`, `:601-622`, `:1411-1462`). Drop the hero photo. Fold the "Share it" question into the type tile for Couple/Home (default and one switch under it) so there is no extra screen. Seed `ledgerMode` on clone. Do not autofocus.
- **Priority fixes:**
  - P0 none confirmed.
  - P1 `new-group.tsx:498-516` seed `ledgerMode` from the source group when cloning (unverified that source column exists on `GroupRow`).
  - P1 `new-group.tsx:1786-1835,1758-1779,1975-2004` replace hand-drawn header, 22pt shadowed card and gradient capsule with PlainHeader, StandardCard and Button (standard, and removes legacy entry at `uiStandardGuard.test.ts:110`).
  - P1 `new-group.tsx:1005` remove `autoFocus` so the form and Create are visible first.
  - P1 `new-group.tsx:1411-1462,601-622,408-412,2018` delete unreachable Company and `more` code.
  - P1 `new-group.tsx:630-706` wrap post-create writes in try/catch and still navigate to the new group (as the rates loop at `:741` does), unverified.
  - P2 `new-group.tsx:128` fall back to a neutral zone, not `Asia/Kolkata`.
  - P2 `new-group.tsx:1312,1444` move "🏢" and "✓" into i18n or an icon.
  - P2 `new-group.tsx:2134` raise "Add contacts" to 40dp.

### /clone-group — Pick an existing group to start a new one from

- **Good:** One question only ("which one"), favourites first (`clone-group.tsx:49-51`), row shows emoji avatar, name and member count (`:101-113`), whole row is one tap with a clear accessibility label (`:90`), star toggle has labels and `selected` state (`:117-123`), empty text exists (`:77-80`).
- **Bad:**
  - Hand-drawn header with a bare close X and centred title (`:55-63`) instead of `PlainHeader`; hand-drawn rows with no `ListCard`/`ListItem` (`:82-143`), against the one-list rule.
  - Company groups are listed (uses `useGroups`, `:41`) but choosing one bounces to `/new-company` (`new-group.tsx:489-492`): a dead end that looks like a bug. Demo group is included too (`data/hooks.ts:250-253`).
  - Uses `router.replace` into `/new-group?from=` (`:91`) while the caller used `push` (`new-group.tsx:1660`): the stack becomes blank form, then clone form, so Back goes to the empty form the user left on purpose.
  - Bare `Avatar` is used for a group mark, allowed (`:101`), but `paddingHorizontal: xl` (20) breaks the 16 gutter (`:55`, `:67`); empty state is a bare grey line, not `EmptyCard` (`:77-80`); no loading state, an unhydrated mirror shows "nothing to clone".
  - Group name only; nothing says what is copied (people, dates, budget) until the next screen, and no member names shown to tell two "Goa trip" apart (`:111-113`).
  - Star control: `padding xs` + `hitSlop 10` around a 20dp icon, nested Pressable in a Pressable (`:115-135`) so a missed tap opens the clone.
- **Users will like / dislike:** Like: the monthly "flat rent" group is two taps away. Dislike: stars are an unexplained extra on a pick list; picking a company group looks broken. Splitwise has no clone at all, so this is a plus if it stays this light.
- **Improve / add / remove:** Use `PlainHeader` + `ListCard`/`ListItem` with the star as the trailing control; filter out company and demo groups; show first names under the group name; use `router.push` or make new-group `replace` cleanly. Remove the star if favourites are not shown elsewhere.
- **Priority fixes:**
  - P0 none.
  - P1 `clone-group.tsx:41,82` filter out company-type and demo groups so no tap ends in a redirect.
  - P1 `clone-group.tsx:55-63,82-143` switch to `PlainHeader` and `ListCard`/`ListItem`.
  - P1 `clone-group.tsx:91` use `push` (or replace the new-group caller) so Back does not land on an empty form.
  - P2 `clone-group.tsx:77-80` use `EmptyCard` with a "Create a group" button.
  - P2 `clone-group.tsx:111-113` show up to three member first names as the subtitle.

### /add-from-another-group — Tick people from your other groups to add to this group

- **Good:** Result goes back through a bridge and the caller's own add loop, so this screen only picks (`add-from-another-group.tsx:154-158`); duplicates collapse before sending (`:73-82`); people already in the group are shown locked and spoken as such (`:279-289`); FlashList with `extraData` including theme so recycled rows follow dark/light (`:144`); row labels include the source group for screen readers (`:287-289`); disabled primary shows "nobody picked yet" and a count when picked (`:230-239`); empty state exists (`:184-193`).
- **Bad:**
  - Own header and own rows, not `PlainHeader`/`ListCard`/`ListItem` (`:170-182`, `:291-325`); hand-drawn white box with `radius.md` instead of `StandardCard` (`:195-202`); row separators as a hand-made `View` with magic inset (`:276`, `:323`); fixed 64/38 row heights (`:64-65`).
  - No search: with many groups the list is every person under every group, so the same person appears once per group (until `dedupe` on send, `:73-82`), and the user ticks them twice (`:133`, `:139-152`). `new-group.tsx:339-354` already has a search filter for the same data.
  - Back with picks loses them silently (no confirm), `router.back()` on close (`:171`).
  - If the request is missing (opened by deep link or restart) the screen renders then immediately goes back (`:96-98`): a flash of an empty screen.
  - Footnote "only picked are sent" is a 12sp micro line above the button (`:226-228`), easy to miss and adds height; `micro` muted headings for the group names (`:258`) look like disabled text, against the 13sp/600 caption rule.
  - Duplicates display: a person with no email/phone has an empty subtitle (`:281`) so two "Priya" in different groups look identical.
  - Checkbox is `ellipse-outline` in `theme.color.border` (`:318-320`), low-contrast for unselected.
- **Users will like / dislike:** Like: re-adding the usual crowd in one pass. Dislike: long unsearchable list, same name repeated. Splitwise lists "Friends" in one flat alphabetical list with search, which is quicker.
- **Improve / add / remove:** Add a search field and a flat de-duplicated people list (group names as the subtitle), reuse `ListCard`/`ListItem`, add "Select all" per group heading. Remove the micro footnote (the button count already says what is sent).
- **Priority fixes:**
  - P0 none.
  - P1 `add-from-another-group.tsx:101-137` de-duplicate people across groups in the list itself (not only on send) so nobody appears twice.
  - P1 `add-from-another-group.tsx:203` add a search box above the list (copy the filter at `new-group.tsx:339-354`).
  - P1 `add-from-another-group.tsx:170-182,195-202,291-325` move to `PlainHeader`, `StandardCard` and `ListItem`.
  - P2 `add-from-another-group.tsx:96-98` render nothing (return null) while redirecting.
  - P2 `add-from-another-group.tsx:318-320` use `textMuted` for the empty circle.

### /group/[id] — the group: my balance, the expense feed, balances and settle-up, timeline, map

Read with `components/GroupHero.tsx`, `components/household/HouseholdTabHeader.tsx` and the list header cards.

- **Good:**
  - Each expense row ends in what the bill did to _my_ balance ("you lent / you borrowed" pill plus a signed amount), not the bill total (`index.tsx:497-543`, `:615-636`). Splitwise does the same; Tricount does not.
  - The feed is one virtualised list with memoised rows and formatters built once per locale (`:425`, `:876-897`), a windowed first paint on tab switch (`:1146-1149`) and a skeleton while loading (`:1155-1157`). A missing group has its own screen (`:1159-1161`).
  - The empty state carries the way out: Add expense, then Invite when you are alone or Import otherwise (`:2220-2243`). A filter with no hits says so (`:2216-2219`).
  - Screen-reader work is thorough: every row speaks its amount and direction (`:557-570`, `:1437-1459`), and Remind is a custom action on the row (`:1583-1591`).
  - The ⋮ is the standard `OverflowMenu` with sections (`:1226-1314`, `:1891`). "N new" pill jumps to unseen bills (`:2247-2277`).
- **Bad:**
  - India-only copy on every Balances row: a joined member with no payment handle shows `t.misc.noUpiYet`, which is "no UPI ID yet" in English (`index.tsx:1496`, `:1503`; string at `i18n/index.ts:15750`). A US or UK user reads this under every name.
  - India defaults in code: currency falls back to `'INR'` (`:800`, `:815`) and the event day to `'Asia/Kolkata'` (`:1919`). The design standard says an unknown value gets a neutral default.
  - A "they paid you" claim is hidden in a trip or friends group: it is the second slide of the hero, reached only by a sideways swipe, with two 6dp dots and a 9dp red dot on the bell as the only hints (`GroupHero.tsx:375`, `:516-618`, `:658-673`, `:341-355`). A household group shows the same claim as a visible card (`index.tsx:2311-2331`). Unconfirmed claims auto-confirm after 7 days (`GroupHero.tsx:73`), so a missed slide becomes an accepted payment.
  - The classic ⋮ has no Members, Import or Export (`index.tsx:1226-1314`), although the standard's menu order names all three. The household header menu has them (`HouseholdTabHeader.tsx:53-60`). In a trip group, Import is reachable only while the list is empty (`:2236-2240`) or through Settings.
  - Balances tab says the same thing three ways: the payments card at the top (`:2199-2203`), "Everyone's balance" rows (`:1609-1653`), and a "Who pays whom" button that leaves for `/simplify` (`:1625-1648`). Both the first and the third answer "who pays whom".
  - Tapping a person on Balances leaves the group for the cross-group person page (`:1592-1598`), not this group's member page. The back stack and the numbers change (all groups, not this one).
  - Balances rows are hand-drawn, not `ListCard` + `ListItem`: own card shell (`BalanceCard`, `:643-671`), own row padding and 36dp avatar (`:1462-1480`), raw `borderRadius: 16` on a 32dp expand button with no `hitSlop` (`:1692-1710`). The feed rows right above use the standard. In the family lens a lone person never gets `isLast`, so the card's bottom corners stay square (`:1076` passes `count` 0).
  - Hex literals and a hand-made pill: `#052E16` and `borderRadius: 999` on the "N new" pill (`:2268-2273`); `rgba` and `#000` in the hero (`GroupHero.tsx:255`, `:287`, `:452`, `:578`). "Who pays whom" is a 36dp capsule (`index.tsx:1632-1636`), under the 40dp target.
  - Up to ten different cards can stack above the first expense (`:2014-2203`): departed banner, import banner, demo banner, household month, voice strip, sync banner, drafts, trip nudge, shared receipts, my pending payments. Standard rule 2 asks for one "Needs you" card.
  - The trip nudge "Add dates" opens the whole Settings screen (`:2117`), not the dates field. Plan is hidden (`PLAN_HIDDEN`, `:200`), and the comment at `:192-195` says that also hides the only place a trip budget can be set or read after create.
  - The ⋮ "Settle up" pushes `/group/[id]/settle` (`:1247`), a route that only redirects back to this screen's Balances tab; it should call `setTab` directly.
  - Small code faults: month headings always show the year because the same formatter is passed twice (`:1350`, against the doc at `:338`); the year test mixes UTC and local (`:525`); the deleted-row branches are dead because deleted rows are filtered out first (`:575`, `:607` vs `:906-909`); an unexplained 36dp of bottom padding (`:685`).
- **Users will like / dislike:** Like: one glance says "you owe" or "you are owed"; each bill shows their own stake; search by text or amount; filter by month and by who paid; works offline. Dislike: five tabs on an event group that scroll sideways (`:1826`); "no UPI ID yet" outside India; payment claims they never saw; ads between expenses on Free (`:1335-1338`) where Tricount has none; a Balances tab that needs reading twice.
- **Improve / add / remove:**
  - Replace "no UPI ID yet" with nothing at all (an empty sub-line) for joined members; keep "Not on Waves yet" for guests. The handle belongs on the settle sheet.
  - Show a pending claim as a visible row under the balance (the household card already exists), and keep the swipe slide out.
  - REMOVE the "Who pays whom" button from Balances when the payments card is showing, or fold `/simplify` into that card as "See full plan".
  - REMOVE the trip nudge card's route jump: open the dates picker in place.
  - Add Members, Import and Export to the classic ⋮ so both group kinds share one menu.
  - Move Balances rows to `ListItem` and delete `BalanceCard`.
- **Priority fixes:**
  - P0 none found.
  - P1 `index.tsx:1496,1503` stop printing "no UPI ID yet" under every member; show no sub-line, or a region-neutral "No payment details yet".
  - P1 `GroupHero.tsx:375,516-618` show an incoming payment claim on the first slide (or as the household card at `index.tsx:2311`) so it cannot auto-confirm unseen.
  - P1 `index.tsx:1226-1314` add Members, Import and Export rows to the classic ⋮, matching `HouseholdTabHeader.tsx:53-60`.
  - P1 `index.tsx:1625-1648` drop the "Who pays whom" capsule when `SettlePayments` already lists the transfers.
  - P1 `index.tsx:800,815,1919` replace the `'INR'` and `'Asia/Kolkata'` fallbacks with `fallbackCurrency()` and the device zone.
  - P1 `index.tsx:1247` make ⋮ "Settle up" call `setTab(Tab.Balances)` instead of pushing a redirect route.
  - P2 `index.tsx:643-671,1462-1480` render Balances rows with `ListItem` and remove `BalanceCard`; fixes the square corners at `:1076` too.
  - P2 `index.tsx:1692-1710` make the family expand button 40dp or add `hitSlop`.
  - P2 `index.tsx:2268-2273` use theme tokens for the "N new" pill colours and radius.
  - P2 `index.tsx:2117` open the trip dates picker directly from the nudge.
  - P2 `index.tsx:1350,525,575,607` pass the no-year formatter for this year, compare years in UTC, and delete the dead deleted-row branches.

### /group/[id]/add-expense — add or edit one shared expense (amount, what for, who paid, how it splits)

Read with `components/expense/ExpenseBanner.tsx`, `sync/provider.tsx` (drafts), `lib/expenseEdit.ts` and `lib/adGates.ts`.

- **Good:**
  - The common case is two fields: the amount takes focus with the keyboard up (`add-expense.tsx:2120`), then a one-line "what for" (`:2340-2350`). Payer defaults to you and the split to everyone (`:992-999`).
  - Save is pinned with the running total and "3 people owe X each" beside it (`:2883-2947`), and a greyed Save always says why (`:2008-2015`, `:2942-2946`).
  - Works with no network: the id is made on the phone and the write goes to a durable queue (`:486`, `:1657-1662`). The split preview uses the same maths as the server (`:1520-1524`).
  - Category follows the description until the user picks one (`:1007-1019`). Several payers are supported and collapsing them asks first (`:1268-1294`).
  - The currency pill shows symbol and code, and a foreign bill gets a rate card with an auto-fetched rate (`:2123-2149`, `:2863-2873`). Money and dates go through the locale helpers.
  - Nested controls are exposed to screen readers as actions (`:2208-2219`), and the small text links have a tall hit slop (`:206`).
- **Bad:**
  - Stale-draft bug that rewrites saved data. The form autosaves a draft 300 ms after it opens, with no change needed (`:1417-1442`, `sync/provider.tsx:506-525`), and the draft is cleared only on Save (`:1587`, `:1738`), never on Back (`ExpenseBanner.tsx:39`). The next time the same expense is opened for editing, the draft wins over the saved version (`:899-943`). The draft does not hold payment method, sub-event, vendor deposit or balance due, and that branch never seeds them, so they stay at their defaults (`:559`, `:701-704`) and Save writes them (`:1646-1653`, `lib/expenseEdit.ts:419-424`). Result: open Edit, go back, open Edit again, change anything, save: "Card" becomes "Cash", and an Event deposit loses its flag and balance. The same draft also carries the old amount, payers and split, so a change another member made in between is silently reverted, while `baseVersionNo` comes from the fresh version and raises no conflict.
  - The same draft surprises on a new expense: leave the form on purpose and the next "Add expense" in that group reopens with the old amount and note, with no "restored draft" line and no Discard. A picked date or time is not in the draft, so it comes back as today (`:565-570`, `:1417-1440`).
  - After the expense saves, a failed receipt upload shows "could not save" and keeps the user on the form (`:1766-1777`). The money is already saved; the wording says the opposite.
  - iOS: the balance-due date picker opens inline and never closes, because only Android clears `editingBalanceDueDate` (`:1168-1172`, `:2679-2686`). There is no Done button, unlike the main date picker (`:2489`).
  - Route jumps mid-flow: "Split by item" and the scanned-items link `router.replace` to `/itemize` (`:2320`, `:2536`), and "invite" pushes another screen (`:2554`). The single-screen rule forbids this.
  - Long for a "granny-simple" form: amount card, receipt card, note, a facts card, the split card open with every member, then a second card of seven more rows, then the rate card (`:2095-2873`). The code notes the "More details" fold was removed (`:2854-2862`). Splitwise's add screen is two fields and one "paid by you and split equally" line.
  - Currency is asked twice: the pill beside the amount (`:2123-2149`) and a "Currency" row at the bottom (`:2834-2841`) open the same sheet.
  - Rows that behave differently in one card: "Work expense" flips on a tap of a plain row with no switch (`:2795-2803`); "Only me" is a hand-built row with a `Toggle` and no disc (`:2805-2826`), which the form standard forbids; the deposit row is a third style (`:2649-2657`).
  - Defaults that pollute reports: every bill with an unrecognised note is filed as Food (`:586`, `:1010-1018`) and every bill as paid in Cash (`:559`).
  - Hardcoded English: the name-hint filter compares against the literal `'Someone'` (`:621`), so the Hindi, Tamil and Arabic placeholder leaks into the voice hints.
  - The header is a photo banner with its own back button (`ExpenseBanner.tsx`), not `ScenicHeader`. Repeat is silently hidden for a foreign-currency bill (`:2742`).
  - On Free, an interstitial ad can follow a saved expense (`:1792-1801`, `lib/adGates.ts:168-215`). It is paced and skipped offline, but it sits on the app's main flow.
- **Users will like / dislike:** Like: type an amount, tap Save; scan a bill to fill it in; see what each person owes before saving; several payers; any currency. Dislike: a long scroll of cards for a simple dinner; old typing coming back uninvited; being thrown to another screen for "Split by item"; an ad after saving; Food and Cash chosen for them.
- **Improve / add / remove:**
  - Fix the draft at the source: write it only after the first change, clear it on Back (ask "Discard changes?" when something changed), and on an edit ignore a draft older than the saved version.
  - Put the second card (payment method, repeat, paid to, work expense, only me, location) behind one "More" row, closed by default.
  - REMOVE the bottom "Currency" row; make the pill by the amount more visible.
  - REMOVE the Food and Cash defaults: start with no category and no payment method.
  - Keep "Split by item" on this screen as a fourth split mode, or at least `push` so Back returns to the form.
  - Say "Saved. The photo did not upload, try again" when only the receipt fails.
- **Priority fixes:**
  - P0 `add-expense.tsx:899-943,1417-1442` a stale edit draft overrides the saved expense and resets payment method, sub-event and vendor deposit on save; clear the draft on Back and seed those fields (or drop the draft) when it is older than the saved version.
  - P1 `add-expense.tsx:1417-1442` include `paymentMethod`, `pickedDate`, `pickedTime`, `subEventId`, deposit fields and `repeat` in the draft so a restored form matches what was typed.
  - P1 `add-expense.tsx:899` show one line "Restored what you typed · Discard" when a draft seeds a new expense.
  - P1 `add-expense.tsx:1766-1777` replace `t.couldNotSave` with a "saved, photo not uploaded" message and let the user leave.
  - P1 `add-expense.tsx:1168-1172` close the iOS balance-due picker (add a Done button as at `:2489`).
  - P1 `add-expense.tsx:2320,2536` stop `router.replace` to `/itemize` mid-form; use `push`, or itemise in place.
  - P1 `add-expense.tsx:2634-2852` fold the second details card behind one "More" row.
  - P1 `add-expense.tsx:2834-2841` remove the duplicate Currency row.
  - P2 `add-expense.tsx:586,559` start with no category and no payment method instead of Food and Cash.
  - P2 `add-expense.tsx:2795-2826` give "Work expense" and "Only me" the same `DetailRow` with a switch.
  - P2 `add-expense.tsx:621` compare against `t.misc.someone`, not the English literal.
  - P2 `add-expense.tsx:2742` say why Repeat is missing on a foreign-currency bill, or allow it.

### /group/[id]/expense/[expenseId] — one bill: amount, who paid, who owes what, receipts, comments, edit history

- **Good:** Amount, payers and the "who owes what" net are exact (paid minus share sums to zero, `[expenseId].tsx:444-481`); a payer who owes nothing is still listed. Every row has a spoken label (`:1311-1328`). Tap-to-edit one fact in a small sheet (`:559-568`, `:1471`) beats the full editor. Delete has Undo (`:541-551`). A push-opened bill asks the server before saying "not found" (`:207-225`). Details/History tabs stay pinned under the hero (`:903-926`).
- **Bad:**
  - Every group type gets the gradient hero with glass chips and a decorative blob (`:629-659`). The design standard says calm groups (Family, Couple, Home, Share-it) and the calm system use no gradients or photo/hero headers.
  - Hand-drawn header, not `PlainHeader`/`ScenicHeader`: four round buttons plus a category disc in one row (`:663-767`). Hex-like literals `rgba(...)` (`:107-109`), raw `fontSize: 32` (`:782`, `:806`) and a raw `borderRadius: 110` (`:656`) break the token rule.
  - The same facts are said twice or three times: category (disc `:667`, chip `:734`, row `:1051`), date (hero `:887`, row `:1079`), payers (row `:1068` then a whole "Paid by" card `:1204`). That is clutter on a phone.
  - Rows and cards are hand-built: `Card` + manual 1px dividers (`:1249-1251`, `:1407-1409`) instead of `ListCard`/`ListItem`/`StandardCard`; the loading shell draws its own header (`:388-405`).
  - `time_zone ?? 'Asia/Kolkata'` (`:491`): an India default for a group with no zone, against "unknown country gets a neutral default".
  - The timeline button is a bare git-commit glyph with the label "entry row: value" (`:752-758`); a non-technical person will not know what it opens.
  - Delete is offered to every viewer with no role check on the client (`:599-617`); the server is the only gate (unverified what happens on refusal: the toast is the generic `deleteFailed`).
- **Users will like / dislike:** Like the clear "who owes what" and one-tap fix of the amount, better than Splitwise's read-only detail. Dislike a heavy purple banner and a 40-line page with receipts, facts, payers, split, comments all stacked; Splitwise and Tricount show the amount and the split in one compact card.
- **Improve / add / remove:** Remove the second "Paid by" card for multi-payer (fold payers into the who-owes rows, which already show "paid X, share Y"). Remove the category chip in the hero (keep the disc and the row). Swap the hero for `PlainHeader` with amount under it on calm groups. Replace `Asia/Kolkata` with the device zone. Use `ListCard` for both lists.
- **Priority fixes:**
  - P0 none found.
  - P1 `[expenseId].tsx:629-891` use the calm header (`PlainHeader` + `StatCard`-style amount) for household/calm groups; keep scenic only for trip/friend groups.
  - P1 `[expenseId].tsx:1204-1257` drop the duplicate "Paid by" card; payers are already in the who-owes rows.
  - P1 `[expenseId].tsx:491` fall back to the device time zone, not `Asia/Kolkata`.
  - P1 `[expenseId].tsx:752-758` give the timeline button a plain label ("Where in the timeline") or move it into the menu.
  - P2 `[expenseId].tsx:1249,1407` replace manual dividers with `ListCard`/`ListItem`; `:107-109,:782,:806` use tokens.

### /group/[id]/add-bills — pick household bills, then amount, day and payer

- **Good:** Two steps in one screen with a swapped body and a back that undoes the step first (`add-bills.tsx:133`, `:144-206`). Tap chips to pick, no typing before the amounts. Estimates (groceries, petrol) become budgets, not auto-posting bills (`:113-120`). Ids are deterministic (`:100`) so a retry replays. Milk is shown only for India (`:71-73`).
- **Bad:**
  - `?? 'INR'` as the currency fallback (`:63`): a group that has not loaded would create bills in rupees; the rest of the app uses `fallbackCurrency()`.
  - The deterministic id includes `anchorDate` (`:100`), so a retry after a mid-loop failure on a later day creates a second copy of the bills already saved (unverified; depends on the rule table's dedupe).
  - Saving is a sequential `await` loop (`:96-120`); a failure on bill 3 of 5 leaves two saved and shows one generic error, no "2 saved" hint.
  - Cards use `Card` with a bold `Text` title (`:152-153`) instead of `StandardCard`/`SectionHeader`; the bottom bar is hand-built (`:226-244`).
  - "Next" is disabled with no explanation when nothing is picked (`:241`), unlike the detail step which shows `pickNeed` (`:234`).
  - Day stepper stops at 28 (`:179`) with no hint why; a rent due on the 31st cannot be set exactly.
- **Users will like / dislike:** Like picking bills like stickers; faster than Splitwise's one-at-a-time recurring form. Dislike having to type every amount in step 2 with no copy-from-last-month, and no way to add a bill that is not in the preset list.
- **Improve / add / remove:** Show one muted line under the disabled Next ("Pick at least one"). Add a "custom bill" chip only if it is cheap; otherwise leave. Remove nothing.
- **Priority fixes:**
  - P0 none found.
  - P1 `add-bills.tsx:63` use `fallbackCurrency()`; do not save while `group.data` is missing.
  - P1 `add-bills.tsx:100` drop `anchorDate` from the id seed, or check for an existing rule, so a retry cannot duplicate (unverified).
  - P1 `add-bills.tsx:241` show the "pick at least one" hint under the disabled Next button.
  - P2 `add-bills.tsx:152` use `StandardCard`; `:179` allow "last day of month".

### /group/[id]/itemize — split a receipt line by line, alone or round a table

- **Good:** The write id is chosen once so the preview and the saved shares match (`itemize.tsx:145`, `:380`, `:526`). Tax and tip are prorated, not split equally (`:359-368`). OCR runs on-device first and the photo stays local (`:257-262`). Claiming stays tappable and explains itself when it is not yours (`:743-749`). Currency digits come from `minorUnitScale` (`:177-196`).
- **Bad:**
  - A misread scanned line cannot be edited, only deleted and re-typed (`:710-728`), although the comment promises "correcting a misread line is just editing" (`:199-201`). This is the main step after a scan.
  - Date is `new Date().toISOString().slice(0, 10)` (`:520`), which is the UTC day: a bill saved in the evening in the US is dated tomorrow, and one saved early morning in India or Australia is dated yesterday. Other screens use `todayIso`.
  - On a shared bill every member sees the Save button, and it writes an expense paid in full by the tapping person (`:525`, `:888-894`). Several people saving would create several bills (unverified; may be guarded by `receiptId` server-side). Tax and tip fields are local to each phone (`:151-152`, `:795-834`) so previews differ between phones.
  - The replaced voice entry is deleted with the error swallowed (`:532`): if the delete fails the bill exists twice, with no message.
  - The page is 7+ stacked `Card`s (scan, hand-over, description, add line, each line, tax, total) with hand-built header and close "X" (`:541-552`), and a duplicate hand-built loading header (`:391-406`). Not `StandardCard`/`ListCard`/`PlainHeader`.
  - Trash icon has no hit area, about 24dp (`:718-727`). Placeholder `"320"` (`:682`) is a rupee-sized example, and raw `fontSize: 17/16` (`:649`, `:673`, `:689`).
- **Users will like / dislike:** Like the live claim-your-own-dish round a table; Splitwise charges for this. Dislike that a wrong scan must be deleted and retyped, and the long scroll before Save.
- **Improve / add / remove:** Tap a line to edit label and amount before sharing. Show Save only for the person who scanned (or whose id matches the author) on a shared bill. Collapse tax and tip into one row. Remove the separate "description" card; use the merchant name inline in the header.
- **Priority fixes:**
  - P0 `itemize.tsx:520` the saved bill is dated with the UTC day, so a US dinner itemised after about 7pm is filed under tomorrow and an early-morning save in India or Australia under yesterday; use `todayIso()` as add-expense does.
  - P1 `itemize.tsx:710-728` make a line editable (label and amount) before it is shared.
  - P1 `itemize.tsx:888-894` hide or guard Save for non-payers on a shared bill (unverified).
  - P1 `itemize.tsx:532` surface a toast when deleting the replaced voice entry fails.
  - P2 `itemize.tsx:718-727` add `hitSlop` to the trash button; `:682` use a neutral placeholder.

### /group/[id]/members — roster plus the "add someone" form (company branch skimmed)

- **Good:** Contacts and invite-link doors come first, typing a name is the fallback (members.tsx:556-581, 653-661). Name alone is enough (members.tsx:211). Balance sits on every row with a word, not just colour (members.tsx:487-509). Pending join-claims get plain-language refusals (members.tsx:160-183). Picker failures name which people failed (members.tsx:259-287).
- **Bad:**
  - Non-household groups draw their own header row instead of `PlainHeader`/`ScenicHeader`, and the Invite pill is copy-pasted twice (members.tsx:342-377 vs 319-337). It is a hand-built capsule with raw `height: 32`.
  - The same `/invite` screen has three entry points on one page: header pill (members.tsx:357), "Share invite" tile (members.tsx:573-579) and "Send invite link" text (members.tsx:835-841). This is the "second door" the file's own comment says it avoids (members.tsx:531-534).
  - Hex literals in `AddTile`: `#E4EEFF`, `#CFE0FF`, `#2F6FE0` (members.tsx:882,894,897). Raw sizes 12/14/16 and `padding: 14` (members.tsx:536, 916, 919). `Card` is used, not `StandardCard`, for claims and add (members.tsx:395, 536).
  - The roster is a `ListCard`, but there is no loading, empty or error state. While `members` loads the card is blank (members.tsx:429-513).
  - Row subtitle shows "no UPI ID yet" to every non-company user (members.tsx:449, 454). The string is `noUpiYet: 'no UPI ID yet'` (i18n/index.ts:15750). That is India-only wording for US/UK/UAE/AU users.
  - After a non-company add succeeds, nothing confirms it. There is no toast or "added" line, and the field just empties (members.tsx:227-236). Settings has a `justAdded` tick for the same job (settings.tsx:2036-2043).
  - Company-only calls `assign.mutate`, `setSites.mutate` and `setEmployeeId.mutate` fire with no `onError`, so a failed placement is silent (members.tsx:200-201, 229).
  - Two member rosters now exist (here and settings.tsx:1524-1623). Only settings has the per-row ⋮ with Remove. This screen cannot remove or promote anyone, so the "Members" screen is not where you manage members.
- **Users will like / dislike:** Like: contacts picker and share link up front, as in Splitwise/Splid. Dislike: a long form card under the list with a blue info box and five fields in a company. A granny only wants "Invite" and a name box. Splitwise and Tricount have no email/phone field on this screen.
- **Improve / add / remove:** Remove the third invite door (the "Send invite link" caption, members.tsx:832-843) and the header pill on non-household groups; keep the tile. Remove the blue "name alone is enough" info box (members.tsx:791-812) once the placeholder reads clearly; the label already says name. Reuse `PlainHeader` with a `trailing` action. Show a one-line "Added <name>" after add. Put the roster ⋮ (remove, role) here, or send tapping a row to the member page only.
- **Priority fixes:**
  - P0 none found.
  - P1 `members.tsx:449,454` replace "no UPI ID yet" with a neutral "No payment details yet" string.
  - P1 `members.tsx:342-377` swap the hand-drawn header for `PlainHeader` and delete the duplicate Invite pill.
  - P1 `members.tsx:429` add `EmptyCard` / skeleton for loading and for a group of one.
  - P1 `members.tsx:227-236` show "Added <name>" after a successful add (copy settings.tsx:2036).
  - P2 `members.tsx:882-897` replace hex tints with `theme.tint` tokens.
  - P2 `members.tsx:835-841` remove the third invite link.

### /group/[id]/member/[memberId] — one person: balance, expenses, role, remove, block, link

- **Good:** Remove asks in plain words and shows the open balance before confirming (member/[memberId].tsx:520-538); it says expenses and balance stay in history. A removal that leaves open shares jumps to the re-split screen only when needed (member/[memberId].tsx:545-554). Merge, ask and "this is me" all confirm with named consequences (member/[memberId].tsx:361-369, 420-433). Direction is in words, not just colour (member/[memberId].tsx:901-911). Management rows are hidden when they do not apply (member/[memberId].tsx:588-684).
- **Bad:**
  - The "⋮" in the header is labelled `t.group.more` but just navigates to group settings, not a menu (member/[memberId].tsx:865). It breaks the "every ⋮ is an OverflowMenu" rule and a user expecting member actions lands on group settings.
  - The header is hand-drawn (own Row, `variant="heading"`, `HeaderPill`s, an emoji `\u{1F465}` in the member-count label at line 860) instead of `PlainHeader`/`ScenicHeader` (member/[memberId].tsx:830-868). Header also shows group name + roster sentence + 2 pills: 3-4 lines of chrome above the person.
  - "Manage role" flips admin on/off in one tap with no confirmation and no undo (member/[memberId].tsx:645-658). Tapping the wrong row on someone else demotes or promotes them silently. Only the success line "Saved" appears, in a status text far below at line 1067.
  - Hex literals and a gold constant: `#E3A008`, `#FDF1DC`, `#B9740A` (member/[memberId].tsx:82, 751-752). Hand-built crown badge uses `theme.shadow.soft` on a non-floating chip (member/[memberId].tsx:144). Raw `gap: 10`, `height: 46`, `padding` values (member/[memberId].tsx:876, 928, 940).
  - Expense rows format the share in the group currency, not the expense's own currency (member/[memberId].tsx:1106-1111 uses `currency`, while `paidSummaryValue` right above correctly uses `version.currency`). On a multi-currency trip a "€20 dinner" shows as a share in the group currency, a wrong number.
  - Dates: `new Date(expense_date)` on a `YYYY-MM-DD` string parses as UTC, so in US/Americas time zones the row can show the day before (member/[memberId].tsx:1096-1099). The departed screen uses `T12:00:00` for this reason (departed/[memberId].tsx:442).
  - UPI is baked into the UI: row label "UPI ID for this group", placeholder `you@bank`, and `isValidVpa` blocks any non-UPI handle (member/[memberId].tsx:1024-1027, 1158, 1165; i18n/index.ts:15114-15117). A Venmo/PayID/Pix user cannot save a handle.
  - Block, role and remove are all red/blue rows in one `SettingsSection`. Remove (destructive) and Block sit directly after "Manage role" with no spacing between them, easy mis-tap (member/[memberId].tsx:635-683).
  - Errors for role/remove share one `status` line shown below the fold, tone-coded by comparing to the "Saved" string (member/[memberId].tsx:1067-1071). Fragile and not near the tapped row.
  - Removed toast has no Undo (member/[memberId].tsx:544). Removal itself is irreversible in the UI.
  - The full expense list renders inside a `ScrollView` + `.map`, no virtualisation (member/[memberId].tsx:1081). A year-long group with hundreds of rows will render all at once. Unverified impact.
- **Users will like / dislike:** Like: one screen shows what they owe, what they paid and their bills. Dislike: the big "⋮" doing nothing menu-like, instant role flips, and a UPI field when they use Venmo. Splitwise's member page is simpler: balance and history only; role/remove live in the group's People screen.
- **Improve / add / remove:** Remove the header pills and the three-line header (use `PlainHeader` with the member's name). Replace the ⋮ with a real `OverflowMenu` holding Manage role / Remove / Block, which also drops the whole `SettingsSection` from the page. Add a confirm (or Undo toast) to role changes. Show each share in `version.currency`. Rename the VPA row to a neutral "Payment details" and accept any rail.
- **Priority fixes:**
  - P0 `member/[memberId].tsx:1106-1111` format the share with `expense.currentVersion.currency`, not the group currency (shows wrong money on multi-currency groups).
  - P1 `member/[memberId].tsx:865` replace the navigate-only "⋮" with an `OverflowMenu` of this person's actions.
  - P1 `member/[memberId].tsx:645-658` confirm or toast-with-Undo before flipping admin.
  - P1 `member/[memberId].tsx:1096-1099` build the date as `${expense_date}T12:00:00` (or `timeZone: 'UTC'`) so US users do not see yesterday.
  - P1 `member/[memberId].tsx:1165` do not reject non-UPI handles; validate per rail (unverified which rails exist).
  - P1 `member/[memberId].tsx:830-868` swap hand-drawn header for `PlainHeader`; drop emoji pill.
  - P2 `member/[memberId].tsx:82,751-752` move gold and amber to theme tokens.
  - P2 `member/[memberId].tsx:1081` use a `ListCard` and cap at the top 3-5 with "Show more".

### /group/[id]/departed/[memberId] — settle or re-split what a removed person left behind

- **Good:** Admin-only and offline-aware: the action disables with a visible offline line (departed/[memberId].tsx:158-162, 567-571). A preview dialog lists each re-split line and the open balance before it writes (departed/[memberId].tsx:165-196). Checkboxes expose `checked/mixed` state and 44dp targets (departed/[memberId].tsx:209-229). Per-bill mode cycle appears only when ticked (departed/[memberId].tsx:503-515).
- **Bad:**
  - Too many controls for a "who pays for this" decision: category chips, sort cycle button, "select all" twice (top and sticky bar), a 4-option radio card, per-bill mode cycle, date-collapse sections, plus a Settle button and Split button (departed/[memberId].tsx:330-419, 420-546, 555-609). A first-time user cannot tell what to do. Not granny-simple.
  - The page uses the photo `PairHero` with `#FFFFFF` literals and `HERO_TEXT_SHADOW` (departed/[memberId].tsx:260-284). This is scenic for every group type. Design standard says household groups get the calm look and photo headers are not allowed there. Unverified which group types reach this screen (removal can happen in any type).
  - Hand-built surface rows with `theme.shadow.soft` and `borderRadius: xl` instead of `StandardCard` (departed/[memberId].tsx:292-299, 353-361, 555-566).
  - The default mode is `share_equally` and is set before the user reads the explanation card. Tapping Split with no ticked bill is blocked, but ticking one bill and tapping the button re-splits with whatever the radio shows by default, only previewed in a dialog showing the first 6 lines (departed/[memberId].tsx:73, 177-187).
  - Guard shows the generic "member not found" while `members`/`everyone` are still loading, or for a non-admin (departed/[memberId].tsx:247-252). A non-admin gets a dead end with no reason; a loading admin sees a false error.
  - No toast or confirmation after a successful re-split: `onSuccess: router.back()` only (departed/[memberId].tsx:200). Error is shown inline only while the mutation error persists (departed/[memberId].tsx:548-552).
  - `if (!connection ...) return;` after the dialog silently does nothing if the network dropped between confirm and send (departed/[memberId].tsx:197-199). User tapped the confirm button and nothing happened.
  - `useGoBack` for the hero back but `router.back()` on success mixes two back behaviours (departed/[memberId].tsx:60, 200).
- **Users will like / dislike:** Like: it does not leave a removed friend's money stuck. Dislike: the jargon ("Split among others", "proportional", "keep") and the number of choices. Splitwise just keeps the balance with the removed person and lets you settle; no re-split wizard.
- **Improve / add / remove:** Remove the sort button, category chips and date-collapse sections (they are for hundreds of bills; show newest 10 with "Show more"). Remove the duplicate select-all (keep the sticky one). Collapse modes to two radios ("Share equally among the rest" / "Keep as it is") and put proportional/equal behind "More options". Show a calm header (`PlainHeader`) with one sentence: "X left. Pick bills to share among the rest." Add a toast on success.
- **Priority fixes:**
  - P0 none found.
  - P1 `departed/[memberId].tsx:247-252` split the guard: show a skeleton while loading, and a clear "Only an admin can do this" for non-admins.
  - P1 `departed/[memberId].tsx:197-199` show a message when the network check fails instead of returning silently.
  - P1 `departed/[memberId].tsx:260-284` use the calm `PlainHeader` for household groups and drop `#FFFFFF`/text-shadow literals.
  - P1 `departed/[memberId].tsx:392-418` show 2 modes by default, hide proportional/equal behind "More".
  - P2 `departed/[memberId].tsx:200` toast on success ("Shared N bills") before going back.
  - P2 `departed/[memberId].tsx:573-579` remove the second select-all.

### /group/[id]/invite — QR, link, and share buttons to invite people into a group

- **Good:** One durable token, QR paints from the mirror with no round trip (`invite.tsx:101-115`); minted automatically the first time (`:138-153`); demo group is blocked (`:121-123`); Share invite sends a picture card with name, faces and QR (`:556`, `:604-645`); WhatsApp falls back to wa.me then system sheet (`:220-242`); copy sits on the link itself (`:427-482`); "New link" only for admins behind a confirm (`:158-171`, `:564-572`); empty/error/loading each handled (`:574-599`); wrapped in `SuspendedGate` (`:653`); RTL start/end used (`:346`, `:405`).
- **Bad:**
  - Own hand-drawn header with a close X and a fixed 22sp title (`:263-282`, font `:273`), and a decorative friends illustration (`:302-312`, 112dp) against "no decorative illustrations" and compact rules; on a 360dp phone the screen does not fit one view despite the comment at `:60-62`.
  - Five ways to send on one screen: QR, link with Copy, WhatsApp/SMS/Email row, "Share invite", and members pill (`:398-425`, `:488-557`); Granny-simple wants one main action. The three round channel tiles and the big Share button both do roughly the same.
  - Hex literals for brand colours `#25D366`, `#1E88E5`, `#EA4335`, `#ffffff` (`:514-517`, `:536`), and raw `borderRadius: 999` (`:347`, `:411`, `:468`). Email red tile reads as an error colour.
  - Unknown/deleted group id: `group.data` stays null, effect returns early (`:143`), so the loading card spins forever with no error (`:583-598`). Unverified how `useGroup` reports not-found.
  - `.replace('{group}', label)` (`:176`, `:214`, `:226`) not `fill()`: a group name containing `$&` or `$1` is mangled, and `label` could contain "{link}". Low risk.
  - Fixed `PILL_RESERVE = 112` (`:68`, `:318`) for the members pill; longer translations or large text clip the group name to a few letters (`numberOfLines={1}` at `:327`).
  - `typeWord` lower-cased without locale (`:185`), wrong in German; copy `setTimeout` never cleared (`:258`); `offerNewInviteLink(...)` computed twice (`:547`, `:564`); the error from "New link" shows below the fold under the trust line (`:601`).
  - Horizontal padding `xl` (`:263`, `:287`) not the 16 gutter; the "Close" is an X where the standard wants the back chevron header.
- **Users will like / dislike:** Like: scan-in-person QR and a ready WhatsApp message; a nice invite picture. Dislike: too many buttons, a big drawing taking space, a "New link" button with a scary confirm at the bottom. Splitwise offers one "Share link" and one "Add by contact"; Tricount shows QR and one share button.
- **Improve / add / remove:** Keep QR plus the link/Copy row plus one primary "Share invite". Remove the illustration and either the channel row or the Share button (keep WhatsApp, which is the common global channel, as the one named option). Move "New link" into the header ⋮ `OverflowMenu`. Use `PlainHeader`.
- **Priority fixes:**
  - P0 none.
  - P1 `invite.tsx:143,583-598` show an error and a Back button when the group is not found instead of spinning forever (unverified).
  - P1 `invite.tsx:263-282,302-312` use `PlainHeader` and drop the 112dp illustration so the QR and Share are above the fold at 360dp.
  - P1 `invite.tsx:488-557` collapse the channel row and the Share button into one primary action.
  - P1 `invite.tsx:514-517,536` replace hex/`#ffffff` with theme tokens (or one allow-listed brand-colour map).
  - P2 `invite.tsx:176,214,226` use `fill()` for message templates.
  - P2 `invite.tsx:564-572` move "New link" into an `OverflowMenu` with the destructive section last.
  - P2 `invite.tsx:318,327` replace the fixed pill reserve with a layout where the pill wraps under the name.

### /group/[id]/settle — old link that redirects to the group's Balances tab (the real UI is `components/settle/SettleBody.tsx`)

- **Good:** One door for old deep links, notifications and shortcuts (`settle.tsx:5-12`), and the group screen reads `tab=balances` and updates an already-open group (`app/group/[id]/index.tsx:716-722`, `lib/groupTab.ts:12`). Settle rows carry spoken labels with names and amounts (`SettleBody.tsx:648-662`, `:1364-1391`).
- **Bad:**
  - The app's own links still go through the redirect instead of `settleHref(groupId)` (`lib/groupTab.ts:17`): the group menu (`app/group/[id]/index.tsx:1247`) and household shortcuts (`lib/householdEntries.ts:47`, `:86`) push `/settle`, which mounts the screen, redirects, then lands on the group: an extra hop and a flash.
  - `SettleBody` draws its own `Card`, `Tile`, `PayPill`, `FilterPill`, `FilterChip` (`SettleBody.tsx:959`, `:1045`, `:996`, `:1081`, `:1121`) and raw `borderRadius: 18/17` (`:517`, `:808`, `:1533`) instead of `StandardCard`/`ListCard`. That is the largest per-screen drift on the money path.
  - A UPI check leaks into the default method (`SettleBody.tsx:912`, `payeeHasUpi`): neutral enum is used elsewhere, but the default is decided by the UPI rail.
  - The 1583-line file mixes payments, history and confirm; hard to keep consistent.
- **Users will like / dislike:** Like that "Settle up" is one tap from the balances; Splitwise needs two. Dislike nothing visible here, only the brief redirect flash.
- **Improve / add / remove:** Point internal links at `settleHref`; keep the route for old links only. Replace the local card/tile/pill helpers with `ListCard`, `StandardCard`, `PillButton`.
- **Priority fixes:**
  - P0 none found.
  - P1 `app/group/[id]/index.tsx:1247`, `lib/householdEntries.ts:47,86` use `settleHref(groupId)` so no redirect hop.
  - P1 `SettleBody.tsx:959-1060` replace the private `Card`/`Tile` with `StandardCard`/`ListCard`.
  - P2 `SettleBody.tsx:517,808,1533` swap raw radii for `theme.radius.*`.

### /group/[id]/simplify — "who pays whom": the minimum payments that clear the group

- **Good:** Three plain sentences for three positions ("You pay Ravi", "Ravi pays you", "A pays B") with the amount coloured only on your rows (`simplify.tsx:258-266`, `:91-99`). A list in `FlashList` with the right `extraData` so recycled rows stay correct (`:328-352`). Tapping a row opens the person's page, only when it leads somewhere (`:209-222`). Pull to refresh, bottom clearance, RTL chevron (`:166`, `:346`, `:126`).
- **Bad:**
  - Hand-drawn header with its own back and centred title (`:305-323`) instead of `PlainHeader`; an invisible 44dp spacer to balance it (`:322`).
  - Rows are a custom `TransferRow` with a manual 1px divider (`:153`), not `ListCard`+`ListItem`.
  - The top card says simplify is "on" or "off" (`:357-367`) but there is no switch and no pointer to where to change it: a dead-end explanation. The text claims a setting the user cannot reach from here.
  - The empty state shows "All settled" immediately, even while the ledger is still loading (`:371`); there is no loading state, so the screen can flash a wrong all-clear.
  - Tapping a row opens the person's shared groups, not a settle action (`:287-296`): the screen proposes payments but cannot record one.
  - Row `minHeight: 44` and padding are hand-set (`:106-109`), page gutters use `spacing.xl` rather than the 16dp standard.
- **Users will like / dislike:** Like the plain "who pays whom" list, clearer than Splitwise's simplify toggle with a long list. Dislike that a proposed payment has no "Settle" button on the row and that "simplify on/off" can be read but not changed.
- **Improve / add / remove:** Add a "Settle" action per your own row (reuse `useSettleFlow`) or remove the tap-through to the person page. Replace the on/off card with one line and a link to the setting. Show nothing, not "All settled", until `ledger` has loaded.
- **Priority fixes:**
  - P0 none found.
  - P1 `simplify.tsx:371` do not render the all-settled empty state while `group`/`ledger` is loading (unverified: depends on whether `items` is empty before load).
  - P1 `simplify.tsx:355-368` replace the read-only on/off card with a one-line summary plus a link to where it is changed.
  - P1 `simplify.tsx:305-323` use `PlainHeader`; `:153` use `ListCard`/`ListItem`.
  - P2 `simplify.tsx:287-296` offer a Settle button per your own transfer.

### /group/[id]/money — household Money tab: a hub of ten shortcut tiles over Personal's accounts body

- **Good:** Thin wrapper over `AccountsBody` so Family/Couple look and work like Personal (money.tsx:73-79); loans tile only for couple/home (money.tsx:34-42); scan and statement import stamp the target group (money.tsx:52, 57); all strings via `t`.
- **Bad:** Ten tiles in one list is a junk drawer, not "granny-simple" (money.tsx:22-71). It repeats entries that already live elsewhere: calendar and big bills (also on Home via ComingUpHome), "All actions" (money.tsx:70) duplicates the tab-bar/actions page, members (money.tsx:64) duplicates the group menu. "Categories" opens the global `/settings/categories` (money.tsx:68), not the space's, so a couple user leaves the space context. "Recap" opens `/personal/recap?space=` (money.tsx:46), a different screen from `/group/[id]/recap`, with the same name. `go()` builds a new closure per tile per render (money.tsx:21), harmless. No loading guard: `group.data` undefined on first paint flips `wealth` and the loans tile in after render (money.tsx:34, 76).
- **Users will like / dislike:** Like one place for rentals/vehicles/investments next to Personal. Dislike a long undifferentiated list; Splitwise/YNAB keep tools out of the money tab.
- **Improve / add / remove:** Remove "All actions", "Members" and "Categories" tiles (reachable elsewhere); keep calendar, big bills, loans, scan, statement import. Rename one of the two "Recap" screens or merge them (see overlap note under /recap).
- **Priority fixes:**
  - P0: none found
  - P1 `money.tsx:64-70` drop the Members, Categories and All-actions tiles to cut the list to about six.
  - P1 `money.tsx:34-42,76` wait for `group.isLoading` (or render the tools from a stable default) so tiles do not pop in.
  - P2 `money.tsx:46` point recap at one screen only; two recaps with one label is confusing.

### /group/[id]/month — one month of spending, day by day (drill from insights)

- **Good:** Built from standard parts: `ScenicHeader`, `SegmentedPills`, `StatCard`, `SectionHeader`, `StandardCard`, `ListRow` (month.tsx:225-252, 174-218). FlashList with recycling and a loading state (month.tsx:267-293). Day maths adds back to the tapped column (month.tsx:113-114, 133). Dates via `dateTimeFormat` in UTC so no timezone slip (month.tsx:136-155); money via core `format`. Payer text handles several payers (month.tsx:188-211).
- **Bad:** `currency` comes only from the URL; an empty/missing param passes `''` into `format`/`formatParts` (month.tsx:76, 169-170), unverified whether that throws. `monthTitle` becomes `''` for a bad month and the header shows a blank title (month.tsx:137-143). Empty month shows the generic `EmptyState` with no way out (month.tsx:273). Day separators are 20dp (`spacing.xl`) between day blocks, loose for a compact app (month.tsx:274). Each day renders its rows with `items.map` inside a card, not `ListCard` (month.tsx:182-217), and `ListRow` is used, not the standard `ListCard`+`ListItem` the design standard names for every item list. In "mine" scope the micro footnote only appears at the very bottom of a long list (month.tsx:281-291). Day heading amount uses inline `fontWeight` (month.tsx:177).
- **Users will like / dislike:** Like tap a bar, see its days, tap an expense. Competitors (Splitwise) offer no such drill at all. Dislike nothing here beyond a long list for a busy month.
- **Improve / add / remove:** Keep it; it is the only drill under insights. Move the "your share" note directly under the pills when `mine`.
- **Priority fixes:**
  - P0: none found
  - P1 `month.tsx:76,169` guard `currency`/`month` (fall back to the group's currency, or `router.back()`) so a bad deep link cannot render a broken total (unverified crash).
  - P1 `month.tsx:182-217` swap per-day `StandardCard`+`ListRow` for `ListCard`+`ListItem` per the standard.
  - P2 `month.tsx:274` reduce day gap from `xl` to `lg`.

### /group/[id]/insights — where the money went: total, category donut, month columns, top categories

- **Good:** Never converts currencies, one currency at a time with a picker only when more than one exists (insights.tsx:136-151, 405-423); loading skeleton and empty state (insights.tsx:226-229); local-first compute (insights.tsx:113); month and currency pickers are real pickers, so a bottom overlay is right (insights.tsx:248-287); donut size scales to width (insights.tsx:383-384); accessible legend rows (insights.tsx:446-449).
- **Bad:** Same information twice: the donut legend and the "Top categories" list use identical data (`legend` and `topList` are the same expression, insights.tsx:386-387) and two "See all" actions toggle the same state (insights.tsx:434, 564). Hand-drawn dropdown pill with `shadow.soft` and `radius.pill` on a non-circle, in the calm system that forbids shadows and capsules (insights.tsx:488-497, 525); the 6/12 month choice costs two taps plus a second hand-drawn pill row (insights.tsx:511-541). Hand-drawn progress bars with raw `borderRadius: 3` and magic heights (insights.tsx:581-593). Raw gap `5` and a fixed `width: 24` for the percent column, which likely clips "100%" at larger font scales (insights.tsx:449, 469, unverified). Donut centre hand-concatenates symbol + compact number (insights.tsx:440) and `compactNumber` uses English K/M/B (`lib/spendingChart.ts:15-18`), wrong for India (L/Cr) and for locales where the symbol trails. Household header and ScenicHeader branches duplicate the same pills and month button (insights.tsx:173-223). Empty state has no add-expense CTA (insights.tsx:229). `SpendingBody` recomputes categories, slices and bars on every toggle (insights.tsx:341-377), not memoised.
- **Users will like / dislike:** Like the donut plus month bars; it reads like YNAB reports and is stronger than Splitwise free. Dislike the same five categories listed twice and a year toggle hidden behind a dropdown.
- **Improve / add / remove:** REMOVE the "Top categories" card (insights.tsx:563-598): fold the percentage bar into the legend or drop the legend and keep the list. REMOVE the 6/12 dropdown; always show 6 months (or use `SegmentedPills` 6 | 12). Format the centre number with `Intl` compact notation.
- **Priority fixes:**
  - P0: none found
  - P1 `insights.tsx:563-598` delete the duplicate Top-categories card and its second "See all".
  - P1 `insights.tsx:484-541` replace the shadowed pill dropdown with `SegmentedPills` (6 | 12).
  - P1 `lib/spendingChart.ts:13-32` + `insights.tsx:440` use `Intl.NumberFormat(locale,{notation:'compact',style:'currency'})` for the donut centre.
  - P2 `insights.tsx:229` use `EmptyStateCta` with an "Add expense" button.
  - P2 `insights.tsx:173-223` build the pills and month button once, pass to either header.

### /group/[id]/recap — trip recap: total, per-day average, biggest bill, top category, who paid most

- **Good:** One card per currency, never mixed (recap.tsx:136-210); shows nothing re-divided; uses `MoneyText` with locale (recap.tsx:139-144); loading skeleton and empty state exist (recap.tsx:131-134); back button has a label (recap.tsx:105).
- **Bad:** Unreachable today: the only link is inside plan.tsx:841, which is only rendered for trips, and the plan entry is hidden (`PLAN_HIDDEN = true`, index.tsx:200, menu item at index.tsx:1280-1289). It is dead UI, and `/personal/recap` is a different screen with the same name (money.tsx:46). Hand-drawn header with a 44dp spacer (recap.tsx:104-119) instead of `PlainHeader`; plain `Card`, not `StandardCard`, and `Screen` + `Text variant="heading"` (recap.tsx:138, 150). Uses `profile?.id` for "me" (recap.tsx:45, 52) although every sibling screen uses `useViewerId` to avoid the profile-fetch gap (insights.tsx:105, month.tsx:84). Missing name falls back to a bare em dash (recap.tsx:52). Rows show only a caption, no category icon or avatar (recap.tsx:228-241). It lacks a household or event variant, so it fits only trips. Overlaps insights (total, top category, per currency).
- **Users will like / dislike:** Like a shareable "trip in numbers" idea; Tricount's summary is similar. Dislike that nobody can find it.
- **Improve / add / remove:** Either REMOVE it, or fold the three unique lines (per-day average, biggest bill, paid most) into insights as a small "Highlights" card for trips and delete this screen and the `_layout` entry (_layout.tsx:1042).
- **Priority fixes:**
  - P0: none found
  - P1 `recap.tsx:104-119` use `PlainHeader`, `StandardCard`, `useViewerId`; or delete the file if merged into insights.
  - P1 `plan.tsx:839-857` + `index.tsx:200` restore any visible entry to recap, or accept it is dead and delete (unverified product decision).
  - P2 `recap.tsx:52` fall back to `t.misc.someone` instead of an em dash.

### /group/[id]/plan — trip/event day-by-day plan with budgets, forecast and planned vs spent (1116 lines)

- **Good:** Offline writes via the queue (plan.tsx:122-129); double-submit guard with a sync ref (plan.tsx:447-466); currencies never added together (plan.tsx:564-607); day heading has a 44dp hit area and hitSlop (plan.tsx:873-891); checkbox/remove carry labels and roles (plan.tsx:920-925, 952-957); private budgets rely on server privacy, noted honestly (plan.tsx:237-239); Event flow reuses `EventPlanSummary` and `SubEventBudgets` (plan.tsx:558, 765).
- **Bad:** Hidden for trips: `PLAN_HIDDEN = true` (index.tsx:200) removes the menu item (index.tsx:1280-1289) and the trip welcome "Set budget" button (index.tsx:2118-2127); index.tsx:190-196 admits this is the only place a trip budget can be set. The screen now serves only Events (expense detail link, expense/[expenseId].tsx:495-503). The headline promise, planned vs spent, cannot be fed: `useAddPlanItem` accepts `plannedMinor` (data/hooks.ts:2568) but the form only posts `{day,title,currency}` (plan.tsx:457), and plan items cannot be edited (no time, note, or cost, plan.tsx:915-961), so the "Planned" card is always empty or 0 (plan.tsx:564-607). Hand-drawn header twice, loading and loaded (plan.tsx:491-503, 516-540), plain `Card` and `subheading` titles instead of `StandardCard`/`SectionHeader` (plan.tsx:560, 616, 618), hand-drawn `BudgetBar` with raw `borderRadius: 4` (plan.tsx:1083-1099). The "add to this day" action is the day heading with no plus icon, so it is invisible (plan.tsx:865-906). Delete has no confirm or undo and sits beside the done tick (plan.tsx:952-959). Errors render in a Callout at the top of a long scroll the user may not see (plan.tsx:553). Text-only tap targets under 40dp: "+ Overall budget" and "+ My budget" (plan.tsx:620, 730). Default timezone `'Asia/Kolkata'` (plan.tsx:137) is India-only. Ghost/missing member name `'—'` (plan.tsx:250). No list virtualisation; every day renders in one `ScrollView` (plan.tsx:863). `eventSubEvents` is a fresh array each render, defeating two `useMemo`s (plan.tsx:342, 367, 412). Budget card duplicates budget.tsx.
- **Users will like / dislike:** Like seeing plan and spend together; no competitor (Splitwise, Tricount, Settle Up) does. Dislike that it cannot take an amount, cannot edit an item, and trips cannot reach it.
- **Improve / add / remove:** Move trip Budgets + category budgets + forecast into the shared budget screen (see /budget) and re-expose it from the group menu; keep plan.tsx for Events only, or REMOVE the itinerary checklist if it is not coming back. Add an amount field to the add row.
- **Priority fixes:**
  - P0: none found
  - P1 `index.tsx:200` + `index.tsx:1280` trip budget has no UI at all; surface the budget screen (budget.tsx) for trips.
  - P1 `plan.tsx:455-459` pass `plannedMinor` from an amount field so "Planned" works, or delete the Planned card (plan.tsx:559-609).
  - P1 `plan.tsx:873-906` add a visible "+" on each day heading.
  - P1 `plan.tsx:952-959` confirm or offer undo on remove.
  - P1 `plan.tsx:137` fall back to the device timezone, not `Asia/Kolkata`.
  - P2 `plan.tsx:491-541` swap both hand-drawn headers for `PlainHeader`; `plan.tsx:1083-1099` use the standard progress bar.

### /group/[id]/pending — "somebody says they paid you": confirm or reject each claim

- **Good:** Each claim shows who, how much, the paid date, days left before auto-confirm, and the payer's proof before you decide (`pending.tsx:162-195`). Reject asks first; confirm-all asks first (`:107-127`). A withdrawn claim gets a toast, not silence (`:101-105`). The empty state has a Done button (`:236-253`).
- **Bad:**
  - Header total sums every claim's amount but labels it in the group's currency (`:98`, `:143`), while rows use `settlement.currency` (`:176`). In a multi-currency group the header shows a wrong number (unverified: only if settlements can differ from the group currency).
  - Hand-drawn header with a close "X" and a 44dp spacer (`:132-148`), side gutters `spacing.xl` (`:131`): not `PlainHeader`, and a close glyph where every other sub-screen has a back chevron.
  - Each claim is a separate `Card` with two full-width buttons, "Confirm" filled and "Reject" secondary (`:161-219`); the standard says `ListCard` rows with inline actions, one filled button per screen. With 5 claims there are 5 filled brand buttons.
  - Confirm-all fires one mutation per claim with no await or progress and no result toast (`:126`); a partial failure is invisible. Single confirm toasts on success but errors other than withdrawn show nothing (`:203-206`).
  - `busy` disables every row while any one is pending (`:99`, `:201`, `:215`).
  - `EmptyState` with an inline checkmark and a separate Done button (`:236-253`) rather than `EmptyCard`.
- **Users will like / dislike:** Like seeing the receipt next to the Confirm button, safer than Splitwise's silent "mark as paid". Dislike the wall of buttons and a failure that says nothing.
- **Improve / add / remove:** Make rows `ListItem` with one "Confirm" and a quiet "Didn't get it" text action. Show a toast on any failure. Remove the Done button from the empty state (back already exists).
- **Priority fixes:**
  - P0 none found.
  - P1 `pending.tsx:98,143` group totals by currency, or hide the total when currencies differ (unverified).
  - P1 `pending.tsx:126,203-206` show a generic error toast on failure, not only on a withdrawn claim.
  - P1 `pending.tsx:132-148` use `PlainHeader` with a back chevron.
  - P2 `pending.tsx:161-219` rows as `ListItem`, a single filled confirm per screen.

### /group/[id]/budget — household monthly ceiling plus per-category caps

- **Good:** Compact one-screen form: `PlainHeader`, one amount field, Save/Clear (budget.tsx:66, 75-100); admin-only edit with a read-only view for everyone else (budget.tsx:80, 101-106); save disabled until valid (budget.tsx:87); error text via `friendlyError` (budget.tsx:60). Reuses `CategoryBudgets` (budget.tsx:114-119).
- **Bad:** Currency fallback `'INR'` (budget.tsx:35). The monthly ceiling never shows spend against it: `thisMonth` is passed only to `CategoryBudgets` (budget.tsx:44-52, 114-119), so the headline budget has no "left this month" figure, which is the one thing a user wants. Read-only view prints the raw `formatMinorInput` string, not locale money with a currency (budget.tsx:105). `thisMonth` mixes currencies and uses `todayIso()` (budget.tsx:44) rather than the group's timezone. `shown` goes to `0n` when none is set, so the field starts at 0 not empty (budget.tsx:42, 82). Plain `Card`, not `StandardCard` (budget.tsx:75). Only households reach it (index.tsx:1260-1269 `isPool`), so a trip admin cannot. No loading state while `budget.isLoading`. Ceiling's Save has no pending text.
- **Users will like / dislike:** Like how simple it is. Dislike that it gives no progress on the ceiling (YNAB and Splitwise-less apps show spent/left).
- **Improve / add / remove:** Add a spent-vs-ceiling bar using the existing month spend, and show it for trips too (retires the budget card in plan.tsx).
- **Priority fixes:**
  - P0: none found
  - P1 `budget.tsx:35` use `fallbackCurrency()` (as plan.tsx:136 and insights.tsx:127 do), not `'INR'`.
  - P1 `budget.tsx:36-52,75-100` show this month's spend against the ceiling with `BudgetBar`/standard progress.
  - P1 `budget.tsx:105` format with `format({minor,currency},{locale})`.
  - P2 `budget.tsx:75` use `StandardCard`.

### /group/[id]/calendar — month grid of upcoming bills, loans, renewals and income (MoneyCalendar)

- **Good:** Week start follows region via `calendarGrid` (MoneyCalendar.tsx:18, 90); dates through `dateTimeFormat` with UTC (MoneyCalendar.tsx:101, 341-347); inline action per row (Pay / Mark paid / Renew / Remind) matches "inline actions beat drill-in" (MoneyCalendar.tsx:436-463, 110-121); the add button has a label (MoneyCalendar.tsx:194); month-end overdue items fold into the current month (MoneyCalendar.tsx:85-87).
- **Bad:** Hand-drawn header with its own `insets.top` padding and `Screen edges={[]}` (MoneyCalendar.tsx:152-208) against "no screen draws its own header"; the title is 800 weight and an arrow-back, not `HeaderBar`. Month can only go forward 11 months and never back (MoneyCalendar.tsx:223-224), so past bills cannot be reviewed. Day cells carry one brand dot regardless of kind, so the red/green/amber legend from `dotColor` never reaches the grid (MoneyCalendar.tsx:282-294). Cell a11y label reads like "5, 2 Calendar" (MoneyCalendar.tsx:258). Chips are hand-drawn, 32dp high, raw radius 16 and padding 10, in a horizontal scroll (MoneyCalendar.tsx:305-336), and the "All (n)" chip sits beside four unlabeled-count chips. Each row is a bordered card inside a `StandardCard` with raw `borderRadius: 14` and a nested Pressable (action) inside a Pressable (row) (MoneyCalendar.tsx:366-379, 437), not `ListCard`/`ListItem`. "Mark paid" `void`s the promise with no toast or error (MoneyCalendar.tsx:115-116, unverified failure mode). Day total silently counts only the display currency (MoneyCalendar.tsx:98). Magic sizes everywhere: `fontSize: 15/16`, `gap: 3`, `size={14}` (MoneyCalendar.tsx:275, 340, 265, 400). Group wrapper (calendar.tsx:12-18) passes `ledgerGroupId` only for couple/home, other group types see a calendar of their group rules only.
- **Users will like / dislike:** Like a calendar of what is due and one-tap "Mark paid"; Splitwise has nothing like it, YNAB has scheduled transactions. Dislike no way back to last month and dots that all look the same.
- **Improve / add / remove:** Allow prev month back (at least 12). Colour the dot by kind or drop the legend. Move rows to `ListItem`.
- **Priority fixes:**
  - P0: none found
  - P1 `MoneyCalendar.tsx:223` enable previous months (`prevDisabled` only when beyond 12 months back).
  - P1 `MoneyCalendar.tsx:115-116` await the mark-paid call and show a toast on success/failure (unverified silent failure).
  - P1 `MoneyCalendar.tsx:153-208` replace the custom header with `PlainHeader` plus a trailing add.
  - P2 `MoneyCalendar.tsx:282-294` colour the dot with `dotColor(theme, kind)`.
  - P2 `MoneyCalendar.tsx:258` label cells with the full date and item count.

### /group/[id]/bigbills — next 12 months of big one-off costs and a "start saving" rule (BigBills)

- **Good:** Uses `PlainHeader`, `StandardCard`, `SectionHeader`, `EmptyCard` (BigBills.tsx:78, 88, 91, 158); progress bar has role and value (BigBills.tsx:137-141); bar chart bars carry per-month labels (BigBills.tsx:167-169); month names via Intl in UTC (BigBills.tsx:46-47); one clear action "Start saving" with a "saving on" state (BigBills.tsx:118-132).
- **Bad:** "Big" is `BIG_ONE_OFF_UNITS * 100n` = 10,000 whole currency units for every currency (ComingUpHome.tsx:32, BigBills.tsx:38): sensible for INR, but $10,000 or £10,000 hides almost every real bill in US/UK/UAE/AU, and 10,000 JPY is about $65. India-tuned threshold in a global app. `start()` has `try/finally` with no `catch` and no success feedback; a failed upsert becomes an unhandled rejection and a silent no-op (BigBills.tsx:49-74). `canSave` false in a plain group hides the button with no explanation (BigBills.tsx:43, 125-132). `dc as never` casts a currency (BigBills.tsx:58). Hand-drawn rows with raw `borderBottomWidth` instead of `ListCard`/`ListItem` (BigBills.tsx:186-222) and a two-letter text avatar that slices a surrogate pair for emoji titles (BigBills.tsx:208-210). Hand-written 32sp total and raw `borderRadius: 4/6` (BigBills.tsx:95, 143, 173). The 12 bars use a single initial letter each with no year boundary (BigBills.tsx:177-179).
- **Users will like / dislike:** Like "set aside X a month" for insurance, school fees, tax; YNAB users love this ("true expenses"). Dislike if their bills never show because the threshold is wrong.
- **Improve / add / remove:** Derive the threshold from currency (for example three times the median monthly bill) or let the user choose; add a catch and a confirmation line after "Start saving".
- **Priority fixes:**
  - P0: none found
  - P1 `ComingUpHome.tsx:32` + `BigBills.tsx:38` scale the threshold per currency or make it adjustable.
  - P1 `BigBills.tsx:49-74` add `catch` with a friendly error and a "saving on" confirmation.
  - P1 `BigBills.tsx:186-222` use `ListCard`+`ListItem` (the title initials can use `PersonAvatar`/icon tile).
  - P2 `BigBills.tsx:95` use `StatCard` for the 12-month total.

### /group/[id]/recurring — list of repeating group expenses with pause, edit, stop

- **Good:** Uses `ListCard`+`ListItem` and `OverflowMenu` anchored per row (recurring.tsx:141-203, 206-237); stop asks for confirmation with a danger tone (recurring.tsx:79-87); the ⋮ has a descriptive label (recurring.tsx:187); `useCompanyGroupGuard` blocks company groups (recurring.tsx:55); paused/ended states spelled in words, not colour alone (recurring.tsx:165-171).
- **Bad:** Hand-drawn header with a centred title and a spacer-less "+" (recurring.tsx:94-116) instead of `PlainHeader trailing`. The "+" is labelled `t.addExpense` and opens the normal add-expense form (recurring.tsx:110-115), not a new repeating rule; since repeat is hidden in groups (`GROUP_REPEAT_HIDDEN = true`, lib/groupRepeat.ts:6) the user cannot create a rule from there, so the button is a dead end. Empty state has no add button (recurring.tsx:135-139), against the "Empty list" rule. Menu items lack `section` dividers (recurring.tsx:213-233). Errors are tiny centred text at the top of a list the user may have scrolled (recurring.tsx:129-133). No loading state: `useGroupRecurring` returns `isLoading` but it is ignored (recurring.tsx:61, 135), so the empty state can flash on cold start. Ended rules are mixed under live rules with no separator (recurring.tsx:143). Plain `Text` subtitle with a " · " joiner (recurring.tsx:160-180). `showDate` for the next date (recurring.tsx:170) is fine.
- **Users will like / dislike:** Like pause without losing the rule (Splitwise only has "repeat" and delete). Dislike a "+" that does not add a repeat and no way to create one at all.
- **Improve / add / remove:** Remove the "+" until a repeat can be created from here, or make it open add-expense with repeat preset. Show `isLoading`. Group ended rules under one quiet "Ended" line (calm rule 4).
- **Priority fixes:**
  - P0: none found
  - P1 `recurring.tsx:110-115` remove the "+" (or preset repeat); it currently adds an ordinary expense.
  - P1 `recurring.tsx:135-139` hide the empty state while `isLoading`, and use `EmptyStateCta`.
  - P2 `recurring.tsx:94-116` use `PlainHeader`; `recurring.tsx:213-233` set `section` on menu items.

### /group/[id]/recurring-edit — edit every part of one repeating group expense

- **Good:** Reuses the expense form's own pieces (`DescriptionField`, `SplitKindChips`, `SplitParticipants`, `CategoryRow`, `RepeatSheet`) so it matches Add expense (recurring-edit.tsx:267-347, 465-476); only changed fields are sent via `recurringFullPatch` (recurring-edit.tsx:150, 188-195); form keyed by rule so a sync cannot clobber an edit (recurring-edit.tsx:106-107); currency lock is explained (recurring-edit.tsx:292-294); platform date picker split iOS/Android (recurring-edit.tsx:212-232); validation blocks Save (recurring-edit.tsx:420).
- **Bad:** Picking a payer silently replaces all payers with that one person at the full amount, destroying a multi-payer rule (recurring-edit.tsx:452-458, versus the "several payers" hint at 312-316). The Repeat sheet discards the interval it returns: `onChange` copies only `next.frequency` (recurring-edit.tsx:471), so "every N months" falls back to the stepper default 2 (recurring-edit.tsx:359, 371-378, unverified). When Save is disabled the reason (`message`) renders only at the bottom of a long form (recurring-edit.tsx:412-416). Loading state is a blank screen with only a back arrow, and a rule that was stopped elsewhere shows the "no repeating expenses" text as a dead end (recurring-edit.tsx:86-105). Hand-drawn header (recurring-edit.tsx:240-252), plain `Card` for three blocks (recurring-edit.tsx:275, 319, 354, 398). "No end" link is a text-only Pressable with no min height or label (recurring-edit.tsx:386-395). `save` with no change just closes silently (recurring-edit.tsx:189-191). No discard prompt on back. The form is a very long single scroll for "change the amount".
- **Users will like / dislike:** Like that it is the same form as Add expense, nothing new to learn. Dislike too many fields for "the rent went up", and that payer pick wipes shared payers.
- **Improve / add / remove:** Show only description, amount and next date, with "More options" for payer/split/notes (progressive disclosure). Keep amount edit first.
- **Priority fixes:**
  - P0: none found
  - P1 `recurring-edit.tsx:452-458` keep existing multi-payer data unless the user explicitly picks a single payer, and say so in the sheet.
  - P1 `recurring-edit.tsx:471` pass `next.interval` through `setWhen` (unverified; check `RepeatSheet`'s `onChange` payload).
  - P1 `recurring-edit.tsx:412-422` place the validation message directly above the Save button (or inside a sticky footer).
  - P2 `recurring-edit.tsx:86-105` show a skeleton while loading and a "This repeat has ended" message with a button.
  - P2 `recurring-edit.tsx:386-395` give the "No end" Pressable `minHeight` 40 and a label.

### /group/[id]/income-edit — add or edit one monthly income plan (household)

- **Good:** One screen, four plain questions (who, what, how much, which day) with a pinned Save (income-edit.tsx:101-157, 181-191); `PlainHeader` (income-edit.tsx:91); amount field with currency (income-edit.tsx:149); Save disabled until `memberId` and amount are set (income-edit.tsx:58, 189); label defaults to the kind so typing is optional (income-edit.tsx:57, 137); "A plan only, never moves a balance" note (income-edit.tsx:159-161); day capped at 28 so every month works (income-edit.tsx:156).
- **Bad:** Currency fallback `'INR'` (income-edit.tsx:48). Delete has no confirmation and is a ghost button, not a danger tone (income-edit.tsx:79-87, 190). State is seeded once from `editing`/`me` at first render (income-edit.tsx:50-54); if plans or members are not hydrated yet (notification or deep link), the form opens blank, "Save" then creates a duplicate because `planId` is `editing?.id` (income-edit.tsx:65, unverified). Drop-failure error shown only in the footer callout and not cleared on retry (income-edit.tsx:85, 188). Duplicate hierarchy: "kind" chips plus a free-text label double up (income-edit.tsx:123-143). Ghost-member hint repeats `people.find` three times and hand-draws a Row with raw `flexDirection` (income-edit.tsx:162-178). Plain `Card` (income-edit.tsx:133, 148, 155) and `subheading` titles instead of `SectionHeader`. Salary-biased vocabulary ("salary", "pension") with a day-of-month only, so weekly or fortnightly pay (common in UK/AU/US) cannot be expressed (income-edit.tsx:26-32, 54, 156).
- **Users will like / dislike:** Like it is short and granny-simple. Dislike that weekly or fortnightly pay is not possible and that delete is one tap.
- **Improve / add / remove:** Remove the free-text label (kinds are enough) or hide it under "Add a note". Add a frequency choice if global-first matters.
- **Priority fixes:**
  - P0: none found
  - P1 `income-edit.tsx:48` use `fallbackCurrency()`.
  - P1 `income-edit.tsx:79-87,190` confirm delete (danger tone), as recurring.tsx:79-86 does.
  - P1 `income-edit.tsx:45-54` wait for `plans`/`members` hydration before seeding state (unverified duplicate-on-save).
  - P2 `income-edit.tsx:123-143` drop the label field or collapse it.

### /group/[id]/map — trip places: expenses with a location, opening the phone's maps app

- **Good:** Offline read of mirrored expenses, no location permission needed (map.tsx:63-80); honest "opens in Maps" design with a documented reason (map.tsx:10-17); loading skeleton and empty state (map.tsx:117-120); row has a combined label and role (map.tsx:124-128); `directionalIcon` for RTL (map.tsx:152).
- **Bad:** Unreachable: the only link is the map icon in plan.tsx:532-539, shown only for trips, and trip plan is hidden (index.tsx:200). Dead screen. `Linking.openURL` is `void`ed with no catch, so a phone without a maps handler gives an unhandled rejection and a dead tap (map.tsx:85). Places are listed in mirror order, not by date (map.tsx:63-80). Raw coordinates appear as the row title when a place has no name (map.tsx:139, `coordLabel`). Hand-drawn header and a spacer View (map.tsx:90-105), plain `Card` and hand-drawn row Pressables (map.tsx:122-157) instead of `PlainHeader`, `ListCard`, `ListItem`. No count, no grouping by day, and the description sits in a 11sp micro under the place (map.tsx:141). Not an actual map, so the screen name "Map" over-promises.
- **Users will like / dislike:** Dislike nothing, it is unreachable. If found, a list of coordinates is a weak map; Wanderlog and Google Maps do it better.
- **Improve / add / remove:** REMOVE the screen and its `_layout` entry (_layout.tsx:1014) until trips have a visible entry; or add a "Places" row to the expense list filter instead.
- **Priority fixes:**
  - P0: none found
  - P1 `map.tsx:85` add `.catch` with a friendly "No maps app found" message.
  - P1 `plan.tsx:532` + `index.tsx:200` either restore an entry point or delete map.tsx and the layout line.
  - P2 `map.tsx:63-80` sort places newest-first and show the date.

### /group/[id]/export — PDF or Excel statement of the group, made on the phone

- **Good:** Built on-device from the local mirror, so it works offline (`export.tsx:61-71`). Uses `PlainHeader`, `StandardCard`, `SectionHeader`, `SegmentedPills`, `ListRow` correctly (`:323-388`). Checkbox rows have `accessibilityRole="checkbox"` and state (`:375-376`). Files are deleted from cache after sharing (`:258-273`, `:296-302`). Blocked people are anonymised in the file (`:204-210`).
- **Bad:**
  - The "Ready" card is shown even when sharing was skipped because `Sharing.isAvailableAsync()` was false, or the person cancelled the share sheet (`:260-274`, `:289-303`); there is no file left and no "share again" button, so the "Ready" card is a dead end.
  - The rewarded ad runs before the file is built (`:186`); if building or sharing then fails, the ad (or the credit) is spent and the person must watch again (unverified: depends on `requireAd` crediting model).
  - Wallet is polled every 30 s on a static screen (`:81-86`) for a single caption.
  - No period or date filter; a year-old group exports every row (`:195-218`, `:363`). Splitwise and Tricount both offer CSV without an ad.
  - The row count text borrows `t.importLedger.expenseCount` (`:341`), a key from another feature's string table.
  - The format control is wrapped in a pointless `Row` (`:346-355`); the bottom bar draws its own border and surface (`:408-418`).
- **Users will like / dislike:** Like a PDF that looks like a statement and an Excel option. Dislike an ad wall in front of their own data and the lack of a "send to me" or CSV path.
- **Improve / add / remove:** Only show "Ready" after the share sheet resolved; add a "Share again" button there. Move the ad after a successful build. Remove the 30 s poll; fetch once on focus.
- **Priority fixes:**
  - P0 none found.
  - P1 `export.tsx:260-274,289-303` set `done` only when a share actually ran, and offer "Share again".
  - P1 `export.tsx:186` request the ad after the file is built, so a failure does not cost a view (unverified).
  - P2 `export.tsx:85` drop `refetchInterval`; `:341` use an export-specific string.

### /group/[id]/import — bring in expenses from a CSV, spreadsheet or Splitwise export

- **Good:** One route and a step machine; nothing is written until the person has seen every row (`import.tsx:1-13`). File is parsed on the phone, the cached copy deleted (`:203-209`). Idempotent batch and row ids so a retry replays (`:289-295`). Undo after import (`:353-366`). Large imports hand over to a banner on the group screen (`:323-324`). Size and row limits are named in the error (`:455`).
- **Bad:**
  - Up to five steps for a file import: Source, Columns, People, Review, Result (`:416-563`), each with its own Continue. The "one question per step" rule is met, but a Splitwise file with no changes still goes Source → People → Review; People could be skipped when every name auto-matches (`:232-238`).
  - Two different headers: the source step draws `ImportHero` over a scenic banner with its own back (`:449`, `SourcePicker.tsx:78`), later steps `ImportHeader` (`ImportChrome.tsx:25-47`); neither is `PlainHeader`/`ScenicHeader`.
  - Hex literals `SHEET_GREEN` (`components/import/SourcePicker.tsx:38-41`) and raw radii 15/22 (`SourcePicker.tsx:182`, `:270`) against the "no hex literals / raw borderRadius" rule.
  - The date order is read day-first by default for non-US files (known deferred: `docs`/memory "statement import date order"), so a US file may import with day and month swapped; the Columns step is the only place to correct it (`import.tsx:470`), after the person has already picked the file.
  - "Screenshot" source opens an upsell sheet, not an import (`:184-187`): a visible option that cannot be used on Free.
  - The commit step passes a spoofed `imp` when the target group differs (`:487`), so a second import in another group can show this screen as "running" with no way to know which (unverified).
  - Sheets (`ExamplesSheet`, `UpsellSheet`) are bottom sheets for pickers, which is allowed.
- **Users will like / dislike:** Like that a Splitwise export just works and can be undone; Tricount and Settle Up have no import. Dislike stepping through Columns and People for a file the app already understood.
- **Improve / add / remove:** Skip People when every name matched and Columns when the layout is readable (already done for Splitwise at `:232-238`; extend to generic files that auto-match). Hide the Screenshot option on Free instead of an upsell sheet. Replace the two headers with `PlainHeader`.
- **Priority fixes:**
  - P0 none found.
  - P1 `import.tsx:232-238` also auto-skip People when `matchByName` maps every name.
  - P1 `components/import/SourcePicker.tsx:38-41` replace the hex pair with `theme.tint` tokens.
  - P1 `import.tsx:417`, `components/import/ImportChrome.tsx:25-47` use `PlainHeader` for steps after Source.
  - P2 `import.tsx:184-187` do not list "Screenshot" as a source on Free.

### /group/[id]/families — Define families inside a group that travel and settle together

- **Good:** Uses the standard pieces: `ScenicHeader`, `ScenicBody`, `SectionHeader`, `ListCard`/`ListItem` (`families.tsx:318-424`); admin-only editing with a plain note for others (`:350-354`); the whole map is one optimistic write with a base for conflict detection and an explicit "changed elsewhere" notice instead of a raw server error (`:98-116`, `:162-178`); delete asks for confirmation (`:193-201`); statement share uses the system sheet and blocked names are masked (`:129-160`); child counts as half is supported.
- **Bad:**
  - Per-family ⋮ opens a bottom `Sheet` (`:427-479`) with large tinted rows (`:270-310`); the standard says every ⋮ is an `OverflowMenu`, never a sheet (design-standard.md "Rules"). The ellipsis is horizontal, not the ⋮ used elsewhere (`:375`).
  - Hand-drawn round + header button (`:326-344`, `borderRadius: 20`, no `ScenicHeader` action component); `fontSize: 16`, `borderRadius: theme.radius.lg` input drawn by hand (`:615-624`) while `EditTextSheet` exists; the dashed "New family" and selectable family rows are hand-drawn Pressables with 1.5 borders (`:499-569`).
  - `familyEmoji` picks 🏠 / 👫 / 👨‍👩‍👧 by headcount (`:253`; `packages/core/src/group/families.ts:28-30`), which the global-first rules forbid ("Never infer ... family shape"); a group of three friends gets a mum-dad-child icon.
  - Member actions are a dialog list: "✓ " and " ½" glyphs hard-coded in labels and titles (`:213`, `:389`), meaning of "½" unexplained and not read by screen readers; the model of "counts as child" at 0.5 weight is a magic number (`:213`, `:224-226`).
  - Empty state: no families and nobody on their own shows nothing at all, and for an admin with no families the only hint is the subtitle and a + that has no label until tapped (`:356-423`); no `EmptyStateCta`. A non-admin sees only a muted line.
  - Header is inside the ScrollView (`:318`) with `Screen edges={[]}` so the header scrolls away, unlike other sub-screens.
  - Tapping a person on their own opens a sheet (`:416`, `:481-589`), pick a family, press "Add to X": 3 taps for the common case; for a person with no families the sheet only offers "New family" then asks for a name in another sheet (`:535-541`, `:675-684`): a sheet chain, against "no jumps mid-flow".
  - `avatar()` uses `displayName(member)` without the viewer/blocked context (`:236`) while rows use `nameOf` (`:126-127`), so initials of a blocked user can differ from the label.
  - Radio rows have `accessibilityRole="radio"` but no label of their own (`:499-503`); the + header button has a label (`:328`), good, but the family ⋮ uses `t.group.more` for every family so a screen reader hears the same word repeated (`:374`).
- **Users will like / dislike:** Like: "settle as a family" makes a trip with couples fair. Dislike: the admin-only wall (a member cannot say "put us together"), menus inside menus, unexplained ½. Splitwise has no families; Tricount handles it by letting you give a person "2 shares", which is simpler than a separate screen.
- **Improve / add / remove:** Swap the family sheet for `OverflowMenu` (Share statement, Rename, Delete). Replace `familyEmoji` with a neutral group icon. Add `EmptyStateCta` ("Group people who pay together"). Make the "counts as child" row a toggle with words ("Half share") instead of a glyph. Remove the Cancel buttons duplicated beside the sheet close X (`:471-476`, `:581-586`, `:665-670`).
- **Priority fixes:**
  - P0 none.
  - P1 `families.tsx:427-479,374` replace the family-menu `Sheet` with `OverflowMenu` anchored with `useRowAnchors`, sections: share, rename, delete (red last).
  - P1 `packages/core/src/group/families.ts:28-30` and `families.tsx:253` return a neutral icon instead of a family-shaped emoji.
  - P1 `families.tsx:356-423` add an empty state with an explanatory line and one Create family button when there are no families (and a read-only line for non-admins).
  - P1 `families.tsx:213,389` replace "✓" / "½" with i18n words and labels read by screen readers.
  - P2 `families.tsx:326-344,615-624` use the header action component and `EditTextSheet`/shared input; drop raw radius and 16px font.
  - P2 `families.tsx:374` give each family's menu button a label with its name.
  - P2 `families.tsx:236` pass viewer/blocked context to the avatar name.

### /group/[id]/settings — group settings: identity, currencies, roster, notifications, archive/leave/delete

- **Good:** Delete is admin-only and the dialog lists the real open debts, says it is for everyone, and relabels to "Delete anyway" (settings.tsx:713-734, 1902-1913). Archive is Undo-able via toast and gives an Unarchive path (settings.tsx:614-640, 651-653). Leaving with a balance routes to settle-first with "Leave anyway" (settings.tsx:598-601, 1846-1864). Last company owner is blocked with a reason (settings.tsx:589-595). Remove member mirrors the member page confirm, shows open balance and hands over to re-split (settings.tsx:822-863). Header ⋮ and row ⋮ both use `OverflowMenu` (settings.tsx:1882, 2074). Skeleton and not-found states exist (settings.tsx:536-540).
- **Bad:**
  - Errors are drawn green. `status` is shown with `tone="positive"` whatever it holds, including `friendlyError`, leave failures and "last owner" (settings.tsx:1147-1150; set at 469, 493 region, 580, 858, 872, 909-911). A failed leave or role change reads as success-coloured text at the top of a scrolled page.
  - "Saved" is deliberately hidden (settings.tsx:1145-1147), and the toggles for simplify debts, mute and favourite fire with no `onError` and no feedback at all (settings.tsx:1667, 1683, 1723). If the write fails or is refused, the switch just looks wrong. This is the "silent failure" the owner rule warns about.
  - Archive's `updateGroup.mutate` has no `onError` (settings.tsx:623-637) and `unarchive` has none (settings.tsx:651-653), so a refused archive does nothing visible.
  - Archive, Leave and Delete live behind the page-header ⋮ and again behind an "Exit actions" row that opens the same `OverflowMenu` (settings.tsx:1081, 1730-1735, 1882-1915). Two doors, one menu. Archive is also offered to non-admins (settings.tsx:1886-1894); whether the server lets a non-admin archive for everyone is unverified (the `archived_at` is a group column).
  - Every member sees edit-name pencil, cover camera, group-type, tag and dates rows (settings.tsx:1187-1241, 1258-1291, 1368-1382) but only `canChangeCurrency` checks `isAdmin` (settings.tsx:550). A non-admin's rename/type change goes through `updateGroup.mutate` with no `onError` (settings.tsx:423, 1787-1790). Whether the server refuses it is unverified.
  - The page is long and mixed: cover, name, type pill, dates, other currencies, families, tag, import, export, roster with ⋮, split/share mode, simplify, mute, duplicate, favourite, exit (settings.tsx:1179-1738). That is 15+ rows for "granny-simple". Tag, favourite and duplicate are rare.
  - Hand-drawn pieces: a 40dp capsule trailing for group type with `radius.pill` (settings.tsx:1270-1288), custom admin and family pills instead of `Badge` (settings.tsx:1559-1591), custom camera badge (settings.tsx:1199-1215), `tint = hex+'24'` alpha string concat (settings.tsx:772), raw `paddingHorizontal: 14` (settings.tsx:1391, 1445). Two row components imported under two names (`PlainListRow` and `ListRow`, settings.tsx:21, 51). Not `ListCard`/`ListItem`.
  - Roster subtitle shows "no UPI ID yet" for every non-ghost member (settings.tsx:1543, 1545) Neutral wording is needed for US/UK/UAE/AU.
  - Header ⋮ is a bare `Pressable` with `hitSlop: 10` and no minimum size (settings.tsx:1075-1083). `isAdmin` ignores `left_at` (settings.tsx:547-549) so a departed admin row still counts (unverified effect).
  - Delete error is only visible inside the "Group actions" card, which is hidden for a company until "More settings" opens (settings.tsx:1627, 1742). The refused delete for a company can be invisible.
  - Duplicate members surface: roster here and on `/members`, plus add via the `addOpen` sheet and the members add form (settings.tsx:1917-2046). Three add flows total.
- **Users will like / dislike:** Like: delete tells you who owes what; archive has Undo; mute is per person. Dislike: the sheer length, silent failures. Splitwise puts these in a short settings list (edit, members, simplify, delete/leave); Tricount hides most of this under 3 rows.
- **Improve / add / remove:** Remove the second "Exit actions" row (keep the header ⋮) or the ⋮, not both. Remove the Tag row, the Duplicate row and the Favourite row from the main page (move favourite to the group's long-press/menu). Show errors in a `Callout tone="negative"` and give toggles an `onError` rollback toast ("Could not save; try again", never "server refused"). Hide edit controls from non-admins if the server blocks them. Group the roster into a "Members" row that goes to `/members` (and move Remove/Role there) instead of rendering the full list a third time.
- **Priority fixes:**
  - P0 none confirmed. Closest: `settings.tsx:1147-1150` errors rendered as `tone="positive"` is a clear defect but not data loss, so P1.
  - P1 `settings.tsx:1147-1150` use `negative` tone/`Callout` for error statuses (split `status` into `{text, ok}`).
  - P1 `settings.tsx:1667,1683,1723,623,651` add `onError` to simplify/mute/favourite/archive/unarchive writes with a calm retry message.
  - P1 `settings.tsx:1730-1735` drop the duplicate "Exit actions" row; keep the header ⋮.
  - P1 `settings.tsx:1886-1894` hide Archive from non-admins if the server refuses it (unverified).
  - P1 `settings.tsx:1543,1545` neutral "No payment details yet" instead of "no UPI ID yet".
  - P2 `settings.tsx:1368-1382, 1703-1710` remove Tag and Duplicate rows from the default view.
  - P2 `settings.tsx:1559-1591` use `Badge` for Admin and family, delete the hand pills.
  - P2 `settings.tsx:1742` also show `deleteError` for a company when "More settings" is closed.

## Top 10 across this slice

1. **P0. Editing an expense can silently rewrite it from a stale draft.** `group/[id]/add-expense.tsx:899-943,1417-1442`. The form saves a draft 300 ms after it opens and clears it only on Save. Open Edit, go back, open Edit again and save: payment method becomes Cash, an Event deposit loses its flag and balance, and another member's newer edit is reverted with no conflict. Fix: clear the draft on Back and ignore a draft older than the saved version.
2. **P0. Itemised bills are dated in UTC.** `group/[id]/itemize.tsx:520`. A US dinner split after about 7pm is filed under tomorrow; an early-morning save in India or Australia under yesterday. Fix: `todayIso()`.
3. **P0. The member page shows each share in the wrong currency.** `group/[id]/member/[memberId].tsx:1106-1111`. A share from a foreign-currency bill is printed with the group's currency. Fix: use the expense's own currency.
4. **Failures look like success in group settings.** `group/[id]/settings.tsx:1147-1150` draws every error in the green "positive" tone, and the simplify, mute, favourite and archive switches have no error path at all (`:1667`, `:1683`, `:1723`, `:623`, `:651`). Fix: negative tone, and one shared `onError` toast.
5. **India-only wording reaches every country.** "no UPI ID yet" under each member (`group/[id]/index.tsx:1496,1503`, `members.tsx:449,454`, `settings.tsx:1543,1545`); "UPI ID for this group" with a UPI-only validator that rejects a Venmo or PayID handle (`member/[memberId].tsx:1165`); `'INR'` and `'Asia/Kolkata'` fallbacks in at least nine files. Fix: neutral copy, `payableAt` rails, `fallbackCurrency()`.
6. **A "they paid you" claim is easy to miss, then confirms itself.** In trip and friends groups it is a second hero slide behind a sideways swipe (`components/GroupHero.tsx:375,516-618`) and auto-confirms after 7 days (`:73`). Fix: show it on the first slide, as household groups already do (`group/[id]/index.tsx:2311`).
7. **Add expense is long and jumps screens.** Seven cards, currency asked twice (`add-expense.tsx:2123`, `:2834`), and "Split by item" replaces the form with another route (`:2320`, `:2536`). Fix: one "More" row for the second card, remove the Currency row, keep itemising in the flow.
8. **Three screens are unreachable and one feature is lost with them.** `PLAN_HIDDEN = true` (`group/[id]/index.tsx:200`) hides `/plan`, and `/recap` and `/map` are linked only from it (`plan.tsx:841`, `:535`). A trip budget can no longer be set or read after create. Fix: delete recap and map, and move the trip budget into `/budget`, or bring Plan back.
9. **The form "reference" does not follow the standard.** `new-group.tsx` has its own header (`:1786`), 22pt shadowed cards (`:1758`), a gradient capsule Create button (`:1975`) and a blue that is not the brand indigo (`lib/specPalette.ts:6`). `families.tsx:427-479` opens a ⋮ in a bottom sheet, which the standard forbids. Fix: move both to `PlainHeader`, `StandardCard`, `Button`, `OverflowMenu`, then make the doc and the code agree.
10. **A misread receipt line cannot be corrected.** `group/[id]/itemize.tsx:710-728` only lets the user delete and retype a scanned line, the most common step after a scan. Fix: tap a line to edit its name and amount.

## Cross-screen patterns

- **Hand-drawn headers.** About half the slice draws its own back button and title instead of `PlainHeader` / `ScenicHeader`: new-group, invite, members, member, departed, expense detail, itemize, simplify, pending, import steps, recap, plan, recurring, recurring-edit, map, calendar, add-expense (photo banner). Pending and itemize close with an "X" where the rest use a back chevron.
- **Hand-drawn rows and cards.** `Card` from `@waves/ui` with manual dividers stands in for `StandardCard` and `ListCard` + `ListItem` on most screens. Even the group screen mixes both: standard rows on Expenses, custom rows on Balances (`group/[id]/index.tsx:643-671`).
- **Literals.** Hex and `rgba` colours, `borderRadius: 999/16`, raw font sizes and capsule buttons recur (`index.tsx:2268-2273`, `GroupHero.tsx:255`, `SettleBody.tsx:517,808,1533`, `invite.tsx:514-517`, `new-group.tsx:2000`).
- **India defaults.** `'INR'` (`index.tsx:800,815`, `add-bills.tsx:63`, `budget.tsx:35`, `income-edit.tsx:48`), `'Asia/Kolkata'` (`index.tsx:1919`, `expense/[expenseId].tsx:491`, `plan.tsx:137`, `new-group.tsx:128`), UPI wording, rupee-sized examples and thresholds (`itemize.tsx:682`, `ComingUpHome.tsx:32`).
- **Dates read as UTC.** `itemize.tsx:520` writes a UTC day; `member/[memberId].tsx:1096-1099` and `index.tsx:525` read a calendar date through local or mixed zones. Use `todayIso()` to write and a UTC-pinned formatter to read.
- **Silent failures.** Many `mutate` calls have no `onError`: settings switches, confirm-all on pending (`pending.tsx:126`), mark-paid on the calendar, the replaced-entry delete in itemize (`itemize.tsx:532`). No screen shows "server refused" wording; the sync banner uses specific reasons.
- **The same thing behind several doors.** Two member lists (members screen and settings), three add-someone flows, five ways to send an invite, "who pays whom" three times on Balances, currency twice on add-expense, insights and recap showing the same totals, plan and budget both holding a budget.
- **Route jumps inside a flow.** add-expense to itemize and to invite, the trip nudge to settings, ⋮ "Settle up" through a redirect route (`index.tsx:1247`), Balances rows out to the cross-group person page.
- **Hidden or dead code still shipping.** Company branches in `new-group.tsx`, `PLAN_HIDDEN`, `GROUP_REPEAT_HIDDEN`, the unreachable recap and map screens, dead deleted-row branches in the feed.
- **Destructive or one-way actions without a question.** Admin role flips on one tap (`member/[memberId].tsx:645-658`), income and plan items delete at once, a recurring rule's several payers collapse to one on a single pick (`recurring-edit.tsx:452-458`).
- **Small tap targets.** Text-only links and 24–36dp icon buttons under the 40dp rule on new-group, itemize, plan, insights, recurring-edit and the group Balances tab.
- **Missing states.** No empty state on families, bare text on clone-group, a spinner that may never end on invite for an unknown group, "member not found" shown while loading on departed.

## Status (1 Dec 2026, re-checked)

57 of 106 P1s fixed, 6 owner decisions, 43 still open.

- new-group.tsx:229 `ledgerMode` still starts at 'split'; not seeded from the source group when cloning.
- new-group.tsx:409 unreachable Company currency and rate code (`pickingCompanyCur`, `companyRate`) still there.
- add-from-another-group.tsx:121 people are de-duplicated only on send, so the same person can still show twice in the list.
- add-from-another-group.tsx:284 rows are a hand-built Pressable, not `StandardCard`/`ListItem`.
- components/GroupHero.tsx:367 an incoming payment claim is still only the second slide, not shown on the first.
- app/group/[id]/index.tsx:1280 classic ⋮ menu still has no Members, Import or Export rows.
- app/group/[id]/index.tsx:1682 "Who pays whom" capsule still shown even when the transfers are already listed.
- app/group/[id]/index.tsx:1300 ⋮ "Settle up" still routes to `/settle` instead of `setTab(Tab.Balances)`.
- lib/householdEntries.ts:47 household entries still route via `/settle` (also :86), not `settleHref(groupId)`.
- app/group/[id]/expense/[expenseId].tsx:1540 still the scenic header for household/calm groups.
- app/group/[id]/expense/[expenseId].tsx:1207 duplicate "Paid by" card still shown for multi-payer bills.
- app/group/[id]/add-expense.tsx:1433 draft still omits payment method, picked date/time, sub-event, deposit fields and repeat.
- app/group/[id]/add-expense.tsx:905 no "Restored what you typed · Discard" line when a draft seeds a new expense.
- app/group/[id]/add-bills.tsx:101 rule id still seeded with `anchorDate`, so a retry can duplicate.
- app/group/[id]/members.tsx:118 no `EmptyCard`/skeleton for loading or a group of one.
- app/group/[id]/member/[memberId].tsx:883 ⋮ still only navigates to settings, no `OverflowMenu`.
- app/group/[id]/member/[memberId].tsx:872 hand-drawn header with pills, not `PlainHeader`.
- app/group/[id]/departed/[memberId].tsx:295 hero still uses `#FFFFFF` and text-shadow literals, not the calm header.
- app/group/[id]/departed/[memberId].tsx:412 all four split modes still shown by default.
- app/group/[id]/invite.tsx:63 112dp illustration still pushes the QR and Share down.
- app/group/[id]/invite.tsx:477 channel row and Share button are still two separate actions.
- app/group/[id]/invite.tsx:506 brand hexes and `#ffffff` literals still used.
- components/settle/SettleBody.tsx:959 private `Card`/`Tile` instead of `StandardCard`/`ListCard`.
- app/group/[id]/simplify.tsx:340 read-only on/off card still shown, not a one-line summary plus link.
- app/group/[id]/simplify.tsx:153 rows are not `ListCard`/`ListItem`.
- app/group/[id]/money.tsx:67 Members, Categories and All-actions tiles still in the list.
- app/group/[id]/month.tsx:69 `currency`/`month` params unguarded; a bad deep link renders a broken total.
- app/group/[id]/month.tsx:182 per-day `StandardCard`+`ListRow` instead of `ListCard`+`ListItem`.
- app/group/[id]/insights.tsx:564 duplicate Top-categories card and second "See all" still there.
- app/group/[id]/insights.tsx:496 shadowed pill dropdown instead of `SegmentedPills` (6 | 12).
- app/group/[id]/recap.tsx:111 uses plain `Card` and no `useViewerId`; only the header was moved to `PlainHeader`.
- app/group/[id]/plan.tsx:460 items are added with no planned amount, so the "Planned" card cannot fill.
- app/group/[id]/budget.tsx:41 no this-month spend against the ceiling (no budget bar).
- app/group/[id]/budget.tsx:70 amount shown with `formatMinorInput`, not locale currency formatting.
- components/home/MoneyCalendar.tsx:243 previous months still disabled (`prevDisabled={month <= current}`).
- app/group/[id]/recurring-edit.tsx:451 picking a payer still replaces existing multi-payer data silently.
- app/group/[id]/recurring-edit.tsx:471 repeat sheet `onChange` drops `next.interval`.
- app/group/[id]/export.tsx:185 ad is requested before the file is built, so a build failure costs a view.
- app/group/[id]/import.tsx:232 People step auto-skips only for known layouts, not when `matchByName` maps every name.
- app/group/[id]/families.tsx:210 "✓" / "½" glyphs still used instead of words.
- packages/core/src/group/families.ts:28 `familyEmoji` still returns family-shaped emoji.
- app/group/[id]/settings.tsx:1777 duplicate "Exit actions" row kept beside the header ⋮.
- app/group/[id]/settings.tsx:1938 Archive still offered to non-admins.
