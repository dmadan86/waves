-- Security audit 2026-11-29, L20: service_config holds provider/model names and
-- ad unit ids that only the edge functions and the admin console (service role)
-- read. Nothing in the apps selects it, so signed-in users need no access.
DROP POLICY IF EXISTS service_config_select ON public.service_config;
REVOKE ALL ON TABLE public.service_config FROM anon, authenticated;
