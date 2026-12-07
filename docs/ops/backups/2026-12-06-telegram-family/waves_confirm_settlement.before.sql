CREATE OR REPLACE FUNCTION public.waves_confirm_settlement(p_settlement_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_group_id uuid;
  v_to       uuid;
  v_actor    uuid;
BEGIN
  SELECT group_id, to_member_id INTO v_group_id, v_to
  FROM public.settlements WHERE id = p_settlement_id;
  IF v_group_id IS NULL THEN
    RAISE EXCEPTION 'NOT_FOUND: no such settlement' USING ERRCODE = 'no_data_found';
  END IF;

  v_actor := public.waves_my_member_id(v_group_id);
  -- Only the payee confirms receipt. The payer saying "trust me" is exactly
  -- the hole the confirm step exists to close (ADR-007).
  IF v_actor IS NULL OR v_actor <> v_to THEN
    RAISE EXCEPTION 'NOT_THE_PAYEE: only the person who was paid can confirm'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  UPDATE public.settlements SET status = 'confirmed' WHERE id = p_settlement_id;

  INSERT INTO public.activity_log (group_id, actor_member_id, verb, object_type, object_id, payload)
  VALUES (v_group_id, v_actor, 'confirmed', 'settlement', p_settlement_id, '{}'::jsonb);
END
$function$

