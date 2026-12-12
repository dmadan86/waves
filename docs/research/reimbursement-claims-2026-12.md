# Employee reimbursement claims: research and recommendation (Dec 2026)

Owner's ask: an employee travels for a day, photographs bills, and at day end hands the employer one
printable PDF with every line (description, place, time, amount) and every receipt. Employers need
to review and reimburse with confidence.

Method: code and docs read in this repo; web searches on competitors, pains and record rules. Where a
source was a vendor blog or could not be confirmed it is marked "unverified". Not legal or tax advice.

## 1. Executive summary

1. **Waves already has most of the plumbing.** Company entries, up to 10 private receipt photos per
   entry, optional approvals with a reject note, mileage, GST fields, policy limits, duplicate hint,
   bulk "reimburse" that records the payment, and PDF/Excel statement export all exist.
2. **The missing piece is the unit of work: a "Claim" (a day or trip).** Today every expense is
   submitted and reviewed alone, and the PDF is a ledger with no photos, no place and no time. The owner's
   mental model ("hand over my day's bills") has no screen.
3. **The PDF is the product.** Competitors' reports are built around one document per trip; auditors
   and accountable-plan rules want amount, date, place, purpose and the receipt together
   ([IRS basics](https://use.expensify.com/resource-center/guides/irs-receipt-requirements)).
   Today's export explicitly excludes photos (`docs/company-expenses.md`, Phase 2 mobile).
4. **Location is the real gap.** Group expenses have a place picker and map; Company entries have only
   free-text from/to for mileage, no coordinates and no "captured at" time.
5. **Challenge to the ask:** do not build a new "reimbursement app". Build a Claim wrapper over the
   existing entries plus a photo-embedded PDF. Make the PDF work for people with no company, because
   that is the cheap growth loop ("WhatsApp for finance": the PDF travels by WhatsApp or email).

## 2. What Waves has vs the gap

| Need from the ask                | Exists today                                                                                               | Gap                                                                                                          |
| -------------------------------- | ---------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| Add expense with photo           | `company-entry` camera/library, EXIF-stripped, up to 10 photos in private R2 bucket (`CompanyEntryPhotos`) | Photo is staged then uploaded after sync; no "capture then fill" flow                                        |
| Auto fill from receipt (OCR)     | Personal/group `receipt-parse` function exists                                                             | Company refuses it by design ("no receipt-parse path"); feature-gap doc #1 proposes lifting it with a review |
| Location                         | `LocationField`, `LocationPickerSheet`, `MapPreview`, `captureLocationIfGranted` on group expenses         | Not on company entries (from/to text only); no lat/lng or place stored                                       |
| Time evidence                    | `occurred_on` is a date; sync has created/updated times                                                    | No "captured at" time shown to a reviewer                                                                    |
| Group a day or trip              | Nothing (`company_projects` are sites, not trips)                                                          | No Claim object                                                                                              |
| Submit to employer               | Per-entry `submitted` status when approvals are on                                                         | No "Submit my day" action; no single notification                                                            |
| Approve or reject per line       | `company_entry.transition` with required reject note, second-owner option, manager chain                   | Reviewer sees lines one by one, with no photo-and-total view of the whole claim                              |
| Reimbursed status (records only) | `waves_company_reimburse` bulk record, "Reimbursed on <date>", advance-aware                               | Not tied to a claim; employee sees status per entry only                                                     |
| Mileage                          | `distance_rate`, km/mi, rate per employee or company                                                       | Typed distance, no GPS trace                                                                                 |
| Per diem                         | Bata (days x daily rate) is the closest thing                                                              | No city/meal-split per diem                                                                                  |
| Policy checks                    | `receipt_above`, period limits warn/block, "Over policy" flag                                              | Fine for V1                                                                                                  |
| Duplicate detection              | Likely-duplicate hint on the add form                                                                      | Hint only; no photo hash                                                                                     |
| Printable PDF with receipts      | Statement PDF/Excel and group export, no photos by design                                                  | **Main gap**: claim report with images, place, time, notes                                                   |
| Personal user with no company    | Personal expenses, personal export                                                                         | No "work claim" tag or sendable PDF                                                                          |
| Privacy (employee sees only own) | Enforced by RLS and RPCs; manager sees own team                                                            | Reuse as is                                                                                                  |
| Multi-currency                   | Company currency only; spoken foreign currency is asked, not converted                                     | V2                                                                                                           |

Related prior research: `docs/research/feature-gap-2026-12/company.md` (receipt scan ranked first),
`docs/company-expenses.md` (phases 1 to 4).

## 3. Competitor matrix

Evidence is thin where marked "unverified": the searches returned mostly vendor blogs and pricing
aggregators, and none described PDF layouts.

| Product                                           | Claim unit                                | Receipt capture and OCR                              | Per diem / mileage                                            | Status and approval                 | Small-team price                                                                                                                                                                                                                           |
| ------------------------------------------------- | ----------------------------------------- | ---------------------------------------------------- | ------------------------------------------------------------- | ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Expensify                                         | Report of expenses                        | Photo, email forward, import; SmartScan              | Mileage, per diem (from existing gap doc)                     | Approval workflow, audit trail      | Submit free; Collect about $5 per member per month; Control higher and sources disagree ([Corpay](https://www.corpay.com/resources/blog/expensify-pricing), [Engine](https://engine.com/blog/expensify-pricing)). PDF layout: not found    |
| Zoho Expense                                      | Expense report, trips                     | Autoscan with plan quota                             | GPS mileage on some plans; per diem automation Premium only   | Simple approval free; advanced paid | Standard about $5 per active user per month, Premium about $9; "active" means someone created an expense ([Zoho](https://zoho.com/expense/pricing), [comparison](https://www.zoho.com/expense/pricing-comparison)); regional prices differ |
| SAP Concur                                        | Expense report                            | Receipt capture, matching more manual (vendor claim) | Per diem limits by city, receipt rules by type (vendor claim) | Rules cover most scenarios          | Quote only; built for mid-size and up ([Ramp comparison](https://ramp.com/blog/expensify-vs-concur-vs-ramp), vendor-biased)                                                                                                                |
| Ramp, Brex                                        | Card transactions plus reimbursements     | Receipt matching and automation                      | Receipt rules, policy agents                                  | Agents clear low-risk items         | Built around corporate cards ([Ramp receipts](https://ramp.com/receipt-automation))                                                                                                                                                        |
| Fyle (now Sage Expense Management, per Ramp blog) | Report                                    | Receipt scan, card feed                              | Mileage, per diem (unverified)                                | Policy, approvals                   | Usage-based: only users who created an expense that month count ([Fyle pricing](https://www.fylehq.com/pricing))                                                                                                                           |
| Happay (India)                                    | Report, advances                          | Scan, GST fields                                     | Mileage, per diem (unverified)                                | Approvals                           | Demo only, no public price ([G2](https://www.g2.com/compare/happay-vs-rydoo-vs-spendesk-vs-pleo))                                                                                                                                          |
| Rydoo                                             | Report                                    | Scan                                                 | Mileage, per diem (unverified)                                | Approvals                           | From about EUR 8 per user ([G2](https://www.g2.com/compare/happay-vs-rydoo-vs-spendesk-vs-pleo))                                                                                                                                           |
| Pleo, Spendesk                                    | Card spend with receipt chase             | Receipt upload from phone                            | Limited (unverified)                                          | Card limits replace approvals       | Pleo from about $50 per month yearly (aggregator, unverified); Spendesk quote only                                                                                                                                                         |
| QuickBooks, Xero                                  | Expense claim inside the accounting suite | Basic attach                                         | Mileage in suite                                              | Approver                            | Not confirmed by this research                                                                                                                                                                                                             |
| Splitwise                                         | Not applicable (no employer flow)         | Receipt photo, Pro                                   | None                                                          | None                                | Not relevant beyond the habit of sharing a bill                                                                                                                                                                                            |

What small businesses actually use (inference, not measured): a WhatsApp photo, a spreadsheet and bank
transfer. The incumbents price per active member per month and lead with cards and accounting sync,
which a 5-person crew with cash and UPI does not need.

**Takeaways.** (a) Per-active-user pricing is the norm, so "Free for the employee, pay only when the
company wants approvals and storage" is a credible wedge. (b) OCR is table stakes but not the first
win; the report document is. (c) Nobody in the evidence set targets "no company yet" users.

## 4. Pains

Employee (sources are vendor blogs and a news item; the Reddit angle did not surface in search):

- Lost or unreadable receipts; small amounts "not worth the hassle" so money is left behind
  ([Ramp](https://ramp.com/answers/receipt-compliance/handle-lost-or-unreadable-receipts),
  [Bored Panda, Reddit story](https://www.boredpanda.com/reimbursement-policy-expenses-malicious/)).
- Month-end pile-up, then reconstructing from memory
  ([Spendesk](https://www.spendesk.com/blog/expense-report-process/)).
- Slow reimbursement, hardest when the employee fronted a large cost
  ([Brex](https://www.brex.com/spend-trends/expense-management/expense-claim)).
- Rejections for missing VAT receipts (reported 18 percent in one dataset) or late submission
  (13 percent) ([AccountingWeb](https://www.accountingweb.co.uk/node/228402)); vendor-sourced figures.

Employer:

- Chasing receipts and explanations; reports sitting in managers' inboxes.
- Fraud and error: duplicate receipts, edited amounts, personal items mixed in.
- Audit and tax: if a plan fails substantiation, US reimbursements can become taxable wages.

Record rules, global and light (verify locally):

- US: receipts generally for $75 and up and for all lodging; records of amount, date, place and business
  purpose below that; substantiate within about 60 days under common safe harbours
  ([Expensify guide](https://use.expensify.com/resource-center/guides/irs-receipt-requirements),
  [Engine](https://engine.com/glossary/accountable-plan)). Secondary sources; check IRS Pub 463.
- UK: records generally kept five years after the 31 January filing deadline for the self-employed;
  digital copies are accepted if complete and legible
  ([GOV.UK](https://www.gov.uk/self-employed-records/how-long-to-keep-your-records)).
- India GST input credit and UAE VAT: the search did not return primary text. Waves already captures
  vendor, GSTIN, invoice number and GST for INR; keep the PDF able to show a tax invoice number and
  a VAT/GST line. Treat both as an open verification item.

Design consequence: every line needs amount, date, place, purpose, and a receipt image, which is
exactly the owner's list.

## 5. Recommendation

### Principle

A Claim is a folder, not a new ledger. Entries stay in `company_entries`; a claim groups them, freezes
them on submit, and renders one PDF. Waves still never moves money.

### V1: end-of-day / trip Claim

**Capture (employee, single screen, camera first)**

- Tap + then Camera. Photo is taken; the form opens with the photo on top.
- Amount, category chip, one-line note (the "description"). Date, time and place fill themselves
  (place only if location permission is already granted, else skipped silently; never block).
- Save. The line joins today's open Claim automatically (one open Claim per day, or per trip if the
  employee starts a trip).

**Claim screen**

- Header: title ("Tue 12 Dec, Chennai" or a typed trip name), total, count of lines and photos.
- List of lines with thumbnail, description, place, time, amount; swipe to remove a line.
- One button: Submit to company (with company) or Make PDF (without).

**Submit**

- Lines freeze (reuse the "frozen" rule from reimburse). Reviewer gets one notification, not one per
  line.

**Reviewer (manager or owner)**

- One screen: the claim, each line with its photo, Approve or Reject per line (reject needs a note,
  as today), Approve all for in-policy lines, over-policy flagged.
- Rejected lines return to the employee to fix and resubmit.

**Reimbursed**

- Owner taps Mark reimbursed on the approved lines: reuse `waves_company_reimburse` (records only,
  nets advances). The employee sees Submitted, Approved, Reimbursed on the Claim card.

**PDF (both company and no-company users)**

- Share sheet: print, save, WhatsApp, email. Built on the existing web export pipeline
  (`apps/web/src/lib/company/export.ts`, `print.ts`) with images embedded as downscaled JPEGs, 3 per page.
- Personal user with no company: same Claim and PDF from Personal "Work claims" (see below), no submit
  step, no approvals; it is simply a tidy bill folder for their employer. No Pro gate on the PDF in V1
  (the viral loop); a footer line "Made with Waves" on Free.

### PDF layout sketch

```
+--------------------------------------------------------------+
| EXPENSE CLAIM                              Claim #2026-1212-A |
| Employee: Ravi K.    Company: Sri Traders      Status: Submitted |
| Period: Tue 12 Dec 2026     Purpose: Supplier visits, Chennai |
+--------------------------------------------------------------+
| #  Time   Description         Place            Cat    Amount  |
| 1  09:42  Auto to Guindy      Adyar            Trans    180.00 |
| 2  13:10  Lunch               T Nagar          Food     240.00 |
| 3  16:05  Fuel (bike 24 km)   Ambattur         Fuel     310.00 |
| ...                                                           |
|                                       TOTAL        730.00 INR |
|   By category: Transport 180 | Food 240 | Fuel 310            |
|   Advance received: 500    Net claimed: 230                   |
+--------------------------------------------------------------+
| Receipts (page 2 on)                                          |
| +----------+ +----------+ +----------+                        |
| | photo    | | photo    | | photo    |                        |
| | #1 180   | | #2 240   | | #3 310   |                        |
| | 09:42    | | 13:10    | | 16:05    |                        |
| | Adyar    | | T Nagar  | | Ambattur |                        |
| +----------+ +----------+ +----------+                        |
| Lines with no receipt are marked "No receipt".                |
+--------------------------------------------------------------+
| Employee declaration: ____________   Approver: _____________ |
| Generated on <date> by Waves. Records only; Waves moves no    |
| money.                                                        |
+--------------------------------------------------------------+
```

Fields per line: description, time, place (and optional map link), category, amount, receipt number or
GST/VAT line where present, receipt image. A signature block makes the print usable for old-school
bookkeepers.

### V2

- Mileage by GPS trace (start/stop), per diem by city and meal, policy limits per claim, photo-hash
  duplicate detection across claims, receipt OCR for company (needs the privacy review noted in the
  feature-gap doc), multi-currency lines with a typed rate and the converted figure shown beside the
  original.

### Where it lives

- Company space: employee home gets a "Today's claim" card above the entry list; reviewer gets the
  claim queue in place of the per-entry queue (keep per-entry as a fallback).
- Personal: a "Work claims" shelf (not a new tab) so a person without a company can use it.
  Both reuse one `ClaimScreen`, one list style, one header (per the one-list-style rule).
- Progressive disclosure: a company with approvals off sees only Capture and PDF; Submit, queue and
  reimbursed appear only when approvals are on. One indicator, one question per screen.

### Employer side

- Approve or reject per line, bulk approve in-policy, notes on reject, monthly "claims by employee"
  view reuses the existing company summary. Whether money really moved stays outside Waves.

### Data model (reuse first)

- New table `company_claims` (id, group_id, member_id, title, kind `day|trip`, period_start,
  period_end, status `open|submitted|partly_approved|approved|reimbursed`, submitted_at, version).
- `company_entries.claim_id` (nullable FK). Status of a claim is derived from its lines; store only
  for listing speed.
- Evidence columns on `company_entries`: `captured_at timestamptz`, `lat`, `lng`, `place_text`
  (nullable; coordinates optional, precision rounded to about 100 m if the owner wants less exact).
- Photos: reuse `company_entry_attachments` and the private bucket; PDF renders from signed 60-second
  URLs on the phone, never stored server side.
- Personal "Work claims": a local-only claim over personal expenses (spec #2611 local-first direction);
  nothing leaves the phone unless the user shares the PDF.
- Sync: new mutations `company_claim.create|submit|update`, authorised by SECURITY DEFINER RPCs like
  existing ones. Lines on a submitted claim are frozen except by the reviewer path.

### Privacy

Unchanged rule: employee sees own claims; manager sees their team's; owners see all. Location is stored
only if the employee granted permission; show it on the claim before submit; allow "hide place" per
line. The shareable PDF is made on demand and carries only what the employee chose.

### Pricing

- Free: employees capture and make unlimited PDFs (with footer); Personal Work claims.
- Company plan (existing company storage plan): approvals, reviewer queue, reimbursement records,
  photo storage quota. Price per active user is the market norm (Expensify about $5, Zoho about $5 to
  $9, Rydoo from about EUR 8); Waves should undercut or charge per company, not per seat, for crews of
  3 to 15.
- Pro: OCR autofill, GPS mileage, duplicate detection (V2).

### How it fits "WhatsApp for finance"

The Claim PDF is the WhatsApp artefact: employee taps Share, the owner opens a clean document, no
account needed to view. Employers who like it invite the crew into a Company space. Dead simple first,
approvals later.

## 6. Open questions for the owner

1. **Who is V1 for first: employees in a company, or Personal users sending PDFs to any employer?**
   This decides whether the PDF is free (viral) and where the first screen lives.
2. **Should receipt photos be embedded in the PDF by default,** given file size over WhatsApp (about
   3 MB for 10 photos at reduced size) and the company's private-bucket rule?
3. **Location: auto-capture when permission already granted, or always ask?** And is coarse place
   (street or area) enough for privacy?
4. Is a Claim one day only, or can it be a multi-day trip with a typed name?
5. Should lifting the "no receipt scan for company" rule (OCR autofill) go in V1 or wait for V2?
6. Which currencies and tax lines must the PDF show on day one (GST, VAT, sales tax)? Primary-source
   checks for India GST input credit and UAE VAT are still pending.
7. Pricing: per company flat, or per active employee like the market?
8. Wording: "Claim", "Expense report" or "Bills for the day"? (Review-tab name rule: owner decides.)
