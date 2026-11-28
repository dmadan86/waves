-- NOT (admin OR (... t.manager_id = me ...)) is NULL for an unassigned employee, so a manager passed the check
-- and could end the employment of anyone without a manager. Coalesce the allow-test to false.
CREATE OR REPLACE FUNCTION public.waves_company_employment_set(p_group_id uuid, p_member_id uuid, p_employed boolean, p_ended_on date DEFAULT NULL::date, p_note text DEFAULT NULL::text, p_clear_employee_id boolean DEFAULT false, p_new_employee_id text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE me uuid; t public.group_members%ROWTYPE; v_note text:=nullif(btrim(coalesce(p_note,'')),''); v_day date:=coalesce(p_ended_on,current_date);
BEGIN
 me:=public.waves_company_actor(p_group_id);
 IF p_employed IS NULL THEN RAISE EXCEPTION 'INVALID_DATA'; END IF;
 PERFORM 1 FROM public.groups WHERE id=p_group_id FOR UPDATE;
 SELECT * INTO t FROM public.group_members WHERE id=p_member_id AND group_id=p_group_id AND merged_into_member_id IS NULL FOR UPDATE;
 IF NOT FOUND OR t.role::text NOT IN ('member','manager') THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 IF t.id=me THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 IF NOT coalesce(public.is_group_admin(p_group_id) OR (t.role::text='member' AND t.manager_id=me AND EXISTS(SELECT 1 FROM public.group_members WHERE id=me AND role::text='manager')),false) THEN
  RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 IF p_employed THEN
  IF t.left_at IS NULL AND t.removed_at IS NULL THEN RETURN; END IF;
  UPDATE public.group_members SET left_at=NULL,removed_at=NULL,removed_by=NULL,employment_ended_on=NULL,employment_note=NULL,updated_at=now(),
   employee_id=CASE WHEN p_clear_employee_id THEN NULL WHEN p_new_employee_id IS NOT NULL THEN btrim(p_new_employee_id) ELSE employee_id END,
   manager_id=CASE WHEN manager_id IS NOT NULL AND public.waves_company_manager_ok(p_group_id,manager_id) THEN manager_id END
   WHERE id=t.id;
  RETURN;
 END IF;
 IF t.left_at IS NOT NULL OR t.removed_at IS NOT NULL THEN RETURN; END IF;
 IF v_day>current_date OR v_day<current_date-3650 OR length(coalesce(v_note,''))>200 THEN RAISE EXCEPTION 'INVALID_DATA' USING ERRCODE='check_violation'; END IF;
 IF t.role::text='manager' THEN
  IF (public.waves_company_pool_balance(p_group_id,t.id)->>'balance')::numeric<>0 THEN RAISE EXCEPTION 'MANAGER_HAS_POOL'; END IF;
  UPDATE public.group_members SET manager_id=NULL,updated_at=now() WHERE group_id=p_group_id AND manager_id=t.id;
  UPDATE public.invites SET revoked_at=now() WHERE group_id=p_group_id AND company_manager_id=t.id AND revoked_at IS NULL;
 END IF;
 UPDATE public.group_members SET left_at=now(),removed_at=now(),removed_by=public.waves_current_profile_id(),employment_ended_on=v_day,employment_note=v_note,updated_at=now() WHERE id=t.id;
EXCEPTION WHEN unique_violation THEN RAISE EXCEPTION 'EMPLOYEE_ID_TAKEN' USING ERRCODE='check_violation';
END $function$;

REVOKE EXECUTE ON FUNCTION public.waves_company_employment_set(uuid, uuid, boolean, date, text, boolean, text) FROM anon, PUBLIC;
GRANT EXECUTE ON FUNCTION public.waves_company_employment_set(uuid, uuid, boolean, date, text, boolean, text) TO authenticated, service_role;
