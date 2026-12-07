-- A share never lands on someone who left BEFORE the bill was made.
--
-- Production: a phone whose mirror had not yet received a removal wrote a new
-- expense with a share for the removed member, and the server stored it.
-- `waves_apply_expense` now refuses a NEW share for a member who had left by the
-- moment the bill was made (MEMBER_REMOVED). That moment is the new LAST
-- argument `p_created_at` (the client's own clock, never later than now; NULL
-- means now): a bill a person made before someone left, and sent late from an
-- offline queue, keeps its shares, and the departed re-split moves those with a
-- notice and an undo. /sync and expense-write re-split equal and weighted bills
-- among the remaining members before calling this, and refuse hand-typed splits
-- only where the leaver would carry money, so this is the backstop.
--
-- The signature changes, so the previous one (20261021100000) is dropped
-- explicitly: a bare CREATE OR REPLACE would leave two overloads. Exempt: an
-- edit of a bill the member already holds a share on (history stays as
-- written), and the departed re-split and its undo (waves.resplit_batch).
-- The recurring generator now PAUSES a rule that names someone who left.

DROP FUNCTION IF EXISTS public.waves_apply_expense(uuid, uuid, uuid, text, text, date, character, bigint, text, jsonb, jsonb, jsonb, uuid, text, uuid, integer, jsonb, text, text, text, jsonb, jsonb, text, boolean, bigint, date, timestamptz, text, uuid, boolean);

CREATE FUNCTION public.waves_apply_expense(p_group_id uuid, p_expense_id uuid, p_author_member_id uuid, p_description text, p_category text, p_expense_date date, p_currency character, p_amount bigint, p_split_type text, p_split_params jsonb, p_payers jsonb, p_shares jsonb, p_client_mutation_id uuid, p_notes text DEFAULT NULL::text, p_receipt_id uuid DEFAULT NULL::uuid, p_base_version_no integer DEFAULT NULL::integer, p_fx jsonb DEFAULT NULL::jsonb, p_source text DEFAULT 'manual'::text, p_payment_method text DEFAULT NULL::text, p_receipt_share_url text DEFAULT NULL::text, p_category_meta jsonb DEFAULT NULL::jsonb, p_location jsonb DEFAULT NULL::jsonb, p_sub_event_id text DEFAULT NULL::text, p_is_deposit boolean DEFAULT false, p_balance_due_minor bigint DEFAULT NULL::bigint, p_balance_due_date date DEFAULT NULL::date, p_occurred_at timestamptz DEFAULT NULL::timestamptz, p_payee text DEFAULT NULL::text, p_import_batch_id uuid DEFAULT NULL::uuid, p_reimbursable boolean DEFAULT NULL::boolean, p_created_at timestamptz DEFAULT NULL::timestamptz) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_existing        RECORD;
  v_version_no      int;
  v_version_id      uuid;
  v_is_new          boolean := false;
  v_row             jsonb;
  v_unknown         int;
  v_removed         int;
  v_conflict        boolean := false;
  v_superseded_no   int;
  v_superseded_by   uuid;
  v_superseded_desc text;
  v_group_currency  char(3);
  v_actor_name      text;
  v_group_name      text;
  v_recipient       RECORD;
  v_occurred_at     timestamptz := p_occurred_at;
  v_payee           text := p_payee;
  v_reimbursable    boolean := p_reimbursable;
BEGIN
  -- This function is SECURITY DEFINER: verify the caller is a live member of the
  -- group before it moves a balance (security hardening).
  PERFORM public.waves_assert_expense_caller(p_group_id, p_author_member_id);

  -- A row filed under an import batch must name a batch of THIS group. The
  -- column is a plain FK, which would accept another group's batch id.
  IF p_import_batch_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.import_batches b
     WHERE b.id = p_import_batch_id AND b.group_id = p_group_id
  ) THEN
    RAISE EXCEPTION 'UNKNOWN_BATCH: that import batch is not in this group'
      USING ERRCODE = 'foreign_key_violation';
  END IF;

  -- Replay of a mutation we already applied (ADR-005).
  IF p_client_mutation_id IS NOT NULL THEN
    SELECT ev.id, ev.expense_id, ev.version_no INTO v_existing
    FROM public.expense_versions ev
    WHERE ev.client_mutation_id = p_client_mutation_id;
    IF FOUND THEN
      RETURN jsonb_build_object(
        'expenseId', v_existing.expense_id,
        'versionId', v_existing.id,
        'versionNo', v_existing.version_no,
        'replayed', true
      );
    END IF;
  END IF;

  -- A rate that converts the wrong way is worse than no rate: it converts
  -- confidently and wrongly. Checked before a single row is written.
  SELECT g.default_currency INTO v_group_currency FROM public.groups g WHERE g.id = p_group_id;
  PERFORM public.waves_assert_fx_valid(p_fx, upper(p_currency)::char(3), v_group_currency);

  -- Every member referenced must belong to this group; a caller cannot smuggle
  -- in somebody else's member id (ADR-013).
  SELECT count(*) INTO v_unknown
  FROM (
    SELECT (value ->> 'memberId')::uuid AS member_id FROM jsonb_array_elements(p_payers)
    UNION
    SELECT (value ->> 'memberId')::uuid FROM jsonb_array_elements(p_shares)
    UNION
    SELECT p_author_member_id
  ) referenced
  WHERE referenced.member_id IS NOT NULL
    AND NOT EXISTS (
      SELECT 1 FROM public.group_members gm
      WHERE gm.id = referenced.member_id AND gm.group_id = p_group_id
    );
  IF v_unknown > 0 THEN
    RAISE EXCEPTION 'UNKNOWN_MEMBER: % member(s) are not in this group', v_unknown
      USING ERRCODE = 'foreign_key_violation';
  END IF;

  -- Nobody who had left by the time the bill was made picks up a NEW share.
  -- Skipped for the departed re-split and its undo (waves.resplit_batch), and
  -- for a member who already holds a share on the bill being edited.
  IF nullif(current_setting('waves.resplit_batch', true), '') IS NULL THEN
    SELECT count(*) INTO v_removed
    FROM jsonb_array_elements(p_shares) s
    JOIN public.group_members gm ON gm.id = (s ->> 'memberId')::uuid
    WHERE gm.group_id = p_group_id
      AND (gm.left_at IS NOT NULL OR gm.removed_at IS NOT NULL)
      AND LEAST(gm.left_at, gm.removed_at) <= LEAST(COALESCE(p_created_at, now()), now())
      AND NOT EXISTS (
        SELECT 1 FROM public.expenses e
        JOIN public.expense_shares es ON es.expense_version_id = e.current_version_id
        WHERE e.id = p_expense_id AND es.member_id = gm.id
      );
    IF v_removed > 0 THEN
      RAISE EXCEPTION 'MEMBER_REMOVED: % member(s) have left this group and cannot take a share', v_removed
        USING ERRCODE = 'check_violation';
    END IF;
  END IF;

  IF p_expense_id IS NULL OR NOT EXISTS (SELECT 1 FROM public.expenses WHERE id = p_expense_id) THEN
    v_is_new := true;
    INSERT INTO public.expenses (id, group_id, created_by)
    VALUES (COALESCE(p_expense_id, gen_random_uuid()), p_group_id, p_author_member_id)
    RETURNING id INTO p_expense_id;
    v_version_no := 1;
  ELSE
    IF (SELECT group_id FROM public.expenses WHERE id = p_expense_id) <> p_group_id THEN
      RAISE EXCEPTION 'WRONG_GROUP: that expense belongs to another group'
        USING ERRCODE = 'check_violation';
    END IF;
    SELECT COALESCE(max(version_no), 0) + 1 INTO v_version_no
    FROM public.expense_versions WHERE expense_id = p_expense_id;

    -- Somebody else wrote a version after the one this client was looking at.
    -- Append-only means both survive; the later receipt — this one — wins.
    IF p_base_version_no IS NOT NULL AND p_base_version_no < v_version_no - 1 THEN
      v_conflict := true;
      SELECT ev.version_no, ev.author_member_id, ev.description
        INTO v_superseded_no, v_superseded_by, v_superseded_desc
        FROM public.expense_versions ev
        JOIN public.expenses e ON e.id = ev.expense_id AND e.current_version_id = ev.id
       WHERE ev.expense_id = p_expense_id;
    END IF;

    -- A client that predates the time-of-day field sends no `p_occurred_at`.
    -- On an edit that must not wipe the time an earlier version carries, so it
    -- is carried forward from the current version, unless the edit moved the
    -- day (an old client changed the date, so the old time no longer fits it).
    -- A new expense stays NULL.
    IF v_occurred_at IS NULL THEN
      SELECT ev.occurred_at INTO v_occurred_at
        FROM public.expense_versions ev
        JOIN public.expenses e ON e.id = ev.expense_id AND e.current_version_id = ev.id
       WHERE ev.expense_id = p_expense_id
         AND ev.expense_date = p_expense_date;
    END IF;

    -- "Paid to" follows the same rule without the day condition: a client that
    -- predates it sends no `p_payee`, and an edit from it must not wipe the
    -- payee somebody set on a newer phone. A newer client clears it with ''.
    IF v_payee IS NULL THEN
      SELECT ev.payee INTO v_payee
        FROM public.expense_versions ev
        JOIN public.expenses e ON e.id = ev.expense_id AND e.current_version_id = ev.id
       WHERE ev.expense_id = p_expense_id;
    END IF;

    -- "Work expense (to claim)" follows the same rule: NULL is "not sent", so
    -- an older client editing the amount keeps the flag; true/false is a
    -- decision and replaces it.
    IF v_reimbursable IS NULL THEN
      SELECT ev.reimbursable INTO v_reimbursable
        FROM public.expense_versions ev
        JOIN public.expenses e ON e.id = ev.expense_id AND e.current_version_id = ev.id
       WHERE ev.expense_id = p_expense_id;
    END IF;
  END IF;

  -- A new expense, or a carry-forward that found nothing, is not reimbursable.
  v_reimbursable := COALESCE(v_reimbursable, false);

  -- Blank is "none". Inner runs of whitespace collapse to one space, so
  -- "Car  rental" and "Car rental" are the same payee in the suggestions. The
  -- length is left to the column's CHECK: a payee over 80 characters is
  -- refused, not silently cut.
  v_payee := NULLIF(btrim(regexp_replace(v_payee, '\s+', ' ', 'g')), '');

  IF p_balance_due_minor IS NOT NULL AND p_balance_due_minor < 0 THEN
    RAISE EXCEPTION 'INVALID_AMOUNT: a balance due is zero or more'
      USING ERRCODE = 'check_violation';
  END IF;

  INSERT INTO public.expense_versions
    (expense_id, version_no, author_member_id, description, category, category_meta, expense_date,
     currency, amount, split_type, split_params, receipt_id, notes, payment_method,
     receipt_share_url, location, client_mutation_id, fx, source,
     sub_event_id, is_deposit, balance_due_minor, balance_due_date, occurred_at, payee, import_batch_id, reimbursable)
  VALUES
    (p_expense_id, v_version_no, p_author_member_id, p_description, p_category, p_category_meta, p_expense_date,
     upper(p_currency), p_amount, p_split_type::"SplitType", p_split_params, p_receipt_id,
     p_notes, p_payment_method, p_receipt_share_url, p_location, p_client_mutation_id, p_fx,
     COALESCE(p_source, 'manual')::"ExpenseSource",
     p_sub_event_id, COALESCE(p_is_deposit, false), p_balance_due_minor, p_balance_due_date, v_occurred_at, v_payee, p_import_batch_id, v_reimbursable)
  RETURNING id INTO v_version_id;

  FOR v_row IN SELECT * FROM jsonb_array_elements(p_payers) LOOP
    INSERT INTO public.expense_payers (expense_version_id, member_id, amount)
    VALUES (v_version_id, (v_row ->> 'memberId')::uuid, (v_row ->> 'amount')::bigint);
  END LOOP;

  FOR v_row IN SELECT * FROM jsonb_array_elements(p_shares) LOOP
    INSERT INTO public.expense_shares (expense_version_id, member_id, amount)
    VALUES (v_version_id, (v_row ->> 'memberId')::uuid, (v_row ->> 'amount')::bigint);
  END LOOP;

  -- Pointing at the new version is what makes the edit live.
  UPDATE public.expenses SET current_version_id = v_version_id WHERE id = p_expense_id;

  INSERT INTO public.activity_log (group_id, actor_member_id, verb, object_type, object_id, payload)
  VALUES (
    p_group_id, p_author_member_id,
    CASE WHEN v_is_new THEN 'added' ELSE 'edited' END,
    'expense', p_expense_id,
    jsonb_build_object(
      'description', p_description,
      'amount', p_amount::text,
      'currency', upper(p_currency),
      'versionNo', v_version_no,
      'source', COALESCE(p_source, 'manual')
    )
  );

  -- A second entry, so the person whose edit lost can find it. Their version is
  -- still in `expense_versions` and restoring it is just another edit.
  IF v_conflict THEN
    INSERT INTO public.activity_log
      (group_id, actor_member_id, verb, object_type, object_id, payload)
    VALUES (
      p_group_id, p_author_member_id, 'superseded', 'expense', p_expense_id,
      jsonb_build_object(
        'supersededVersionNo', v_superseded_no,
        'supersededAuthorMemberId', v_superseded_by,
        'supersededDescription', v_superseded_desc,
        'baseVersionNo', p_base_version_no,
        'winningVersionNo', v_version_no
      )
    );
  END IF;

  -- ── the people on a new bill hear about it ─────────────────────────────
  --
  -- Everyone who paid towards it or owes a share of it, except whoever wrote
  -- it: they know. Not a ghost (no one to tell — `waves_notify` returns NULL
  -- for them anyway), not somebody who has left the group, and not a member
  -- whose share is zero, who is on the bill in name only.
  --
  -- New bills only. An edit is a different sentence (`expense_edited`) and is
  -- not sent from here yet. A Splitwise import writes hundreds of old bills in
  -- one go; buzzing the whole group once per row of somebody's history is not
  -- news, so `imported` never notifies.
  --
  -- The dedupe key is the expense and the recipient, so the offline queue
  -- replaying this mutation cannot buzz anyone twice — and a replay returns
  -- above, before it gets here, in any case. Whether it is then *pushed* is the
  -- recipient's call: `expense_added` sits under the "involves me" switch
  -- (`waves_pref_key_for_kind`), read at claim time.
  --
  -- Deliberately last: `waves_notify` is an INSERT with ON CONFLICT DO NOTHING,
  -- and nothing about telling people may cost the bill itself.
  IF v_is_new AND COALESCE(p_source, 'manual') <> 'imported' THEN
    SELECT COALESCE(p.display_name, m.ghost_name) INTO v_actor_name
      FROM public.group_members m
      LEFT JOIN public.profiles p ON p.id = m.profile_id
     WHERE m.id = p_author_member_id;

    SELECT g.name INTO v_group_name FROM public.groups g WHERE g.id = p_group_id;

    FOR v_recipient IN
      SELECT DISTINCT m.profile_id
        FROM (
          SELECT (value ->> 'memberId')::uuid AS member_id, (value ->> 'amount')::bigint AS amount
            FROM jsonb_array_elements(p_payers)
          UNION ALL
          SELECT (value ->> 'memberId')::uuid, (value ->> 'amount')::bigint
            FROM jsonb_array_elements(p_shares)
        ) involved
        JOIN public.group_members m ON m.id = involved.member_id
       WHERE involved.amount <> 0
         AND m.profile_id IS NOT NULL
         AND m.left_at IS NULL
         AND m.id IS DISTINCT FROM p_author_member_id
         -- The same person under another member row (a claimed ghost) is still
         -- the author.
         AND m.profile_id IS DISTINCT FROM (
           SELECT a.profile_id FROM public.group_members a WHERE a.id = p_author_member_id
         )
    LOOP
      PERFORM public.waves_notify(
        v_recipient.profile_id,
        p_group_id,
        'expense_added',
        COALESCE(v_actor_name, 'Someone') || ' added an expense',
        COALESCE(NULLIF(btrim(p_description), ''), 'An expense')
          || ' in ' || COALESCE(v_group_name, 'your group'),
        'waves://group/' || p_group_id::text || '/expense/' || p_expense_id::text,
        jsonb_build_object(
          'counterparty', v_actor_name,
          'group', v_group_name,
          'description', NULLIF(btrim(p_description), ''),
          'amount', p_amount::text,
          'currency', upper(p_currency),
          'expenseId', p_expense_id
        ),
        'expense_added:' || p_expense_id::text || ':' || v_recipient.profile_id::text
      );
    END LOOP;
  END IF;

  RETURN jsonb_build_object(
    'expenseId', p_expense_id,
    'versionId', v_version_id,
    'versionNo', v_version_no,
    'replayed', false,
    'superseded', v_conflict,
    'supersededVersionNo', v_superseded_no
  );
END
$$;

REVOKE ALL ON FUNCTION public.waves_apply_expense(uuid, uuid, uuid, text, text, date, character, bigint, text, jsonb, jsonb, jsonb, uuid, text, uuid, integer, jsonb, text, text, text, jsonb, jsonb, text, boolean, bigint, date, timestamptz, text, uuid, boolean, timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.waves_apply_expense(uuid, uuid, uuid, text, text, date, character, bigint, text, jsonb, jsonb, jsonb, uuid, text, uuid, integer, jsonb, text, text, text, jsonb, jsonb, text, boolean, bigint, date, timestamptz, text, uuid, boolean, timestamptz) TO service_role;

CREATE OR REPLACE FUNCTION public.waves_generate_recurring_expenses(
  p_now timestamptz DEFAULT now(),
  p_group_id uuid DEFAULT NULL,
  p_max_per_rule integer DEFAULT 12
) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_today     date := (p_now AT TIME ZONE 'UTC')::date;
  r           record;
  v_next      date;
  v_prev      date;
  v_last      date;
  v_count     integer;
  v_result    jsonb;
  v_generated integer := 0;
  v_replayed  integer := 0;
  v_failed    integer := 0;
BEGIN
  FOR r IN
    SELECT x.*
      FROM public.group_recurring_expenses x
      JOIN public.groups g ON g.id = x.group_id
     WHERE x.status = 'active'
       AND x.next_date <= v_today
       AND (p_group_id IS NULL OR x.group_id = p_group_id)
       AND g.deleted_at IS NULL
       AND g.archived_at IS NULL
     ORDER BY x.next_date, x.id
       -- Locked so two overlapping runs (cron + a phone) split the rules
       -- instead of both working the same one.
       FOR UPDATE OF x SKIP LOCKED
  LOOP
    -- Each rule in its own sub-transaction: one bad rule must not stop the rest.
    BEGIN
      -- An expense is recorded as written by someone; if that person has left the
      -- group the rule pauses rather than writing as a stranger.
      IF NOT EXISTS (
        SELECT 1 FROM public.group_members gm
         WHERE gm.id = r.created_by AND gm.group_id = r.group_id AND gm.left_at IS NULL
      ) THEN
        UPDATE public.group_recurring_expenses SET status = 'paused', updated_at = now() WHERE id = r.id;
        CONTINUE;
      END IF;

      -- A bill is never written with a share (or a payer credit) for someone who has left. The rule
      -- pauses, as it does when its author has left, until somebody edits it.
      IF EXISTS (
        SELECT 1 FROM (
          SELECT value AS m FROM jsonb_array_elements(r.shares)
          UNION ALL
          SELECT value AS m FROM jsonb_array_elements(r.payers)
        ) s
          JOIN public.group_members gm ON gm.id = (s.m ->> 'memberId')::uuid
         WHERE gm.group_id = r.group_id AND (gm.left_at IS NOT NULL OR gm.removed_at IS NOT NULL)
      ) THEN
        UPDATE public.group_recurring_expenses SET status = 'paused', updated_at = now() WHERE id = r.id;
        CONTINUE;
      END IF;

      v_next := r.next_date;
      v_last := NULL;
      v_count := 0;
      WHILE v_next <= v_today
        AND v_count < GREATEST(p_max_per_rule, 1)
        AND (r.end_date IS NULL OR v_next <= r.end_date)
      LOOP
        INSERT INTO public.waves_recurring_authoring (txid, member_id)
          VALUES (txid_current(), r.created_by) ON CONFLICT DO NOTHING;
        v_result := public.waves_apply_expense(
          p_group_id           => r.group_id,
          p_expense_id         => public.waves_recurring_derived_id('expense', r.id, v_next),
          p_author_member_id   => r.created_by,
          p_description        => r.description,
          p_category           => r.category,
          p_expense_date       => v_next,
          p_currency           => r.currency,
          p_amount             => r.amount,
          p_split_type         => r.split_type,
          p_split_params       => r.split_params,
          p_payers             => r.payers,
          p_shares             => r.shares,
          p_client_mutation_id => public.waves_recurring_derived_id('mutation', r.id, v_next),
          p_notes              => r.notes
        );
        DELETE FROM public.waves_recurring_authoring WHERE txid = txid_current();
        IF COALESCE((v_result ->> 'replayed')::boolean, false) THEN
          v_replayed := v_replayed + 1;
        ELSE
          v_generated := v_generated + 1;
        END IF;
        v_count := v_count + 1;
        v_last := v_next;
        v_prev := v_next;
        v_next := public.waves_recurring_next(r.cadence, r.interval, r.second_day, r.anchor_date, v_prev);
        EXIT WHEN v_next <= v_prev; -- cannot happen; never loop on a bad schedule
      END LOOP;

      UPDATE public.group_recurring_expenses SET
        next_date         = v_next,
        last_generated_on = COALESCE(v_last, last_generated_on),
        -- Past its end date the rule is over; the list shows it as ended.
        status            = CASE WHEN r.end_date IS NOT NULL AND v_next > r.end_date THEN 'stopped' ELSE status END,
        updated_at        = now()
      WHERE id = r.id;
    EXCEPTION WHEN OTHERS THEN
      v_failed := v_failed + 1;
      RAISE WARNING 'waves_generate_recurring_expenses: rule % failed: %', r.id, SQLERRM;
    END;
  END LOOP;

  RETURN jsonb_build_object('generated', v_generated, 'replayed', v_replayed, 'failed', v_failed);
END
$$;

REVOKE ALL ON FUNCTION public.waves_generate_recurring_expenses(timestamptz, uuid, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.waves_generate_recurring_expenses(timestamptz, uuid, integer) TO service_role;
