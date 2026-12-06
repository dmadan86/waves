# Feature gap: Company / small business (2026-12)

Written 2026-12-06 from a read of `main` (e324442dd). Research only: no code was changed.

**How this was checked.** Code facts come from reading the files named below and the migration
headers in `packages/db/prisma/migrations`. Nothing was run on a device or against a database, so
"built" means "the code is there", not "tested". Market facts come from a web search pass; many
competitor details could not be opened at source and are marked **(unverified)**. Check a vendor's
own page before quoting a price or feature in marketing.

**One thing to know first.** `docs/company-expenses.md` is out of date. It still lists as
"deferred" several things that are now built (notifications, undo, audit of agent writes, web
authoring, agent tools). `docs/qa/company-usecases-2026-12.md` (1,298 cases, gap list G-01 to G-44)
is the better map; this report says which of its gaps are now closed.

---

## 1. What Waves has today

Paths are under `/Users/in45889244/madan/baaki`. `[id]` screens live in
`apps/mobile/src/app/group/[id]/`; components in `apps/mobile/src/components/company/`.

### Setup, roles, security

| Feature                                                                                                                                      | Where                                                                                                                                                              |
| -------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Company list and switcher (one card per company, counts by role)                                                                             | `apps/mobile/src/app/companies.tsx`                                                                                                                                |
| Create company: name, currency, optional logo; first company free, more need a paid slot                                                     | `apps/mobile/src/app/new-company.tsx`, `CompanySlotSheet.tsx`, migration `company_slots`                                                                           |
| Roles: owner (admin), manager with own team, employee, vendor login. Privacy enforced in the database (an employee sees only their own rows) | migrations `company_managers_pools`, `company_vendors`; `packages/core/src/company/phase4.ts`                                                                      |
| Two-step login per company: own TOTP, authenticator app, new-phone approval by owner or manager                                              | `twoStep/RequireTwoStep.tsx`, `twoStep/TwoStepPeople.tsx`, `apps/mobile/src/data/companyTwoStep.ts`, `supabase/functions/two-step-*`, migration `company_two_step` |
| Company details card (address, bank, UPI), logo, departments, tags, employee IDs                                                             | `company-details.tsx`, `details/*`, `DepartmentSheet.tsx`, `CompanyTagsSheet.tsx`                                                                                  |
| Import employees, clients or vendors from a file, phone contacts or a Google Sheet link                                                      | `company-import.tsx`, `packages/core/src/companyImport`                                                                                                            |
| Suspension and lapsed-slot read-only state                                                                                                   | `SuspendedBanner.tsx`, migration `company_moderation`                                                                                                              |
| Company storage quota and storage packs                                                                                                      | `company-storage.tsx`, `CompanyStorageBanner.tsx`                                                                                                                  |

### People, attendance, leave

| Feature                                                                                   | Where                                                                                                 |
| ----------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| People list, add, reports-to, sites, employment type, end employment with reason, restore | `company-people.tsx`, `bar/CompanyPeople.tsx`, `CompanyEmploymentControl.tsx`, `RestoreEmployees.tsx` |
| Employee screen: overview, attendance, tasks, expenses, details tabs                      | `company-statement.tsx`, `employee/EmployeeTabs.tsx`, `CompanyStatementView.tsx`                      |
| Daily attendance: present / half / absent, search, mark all, note, hours and overtime     | `company-attendance.tsx`, `work/AttendanceView.tsx`, `work/AttendanceRow.tsx`                         |
| Month attendance grid for one person                                                      | `AttendanceMonth.tsx`                                                                                 |
| Leave requests, leave policy and balances, upcoming time off                              | `company-leave-policy.tsx`, `LeaveBalances.tsx`, `packages/core/src/company/leaveBalance.ts`          |
| Company calendar (events, holidays, agenda)                                               | `company-calendar.tsx`, `CompanyCalendarGrid.tsx`, `CompanyCalendarSheets.tsx`                        |

### Money: claims, advances, bata, wages

| Feature                                                                                                                                                                                       | Where                                                                                                                                 |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| Add entry: expense, bata (days x rate), advance, wages, reimbursement; photos; duplicate hint; mileage (km or mi); GST and vendor fields for India                                            | `company-entry.tsx`, `EntryForm.tsx`, `CompanyEntryPhotos.tsx`                                                                        |
| Paid directly by the company (no employee)                                                                                                                                                    | migration `company_paid_direct`, `company-entry.tsx`                                                                                  |
| Approvals on/off, one-tap approve from the list, reject with note, second-owner rule, "over policy" flag                                                                                      | `dashboard/PendingApprovals.tsx`, `bar/CompanyPending.tsx`, `company-entry-view.tsx`, `CompanyRules.tsx`, `CompanyPolicyEditor.tsx`   |
| Bulk reimburse (netting advances already given)                                                                                                                                               | `packages/core/src/company/index.ts`, migration `company_expenses_3`                                                                  |
| Wage run: per day, per hour + overtime, per piece, fixed weekly or monthly; owner-chosen advance recovery, deductions, rounding, part pay; split across sites; runs over 100 people are split | `company-wages.tsx`, `WageRowEditor.tsx`, `packages/core/src/company/wageRow.ts`, `wageRuns.ts`, migration `company_wages_contractor` |
| Final settlement when someone leaves, advance write-off, undo for payments                                                                                                                    | `apps/mobile/src/data/companyUndo.ts`, migration `company_leaving_and_undo`                                                           |
| Manager cash pool (float), sites and site budgets, working capital card and company-wide caps                                                                                                 | `CompanyCash.tsx`, `CompanySites.tsx`, `company-budgets.tsx`, `dashboard/WorkingCapital.tsx`, `packages/core/src/company/capital.ts`  |
| Plain error messages for refused changes, in four languages                                                                                                                                   | `packages/core/src/company/errors.ts`, used by `apps/mobile/src/lib/errors.ts` and `sync/engine.ts`                                   |

### Vendors, clients, documents

| Feature                                                                                                                                                      | Where                                                                                                                                                         |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Vendor list, ledger, bills with photos, payments, advances, QR scan, vendor's own login, "not received", reply, remind                                       | `company-vendors.tsx`, `vendors/*`, `packages/core/src/company/vendors.ts`, migration `company_vendor_notify`                                                 |
| Vendor orders (purchase orders)                                                                                                                              | `company-vendor-order.tsx`, `company-vendor-order-detail.tsx`, `packages/core/src/company/vendorOrders.ts`                                                    |
| Clients, inquiries and follow-ups (a light CRM)                                                                                                              | `company-clients.tsx`, `clients/*`, `company-inquiry.tsx`, `company-followups.tsx`                                                                            |
| Estimates and bills: line items, discount, numbering, estimate to bill, record payment, due date, overdue filter, PDF, print, UPI QR, WhatsApp reminder text | `company-bills.tsx`, `company-bill.tsx`, `company-bill-form.tsx`, `packages/core/src/company/documents.ts`, `billUpi.ts`, `apps/mobile/src/lib/companyDocPdf` |
| Complaint tickets from clients                                                                                                                               | `company-tickets.tsx`, `tickets/*`, `packages/core/src/company/tickets.ts`                                                                                    |
| Company files                                                                                                                                                | `company-files.tsx`, `packages/core/src/company/files.ts`                                                                                                     |

### Work, reports, notifications, assistants

| Feature                                                                                                                                                                                                                                                                               | Where                                                                                                            |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| Daily work tasks: assignee, helpers, priority, due time, photos, task number, board on Home                                                                                                                                                                                           | `company-work.tsx`, `work/*`, `dashboard/OverviewTaskBoard.tsx`, `packages/core/src/company/workday.ts`          |
| Owner, manager and employee home screens; reorderable Overview cards                                                                                                                                                                                                                  | `dashboard/OverviewHome.tsx`, `ManagerHome.tsx`, `EmployeeHome.tsx`, `OverviewGrid.tsx`                          |
| Company export (statement or summary) as PDF or Excel; four task and attendance reports                                                                                                                                                                                               | `CompanyExport.tsx`, `work/WorkExportSheet.tsx`, `apps/mobile/src/data/companyExport.ts`, `companyWorkExport.ts` |
| Activity feed, money dates ("coming up"), payments list                                                                                                                                                                                                                               | `company-activity.tsx`, `company-upcoming.tsx`, `company-payments.tsx`                                           |
| Push notifications for claims, leave, tasks, bills, vendor flow; one daily reminder job at 9 am company time                                                                                                                                                                          | migrations `company_notifications`, `company_vendor_notify`                                                      |
| Voice: record advances, wages, bata and attendance; ask spend and approval questions                                                                                                                                                                                                  | `apps/mobile/src/lib/voiceCompany.ts`, `supabase/functions/voice-agent`                                          |
| MCP connector, 12 company tools: `company_overview`, `list_company_people`, `list_company_entries`, `list_attendance`, `list_work_tasks`, `list_clients`, `list_company_agent_writes`, `add_company_entry`, `set_attendance`, `set_work_task`, `upsert_client`, `save_estimate_draft` | `apps/agent-mcp/src/companyTools.ts`                                                                             |
| Owner controls for assistants: master switch, "agent changes need approval", revoke a link, log of what agents did, money caps                                                                                                                                                        | `AgentAccessSection.tsx`, migrations `company_agents`, `agent_writes_and_caps`                                   |
| Web company app (team, wages, bills, vendors, clients, tickets, calendar, export and more)                                                                                                                                                                                            | `apps/web/src/app/c/[groupId]/*`                                                                                 |

### Gaps from the 2026-12 catalogue that are now closed

G-01 to G-07, G-09, G-10, G-11, G-12 and G-22 are built (migrations `company_wages_contractor`,
`company_leaving_and_undo`, `company_vendor_notify`, `company_bill_due_on`; core `errors.ts`,
`wageRuns.ts`). Of the 12 failing test rows, 11 are fixed by `company_leaving_and_undo`,
`company_verified_bug_fixes`, `company_post_deploy_fixes` and the digit fix in
`packages/core/src/money/input.ts`. One is still open: see bug B1 below.

Still open from that list: G-08 (partly: only vendor bills are reminded), G-13 to G-21, G-23 to
G-26, G-29, G-31 to G-39. No code was found for any of these.

---

## 2. The market in 2026

Source quality is uneven. Items marked (unverified) come from general product knowledge, not from a
page that was opened.

| Product                  | What it does well                                                                                                                                           | What owners complain about                                                                                                                  |
| ------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| **Expensify**            | Receipt scan (SmartScan) that reads tax; Concierge AI takes plain-language requests; an MCP server for ChatGPT and Claude; chat-style approvals             | Pricing is confusing and sources disagree; migration to the new app and a cluttered screen (unverified)                                     |
| **Zoho Expense**         | Cheap; receipt autoscan with a monthly quota per user; cash advances and petty cash; map mileage; approval workflows                                        | Features gated by plan and scan quota (unverified)                                                                                          |
| **Ramp / Brex**          | AI agents approve low-risk claims and state a reason; policy answers in Slack or SMS; both have MCP connectors; Brex lists 28 actions in Claude and ChatGPT | Built around corporate cards, so little value for a cash-and-UPI crew (unverified); receipt upload through chat is weak on Ramp's connector |
| **Khatabook / OkCredit** | Dead-simple ledger; reminders by SMS and WhatsApp (unverified); Pagarkhata does attendance and auto salary; local languages                                 | OkCredit needs internet to update; salary slips and SMS sit behind Premium                                                                  |
| **Vyapar / myBillBook**  | GST invoices; share on WhatsApp; works offline; myBillBook has staff attendance and payroll                                                                 | A reviewer got a blank invoice file on WhatsApp; calculation and offline reliability complaints on myBillBook                               |
| **QuickBooks / Wave**    | Estimate to invoice; recurring invoices with automatic reminders (Wave); Intuit AI agents send invoices and chase payments                                  | Wave: thin support, price rises; QuickBooks price creep (unverified)                                                                        |
| **Jobber**               | Quotes a client can approve online, client hub, "on my way" texts (all unverified at source); scheduling tied to billing                                    | Glitches, slow support, forced re-login every 24 hours                                                                                      |
| **Connecteam**           | GPS stamp at clock-in on the base plan; geofence and kiosk on higher plans; tasks and checklists                                                            | Features gated behind higher plans; learning curve                                                                                          |

**Table stakes in 2026:** receipt scan that fills the form; approvals with a reason trail; mileage
and per diem; advances; offline capture; estimates and invoices shared by link or WhatsApp; roles;
an export an accountant can use; a free or very cheap entry plan; a location stamp at clock-in
(US, UK, Australia); attendance that calculates pay (India).

**Emerging:** MCP connectors (Expensify, Ramp, Brex confirmed); approval agents with an adjustable
level of autonomy; doing the job inside chat rather than a separate app; agents that chase payments.

**Where Waves is already ahead:** attendance, wages, advances, bata, vendors and client bills in
one app with privacy enforced in the database; real offline sync; piece-rate and overtime wages;
an MCP connector with owner controls and an audit log; voice entry; a vendor's own login.
None of the eleven products bundles all of that for a 5 to 50 person crew.

**Where Waves is behind:** no receipt scan on company claims; almost no motion or haptics in the
company screens; reminders cover vendor bills only; no limited roles; no payslip; no tax line on a
bill; a client cannot open or accept an estimate online; no clock-in by the worker.

---

## 3. Ranked improvements

Impact H / M / L, effort S / M / L. "Migration" means a database migration is needed.

### 1. Scan a receipt to fill a company claim (H / M, no migration)

- **Problem.** A worker with a fuel bill types the amount, date, vendor and category by hand. The
  personal side of Waves already scans receipts; the company side refuses on purpose
  (`docs/company-expenses.md`: "no ... receipt-parse path"). `company-entry.tsx` has camera capture
  but no parsing.
- **Market.** Expensify SmartScan, Zoho autoscan. This is the single most-praised feature in the
  category.
- **Change.** After the photo is taken in `company-entry.tsx`, send it to the existing
  `supabase/functions/receipt-parse` and prefill amount, date, vendor and (India) GST. The photo
  still goes to the private company bucket; only the parse call is new. Meter it like personal
  scans (a config value, not a schema change). Needs a privacy review because the company bucket
  was deliberately kept off shared paths.
- **UX.** Camera is the first button, not the last. Fields the scan filled get a small "from
  photo" mark and stay editable. If the scan fails, the form is simply empty: no error screen.
- **Motion.** A soft highlight sweeps each filled field once (200 ms, staggered 40 ms). Reduced
  motion: fields just appear filled.

### 2. Motion and touch feedback across the company screens (H / S-M, no migration)

- **Problem.** The app has standard motion parts (`components/standard/ValueTick.tsx`,
  `ListPresence.tsx`) with reduced motion built in. A search of the roughly 110 files in
  `components/company` and the `company-*.tsx` screens found none of them in use, no `Animated`
  views, and haptics in one file only (`dashboard/OverviewGrid.tsx`). Totals blink, approved rows
  vanish, and marking attendance gives no feel.
- **Market.** Competitor motion details could not be verified. This is a gap against Waves's own
  personal screens, not against a named rival.
- **Change.** Apply the existing parts; do not invent new ones. Section 4 lists the places.
- **UX.** Motion only where something changed because of the user's tap. Nothing loops.
- **Motion.** See section 4.

### 3. Reminders for the owner's own work, not only vendor bills (H / S-M, migration: function only)

- **Problem.** `waves_company_daily_reminders` (migration `company_vendor_notify`) only loops over
  vendor bills. Claims pending three days, overdue tasks, overdue client bills and "attendance not
  marked today" produce no nudge. The notifications migration says so itself: "Skipped on purpose:
  overdue tasks (no scheduler)". The scheduler now exists.
- **Market.** Wave's automatic invoice reminders are what its users praise most. Khatabook's whole
  pitch is the reminder.
- **Change.** Add four branches to the same hourly job, each with a per-day dedupe key and the
  existing "more than 5 becomes one summary" rule: pending claims (to the reviewer), overdue tasks
  (assignee and creator), overdue client bills (owner only, never the client), attendance not
  marked by a set hour (off by default).
- **UX.** One push, one tap, lands on the right list with the filter already set.
- **Motion.** None.
- **Check first.** The reminder titles are English text built in SQL
  (`vendor_name || '''s bill is due tomorrow'`). Confirm whether `notify-fanout` re-renders by kind
  in the reader's language; if not, new reminders will arrive in English for Tamil, Hindi and
  Arabic users (catalogue gap G-24).

### 4. Approve faster: swipe, approve all shown, undo (H / S, no migration)

- **Problem.** `PendingApprovals.tsx` has a one-tap approve per row. An owner with 30 small claims
  taps 30 times, and a wrong tap has no quick way back.
- **Market.** Ramp's agents clear low-risk claims in bulk and escalate only 10 to 15 percent.
  Catalogue gap G-20.
- **Change.** "Approve all shown" (respects the current filter; skips over-policy and second-owner
  claims and says how many were skipped), swipe right to approve, and a 5-second Undo on the toast
  before the change is sent. Send the existing transition once per claim; a bulk RPC is not needed
  at this size.
- **UX.** Over-policy claims are never in the bulk set. The confirm line reads "Approve 12 claims,
  ₹8,450?".
- **Motion.** Approved row slides out and the rows below close up (`ListPresence`); the pending
  count ticks down (`ValueTick`); a light haptic per approve. Reduced motion: row disappears, no
  slide.

### 5. Two limited roles: Supervisor and Accountant (H / M-L, migration)

- **Problem.** Today a person is owner, manager or employee. A manager sees money. A site
  supervisor who should only mark attendance and tasks, and an outside accountant who should only
  read and export, both have no fitting role. No code for either was found. Catalogue gap G-18.
- **Market.** Every product in the list has roles; Connecteam and Zoho sell them as a plan step.
- **Change.** Two presets, not a permission grid: Supervisor (attendance and tasks for a team, no
  amounts shown) and Accountant (read everything, export, no writes). Both are new role values plus
  changes to the access helpers, so this touches RLS and needs the full privacy test suite.
- **UX.** "Make supervisor" sits beside "Make manager" as one tap. The role is explained in one
  line: "Marks attendance and tasks. Cannot see money."
- **Motion.** None.

### 6. Payslip and payment voucher, shared on WhatsApp (H / S-M, slip: no migration; method and reference: migration)

- **Problem.** After a wage run the worker gets a push and a statement line. There is no slip to
  show a family member or a bank, and no record of how it was paid (cash, UPI, bank). No payslip or
  voucher code was found. Catalogue gap G-21.
- **Market.** Pagarkhata sells salary slips as a Premium feature. myBillBook lists payroll slips.
- **Change.** Step one, no schema: a one-page slip PDF from the wage line (period, days or hours or
  pieces, gross, advance cut, deductions, net, company name and logo) through the existing print
  path used by bills, with a Share button on the "paid" row. Step two: reuse the vendor payment
  fields (`method`, `reference`) on wage, advance and reimbursement entries.
- **UX.** After "Pay", each paid row shows "Share slip". One tap opens the share sheet.
- **Motion.** See section 4, wage run.

### 7. "Earned so far" on the worker's home (M-H / S, no migration)

- **Problem.** `dashboard/EmployeeHome.tsx` shows a balance, three numbers and the month grid. It
  does not answer the question a daily-wage worker asks every evening: how much have I earned this
  week, and how much advance is still to be cut? Catalogue gap G-35.
- **Market.** Pagarkhata shows salary to date. Earned-wage products are built on this one number
  (unverified).
- **Change.** One read-only line from data the phone already holds: "This week: 4.5 days, about
  ₹3,600. Advance still to cut: ₹2,000." Shown only when the person has a saved pay type and rate.
  The word "about" matters: the wage run is the truth.
- **UX.** No tap needed. Hidden for salaried staff where it adds nothing.
- **Motion.** The figure ticks (`ValueTick`) when a new attendance mark syncs in.

### 8. An estimate the client can open and accept, with an optional tax line (H / M-L, migration)

- **Problem.** An estimate leaves Waves as a PDF. The owner never learns whether the client opened
  it, and "accepted" is a status the owner sets by hand. Separately,
  `packages/core/src/company/documents.ts` has lines and a discount but no tax line, so a UK, UAE or
  Australian business cannot show VAT or GST on a bill at all.
- **Market.** Jobber's online quote approval and client hub (unverified at source), QuickBooks
  estimate to invoice, Vyapar and myBillBook GST invoices.
- **Change.** (a) A private read-only web link per estimate or bill with one "Accept" button that
  sets the status and notifies the owner. (b) One optional line on the document: a label ("VAT",
  "GST", "Sales tax") and a percent, added to the total. Keep the existing position that Waves does
  not make a legal tax invoice and does not file anything (catalogue G-42); this is a printed line,
  not compliance. Both need columns and a token table.
- **UX.** Share gives a link first, PDF second. The owner's list shows "Seen" and "Accepted" chips.
- **Motion.** The status pill changes colour with a 180 ms cross-fade when the accept arrives.
- **Push back.** If time is short, ship (b) alone. It is what blocks use outside India.

### 9. Change history on an entry, and a lock on closed periods (M-H / M, migration)

- **Problem.** An edited amount leaves no trace of the old value, and nothing stops an edit to
  last month's entries after the accountant has the export. No history or lock code was found.
  Catalogue gap G-23.
- **Market.** Approval and audit trails are table stakes in Expensify, Zoho and Ramp.
- **Change.** A trigger writes the old row to a history table; the entry screen gets a "History"
  row. One date on the company, "locked up to", refuses edits and voids on or before it except for
  an owner who unlocks.
- **UX.** History is a plain list: who, when, what changed. Locking is one row in company rules.
- **Motion.** None.

### 10. Pick the kind of business when creating a company (M / S, no migration likely)

- **Problem.** `new-company.tsx` asks for name, currency and logo, then drops every owner on the
  same Overview. A two-person shop and a 60-person site crew see the same tiles. The catalogue is
  written for contractors, but the five markets include offices and service firms.
- **Market.** Jobber and Connecteam both ask the trade at sign-up and shape the home screen
  (unverified).
- **Change.** One optional question with four picture tiles (Site crew, Shop, Services, Office)
  that only sets which Overview cards start visible, using the layout the Overview already stores.
  Nothing is locked; "Edit layout" still shows everything.
- **UX.** Skippable. One tap. No second screen: it sits under the name field.
- **Motion.** Tiles use the standard press scale; the chosen one gets the brand ring.

### 11. Worker check-in the supervisor confirms (M / M, migration)

- **Problem.** Only an owner or manager marks attendance. In the US, UK and Australia a location
  stamp at clock-in is on Connecteam's base plan, so its absence will be noticed there.
- **Earlier decision.** The catalogue calls self check-in with photo or GPS over-engineering
  (G-40) for Indian site crews, where the owner marks attendance himself. That still holds for
  India.
- **Change.** The smallest version only: the worker taps "I'm here", which creates a pending mark
  the supervisor confirms in the normal attendance list. An optional single location stamp at that
  moment, off by default, never tracked afterwards. No geofence, no kiosk, no selfie.
- **UX.** One big button on the employee home, shown only when the owner turns it on.
- **Motion.** Button fills and shows a tick with a light haptic.
- **Recommendation.** Build only if US, UK or Australian trial users ask. Do not build ahead of
  demand.

### 12. Connector: read more, and take a receipt (M / M, no migration likely)

- **Problem.** The 12 tools cover people, entries, attendance, tasks, clients and estimate drafts.
  An assistant cannot answer "which vendor bills are overdue?", "who is still owed wages?" or "what
  needs me today?", and cannot attach a receipt to a claim it files.
- **Market.** Expensify, Ramp and Brex all ship connectors now, so having one is no longer rare.
  Their shared weak spot is file upload through chat.
- **Change.** Read-only tools first: `list_vendors` with balances, `list_bills` (with overdue),
  `wages_due`, and one `needs_attention` summary that mirrors the owner's Home. Then receipt
  attach on `add_company_entry`. Keep the current rule that an assistant never approves, pays or
  deletes.
- **UX.** Nothing in the app changes except new lines in the agent log.
- **Motion.** None.

### 13. Smaller items worth doing

| #   | Item                                            | Problem and change                                                                                               | Impact / effort | Migration     |
| --- | ----------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- | --------------- | ------------- |
| 13a | Weekly off and "paid" lock on attendance (G-16) | Sundays count as absent; a mark inside a paid period can be changed silently. Add weekly-off days and a warning. | M / S-M         | Yes           |
| 13b | Rate with a start date (G-15)                   | A raise mid-week changes the whole week. Store rates with a from-date.                                           | M / M           | Yes           |
| 13c | Attendance per site (G-17)                      | Days cannot be split across sites for costing. Optional site on the mark.                                        | M / M           | Yes           |
| 13d | Copy yesterday, repeat a task (G-32)            | Same tasks re-typed daily. "Copy yesterday's tasks" needs no schema; repeat rules do.                            | M / S           | No for copy   |
| 13e | Employee asks for an advance (G-19)             | Requests happen on WhatsApp and get lost. A pending advance the reviewer approves.                               | M / M           | Yes           |
| 13f | Same amount to many people (G-20)               | Festival bonus to 40 people is 40 entries. Multi-select on the entry form.                                       | M / S-M         | No            |
| 13g | Accountant export presets                       | Excel export exists but no column layout matches Tally, QuickBooks or Xero. Add three CSV presets.               | M / S           | No            |
| 13h | Cash book (G-36)                                | No single day-by-day list of money in and out. One screen over data already held.                                | M / S           | No            |
| 13i | Low float and budget alerts (G-29)              | A manager's float goes negative without a word. Three threshold pushes.                                          | M / S           | Function only |
| 13j | Partial delivery and order to bill (G-13)       | An order is all-or-nothing. Received quantity and "Make bill".                                                   | M / M           | Yes           |
| 13k | Worker records (G-33)                           | No ID proof, bank details or permit expiry. Matters most in the UAE.                                             | M / M           | Yes           |
| 13l | Web files page (G-31)                           | `apps/web/src/app/c/[groupId]` has no files page; the phone does.                                                | L / S           | No            |
| 13m | Hand over ownership in one step (G-25)          | "Make X the owner and leave" takes several steps today.                                                          | L-M / S         | Small         |

### 14. Bugs and code quality found in this read

| #   | Finding                                                                                                                                                                                                                                | Where                                                                                     | Impact / effort                       | Migration                       |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- | ------------------------------------- | ------------------------------- |
| B1  | A deleted company is never purged. The purge job filters `type <> 'company'`, so its rows and photos stay for good. Catalogue row C1260, still open.                                                                                   | `packages/db/prisma/migrations/20261219090000_purge_deleted_groups/migration.sql` line 35 | M (storage cost, privacy promise) / M | Yes                             |
| B2  | "Mark all present" sends one write per person in a loop (`for (const p of change) write(...)`). For 200 workers that is 200 queued changes with no single result; if some fail the owner is not told which. Not confirmed on a device. | `components/company/work/AttendanceView.tsx` around line 286                              | M / S-M                               | No (a batch RPC would need one) |
| B3  | Attendance and most company lists render with `ScrollView` and `.map`, not a recycled list. Only two company files use `FlatList`. Fine at 20 people, likely slow at 300. Not measured.                                                | `work/AttendanceView.tsx` line 326 and others                                             | M at scale / M                        | No                              |
| B4  | The "Create new" button on the company list is a hand-built `Pressable` with its own padding and radius instead of the shared `Button`, so it has no press feedback and can drift from the standard.                                   | `apps/mobile/src/app/companies.tsx` lines 105 to 124                                      | L / S                                 | No                              |
| B5  | The name field on create company hard-codes `borderRadius: 12`, `fontSize: 13` and `16` rather than theme tokens.                                                                                                                      | `apps/mobile/src/app/new-company.tsx` lines 131 to 157                                    | L / S                                 | No                              |
| B6  | Reminder push text is English built in SQL. Whether it is translated before delivery was not checked.                                                                                                                                  | migration `company_vendor_notify`, lines 586 to 596                                       | M if untranslated / S to check        | Function only                   |
| B7  | `docs/company-expenses.md` lists built features as deferred. New contributors and agents will be misled.                                                                                                                               | `docs/company-expenses.md`, "Deferred" and "Later"                                        | L / S                                 | No                              |

B2, B3 and B6 are readings of the code, not observed failures. Test before fixing.

---

## 4. Animation and motion opportunities

Rules for all of them: use the existing `ValueTick`, `ListPresence`, press scale and
`useReducedMotion` from `@/lib/reducedMotion`; 180 to 220 ms with the app's ease-out; nothing
loops; under reduced motion the state changes at once and the haptic stays.

| #   | Where                                                                                                | What moves                                                                                                                                                                                                  | Reduced motion                          |
| --- | ---------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------- |
| A1  | **Attendance mark** (`work/AttendanceRow.tsx`, `AttendanceView.tsx`)                                 | The Present / Absent control's thumb slides (180 ms) with a light haptic. The "present today" count at the top ticks. "Mark all" runs a quick wave down the visible rows (25 ms apart, first 12 rows only). | Thumb jumps, count swaps, no wave.      |
| A2  | **Wage run paid** (`company-wages.tsx`)                                                              | On success each ticked row turns to "Paid" in order (30 ms apart), the total to pay ticks down to zero, one success haptic, then the "Share slip" action fades in.                                          | All rows change together; haptic only.  |
| A3  | **Approve a claim** (`dashboard/PendingApprovals.tsx`)                                               | Swipe or tap: row slides out, rows below close up, the pending count ticks down, Undo toast rises.                                                                                                          | Row is removed, no slide.               |
| A4  | Budget, float and working-capital bars (`CompanySites.tsx`, `CompanyCash.tsx`, `WorkingCapital.tsx`) | Bar grows from its last width to the new one (300 ms) when a spend lands; colour shifts to warning past 80 percent.                                                                                         | Bar jumps to the new width.             |
| A5  | Bill status (`company-bill.tsx`)                                                                     | Recording a payment cross-fades the pill from Unpaid to Part paid to Paid and ticks the amount due.                                                                                                         | Pill swaps.                             |
| A6  | Home tiles (`dashboard/OverviewHome.tsx`)                                                            | The three stat figures tick when a sync changes them. Skeleton to content is a 150 ms cross-fade, not a pop.                                                                                                | No tick, no fade.                       |
| A7  | Task done (`work/WorkTaskSections.tsx`)                                                              | Checkbox draws its tick (160 ms), the row moves to Done with a layout glide.                                                                                                                                | Row moves at once.                      |
| A8  | Two-step code (`twoStep/*`)                                                                          | A wrong code shakes the boxes once (three 6 dp moves, 240 ms) with an error haptic; a right code fills them green before the screen opens.                                                                  | Boxes turn red or green only.           |
| A9  | Entry saved (`company-entry.tsx`)                                                                    | Save button turns into a tick for 400 ms before the screen closes, so the worker sees it landed even offline.                                                                                               | Tick shown without the change of shape. |

Do not animate: the wage row editor's numbers while typing, long lists on first open, anything in
an export or print path.

---

## 5. Suggested order

1. Items 2, 4 and 7, plus bugs B4 and B5: no migration, small, and felt on day one.
2. Item 3 (reminders), after the language check in B6.
3. Item 6 step one (slip PDF) and item 1 (receipt scan, after a privacy review).
4. Item 8b (tax line), which unblocks the UK, UAE and Australia.
5. Item 5 (limited roles) and item 9 (history and lock): larger, both touch privacy rules.
6. B1 (purge deleted companies).
7. Items 10 to 13 as demand shows.

## 6. Not checked

- Nothing was run on a phone, an emulator or a database. Screen behaviour is read from code.
- The web company app was listed, not read.
- Competitor motion, UAE and Australia specifics (WPS, STP), app-store and Reddit review text were
  not found or not opened.
- Whether `notify-fanout` translates company pushes (B6).
- List speed with hundreds of people (B3).
