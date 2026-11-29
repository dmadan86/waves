-- A 'payment' above what the company owes the vendor (confirmed bills minus confirmed payments and advances) was accepted.
-- Paying ahead is what the 'advance' kind is for, so a payment may not exceed the balance owed; checked under a vendor row lock.
-- Voiding a bill afterwards is harmless: the balance is derived (bills minus payments and advances), so a payment that then
-- exceeds what is owed simply shows as the vendor holding an advance; no data is rewritten.
CREATE OR REPLACE FUNCTION public.waves_company_vendor_entry_create(p_group_id uuid, p_entry_id uuid, p_vendor_id uuid, p_kind text, p_data jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE me uuid; rl text; v public.company_vendors%ROWTYPE; r public.company_vendor_entries%ROWTYPE; h text; v_amount bigint; v_status text:='approved'; v_fund uuid;
 v_due date; v_method text; v_ref text;
BEGIN
 SELECT * INTO me,rl FROM public.waves_company_vendor_role(p_group_id);
 IF p_entry_id IS NULL OR p_kind NOT IN ('bill','advance','payment') OR jsonb_typeof(p_data) IS DISTINCT FROM 'object'
  OR EXISTS(SELECT 1 FROM jsonb_object_keys(p_data) k WHERE k NOT IN ('amount','occurredOn','note','dueOn','method','reference')) THEN RAISE EXCEPTION 'INVALID_DATA' USING ERRCODE='check_violation'; END IF;
 IF p_data->>'amount' !~ '^[0-9]{1,15}$' OR (p_data->>'amount')::bigint<=0 OR p_data->>'occurredOn' !~ '^\d{4}-\d{2}-\d{2}$'
  OR length(coalesce(p_data->>'note',''))>500 THEN RAISE EXCEPTION 'INVALID_DATA' USING ERRCODE='check_violation'; END IF;
 v_amount:=(p_data->>'amount')::bigint;
 v_due:=NULL; v_method:=nullif(p_data->>'method',''); v_ref:=nullif(btrim(coalesce(p_data->>'reference','')),'');
 IF nullif(p_data->>'dueOn','') IS NOT NULL THEN
  IF p_kind<>'bill' OR p_data->>'dueOn' !~ '^\d{4}-\d{2}-\d{2}$' THEN RAISE EXCEPTION 'INVALID_DATA' USING ERRCODE='check_violation'; END IF;
  v_due:=(p_data->>'dueOn')::date;
 END IF;
 IF (v_method IS NOT NULL OR v_ref IS NOT NULL) AND p_kind<>'payment' THEN RAISE EXCEPTION 'INVALID_DATA' USING ERRCODE='check_violation'; END IF;
 IF v_method IS NOT NULL AND v_method NOT IN ('upi','bank','cash','other') THEN RAISE EXCEPTION 'INVALID_DATA' USING ERRCODE='check_violation'; END IF;
 IF length(coalesce(v_ref,''))>64 THEN RAISE EXCEPTION 'INVALID_DATA' USING ERRCODE='check_violation'; END IF;
 h:=encode(sha256(convert_to(jsonb_build_array(p_group_id,p_vendor_id,p_kind,p_data)::text,'UTF8')),'hex');
 PERFORM pg_advisory_xact_lock(hashtextextended(p_entry_id::text,5));
 SELECT * INTO r FROM public.company_vendor_entries WHERE id=p_entry_id;
 IF FOUND THEN
  IF r.group_id=p_group_id AND public.waves_company_vendor_visible(r.group_id,r.vendor_id) THEN
   IF r.request_hash IS NOT DISTINCT FROM h THEN RETURN r.id; END IF;
   RAISE EXCEPTION 'IDEMPOTENCY_CONFLICT';
  END IF;
  RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege';
 END IF;
 SELECT * INTO v FROM public.company_vendors WHERE id=p_vendor_id AND group_id=p_group_id AND deleted_at IS NULL;
 IF NOT FOUND OR NOT public.waves_company_vendor_visible(p_group_id,p_vendor_id) THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 IF rl='vendor' THEN
  IF p_kind<>'bill' THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
  v_status:='pending';
 ELSIF rl NOT IN ('admin','manager') THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege';
 END IF;
 IF p_kind IN ('advance','payment') AND rl='manager' THEN v_fund:=me; END IF;
 IF p_kind='payment' THEN
  PERFORM 1 FROM public.company_vendors WHERE id=p_vendor_id FOR UPDATE;
  IF v_amount > coalesce((SELECT sum(CASE WHEN kind='bill' THEN amount ELSE -amount END) FROM public.company_vendor_entries WHERE vendor_id=p_vendor_id AND deleted_at IS NULL AND status='approved'),0) THEN
   RAISE EXCEPTION 'OVERPAYMENT: a payment cannot exceed what is owed; record the extra as an advance' USING ERRCODE='check_violation'; END IF;
 END IF;
 INSERT INTO public.company_vendor_entries(id,group_id,vendor_id,kind,amount,occurred_on,note,status,created_by,funding_manager_id,request_hash,due_on,method,reference)
 VALUES(p_entry_id,p_group_id,p_vendor_id,p_kind,v_amount,(p_data->>'occurredOn')::date,nullif(btrim(coalesce(p_data->>'note','')),''),v_status,me,v_fund,h,v_due,v_method,v_ref);
 RETURN p_entry_id;
END $function$;

REVOKE ALL ON FUNCTION public.waves_company_vendor_entry_create(uuid,uuid,uuid,text,jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.waves_company_vendor_entry_create(uuid,uuid,uuid,text,jsonb) TO authenticated, service_role;
