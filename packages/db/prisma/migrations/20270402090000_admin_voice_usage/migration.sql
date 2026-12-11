-- Voice usage for the admin console: how much voice is used and how well it
-- works, read from events the app already sends.
--
--   voice_clip                    one per speech-to-text clip; props engine
--                                 (phone | cloud-stream | cloud-batch | none),
--                                 service (Android recogniser), os, make,
--                                 error and ms (time to the first word)
--   voice_fix                     the person corrected a voice-saved name or amount
--   feature_used what=expense_voice   an expense saved from voice
--   feature_used what=expense_group | expense_personal | expense_sms
--                                 every new expense, the share's denominator. A
--                                 voice save to a group also sends expense_group,
--                                 so voice is already inside that count.
--
-- Read side only, nothing new is collected. Service role only, test accounts
-- left out unless p_include_test, p_days clamped to 1..365, like the
-- waves_admin_usage_* functions of 20270401090000_usage_events. A "person" is
-- the profile when signed in, else the install.
--
-- Index: every read filters `name = ... AND occurred_at >= ...`, which is the
-- existing app_events_name_occurred_at_idx (name, occurred_at), so no new index.

-- One row of headline counts.
CREATE FUNCTION public.waves_admin_voice_summary(p_days integer DEFAULT 30, p_include_test boolean DEFAULT false)
  RETURNS TABLE(clips bigint, people bigint, signed_in bigint, errors bigint,
                voice_expenses bigint, new_expenses bigint, fixes bigint)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
  WITH ev AS (
    SELECT e.name, e.props, e.profile_id, e.install_id
      FROM public.app_events e
     WHERE e.name IN ('voice_clip', 'voice_fix', 'feature_used')
       AND e.occurred_at >= now() - make_interval(days => LEAST(GREATEST(COALESCE(p_days, 30), 1), 365))
       AND (COALESCE(p_include_test, false)
            OR NOT EXISTS (SELECT 1 FROM public.test_accounts t WHERE t.user_id = e.profile_id))
  )
  SELECT count(*) FILTER (WHERE name = 'voice_clip'),
         count(DISTINCT COALESCE(profile_id::text, install_id::text)) FILTER (WHERE name = 'voice_clip'),
         count(DISTINCT profile_id) FILTER (WHERE name = 'voice_clip'),
         count(*) FILTER (WHERE name = 'voice_clip' AND props ? 'error'),
         count(*) FILTER (WHERE name = 'feature_used' AND props ->> 'what' = 'expense_voice'),
         count(*) FILTER (WHERE name = 'feature_used'
                            AND props ->> 'what' IN ('expense_group', 'expense_personal', 'expense_sms')),
         count(*) FILTER (WHERE name = 'voice_fix')
    FROM ev;
$$;

-- Clips, people and voice expenses per UTC day, every day of the window (zeros included).
CREATE FUNCTION public.waves_admin_voice_daily(p_days integer DEFAULT 30, p_include_test boolean DEFAULT false)
  RETURNS TABLE(day date, clips bigint, people bigint, voice_expenses bigint)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
  WITH span AS (
    SELECT LEAST(GREATEST(COALESCE(p_days, 30), 1), 365) AS n
  ), ev AS (
    SELECT (e.occurred_at AT TIME ZONE 'UTC')::date AS d, e.name,
           COALESCE(e.profile_id::text, e.install_id::text) AS who
      FROM public.app_events e, span
     WHERE (e.name = 'voice_clip' OR (e.name = 'feature_used' AND e.props ->> 'what' = 'expense_voice'))
       AND e.occurred_at >= ((now() AT TIME ZONE 'UTC')::date - (span.n - 1))::timestamp AT TIME ZONE 'UTC'
       AND (COALESCE(p_include_test, false)
            OR NOT EXISTS (SELECT 1 FROM public.test_accounts t WHERE t.user_id = e.profile_id))
  )
  SELECT g.d::date,
         count(ev.d) FILTER (WHERE ev.name = 'voice_clip'),
         count(DISTINCT ev.who) FILTER (WHERE ev.name = 'voice_clip'),
         count(ev.d) FILTER (WHERE ev.name = 'feature_used')
    FROM span,
         generate_series((now() AT TIME ZONE 'UTC')::date - (span.n - 1),
                         (now() AT TIME ZONE 'UTC')::date, interval '1 day') AS g(d)
    LEFT JOIN ev ON ev.d = g.d::date
   GROUP BY g.d ORDER BY g.d;
$$;

-- Per engine: clips, people, errors, and time to the first word (median, p90).
-- engine_class folds the engine word into on_device / network / other.
CREATE FUNCTION public.waves_admin_voice_engines(p_days integer DEFAULT 30, p_include_test boolean DEFAULT false)
  RETURNS TABLE(engine text, engine_class text, clips bigint, people bigint, errors bigint,
                median_ms integer, p90_ms integer)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
  SELECT COALESCE(e.props ->> 'engine', 'none'),
         CASE WHEN e.props ->> 'engine' = 'phone' THEN 'on_device'
              WHEN e.props ->> 'engine' IN ('cloud-stream', 'cloud-batch') THEN 'network'
              ELSE 'other' END,
         count(*),
         count(DISTINCT COALESCE(e.profile_id::text, e.install_id::text)),
         count(*) FILTER (WHERE e.props ? 'error'),
         (percentile_cont(0.5) WITHIN GROUP (ORDER BY (e.props ->> 'ms')::integer)
            FILTER (WHERE e.props ->> 'ms' ~ '^[0-9]{1,7}$'))::integer,
         (percentile_cont(0.9) WITHIN GROUP (ORDER BY (e.props ->> 'ms')::integer)
            FILTER (WHERE e.props ->> 'ms' ~ '^[0-9]{1,7}$'))::integer
    FROM public.app_events e
   WHERE e.name = 'voice_clip'
     AND e.occurred_at >= now() - make_interval(days => LEAST(GREATEST(COALESCE(p_days, 30), 1), 365))
     AND (COALESCE(p_include_test, false)
          OR NOT EXISTS (SELECT 1 FROM public.test_accounts t WHERE t.user_id = e.profile_id))
   GROUP BY 1, 2 ORDER BY 3 DESC, 1;
$$;

-- Clips by a dimension: platform, error, Android speech service or device make.
-- p_dim picks which; anything else returns no rows. Top p_limit (1..50).
CREATE FUNCTION public.waves_admin_voice_breakdown(p_dim text, p_days integer DEFAULT 30,
                                                   p_include_test boolean DEFAULT false,
                                                   p_limit integer DEFAULT 10)
  RETURNS TABLE(value text, clips bigint, people bigint, errors bigint)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
  SELECT CASE p_dim WHEN 'platform' THEN COALESCE(e.platform, 'unknown')
                    WHEN 'error' THEN e.props ->> 'error'
                    WHEN 'service' THEN e.props ->> 'service'
                    WHEN 'make' THEN e.props ->> 'make' END,
         count(*),
         count(DISTINCT COALESCE(e.profile_id::text, e.install_id::text)),
         count(*) FILTER (WHERE e.props ? 'error')
    FROM public.app_events e
   WHERE e.name = 'voice_clip'
     AND p_dim IN ('platform', 'error', 'service', 'make')
     AND (p_dim = 'platform' OR e.props ? p_dim)
     AND e.occurred_at >= now() - make_interval(days => LEAST(GREATEST(COALESCE(p_days, 30), 1), 365))
     AND (COALESCE(p_include_test, false)
          OR NOT EXISTS (SELECT 1 FROM public.test_accounts t WHERE t.user_id = e.profile_id))
   GROUP BY 1 ORDER BY 2 DESC, 1 LIMIT LEAST(GREATEST(COALESCE(p_limit, 10), 1), 50);
$$;

-- The signed-in people who use voice most: counts only, never what they said.
CREATE FUNCTION public.waves_admin_voice_top_users(p_days integer DEFAULT 30,
                                                   p_include_test boolean DEFAULT false,
                                                   p_limit integer DEFAULT 20)
  RETURNS TABLE(profile_id uuid, display_name text, clips bigint, voice_expenses bigint,
                fixes bigint, last_at timestamptz)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
  SELECT e.profile_id, p.display_name,
         count(*) FILTER (WHERE e.name = 'voice_clip'),
         count(*) FILTER (WHERE e.name = 'feature_used'),
         count(*) FILTER (WHERE e.name = 'voice_fix'),
         max(e.occurred_at)
    FROM public.app_events e
    LEFT JOIN public.profiles p ON p.id = e.profile_id
   WHERE e.profile_id IS NOT NULL
     AND (e.name IN ('voice_clip', 'voice_fix')
          OR (e.name = 'feature_used' AND e.props ->> 'what' = 'expense_voice'))
     AND e.occurred_at >= now() - make_interval(days => LEAST(GREATEST(COALESCE(p_days, 30), 1), 365))
     AND (COALESCE(p_include_test, false)
          OR NOT EXISTS (SELECT 1 FROM public.test_accounts t WHERE t.user_id = e.profile_id))
   GROUP BY e.profile_id, p.display_name
   ORDER BY 3 DESC, 4 DESC, 6 DESC
   LIMIT LEAST(GREATEST(COALESCE(p_limit, 20), 1), 100);
$$;

-- One person: {clips, voice_expenses, fixes} in the window, last_at over all time.
CREATE FUNCTION public.waves_admin_user_voice(p_user uuid, p_days integer DEFAULT 30) RETURNS jsonb
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
  SELECT jsonb_build_object(
    'clips', count(*) FILTER (WHERE e.name = 'voice_clip' AND e.occurred_at >= w.since),
    'voice_expenses', count(*) FILTER (WHERE e.name = 'feature_used' AND e.occurred_at >= w.since),
    'fixes', count(*) FILTER (WHERE e.name = 'voice_fix' AND e.occurred_at >= w.since),
    'last_at', max(e.occurred_at) FILTER (WHERE e.name IN ('voice_clip', 'feature_used')))
    FROM (SELECT now() - make_interval(days => LEAST(GREATEST(COALESCE(p_days, 30), 1), 365)) AS since) w
    LEFT JOIN public.app_events e
      ON e.profile_id = p_user
     AND (e.name IN ('voice_clip', 'voice_fix')
          OR (e.name = 'feature_used' AND e.props ->> 'what' = 'expense_voice'));
$$;

REVOKE ALL ON FUNCTION public.waves_admin_voice_summary(integer, boolean) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.waves_admin_voice_daily(integer, boolean) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.waves_admin_voice_engines(integer, boolean) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.waves_admin_voice_breakdown(text, integer, boolean, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.waves_admin_voice_top_users(integer, boolean, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.waves_admin_user_voice(uuid, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.waves_admin_voice_summary(integer, boolean) TO service_role;
GRANT EXECUTE ON FUNCTION public.waves_admin_voice_daily(integer, boolean) TO service_role;
GRANT EXECUTE ON FUNCTION public.waves_admin_voice_engines(integer, boolean) TO service_role;
GRANT EXECUTE ON FUNCTION public.waves_admin_voice_breakdown(text, integer, boolean, integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.waves_admin_voice_top_users(integer, boolean, integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.waves_admin_user_voice(uuid, integer) TO service_role;
