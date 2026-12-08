-- Account deletion no longer strands a company without an owner. waves_delete_my_account turned every
-- membership into a nameless ghost, so the sole owner of a company with employees could delete their
-- account and leave the company with no one able to pay staff, change roles or delete it. It now refuses
-- with LAST_OWNER_COMPANY: <group id> while the caller is the only live owner of a company that still has
-- another live login in it. A sole owner alone in the company deletes as before. The rest of the body is
-- unchanged from 20261022090000_durable_identity_and_usage.
CREATE OR REPLACE FUNCTION public.waves_delete_my_account(p_feedback text DEFAULT NULL::text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_profile uuid := public.waves_current_profile_id();
  v_memberships integer;
  v_company uuid;
BEGIN
  IF v_profile IS NULL THEN
    RAISE EXCEPTION 'NOT_SIGNED_IN';
  END IF;

  -- No reservation may land between the snapshot and the cascade.
  PERFORM public.waves_profile_lock(v_profile);

  -- A company whose only owner leaves would be left with people in it and nobody who can run it
  -- (pay staff, change roles, delete it). The owner hands it over or deletes it first. A company
  -- with nobody else in it goes as before. The group id rides in the message so the app can link to it.
  SELECT g.id INTO v_company
    FROM public.group_members me
    JOIN public.groups g ON g.id = me.group_id AND g.type::text = 'company' AND g.deleted_at IS NULL
   WHERE me.profile_id = v_profile AND me.role::text = 'admin'
     AND me.left_at IS NULL AND me.removed_at IS NULL
     AND NOT EXISTS (SELECT 1 FROM public.group_members o
                      WHERE o.group_id = g.id AND o.id <> me.id AND o.role::text = 'admin'
                        AND o.profile_id IS NOT NULL AND o.left_at IS NULL AND o.removed_at IS NULL)
     AND EXISTS (SELECT 1 FROM public.group_members o
                  WHERE o.group_id = g.id AND o.id <> me.id
                    AND o.profile_id IS NOT NULL AND o.left_at IS NULL AND o.removed_at IS NULL)
   ORDER BY g.created_at, g.id
   LIMIT 1;
  IF v_company IS NOT NULL THEN
    RAISE EXCEPTION 'LAST_OWNER_COMPANY: %', v_company
      USING ERRCODE = 'check_violation',
            HINT = 'Make someone else an owner of the company, or delete the company, then delete the account.';
  END IF;

  -- While there is still an author to attribute it to. It outlives the row.
  IF length(trim(COALESCE(p_feedback, ''))) > 0 THEN
    PERFORM public.waves_submit_feedback(p_feedback, 'deletion');
  END IF;

  -- The month's meters and the identities, before the cascade takes them.
  PERFORM public.waves_usage_snapshot(v_profile);

  UPDATE public.group_members
     SET profile_id = NULL,
         ghost_name = 'Former member',
         payment_handle = NULL,
         payment_rail = NULL,
         vpa = NULL,
         invite_email = NULL,
         invite_phone = NULL
   WHERE profile_id = v_profile;
  GET DIAGNOSTICS v_memberships = ROW_COUNT;

  DELETE FROM public.profiles WHERE id = v_profile;

  RETURN jsonb_build_object(
    'ok', true,
    'memberships_anonymised', v_memberships
  );
END
$$;
REVOKE ALL ON FUNCTION public.waves_delete_my_account(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.waves_delete_my_account(text) TO authenticated, service_role;
