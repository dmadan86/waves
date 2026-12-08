-- Admin Ads page: one row per placement over the last p_days. Requests = shown + failed
-- (the ad was actually asked for); grace, offline, credit and ad-blocker outcomes are not requests.
CREATE OR REPLACE FUNCTION public.waves_admin_ad_placements(p_days integer DEFAULT 30, p_include_test boolean DEFAULT false)
RETURNS TABLE(placement text, requests bigint, impressions bigint, failed bigint, completed bigint, clicks bigint, revenue_micros bigint, currency text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public', 'pg_temp' AS $$
  SELECT e.placement,
    count(*) FILTER (WHERE e.outcome IN ('shown','failed')),
    count(*) FILTER (WHERE e.outcome = 'shown'),
    count(*) FILTER (WHERE e.outcome = 'failed'),
    count(*) FILTER (WHERE e.outcome = 'completed'),
    count(*) FILTER (WHERE e.outcome = 'clicked'),
    COALESCE(sum(NULLIF(substring(e.detail from 'micros=([0-9]+)'), '')::bigint) FILTER (WHERE e.outcome = 'paid'), 0)::bigint,
    CASE WHEN e.outcome = 'paid' THEN COALESCE(upper(substring(e.detail from 'cur=([A-Za-z]{3})')), 'UNK') END
  FROM public.ad_events e
  WHERE e.created_at >= now() - make_interval(days => LEAST(GREATEST(p_days, 1), 365))
    AND (p_include_test OR NOT EXISTS (SELECT 1 FROM public.test_accounts t WHERE t.user_id = e.profile_id))
  GROUP BY e.placement, 8 ORDER BY e.placement, 8;
$$;
REVOKE ALL ON FUNCTION public.waves_admin_ad_placements(integer, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.waves_admin_ad_placements(integer, boolean) TO service_role;
