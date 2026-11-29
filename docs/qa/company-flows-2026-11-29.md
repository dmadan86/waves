# Company flows QA, 2026-11-29

Real-life Company scenarios run end to end as each role (owner, manager, employee, vendor) against a
fresh local database with every migration on `main` applied (`waves_qaco`, port 54330), plus the core
money logic and a code walk of the app, web and MCP paths.

- Fix PRs: #2077 (B1-B3, migration `20270120130000_company_people_lifecycle`, needs applying) and
  #2078 (B4-B5, app only).
- New tests: `packages/db/test/company-qa-flows.test.ts` (13 flows), dashboard money tests in
  `packages/core/test/companyPhase4.test.ts`, last-owner tests in `apps/mobile/test/leaveGroup.test.ts`.
- Existing suites re-run: 59 company DB files, 660 pass; 4 fail only because the local database has
  no `auth.users` (admin/moderation tests, environment, not product). Whole DB suite: 2409 pass.
  Core company tests: 238 pass.
- Live checks on the owner's Supabase project: not run. The 2026-11-28 night run already drove the
  live join/approve flows and hit the email-code rate limit; everything below is decided by the
  database, so the local run with real migrations is the stronger check.

## Bugs

| #   | Severity | Bug                                                                                                                                                                                                                                                                                                             | Status                                                                   |
| --- | -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| B1  | High     | The only owner can leave a company that still has people (Settings > Leave is a plain `left_at` write). Nobody is left to approve, pay wages, invite or restore anyone; employees keep recording into a company nobody runs. Repro: owner + 1 employee, owner taps Leave: succeeds, 0 live owners.              | Fixed: server refuses `LAST_OWNER`; app explains instead of leaving.     |
| B2  | Medium   | A vendor login that leaves, or is removed from the people list, stays linked to its vendor. The vendor screen hides Invite for a linked vendor and `waves_company_vendor_invite` says `VENDOR_ALREADY_LINKED`, so that vendor can never come back. Repro: vendor joins, owner removes them, re-invite: refused. | Fixed: leaving unlinks (any path); stale links cleared by the migration. |
| B3  | Low      | An owner can change a live vendor login's role to owner/manager/employee while it is still linked to the vendor ledger (a supplier silently becomes staff, or an owner).                                                                                                                                        | Fixed: `VENDOR_ROLE` refusal.                                            |
| B4  | Medium   | Dashboard "Paid this month" (and the Payments hero) counts reimbursements and wages that are still waiting for approval, or were rejected. With approvals on, an owner's own payment shows as money out before anyone approved it, and stays after it is rejected.                                              | Fixed in `dashboardStats`.                                               |
| B5  | Medium   | Money tiles drop people who left: an unpaid claim or an advance still out disappears from "Payments due" / "Advances out" the moment the person is removed (phone Overview, Payments hero, manager home, web home). The web owner home also left out managers' own balances, so phone and web disagreed.        | Fixed: departed people counted; web owner uses everyone, like the phone. |

Security notes (for the sec/\* agents, not fixed here):

- A removed member's company agent (MCP) link is not revoked; RLS stops it at once, but if the person
  is ever re-invited the old link works again without re-linking. Suggest revoking links on leave.
- A sole owner who deletes their account leaves the company with no owner (`waves_delete_my_account`
  nulls the profile but nothing hands the company on). Same effect as B1 by another door.

## Scenario results

### S1 People lifecycle

| Step                                                               | Result | Evidence                                                                                                                     |
| ------------------------------------------------------------------ | ------ | ---------------------------------------------------------------------------------------------------------------------------- |
| Owner invites, employee joins, records expense / task / attendance | Pass   | `company-scenario-membership` + qa-flows                                                                                     |
| Removed: loses access at once (rows, writes, notifications)        | Pass   | qa-flows S1; `waves_notify` net 3 drops notices to departed people; sync/MCP read as caller                                  |
| Comes back through a fresh invite: same member row, no duplicate   | Pass   | qa-flows "re-joins ... same row": one row per profile, history readable again                                                |
| Comes back after "Not employed": invite refused (`REMOVED`)        | Pass   | By design; owner restores with Mark employed (product gap G4 on the wording)                                                 |
| Balances and advances of a leaver                                  | Fail   | B5 (dashboard dropped them). Ledger itself keeps them; owner can still pay (`company-scenario-expense-lifecycle`)            |
| Employee → manager → owner, demote, sole owner protected           | Pass   | `company-scenario-membership`; manager with team or float cannot be demoted/removed (`MANAGER_HAS_TEAM_OR_INVITES`, `_POOL`) |
| Removed manager approving an old team claim                        | Pass   | qa-flows S1: refused                                                                                                         |
| Owner leaving / last owner                                         | Fail   | B1. Co-owner leaving while another owner stays: Pass                                                                         |

### S2 Vendors

| Step                                                                  | Result | Evidence                                                  |
| --------------------------------------------------------------------- | ------ | --------------------------------------------------------- |
| Add vendor, vendor joins by vendor link                               | Pass   | qa-flows S2                                               |
| Vendor raises a bill (pending), owner approves, partial then full pay | Pass   | qa-flows S2: balance 0 after 4000 + 6000 on a 10000 bill  |
| Vendor sees only their own vendor and no employee entries             | Pass   | qa-flows S2                                               |
| Vendor removed (vendor deleted), re-added and re-invited              | Pass   | qa-flows S2: links to the new vendor row with role vendor |
| Vendor login removed from people / leaves, then re-invited            | Fail   | B2                                                        |
| Vendor login promoted by role change                                  | Fail   | B3                                                        |
| Overpaying a vendor                                                   | Pass   | `company-sec-vendor-overpay` (fixed earlier)              |

### S3 Clients and sales

| Step                                                              | Result  | Evidence                                                                                  |
| ----------------------------------------------------------------- | ------- | ----------------------------------------------------------------------------------------- |
| Inquiry → client → follow-ups, ticket assign/resolve              | Pass    | `company-inquiries`, `company-clients`, `company-tickets`                                 |
| Client → estimate → sent → convert to invoice (estimate accepted) | Pass    | qa-flows S3                                                                               |
| Part payment then full payment; overpay refused (`OVERPAID`)      | Pass    | qa-flows S3                                                                               |
| Employees and vendors cannot see estimates/invoices               | Pass    | qa-flows S3                                                                               |
| Overdue invoices and payment reminders to clients                 | Not run | Do not exist: invoices have no due date (gap G2)                                          |
| Fix a mistyped client payment                                     | Fail    | Not possible: no payment removal, and an invoice with a payment cannot be voided (gap G1) |

### S4 Approvals

| Step                                                                | Result | Evidence                                                  |
| ------------------------------------------------------------------- | ------ | --------------------------------------------------------- |
| Approvals off: entries count at once                                | Pass   | `company-expenses-2`                                      |
| Approvals on: submit → manager or owner approves                    | Pass   | qa-flows S4, `company-scenario-expense-lifecycle`         |
| Reject needs a note → employee edits → back to submitted → approved | Pass   | qa-flows S4                                               |
| Employee cannot approve own or a colleague's claim                  | Pass   | qa-flows S4                                               |
| Double approve race (same version)                                  | Pass   | qa-flows S4: second review refused, status stays approved |
| Approval by a removed manager                                       | Pass   | qa-flows S1                                               |
| Editing after approval resubmits                                    | Pass   | `company-expenses-2`; night run 2026-11-28                |
| Second owner rule                                                   | Pass   | `company-addons`                                          |

### S5 Privacy

| Step                                                     | Result | Evidence                                                                                        |
| -------------------------------------------------------- | ------ | ----------------------------------------------------------------------------------------------- |
| Employees see only their own entries, people and photos  | Pass   | `company-expenses`, `company-scenario-isolation`                                                |
| Manager sees only their team; reassignment moves history | Pass   | `company-phase4`, `company-scenario-isolation`                                                  |
| Vendor sees only their own ledger                        | Pass   | qa-flows S2, `company-vendors`                                                                  |
| Web and MCP follow the same rules                        | Pass   | Both use the person's own session (no service key): `apps/agent-mcp/src/supabase.ts`; RLS above |
| Two-step: new phone needs approval                       | Pass   | `company-two-step` (existing suite, re-run)                                                     |

### S6 Money

| Step                                                           | Result | Evidence                                             |
| -------------------------------------------------------------- | ------ | ---------------------------------------------------- |
| Statement opening / running / closing, bata half-up rounding   | Pass   | `packages/core/test/company.test.ts`                 |
| Wage run gross − advance recovery = net, carry, never negative | Pass   | `companyPhase4.test.ts`, `company-scenario-advances` |
| Bulk reimbursement nets advances once, replay is idempotent    | Pass   | `company-scenario-advances`                          |
| Voided entries drop out, recovered advances are frozen         | Pass   | `company-scenario-advances`                          |
| Dashboard totals vs line items                                 | Fail   | B4, B5                                               |
| Multi-currency                                                 | N/A    | One currency per company by design (gap G3)          |

## Product gaps (owner's call)

- G1. Undo a client payment / void a paid invoice. Today a typo in a received payment is permanent.
- G2. Due date on invoices, an "Overdue" list and a reminder to the client (WhatsApp text). Small
  businesses chase receivables more than anything else.
- G3. Multi-currency: a company works in one currency; foreign suppliers or clients cannot be recorded.
- G4. Returning staff: a fresh invite to someone marked "Not employed" says only that they were
  removed. The join screen could say "Ask the owner to mark you as working again", or the owner's
  invite could offer to restore them.
- G5. Final settlement when someone leaves: show "company owes X / they owe Y" in the end-employment
  confirm, with a "Settle now" button (wage run or reimbursement), instead of a generic warning.
- G6. Hand over ownership in one step ("Make X the owner and leave") instead of promote, then leave.
