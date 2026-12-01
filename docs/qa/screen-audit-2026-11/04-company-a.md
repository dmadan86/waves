# Screen audit 04: Company (part A)

Read-only product, UX and code audit, 2026-12-01, branch `release/1.3.4`. Nothing was run on a device; every finding is from reading the code.

Path shorthand: `A/` = `apps/mobile/src/app/group/[id]/`, `C/` = `apps/mobile/src/components/company/`, `L/` = `apps/mobile/src/lib/`. Line numbers are from the files as read on this date.

How Company mode is entered: `A/index.tsx:2399` returns `CompanyHome` for a company group, which picks Vendor / Owner / Manager / Employee home by role (`C/CompanyHome.tsx:14-20`). It has no `ready` check, so until the member rows load an owner falls through to `EmployeeHome` (P2, likely a brief flash on cold start).

---

### new-company — create a company (name, currency, optional logo)

- **Good:** Three inputs and one button; currency defaults from the device, no India assumption (`new-company.tsx:73-74`). Logo upload failure degrades to a toast, the company is still created (`:88-90`). Paywall and ad-gate cancel are handled quietly (`:97-101`).
- **Bad:** The button is disabled only while `createGroup.isPending` (`:205`), but `submit` first awaits a network call, `fetchSlotStatus()` (`:62-64`); a second tap in that window starts a second create. No busy state on the button during that wait. The name field is a hand-drawn bordered box with `borderRadius: 12` and a hand-sized 13sp label (`:116-128`) instead of `SectionLabel`/`FormCard`; the `DetailRow`s have no brand tint or `dense` (`:146-160`) as the form standard requires.
- **Users will like / dislike:** Owners will like that it is faster than Zoho Expense or Expensify onboarding (no org wizard). They will dislike that nothing says what happens next (invite team) and that the industry/tag pack is only offered later, inside Add entry.
- **Improve / add / remove:** Add one muted line under the button ("Next: invite your team"). Keep the logo row collapsed as is.
- **Priority fixes:**
  - P1 `new-company.tsx:57-68,205`: set a local `busy` flag before `fetchSlotStatus()` and disable the button on it, so a double tap cannot create two companies.
  - P2 `new-company.tsx:116-128`: use the form standard's label and field instead of a raw box and radius.
  - P2 `C/CompanyHome.tsx:16-20`: render nothing (or a skeleton) until `view.ready` so an owner never sees the employee home first.

### group/[id]/company-entry — add an expense, bata, advance, wages or reimbursement

- **Good:** One screen, the fields follow the type; the most-used tag is pre-selected (`A/company-entry.tsx:133`); policy and duplicate hints are inline, never a modal (`:754-767`); date limits come from the same rule the server enforces (`:281-283`); "Add another / Done" keeps bulk entry on one screen (`:1045-1056`); an employee sees no person picker (`:792`).
- **Bad:**
  - Duplicate entries: after `add.mutateAsync` resolves, `isPending` is false while photos upload (`:403-407`), and `saved` is only set afterwards (`:415`), so the header Save is live again for the whole upload (`:511-512`). A second tap writes a second entry with a new UUID (`:396`).
  - Save lives in a header that is inside the `ScrollView` (`:495-529`); on a long form it scrolls away, there is no bottom Save, and the error text is pinned at the bottom (`:1027-1031`), away from the button.
  - Photos are uploaded online-only right after save; offline, `flush` throws, a dialog shows and the photos are dropped (`:405-413`). Field staff are often offline.
  - Wrong error when GST is larger than the total: `valid` is false (`:304`) but the message chain has no `gstTooBig` branch and shows "Enter an amount" (`:336-348`).
  - Mileage is kilometres only: "Distance (km)", "Rate per km", `distanceKm` (`:595-603`; strings `i18n/index.ts:11944-11948`). US and UK use miles.
  - GST rate chips (0/5/12/18/28 %) are hardcoded (`:821`) and sit in the main form while vendor, GSTIN and GST amount sit under "More options" (`:955-1010`); one topic in two places. A chosen rate cannot be cleared.
  - Wages and Bata (for an admin) are hidden under "More options" (`:461-463,934-942`); when chosen, neither top tile is selected.
  - "Add another" keeps the chosen site while closing More (`:307-332` does not reset `projectId`), so the next entry is silently tagged to it.
  - Small targets: Save is 36dp tall (`:515`), camera button 34dp with no `hitSlop` (`:851-853`). The employee picker is a plain option dialog with no search (`:254-265`).
- **Users will like / dislike:** Employees will like the speed (amount, tag, save) and the privacy line. Owners will dislike hunting for Wages, and that there is no receipt scan (Expensify SmartScan, Zoho autoscan) and no edit after save.
- **Improve / add / remove:** Move Save to a pinned bottom button (as bill-form does). Put Wages/Bata in the same chip row as Advance/Reimbursement. Keep GST in one collapsed block. REMOVE the dashed "Add receipt" row or the camera icon; two controls add a photo (`:845-861` and `:911-916`).
- **Priority fixes:**
  - P0 `A/company-entry.tsx:397-415,511-512`: hold a local `saving` flag from tap until `setSaved`, and disable Save on it.
  - P1 `A/company-entry.tsx:502-529`: pin Save at the bottom, next to the error text.
  - P1 `A/company-entry.tsx:405-413`: queue receipt photos for upload when the entry syncs instead of dropping them offline.
  - P1 `A/company-entry.tsx:595-603`: label and store distance in the region's unit (mi for US/UK), keep km elsewhere.
  - P1 `A/company-entry.tsx:336-348`: add the `gstTooBig` message.
  - P2 `A/company-entry.tsx:307-332`: reset `projectId` (or show the site chip) on "Add another".
  - P2 `A/company-entry.tsx:461-463`: show Wages and Bata beside Advance, not under More.
  - P2 `A/company-entry.tsx:515,851`: 40dp minimum on Save and the camera button.

### group/[id]/company-entry-view — one entry: status, photos, approve / reject / remove

- **Good:** Status is words plus icon plus colour (`A/company-entry-view.tsx:101-110,222-226`); approve sends `expectedVersion` (`:348`); reject needs a note; frozen entries explain why (`:393-397`); a decision toasts and returns to the list (`:116-120`); the privacy line says who can see it (`:437-439`).
- **Bad:** There is no edit. `useUpdateCompanyEntry` exists (`data/companyEntries.ts:345`) but nothing calls it, so a typo means remove and re-add (losing photos), although `docs/company-expenses.md` says employees may edit. Not-found is a bare caption (`:442-446`) and loading is a blank body. The photos card vanishes while the entry is unsynced with no explanation (`:311`). Approve is disabled while pending with no reason shown (`:339-341`). A one-sided route prints "Chennai - " (`:190-192`). The wage-correction note embeds the raw ISO date (`:405-407`). Who approved and when is never shown, though `reviewedBy`/`reviewedAt` sync. Remove is a hand-drawn red button (`:373-391`).
- **Users will like / dislike:** Approvers will like one-tap approve and the "Over policy" row. They will dislike returning to the list after every decision (Expensify and Zoho move to the next claim). Employees will dislike having no edit.
- **Improve / add / remove:** Add "Edit" (reuse the add form with the entry as seed). Show "Approved by X on date". After a decision, open the next submitted entry if any.
- **Priority fixes:**
  - P1 `A/company-entry-view.tsx:372-392`: add an Edit action wired to `useUpdateCompanyEntry` for non-frozen own entries.
  - P2 `A/company-entry-view.tsx:442-446`: use `EmptyCard` for not-found and a loading state before `view.ready`.
  - P2 `A/company-entry-view.tsx:311`: show "Photos can be added once this has synced" instead of hiding the card.
  - P2 `A/company-entry-view.tsx:190-192,405-407`: format the route and the date properly.

### group/[id]/company-bills — list of estimates and bills

- **Good:** Search, four filters and an unpaid view; "Syncing" shows while a number is not assigned (`A/company-bills.tsx:208`); part-paid rows show what is left (`:222-224`); the + opens an anchored `OverflowMenu` (`:290-302`).
- **Bad:**
  - The "Total" tile sums every live document (`:61`), so an estimate and the bill it was converted into are both counted, and declined estimates count too.
  - The tiles ignore the filter and search, show zeros while loading, and are not tappable (`:171-201`).
  - Three coloured tiles (green, amber, blue) break the one-accent rule; the empty state is a 120dp decorative circle with two side-by-side buttons (`:236-287`), not `EmptyCard` with one full-width button.
  - "No match" is bare text with no "Clear filters" (`:233-234`). A non-admin gets a blank screen with no header (`:91`).
  - Four segments with icons are wrapped in a horizontal scroller (`:155-170`); the list is `docs.map` in a `ScrollView`, not virtualised (`:204`), with no sort or month grouping. The search input has no accessibility label (`:140`).
- **Users will like / dislike:** Owners will like estimates and bills in one place with unpaid at a tap (Khatabook-style). They will distrust the totals once they spot the double count, and will miss overdue ageing and a "remind" action.
- **Improve / add / remove:** REMOVE the "Total" tile; keep Unpaid and Received, and make Unpaid tap to the unpaid filter. Use `SummaryCard`.
- **Priority fixes:**
  - P1 `A/company-bills.tsx:58-66`: count bills only (or exclude converted and declined estimates) in the total.
  - P1 `A/company-bills.tsx:236-287`: replace the illustration with `EmptyCard` and one full-width "Create bill".
  - P2 `A/company-bills.tsx:91`: show a header and a "no access" line instead of `null`.
  - P2 `A/company-bills.tsx:233-234`: add "Clear filters".
  - P2 `A/company-bills.tsx:204`: use `FlashList` with `ListItem position`.

### group/[id]/company-bill-form — create or edit an estimate / bill

- **Good:** Live totals; discount in amount or percent, stored as an amount (`A/company-bill-form.tsx:174`); "paid / part paid / unpaid" at creation (`:742-777`); the error is pinned above the buttons (`:779-788`); row ⋮ uses anchored `OverflowMenu` (`:845-861`); client picker prefills name and phone.
- **Bad:**
  - A failed payment at creation is swallowed (`:239-242`): the owner chose "Paid", the bill opens as Unpaid, nothing is said.
  - No keyboard handling at all (`:375-383`): no `KeyboardAvoidingView` or `automaticallyAdjustKeyboardInsets`, so notes, the last item and the part-paid amount sit under the iOS keyboard.
  - No tax line (VAT / GST / sales tax) and no due date, in any market.
  - The customer block starts collapsed (`:139`), so a new bill shows "Select customer" and the required name field is hidden when validation fails.
  - Bill vs estimate is switched from the ⋮ menu (`:314-324`) and the default with no `type` param is estimate (`:135`); "Save & share", the main job, is also hidden in ⋮ (`:309-313`) while a redundant Cancel takes a third of the bottom bar (`:819-833`).
  - Editing an existing doc and picking another client changes the name but never the link (`:206` drops `clientId` when `doc` is set), so it stays in the old client's history.
  - Quantity is not normalised (`:628`); "1,5" parses to 0 and the line silently becomes 0.
  - Blank screens: `!view.canUse` (`:70`) and a converted estimate (`:78`) return `null`; not-found is a bare `Text` (`:75`).
  - Hand-drawn everything: cards (`:273-277`), buttons (`:798-833`), a pill group instead of `SegmentedPills` (`:284-291,749-766`), 800-weight headings. The status picker is an `OverflowMenu` at the top corner with four identical icons and no tick (`:836-844`). The discount toggle's accessible name is just "%" (`:651-668`).
- **Users will like / dislike:** Owners will like how quick a two-line bill is compared with Zoho Invoice. They will dislike the missing tax and due date (Vyapar, Khatabook and Zoho all have them) and losing a long form on an accidental back.
- **Improve / add / remove:** REMOVE Cancel; make the bottom bar "Save" plus "Save & share". Show a Bill | Estimate `SegmentedPills` at the top for new docs. Open the customer block by default on a new doc. Add an optional tax % row (label by region).
- **Priority fixes:**
  - P1 `A/company-bill-form.tsx:239-242`: surface the failed payment (toast on the bill screen) instead of `.catch(() => undefined)`.
  - P1 `A/company-bill-form.tsx:375`: add keyboard avoidance.
  - P1 `A/company-bill-form.tsx:139`: start `openCustomer` true when there is no name.
  - P1 `A/company-bill-form.tsx:798-833`: replace Cancel with "Save & share".
  - P2 `A/company-bill-form.tsx:206`: send the new `clientId` on edit when the client changed.
  - P2 `A/company-bill-form.tsx:628`: run `normaliseDecimalInput` on quantity.
  - P2 `A/company-bill-form.tsx:70,78`: never return `null`; show the header and a message.
  - P2 `A/company-bill-form.tsx:172-176`: add an optional tax line and a due date.

### group/[id]/company-bill — one estimate / bill: status, actions, payments, timeline

- **Good:** Clear status pill with icon and words (`A/company-bill.tsx:337-352`); who created and who closed it; a "next action" card that follows the status (`:253-262,470-564`); PDF share deletes the temp file afterwards (`:66-72`); UPI QR is correctly limited to INR (`packages/core/src/company/billUpi.ts:17`, prompt gated at `:573`); record-payment sheet defaults to the amount due (`:547`).
- **Bad:**
  - A payment cannot be undone: there is no reverse hook (`data/companyDocuments.ts` has save, status, convert, record, void only) and Delete is hidden once `paidMinor > 0` (`:214`). One wrong "Mark received" locks the bill for good.
  - The error text is the last element of the scroll (`:704-708`), below the timeline; a failed Convert or Mark sent at the top shows nothing on screen.
  - "Edit" appears four times: ⋮ (`:207-211`), "Add item" (`:397-402`), discount "Add" (`:434-440`) and the quick action (`:593-599`); the two "Add" pills only open the edit form.
  - `busy` includes `suspended` (`:111-117`), so a read-only company cannot even share or print its own bills (`:590,611`).
  - Payment date has no upper bound (`:183-189,728-735`); a future date is accepted.
  - Blank screen for a non-admin (`:192`); bare not-found text (`:197`).
  - Four local button components (`Tile`, `SmallPill`, `ActionButton`, `QuickAction`, `:810-948`) plus a hand-drawn timeline; raw sizes throughout. Convert to bill has no confirmation (`:530-535`). "Mark sent" does not send anything; sharing is a separate button.
- **Users will like / dislike:** Owners will like share-as-PDF with the QR, and the timeline. They will dislike that there is no payment reminder (Khatabook's core feature) and that outside India the PDF carries no way to pay.
- **Improve / add / remove:** REMOVE the "Add item" and discount "Add" pills, and hide the Discount row when it is zero. Offer "Mark as sent?" after a successful share of a draft estimate. Add "Remind" for unpaid bills (share text with amount left).
- **Priority fixes:**
  - P1 `A/company-bill.tsx:214,460-461`: list payments with a remove action (needs a reverse-payment mutation) so a mistake can be fixed.
  - P1 `A/company-bill.tsx:704-708`: show errors as a toast or pinned above the body.
  - P2 `A/company-bill.tsx:111-117`: keep Share PDF and Print enabled when suspended; they only read.
  - P2 `A/company-bill.tsx:397-402,434-440`: remove the duplicate edit entry points.
  - P2 `A/company-bill.tsx:183-189`: set `maximumDate` to today for a payment.
  - P2 `A/company-bill.tsx:192`: header plus message instead of `null`.

### group/[id]/company-calendar — month grid plus agenda of leave, money, work and birthdays

- **Good:** One screen with every form as a sheet, so no route jumps (`A/company-calendar.tsx:115-155`); filters by kind; money items open their own screen (`C/CompanyCalendarAgenda.tsx:78`); month titles and weekday names come from `Intl`.
- **Bad:**
  - Under every agenda row there is a ghost button labelled "Add" (`t.calendar.add`) that opens the row's remove / withdraw menu (`C/CompanyCalendarAgenda.tsx:222`, `more()` at `:86-121`). For rows with no options it does nothing. The removals run with no confirmation and no error handling (`:95,102,110,117`).
  - "Upcoming" uses the UTC date (`C/CompanyCalendarAgenda.tsx:51`): in Sydney before 10am yesterday's items still show; in the US evening today's items are already hidden.
  - The week always starts on Sunday and Sat/Sun are always red (`C/CompanyCalendarGrid.tsx:90-99`); the standard says week start follows the region.
  - The month title shows "▾" but is not pressable (`C/CompanyCalendarGrid.tsx:71`); the ‹ › buttons are bare glyphs with no `hitSlop`.
  - Dead taps: an event or holiday row does nothing for a non-owner (`A/company-calendar.tsx:106-111`); a leave row does nothing unless it is pending and the viewer can decide (`:142-146`).
  - "Upcoming" only looks inside the month on screen (`A/company-calendar.tsx:53`), so on the 30th it is empty although next week has items.
  - Five segments in a wrapping row (`A/company-calendar.tsx:73-85`; the rule is 2 to 4, fitting 360dp). The add chooser is bare text rows with no icons or roles (`C/CompanyCalendarSheets.tsx:160-170`); half-day is a text toggle with " ✓" appended (`:717-722`). The empty text has identical branches (`C/CompanyCalendarAgenda.tsx:169`).
- **Users will like / dislike:** Owners will like wages due, vendor bills, leave and birthdays on one calendar; no expense competitor has that. Employees will be confused by the "Add" buttons and by rows that do not open.
- **Improve / add / remove:** REMOVE the per-row button; put a trailing ⋮ on rows that have options. Drop the "▾". Merge Money and Work filters only if 360dp wraps.
- **Priority fixes:**
  - P0 `C/CompanyCalendarAgenda.tsx:222`: replace the "Add" button with a row ⋮ shown only when options exist, and confirm before remove.
  - P1 `C/CompanyCalendarAgenda.tsx:51`: use `todayIso()` (local) instead of `new Date().toISOString()`.
  - P1 `C/CompanyCalendarGrid.tsx:90-99`: use `weekStartForRegion` for the first column and weekend colouring.
  - P1 `A/company-calendar.tsx:103-111`: give rows `onPress` only when something opens; show a read-only sheet for own leave.
  - P2 `C/CompanyCalendarGrid.tsx:71`: remove the inert caret (or open a month picker).
  - P2 `A/company-calendar.tsx:53`: feed "Upcoming" the next 30 days, not the visible month.
  - P2 `C/CompanyCalendarSheets.tsx:160-170,717-722`: use `ListRow` with icons and a real `Toggle`.

### group/[id]/company-leave-policy — leave types and how they accrue

- **Good:** Read-only for non-owners (`A/company-leave-policy.tsx:276-284`); one sheet for add and edit; "empty means no limit" is consistent (`:40,165,172`); a parked type is labelled.
- **Bad:**
  - Remove deletes a leave type on one tap with no confirmation, in a row of three equal buttons beside Cancel and Save (`:178-189`). Neither `save.mutate` nor `remove.mutate` has an error handler (`:186,199-213`).
  - A red error callout shows the moment "Add leave type" opens, because the name is empty (`:112-118,177`).
  - Accrual must be a multiple of 0.25 per month and at most 5 (`:114`), while the message says "steps of 0.5" (`i18n/index.ts:9691`). There is no yearly grant: UK statutory 28 days a year is 2.33 a month and cannot be entered; UAE's 30 days a year (2.5) works only by luck.
  - `<Screen>` keeps its default top inset (`:241`) and `PlainHeader` adds the top inset again (`components/standard/HeaderBar.tsx:55`), which reads as a double inset above the title; sibling screens pass `edges={[]}`. Needs a device check.
  - Inputs have no accessibility labels (`:62,143`). The card overrides the standard padding with raw numbers (`:254`).
- **Users will like / dislike:** Owners will like carry-forward and overdraw rules that Khatabook-class apps lack. Owners outside India will dislike monthly-only accrual.
- **Improve / add / remove:** REMOVE Cancel (the sheet has a close). Move Remove to a red text button under the form with a confirm. Add "per year" as an accrual unit.
- **Priority fixes:**
  - P1 `A/company-leave-policy.tsx:181-187`: confirm before remove and say what happens to balances.
  - P1 `A/company-leave-policy.tsx:186,199-213`: add `onError` feedback.
  - P1 `A/company-leave-policy.tsx:114` and `i18n/index.ts:9673,9691`: accept a yearly figure (or any two-decimal monthly one) and make the message match the rule.
  - P1 `A/company-leave-policy.tsx:241`: pass `edges={[]}`.
  - P2 `A/company-leave-policy.tsx:112-118,177`: show the error only after the first Save attempt.
  - P2 `A/company-leave-policy.tsx:62,143`: add `accessibilityLabel` to the inputs.

### group/[id]/company-client-add — new inquiry / edit client

- **Good:** Duplicate guard while typing, with the existing customer's history and "Use this customer" (`A/company-client-add.tsx:104-198,252-255`); follow-up chips (today, tomorrow, 3 days, pick); one screen, "Save & add another".
- **Bad:**
  - The save is four sequential writes (`:310-344`) and the client id is a fresh `randomUUID()` on every attempt (`:313`). If the inquiry, note or follow-up fails, the dialog says "save failed", and a retry creates a second client.
  - "Save & add another" clears the form with no confirmation that anything was saved (`:346`).
  - No keyboard avoidance (`:425-429`); the notes field at the bottom sits under the iOS keyboard.
  - Too much for a first inquiry: five cards, about thirteen inputs (email, company, address, category, expected value, source, priority, notes) all open. "What they need" carries a required star (`:476`) but only the name is enforced (`:308`).
  - Capsule chips drawn by hand (`:352-363`, `radius.pill`), against "no capsule-shaped buttons". Priority order is Normal, Urgent, High (`:54`). Text alignment is forced by `locale.startsWith('ar')` (`:370`), which misses other RTL languages. The 52dp buttons in a padded bar are tall for the compact rule (`:648-688`).
- **Users will like / dislike:** A shop owner will like the instant "you already have this customer" card; Khatabook does not do that. They will dislike a CRM-sized form for a walk-in.
- **Improve / add / remove:** Show name, phone, need and follow-up; fold the rest under "More details". REMOVE the required star on "need" or enforce it.
- **Priority fixes:**
  - P0 `A/company-client-add.tsx:313`: create the client id once (`useRef`) so a retry updates the same client.
  - P1 `A/company-client-add.tsx:346`: toast "Saved" before `reset()`.
  - P1 `A/company-client-add.tsx:425`: add keyboard avoidance.
  - P1 `A/company-client-add.tsx:444-462,527-549,598-619`: collapse the optional fields under one "More details" row.
  - P2 `A/company-client-add.tsx:54`: order priorities Normal, High, Urgent.
  - P2 `A/company-client-add.tsx:352-363`: use `ChipRow`.

### group/[id]/company-clients — clients and inquiries list (`C/clients/ClientsList.tsx`)

- **Good:** Tabs carry counts; overdue follow-ups show in red on the row (`C/clients/ClientsList.tsx:356-361`); favourites float to the top; the empty state has one full-width button (`:291-308`); sort uses an anchored menu.
- **Bad:**
  - Three taxonomies on one screen: tabs (All / Inquiries / Quotes / Invoices, `:200-206`), the summary card (Active / Follow-up / Inactive, `:241-246`) and the filter sheet (seven statuses, `:41-49`).
  - "Add client", the main action, is hidden in the ⋮ menu together with import, quote, invoice and a link to Complaints (`:118-157`); there is no visible +.
  - Every row is its own `ListCard` (`:316,351`) although the comment promises "one divided card" (`:51`); the standard forbids a card per row. Rows are not virtualised (`:317`).
  - It is a sub-screen of More but draws the tab header with no back button (`DashHeader tab`, `:178-184`); Bills and Follow-ups, reached from the same hub, have one.
  - "No matches" has no "Clear filters" (`:309-314`). The filter chips are seven single-option `SegmentedPills` (`:437-444`). The row ⋮ holds only "Open" (same as tapping the row) and Star (`:403-412`). The summary card takes about 110dp and is not tappable.
- **Users will like / dislike:** Owners will like seeing money to receive per client. They will not find "Add client" on first use, and will not understand why a client is "Inactive" and "Quoted" at once.
- **Improve / add / remove:** REMOVE the summary card (or make its three rows tappable filters). REMOVE "Open" from the row menu and make the star a direct toggle. Add a header +.
- **Priority fixes:**
  - P1 `C/clients/ClientsList.tsx:118-157,185-195`: add a visible + for "Add client"; keep import and documents in ⋮.
  - P1 `C/clients/ClientsList.tsx:316-351`: one `ListCard` (or `position` in a FlashList) for all rows.
  - P1 `C/clients/ClientsList.tsx:178-184`: use the back header like the other More sub-screens.
  - P2 `C/clients/ClientsList.tsx:214-268`: remove or make the summary card act as a filter.
  - P2 `C/clients/ClientsList.tsx:309-314`: add "Clear filters".

### group/[id]/company-client — one client (`C/clients/ClientDetail.tsx`)

- **Good:** Call and WhatsApp one tap from the header (`C/clients/ClientDetail.tsx:423-440`); inquiries, bills, documents, complaints and notes in one place; "Done" on the follow-up is inline; remove is confirmed (`:205-211`).
- **Bad:**
  - WhatsApp opens `wa.me/<digits>` (`L/companyClients.ts:7`); a number saved without a country code (the import template's own sample is `9876543210`) opens the wrong chat or none.
  - The "Money" action opens the full bills list, not this client's, when the client has no open bill (`:166-173`); it should start a bill for this client.
  - The follow-up strip is an amber banner even when nothing is due (`:568-576`); calm rule 7 says no yellow bars.
  - "New inquiry" is offered twice (`:494-513` and `:621`).
  - Writes without error handling: stage change (`:128`), add follow-up (`:161`), remove (`:210`), add note (`:731`).
  - Lost reasons store the translated label as the value (`:131-135`), so a Tamil owner's reason reads in Tamil to an English manager. Three round header actions where the header standard allows two (`:420-455`). While loading it shows the "no match" text (`:737-740`).
- **Users will like / dislike:** Owners will like the WhatsApp shortcut and the full history. They will dislike landing on an unfiltered bills list.
- **Improve / add / remove:** REMOVE the second "New inquiry". Make the follow-up strip a quiet nudge row (plain line plus one text action).
- **Priority fixes:**
  - P1 `L/companyClients.ts:7`: add the region dial code when the number has none (as the import does) before building the link.
  - P1 `C/clients/ClientDetail.tsx:166-173`: open `company-bill-form?type=bill&clientId=…` when there is no open bill.
  - P1 `C/clients/ClientDetail.tsx:128,161,210,731`: add `onError` feedback to the four writes.
  - P2 `C/clients/ClientDetail.tsx:568-576`: restyle as a nudge row; amber only when overdue.
  - P2 `C/clients/ClientDetail.tsx:131-135`: store neutral reason codes.

### group/[id]/company-followups — open follow-ups (`C/clients/FollowUps.tsx`)

- **Good:** Grouped by overdue / today / upcoming with counts; call and WhatsApp on the row; "Done" asks the outcome and schedules the next one (`C/clients/FollowUps.tsx:40-68`).
- **Bad:**
  - "Done" runs three awaited writes with no `try/catch` (`:69-79`) and is called as `void done(task)` (`:378`); a failure is silent and can leave the task closed with no note.
  - "Not interested" marks the client lost with no confirmation (`:78-79`) and stores the translated label as the reason.
  - Add lives in a "Quick actions" card at the bottom of the list (`:395-439`); there is no header +.
  - The filter is hand-drawn 40dp capsules with `borderRadius: 20` (`:240-262`) in a horizontal scroller; the empty state is a 132×112 illustration with a 22sp title (`:272-296`).
  - Closing search keeps the query filtering the list (`:198`). The Mine / All scope is an icon-only toggle whose state is only a tint (`:201-208`). Each follow-up is its own card (`:320`).
- **Users will like / dislike:** Sales staff will like the call-then-log loop; it is quicker than Zoho CRM. They will dislike two dialogs in a row to close one task.
- **Improve / add / remove:** REMOVE the "Quick actions" card; add a header + that opens the same picker. Merge the two dialogs into one sheet (outcome plus next date).
- **Priority fixes:**
  - P1 `C/clients/FollowUps.tsx:69-79`: wrap in `try/catch` and show a failure message.
  - P1 `C/clients/FollowUps.tsx:78-79`: confirm before marking a client lost.
  - P1 `C/clients/FollowUps.tsx:198`: clear the query when search closes.
  - P2 `C/clients/FollowUps.tsx:240-262`: use `SegmentedPills`.
  - P2 `C/clients/FollowUps.tsx:272-296`: use `EmptyCard`.
  - P2 `C/clients/FollowUps.tsx:395-439`: move add to the header.

### group/[id]/company-inquiry — one inquiry (`C/clients/InquiryDetail.tsx`)

- **Good:** Small and clear: details, linked documents, then at most two buttons that follow the status (`C/clients/InquiryDetail.tsx:202-233`); "Create estimate" carries client and inquiry into the form; delete is confirmed (`:89-94`).
- **Bad:** Reject, reopen and delete have no error handling (`:69,94,231`). Reject reasons store the translated label (`:59-64`). The "not found" card also shows while loading (`:237-239`). A hand-drawn round header button with `borderRadius: 20` (`:105`).
- **Users will like / dislike:** Owners will like inquiry to estimate in one tap. Nothing here will annoy them much.
- **Improve / add / remove:** Nothing to remove.
- **Priority fixes:**
  - P2 `C/clients/InquiryDetail.tsx:69,94,231`: add `onError` feedback.
  - P2 `C/clients/InquiryDetail.tsx:59-64`: store neutral reason codes.
  - P2 `C/clients/InquiryDetail.tsx:237-239`: do not show "not found" before data is ready.

### group/[id]/company-files — shared folders, files and links

- **Good:** "Who can see" on every item with a plain hint per choice (`A/company-files.tsx:631-660`); managers edit only their own (`:93-94`); only http(s) links ever open (`:151`); size and type are checked before upload (`:133-141`); deletes are confirmed.
- **Bad:**
  - The screen draws its own header: back button plus an 18sp centred title (`:318-335`), not `PlainHeader`.
  - Inside a folder, the on-screen back returns to the root (`:321`) but Android's hardware back leaves the screen; there is no `BackHandler`.
  - Rows never show who can see an item (`:192-195`), so an owner cannot tell an owners-only file from a public one without opening Edit.
  - Three add buttons in a row (`:346-364`) against "one add control per screen"; six segments in a horizontal scroller (`:392-405`); a grid/list toggle that is not remembered (`:88,372-390`).
  - Delete items in the ⋮ menus are not red (`:207-211,224-228`). Tints are built by appending "22" to a colour (`:279`), which breaks for a non-hex token. Dates have no year (`:111-112`). Cancelling the sheet mid-upload closes it while the upload carries on (`:663`).
  - The screen is reachable only from the all-actions catalogue (`L/allActions.ts:183`); the More hub has no Files tile, and its "Statements" tile is subtitled "PDF & Excel" (`C/bar/CompanyMore.tsx:196`).
- **Users will like / dislike:** Owners will like a place for rate cards and ID copies with per-role visibility; Khatabook and Expensify have no such thing. Most will never find it.
- **Improve / add / remove:** REMOVE the grid toggle. Replace the three buttons with one header + and an `OverflowMenu`. Add a small lock icon and "Owners only" to the row subtitle.
- **Priority fixes:**
  - P1 `A/company-files.tsx:318-335`: use `PlainHeader` with the folder name as title.
  - P1 `A/company-files.tsx:321`: handle hardware back to leave the folder first.
  - P1 `A/company-files.tsx:192-195`: show visibility in the row subtitle.
  - P1 `C/bar/CompanyMore.tsx:192-222`: add a Files tile to Books.
  - P2 `A/company-files.tsx:346-364`: one + with a menu.
  - P2 `A/company-files.tsx:207-211,224-228`: `tone: 'danger'` on delete.
  - P2 `A/company-files.tsx:279`: use `withAlpha` or a theme tint.

### group/[id]/company-import — import employees, clients or vendors

- **Good:** One screen with steps in place; three sources (file, contacts, Google Sheet link); a downloadable template and an errors CSV; ids are derived so a second run adds nobody twice (`A/company-import.tsx:1-9`); row-level problems are named (`:148-166`); the picked file is deleted from cache after reading (`:210-214`).
- **Bad:**
  - Dates are read day-first only (`packages/core/src/companyImport/index.ts:229-243`): a US file's `03/04/2026` becomes 3 April with no warning, and `01/15/2026` is rejected.
  - The dial-code fallback is `+91` (`A/company-import.tsx:127`); the standard says an unknown country never defaults to India.
  - The template is English-only with Indian sample rows (`packages/core/src/companyImport/index.ts:491-498`).
  - Preview shows only counts and the first 40 problem rows as bare caption lines (`:526-556`); it never shows a sample of the rows about to be added, so a wrong column mapping is found only afterwards. There is no undo.
  - Hardware back leaves the whole flow; only the header back steps through it (`:332-340`), and `busy` does not block it mid-write.
  - The footer has no bottom safe-area inset (`:670-676`, `Screen edges={[]}`), so the button can sit under the gesture bar.
  - Contacts jump to another route (`:266`), against single-screen flows. No step indicator. A file whose header is exactly `Name,Phone` is treated as a contacts import and skips the columns step on back (`:341`). The sheet-link input has no label (`:439`).
- **Users will like / dislike:** Owners with a staff list in Excel will like this a lot; Khatabook has no employee import and Zoho's needs a desktop. They will dislike importing blind.
- **Improve / add / remove:** Show the first three "new" rows as name, phone and one more field in the preview. Add "Step 2 of 4" in the header subtitle.
- **Priority fixes:**
  - P1 `packages/core/src/companyImport/index.ts:229-243`: read ambiguous dates by the region's order and flag ambiguous ones as warnings.
  - P1 `A/company-import.tsx:127`: use the company's country, and ask when unknown, instead of `+91`.
  - P1 `A/company-import.tsx:526-556`: preview a few rows that will be added.
  - P1 `A/company-import.tsx:670-676`: add `useBottomClearance()` to the footer.
  - P1 `A/company-import.tsx:332-340`: route hardware back through `back()`.
  - P2 `A/company-import.tsx:341`: track "from contacts" in state, not by header text.
  - P2 `packages/core/src/companyImport/index.ts:491-498`: neutral sample rows in the template.

### group/[id]/company-details — company bank and contact card (`C/details/*`)

- **Good:** Screen capture is blocked while bank details are unmasked (`C/details/DetailsForm.tsx:33`); the same card serves vendors and "my details"; errors go through `friendlyError` (`:128`).
- **Bad:**
  - The form is India-shaped for everyone: IFSC, UPI, GSTIN and PAN (`C/details/DetailsForm.tsx:53-62`); there is no IBAN, SWIFT, sort code, routing number, BSB, VAT or TRN field.
  - The "Require two-step" switch sits on the bank-details page (`A/company-details.tsx:35`), and turning it off needs no confirmation (`C/twoStep/RequireTwoStep.tsx:31-43` confirms only when turning on).
  - A deep relative import into core source (`C/details/CompanyDetailsView.tsx:3`). Alignment is forced by `locale.startsWith('ar')` (`C/details/DetailsForm.tsx:89`). No loading state.
- **Users will like / dislike:** Indian owners will like the shareable card with UPI. A UK or UAE owner sees fields that mean nothing and nowhere to put an IBAN.
- **Improve / add / remove:** Pick the bank and tax fields by the company's country, with a neutral set (account name, number, bank code, tax id) as default. Move the two-step switch to company settings.
- **Priority fixes:**
  - P1 `C/details/DetailsForm.tsx:53-62`: region-driven field set.
  - P1 `C/twoStep/RequireTwoStep.tsx:31-43`: confirm before turning two-step off.
  - P2 `A/company-details.tsx:35`: move the switch to settings.
  - P2 `C/details/CompanyDetailsView.tsx:3`: import from `@waves/core`.

### group/[id]/company-more — the company "More" hub (`C/bar/CompanyMore.tsx`)

- **Good:** Four groups (Money in, Money out, Team, Books) that only show what the role can use (`C/bar/CompanyMore.tsx:77,98,113,135,175,199,208`); tiles carry live figures (to receive, to pay, to approve); the accessibility label includes the figure (`:250`).
- **Bad:** It has a Vendors tile (`:137-142`) although the standard says Vendors is its own tab, "not a More row" (`docs/design-standard.md:93`). No tile for Files, Import, Leave policy or Activity. Tiles are hand-drawn with raw gaps and padding (`:37-38,247-264`) rather than the all-actions tile. The sub-line is one line at about 100dp wide (`:303-306`), so "₹1,25,000 to receive" truncates. Departments opens a sheet while every other tile navigates (`:180`).
- **Users will like / dislike:** Owners will like the grouping by money direction; it reads better than Zoho's long menu. They will dislike hunting for Files and Import.
- **Improve / add / remove:** REMOVE the Vendors tile. Add Files to Books.
- **Priority fixes:**
  - P1 `C/bar/CompanyMore.tsx:137-142`: remove the Vendors tile.
  - P2 `C/bar/CompanyMore.tsx:303-306`: allow two lines or `adjustsFontSizeToFit` on the figure.
  - P2 `C/bar/CompanyMore.tsx:247-264`: reuse the all-actions tile component.

### group/[id]/company-activity — company activity feed (`C/CompanyActivityScreen.tsx`)

- **Good:** Opening it clears the bell dot (`C/CompanyActivityScreen.tsx:35-37`); filter options only list groups that have events (`:39-49`); non-admins are redirected by the shell (`C/bar/SectionShell.tsx:70-71`), so employees never see others' events here.
- **Bad:** Closing search hides the field but keeps the query (`:80`), and a chosen filter is not shown anywhere on screen, so the list can be filtered invisibly. "Show older" is always drawn, even when there is nothing older (`:123-141`), and is a `borderRadius: 999` capsule (`:135`). Empty is a bare caption (`:117-121`); no loading state. Amount search divides by 100 (`:57`), wrong for currencies without two decimals. The filter is a sheet of full-width buttons (`:143-164`).
- **Users will like / dislike:** Owners will like one feed across money, attendance and tasks. They will dislike a list that looks empty because of a filter they cannot see.
- **Improve / add / remove:** Replace the filter sheet with `SegmentedPills` under the header.
- **Priority fixes:**
  - P1 `C/CompanyActivityScreen.tsx:80`: clear the query when search closes, and show the active filter.
  - P2 `C/CompanyActivityScreen.tsx:123-141`: hide "Show older" when the last load added nothing.
  - P2 `C/CompanyActivityScreen.tsx:117-121`: use `EmptyCard`.
  - P2 `C/CompanyActivityScreen.tsx:57`: format with the currency's exponent.

### group/[id]/company-attendance — Team › Attendance (`C/work/TeamScreen.tsx`, `C/work/AttendanceView.tsx`)

- **Good:** Opens on the day and status the Overview was showing (`C/work/AttendanceView.tsx:69-84,93-97`); bulk mark asks before overwriting and skips people on approved leave (`:259-275`); future days and leave days are locked (`:170-181`); a filtered-empty list offers "Clear filters" through `EmptyCard` (`:331-345`); an employee gets a read-only month of their own.
- **Bad:** The picked date goes through `toISOString()` (`:244,656`); it is right only because the picker starts at local noon, and it is a day off at UTC+12 and beyond. Balances are recomputed for every person on every search keystroke (`dashboardStats` per person, `:147-154`). Bulk mark fires one `save.mutate` per person (`:274`), and only the last call's error handler runs. "Attendance is off" is bare text (`:308`). Period (day / week / month) and filters are hidden in the ⋮ menu (`:437-462`). Raw `borderRadius: 12` in six places.
- **Users will like / dislike:** Owners will like present / half / absent with a note and one-tap "mark all"; it matches Khatabook's staff book. Employees cannot check themselves in.
- **Improve / add / remove:** Show the period as `SegmentedPills` under the toolbar.
- **Priority fixes:**
  - P2 `C/work/AttendanceView.tsx:244,656`: use `isoDate(picked)` (local) as the entry form does.
  - P2 `C/work/AttendanceView.tsx:147-154`: compute balances once per entries change, not per filtered list.
  - P2 `C/work/AttendanceView.tsx:308`: use `EmptyCard` with a "Turn on" action for owners.

### group/[id]/company-budgets — budgets and sites (`C/bar/CompanyBudgets.tsx`)

- **Good:** Owner-only, with a redirect for anyone else (`C/bar/SectionShell.tsx:70-71`); manager cash, budget requests and site bars in one place.
- **Bad:** Two controls open the same "Add site" form: the top card (`C/bar/CompanyBudgets.tsx:36-76`) and the empty-state button (`:116-139`). The empty state is an illustration, three feature blurbs that look tappable and are not (`:86-115`), and a shrink-wrapped capsule button (`:120-129`); the company empty-state rule forbids all three. Budget request rows have no action and no status (`:148-159`). The screen is called Budgets but offers no "set a budget" control of its own. Raw numbers throughout (`:45-47,110`).
- **Users will like / dislike:** Owners running sites will like spent against budget per site. A small shop owner will open this, see marketing copy and leave.
- **Improve / add / remove:** REMOVE the three blurbs and the top card when empty; leave icon, title, one line and a full-width "Add site".
- **Priority fixes:**
  - P1 `C/bar/CompanyBudgets.tsx:77-140`: standard empty state with one full-width button.
  - P2 `C/bar/CompanyBudgets.tsx:36-76`: hide the top card while the list is empty.
  - P2 `C/bar/CompanyBudgets.tsx:148-159`: make a request row open the allocation form.

---

## Top 10 across this slice

1. **Duplicate company entry on a second Save tap while photos upload** (P0) `A/company-entry.tsx:397-415,511-512`.
2. **Calendar: an "Add" button under every row opens an unconfirmed delete menu** (P0) `C/CompanyCalendarAgenda.tsx:222,86-121`.
3. **New inquiry retry creates a duplicate client** (P0) `A/company-client-add.tsx:313`.
4. **Add-entry Save scrolls off screen and receipts are dropped offline** (P1) `A/company-entry.tsx:502-529,405-413`.
5. **A recorded bill payment can never be undone, and a failed one at creation is silent** (P1) `A/company-bill.tsx:214`, `A/company-bill-form.tsx:239-242`.
6. **Bills "Total" double counts estimates and their bills** (P1) `A/company-bills.tsx:61`.
7. **Global-first gaps:** km-only mileage (`A/company-entry.tsx:595-603`), day-first import dates and `+91` fallback (`packages/core/src/companyImport/index.ts:229-243`, `A/company-import.tsx:127`), India-only bank fields (`C/details/DetailsForm.tsx:53-62`), Sunday-start calendar and UTC "today" (`C/CompanyCalendarGrid.tsx:90-99`, `C/CompanyCalendarAgenda.tsx:51`), monthly-only leave accrual (`A/company-leave-policy.tsx:114`).
8. **Leave type is removed on one tap with no confirmation or error feedback** (P1) `A/company-leave-policy.tsx:181-187`.
9. **No way to edit a saved entry** (P1) `A/company-entry-view.tsx`; `useUpdateCompanyEntry` is unused.
10. **Clients list hides "Add client" in ⋮, has no back button and uses a card per row** (P1) `C/clients/ClientsList.tsx:118-157,178-184,316-351`.

## Cross-screen patterns

- **Writes with no failure feedback.** `mutate(...)` without `onError`, or `void fn()` around awaited writes: leave policy (`A/company-leave-policy.tsx:186,199`), calendar agenda (`C/CompanyCalendarAgenda.tsx:95-117`), client detail (`C/clients/ClientDetail.tsx:128,161,210,731`), follow-ups (`C/clients/FollowUps.tsx:69-79`), inquiry (`C/clients/InquiryDetail.tsx:69,94,231`). On the good side, no screen in this slice shows a "server refused" style message; the copy is "Could not save. Try again."
- **Multi-step saves that are not retry-safe.** Entry plus photos (`A/company-entry.tsx:396-414`), client plus inquiry plus note plus follow-up (`A/company-client-add.tsx:310-344`), bill plus status plus payment (`A/company-bill-form.tsx:222-242`). Fix once: ids created once per form, one busy flag from tap to finish.
- **Blank or bare states.** `return null` for no access (`A/company-bills.tsx:91`, `A/company-bill.tsx:192`, `A/company-bill-form.tsx:70,78`); bare "not found" text that also shows while loading (entry view, bill, client, inquiry); no loading state on almost every screen.
- **Hand-drawn UI where a standard component exists.** Own header (`A/company-files.tsx:318-335`); own buttons and cards (bill, bill-form, client-add); capsules (`A/company-client-add.tsx:355`, `C/clients/FollowUps.tsx:252`, `C/CompanyActivityScreen.tsx:135`, `C/bar/CompanyBudgets.tsx:127`); decorative empty states (bills, follow-ups, budgets); raw `borderRadius` numbers. A card per row in clients and follow-ups.
- **Segment rows that scroll.** `SegmentedPills` inside a horizontal `ScrollView` with 4 to 6 options: bills, files, clients, calendar (wraps). The rule is 2 to 4 that fit 360dp.
- **Add control is inconsistent.** Header + menu (bills), three buttons (files), hidden in ⋮ (clients), a card at the bottom (follow-ups), a link in a section header (calendar), two controls for one form (budgets, client detail, entry photos).
- **Search that keeps filtering after it is closed.** Activity (`C/CompanyActivityScreen.tsx:80`) and follow-ups (`C/clients/FollowUps.tsx:198`); bills clears it correctly (`A/company-bills.tsx:101-104`).
- **Android hardware back ignores in-screen steps.** Files folders (`A/company-files.tsx:321`) and the import steps (`A/company-import.tsx:332-340`).
- **No keyboard avoidance on long forms.** Bill form and client add; the entry form has it.
- **Date handling is mixed.** Local `todayIso()`/`isoDate()` in entry and bill forms; UTC `toISOString()` in the agenda and attendance pickers.
- **Translated text stored as data.** Lost and reject reasons, auto-notes ("Spoke to client") and the quantity-in-note (`A/company-entry.tsx:352-358`) are saved in the writer's language.
- **Privacy.** No leak of another employee's entries was found in this slice: lists read what row-level security returns, admin-only screens redirect (`C/bar/SectionShell.tsx:70-71`), documents are filtered to a manager's own (`data/companyDocuments.ts:49`), and the entry view only names the employee to admins (`A/company-entry-view.tsx:174-176`). Not verified on a device or against the database.

## Status (1 Dec 2026, re-checked)

35 of 47 P1s fixed, 1 owner decisions, 11 still open.

- `new-company.tsx:57`: no busy flag before `fetchSlotStatus()`, so a double tap can still create two companies.
- `A/company-entry.tsx:303`: receipt photos are only held in memory, none queued for upload when offline.
- `A/company-entry.tsx:217`: `gstTooBig` still blocks Save with no message.
- `A/company-bills.tsx:236`: empty state is still a custom illustration with two buttons, not `EmptyCard`.
- `A/company-bill-form.tsx:836`: Cancel button is still there; Save & share is only in the menu.
- `A/company-bill.tsx:476`: payments are a single total, no way to remove or reverse one (needs migration).
- `C/clients/ClientsList.tsx:178`: header is a tab root with no back button.
- `A/company-client-add.tsx:456`: optional fields are not collapsed under a "More details" row.
- `C/details/DetailsForm.tsx:52`: India-only fields hidden elsewhere, but no tax ID fields for other regions (needs migration).
- `C/bar/CompanyMore.tsx:135`: Vendors tile still present.
- `C/bar/CompanyMore.tsx:196`: no Files tile in Books.
