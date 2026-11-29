-- Entries had no amount cap and any date: an employee could file in 2015 or 2030 and so dodge a monthly period_limit
-- (the limit counts by the entry's own date). Amounts are capped; anyone but the owner may file at most 1 day ahead
-- and back-date at most 92 days (the owner keeps their books open, so can plan and catch up). On edit the date is
-- only re-checked when it changes, so old entries stay editable.
CREATE OR REPLACE FUNCTION public.waves_company_entry_bounds(p_amount numeric, p_day date, p_strict boolean)
RETURNS void LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
 IF p_amount IS NULL OR p_amount > 100000000000 THEN RAISE EXCEPTION 'INVALID_AMOUNT: too large' USING ERRCODE='check_violation'; END IF;
 IF p_strict AND (p_day IS NULL OR p_day > current_date+1) THEN RAISE EXCEPTION 'INVALID_DATE: not in the future' USING ERRCODE='check_violation'; END IF;
 IF p_strict AND p_day < current_date-coalesce((SELECT value FROM public.app_config WHERE key='company_entry_back_days'),92) THEN
  RAISE EXCEPTION 'INVALID_DATE: older than % days',coalesce((SELECT value FROM public.app_config WHERE key='company_entry_back_days'),92) USING ERRCODE='check_violation'; END IF;
END $$;
REVOKE ALL ON FUNCTION public.waves_company_entry_bounds(numeric,date,boolean) FROM PUBLIC, anon, authenticated;
-- The window is a setting (default 92 days) so a suite that needs old fixture dates can widen it without touching the rule.
INSERT INTO public.app_config(key,value,description) VALUES('company_entry_back_days',92,'How many days back a non-owner may date a company entry.') ON CONFLICT (key) DO NOTHING;

CREATE OR REPLACE FUNCTION public.waves_company_entry_create(p_group_id uuid, p_entry_id uuid, p_member_id uuid, p_entry_kind text, p_data jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE v_me uuid; v_admin boolean; r public.company_entries%ROWTYPE; d jsonb; v_currency character(3); funding uuid; project uuid; payload_hash text; v_paid boolean := false;
BEGIN
 v_me := public.waves_company_actor(p_group_id); v_admin := public.is_group_admin(p_group_id);
 PERFORM 1 FROM public.groups WHERE id=p_group_id FOR UPDATE;
 IF p_entry_kind NOT IN ('expense','allowance','advance','wages','reimbursement') THEN RAISE EXCEPTION 'INVALID_KIND'; END IF;
 IF jsonb_typeof(p_data) IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'INVALID_DATA' USING ERRCODE='check_violation'; END IF;
 IF p_data ? 'paidByCompany' THEN
  IF jsonb_typeof(p_data->'paidByCompany') IS DISTINCT FROM 'boolean' THEN RAISE EXCEPTION 'INVALID_DATA' USING ERRCODE='check_violation'; END IF;
  v_paid := (p_data->>'paidByCompany')::boolean;
 END IF;
 IF v_paid THEN
  -- Owners, or a manager (paid from their cash pool). Employees never record company-paid entries.
  IF p_member_id IS NOT NULL OR p_entry_kind<>'expense' OR p_data ? 'fundingManagerId' THEN RAISE EXCEPTION 'INVALID_DATA' USING ERRCODE='check_violation'; END IF;
  IF NOT v_admin AND NOT EXISTS(SELECT 1 FROM public.group_members WHERE id=v_me AND role::text='manager') THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 ELSIF p_member_id IS NULL THEN RAISE EXCEPTION 'INVALID_DATA' USING ERRCODE='check_violation';
 ELSIF NOT v_admin AND public.waves_company_team(p_group_id,p_member_id) THEN
  IF p_entry_kind NOT IN ('expense','allowance','advance','reimbursement') THEN RAISE EXCEPTION 'NOT_ALLOWED'; END IF;
 ELSIF NOT v_admin AND NOT public.waves_company_team(p_group_id,p_member_id) AND (p_member_id IS DISTINCT FROM v_me OR p_entry_kind NOT IN ('expense','allowance')) THEN
  RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege';
 END IF;
 funding:=CASE WHEN v_paid THEN CASE WHEN v_admin THEN NULL ELSE v_me END WHEN NOT v_admin AND p_entry_kind IN ('advance','reimbursement') THEN v_me ELSE (p_data->>'fundingManagerId')::uuid END;
 project:=(p_data->>'projectId')::uuid;
 payload_hash:=encode(sha256(convert_to(CASE WHEN v_paid THEN jsonb_build_array(p_group_id,'company_paid',p_entry_kind,p_data-'paidByCompany') ELSE jsonb_build_array(p_group_id,p_member_id,p_entry_kind,p_data-'paidByCompany') END::text,'UTF8')),'hex');
 -- Serialize same-id creates, including retries from different devices.
 PERFORM pg_advisory_xact_lock(hashtextextended(p_entry_id::text, 0));
 SELECT * INTO r FROM public.company_entries WHERE id = p_entry_id;
 IF FOUND THEN
  IF r.group_id = p_group_id AND public.waves_can_read_company_entry(r.id) THEN
   IF r.request_hash IS NOT DISTINCT FROM payload_hash THEN RETURN r.id; END IF;
   RAISE EXCEPTION 'IDEMPOTENCY_CONFLICT';
  END IF;
  RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE = 'insufficient_privilege';
 END IF;
 IF NOT v_paid AND NOT v_admin AND NOT public.waves_company_team(p_group_id,p_member_id) AND (p_member_id IS DISTINCT FROM v_me OR p_entry_kind NOT IN ('expense','allowance')) THEN
  RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE = 'insufficient_privilege';
 END IF;
 IF NOT v_paid AND NOT EXISTS (SELECT 1 FROM public.group_members WHERE id = p_member_id AND group_id = p_group_id AND left_at IS NULL) THEN
  RAISE EXCEPTION 'UNKNOWN_MEMBER' USING ERRCODE = 'insufficient_privilege';
 END IF;
 SELECT default_currency INTO v_currency FROM public.groups WHERE id = p_group_id FOR SHARE;
 PERFORM pg_advisory_xact_lock(hashtextextended(p_member_id::text,3));
 d := public.waves_company_entry_values_v3(p_entry_kind,p_member_id,p_data-ARRAY['projectId','fundingManagerId','paidByCompany']);
 PERFORM public.waves_company_entry_bounds((d->>'amount')::numeric,(d->>'occurredOn')::date,NOT v_admin);
 IF v_paid AND (d->>'calcMode'<>'typed' OR d->>'direction' IS NOT NULL OR (d->>'amount')::bigint<=0 OR d->>'distanceKm' IS NOT NULL) THEN RAISE EXCEPTION 'INVALID_DATA' USING ERRCODE='check_violation'; END IF;
 INSERT INTO public.company_entries(paid_by_company,id,group_id,member_id,entry_kind,category,amount,currency,calc_mode,days,rate_minor,occurred_on,direction,note,created_by,updated_by,vendor,gstin,invoice_no,gst_rate_bps,gst_amount_minor,distance_km,from_text,to_text,project_id,funding_manager_id,request_hash)
 VALUES(v_paid,p_entry_id,p_group_id,p_member_id,p_entry_kind,d->>'category',(d->>'amount')::bigint,v_currency,d->>'calcMode',(d->>'days')::numeric,(d->>'rateMinor')::bigint,(d->>'occurredOn')::date,d->>'direction',d->>'note',v_me,v_me,d->>'vendor',d->>'gstin',d->>'invoiceNo',(d->>'gstRateBps')::integer,(d->>'gstAmountMinor')::bigint,(d->>'distanceKm')::numeric,d->>'fromText',d->>'toText',project,funding,payload_hash);
 RETURN p_entry_id;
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
 PERFORM public.waves_company_entry_bounds((d->>'amount')::numeric,CASE WHEN (d->>'occurredOn')::date IS DISTINCT FROM r.occurred_on THEN (d->>'occurredOn')::date ELSE current_date END,NOT public.is_group_admin(r.group_id));
 UPDATE public.company_entries SET amount=(d->>'amount')::bigint, category=d->>'category',
  days=(d->>'days')::numeric, rate_minor=(d->>'rateMinor')::bigint, calc_mode=d->>'calcMode',
  occurred_on=(d->>'occurredOn')::date,note=d->>'note',direction=d->>'direction',
  vendor=d->>'vendor',gstin=d->>'gstin',invoice_no=d->>'invoiceNo',gst_rate_bps=(d->>'gstRateBps')::integer,gst_amount_minor=(d->>'gstAmountMinor')::bigint,distance_km=(d->>'distanceKm')::numeric,from_text=d->>'fromText',to_text=d->>'toText',
  version=version+1,updated_by=v_me,updated_at=now() WHERE id=p_entry_id;
END $function$;

REVOKE ALL ON FUNCTION public.waves_company_entry_create(uuid,uuid,uuid,text,jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.waves_company_entry_create(uuid,uuid,uuid,text,jsonb) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.waves_company_entry_update(uuid,jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.waves_company_entry_update(uuid,jsonb) TO authenticated, service_role;
