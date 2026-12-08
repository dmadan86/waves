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

-- 'reserved' rows were made by waves_agent_reserve_write and not yet confirmed by the edge function that wrote.
-- Only the service role can confirm or release one (waves_agent_finish_write), and only within ten minutes; a
-- row the assistant could touch directly would let it erase its own audit trail and reset its caps.
ALTER TABLE public.agent_writes ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'committed';
ALTER TABLE public.agent_writes DROP CONSTRAINT IF EXISTS agent_writes_status_check;
ALTER TABLE public.agent_writes ADD CONSTRAINT agent_writes_status_check CHECK (status IN ('reserved', 'committed'));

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
DECLARE v_id uuid;
BEGIN
  IF public.waves_agent_client_id() IS NULL OR public.waves_current_profile_id() IS NULL THEN
    RETURN NULL;
  END IF;
  -- Takes the per-person cap lock, which this transaction keeps through the insert below.
  PERFORM public.waves_assert_agent_cap(p_amount_minor, p_currency);
  v_id := public.waves_record_agent_write(
    p_action, p_group_id, p_object_id, p_amount_minor, upper(p_currency));
  UPDATE public.agent_writes SET status = 'reserved' WHERE id = v_id;
  RETURN v_id;
END
$$;
REVOKE ALL ON FUNCTION public.waves_agent_reserve_write(text, uuid, uuid, bigint, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.waves_agent_reserve_write(text, uuid, uuid, bigint, text) TO authenticated, service_role;

-- After the write, called by the edge function with the service role (an assistant must not be able to call it: it
-- could erase its own audit rows or reset its caps). Acts only on that person's still-'reserved' rows younger than
-- ten minutes. p_action NULL releases the reservation (nothing was written); otherwise the row is relabelled and
-- committed. The new action must be the reserved one, or expense.add / expense.edit for a reserved expense.write.
-- Returns whether a row was changed.
DROP FUNCTION IF EXISTS public.waves_agent_finish_write(uuid, text, uuid);
CREATE OR REPLACE FUNCTION public.waves_agent_finish_write(
  p_profile_id uuid, p_id uuid, p_action text, p_object_id uuid DEFAULT NULL)
RETURNS boolean
    LANGUAGE plpgsql
    SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE v_done integer;
BEGIN
  IF p_profile_id IS NULL OR p_id IS NULL THEN
    RETURN false;
  END IF;
  IF p_action IS NULL THEN
    DELETE FROM public.agent_writes
     WHERE id = p_id AND profile_id = p_profile_id AND status = 'reserved'
       AND created_at > now() - interval '10 minutes';
  ELSE
    UPDATE public.agent_writes
       SET action = p_action, object_id = coalesce(p_object_id, object_id), status = 'committed'
     WHERE id = p_id AND profile_id = p_profile_id AND status = 'reserved'
       AND created_at > now() - interval '10 minutes'
       AND (action = p_action OR (action = 'expense.write' AND p_action IN ('expense.add', 'expense.edit')));
  END IF;
  GET DIAGNOSTICS v_done = ROW_COUNT;
  RETURN v_done > 0;
END
$$;
REVOKE ALL ON FUNCTION public.waves_agent_finish_write(uuid, uuid, text, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.waves_agent_finish_write(uuid, uuid, text, uuid) TO service_role;
