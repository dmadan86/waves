# Group money bugs: fix proposals (B-242, B-259, B-368)

Written 2026-12-06. Read-only investigation: nothing here is applied. The three fixes need a database change, so each one waits for the owner's OK before it goes near prod. SQL below is a proposal, not a migration file; none of it has been run.

Latest migration at the time of writing: `20270311090000_family_confirms_for_settler`. The settlement RPC was last redefined in `20270118090000_mcp_directory_ready` (11-argument signature, ends `p_paid_at date`).

## B-242: the last admin can leave, or delete their account

**What happens.** `leaveGroup` (`apps/mobile/src/data/api.ts:936`) is a plain `update group_members set left_at = now()`. RLS policy `group_members_update_self` allows it. The only last-admin guard is inside `waves_set_member_role` (baseline), which stops a _demotion_ of the last admin and nothing else. `waves_delete_my_account` turns every membership into a ghost (`profile_id NULL`, name "Former member") but leaves `role = 'admin'`, so the group keeps an admin nobody can log in as. Either way the group has nobody who can remove members, change roles or delete it.

**Proposal.** One AFTER UPDATE trigger on `group_members`. When a real admin goes (their `left_at` is set, or their `profile_id` is erased) and no other live admin with an account remains, promote the longest-standing live member with an account, in the same transaction. No client change is needed; the promoted row syncs through the existing `updated_seq` stamp. If nobody else is live, nothing is promoted (the group is empty, which harms nobody, and account deletion must never be blocked).

```sql
CREATE OR REPLACE FUNCTION public.waves_promote_on_last_admin_exit() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'pg_temp' AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.group_members
              WHERE group_id = NEW.group_id AND id <> NEW.id AND role = 'admin'
                AND left_at IS NULL AND profile_id IS NOT NULL) THEN
    RETURN NULL;
  END IF;
  -- Runs as the function owner, so waves_guard_membership_columns lets the role change through.
  UPDATE public.group_members SET role = 'admin'
   WHERE id = (SELECT id FROM public.group_members
                WHERE group_id = NEW.group_id AND id <> NEW.id
                  AND left_at IS NULL AND profile_id IS NOT NULL
                ORDER BY created_at, id LIMIT 1);
  RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION public.waves_promote_on_last_admin_exit() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER group_members_promote_on_admin_exit
  AFTER UPDATE OF left_at, profile_id ON public.group_members
  FOR EACH ROW
  WHEN (OLD.role = 'admin' AND OLD.profile_id IS NOT NULL
        AND ((OLD.left_at IS NULL AND NEW.left_at IS NOT NULL) OR NEW.profile_id IS NULL))
  EXECUTE FUNCTION public.waves_promote_on_last_admin_exit();
```

A trigger rather than editing `waves_delete_my_account` because that function carries a generated agent guard (the same reason `20270305000100` used a trigger). Rollback: `DROP TRIGGER` and `DROP FUNCTION`.

**Open choice for the owner.** Whether a sole member may leave a group. As proposed they can, and the group is simply empty. Blocking it instead ("delete the group, or invite somebody first") would need a BEFORE trigger raising `LAST_MEMBER`, and a client message.

**Test.** `packages/db` scenario: two members, admin leaves, other becomes admin; admin deletes account, same; sole member leaves, no error; a second admin exists, nobody is promoted.

## B-259: both sides record the same payment while offline (NOT shipped; the first design was unsafe)

**What happens.** The payer's phone and the receiver's phone each mint their own `client_mutation_id`, and `waves_record_settlement` dedupes only on that id, so two phones give two settlements for one real payment.

**Why the first proposal was withdrawn.** It derived the request id from the payment's content (group, payer, payee, currency, amount, day, and how many identical rows the phone knew of). Review found it unsafe:

- A stale phone that has not yet seen an earlier identical payment derives the id of that earlier one, so a real second payment of the same amount is silently swallowed. Losing a payment is worse than showing one twice.
- Two phones either side of midnight, or in different timezones, derive different ids for one payment, so the duplicate is not caught either.
- Both phones sending the same `clientMutationId` for different queued mutations hits the sync function's `MUTATION_ID_CONFLICT`.

**What a safe design needs.**

1. A per-payment id that is minted once and persisted with the queued mutation (as now), never recomputed from content.
2. Reconciliation as an explicit server step: when a second report arrives for the same group, pair, currency and amount within a short window and the other party recorded the first, the server does not merge. It flags both rows as "possibly the same payment".
3. The payee decides: a "Same payment?" prompt on the row ("Ravi says he paid you 500; you also marked 500 received. Same payment?"). Yes merges (the later row is cancelled with an activity entry); No keeps both. Nothing is merged without a person saying so.
4. Tests: a real second payment is never merged; both orders offline; across midnight; the answer survives a retry.

Until then the double record is visible and fixable by the payee (the duplicate can be withdrawn or disputed), which is the failure that loses no money.

## B-368: part-payment notice uses the wrong total under simplify

**What happens.** The notice "paid 40 of 100" reads `owed` from the activity and notification payload. The RPC computes it as the _direct pairwise_ debt payer to payee (`v_owed`, from `pairwise_balances`). Under simplify the transfer the person tapped can be between two people with no direct debt at all (owed = 0, so the notice is left off) or with a different one (a wrong "of"). The core reader (`packages/core/src/settlement/partial.ts`) only displays what the server wrote.

**Proposal.** The app knows the total of the transfer that was tapped (`PlanTransfer.amount`, before the payer typed a part amount). Send it, and let the server prefer it over the pairwise figure.

1. New optional argument `p_owed bigint DEFAULT NULL` on `waves_record_settlement`. This changes the signature, so the migration must `DROP FUNCTION` the 11-argument version first (otherwise an overload is created and PostgREST named-argument calls become ambiguous), then create the 12-argument one with the same grants. Old app builds keep working: they omit the argument.
2. In the body, after `v_owed` is computed:

```sql
  -- The plan transfer the payer tapped, when the app says so. Never trusted past what the payer
  -- actually owes this group in this currency (guards a forged figure); never below the payment.
  IF p_owed IS NOT NULL AND p_owed > p_amount THEN
    v_owed := LEAST(
      p_owed,
      COALESCE((SELECT sum(amount) FROM public.pairwise_balances
                 WHERE group_id = p_group_id AND from_member_id = p_from_member_id
                   AND currency = upper(v_currency)), 0));
  END IF;
```

Note the cap uses the payer's gross pairwise debts to _anyone_, since under simplify the money may route to a third person; it only has to stop an absurd figure. If it ends up at or below `p_amount` the existing `CASE WHEN v_owed > p_amount` leaves the notice off, which is the safe outcome.

3. Client: `useRecordSettlement` / `recordSettlement` in `data/api.ts` pass `p_owed` from the transfer; `SettleBody.record` already holds the transfer. Add `owed` to the queued mutation payload with a default so a queued old-shape mutation still replays. Unit test beside `partial.test.ts`.

**Alternative with no migration:** record the omission as an accepted limitation, as the backlog allows. It costs a notice that is sometimes missing, nothing else.

## What was built (PR for B-242 and B-368)

- B-242 ships as proposed with two changes from review: **company groups are excluded** (promoting the longest-standing crew member would expose coworkers' entries; a company keeps an explicit successor, and its own guard already refuses a sole owner leaving), and the check runs under a **per-group advisory lock** so two admins leaving at once cannot both skip promotion.
- B-368 ships with two changes: a payment in full of the tapped transfer sends `p_owed = p_amount`, which now always overrides the pairwise figure (so no false "of 100" notice), and the cap is the **payer's own** gross debt in the group and currency, not the group-wide total, so the notice cannot show anybody else's debt. A transfer larger than the payer's own debt (a family head paying for a family) gets no notice rather than a wrong one.

## Order and risk

| Fix   | Risk if wrong                                                                                                                   | Suggested order        |
| ----- | ------------------------------------------------------------------------------------------------------------------------------- | ---------------------- |
| B-242 | A wrong promotion hands admin to someone the group did not choose. Only fires when no admin is left, so it replaces a dead end. | 1                      |
| B-368 | A wrong "of" in a notice; money untouched.                                                                                      | 2                      |
| B-259 | Touches the settlement RPC: a mistake can swallow or double a payment. Needs the two-phone test first.                          | 3, with its own review |

Prod migrations need the owner's OK. None is included in this PR.
