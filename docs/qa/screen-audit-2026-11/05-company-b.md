# Screen audit 05: Company (B)

Read-only audit, 2026-11-30, branch `release/1.3.4`. Nothing was run on a device; every finding is from reading the code.

**Paths.** `app/…` means `apps/mobile/src/app/group/[id]/…`; `c/…` means `apps/mobile/src/components/company/…`; `core/…` means `packages/core/src/…`.

**Depth.** Every route file in the slice and its main component were read in full. These large bodies were only skimmed, so their sections cover the shell around them, not the body: `c/bar/CompanyPeople.tsx` (508 lines), `c/work/AttendanceView.tsx` (925), `c/work/DailyWorkView.tsx` (413), `c/CompanyStatementView.tsx` (711), `c/employee/EmployeeTabs.tsx` (472), `c/vendors/forms.tsx` (564), `c/vendors/VendorActivity.tsx`.

**Competitors.** `docs/competitors/research.md` covers split apps only (Splitwise, Tricount, Settle Up…). It has no verified facts on Expensify, Zoho Expense, Khatabook or Vyapar, so the comparisons below are general product knowledge, not sourced.

**Sync errors.** No "server refused this change" style message was found in this slice.

---

### company-payments — money paid out, what is still owed, recent payments

Renders `c/bar/CompanyPayments.tsx`.

- **Good:** One hero (`SummaryCard`, the sanctioned one) with the same "pending" figure as Overview (`:52-60`). Standard `EmptyCard` with a Pay wages button (`:99-111`). Rows carry a full spoken label (`:129`). Owner/manager scoping is done before anything is summed (`:39-40`).
- **Bad:**
  - The hero arrow is labelled "View pending payments" and shows money owed to people and vendors, but opens `company-pending`, which lists approvals, leave and tasks and never shows who is owed what (`:69-72`, `lib/paymentRows.ts:26-27`).
  - The section title stays "Recent transactions" on the Expenses tab (`:83-84`).
  - Each amount sits in a green or red tinted box instead of the `ListRow` amount (`:139-159`), so the list reads as a column of badges.
  - "View all" and the Expenses tab render every row in one unvirtualised card (`:62`, `:96`).
  - A manager's own company-paid expenses have `memberId ''` and are filtered out (`:40`).
- **Users will like / dislike:** An owner likes one number for "what I still owe" (Khatabook's strength). They will dislike tapping it and landing on leave requests. An employee never sees this screen.
- **Improve / add / remove:** Point the arrow at a list of dues per person and vendor, or relabel it "View approvals". REMOVE the tinted amount boxes.
- **Priority fixes:**
  - P1 — `c/bar/CompanyPayments.tsx:69-72` — open a per-person/vendor dues list (or relabel) so the tap matches the number.
  - P1 — `c/bar/CompanyPayments.tsx:83-84` — title follows the tab ("Recent expenses").
  - P2 — `c/bar/CompanyPayments.tsx:139-159` — use `ListRow`'s `amount`, sign plus colour only.
  - P2 — `c/bar/CompanyPayments.tsx:62,96` — cap at 50 with "Show more", or virtualise.
  - P2 — `c/bar/CompanyPayments.tsx:40` — include entries the manager recorded (`createdBy`) if that is the intent.

### company-pending — everything waiting on the owner or manager

Renders `c/bar/CompanyPending.tsx`.

- **Good:** One place for approvals, leave, cash requests and counts. Standard empty state (`:111-117`). Leave opens a decision sheet in place, no route jump (`:72`, `:118-123`).
- **Bad:**
  - Leave dates are printed as raw ISO text, "2026-11-30 – 2026-12-02" (`:71`).
  - Budget request rows have no `onPress` and no action, so an owner reads a manager's cash request and cannot act on it (`:87-93`); `c/bar/CompanyBudgets.tsx:30` is where they are handled.
  - The four count rows ("3 vendor bills to confirm") have no icon, chevron or section title and look inert (`:101-108`).
  - A leave request from someone who has left shows as "Someone" (`:55`, `:70`).
- **Users will like / dislike:** Owners like a single inbox (Zoho Expense's approvals tab). They will dislike a request they can see but not answer.
- **Improve / add / remove:** Give budget rows inline Approve / Decline or at least a tap through to Budgets.
- **Priority fixes:**
  - P1 — `c/bar/CompanyPending.tsx:71` — format both days with `showDate(day, locale)`.
  - P1 — `c/bar/CompanyPending.tsx:87-93` — add `onPress` to `company-budgets` (or inline actions).
  - P2 — `c/bar/CompanyPending.tsx:101-108` — add a chevron and a "Also waiting" `SectionHeader`.
  - P2 — `c/bar/CompanyPending.tsx:55` — look the member up in `view.members`, not only live ones.

### company-people — old route, opens Team on People

Renders `c/work/TeamScreen.tsx` with `initialTab="people"`.

- **Good:** An employee is redirected away, so the roster stays private (`TeamScreen.tsx:66`). Server-side visibility does the real work (`c/bar/CompanyPeople.tsx:112`).
- **Bad:** The redirect waits for `view.ready`; until then an employee sees a "My tasks" header (`TeamScreen.tsx:64-78`).
- **Users will like / dislike:** Nothing specific; it is an alias.
- **Improve / add / remove:** REMOVE the route once nothing links to it (`TeamScreen.tsx` already owns the segment).
- **Priority fixes:**
  - P2 — `c/work/TeamScreen.tsx:64-78` — render nothing until `view.ready` when `initialTab === 'people'`.

### company-team — Team tab: People | Attendance

Renders `c/work/TeamScreen.tsx` (shell read; the People and Attendance bodies were skimmed).

- **Good:** One shell, one header, last segment remembered per company (`:19`, `:60-63`). A new owner with nobody to mark lands on People (`:57-59`). One add control in the header (`:119-128`).
- **Bad:**
  - The screen opens on Attendance and then switches when the saved choice arrives from `AsyncStorage`, so the tab visibly jumps (`:39-56`).
  - `TeamSegment` is a hand-drawn control with a brand-filled segment and raw radius 12 (`c/work/TeamSegment.tsx:23-52`); the standard is `SegmentedPills` (grey track, chosen segment on the surface).
  - ⋮ items have no `section`, and Invite sits fourth instead of first (`:80-113`; rule at `docs/design-standard.md:17`).
  - `docs/design-standard.md:93` still describes a People | Attendance | Tasks segment; the code has two segments and a separate Tasks screen (`:20-25`).
- **Users will like / dislike:** Owners like attendance and people in one place (Khatabook splits these into separate books). The jump on open reads as a glitch.
- **Improve / add / remove:** Read the saved tab before first paint.
- **Priority fixes:**
  - P1 — `c/work/TeamScreen.tsx:39-56` — hold the body until the saved tab is read, so nothing jumps.
  - P2 — `c/work/TeamSegment.tsx:23-52` — replace with `SegmentedPills`.
  - P2 — `c/work/TeamScreen.tsx:80-113` — add `section`, put Invite first.
  - P2 — `docs/design-standard.md:93` — update the rule to match two segments.

### company-work — Tasks

Renders `c/work/TasksScreen.tsx` (26 lines) around `DailyWorkView`, which was only skimmed.

- **Good:** Same shell as Team; an employee gets only their own tasks under a plain back header (`TasksScreen.tsx:14-20`).
- **Bad:** Nothing found at shell level.
- **Users will like / dislike:** Not assessed; the body needs its own pass.
- **Improve / add / remove:** None from the shell.
- **Priority fixes:** None at shell level.

### company-statement — one employee: overview, attendance, tasks, expenses, details

- **Good:** The member is looked up only in the list this viewer may read, so a guessed id shows nothing (`:112-113`). Delete is disabled with a reason when there is history (`:242-251`). Every edit opens a sheet on the same screen. Employee-ID uniqueness is checked before saving (`:673-692`).
- **Bad:**
  - Daily rate and mileage are read-only tiles (`:569-586`). `useSetCompanyRate` is called only from Pay wages, and only while the rate is zero (`app/company-wages.tsx:749-754`), from the company-wide default (`c/CompanyRules.tsx:259`) and from import. No screen was found that changes an employee's rate once set. `docs/company-expenses.md:94` says the admin sets it here.
  - Five icon tabs sit in a horizontal scroller inside a card with raw radius 16 (`:358-366`). `SegmentedPills` is for two to four, and chip rows must fit 360dp without scrolling.
  - "Edit employee" in the ⋮ menu only switches to the Details tab (`:208-216`). There, an "Edit" button opens a second menu (`:443-477`, `:255-284`) whose items are the same rows that are already tappable (`:479-566`).
  - The ⋮ button is hand-drawn with an `rgba` literal (`:307-330`).
  - Bottom padding still reserves 80dp for a + button that was removed (`:336`, comment at `:198`).
  - No loading state, and an unknown member shows a bare "none" caption (`:610-614`).
  - Email is not tappable though phone is (`:538-552`). The card title is a hand-set 18sp `Text` and the Edit button is 34dp tall (`:436-442`, `:458`).
- **Users will like / dislike:** Owners like the whole person on one page (pay, attendance, leave). They will dislike not being able to give a raise. Employees see only their own statement, which is right.
- **Improve / add / remove:** Make the rate tiles tappable for owners. REMOVE the Edit button and its menu. Fold Tasks into Attendance or Details into Overview to get to four tabs.
- **Priority fixes:**
  - P1 — `app/company-statement.tsx:569-586` — make the rate tiles open an amount sheet for owners/managers.
  - P1 — `app/company-statement.tsx:358-366` — cut to four tabs that fit 360dp, no scroller.
  - P1 — `app/company-statement.tsx:208-216,443-477` — remove the Edit button and `editItems`; rows already edit.
  - P2 — `app/company-statement.tsx:307-330` — use the header's standard round action.
  - P2 — `app/company-statement.tsx:336` — drop the extra 80dp.
  - P2 — `app/company-statement.tsx:610-614` — `EmptyCard` for not found, nothing until `view.ready`.
  - P2 — `app/company-statement.tsx:546-552` — `mailto:` on the email row.

### company-storage — company photo space and add-on packs

- **Good:** Skeleton while loading (`:178`), an error card with Retry (`:124-130`), a guard against replacing another company's pack (`:63-74`), packs shown only when the store returns them (`:182-184`).
- **Bad:**
  - A company with no quota is unbounded (`docs/company-expenses.md:137`), but the hook turns a null quota into 0 (`data/companyStorage.ts:37`), and the screen then shows "X of 0 B", 100% and the red "storage is full" line (`:95-97`).
  - The screen draws its own back row and centred 18sp title (`:102-114`) and uses `Card`, not `PlainHeader` and `StandardCard`.
  - Pack size is guessed from the product id and printed as a hardcoded "5 GB" / "1 GB" (`:194`).
  - The error line says "Pull to retry" but the list has no pull-to-refresh (`:127`, i18n `companyStorage.loading`).
  - The server refuses employees, so one who reaches the route sees the error card for ever (`data/companyStorage.ts:1`).
- **Users will like / dislike:** Owners like a plain meter and a monthly price. A red "full" on an unlimited plan would be alarming.
- **Improve / add / remove:** Treat a missing quota as "no limit" and hide the bar.
- **Priority fixes:**
  - P1 — `data/companyStorage.ts:37`, `app/company-storage.tsx:95-97` — keep null quota as null and show used space only.
  - P1 — `app/company-storage.tsx:102-114` — use `PlainHeader` and `StandardCard`.
  - P2 — `app/company-storage.tsx:194` — take the size from the product, format with `formatBytes`.
  - P2 — `app/company-storage.tsx:127` — reword to "Could not load storage."
  - P2 — `app/company-storage.tsx:124` — show "Only owners and managers can see storage" to others.

### company-ticket-add — log or edit a complaint

Renders `c/tickets/TicketForm.tsx`.

- **Good:** One screen, one Save, exactly as the standard asks (`:1-4`). The due time follows priority and can be changed (`:61-63`). A failed save says so (`:101-103`). Edit goes back; new opens the ticket (`:99-100`).
- **Bad:**
  - The due-time chooser is titled "Priority" (`:79`).
  - The client picker cannot add a client (`:228-264`); a new customer means leaving the form and losing what was typed.
  - Right-to-left is hand-coded by locale prefix (`:116`; same in `c/vendors/forms.tsx:56`).
  - Save is pinned with no keyboard avoidance (`:221-227`); `TicketDetail` has one (`c/tickets/TicketDetail.tsx:288`).
  - Form state is seeded once from the ticket (`:43-51`), so a ticket that arrives after mount leaves the edit form blank.
- **Users will like / dislike:** Staff like a 20-second form. They will dislike the dead end when the caller is a new customer.
- **Improve / add / remove:** Add "+ New client" as the first row of the picker (name only).
- **Priority fixes:**
  - P1 — `c/tickets/TicketForm.tsx:79` — title the chooser with a "Due" string.
  - P1 — `c/tickets/TicketForm.tsx:247` — add an inline "New client" row.
  - P2 — `c/tickets/TicketForm.tsx:116` — `textAlign: 'auto'` (as `TicketDetail.tsx:555`).
  - P2 — `c/tickets/TicketForm.tsx:221-227` — wrap in `KeyboardAvoidingView`.
  - P2 — `c/tickets/TicketForm.tsx:43-51` — reseed when `existing` first appears.

### company-ticket — one complaint: status, client, timeline, comments

Renders `c/tickets/TicketDetail.tsx`.

- **Good:** Resolve asks for a note inline, no new screen (`:434-479`). Call and WhatsApp sit on the client card (`:343-362`). Escalation is derived, not stored (`:189-204`). ⋮ uses `OverflowMenu` (`:590`). The comment bar clears the keyboard (`:288-291`).
- **Bad:**
  - An empty Timeline or Comments tab renders an empty card with no words (`:257-284`, `:510-511`).
  - Timestamps and detail values are passed through `ListRow`'s `amount` prop, so they render in the money style (`:279`, `:515`).
  - The Details tab repeats priority, assignee and due, which are already above it (`:244-256`, `:512-518`).
  - Before the list starts there are chips, client card, title, two tiles, assignee row, action buttons and tabs (`:317-509`), so the content is below the fold on a small phone.
  - Quick contact is call and WhatsApp only (`:353-360`).
- **Users will like / dislike:** Owners like seeing who it escalated to. Staff will dislike comments being split from the timeline.
- **Improve / add / remove:** REMOVE the Details tab. Merge comments into the timeline.
- **Priority fixes:**
  - P1 — `c/tickets/TicketDetail.tsx:510-511` — show "No comments yet" / "Nothing yet" when a list is empty.
  - P1 — `c/tickets/TicketDetail.tsx:279,515` — give `ListRow` a plain trailing text, not `amount`.
  - P2 — `c/tickets/TicketDetail.tsx:501-518` — drop Details; one Timeline with comments.
  - P2 — `c/tickets/TicketDetail.tsx:374-413` — fold the due and escalated tiles into one line under the title.

### company-tickets — complaints in Open / Escalated / Resolved

Renders `c/tickets/TicketsList.tsx` and `c/tickets/parts.tsx`.

- **Good:** Three clear buckets with counts. Overdue text is red and also says "Overdue" (`parts.tsx:45-49`). Can be narrowed to one client (`TicketsList.tsx:26`).
- **Bad:**
  - Two add buttons on an empty list: a labelled brand button in the header (`:39-49`) and the one in the empty state (`:151-158`). The standard allows one.
  - The empty state is a hand-drawn 132×112 blob with a 64px icon and a 22sp title (`:121-160`), not `EmptyCard`; the calm system bans decorative illustration.
  - Tabs are capsule pills (radius 20) in a horizontal scroller with an `rgba` literal (`:68-84`, `:102`).
  - The tab name is cut out of the translated string with `split(' · ')` (`:66`).
  - A row's title is the client but its avatar is the assignee (`parts.tsx:127-129`), and the right-hand block may take 170dp (`parts.tsx:131`), leaving about 80dp for the title at 360dp.
  - `textAlign: 'right'` is physical, not logical (`parts.tsx:137`).
  - An empty tab is bare text (`:161-166`).
- **Users will like / dislike:** A small shop likes a complaint book that escalates by itself; Khatabook and Vyapar have none. They will dislike rows where the face does not match the name.
- **Improve / add / remove:** REMOVE the header button while the list is empty. REMOVE the blob.
- **Priority fixes:**
  - P1 — `c/tickets/TicketsList.tsx:39-49` — hide the header add while empty; make it a round + otherwise.
  - P1 — `c/tickets/TicketsList.tsx:121-160` — use `EmptyCard`.
  - P1 — `c/tickets/parts.tsx:127-131` — lead with a client or ticket glyph and cap the trailing block near 120dp.
  - P2 — `c/tickets/TicketsList.tsx:52-119` — `SegmentedPills` with counts in the labels.
  - P2 — `c/tickets/TicketsList.tsx:66` — separate strings for name and count.
  - P2 — `c/tickets/parts.tsx:137` — `textAlign: 'right'` → `'end'`.

### company-upcoming — money dates: wages, vendor bills, customer bills, advances

- **Good:** Uses `PlainHeader`, `ListCard` and `ListItem`. Wage dates are hidden from managers (`:74`). Row ⋮ is an anchored `OverflowMenu` (`:301-306`). Empty wording changes with the filter (`:116-122`).
- **Bad:**
  - No row shows its date. `MoneyDate.day` exists (`core/company/moneyDates.ts:7`) and is never rendered (`:273-281`), on a screen called Upcoming.
  - An advance opens `/group/<id>/member/<memberId>` (`:40`), the split-group person page, which has no company handling at all (`app/member/[memberId].tsx`, zero mentions of company).
  - The empty state is bare centred text (`:296-298`).
  - Filter pills are hand-drawn capsules (radius 18) (`:180-196`).
  - The ⋮ on every row with an amount has "Open", which is the row tap; only vendor bills get a second item (`:90-107`).
  - The overdue block is a red tinted banner (`:236-257`); the calm rules ask for a quiet line.
  - The search field has no accessibility label (`:161-174`).
- **Users will like / dislike:** Owners want exactly this list ("what do I have to pay this week"). Without dates it cannot answer the question.
- **Improve / add / remove:** Put the date in the sub-line ("Vendor bill · 3 Dec"). REMOVE the ⋮ except on vendor bills.
- **Priority fixes:**
  - P1 — `app/company-upcoming.tsx:274` — add `showDate(item.day, locale)` to the subtitle.
  - P1 — `app/company-upcoming.tsx:40` — route advances to `company-statement?member=<id>`.
  - P1 — `app/company-upcoming.tsx:296-298` — `EmptyCard`.
  - P2 — `app/company-upcoming.tsx:176-235` — `SegmentedPills`.
  - P2 — `app/company-upcoming.tsx:284-291` — ⋮ only when there is a second action.
  - P2 — `app/company-upcoming.tsx:236-257` — one plain red line with the total.
  - P2 — `app/company-upcoming.tsx:161` — add `accessibilityLabel`.

### company-vendor-add — add a vendor

- **Good:** Lookups only prefill; nothing links accounts (`:1-5`). Only the name is required (`:151`). Saving opens the new vendor (`:309-311`). The scanner is lazy-loaded (`:23`).
- **Bad:**
  - The form opens on three lookup tiles (Scan QR selected), a big filled button and an "or" divider; the two fields most owners want, name and phone, come last (`:103`, `:168-293`). Two filled brand buttons share the screen (`:217-244`, `:302`).
  - The category is saved as the translated label (`:112-119`, `:335`). The list then guesses icons by comparing against the current language's labels (`lib/vendorList.ts:48-52`), so a vendor added in Tamil has no icon and a foreign-language filter value for an English teammate. The standard says stored values are neutral (`docs/design-standard.md:122`).
  - With no camera, Scan shows "Couldn't read that" (`:130`).
  - The lookup button is a hand-built `Pressable`, not `Button` (`:217-244`).
  - Someone who cannot manage vendors still gets the whole form with Save disabled (`:296-304`).
  - Name is a placeholder with " \*" that vanishes on typing (`:276`).
- **Users will like / dislike:** A shop owner wants "name, phone, save" as in Khatabook's add party. QR-first will read as a payment screen.
- **Improve / add / remove:** Manual fields first; the three lookups become one quiet "Scan or paste to fill" row.
- **Priority fixes:**
  - P1 — `app/company-vendor-add.tsx:168-293` — name/phone/category first, lookups as one secondary row.
  - P1 — `app/company-vendor-add.tsx:112-119,335` — save a neutral key (`supplier`) and translate on display.
  - P2 — `app/company-vendor-add.tsx:130` — a camera-specific message.
  - P2 — `app/company-vendor-add.tsx:217-244` — `Button variant="secondary"`.
  - P2 — `app/company-vendor-add.tsx:296-304` — show "Only owners and managers add vendors" instead of the form.
  - P2 — `app/company-vendor-add.tsx:276` — a `FieldLabel` above the name.

### company-vendor-line — one bill, advance or payment

- **Good:** Who may confirm, withdraw or remove is worked out per viewer (`:46-53`). Photos are scoped the same way (`:103-111`). Remove asks first (`:146-154`).
- **Bad:**
  - Reject sends no reason (`:115-122`), though the mutation accepts `note` (`data/companyVendors.ts:155-159`) and this same screen shows `reviewNote` to the vendor (`:74`).
  - Remove is a neutral button; with Reject and Confirm there can be three buttons of similar weight (`:113-156`).
  - Not found is bare text (`:42`).
  - A confirmed bill has no "Record payment" link.
- **Users will like / dislike:** Vendors with a login like seeing their bill's status. A bare "Rejected" will get the owner a phone call.
- **Improve / add / remove:** Ask for a one-line reason on Reject.
- **Priority fixes:**
  - P1 — `app/company-vendor-line.tsx:115-122` — prompt for a reason and pass `note`.
  - P2 — `app/company-vendor-line.tsx:143-155` — danger tone on Remove / Withdraw.
  - P2 — `app/company-vendor-line.tsx:113` — add "Record payment" on a confirmed, unpaid bill.
  - P2 — `app/company-vendor-line.tsx:42` — `EmptyCard`.

### company-vendor-order-detail — a purchase order

- **Good:** Actions come from one rule table per side (`:50`). A PDF can be shared (`:53-78`). The "an order doesn't add to what you owe" line prevents double counting (`:123-125`).
- **Bad:**
  - Up to five full-width buttons stack at the bottom, with PDF always among them (`:135-191`).
  - A delivered order has no link to "Add the bill", so the items are typed again.
  - Quantity is trimmed with a regex, not `Intl` (`:109`); the timeline date uses a different formatter from the rest (`:131`).
  - Not found is bare text and shows while orders load (`:40-48`).
  - Listed in `test/companyUiGuard.test.ts:26` as still to migrate.
- **Users will like / dislike:** Contractors like sending a clean PO; Vyapar charges for that. They will dislike retyping it as a bill.
- **Improve / add / remove:** Move PDF to the header action. After Delivered, offer "Add bill" prefilled with the total.
- **Priority fixes:**
  - P2 — `app/company-vendor-order-detail.tsx:185` — PDF as the header's round action.
  - P2 — `app/company-vendor-order-detail.tsx:153-161` — add "Add bill" once delivered.
  - P2 — `app/company-vendor-order-detail.tsx:109,131` — `Intl.NumberFormat` and `f.date`.

### company-vendor-order — new or edit a material order

- **Good:** One id per form makes a double tap safe (`:87-88`). Each line shows its total (`:179-186`). Capped at 50 lines (`:199`).
- **Bad:**
  - Expected delivery is a text box where the user types `YYYY-MM-DD` (`:210-215`, i18n `dateHint`). Same in vendor payment (`app/company-vendor-payment.tsx:184-189`).
  - Every vendor is a chip (`:125-131`): a wall with 40 vendors, and with none there is nothing to pick and no "Add vendor".
  - "Remove item" is a small text link with no padding (`:188-195`), well under 40dp.
  - Six units go into `SegmentedPills`, which is for two to four (`:173-177`).
  - A modal "Order sent" appears and then the app navigates (`:104-105`); it also says "sent" after an edit, and for a vendor with no login nobody receives anything.
  - The Save bar is absolute with no safe-area or keyboard handling (`:231-239`), and `SaveButton` carries a shadow (`c/EntryForm.tsx:295`).
  - Listed as an exception in `test/uiStandardGuard.test.ts:68`.
- **Users will like / dislike:** Typing an ISO date is where a non-technical owner stops. Zoho and Vyapar both use a calendar.
- **Improve / add / remove:** Use the app's date picker. REMOVE the "Order sent" modal; the detail screen is the confirmation.
- **Priority fixes:**
  - P1 — `app/company-vendor-order.tsx:210-215`, `app/company-vendor-payment.tsx:184-189` — replace with the date picker sheet.
  - P1 — `app/company-vendor-order.tsx:125-131` — a searchable picker row; "Add vendor" when empty.
  - P1 — `app/company-vendor-order.tsx:188-195` — a 40dp trash button.
  - P2 — `app/company-vendor-order.tsx:104` — drop the modal.
  - P2 — `app/company-vendor-order.tsx:173-177` — a `PillButton` that opens a unit picker.
  - P2 — `app/company-vendor-order.tsx:231-239` — add the bottom inset and keyboard avoidance.

### company-vendor-payment — record a payment or advance

- **Good:** "Pay full" and "Pay overdue" one-tap amounts (`:139-154`). Overpayment is kept as an advance and said so before saving (`:155-164`). "This records the payment. It doesn't send money." (`:202-204`). Retry-safe ids (`:68`, `:72`).
- **Bad:**
  - The method defaults to UPI, UPI is listed first (`:62`, `:172-177`) and the stored value is `'upi'` (`core/company/vendors.ts:52`). The standard names this exact case: `instant_transfer`, not `upi` (`docs/design-standard.md:122`).
  - When the vendor already holds an advance, the line reads "Current outstanding: X" using the absolute value (`:120`), so a credit is shown as a debt.
  - A modal "Payment recorded" appears and then the receipt opens (`:100-103`): two confirmations.
  - A failure is swallowed; the comment says `add.error` shows it but nothing renders it (`:105-107`).
  - Proof photos upload after navigation with no result shown (`:99`).
  - An unknown vendor still shows the form (`:118`).
- **Users will like / dislike:** Owners in the US, UK, UAE and Australia will not know what UPI is. Everyone likes the quick amounts.
- **Improve / add / remove:** Order methods by region, default to none or cash. REMOVE the modal.
- **Priority fixes:**
  - P1 — `app/company-vendor-payment.tsx:62,172-177` — regional label and order; store a neutral value, read `upi` as an alias.
  - P1 — `app/company-vendor-payment.tsx:120` — when the balance is negative say "Advance with vendor: X".
  - P2 — `app/company-vendor-payment.tsx:100` — drop the modal.
  - P2 — `app/company-vendor-payment.tsx:105-107` — show a line under Save on failure.
  - P2 — `app/company-vendor-payment.tsx:118` — not-found state instead of the form.

### company-vendor-receipt — receipt for one payment

- **Good:** The footer says "not a bank confirmation or a tax invoice" (i18n `receiptFooter`), in line with the Never-say list. Status tells synced, waiting and received apart (`:43-45`). Balance after the payment is shown (`:52-55`).
- **Bad:**
  - "Download PDF" opens the share sheet (`:124-127`).
  - The second share option is WhatsApp only (`:129-131`).
  - Four buttons, two of which go where Back already goes (`:112-121`).
  - `waves` is a hardcoded string (`:90`).
  - Listed in `test/companyUiGuard.test.ts:27` as still to migrate.
- **Users will like / dislike:** A numbered receipt to send a supplier is a real draw; Khatabook users expect it.
- **Improve / add / remove:** One "Share receipt" button (system sheet covers WhatsApp). REMOVE "Open in vendor".
- **Priority fixes:**
  - P2 — `app/company-vendor-receipt.tsx:122-131` — one Share button, labelled Share.
  - P2 — `app/company-vendor-receipt.tsx:112-116` — remove "Open in vendor"; Back does it.

### company-vendor — one vendor's ledger

Renders `c/vendors/VendorLedger.tsx`.

- **Good:** Balance, overdue and last payment in one card (`:269-310`). Three clear actions with Record payment emphasised (`:317-340`). Statement PDF and invite link in the ⋮ (`:167-195`). A bank-details-changed notice (`:341-346`). Read-only when suspended (`:122`).
- **Bad:**
  - Pending bills show a raw ISO date (`:363`).
  - Confirm and Reject are two identical buttons, with no reason asked on Reject (`:379-388`).
  - The ⋮ has "Company details" (`:196-200`) beside a separate "Vendor details" card (`:347-354`); items have no `section`.
  - A PDF failure appears inside the header card, far from the menu that triggered it (`:311-315`).
  - Add bill is a sheet while Record payment and New order are routes (`:337` vs `:323`, `:331`).
  - Empty Orders is bare text (`:414`).
- **Users will like / dislike:** This is the Khatabook party ledger with orders added, which owners will like. Raw dates look unfinished.
- **Improve / add / remove:** REMOVE "Company details" from this menu.
- **Priority fixes:**
  - P1 — `c/vendors/VendorLedger.tsx:363` — `f.date(line.occurredOn)`.
  - P1 — `c/vendors/VendorLedger.tsx:379-388` — Confirm in brand, Reject secondary with a reason.
  - P2 — `c/vendors/VendorLedger.tsx:196-200` — remove the item; add `section` to the rest.
  - P2 — `c/vendors/VendorLedger.tsx:311-315` — toast the PDF failure.
  - P2 — `c/vendors/VendorLedger.tsx:414` — `EmptyCard` with "New order".

### company-vendors — Vendors tab

`app/company-vendors.tsx` plus `c/vendors/VendorsTab.tsx`.

- **Good:** Total outstanding leads (`VendorsTab.tsx:125-141`). Rows use `ListCard` + `ListItem` (`:250-261`). Status and category filters are anchored pop-ups (`:193-235`).
- **Bad:**
  - Three ways to add a vendor: the header ⋮ (`company-vendors.tsx:25-29`), a button beside the title (`VendorsTab.tsx:117-123`) and the empty state (`:240-246`), on top of the bar's add button.
  - Every row has a ⋮ with one item, "Open", which is the row tap (`:334-339`).
  - `ReceiptArt` is a decorative illustration in the summary card (`:143`).
  - The Settled chip uses `radius.pill` (`:317`); pill is for circles only.
  - The empty state is muted text and a button in a card (`:236-248`).
  - A second title and subtitle sit under the tab header (`:108-116`).
  - Filtering is spread over a count strip that is not tappable (`:159-180`), a status menu, a category menu and search.
  - "+ " is baked into the string and stripped with a regex (`company-vendors.tsx:27`, `VendorsTab.tsx:242`).
- **Users will like / dislike:** Owners like "who do I owe, how much" at a glance. The screen has more controls than a Khatabook party list.
- **Improve / add / remove:** REMOVE the row ⋮, the art and the title-row button (keep the header ⋮ item and the empty-state button).
- **Priority fixes:**
  - P1 — `c/vendors/VendorsTab.tsx:117-123` — remove this button; one add control.
  - P1 — `c/vendors/VendorsTab.tsx:334-339` — remove the single-item ⋮.
  - P2 — `c/vendors/VendorsTab.tsx:143` — remove `ReceiptArt`.
  - P2 — `c/vendors/VendorsTab.tsx:236-248` — `EmptyCard`.
  - P2 — `c/vendors/VendorsTab.tsx:159-180` — make the strip the filter, or remove it.
  - P2 — `c/vendors/VendorsTab.tsx:317` — `radius.sm`.

### company-wages — Pay wages for a period

- **Good:** Days come from attendance and can be overridden (`:158-165`). Advances are recovered and the carry-over shown (`:692-709`). A confirm names the count, total and anyone the filter hides (`:204-216`). One run id makes a retry safe (`:144-145`). Only people the viewer manages are listed (`:147-152`).
- **Bad:**
  - Periods are rolling: "This week" is today−6 to today, "Last week" today−13 to today−7, "This month" the 1st to today (`:62-66`). A person counts as paid if any earlier period overlaps or ends later (`core/company/phase4.ts:427`). So paying on Friday, then opening on Wednesday, shows everyone as Paid and locked; paying a day late (day 8) leaves one day that no period will ever cover; and "This month" is locked for anyone paid weekly this month. There is no custom range.
  - There is no `view.ready` check, so "Add people first" and an Invite button show while data loads (`:460-471`).
  - Status comes only from attendance (`lib/wageStatusPure.ts:24-35`): a company that does not mark attendance sees every employee in red as Absent with "Set pay", and one approved leave day makes a five-day worker "Leave".
  - The daily rate sheet uses the plain text keyboard (`EditTextSheet` has no keyboard option, `components/EditTextSheet.tsx:38-52`), shows no currency, and silently ignores zero or unreadable input (`:833-847`).
  - After one run the bottom bar stays on "Wages recorded / Done" (`:862-873`); `done` is never reset, so a second period cannot be paid without leaving.
  - A manager without a daily rate is left out, so a fixed-salary manager can never be paid here (`:151`).
  - "This week" ignores the region's week start (`docs/design-standard.md:126`).
  - Pay date is always today (`:222`); a fixed amount for a month is stored as `fixed_weekly` (`:54`, `:162`).
  - Two totals: "Total wages" in the card (`:261`, `:410`) and "Total payout" in the bar (`:895`).
  - Period buttons and filter chips are hand-drawn (`:338-385`, `:476-519`); a tinted info banner is always on (`:442-459`); listed as an exception in `test/uiStandardGuard.test.ts:90`.
- **Users will like / dislike:** Paying a crew in one tap with advances netted is something Khatabook's staff book does not do as well. Owners will stop trusting it the first time everyone shows "Paid" on a Wednesday.
- **Improve / add / remove:** Start each period the day after the person's last paid day (or use calendar weeks from the region's week start) and allow a custom end date. REMOVE the info banner and the Total wages tile.
- **Priority fixes:**
  - P0 — `app/company-wages.tsx:62-66` with `core/company/phase4.ts:427` — make periods contiguous from the last paid day so no day is skipped or locked.
  - P1 — `app/company-wages.tsx:460` — show a skeleton until `view.ready`.
  - P1 — `app/company-wages.tsx:186-194` — hide status chips and the filter row when the period has no attendance marks; leave only when no day was worked.
  - P1 — `app/company-wages.tsx:833-847` — an amount field with the currency, numeric keyboard, and an error line.
  - P1 — `app/company-wages.tsx:862-873` — clear `done` when the period, a tick or a row changes.
  - P2 — `app/company-wages.tsx:151` — include managers, defaulting to Fixed.
  - P2 — `app/company-wages.tsx:338-385,476-519` — `SegmentedPills` and standard chips.
  - P2 — `app/company-wages.tsx:222` — let the owner pick the pay date.
  - P2 — `app/company-wages.tsx:442-459` — move the rule to a one-line caption or an info icon.

### components/company/twoStep — require two-step, approve phones, reset

`RequireTwoStep.tsx` and `TwoStepPeople.tsx`.

- **Good:** Hidden unless the flag is on and the viewer is owner or manager (`RequireTwoStep.tsx:23-28`). Turning it on names the people on old app versions (`:33-41`). Standard `ListRow`, `StandardCard`, `SectionHeader`, `PersonAvatar` and an anchored `OverflowMenu` throughout. Errors are plain ("try later", "verify first"), never a refusal message (`:50-53`).
- **Bad:**
  - Turning the requirement off asks nothing (`RequireTwoStep.tsx:31-43`); a slip of the thumb removes protection for the whole company.
  - A new-phone request shows the name and platform only (`TwoStepPeople.tsx:66-88`): no time, no device name. A missing platform leaves a hole in the sentence (`:72`). Two buttons in the row's trailing slot squeeze the name at 360dp.
  - Only people who already have two-step are listed (`:40`), so the owner cannot see who has not set it up.
  - Approve, Decline and Reset are not disabled while a request is in flight (`:51`, `:60`, `:75-86`).
  - The row ⋮ measures its own anchor (`:115-133`) instead of `useOverflowAnchor` / `useRowAnchors`.
  - On a load error the toggle row simply is not there (`RequireTwoStep.tsx:28`).
- **Users will like / dislike:** Owners with staff handling cash like approving new phones; Khatabook and Vyapar have nothing like it. They need to know which phone and when before tapping Approve.
- **Improve / add / remove:** Add the request time to the sub-line; put Approve / Decline on a second line.
- **Priority fixes:**
  - P1 — `c/twoStep/RequireTwoStep.tsx:31-43` — confirm before turning off.
  - P1 — `c/twoStep/TwoStepPeople.tsx:66-88` — show when it was requested, handle a missing platform, move the buttons under the name.
  - P2 — `c/twoStep/TwoStepPeople.tsx:40` — add a "Not set up yet: N" line with names.
  - P2 — `c/twoStep/TwoStepPeople.tsx:75-86` — disable while `decide.isPending` / `reset.isPending`.
  - P2 — `c/twoStep/TwoStepPeople.tsx:115-133` — use `useRowAnchors`.

---

## Top 10 across this slice

1. **Pay wages periods are rolling and collide with the "already paid" rule** (P0, `app/company-wages.tsx:62-66`, `core/company/phase4.ts:427`): people show as Paid and locked mid-week, or a day is never covered.
2. **An employee's daily rate cannot be changed once set** (`app/company-statement.tsx:569-586`, `app/company-wages.tsx:749-754`): no screen found that edits it.
3. **Dates are typed as `YYYY-MM-DD`** in vendor order and payment (`app/company-vendor-order.tsx:210-215`, `app/company-vendor-payment.tsx:184-189`).
4. **India-first payment method and translated values in storage**: UPI default and stored `'upi'` (`app/company-vendor-payment.tsx:62`, `core/company/vendors.ts:52`); vendor category saved as the translated label (`app/company-vendor-add.tsx:112-119`).
5. **Upcoming shows no dates and sends advances to the wrong page** (`app/company-upcoming.tsx:274`, `:40`).
6. **Payments "Total pending" opens a screen that does not show it; budget requests there cannot be answered** (`c/bar/CompanyPayments.tsx:69-72`, `c/bar/CompanyPending.tsx:87-93`).
7. **Pay wages reads wrong without attendance and gets stuck after one run** (`app/company-wages.tsx:186-194`, `:460`, `:862-873`).
8. **Unlimited storage is shown as full** (`data/companyStorage.ts:37`, `app/company-storage.tsx:95-97`).
9. **Add vendor leads with QR; Vendors has three add buttons and a pointless ⋮ on every row** (`app/company-vendor-add.tsx:168-293`, `c/vendors/VendorsTab.tsx:117-123`, `:334-339`).
10. **Wrong or raw information on money and security rows**: raw ISO dates (`c/bar/CompanyPending.tsx:71`, `c/vendors/VendorLedger.tsx:363`), an advance labelled "Current outstanding" (`app/company-vendor-payment.tsx:120`), rejections with no reason (`app/company-vendor-line.tsx:115-122`), two-step switched off without a confirm (`c/twoStep/RequireTwoStep.tsx:31-43`).

## Cross-screen patterns

- **Five different "choose one" controls.** `SegmentedPills` (payments, ledger), `SegmentedTabs` (ticket), a brand-filled `TeamSegment`, capsule tabs (tickets, upcoming) and custom blocks (wages). The standard has one for calm screens.
- **Empty and not-found states are mostly bare text.** Upcoming, vendor line, order detail, receipt, ledger orders, tickets tab, statement. Only Payments and Pending use `EmptyCard`.
- **No loading state on mirror-backed screens.** Wages, statement, order detail, ticket and receipt show "not found" or "add people" until data is ready.
- **⋮ menus with a single "Open" item** that repeats the row tap (vendors list, upcoming). Menu items rarely set `section`.
- **More than one add control** on a screen (vendors, tickets).
- **Dates printed raw or typed by hand** (pending leave, pending vendor bills, order and payment forms), next to screens that format them properly with `showDate`.
- **A modal "done" notice followed by navigation** to a screen that already confirms (vendor payment, vendor order).
- **Reject with no reason** on vendor bills (line screen and ledger), although the data model carries a note.
- **Pinned Save bars are built four ways** (`bottom: clearance`, `bottom: 0` with padding, in-flow footer, in a `KeyboardAvoidingView`), and `SaveButton` has a shadow the standard forbids.
- **Hand-drawn pieces with raw values**: round header buttons, capsule radii 18 and 20, `rgba(...)` literals (`app/company-statement.tsx:325`, `c/tickets/TicketsList.tsx:102`), hand-coded RTL alignment.
- **WhatsApp is the only named share or contact channel** (ticket, ledger, receipt). Fine for India and UAE; in the US a plain Share reads better.
- **Privacy held up.** Every list in this slice reads from views the server has already narrowed; wages and upcoming also filter by role on the phone. No leak of another employee's entries or pay was found.

## Status (1 Dec 2026, re-checked)

25 of 38 P1s fixed, 1 owner decisions, 12 still open.

- c/work/TeamScreen.tsx:39 - tab starts as attendance and jumps to the saved tab after the async read
- app/group/[id]/company-storage.tsx:103 - hand-built back row and title, not PlainHeader and StandardCard
- c/tickets/TicketForm.tsx:79 - the due chooser is still titled with the priority string
- c/tickets/TicketForm.tsx:247 - client picker has no inline "New client" row
- c/tickets/parts.tsx:131 - leads with the assignee avatar, not a client or ticket glyph; trailing block capped at 170dp
- app/group/[id]/company-vendor-add.tsx:244 - lookups (scan, link, find id) still come before name, phone and category
- app/group/[id]/company-vendor-line.tsx:120 - Reject still has no reason prompt or note
- app/group/[id]/company-vendor-order.tsx:125 - vendor is a chip row; no search and no "Add vendor" when empty
- app/group/[id]/company-vendor-order.tsx:193 - remove item is still a text link, not a 40dp trash button
- app/group/[id]/company-vendor-payment.tsx:121 - a negative balance still reads "Outstanding", not "Advance with vendor"
- c/vendors/VendorsTab.tsx:121 - header add button still sits beside the empty-state add button
- c/twoStep/TwoStepPeople.tsx:72 - no requested-at time, blank platform when missing, buttons still beside the name
