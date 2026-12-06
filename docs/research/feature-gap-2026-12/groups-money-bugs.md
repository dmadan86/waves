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

## B-259: both sides record the same payment while offline

**What happens.** The payer's phone and the receiver's phone each mint their own `client_mutation_id` (`submitGuard` in `components/settle/SettleBody.tsx` hands out a random id per tap). `waves_record_settlement` dedupes only on that id, so two phones give two settlements for one real payment: the balance flips by the same amount again.

**Proposal.** Make the two phones mint the _same_ id for the same payment, and let the server's existing idempotency do the rest.

1. Client, no SQL: the id for a transfer is a UUID v5 over `group | from | to | currency | amount | paidAt | n`, where `n` is how many settlements with the identical tuple the local mirror already holds. Two phones offline with the same mirror compute the same `n`, so the same id. A genuine second payment of the same amount on the same day, made after the first synced, has `n + 1` and gets its own id. Add the derivation next to `createSubmitGuard`, with a unit test of both cases.
2. Server: today, when the id already exists, the RPC returns the existing row and stops. If the caller is the receiver and the existing row is still `initiated`, it should confirm it (the receiver's say-so is the confirmation, ADR-007). Hunk, inside the `IF p_client_mutation_id IS NOT NULL THEN ... IF FOUND THEN` block, replacing the bare `RETURN v_parties.id;`:

```sql
      IF v_actor = p_to_member_id AND v_parties.status = 'initiated' THEN
        UPDATE public.settlements SET status = 'confirmed' WHERE id = v_parties.id;
        INSERT INTO public.activity_log (group_id, actor_member_id, verb, object_type, object_id, payload)
        VALUES (p_group_id, v_actor, 'confirmed', 'settlement', v_parties.id, '{}'::jsonb);
      END IF;
      RETURN v_parties.id;
```

The migration is a `CREATE OR REPLACE` of the full `20270118090000` body with that hunk (same 11-argument signature, so no overload and no drop). The reverse order (receiver synced first, payer second) already works: the id is found, the row is already `confirmed`, and the payer gets the same id back.

**Why not "same payer, payee, amount and day within a window" on the server.** It would swallow a real second payment of the same amount (rent paid twice in a day is rare but real), which is wrong money. A shared id only collapses what the two phones agreed was one payment.

**Needs a check on two phones.** The backlog entry says the double was seen, but nobody has run it on two real devices since the receiver-records-confirmed change. Run the offline case first; if the receiver's confirm already merges it, step 2 is all that is left to verify.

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

## Order and risk

| Fix   | Risk if wrong                                                                                                                   | Suggested order        |
| ----- | ------------------------------------------------------------------------------------------------------------------------------- | ---------------------- |
| B-242 | A wrong promotion hands admin to someone the group did not choose. Only fires when no admin is left, so it replaces a dead end. | 1                      |
| B-368 | A wrong "of" in a notice; money untouched.                                                                                      | 2                      |
| B-259 | Touches the settlement RPC: a mistake can swallow or double a payment. Needs the two-phone test first.                          | 3, with its own review |

Prod migrations need the owner's OK. None is included in this PR.
