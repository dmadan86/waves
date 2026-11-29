-- A team manager could void or edit a 'wages' entry the owner recorded. Wages entries are changed only by the owner or the person who recorded them.
CREATE OR REPLACE FUNCTION public.waves_company_entry_void(p_entry_id uuid, p_reason text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE r public.company_entries%ROWTYPE; v_me uuid;
BEGIN
 r:=public.waves_company_entry_lock(p_entry_id);
 v_me := public.waves_company_actor(r.group_id);
 PERFORM 1 FROM public.groups WHERE id=r.group_id FOR UPDATE;
 IF r.entry_kind IN ('allocation','pool_return','pool_adjustment','pool_request','wage_payment') THEN RAISE EXCEPTION 'ENTRY_FROZEN'; END IF;
 IF r.entry_kind='wages' AND NOT public.is_group_admin(r.group_id) AND r.created_by IS DISTINCT FROM v_me THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 IF r.entry_kind='advance' AND EXISTS(SELECT 1 FROM public.company_entries w WHERE w.group_id=r.group_id AND w.member_id=r.member_id AND w.entry_kind='wage_payment' AND w.deleted_at IS NULL AND w.recovery_minor>0 AND w.reimbursement_id IS NULL AND w.period_end>=r.occurred_on) THEN RAISE EXCEPTION 'ENTRY_FROZEN: advance already recovered through wages'; END IF;
 IF r.id IS NULL OR (CASE WHEN r.paid_by_company THEN NOT public.waves_company_paid_visible(r.group_id,r.created_by) ELSE (NOT public.is_group_admin(r.group_id) AND NOT public.waves_company_team(r.group_id,r.member_id) AND
  (r.member_id <> v_me OR r.created_by <> v_me OR r.entry_kind NOT IN ('expense','allowance'))) END) THEN
  RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE = 'insufficient_privilege';
 END IF;
 IF r.reimbursement_id IS NOT NULL OR r.reimbursement_details IS NOT NULL THEN RAISE EXCEPTION 'ENTRY_REIMBURSED: covered entries are frozen' USING ERRCODE='check_violation'; END IF;
 IF r.deleted_at IS NOT NULL THEN RETURN; END IF;
 UPDATE public.company_entries SET deleted_at=now(),void_reason=p_reason,version=version+1,updated_by=v_me,updated_at=now() WHERE id=p_entry_id;
END $function$;

CREATE OR REPLACE FUNCTION public.waves_company_entry_update(p_entry_id uuid, p_patch jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE r public.company_entries%ROWTYPE; v_me uuid; d jsonb;
BEGIN
 r:=public.waves_company_entry_lock(p_entry_id);
 v_me := public.waves_company_actor(r.group_id);
 PERFORM 1 FROM public.groups WHERE id=r.group_id FOR UPDATE;
 IF r.entry_kind IN ('allocation','pool_return','pool_adjustment','pool_request','wage_payment') THEN RAISE EXCEPTION 'ENTRY_FROZEN'; END IF;
 IF r.entry_kind='wages' AND NOT public.is_group_admin(r.group_id) AND r.created_by IS DISTINCT FROM v_me THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 IF r.entry_kind='advance' AND EXISTS(SELECT 1 FROM public.company_entries w WHERE w.group_id=r.group_id AND w.member_id=r.member_id AND w.entry_kind='wage_payment' AND w.deleted_at IS NULL AND w.recovery_minor>0 AND w.reimbursement_id IS NULL AND w.period_end>=r.occurred_on) THEN RAISE EXCEPTION 'ENTRY_FROZEN: advance already recovered through wages'; END IF;
 IF r.id IS NULL OR r.deleted_at IS NOT NULL OR (CASE WHEN r.paid_by_company THEN NOT public.waves_company_paid_visible(r.group_id,r.created_by) ELSE (NOT public.is_group_admin(r.group_id) AND NOT public.waves_company_team(r.group_id,r.member_id) AND
  (r.member_id <> v_me OR r.created_by <> v_me OR r.entry_kind NOT IN ('expense','allowance'))) END) THEN
  RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE = 'insufficient_privilege';
 END IF;
 IF r.reimbursement_id IS NOT NULL OR r.reimbursement_details IS NOT NULL THEN RAISE EXCEPTION 'ENTRY_REIMBURSED: covered entries are frozen' USING ERRCODE='check_violation'; END IF;
 IF p_patch ? 'fundingManagerId' THEN RAISE EXCEPTION 'FUNDING_IMMUTABLE'; END IF;
 IF p_patch ? 'projectId' THEN UPDATE public.company_entries SET project_id=(p_patch->>'projectId')::uuid WHERE id=p_entry_id; END IF;
 p_patch:=p_patch-'projectId';
 IF jsonb_typeof(p_patch) IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'INVALID_DATA' USING ERRCODE = 'check_violation'; END IF;
 PERFORM set_config('waves.existing_rate', coalesce(r.rate_minor::text,''), true);
 d := public.waves_company_entry_values_v3(r.entry_kind,r.member_id,jsonb_build_object(
  'amount',r.amount::text,'category',r.category,'days',r.days::text,'rateMinor',r.rate_minor::text,'calcMode',r.calc_mode,
  'occurredOn',r.occurred_on,'note',r.note,'direction',r.direction,'vendor',r.vendor,'gstin',r.gstin,'invoiceNo',r.invoice_no,'gstRateBps',r.gst_rate_bps,'gstAmountMinor',r.gst_amount_minor::text,'distanceKm',r.distance_km::text,'fromText',r.from_text,'toText',r.to_text) || p_patch);
 PERFORM set_config('waves.existing_rate','', true);
 UPDATE public.company_entries SET amount=(d->>'amount')::bigint, category=d->>'category',
  days=(d->>'days')::numeric, rate_minor=(d->>'rateMinor')::bigint, calc_mode=d->>'calcMode',
  occurred_on=(d->>'occurredOn')::date,note=d->>'note',direction=d->>'direction',
  vendor=d->>'vendor',gstin=d->>'gstin',invoice_no=d->>'invoiceNo',gst_rate_bps=(d->>'gstRateBps')::integer,gst_amount_minor=(d->>'gstAmountMinor')::bigint,distance_km=(d->>'distanceKm')::numeric,from_text=d->>'fromText',to_text=d->>'toText',
  version=version+1,updated_by=v_me,updated_at=now() WHERE id=p_entry_id;
END $function$;


REVOKE ALL ON FUNCTION public.waves_company_entry_void(uuid,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.waves_company_entry_void(uuid,text) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.waves_company_entry_update(uuid,jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.waves_company_entry_update(uuid,jsonb) TO authenticated, service_role;
