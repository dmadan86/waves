-- Verified company bug fixes (company-uc tests): C0103 join claims the owner-typed placeholder in a company, C0781 vendor
-- entries get the entry date window, C0897 an owner can be a task assignee, C0573b archive-only project update,
-- C1196 account deletion unlinks a vendor login.

-- C0103: the placeholder check no longer refuses company groups (the join decides who may take what).
DROP FUNCTION public.waves_placeholder_is_contact_of(uuid, uuid);
CREATE FUNCTION public.waves_placeholder_is_contact_of(p_member_id uuid, p_profile_id uuid, p_invite_id uuid DEFAULT NULL) RETURNS boolean
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_hit boolean := false;
BEGIN
  IF to_regclass('auth.users') IS NULL OR p_member_id IS NULL OR p_profile_id IS NULL THEN
    RETURN false;
  END IF;
  SELECT true INTO v_hit
    FROM public.group_members gm
    JOIN auth.users u ON u.id = p_profile_id
    JOIN public.profiles p ON p.id = p_profile_id
   WHERE gm.id = p_member_id
     AND gm.profile_id IS NULL
     AND gm.left_at IS NULL
     AND gm.merged_into_member_id IS NULL
     -- Company: only through a staff invite (never a vendor's), and a manager's invite only takes that manager's people.
     AND (NOT public.waves_is_company(gm.group_id) OR EXISTS (
          SELECT 1 FROM public.invites i WHERE i.id = p_invite_id AND i.company_vendor_id IS NULL
             AND (i.company_manager_id IS NULL OR i.company_manager_id IS NOT DISTINCT FROM gm.manager_id)))
     AND (
       (gm.invite_email IS NOT NULL
        AND (to_jsonb(u) ->> 'email_confirmed_at') IS NOT NULL
        AND lower(to_jsonb(u) ->> 'email') = lower(gm.invite_email)
        AND p.discoverable_by_email)
       OR (gm.invite_phone IS NOT NULL
        AND (to_jsonb(u) ->> 'phone_confirmed_at') IS NOT NULL
        AND p.discoverable_by_phone
        AND regexp_replace(coalesce(to_jsonb(u) ->> 'phone', ''), '[^0-9]', '', 'g')
            = regexp_replace(gm.invite_phone, '[^0-9]', '', 'g'))
     );
  RETURN coalesce(v_hit, false);
END
$$;

CREATE OR REPLACE FUNCTION public.waves_join_via_invite_base(p_invite_id uuid, p_profile_id uuid) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_group_id   uuid;
  v_created_at timestamptz;
  v_inviter    uuid;
  v_member_id  uuid;
  v_left_at    timestamptz;
  v_removed_at timestamptz;
  v_company    boolean;
  v_claimed    boolean := false;
  v_match      uuid;
  v_matches    integer := 0;
  v_lookalike  uuid;
  v_recipient  record;
BEGIN
  IF p_profile_id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'NOT_AUTHENTICATED');
  END IF;

  IF public.waves_is_guest(p_profile_id) THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'ACCOUNT_REQUIRED');
  END IF;

  SELECT group_id, created_at, created_by INTO v_group_id, v_created_at, v_inviter
    FROM public.invites WHERE id = p_invite_id;
  IF v_group_id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'INVITE_INVALID');
  END IF;

  v_company := public.waves_is_company(v_group_id);

  IF v_company THEN
    PERFORM 1 FROM public.groups WHERE id=v_group_id AND deleted_at IS NULL FOR UPDATE;
    IF NOT FOUND OR NOT EXISTS(SELECT 1 FROM public.invites i JOIN public.group_members issuer ON issuer.profile_id=i.created_by AND issuer.group_id=i.group_id
      WHERE i.id=p_invite_id AND issuer.left_at IS NULL AND issuer.removed_at IS NULL AND issuer.role::text IN ('admin','manager')
      AND (i.company_manager_id IS NULL OR EXISTS(SELECT 1 FROM public.group_members m WHERE m.id=i.company_manager_id AND m.role::text='manager' AND m.left_at IS NULL AND m.removed_at IS NULL))) THEN RETURN jsonb_build_object('ok',false,'reason','INVITE_INVALID'); END IF;
  END IF;
  SELECT id, left_at, removed_at INTO v_member_id, v_left_at, v_removed_at
    FROM public.group_members
   WHERE group_id = v_group_id AND profile_id = p_profile_id
   FOR UPDATE;

  IF v_member_id IS NOT NULL AND v_left_at IS NULL THEN
    RETURN jsonb_build_object('ok', true, 'member_id', v_member_id, 'group_id', v_group_id, 'already_member', true);
  END IF;

  IF v_removed_at IS NOT NULL AND v_created_at <= v_removed_at THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'REMOVED');
  END IF;

  IF v_left_at IS NOT NULL AND v_removed_at IS NULL AND v_created_at <= v_left_at THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'LEFT');
  END IF;

  IF public.waves_consume_invite(p_invite_id) IS NOT TRUE THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'INVITE_INVALID');
  END IF;

  -- NEW (1): a placeholder added with this person's own verified address.
  -- Only for somebody with no row here yet (a returning member keeps theirs),
  -- and only when exactly one placeholder matches.
  -- Company groups too (an owner types the employee's number); the helper applies the invite rules.
  IF v_member_id IS NULL THEN
    SELECT count(*)::int, (array_agg(gm.id))[1] INTO v_matches, v_match
      FROM public.group_members gm
     WHERE gm.group_id = v_group_id
       AND public.waves_placeholder_is_contact_of(gm.id, p_profile_id, p_invite_id);
    IF v_matches = 1 AND public.waves_take_own_placeholder(v_match, p_profile_id) THEN
      v_member_id := v_match;
      v_claimed := true;
    END IF;
  END IF;

  IF v_claimed THEN
    NULL;
  ELSIF v_member_id IS NOT NULL THEN
    UPDATE public.group_members
       SET left_at = NULL, removed_at = NULL, removed_by = NULL,
           role = 'member', joined_via = 'invite_link', manager_id=(SELECT company_manager_id FROM public.invites WHERE id=p_invite_id)
     WHERE id = v_member_id;
  ELSE
    INSERT INTO public.group_members (group_id, profile_id, joined_via,manager_id)
    VALUES (v_group_id, p_profile_id, 'invite_link',(SELECT company_manager_id FROM public.invites WHERE id=p_invite_id))
    RETURNING id INTO v_member_id;
  END IF;

  IF v_inviter IS NOT NULL THEN
    BEGIN
      PERFORM public.waves_referral_register(p_profile_id, v_inviter, 'group_invite');
      PERFORM public.waves_referral_try_qualify(p_profile_id);
    EXCEPTION WHEN OTHERS THEN
      RAISE WARNING 'group-invite referral failed for %: %', p_profile_id, SQLERRM;
    END;
  END IF;

  -- NEW (2): tell the others.
  PERFORM public.waves_notify_member_joined(v_group_id, v_member_id, p_profile_id, v_claimed);

  RETURN jsonb_build_object('ok', true, 'member_id', v_member_id, 'group_id', v_group_id,
                            'claimed', v_claimed);
END
$$;
REVOKE ALL ON FUNCTION public.waves_join_via_invite_base(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.waves_join_via_invite_base(uuid, uuid) TO service_role;
REVOKE ALL ON FUNCTION public.waves_placeholder_is_contact_of(uuid, uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.waves_placeholder_is_contact_of(uuid, uuid, uuid) TO service_role;

-- C0781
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
 PERFORM public.waves_company_entry_bounds(0,(p_data->>'occurredOn')::date,rl<>'admin'); -- same date window as other entries (amount 0: vendor ledgers keep their own, larger, cap)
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

-- C0897
CREATE OR REPLACE FUNCTION public.waves_company_work_set(p_group_id uuid,p_task_id uuid,p_member_id uuid,p_day date,p_title text,p_project_id uuid,p_status text,p_blocked_reason text,p_note text,p_due_time time,p_client_id uuid) RETURNS void
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','pg_temp' AS $$
DECLARE v_me uuid; r public.company_work_tasks; v_boss boolean;
 v_title text:=btrim(coalesce(p_title,'')); v_reason text:=nullif(btrim(coalesce(p_blocked_reason,'')),''); v_note text:=nullif(btrim(coalesce(p_note,'')),'');
 v_roles text[]:=ARRAY['member','manager','admin']; -- an owner can be given a task (the permission checks below still decide who may assign)
BEGIN
 v_me:=public.waves_company_actor(p_group_id);
 IF p_status IS NULL OR p_status NOT IN ('todo','doing','done','blocked') THEN RAISE EXCEPTION 'INVALID_DATA: status'; END IF;
 IF p_status='blocked' AND v_reason IS NULL THEN RAISE EXCEPTION 'INVALID_DATA: blocked reason'; END IF;
 IF p_status<>'blocked' THEN v_reason:=NULL; END IF;
 IF length(coalesce(v_reason,''))>120 OR length(coalesce(v_note,''))>200 THEN RAISE EXCEPTION 'INVALID_DATA: text too long'; END IF;
 SELECT * INTO r FROM public.company_work_tasks WHERE id=p_task_id AND group_id=p_group_id AND deleted_at IS NULL FOR UPDATE;
 IF FOUND THEN
  v_boss:=public.is_group_admin(p_group_id) OR public.waves_company_team(p_group_id,r.member_id)
   OR (r.member_id=v_me AND r.created_by=v_me); -- a task the caller made for themself is theirs to edit
  IF NOT v_boss AND r.member_id IS DISTINCT FROM v_me AND NOT (v_me = ANY(r.helper_ids)) THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
  IF v_boss THEN
   IF v_title='' OR length(v_title)>200 THEN RAISE EXCEPTION 'INVALID_DATA: title'; END IF;
   IF p_project_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.company_projects WHERE id=p_project_id AND group_id=p_group_id AND deleted_at IS NULL) THEN RAISE EXCEPTION 'INVALID_DATA: site'; END IF;
   IF p_day IS NULL OR p_day>current_date+730 OR p_day<current_date-400 THEN RAISE EXCEPTION 'INVALID_DATA: day'; END IF;
   IF p_client_id IS NOT NULL AND (p_client_id IS DISTINCT FROM r.client_id) AND NOT EXISTS(SELECT 1 FROM public.company_clients WHERE id=p_client_id AND group_id=p_group_id AND deleted_at IS NULL AND public.waves_company_client_visible(p_group_id,id)) THEN RAISE EXCEPTION 'INVALID_DATA: client'; END IF;
   -- Handing a task to someone else: the editor must manage the new assignee too, who must be a live employee.
   IF p_member_id IS DISTINCT FROM r.member_id AND (NOT (public.is_group_admin(p_group_id) OR public.waves_company_team(p_group_id,p_member_id) OR p_member_id=v_me)
    OR NOT EXISTS(SELECT 1 FROM public.group_members WHERE id=p_member_id AND group_id=p_group_id AND role::text=ANY(v_roles) AND left_at IS NULL AND removed_at IS NULL AND merged_into_member_id IS NULL)) THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
   UPDATE public.company_work_tasks SET member_id=p_member_id,title=v_title,project_id=p_project_id,due_time=p_due_time,day=p_day,status=p_status,blocked_reason=v_reason,note=v_note,client_id=p_client_id,updated_at=now() WHERE id=r.id;
  ELSE
   UPDATE public.company_work_tasks SET status=p_status,blocked_reason=v_reason,note=v_note,updated_at=now() WHERE id=r.id;
  END IF;
  RETURN;
 END IF;
 IF EXISTS(SELECT 1 FROM public.company_work_tasks WHERE id=p_task_id) THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 IF NOT public.is_group_admin(p_group_id) AND NOT public.waves_company_team(p_group_id,p_member_id) AND p_member_id IS DISTINCT FROM v_me THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 IF v_title='' OR length(v_title)>200 THEN RAISE EXCEPTION 'INVALID_DATA: title'; END IF;
 IF p_day IS NULL OR p_day>current_date+730 OR p_day<current_date-400 THEN RAISE EXCEPTION 'INVALID_DATA: day'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.group_members WHERE id=p_member_id AND group_id=p_group_id AND role::text=ANY(v_roles) AND left_at IS NULL AND removed_at IS NULL AND merged_into_member_id IS NULL) THEN RAISE EXCEPTION 'UNKNOWN_MEMBER' USING ERRCODE='insufficient_privilege'; END IF;
 IF p_project_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.company_projects WHERE id=p_project_id AND group_id=p_group_id AND deleted_at IS NULL) THEN RAISE EXCEPTION 'INVALID_DATA: site'; END IF;
 IF p_client_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.company_clients WHERE id=p_client_id AND group_id=p_group_id AND deleted_at IS NULL AND public.waves_company_client_visible(p_group_id,id)) THEN RAISE EXCEPTION 'INVALID_DATA: client'; END IF;
 INSERT INTO public.company_work_tasks(id,group_id,member_id,day,title,project_id,status,blocked_reason,note,due_time,created_by,client_id) VALUES(p_task_id,p_group_id,p_member_id,p_day,v_title,p_project_id,p_status,v_reason,v_note,p_due_time,v_me,p_client_id);
END $$;
REVOKE ALL ON FUNCTION public.waves_company_work_set(uuid,uuid,uuid,date,text,uuid,text,text,text,time,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.waves_company_work_set(uuid,uuid,uuid,date,text,uuid,text,text,text,time,uuid) TO authenticated,service_role;

-- C0573b
CREATE OR REPLACE FUNCTION public.waves_company_project_set(p_group_id uuid,p_project_id uuid,p_data jsonb) RETURNS uuid
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','pg_temp' AS $$
BEGIN
 PERFORM public.waves_company_actor(p_group_id);
 IF NOT public.is_group_admin(p_group_id) THEN RAISE EXCEPTION 'ADMIN_ONLY' USING ERRCODE='insufficient_privilege'; END IF;
 IF p_project_id IS NULL OR jsonb_typeof(p_data) IS DISTINCT FROM 'object' OR EXISTS(SELECT 1 FROM jsonb_object_keys(p_data) k WHERE k NOT IN ('name','budgetMinor','archived')) THEN RAISE EXCEPTION 'INVALID_DATA'; END IF;
 PERFORM 1 FROM public.groups WHERE id=p_group_id FOR UPDATE;
 IF EXISTS(SELECT 1 FROM public.company_projects WHERE id=p_project_id AND group_id<>p_group_id) THEN RAISE EXCEPTION 'NOT_ALLOWED'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.company_projects WHERE id=p_project_id) AND coalesce(btrim(p_data->>'name'),'')='' THEN RAISE EXCEPTION 'INVALID_DATA'; END IF;
 IF EXISTS(SELECT 1 FROM public.company_projects WHERE id=p_project_id) THEN
  UPDATE public.company_projects SET name=coalesce(nullif(btrim(p_data->>'name'),''),name),
   archived_at=CASE WHEN p_data ? 'archived' THEN (CASE WHEN (p_data->>'archived')::boolean THEN coalesce(archived_at,now()) END) ELSE archived_at END,updated_at=now() WHERE id=p_project_id;
 ELSE
  INSERT INTO public.company_projects(id,group_id,name,archived_at) VALUES(p_project_id,p_group_id,btrim(p_data->>'name'),CASE WHEN coalesce((p_data->>'archived')::boolean,false) THEN now() END);
 END IF;
 IF p_data ? 'budgetMinor' THEN
  INSERT INTO public.company_project_budgets(project_id,group_id,budget_minor) VALUES(p_project_id,p_group_id,(p_data->>'budgetMinor')::bigint)
  ON CONFLICT(project_id) DO UPDATE SET budget_minor=excluded.budget_minor;
 END IF;
 RETURN p_project_id;
END $$;
REVOKE ALL ON FUNCTION public.waves_company_project_set(uuid,uuid,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.waves_company_project_set(uuid,uuid,jsonb) TO authenticated,service_role;

-- C1196: deleting an account turns the login into a former-member ghost (profile_id NULL, no left_at), so unlink the vendor
-- the same way leaving does. A trigger, because waves_delete_my_account carries a generated agent guard.
CREATE OR REPLACE FUNCTION public.waves_company_vendor_login_erased() RETURNS trigger
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','pg_temp' AS $$
BEGIN
 UPDATE public.company_vendors SET member_id=NULL,version=version+1,updated_at=now() WHERE member_id=NEW.id;
 RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION public.waves_company_vendor_login_erased() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER company_vendor_login_erased AFTER UPDATE OF profile_id ON public.group_members
 FOR EACH ROW WHEN (OLD.profile_id IS NOT NULL AND NEW.profile_id IS NULL)
 EXECUTE FUNCTION public.waves_company_vendor_login_erased();

-- Vendor logins already erased before this fix.
UPDATE public.company_vendors v SET member_id=NULL,version=v.version+1,updated_at=now()
 FROM public.group_members m WHERE m.id=v.member_id AND m.profile_id IS NULL;
