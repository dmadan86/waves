-- groups.join_token is readable by every member (groups_select + column SELECT), so an employee or a vendor
-- login could read the company's permanent join link (100 years, a million uses) and hand it to outsiders,
-- bypassing "only an admin can share the company link". For companies the token now lives in company_plans,
-- which no client role can read, and the link lasts 90 days / 1000 uses (ensure re-mints it when it lapses).
ALTER TABLE public.company_plans ADD COLUMN IF NOT EXISTS join_token text;

UPDATE public.company_plans cp SET join_token=g.join_token
  FROM public.groups g WHERE g.id=cp.group_id AND g.type::text='company' AND g.join_token IS NOT NULL;
UPDATE public.groups SET join_token=NULL WHERE type::text='company' AND join_token IS NOT NULL;

CREATE OR REPLACE FUNCTION public.waves_new_group_join_token(p_group_id uuid, p_revoke_existing boolean)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE v_old text; v_token text; v_company boolean := public.waves_is_company(p_group_id);
BEGIN
  IF v_company THEN SELECT join_token INTO v_old FROM public.company_plans WHERE group_id = p_group_id;
  ELSE SELECT join_token INTO v_old FROM public.groups WHERE id = p_group_id; END IF;
  IF p_revoke_existing AND v_old IS NOT NULL THEN
    UPDATE public.invites SET revoked_at = now()
     WHERE group_id = p_group_id AND token_hash = encode(extensions.digest(v_old, 'sha256'), 'hex') AND revoked_at IS NULL;
  END IF;
  v_token := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  INSERT INTO public.invites (group_id, token_hash, created_by, expires_at, max_uses)
  VALUES (p_group_id, encode(extensions.digest(v_token, 'sha256'), 'hex'), public.waves_current_profile_id(),
    CASE WHEN v_company THEN now() + interval '90 days' ELSE now() + interval '100 years' END,
    CASE WHEN v_company THEN 1000 ELSE 1000000 END);
  IF v_company THEN
    INSERT INTO public.company_plans(group_id, join_token) VALUES (p_group_id, v_token)
      ON CONFLICT (group_id) DO UPDATE SET join_token = EXCLUDED.join_token;
  ELSE UPDATE public.groups SET join_token = v_token WHERE id = p_group_id; END IF;
  RETURN v_token;
END $$;

CREATE OR REPLACE FUNCTION public.waves_ensure_group_join_token(p_group_id uuid)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE v_token text; v_live boolean;
BEGIN
  IF public.waves_agent_client_id() IS NOT NULL AND NOT public.waves_company_agent_allowed(p_group_id) THEN RAISE EXCEPTION 'NOT_LINKED' USING ERRCODE='insufficient_privilege'; END IF;
  IF NOT public.is_group_member(p_group_id) THEN
    RAISE EXCEPTION 'NOT_A_MEMBER: you are not in that group' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF public.waves_is_company(p_group_id) AND NOT public.is_group_admin(p_group_id) THEN
    RAISE EXCEPTION 'NOT_ALLOWED: only an admin can share the company link' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF public.waves_is_company(p_group_id) THEN SELECT join_token INTO v_token FROM public.company_plans WHERE group_id = p_group_id;
  ELSE SELECT join_token INTO v_token FROM public.groups WHERE id = p_group_id; END IF;
  IF v_token IS NOT NULL THEN
    SELECT EXISTS (SELECT 1 FROM public.invites WHERE group_id = p_group_id
       AND token_hash = encode(extensions.digest(v_token, 'sha256'), 'hex')
       AND revoked_at IS NULL AND expires_at > now() AND use_count < max_uses) INTO v_live;
    IF v_live THEN RETURN v_token; END IF;
  END IF;
  RETURN public.waves_new_group_join_token(p_group_id, false);
END $$;

REVOKE EXECUTE ON FUNCTION public.waves_new_group_join_token(uuid, boolean) FROM anon, PUBLIC, authenticated;
GRANT EXECUTE ON FUNCTION public.waves_new_group_join_token(uuid, boolean) TO service_role;
REVOKE EXECUTE ON FUNCTION public.waves_ensure_group_join_token(uuid) FROM anon, PUBLIC;
GRANT EXECUTE ON FUNCTION public.waves_ensure_group_join_token(uuid) TO authenticated, service_role;
