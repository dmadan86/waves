-- First-party, cookieless website analytics for wavs.co.in, plus a daily
-- PageSpeed snapshot, both read by the admin "Website" page.
--
-- web_page_views holds one row per page view (event 'view') or store-button tap
-- (event 'get_app_click'). It stores no IP, no user agent, no cookie and no
-- user id: only the path, the referrer host, the utm tags, the country from the
-- edge header, a coarse device class and the locale. Written by the website's
-- /api/pv route through waves_record_page_view (anon may call only that); the table itself is service_role only.

CREATE TABLE public.web_page_views (
  id            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  occurred_at   timestamptz NOT NULL DEFAULT now(),
  event         text NOT NULL DEFAULT 'view',
  path          text NOT NULL,
  referrer_host text,
  utm_source    text,
  utm_medium    text,
  utm_campaign  text,
  country       text,
  device        text,
  locale        text,
  is_bot        boolean NOT NULL DEFAULT false,
  CONSTRAINT web_page_views_event_known CHECK (event = ANY (ARRAY['view'::text, 'get_app_click'::text])),
  CONSTRAINT web_page_views_device_known CHECK (device IS NULL OR device = ANY (ARRAY['mobile'::text, 'desktop'::text, 'tablet'::text])),
  CONSTRAINT web_page_views_country_iso CHECK (country IS NULL OR country ~ '^[A-Z]{2}$'),
  CONSTRAINT web_page_views_path_small CHECK (char_length(path) <= 200)
);

CREATE INDEX web_page_views_occurred_at_idx ON public.web_page_views (occurred_at);

ALTER TABLE public.web_page_views ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.web_page_views FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.web_page_views TO service_role;
REVOKE ALL ON SEQUENCE public.web_page_views_id_seq FROM PUBLIC, anon, authenticated;
GRANT ALL ON SEQUENCE public.web_page_views_id_seq TO service_role;

-- One PageSpeed Insights reading per day and device strategy.
CREATE TABLE public.web_speed_snapshots (
  day           date NOT NULL,
  strategy      text NOT NULL,
  performance   integer,
  accessibility integer,
  lcp_ms        integer,
  cls           numeric(6, 3),
  created_at    timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (day, strategy),
  CONSTRAINT web_speed_snapshots_strategy_known CHECK (strategy = ANY (ARRAY['mobile'::text, 'desktop'::text]))
);

ALTER TABLE public.web_speed_snapshots ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.web_speed_snapshots FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.web_speed_snapshots TO service_role;

-- Retention: 400 days of page views. Swept daily by pg_cron where it exists; on
-- a stack without it, run `SELECT public.waves_prune_web_page_views();` by hand.
CREATE FUNCTION public.waves_prune_web_page_views() RETURNS integer
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_deleted integer;
BEGIN
  DELETE FROM public.web_page_views WHERE occurred_at < now() - interval '400 days';
  GET DIAGNOSTICS v_deleted = ROW_COUNT;
  RETURN v_deleted;
END
$$;
REVOKE ALL ON FUNCTION public.waves_prune_web_page_views() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.waves_prune_web_page_views() TO service_role;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    PERFORM cron.unschedule('waves-prune-web-page-views')
      WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'waves-prune-web-page-views');
    PERFORM cron.schedule('waves-prune-web-page-views', '50 3 * * *', $cron$SELECT public.waves_prune_web_page_views();$cron$);
  END IF;
END
$$;

-- Admin read: every aggregate the Traffic tab shows, for the last p_days days
-- (UTC, today included). Bots are left out. A "source" is the utm_source, else
-- the referrer host, else 'direct'; clicks are get_app_click events.
CREATE FUNCTION public.waves_admin_web_traffic(p_days integer DEFAULT 30) RETURNS jsonb
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
  WITH v AS (
    SELECT *, COALESCE(utm_source, referrer_host, 'direct') AS source
      FROM public.web_page_views
     WHERE NOT is_bot
       AND occurred_at >= (date_trunc('day', now() AT TIME ZONE 'UTC')
                           - make_interval(days => least(greatest(COALESCE(p_days, 30), 1), 400) - 1)) AT TIME ZONE 'UTC'
  )
  SELECT jsonb_build_object(
    'daily', COALESCE((SELECT jsonb_agg(jsonb_build_object('day', d, 'views', n) ORDER BY d)
      FROM (SELECT (occurred_at AT TIME ZONE 'UTC')::date AS d, count(*) AS n FROM v WHERE event = 'view' GROUP BY 1) x), '[]'::jsonb),
    'pages', COALESCE((SELECT jsonb_agg(jsonb_build_object('label', k, 'views', n) ORDER BY n DESC, k)
      FROM (SELECT path AS k, count(*) AS n FROM v WHERE event = 'view' GROUP BY 1 ORDER BY 2 DESC, 1 LIMIT 15) x), '[]'::jsonb),
    'referrers', COALESCE((SELECT jsonb_agg(jsonb_build_object('label', k, 'views', n) ORDER BY n DESC, k)
      FROM (SELECT referrer_host AS k, count(*) AS n FROM v WHERE event = 'view' AND referrer_host IS NOT NULL GROUP BY 1 ORDER BY 2 DESC, 1 LIMIT 15) x), '[]'::jsonb),
    'campaigns', COALESCE((SELECT jsonb_agg(jsonb_build_object('label', k, 'views', n) ORDER BY n DESC, k)
      FROM (SELECT utm_campaign AS k, count(*) AS n FROM v WHERE event = 'view' AND utm_campaign IS NOT NULL GROUP BY 1 ORDER BY 2 DESC, 1 LIMIT 15) x), '[]'::jsonb),
    'countries', COALESCE((SELECT jsonb_agg(jsonb_build_object('label', k, 'views', n) ORDER BY n DESC, k)
      FROM (SELECT country AS k, count(*) AS n FROM v WHERE event = 'view' AND country IS NOT NULL GROUP BY 1 ORDER BY 2 DESC, 1 LIMIT 15) x), '[]'::jsonb),
    'devices', COALESCE((SELECT jsonb_agg(jsonb_build_object('label', k, 'views', n) ORDER BY n DESC, k)
      FROM (SELECT device AS k, count(*) AS n FROM v WHERE event = 'view' AND device IS NOT NULL GROUP BY 1) x), '[]'::jsonb),
    'sources', COALESCE((SELECT jsonb_agg(jsonb_build_object('label', k, 'views', views, 'clicks', clicks) ORDER BY views DESC, k)
      FROM (SELECT source AS k, count(*) FILTER (WHERE event = 'view') AS views, count(*) FILTER (WHERE event = 'get_app_click') AS clicks
              FROM v GROUP BY 1 ORDER BY 2 DESC, 1 LIMIT 15) x), '[]'::jsonb),
    'clicks', (SELECT count(*) FROM v WHERE event = 'get_app_click'),
    'views', (SELECT count(*) FROM v WHERE event = 'view')
  );
$$;
REVOKE ALL ON FUNCTION public.waves_admin_web_traffic(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.waves_admin_web_traffic(integer) TO service_role;

-- Admin read: the last p_days days of daily PageSpeed readings, oldest first.
CREATE FUNCTION public.waves_admin_web_speed(p_days integer DEFAULT 30) RETURNS jsonb
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
           'day', day, 'strategy', strategy, 'performance', performance,
           'accessibility', accessibility, 'lcp_ms', lcp_ms, 'cls', cls) ORDER BY day, strategy), '[]'::jsonb)
    FROM public.web_speed_snapshots
   WHERE day > (now() AT TIME ZONE 'UTC')::date - least(greatest(COALESCE(p_days, 30), 1), 400);
$$;
REVOKE ALL ON FUNCTION public.waves_admin_web_speed(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.waves_admin_web_speed(integer) TO service_role;

-- Admin write: today's PageSpeed reading (a re-run the same day replaces it).
CREATE FUNCTION public.waves_admin_web_speed_put(p_strategy text, p_performance integer, p_accessibility integer, p_lcp_ms integer, p_cls numeric) RETURNS void
    LANGUAGE sql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
  INSERT INTO public.web_speed_snapshots (day, strategy, performance, accessibility, lcp_ms, cls)
  VALUES ((now() AT TIME ZONE 'UTC')::date, p_strategy, p_performance, p_accessibility, p_lcp_ms, p_cls)
  ON CONFLICT (day, strategy) DO UPDATE
    SET performance = excluded.performance, accessibility = excluded.accessibility,
        lcp_ms = excluded.lcp_ms, cls = excluded.cls, created_at = now();
$$;
REVOKE ALL ON FUNCTION public.waves_admin_web_speed_put(text, integer, integer, integer, numeric) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.waves_admin_web_speed_put(text, integer, integer, integer, numeric) TO service_role;

-- Every public table carries the view-only-assistant guard (see 20270118090000).
CREATE TRIGGER zz_agent_read_only_guard BEFORE INSERT OR UPDATE OR DELETE OR TRUNCATE ON public.web_page_views
  FOR EACH STATEMENT EXECUTE FUNCTION public.waves_agent_read_only_guard();
CREATE TRIGGER zz_agent_read_only_guard BEFORE INSERT OR UPDATE OR DELETE OR TRUNCATE ON public.web_speed_snapshots
  FOR EACH STATEMENT EXECUTE FUNCTION public.waves_agent_read_only_guard();

-- The website's write path. The public site holds only the anon key, so this is
-- the one thing it may call: it validates and caps every field, inserts one row
-- and nothing else. A bad value is dropped quietly (false), never raised, so a
-- hostile caller learns nothing and a beacon never retries.
CREATE FUNCTION public.waves_record_page_view(
  p_event text,
  p_path text,
  p_referrer_host text DEFAULT NULL,
  p_utm_source text DEFAULT NULL,
  p_utm_medium text DEFAULT NULL,
  p_utm_campaign text DEFAULT NULL,
  p_country text DEFAULT NULL,
  p_device text DEFAULT NULL,
  p_locale text DEFAULT NULL
) RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
BEGIN
  IF p_event IS NULL OR p_event <> ALL (ARRAY['view', 'get_app_click'])
     OR p_path IS NULL OR p_path !~ '^/[A-Za-z0-9._~/%-]{0,199}$'
     OR (p_device IS NOT NULL AND p_device <> ALL (ARRAY['mobile', 'desktop', 'tablet']))
     OR (p_country IS NOT NULL AND p_country !~ '^[A-Z]{2}$') THEN
    RETURN false;
  END IF;
  INSERT INTO public.web_page_views
    (event, path, referrer_host, utm_source, utm_medium, utm_campaign, country, device, locale)
  VALUES
    (p_event, p_path, left(p_referrer_host, 100), left(p_utm_source, 100), left(p_utm_medium, 100),
     left(p_utm_campaign, 100), p_country, p_device, left(p_locale, 8));
  RETURN true;
END
$$;
REVOKE ALL ON FUNCTION public.waves_record_page_view(text, text, text, text, text, text, text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.waves_record_page_view(text, text, text, text, text, text, text, text, text) TO anon;
