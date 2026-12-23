-- An expense edit that is refused when it is based on an old version.
--
-- `waves_apply_expense` takes a stale `p_base_version_no` on purpose: in the app
-- and /sync the later edit wins. The developer API promises the opposite for a
-- caller that sends `base_version_no`, and could only check it before the write,
-- so an edit landing in between was written over. This function closes that gap
-- for callers that ask for it. `waves_apply_expense` itself is not touched.
--
-- How: write first, then look at which version number came out. Anything but
-- base + 1 means another edit landed, and the RAISE rolls the whole write back.
-- A version still being written by an open transaction is caught by the unique
-- index on (expense_id, version_no): the insert waits for it, then either goes
-- through (it rolled back) or fails as a duplicate (it committed).
--
-- Deliberately no SELECT … FOR UPDATE on the expense. `waves_apply_expense`
-- inserts the version first and only then touches the expense row (the foreign
-- key check, then the UPDATE). Locking the row first is the opposite order: an
-- app edit that has inserted version N waits for the row while this waits for
-- version N, which is a deadlock, and a weaker lock mode only moves it to the
-- UPDATE. This way it takes exactly the locks an ordinary edit takes, in the
-- same order.
--
-- The refusal is a check_violation, not a serialization_failure (40001): that one
-- invites the layers above to retry, and a stale base never stops being stale.
--
-- The argument names are the ones `buildApplyExpenseArgs` (@waves/core) sends.
-- Arguments only some databases have on `waves_apply_expense` (p_created_at,
-- p_pot_id) are left out, so the call resolves whichever version is installed.

CREATE FUNCTION public.waves_apply_expense_at_version(
  p_group_id uuid,
  p_expense_id uuid,
  p_author_member_id uuid,
  p_description text,
  p_category text,
  p_expense_date date,
  p_currency character,
  p_amount bigint,
  p_split_type text,
  p_split_params jsonb,
  p_payers jsonb,
  p_shares jsonb,
  p_client_mutation_id uuid,
  p_base_version_no integer,
  p_notes text DEFAULT NULL,
  p_receipt_id uuid DEFAULT NULL,
  p_fx jsonb DEFAULT NULL,
  p_payment_method text DEFAULT NULL,
  p_receipt_share_url text DEFAULT NULL,
  p_category_meta jsonb DEFAULT NULL,
  p_location jsonb DEFAULT NULL,
  p_sub_event_id text DEFAULT NULL,
  p_is_deposit boolean DEFAULT false,
  p_balance_due_minor bigint DEFAULT NULL,
  p_balance_due_date date DEFAULT NULL,
  p_occurred_at timestamptz DEFAULT NULL,
  p_payee text DEFAULT NULL,
  p_reimbursable boolean DEFAULT NULL
) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_result     jsonb;
  v_landed     RECORD;
  v_constraint text;
BEGIN
  BEGIN
    v_result := public.waves_apply_expense(
      p_group_id           => p_group_id,
      p_expense_id         => p_expense_id,
      p_author_member_id   => p_author_member_id,
      p_description        => p_description,
      p_category           => p_category,
      p_expense_date       => p_expense_date,
      p_currency           => p_currency,
      p_amount             => p_amount,
      p_split_type         => p_split_type,
      p_split_params       => p_split_params,
      p_payers             => p_payers,
      p_shares             => p_shares,
      p_client_mutation_id => p_client_mutation_id,
      p_notes              => p_notes,
      p_receipt_id         => p_receipt_id,
      p_base_version_no    => p_base_version_no,
      p_fx                 => p_fx,
      p_payment_method     => p_payment_method,
      p_receipt_share_url  => p_receipt_share_url,
      p_category_meta      => p_category_meta,
      p_location           => p_location,
      p_sub_event_id       => p_sub_event_id,
      p_is_deposit         => p_is_deposit,
      p_balance_due_minor  => p_balance_due_minor,
      p_balance_due_date   => p_balance_due_date,
      p_occurred_at        => p_occurred_at,
      p_payee              => p_payee,
      p_reimbursable       => p_reimbursable
    );
  EXCEPTION WHEN unique_violation THEN
    GET STACKED DIAGNOSTICS v_constraint = CONSTRAINT_NAME;

    -- The transaction we waited for may have been this very edit, sent twice.
    SELECT ev.id, ev.version_no INTO v_landed
      FROM public.expense_versions ev
     WHERE ev.client_mutation_id = p_client_mutation_id
       AND ev.expense_id = p_expense_id
       AND ev.author_member_id = p_author_member_id;
    IF FOUND THEN
      RETURN jsonb_build_object(
        'expenseId', p_expense_id,
        'versionId', v_landed.id,
        'versionNo', v_landed.version_no,
        'replayed', true
      );
    END IF;

    IF v_constraint IS DISTINCT FROM 'expense_versions_expense_id_version_no_key' THEN
      RAISE;
    END IF;
    RAISE EXCEPTION 'STALE_REVISION: The expense changed since you read it.'
      USING ERRCODE = 'check_violation';
  END;

  -- A replay is an edit that already landed; its version is history by now.
  IF COALESCE((v_result ->> 'replayed')::boolean, false) THEN
    RETURN v_result;
  END IF;

  -- IS DISTINCT, so a missing base is refused too rather than waved through.
  IF (v_result ->> 'versionNo')::integer IS DISTINCT FROM p_base_version_no + 1 THEN
    RAISE EXCEPTION 'STALE_REVISION: The expense changed since you read it.'
      USING ERRCODE = 'check_violation';
  END IF;

  RETURN v_result;
END
$$;

REVOKE ALL ON FUNCTION public.waves_apply_expense_at_version(uuid, uuid, uuid, text, text, date, character, bigint, text, jsonb, jsonb, jsonb, uuid, integer, text, uuid, jsonb, text, text, jsonb, jsonb, text, boolean, bigint, date, timestamptz, text, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.waves_apply_expense_at_version(uuid, uuid, uuid, text, text, date, character, bigint, text, jsonb, jsonb, jsonb, uuid, integer, text, uuid, jsonb, text, text, jsonb, jsonb, text, boolean, bigint, date, timestamptz, text, boolean) TO service_role;

NOTIFY pgrst, 'reload schema';
