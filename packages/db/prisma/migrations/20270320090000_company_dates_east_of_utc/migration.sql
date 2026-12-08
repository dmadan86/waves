-- "Today" on a phone east of UTC is already tomorrow in the database (current_date is UTC). Ending someone's
-- employment on today's date (the form's default) or setting a joining date of today was refused as a future
-- date for the first hours of every local day: 5h30 in India, up to 13 hours in New Zealand. Allow one day ahead,
-- the same tolerance attendance and company entries already use. Bodies are otherwise unchanged
-- (employment_set from 20270302000100_company_leaving_and_undo, dates_set from 20261208090000_company_leave_policies);
-- CREATE OR REPLACE keeps their grants.

CREATE OR REPLACE FUNCTION public.waves_company_employment_set(p_group_id uuid, p_member_id uuid, p_employed boolean, p_ended_on date DEFAULT NULL::date, p_note text DEFAULT NULL::text, p_clear_employee_id boolean DEFAULT false, p_new_employee_id text DEFAULT NULL::text, p_reason text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE me uuid; t public.group_members%ROWTYPE; v_note text:=nullif(btrim(coalesce(p_note,'')),''); v_day date:=coalesce(p_ended_on,current_date); v_reason text:=nullif(btrim(coalesce(p_reason,'')),'');
BEGIN
 me:=public.waves_company_actor(p_group_id);
 IF p_employed IS NULL THEN RAISE EXCEPTION 'INVALID_DATA'; END IF;
 IF v_reason IS NOT NULL AND v_reason NOT IN ('resigned','job_over','removed','absconded','deceased','other') THEN RAISE EXCEPTION 'INVALID_DATA' USING ERRCODE='check_violation'; END IF;
 PERFORM 1 FROM public.groups WHERE id=p_group_id FOR UPDATE;
 SELECT * INTO t FROM public.group_members WHERE id=p_member_id AND group_id=p_group_id AND merged_into_member_id IS NULL FOR UPDATE;
 IF NOT FOUND OR t.role::text NOT IN ('member','manager') THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 IF t.id=me THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 IF NOT coalesce(public.is_group_admin(p_group_id) OR (t.role::text='member' AND t.manager_id=me AND EXISTS(SELECT 1 FROM public.group_members WHERE id=me AND role::text='manager')),false) THEN
  RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 IF p_employed THEN
  IF t.left_at IS NULL AND t.removed_at IS NULL THEN RETURN; END IF;
  UPDATE public.group_members SET left_at=NULL,removed_at=NULL,removed_by=NULL,employment_ended_on=NULL,employment_note=NULL,employment_reason=NULL,updated_at=now(),
   employee_id=CASE WHEN p_clear_employee_id THEN NULL WHEN p_new_employee_id IS NOT NULL THEN btrim(p_new_employee_id) ELSE employee_id END,
   manager_id=CASE WHEN manager_id IS NOT NULL AND public.waves_company_manager_ok(p_group_id,manager_id) THEN manager_id END
   WHERE id=t.id;
  RETURN;
 END IF;
 IF t.left_at IS NOT NULL OR t.removed_at IS NOT NULL THEN RETURN; END IF;
 IF v_day>current_date+1 OR v_day<current_date-3650 OR length(coalesce(v_note,''))>200 THEN RAISE EXCEPTION 'INVALID_DATA' USING ERRCODE='check_violation'; END IF;
 IF t.role::text='manager' THEN
  IF (public.waves_company_pool_balance(p_group_id,t.id)->>'balance')::numeric<>0 THEN RAISE EXCEPTION 'MANAGER_HAS_POOL'; END IF;
  UPDATE public.group_members SET manager_id=NULL,updated_at=now() WHERE group_id=p_group_id AND manager_id=t.id;
  UPDATE public.invites SET revoked_at=now() WHERE group_id=p_group_id AND company_manager_id=t.id AND revoked_at IS NULL;
 END IF;
 UPDATE public.group_members SET left_at=now(),removed_at=now(),removed_by=public.waves_current_profile_id(),employment_ended_on=v_day,employment_note=v_note,employment_reason=v_reason,updated_at=now() WHERE id=t.id;
 -- Nothing stays open for someone who has left: a pending leave request is declined and they stop being a task helper.
 UPDATE public.company_leave SET status='rejected',decided_by=me,decision_note='Employment ended',updated_at=now() WHERE group_id=p_group_id AND member_id=t.id AND status='pending' AND deleted_at IS NULL;
 UPDATE public.company_work_tasks SET helper_ids=array_remove(helper_ids,t.id),updated_at=now() WHERE group_id=p_group_id AND t.id=ANY(helper_ids);
EXCEPTION WHEN unique_violation THEN RAISE EXCEPTION 'EMPLOYEE_ID_TAKEN' USING ERRCODE='check_violation';
END $function$;

CREATE OR REPLACE FUNCTION public.waves_company_dates_set(p_group_id uuid,p_member_id uuid,p_birth_day int,p_birth_month int,p_joined_on date,p_show boolean) RETURNS void
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','pg_temp' AS $$
DECLARE v_me uuid; r public.company_member_dates; v_show boolean; v_joined date:=p_joined_on; v_added date;
BEGIN
 v_me:=public.waves_company_actor(p_group_id);
 IF p_member_id IS DISTINCT FROM v_me AND NOT (public.is_group_admin(p_group_id) OR public.waves_company_team(p_group_id,p_member_id)) THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.group_members WHERE id=p_member_id AND group_id=p_group_id AND left_at IS NULL AND removed_at IS NULL AND merged_into_member_id IS NULL) THEN RAISE EXCEPTION 'UNKNOWN_MEMBER' USING ERRCODE='insufficient_privilege'; END IF;
 IF (p_birth_day IS NULL)<>(p_birth_month IS NULL) THEN RAISE EXCEPTION 'INVALID_DATA: birthday'; END IF;
 IF p_birth_day IS NOT NULL THEN
  IF p_birth_month NOT BETWEEN 1 AND 12 OR p_birth_day NOT BETWEEN 1 AND 31 THEN RAISE EXCEPTION 'INVALID_DATA: birthday'; END IF;
  BEGIN PERFORM make_date(2000,p_birth_month,p_birth_day); EXCEPTION WHEN OTHERS THEN RAISE EXCEPTION 'INVALID_DATA: birthday'; END; -- 2000 is a leap year: 29 Feb is allowed
 END IF;
 IF p_joined_on IS NOT NULL AND (p_joined_on>current_date+1 OR p_joined_on<DATE '1980-01-01') THEN RAISE EXCEPTION 'INVALID_DATA: joined'; END IF;
 -- Leave accrues from the joining date. A person editing their OWN date cannot reach back before the day they
 -- were added (that would grant themselves leave); the owner and their manager can set any date. Clamped, not refused.
 IF p_member_id=v_me AND NOT (public.is_group_admin(p_group_id) OR public.waves_company_team(p_group_id,p_member_id)) AND v_joined IS NOT NULL
  AND v_joined IS DISTINCT FROM (SELECT joined_on FROM public.company_member_dates WHERE group_id=p_group_id AND member_id=p_member_id AND deleted_at IS NULL) THEN -- an unchanged, owner-set date stays
  SELECT (created_at AT TIME ZONE 'UTC')::date INTO v_added FROM public.group_members WHERE id=p_member_id;
  v_joined:=greatest(v_joined,v_added);
 END IF;
 SELECT * INTO r FROM public.company_member_dates WHERE group_id=p_group_id AND member_id=p_member_id FOR UPDATE;
 v_show:=CASE WHEN p_member_id=v_me THEN coalesce(p_show,false) ELSE coalesce(r.show_birthday AND r.deleted_at IS NULL,false) END;
 IF p_birth_day IS NULL AND p_joined_on IS NULL THEN
  IF FOUND THEN UPDATE public.company_member_dates SET birth_day=NULL,birth_month=NULL,joined_on=NULL,show_birthday=v_show,deleted_at=now(),updated_at=now() WHERE id=r.id; END IF;
  RETURN;
 END IF;
 IF FOUND THEN
  UPDATE public.company_member_dates SET birth_day=p_birth_day,birth_month=p_birth_month,joined_on=v_joined,show_birthday=v_show,deleted_at=NULL,updated_at=now() WHERE id=r.id;
 ELSE
  INSERT INTO public.company_member_dates(group_id,member_id,birth_day,birth_month,joined_on,show_birthday) VALUES(p_group_id,p_member_id,p_birth_day,p_birth_month,v_joined,v_show);
 END IF;
END $$;

REVOKE ALL ON FUNCTION public.waves_company_employment_set(uuid,uuid,boolean,date,text,boolean,text,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.waves_company_employment_set(uuid,uuid,boolean,date,text,boolean,text,text) TO authenticated,service_role;
REVOKE ALL ON FUNCTION public.waves_company_dates_set(uuid,uuid,int,int,date,boolean) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.waves_company_dates_set(uuid,uuid,int,int,date,boolean) TO authenticated,service_role;
