-- An unauthorised waves_company_work_helpers_set returned silently, so the app reported success for a change that was not saved.
CREATE OR REPLACE FUNCTION public.waves_company_work_helpers_set(p_group_id uuid, p_task_id uuid, p_helper_ids uuid[])
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE r public.company_work_tasks; h uuid;
BEGIN
 PERFORM public.waves_company_actor(p_group_id);
 IF p_helper_ids IS NULL OR cardinality(p_helper_ids)>5 OR array_position(p_helper_ids,NULL) IS NOT NULL
  OR cardinality(p_helper_ids)<>(SELECT count(DISTINCT x) FROM unnest(p_helper_ids) x) THEN RAISE EXCEPTION 'INVALID_DATA: helpers'; END IF;
 SELECT * INTO r FROM public.company_work_tasks WHERE id=p_task_id AND group_id=p_group_id AND deleted_at IS NULL FOR UPDATE;
 -- A task gone between the writer and this call must fail the mutation (the client retries), not report success unsaved.
 IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND: task' USING ERRCODE='no_data_found'; END IF;
 IF r.helper_ids IS NOT DISTINCT FROM p_helper_ids THEN RETURN; END IF;
 IF NOT (public.is_group_admin(p_group_id) OR public.waves_company_team(p_group_id,r.member_id)) THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 IF r.member_id=ANY(p_helper_ids) THEN RAISE EXCEPTION 'INVALID_DATA: the responsible person cannot also be a helper'; END IF;
 FOREACH h IN ARRAY p_helper_ids LOOP
  IF NOT EXISTS(SELECT 1 FROM public.group_members WHERE id=h AND group_id=p_group_id AND role::text='member' AND left_at IS NULL AND removed_at IS NULL AND merged_into_member_id IS NULL)
   THEN RAISE EXCEPTION 'INVALID_DATA: helper'; END IF;
  IF NOT (h=ANY(r.helper_ids)) AND NOT (public.is_group_admin(p_group_id) OR public.waves_company_team(p_group_id,h))
   THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 END LOOP;
 UPDATE public.company_work_tasks SET helper_ids=p_helper_ids,updated_at=now() WHERE id=r.id;
END $function$;

REVOKE ALL ON FUNCTION public.waves_company_work_helpers_set(uuid,uuid,uuid[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.waves_company_work_helpers_set(uuid,uuid,uuid[]) TO authenticated, service_role;
