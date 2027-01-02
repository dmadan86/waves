-- The group screen's "tap what you had" card is for a bill somebody shared for splitting by item, but
-- waves_open_receipts listed every scan that no expense pointed at. The mobile add-expense screen never sent the
-- link, so each ordinary scan, and each rescan of the same bill, left a card the whole group saw for ever.
--
-- Fixed here as well as in the app so that installed versions are put right without an update.
ALTER TABLE public.receipts ADD COLUMN shared_at timestamptz;

-- Bills already being split keep their card. Only publishing or a re-parse moves updated_at.
UPDATE public.receipts r
   SET shared_at = r.updated_at
 WHERE r.updated_at > r.created_at + interval '1 second'
    OR EXISTS (SELECT 1 FROM public.receipt_item_claims c WHERE c.receipt_id = r.id);

CREATE OR REPLACE FUNCTION public.waves_publish_receipt_items(p_receipt_id uuid, p_items jsonb) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_group_id uuid;
BEGIN
  SELECT group_id INTO v_group_id FROM public.receipts WHERE id = p_receipt_id;
  IF v_group_id IS NULL THEN
    RAISE EXCEPTION 'NOT_FOUND: no such receipt' USING ERRCODE = 'no_data_found';
  END IF;
  IF NOT public.is_group_member(v_group_id) THEN
    RAISE EXCEPTION 'NOT_A_MEMBER: you are not in that group'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF jsonb_typeof(p_items) IS DISTINCT FROM 'array' OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'INVALID_ITEMS: a bill needs lines' USING ERRCODE = 'check_violation';
  END IF;

  IF EXISTS (SELECT 1 FROM public.receipt_item_claims WHERE receipt_id = p_receipt_id) THEN
    RAISE EXCEPTION 'ALREADY_CLAIMING: somebody has started claiming these lines'
      USING ERRCODE = 'check_violation';
  END IF;

  UPDATE public.receipts
     SET parsed = jsonb_set(COALESCE(parsed, '{}'::jsonb), '{items}', p_items, true),
         shared_at = COALESCE(shared_at, now()),
         updated_at = now()
   WHERE id = p_receipt_id;
END
$$;

REVOKE ALL ON FUNCTION public.waves_publish_receipt_items(uuid, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.waves_publish_receipt_items(uuid, jsonb) TO authenticated, service_role;

-- p_include_unshared is for the voice follow-up, which offers "split by item" from a bill that was scanned and never
-- shared. Dropped first: a second overload would make the one-argument call ambiguous.
DROP FUNCTION public.waves_open_receipts(uuid);

CREATE FUNCTION public.waves_open_receipts(p_group_id uuid, p_include_unshared boolean DEFAULT false)
    RETURNS TABLE(id uuid, created_at timestamp with time zone, parsed jsonb, claimed integer, items integer)
    LANGUAGE sql STABLE
    SET search_path TO 'public', 'pg_temp'
    AS $$
  SELECT
    r.id,
    r.created_at,
    r.parsed,
    (
      SELECT count(DISTINCT c.item_index)::int
      FROM public.receipt_item_claims c
      WHERE c.receipt_id = r.id AND c.released_at IS NULL
    ),
    COALESCE(jsonb_array_length(r.parsed -> 'items'), 0)
  FROM public.receipts r
  WHERE r.group_id = p_group_id
    AND r.parse_status IN ('parsed', 'needs_review')
    AND r.parsed IS NOT NULL
    AND (p_include_unshared OR r.shared_at IS NOT NULL)
    -- Once a version points at the receipt the bill has been split and the
    -- screen is history, not work in progress.
    AND NOT EXISTS (
      SELECT 1 FROM public.expense_versions v WHERE v.receipt_id = r.id
    )
  ORDER BY r.created_at DESC;
$$;

REVOKE ALL ON FUNCTION public.waves_open_receipts(uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.waves_open_receipts(uuid, boolean) TO authenticated, service_role;
