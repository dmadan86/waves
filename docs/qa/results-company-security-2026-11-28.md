# Company security audit, 2026-11-28

Method: catalog sweep (definer functions, search_path, anon grants, RLS, column grants) on a fresh DB with all migrations, then role-by-role probes (owner, manager, other manager, employee, unassigned employee, vendor login, removed, self-left, outsider) against every company RPC and direct-write path.

## Fixed (one PR each, migrations need prod apply)

1. Any company member (employee or vendor login) could rename, archive or re-country the company: groups_update is is_group_member. PR fix/company-sec-group-meta, migration 20270115090000.
2. A manager could end the employment of any employee with no manager (NOT(... manager_id = me) is NULL). PR fix/company-sec-employment-null, migration 20270115100000.
3. groups.join_token is column-readable by every member, so an employee or vendor could read the permanent (100 years, 1M uses) company join link despite "only an admin can share". Company tokens now live in company_plans (no client grants), 90 days / 1000 uses. PR fix/company-sec-join-token, migration 20270115110000 (also schema.prisma joinToken).

## Checked, no hole found

Definer functions all set search_path; anon executes no company function; every company table has RLS with RESTRICTIVE agent gate; two-step is in every select policy path; removed, self-left and vendor members cannot call actor-gated RPCs; self-approval, cross-manager approval, wage pay scope, vendor order/bill flows, r2-sign (60 s TTL, party-gated), invite rejoin rules (removed/left need a newer invite; ended employment is refused), agent MCP (gate on every tool, RLS decides).

## Not fixed, needs an owner decision

- Leave with no leave type is never deducted, so an employee can skip the balance by picking "unspecified" (manager still approves). A vendor login can file leave requests.
- Expense dates are unbounded (2015 or 2030 accepted) and amounts have no cap, so a monthly period_limit policy can be dodged by choosing another month.
- Employee can write own group_members.joined_via (provenance only).
- Unauthorised waves_company_work_helpers_set returns silently instead of raising.
