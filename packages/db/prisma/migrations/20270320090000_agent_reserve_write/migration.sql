-- Assistant writes: reserve-then-write, and a per-day COUNT cap for actions that carry no amount.
--
-- * S4: `waves_assert_agent_cap` held its advisory lock only until its own RPC returned, and the audit row was
--   inserted by a later RPC, so parallel writes could each see the same daily total. `waves_agent_reserve_write`
--   checks the caps and inserts the agent_writes row in ONE transaction; the edge function calls it before the write
--   and refuses the write if the reservation fails. `waves_agent_finish_write` then fixes the action/object, or
--   releases the reservation when the write did not happen.
-- * S9: deletes, invite links and added people counted against nothing. The limits live in
--   `waves_agent_action_cap` (the one place to change them) and are enforced in `waves_record_agent_write`, which
--   every audit trigger and the reservation go through.

-- Per-24h count limits by action. NULL means the action is not count-limited.
CREATE OR REPLACE FUNCTION public.waves_agent_action_cap(p_action text) RETURNS integer
    LANGUAGE sql IMMUTABLE
    SET search_path TO 'public', 'pg_temp'
    AS $$
  SELECT CASE p_action
    WHEN 'expense.delete' THEN 50
    WHEN 'invite.create'  THEN 20
    WHEN 'member.add'     THEN 20
  END;
$$;
REVOKE ALL ON FUNCTION public.waves_agent_action_cap(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.waves_agent_action_cap(text) TO authenticated, service_role;

-- Same body as 20260907140000 plus the count cap.
CREATE OR REPLACE FUNCTION public.waves_record_agent_write(
  p_action       text,
  p_group_id     uuid DEFAULT NULL,
  p_object_id    uuid DEFAULT NULL,
  p_amount_minor bigint DEFAULT NULL,
  p_currency     character DEFAULT NULL
) RETURNS uuid
    LANGUAGE plpgsql
    SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_client  text := public.waves_agent_client_id();
  v_profile uuid := public.waves_current_profile_id();
  v_id      uuid;
  v_limit   integer := public.waves_agent_action_cap(p_action);
  v_today   integer;
BEGIN
  IF v_client IS NULL OR v_profile IS NULL THEN
    RETURN NULL;
  END IF;

  IF v_limit IS NOT NULL THEN
    PERFORM pg_advisory_xact_lock(hashtextextended('waves_agent_count:' || v_profile::text, 0));
    SELECT count(*) INTO v_today FROM public.agent_writes
     WHERE profile_id = v_profile AND action = p_action AND created_at > now() - interval '24 hours';
    IF v_today >= v_limit THEN
      RAISE EXCEPTION 'AGENT_CAP_COUNT: an assistant may do % at most % times a day', p_action, v_limit
        USING ERRCODE = 'check_violation';
    END IF;
  END IF;

  INSERT INTO public.agent_writes
    (profile_id, client_id, action, group_id, object_id, amount_minor, currency)
  VALUES
    (v_profile, v_client, p_action, p_group_id, p_object_id, p_amount_minor, p_currency)
  RETURNING id INTO v_id;

  RETURN v_id;
END
$$;
REVOKE ALL ON FUNCTION public.waves_record_agent_write(text, uuid, uuid, bigint, character) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.waves_record_agent_write(text, uuid, uuid, bigint, character) TO authenticated, service_role;

-- Check the caps and record the write in one transaction (one lock hold). A no-op returning NULL for the app.
CREATE OR REPLACE FUNCTION public.waves_agent_reserve_write(
  p_action       text,
  p_group_id     uuid DEFAULT NULL,
  p_object_id    uuid DEFAULT NULL,
  p_amount_minor bigint DEFAULT NULL,
  p_currency     text DEFAULT NULL
) RETURNS uuid
    LANGUAGE plpgsql
    SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
BEGIN
  IF public.waves_agent_client_id() IS NULL OR public.waves_current_profile_id() IS NULL THEN
    RETURN NULL;
  END IF;
  -- Takes the per-person cap lock, which this transaction keeps through the insert below.
  PERFORM public.waves_assert_agent_cap(p_amount_minor, p_currency);
  RETURN public.waves_record_agent_write(
    p_action, p_group_id, p_object_id, p_amount_minor, upper(p_currency));
END
$$;
REVOKE ALL ON FUNCTION public.waves_agent_reserve_write(text, uuid, uuid, bigint, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.waves_agent_reserve_write(text, uuid, uuid, bigint, text) TO authenticated, service_role;

-- After the write: set the real action/object on the reservation, or (NULL action) release it because nothing was written.
CREATE OR REPLACE FUNCTION public.waves_agent_finish_write(p_id uuid, p_action text, p_object_id uuid DEFAULT NULL)
RETURNS void
    LANGUAGE plpgsql
    SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE v_profile uuid := public.waves_current_profile_id();
BEGIN
  IF public.waves_agent_client_id() IS NULL OR v_profile IS NULL OR p_id IS NULL THEN
    RETURN;
  END IF;
  IF p_action IS NULL THEN
    DELETE FROM public.agent_writes WHERE id = p_id AND profile_id = v_profile;
  ELSE
    UPDATE public.agent_writes SET action = p_action, object_id = coalesce(p_object_id, object_id)
     WHERE id = p_id AND profile_id = v_profile;
  END IF;
END
$$;
REVOKE ALL ON FUNCTION public.waves_agent_finish_write(uuid, text, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.waves_agent_finish_write(uuid, text, uuid) TO authenticated, service_role;
