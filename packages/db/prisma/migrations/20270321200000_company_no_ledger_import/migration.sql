-- The ledger importers refuse a company.
--
-- waves_import_ledger and waves_import_into_group only checked that the caller was in the
-- group, then minted a placeholder member for every unmatched name in the file. In a company
-- an expense row is refused further down (COMPANY_GROUP), but a call with no expense rows got
-- through, so any employee, or a vendor's login, could add people to the company, which
-- waves_add_ghost_member keeps to admins and managers. Both bodies are unchanged apart from
-- the company check after the membership check.

CREATE OR REPLACE FUNCTION public.waves_import_ledger(p_group_id uuid, p_people jsonb, p_expenses jsonb, p_settlements jsonb DEFAULT '[]'::jsonb, p_origin text DEFAULT 'splitwise'::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_profile_id  uuid := public.waves_current_profile_id();
  v_author      uuid;
  v_result      jsonb;
BEGIN
  IF v_profile_id IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.group_members gm
    WHERE gm.group_id = p_group_id AND gm.profile_id = v_profile_id AND gm.left_at IS NULL
  ) THEN
    RAISE EXCEPTION 'NOT_A_MEMBER: you are not in that group'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  -- A company is not imported into: its people are added by an admin or a manager
  -- (waves_add_ghost_member) and its records are company entries, both of which the
  -- company importer writes through. Checked here because a call with no expense rows
  -- still minted a placeholder for every name, so any employee or vendor login could
  -- add people to the company.
  IF public.waves_is_company(p_group_id) THEN
    RAISE EXCEPTION 'COMPANY_GROUP: use company entries' USING ERRCODE = 'check_violation';
  END IF;

  v_author := public.waves_my_member_id_for(p_group_id, v_profile_id);

  v_result := public.waves_import_rows(p_group_id, v_author, p_people, p_expenses, p_settlements, NULL);

  INSERT INTO public.activity_log (group_id, actor_member_id, verb, object_type, object_id, payload)
  VALUES (
    p_group_id, v_author, 'imported', 'group', p_group_id,
    jsonb_build_object(
      'expenses', v_result -> 'expenses', 'ghosts', v_result -> 'ghosts',
      'settlements', v_result -> 'settlements',
      'settlementsPending', v_result -> 'settlementsPending', 'from', p_origin
    )
  );

  RETURN jsonb_build_object('groupId', p_group_id) || v_result;
END
$function$;

CREATE OR REPLACE FUNCTION public.waves_import_into_group(p_group_id uuid, p_batch_id uuid, p_source text, p_people jsonb, p_expenses jsonb, p_settlements jsonb DEFAULT '[]'::jsonb, p_final boolean DEFAULT true)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_max_rows    constant int := 500;
  v_profile_id  uuid := public.waves_current_profile_id();
  v_author      uuid;
  v_batch       public.import_batches;
  v_result      jsonb;
  v_recipient   record;
  v_actor_name  text;
  v_group_name  text;
BEGIN
  IF v_profile_id IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.group_members gm
    WHERE gm.group_id = p_group_id AND gm.profile_id = v_profile_id AND gm.left_at IS NULL
  ) THEN
    RAISE EXCEPTION 'NOT_A_MEMBER: you are not in that group'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  -- A company is not imported into: its people are added by an admin or a manager
  -- (waves_add_ghost_member) and its records are company entries, both of which the
  -- company importer writes through. Checked here because a call with no expense rows
  -- still minted a placeholder for every name, so any employee or vendor login could
  -- add people to the company.
  IF public.waves_is_company(p_group_id) THEN
    RAISE EXCEPTION 'COMPANY_GROUP: use company entries' USING ERRCODE = 'check_violation';
  END IF;

  IF p_batch_id IS NULL THEN
    RAISE EXCEPTION 'NO_BATCH: an import needs a batch id' USING ERRCODE = 'check_violation';
  END IF;

  IF p_source IS NULL OR p_source NOT IN ('csv', 'splitwise', 'waves_csv', 'waves_json', 'xlsx', 'screenshot') THEN
    RAISE EXCEPTION 'INVALID_SOURCE: "%" is not a kind of import', COALESCE(p_source, '')
      USING ERRCODE = 'check_violation';
  END IF;

  IF jsonb_typeof(p_expenses) IS DISTINCT FROM 'array'
     OR jsonb_typeof(COALESCE(p_settlements, '[]'::jsonb)) IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'NO_ROWS: expenses and settlements must be lists' USING ERRCODE = 'check_violation';
  END IF;

  IF jsonb_array_length(p_expenses) + jsonb_array_length(COALESCE(p_settlements, '[]'::jsonb)) > v_max_rows THEN
    RAISE EXCEPTION 'TOO_MANY_ROWS: send at most % rows per call', v_max_rows
      USING ERRCODE = 'check_violation';
  END IF;

  v_author := public.waves_my_member_id_for(p_group_id, v_profile_id);

  -- The batch is claimed by the first chunk. A replay of it finds its own row.
  INSERT INTO public.import_batches (id, group_id, actor_member_id, source)
  VALUES (p_batch_id, p_group_id, v_author, p_source)
  ON CONFLICT (id) DO NOTHING;

  -- Locked for the rest of the call: two chunks of one batch never interleave,
  -- and an undo cannot slip between this check and the rows it would remove.
  SELECT * INTO v_batch FROM public.import_batches WHERE id = p_batch_id FOR UPDATE;

  -- A batch id is a capability to write under it. It only ever belongs to the
  -- group and the person that first used it.
  IF v_batch.group_id <> p_group_id
     OR v_batch.actor_member_id IS DISTINCT FROM v_author THEN
    RAISE EXCEPTION 'BATCH_CONFLICT: that import belongs to somebody else'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF v_batch.undone_at IS NOT NULL THEN
    RAISE EXCEPTION 'IMPORT_UNDONE: that import was undone; start a new one'
      USING ERRCODE = 'check_violation';
  END IF;

  v_result := public.waves_import_rows(
    p_group_id, v_author, p_people, p_expenses, COALESCE(p_settlements, '[]'::jsonb), p_batch_id
  );

  UPDATE public.import_batches
     SET expense_count    = expense_count    + (v_result ->> 'expenses')::int,
         settlement_count = settlement_count + (v_result ->> 'settlements')::int,
         ghost_count      = ghost_count      + (v_result ->> 'ghosts')::int
   WHERE id = p_batch_id
   RETURNING * INTO v_batch;

  -- The single "imported" entry for the batch, kept at the running totals.
  PERFORM set_config('waves.import_activity', p_batch_id::text, true);
  INSERT INTO public.activity_log (group_id, actor_member_id, verb, object_type, object_id, payload)
  VALUES (
    p_group_id, v_author, 'imported', 'import_batch', p_batch_id,
    jsonb_build_object(
      'expenses', v_batch.expense_count, 'settlements', v_batch.settlement_count,
      'ghosts', v_batch.ghost_count, 'from', v_batch.source
    )
  )
  ON CONFLICT (object_id) WHERE (object_type = 'import_batch' AND verb = 'imported')
  DO UPDATE SET payload = EXCLUDED.payload;
  PERFORM set_config('waves.import_activity', '', true);

  -- ── one quiet digest for everybody else on Waves ───────────────────────
  --
  -- Last chunk only, so the number in it is the whole import. The dedupe key is
  -- the batch and the recipient: a retried final chunk cannot tell anybody twice.
  IF p_final AND (v_batch.expense_count + v_batch.settlement_count) > 0 THEN
    SELECT COALESCE(p.display_name, m.ghost_name) INTO v_actor_name
      FROM public.group_members m
      LEFT JOIN public.profiles p ON p.id = m.profile_id
     WHERE m.id = v_author;
    SELECT g.name INTO v_group_name FROM public.groups g WHERE g.id = p_group_id;

    FOR v_recipient IN
      SELECT DISTINCT m.profile_id
        FROM public.group_members m
       WHERE m.group_id = p_group_id
         AND m.profile_id IS NOT NULL
         AND m.left_at IS NULL
         AND m.profile_id IS DISTINCT FROM v_profile_id
    LOOP
      PERFORM public.waves_notify(
        v_recipient.profile_id,
        p_group_id,
        'group_import',
        COALESCE(v_actor_name, 'Someone') || ' imported expenses',
        v_batch.expense_count::text || ' added to ' || COALESCE(v_group_name, 'your group'),
        'waves://group/' || p_group_id::text,
        jsonb_build_object(
          'counterparty', v_actor_name,
          'group', v_group_name,
          'count', v_batch.expense_count::text,
          'batchId', p_batch_id
        ),
        'group_import:' || p_batch_id::text || ':' || v_recipient.profile_id::text
      );
    END LOOP;
  END IF;

  RETURN jsonb_build_object(
    'groupId', p_group_id,
    'batchId', p_batch_id,
    'expenses', v_result -> 'expenses',
    'ghosts', v_result -> 'ghosts',
    'settlements', v_result -> 'settlements',
    'settlementsPending', v_result -> 'settlementsPending',
    'members', v_result -> 'members',
    'totals', jsonb_build_object(
      'expenses', v_batch.expense_count,
      'settlements', v_batch.settlement_count,
      'ghosts', v_batch.ghost_count
    )
  );
END
$function$;

REVOKE ALL ON FUNCTION public.waves_import_ledger(uuid, jsonb, jsonb, jsonb, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.waves_import_ledger(uuid, jsonb, jsonb, jsonb, text) TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.waves_import_into_group(uuid, uuid, text, jsonb, jsonb, jsonb, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.waves_import_into_group(uuid, uuid, text, jsonb, jsonb, jsonb, boolean) TO authenticated, service_role;
