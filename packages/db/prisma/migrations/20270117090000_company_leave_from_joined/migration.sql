-- Leave counts from the day the person joined (their employment start), not from when the type started
-- being tracked: accrual starts in the joining month, and a request may be back-dated to the joining date
-- (never before it). Owner/manager approval rules are unchanged. Replaces the 60-day look-back in leave_set.
CREATE OR REPLACE FUNCTION public.waves_company_leave_balance(p_group_id uuid,p_member_id uuid,p_type_id uuid,p_as_of date,p_exclude uuid DEFAULT NULL,p_extra_start date DEFAULT NULL,p_extra_days numeric DEFAULT 0) RETURNS numeric
 LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public','pg_temp' AS $$
DECLARE t public.company_leave_types; v_join date; v_first int; v_last int; fy int; ly int; y int;
 m_from int; m_to int; acc numeric; used numeric; closing numeric:=0; carried numeric:=0; v_out numeric:=0;
BEGIN
 SELECT * INTO t FROM public.company_leave_types WHERE id=p_type_id AND group_id=p_group_id;
 IF NOT FOUND THEN RETURN NULL; END IF;
 SELECT coalesce((SELECT joined_on FROM public.company_member_dates WHERE group_id=p_group_id AND member_id=p_member_id AND deleted_at IS NULL),
  (SELECT (created_at AT TIME ZONE 'UTC')::date FROM public.group_members WHERE id=p_member_id AND group_id=p_group_id)) INTO v_join;
 IF v_join IS NULL THEN RETURN NULL; END IF;
 v_first:=extract(year FROM v_join)::int*12+extract(month FROM v_join)::int-1+CASE WHEN extract(day FROM v_join)>15 THEN 1 ELSE 0 END;
 v_last:=extract(year FROM p_as_of)::int*12+extract(month FROM p_as_of)::int-1;
 fy:=v_first/12; ly:=greatest(fy,extract(year FROM p_as_of)::int);
 FOR y IN fy..ly LOOP
  m_from:=greatest(v_first,y*12); m_to:=least(v_last,y*12+11);
  acc:=CASE WHEN m_to>=m_from THEN t.accrual_days_per_month*(m_to-m_from+1) ELSE 0 END;
  IF t.annual_cap IS NOT NULL THEN acc:=least(acc,t.annual_cap); END IF;
  SELECT coalesce(sum(CASE WHEN half_day THEN 0.5 ELSE end_day-start_day+1 END),0) INTO used FROM public.company_leave
   WHERE group_id=p_group_id AND member_id=p_member_id AND leave_type_id=p_type_id AND status='approved' AND deleted_at IS NULL
   AND id IS DISTINCT FROM p_exclude
   AND extract(year FROM start_day)::int*12+extract(month FROM start_day)::int-1<=v_last
   AND greatest(fy,extract(year FROM start_day)::int)=y;
  IF p_extra_start IS NOT NULL AND extract(year FROM p_extra_start)::int*12+extract(month FROM p_extra_start)::int-1<=v_last AND greatest(fy,extract(year FROM p_extra_start)::int)=y THEN used:=used+p_extra_days; END IF;
  closing:=carried+acc-used; v_out:=closing;
  carried:=CASE WHEN NOT t.carry_forward THEN 0 WHEN closing>0 THEN least(closing,coalesce(t.carry_forward_cap,closing)) ELSE closing END;
 END LOOP;
 RETURN v_out;
END $$;

CREATE OR REPLACE FUNCTION public.waves_company_leave_set(p_group_id uuid, p_id uuid, p_member_id uuid, p_start date, p_end date, p_half boolean, p_kind text, p_reason text, p_leave_type_id uuid DEFAULT NULL::uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE v_me uuid; v_reason text:=nullif(btrim(coalesce(p_reason,'')),''); v_boss boolean; v_role text; v_kind text:=p_kind; v_status text; r public.company_leave; t public.company_leave_types; v_join date;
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
 IF p_start IS NULL OR p_end IS NULL OR p_end<p_start OR p_end-p_start>59 OR p_end>current_date+365 THEN RAISE EXCEPTION 'INVALID_DATA: day'; END IF;
 -- Leave may go back to the day the person joined (their employment start), never before it.
 SELECT coalesce((SELECT joined_on FROM public.company_member_dates WHERE group_id=p_group_id AND member_id=p_member_id AND deleted_at IS NULL),
  (SELECT (created_at AT TIME ZONE 'UTC')::date FROM public.group_members WHERE id=p_member_id AND group_id=p_group_id)) INTO v_join;
 IF v_join IS NULL OR p_start<v_join THEN RAISE EXCEPTION 'INVALID_DATA: before joining'; END IF;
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

REVOKE ALL ON FUNCTION
 public.waves_company_leave_balance(uuid,uuid,uuid,date,uuid,date,numeric),
 public.waves_company_leave_set(uuid,uuid,uuid,date,date,boolean,text,text,uuid)
 FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.waves_company_leave_balance(uuid,uuid,uuid,date,uuid,date,numeric) TO service_role;
GRANT EXECUTE ON FUNCTION public.waves_company_leave_set(uuid,uuid,uuid,date,date,boolean,text,text,uuid) TO authenticated,service_role;
