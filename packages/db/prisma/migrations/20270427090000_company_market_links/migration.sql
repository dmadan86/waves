-- Buying materials through the cnote marketplace: which cnote business a company buys as.
-- Only the `market` edge function reads this. The key is stored encrypted (AES-256-GCM, MARKET_KEY),
-- so neither a client nor a database reader can use it.
CREATE TABLE public.company_market_links (
  group_id   uuid PRIMARY KEY REFERENCES public.groups(id) ON DELETE CASCADE ON UPDATE NO ACTION,
  key_enc    text NOT NULL,
  buyer_name text NOT NULL,
  linked_by  uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.company_market_links ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.company_market_links FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.company_market_links TO service_role;
-- No client reaches this table; these are the guards every company table carries.
CREATE POLICY company_agent_gate ON public.company_market_links AS RESTRICTIVE FOR ALL TO authenticated USING (public.waves_agent_client_id() IS NULL OR public.waves_company_agent_allowed(group_id));
CREATE TRIGGER aa_company_agent_guard BEFORE INSERT OR UPDATE OR DELETE ON public.company_market_links FOR EACH ROW EXECUTE FUNCTION public.waves_company_agent_write_guard();
CREATE TRIGGER zz_agent_read_only_guard BEFORE INSERT OR UPDATE OR DELETE OR TRUNCATE ON public.company_market_links FOR EACH STATEMENT EXECUTE FUNCTION public.waves_agent_read_only_guard();

-- The caller's member id when they own this company; raises otherwise. `p_write` also refuses a
-- suspended company, which stays readable. A connected assistant never buys: a person accepts.
CREATE FUNCTION public.waves_company_market_owner(p_group_id uuid, p_write boolean DEFAULT false) RETURNS uuid
 LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public','pg_temp' AS $$
DECLARE me uuid; rl text;
BEGIN
 IF public.waves_agent_client_id() IS NOT NULL THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 SELECT * INTO me,rl FROM public.waves_company_vendor_role(p_group_id);
 IF rl IS DISTINCT FROM 'admin' THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 IF p_write AND public.waves_company_is_blocked(p_group_id) THEN RAISE EXCEPTION 'COMPANY_BLOCKED' USING ERRCODE='insufficient_privilege'; END IF;
 RETURN me;
END $$;
REVOKE ALL ON FUNCTION public.waves_company_market_owner(uuid,boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.waves_company_market_owner(uuid,boolean) TO authenticated, service_role;
