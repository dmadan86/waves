-- Receipt scans never recorded what they cost: OpenRouter reports usage.cost
-- (USD) and the edge function dropped it, so usage_events.cost_minor stayed 0.
-- waves_record_receipt takes the cost and the answering model, both optional, so
-- the deployed edge function (which sends neither) keeps working until the new
-- one is out. The exact cost goes in metadata.costMinorExact (USD cents, as
-- Ask does) and cost_minor holds it rounded. No cost reported: nothing guessed,
-- cost_minor stays 0. Old rows stay at 0.
DROP FUNCTION IF EXISTS public.waves_record_receipt(uuid, uuid, uuid, text, text, text, jsonb, text, integer, integer, boolean, boolean);

CREATE FUNCTION public.waves_record_receipt(p_group_id uuid, p_receipt_id uuid, p_profile_id uuid, p_source text, p_storage_path text, p_raw_text text, p_parsed jsonb, p_status text, p_input_tokens integer DEFAULT 0, p_output_tokens integer DEFAULT 0, p_cached boolean DEFAULT false, p_reserved boolean DEFAULT false, p_cost_usd numeric DEFAULT NULL, p_model text DEFAULT NULL) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_id uuid;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('waves_record_receipt:' || p_group_id::text)::bigint);

  IF p_receipt_id IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.receipts
     WHERE id = p_receipt_id AND group_id <> p_group_id
  ) THEN
    RAISE EXCEPTION 'RECEIPT_GROUP_MISMATCH'
      USING ERRCODE = 'check_violation',
            HINT = 'That receipt belongs to a different group.';
  END IF;

  IF NOT public.waves_group_is_paid(p_group_id)
     AND (p_receipt_id IS NULL
          OR NOT EXISTS (
            SELECT 1 FROM public.receipts
             WHERE id = p_receipt_id AND group_id = p_group_id
          ))
     AND (SELECT count(*) FROM public.receipts WHERE group_id = p_group_id)
         >= public.waves_receipt_cap()
  THEN
    RAISE EXCEPTION 'RECEIPT_CAP'
      USING ERRCODE = 'check_violation',
            HINT = 'This group has reached its receipt limit; upgrade or add storage to add more.';
  END IF;

  INSERT INTO public.receipts
    (id, group_id, storage_path, source, raw_text, parse_status, parsed, created_by)
  VALUES
    (COALESCE(p_receipt_id, gen_random_uuid()), p_group_id, p_storage_path,
     p_source::"ReceiptSource", p_raw_text, p_status::"ParseStatus", p_parsed,
     public.waves_my_member_id_for(p_group_id, p_profile_id))
  ON CONFLICT (id) DO UPDATE
    SET parsed = excluded.parsed,
        parse_status = excluded.parse_status,
        raw_text = excluded.raw_text
    WHERE receipts.group_id = p_group_id
  RETURNING id INTO v_id;

  IF v_id IS NULL THEN
    RAISE EXCEPTION 'RECEIPT_GROUP_MISMATCH'
      USING ERRCODE = 'check_violation',
            HINT = 'That receipt belongs to a different group.';
  END IF;

  INSERT INTO public.usage_events
    (profile_id, group_id, kind, input_tokens, output_tokens, cost_minor, metadata)
  VALUES (p_profile_id, p_group_id,
          CASE WHEN p_cached THEN 'receipt_scan_cached' ELSE 'receipt_scan' END,
          p_input_tokens, p_output_tokens, COALESCE(round(p_cost_usd * 100)::bigint, 0),
          jsonb_build_object('receiptId', v_id, 'status', p_status, 'cached', p_cached, 'reserved', p_reserved)
          || CASE WHEN p_cost_usd IS NULL THEN '{}'::jsonb
                  ELSE jsonb_build_object('costMinorExact', (p_cost_usd * 100)::text) END
          || CASE WHEN p_model IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('model', p_model) END);

  -- The meter: only when nobody reserved it up front, and never for a cache hit.
  IF NOT p_cached AND NOT p_reserved THEN
    INSERT INTO public.ai_usage AS a (profile_id, month, feature, count, updated_at)
    VALUES (p_profile_id, to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM'), 'receipt_scan', 1, now())
    ON CONFLICT (profile_id, month, feature) DO UPDATE
      SET count = a.count + 1, updated_at = now();
  END IF;

  RETURN v_id;
END
$$;

REVOKE ALL ON FUNCTION public.waves_record_receipt(uuid, uuid, uuid, text, text, text, jsonb, text, integer, integer, boolean, boolean, numeric, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.waves_record_receipt(uuid, uuid, uuid, text, text, text, jsonb, text, integer, integer, boolean, boolean, numeric, text) TO service_role;
