# Company E2E night run - 2026-11-28/29

Company "QA Night Co" (id f66a7c09-...). Boss U1 (+wavestest1, Android 5556 UI). Managers U2 (Android 5558 UI) and U3 (+wavestest3). Employee U4 (+wavestest4). U5/U6 blocked (email OTP 429 rate limit after ~5 sends/hour). Because the join screen crashes (BUG 1), members were joined by calling invite-accept (join mode) directly with each user's session; employee/manager actions were driven through the same Postgres RPCs the app's sync uses (waves_company_*) with that user's JWT, and results cross-checked in the boss/manager UI. iOS sims and web not used (time and host load; the emulators run very slowly, taps often need retries).

## Bugs found
1. P0 JOIN CRASH: every company invite link shows "Something went wrong" (app) / "This page couldn't load" (web). invite-accept preview returns only {group} for company groups, JoinScreen/JoinFlow read preview.claimable.length. Fixed in PR #1988 (client default in previewInvite + server returns memberCount 0, claimable []). Server fix needs the invite-accept edge function deployed. Until then no one can join a company by link on shipped builds.
2. Join error screen says "This link has expired" for any failure (missing code / network). Misleading heading. Not fixed.
3. Invite sheet for a company says "Add friends and split the expense together", "Scan this QR code to join the group", shows avatar "Y" instead of initials. Copy for company context. Not fixed (copy).
4. Member with no profile name shows as "Guest" in the company People list. Not fixed.
5. Back-dated leave (before the company existed in Waves) can be applied but never approved: leave types start accruing on the creation day (starts_on), balance 0, approval refused INSUFFICIENT_BALANCE unless owner enables overdraw; the leave policy sheet has no start-date field. Not fixed (needs product decision).
6. Server accepts an expense dated 2031 (5 years ahead). Not fixed.
7. Raw DB check-violation text for amount 0 and note over limit when called directly (app validates first; low).

## UI for the layout agent
- New company: "Create company" is a half-width button on the LEFT at the bottom (screenshot b1-newco.png). Should be full width or right.
- Employee detail tab strip: "Expenses"/"Details" tabs clipped at the right edge, Details only reachable via the overflow menu ("Edit employee").
- Permissions card ("Can record payments" = manager) is at the very bottom of the Details tab only.
- Team > Attendance shows "0 / 30 days present" counting future days.
- Manager Home shows an "Add your first employee" empty state even though a manager's own team is empty by design, plus an empty "My team" card.

## Scenario results (see sections below)

| # | Scenario | Result | Notes |
|---|---|---|---|
| 1 | Create company, details, invite, join, roles, per-role visibility | PARTIAL PASS | Company created on device. Join by link FAIL (BUG 1, PR #1988); joined via invite-accept API instead. Roles admin/manager x2/member correct. Privacy PASS: employee and unrelated manager see only own rows (group_members, company_entries, vendors). Team manager (Reports to) sees team entries. Manager toggle ("Can record payments") works on device. 5 invites planned; only 3 members could sign in (OTP 429). |
| 2 | Expenses: add, approve/reject, totals, edit/delete per role, reimbursement | PASS (API) / device boss view PASS | Approvals default OFF (entries auto-approved) - turned on by owner. Employee entries submitted; unrelated manager and self cannot approve (ADMIN_ONLY); team manager approves; reject needs a note; editing an approved entry returns it to submitted; withdraw works; U3 cannot void U4's entry. Boss Home totals matched (payments due 7.50, 2 to approve 10.99, advance 2000). Idempotent double-create PASS, same id different amount IDEMPOTENCY_CONFLICT. Zero/negative/huge amount refused. FAIL: team manager can void owner-recorded wages (P2, see below). Receipt photo not tested (no camera flow). Statement/budgets: boss "My statement" empty, budgets screen renders; not deep-checked. |
| 3 | Leave | PARTIAL PASS | Apply/decide work via RPC; overlap refused (INVALID_DATA: overlap), end<start refused, >1yr refused, unrelated manager and self cannot decide, back-dated leave applies but approval blocked by zero balance (BUG 5). Calendar/attendance not checked visually. |
| 4 | Inquiry/client/follow-up/ticket | PASS (API) | Employee creates inquiry owned by self; cannot change stage (NOT_ALLOWED); owner moves to quoted and reassigns; ticket assign, assignee resolves, non-assignee refused, delete refused. Reminders not observed (no push on emulator). |
| 5 | Vendors | PARTIAL | Vendor, order (status sent), bill, part payment, receipt no. 1 via API as owner; vendor invite token minted. Vendor side BLOCKED: no free account to sign in (OTP 429). Overpayment of 1e6 accepted (P3). Employees/managers cannot see vendors. |
| 6 | Other screens (upcoming, pending, activity, files, wages, work, team, storage, details, leave policy, calendar) | PASS (renders) | Screenshots g-*.png. "Back up your records" modal appears over each screen on re-entry. Two-step toggle not exercised. |
| 7 | Edge/security | PARTIAL PASS | Double tap/idempotency PASS; removed member: all reads empty, writes NOT_A_MEMBER, old link REMOVED_FROM_GROUP, their pending entry stays submitted for the owner (PASS); employee/manager manager-only RPCs refused (PASS); screen-level deep links: code audit only (vendor-add fixed in #1987). Offline/online BLOCKED (not run). Arabic RTL on Pending PASS (h-ar-pending.png). Dark mode N/A (no dark theme found; night mode ignored). Tamil not run. |
| 8 | UI alignment | PARTIAL | See "UI for the layout agent". |

## Bugs not fixed
- Team manager can void owner-created wages (waves_company_entry_void allows team managers for kinds they cannot create). Security/RLS agent territory; needs a migration.
- BUG 2-7 above.

## Blocked
- U5/U6 sign-in: Supabase email OTP rate limit (429) after ~5 sends; iOS sims, web employee and vendor portal not run for that reason and because emulators were very slow.

## Round 2 (client fixes and join retest)
Fix PRs: #1997 join failure reason, #1999 company invite wording, #2000 nameless member, #2002 back-dated leave (refused with the tracking date, window 92 days), #2003 full-width Create company.

Join retest: BLOCKED. #1988 merged 00:20 IST but the deployed invite-accept still returns {group} only (checked by curl at 00:28 and again after a 30 minute poll), so the join screen still crashes on Android 5558 (screenshot not saved: dir was not in this worktree). Needs `supabase functions deploy invite-accept` by the owner/coordinator. iOS sim, web employee (saved U2 web session is expired, needs a code) and vendor portal not run; U5/U6 sign-in waits on the email-code rate limit.
