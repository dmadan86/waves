-- A vendor login is not an employee and cannot file leave. A request with no leave type used to skip the balance check;
-- it now maps to the active type of the same kind, or is refused when the company has leave types but none fits.
CREATE OR REPLACE FUNCTION public.waves_company_leave_set(p_group_id uuid, p_id uuid, p_member_id uuid, p_start date, p_end date, p_half boolean, p_kind text, p_reason text, p_leave_type_id uuid DEFAULT NULL::uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE v_me uuid; v_reason text:=nullif(btrim(coalesce(p_reason,'')),''); v_boss boolean; v_role text; v_kind text:=p_kind; v_status text; r public.company_leave; t public.company_leave_types;
BEGIN
 v_me:=public.waves_company_actor(p_group_id);
 v_boss:=public.is_group_admin(p_group_id) OR public.waves_company_team(p_group_id,p_member_id);
 IF (SELECT role::text FROM public.group_members WHERE id=v_me)='vendor' THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 IF p_member_id IS DISTINCT FROM v_me AND NOT v_boss THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 SELECT * INTO r FROM public.company_leave WHERE id=p_id FOR UPDATE;
 IF FOUND THEN
  IF r.group_id=p_group_id AND r.created_by=v_me AND r.member_id=p_member_id THEN RETURN; END IF; -- a retried request
  RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege';
 END IF;
 IF p_leave_type_id IS NOT NULL THEN
  SELECT * INTO t FROM public.company_leave_types WHERE id=p_leave_type_id AND group_id=p_group_id AND deleted_at IS NULL AND active;
  IF NOT FOUND THEN RAISE EXCEPTION 'INVALID_DATA: leave type'; END IF;
  v_kind:=t.kind;
 END IF;
 IF v_kind IS NULL OR v_kind NOT IN ('casual','sick','other') THEN RAISE EXCEPTION 'INVALID_DATA: kind'; END IF;
 -- No type named: use the active type of the same kind so the balance still applies; refuse if the company has types but none fits.
 IF p_leave_type_id IS NULL THEN
  SELECT id INTO p_leave_type_id FROM public.company_leave_types WHERE group_id=p_group_id AND deleted_at IS NULL AND active AND kind=v_kind ORDER BY created_at,id LIMIT 1;
  IF p_leave_type_id IS NULL AND EXISTS(SELECT 1 FROM public.company_leave_types WHERE group_id=p_group_id AND deleted_at IS NULL) THEN RAISE EXCEPTION 'INVALID_DATA: leave type'; END IF;
 END IF;
 IF length(coalesce(v_reason,''))>200 THEN RAISE EXCEPTION 'INVALID_DATA: reason'; END IF;
 IF p_start IS NULL OR p_end IS NULL OR p_end<p_start OR p_end-p_start>59 OR p_start<current_date-60 OR p_end>current_date+365 THEN RAISE EXCEPTION 'INVALID_DATA: day'; END IF;
 IF coalesce(p_half,false) AND p_start<>p_end THEN RAISE EXCEPTION 'INVALID_DATA: half day'; END IF;
 SELECT role::text INTO v_role FROM public.group_members WHERE id=p_member_id AND group_id=p_group_id AND left_at IS NULL AND removed_at IS NULL AND merged_into_member_id IS NULL;
 IF v_role IS NULL OR (v_role='admin' AND p_member_id<>v_me) THEN RAISE EXCEPTION 'UNKNOWN_MEMBER' USING ERRCODE='insufficient_privilege'; END IF;
 IF EXISTS(SELECT 1 FROM public.company_leave WHERE group_id=p_group_id AND member_id=p_member_id AND deleted_at IS NULL AND status IN ('pending','approved') AND start_day<=p_end AND end_day>=p_start) THEN RAISE EXCEPTION 'INVALID_DATA: overlap'; END IF;
 v_status:=CASE WHEN p_member_id=v_me AND v_role<>'admin' THEN 'pending' ELSE 'approved' END;
 IF v_status='approved' THEN
  PERFORM 1 FROM public.group_members WHERE id=p_member_id FOR UPDATE; -- serialise balance checks per person
  PERFORM public.waves_company_leave_check(p_group_id,p_member_id,p_leave_type_id,p_start,p_end,coalesce(p_half,false),NULL);
 END IF;
 INSERT INTO public.company_leave(id,group_id,member_id,start_day,end_day,half_day,kind,reason,status,decided_by,created_by,leave_type_id)
 VALUES(p_id,p_group_id,p_member_id,p_start,p_end,coalesce(p_half,false),v_kind,v_reason,v_status,
  CASE WHEN v_status='pending' THEN NULL ELSE v_me END,v_me,p_leave_type_id);
END $function$;

REVOKE ALL ON FUNCTION public.waves_company_leave_set(uuid,uuid,uuid,date,date,boolean,text,text,uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.waves_company_leave_set(uuid,uuid,uuid,date,date,boolean,text,text,uuid) TO authenticated, service_role;
