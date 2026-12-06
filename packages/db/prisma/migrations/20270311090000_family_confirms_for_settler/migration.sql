-- A family's settler added by name only (no account) can never confirm a
-- payment made to them, so it would wait for confirmation forever. Any member
-- of that same family who has an account may now confirm on the family's
-- behalf. Everything else is unchanged: the payee still confirms their own
-- payments, the payer still cannot confirm, and nobody outside the family can.
CREATE OR REPLACE FUNCTION public.waves_confirm_settlement(p_settlement_id uuid) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_group_id  uuid;
  v_from      uuid;
  v_to        uuid;
  v_actor     uuid;
  v_for_family boolean := false;
BEGIN
  SELECT group_id, from_member_id, to_member_id INTO v_group_id, v_from, v_to
  FROM public.settlements WHERE id = p_settlement_id;
  IF v_group_id IS NULL THEN
    RAISE EXCEPTION 'NOT_FOUND: no such settlement' USING ERRCODE = 'no_data_found';
  END IF;

  v_actor := public.waves_my_member_id(v_group_id);

  IF v_actor IS NOT NULL AND v_actor <> v_to AND v_actor <> v_from THEN
    -- The payee is the settler of the caller's family (its `head` while still
    -- a member, else its first member, as `headOf` in @waves/core) and has no
    -- account; the caller has one.
    SELECT EXISTS (
      SELECT 1
      FROM public.groups g
      CROSS JOIN LATERAL jsonb_each(
        CASE WHEN jsonb_typeof(g.units) = 'object' THEN g.units ELSE '{}'::jsonb END
      ) AS u(key, unit)
      JOIN public.group_members payee
        ON payee.id = v_to AND payee.group_id = v_group_id AND payee.profile_id IS NULL
      JOIN public.group_members me
        ON me.id = v_actor AND me.group_id = v_group_id
       AND me.profile_id IS NOT NULL AND me.left_at IS NULL
      WHERE g.id = v_group_id
        AND jsonb_typeof(u.unit -> 'members') = 'array'
        AND (u.unit -> 'members') ? v_to::text
        AND (u.unit -> 'members') ? v_actor::text
        AND v_to::text = CASE
              WHEN (u.unit ->> 'head') IS NOT NULL
               AND (u.unit -> 'members') ? (u.unit ->> 'head') THEN u.unit ->> 'head'
              ELSE u.unit -> 'members' ->> 0
            END
    ) INTO v_for_family;
  END IF;

  -- Only the payee (or, for a settler with no account, their family) confirms
  -- receipt. The payer saying "trust me" is exactly the hole the confirm step
  -- exists to close (ADR-007).
  IF v_actor IS NULL OR (v_actor <> v_to AND NOT v_for_family) THEN
    RAISE EXCEPTION 'NOT_THE_PAYEE: only the person who was paid can confirm'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  UPDATE public.settlements SET status = 'confirmed' WHERE id = p_settlement_id;

  INSERT INTO public.activity_log (group_id, actor_member_id, verb, object_type, object_id, payload)
  VALUES (v_group_id, v_actor, 'confirmed', 'settlement', p_settlement_id, '{}'::jsonb);
END
$$;

REVOKE ALL ON FUNCTION public.waves_confirm_settlement(p_settlement_id uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.waves_confirm_settlement(p_settlement_id uuid) TO authenticated, service_role;
