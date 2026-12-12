-- Work claims: the company's default claim PDF template. Additive and backward compatible:
-- one nullable column (read by old clients through the groups wildcard pull, ignored by them) and
-- one NEW admin-only RPC. No existing function or signature changes.
ALTER TABLE public.groups ADD COLUMN company_claim_template text CHECK (company_claim_template IN ('classic','compact','modern'));
COMMENT ON COLUMN public.groups.company_claim_template IS 'Default claim PDF layout for every claim made in this company (null = the app default). Set by an owner or manager.';

CREATE FUNCTION public.waves_company_claim_template_set(p_group_id uuid, p_template text) RETURNS void
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','pg_temp' AS $$
BEGIN
 PERFORM public.waves_company_actor(p_group_id);
 IF NOT public.is_group_admin(p_group_id) THEN RAISE EXCEPTION 'ADMIN_ONLY' USING ERRCODE='insufficient_privilege'; END IF;
 IF p_template IS NOT NULL AND p_template NOT IN ('classic','compact','modern') THEN RAISE EXCEPTION 'INVALID_TEMPLATE' USING ERRCODE='check_violation'; END IF;
 UPDATE public.groups SET company_claim_template=p_template, updated_at=now() WHERE id=p_group_id AND deleted_at IS NULL;
 IF NOT FOUND THEN RAISE EXCEPTION 'GROUP_DELETED' USING ERRCODE='check_violation'; END IF;
END $$;
REVOKE ALL ON FUNCTION public.waves_company_claim_template_set(uuid,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.waves_company_claim_template_set(uuid,text) TO authenticated,service_role;
