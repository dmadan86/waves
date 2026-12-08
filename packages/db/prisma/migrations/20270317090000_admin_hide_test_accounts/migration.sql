-- Owner's test accounts no longer show up in the admin console's people/event lists
-- or counts unless asked for: each list function gains p_include_test (default false).
-- Same columns out; only the rows differ. A changed signature is a new function, so
-- the old one is dropped and the caller model is restated on the new one.

DROP FUNCTION public.waves_admin_feedback(integer);
CREATE FUNCTION public.waves_admin_feedback(p_limit integer DEFAULT 100, p_include_test boolean DEFAULT false)
  RETURNS TABLE(
    id uuid, kind text, message text, rating integer, app_version text,
    platform text, locale text, country_code text, topics text[],
    from_deleted_account boolean, created_at timestamp with time zone
  )
    LANGUAGE sql STABLE
    SET search_path TO 'public', 'pg_temp'
    AS $$
  SELECT
    f.id, f.kind, f.message, f.rating, f.app_version, f.platform,
    f.locale, f.country_code, f.topics, f.profile_id IS NULL, f.created_at
  FROM public.feedback f
  WHERE COALESCE(p_include_test, false)
     OR NOT EXISTS (SELECT 1 FROM public.test_accounts t WHERE t.user_id = f.profile_id)
  ORDER BY f.created_at DESC
  LIMIT GREATEST(COALESCE(p_limit, 100), 1);
$$;
REVOKE ALL ON FUNCTION public.waves_admin_feedback(integer, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.waves_admin_feedback(integer, boolean) TO service_role;

DROP FUNCTION public.waves_admin_referrals(integer);
CREATE FUNCTION public.waves_admin_referrals(p_limit integer DEFAULT 50, p_include_test boolean DEFAULT false)
RETURNS TABLE(id uuid, referrer_id uuid, referrer_name text, referee_id uuid, referee_name text,
              source text, status text, reject_reason text, claimed_at timestamp with time zone,
              qualified_at timestamp with time zone, referrer_days integer, referee_days integer,
              referrer_credits integer, referee_credits integer)
    LANGUAGE sql STABLE
    SET search_path TO 'public', 'pg_temp'
    AS $$
  SELECT r.id, r.referrer_id, COALESCE(a.display_name, '(deleted)'), r.referee_id,
         COALESCE(b.display_name, '(deleted)'),
         r.source, r.status, r.reject_reason, r.claimed_at, r.qualified_at,
         r.referrer_days, r.referee_days, r.referrer_credits, r.referee_credits
    FROM public.referrals r
    LEFT JOIN public.profiles a ON a.id = r.referrer_id
    LEFT JOIN public.profiles b ON b.id = r.referee_id
   WHERE COALESCE(p_include_test, false)
      OR NOT EXISTS (SELECT 1 FROM public.test_accounts t WHERE t.user_id IN (r.referrer_id, r.referee_id))
   ORDER BY r.claimed_at DESC
   LIMIT GREATEST(1, LEAST(COALESCE(p_limit, 50), 500));
$$;
REVOKE ALL ON FUNCTION public.waves_admin_referrals(integer, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.waves_admin_referrals(integer, boolean) TO service_role;

DROP FUNCTION public.waves_admin_voice_attempts(integer);
CREATE FUNCTION public.waves_admin_voice_attempts(p_limit integer DEFAULT 100, p_include_test boolean DEFAULT false)
  RETURNS TABLE(id uuid, profile_id uuid, transcript text, locale text, used_model boolean, item_count integer, platform text, app_version text, client_at timestamp with time zone, created_at timestamp with time zone)
    LANGUAGE sql STABLE
    SET search_path TO 'public', 'pg_temp'
    AS $$
  SELECT
    v.id, v.profile_id, v.transcript, v.locale, v.used_model, v.item_count,
    v.platform, v.app_version, v.client_at, v.created_at
  FROM public.voice_attempts v
  WHERE COALESCE(p_include_test, false)
     OR NOT EXISTS (SELECT 1 FROM public.test_accounts t WHERE t.user_id = v.profile_id)
  ORDER BY v.created_at DESC
  LIMIT GREATEST(COALESCE(p_limit, 100), 1);
$$;
REVOKE ALL ON FUNCTION public.waves_admin_voice_attempts(integer, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.waves_admin_voice_attempts(integer, boolean) TO service_role;

DROP FUNCTION public.waves_admin_ai_cost(integer);
CREATE FUNCTION public.waves_admin_ai_cost(p_days integer DEFAULT 30, p_include_test boolean DEFAULT false)
  RETURNS TABLE(day date, currency text, events bigint, input_tokens bigint, output_tokens bigint, cost_minor numeric)
    LANGUAGE sql STABLE
    SET search_path TO 'public', 'pg_temp'
    AS $$
  SELECT
    u.created_at::date,
    u.currency::text,
    count(*),
    COALESCE(sum(u.input_tokens), 0)::bigint,
    COALESCE(sum(u.output_tokens), 0)::bigint,
    COALESCE(sum(u.cost_minor), 0)
  FROM public.usage_events u
  WHERE u.created_at >= current_date - (GREATEST(p_days, 1) - 1)
    AND (COALESCE(p_include_test, false)
         OR NOT EXISTS (SELECT 1 FROM public.test_accounts t WHERE t.user_id = u.profile_id))
  GROUP BY 1, 2
  ORDER BY 1 DESC, 2;
$$;
REVOKE ALL ON FUNCTION public.waves_admin_ai_cost(integer, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.waves_admin_ai_cost(integer, boolean) TO service_role;

DROP FUNCTION public.waves_admin_ads(integer);
CREATE FUNCTION public.waves_admin_ads(p_days integer DEFAULT 30, p_include_test boolean DEFAULT false) RETURNS TABLE(
  day date,
  rewards bigint,
  voice_rewards bigint,
  scan_rewards bigint,
  voice_units bigint,
  scan_units bigint,
  unique_users bigint,
  cap_hits bigint
)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
  WITH r AS (
    SELECT (created_at AT TIME ZONE 'UTC')::date AS d, profile_id, kind, amount
      FROM public.ad_rewards
     WHERE created_at >= now() - make_interval(days => GREATEST(1, LEAST(COALESCE(p_days, 30), 365)))
       AND (COALESCE(p_include_test, false)
            OR NOT EXISTS (SELECT 1 FROM public.test_accounts t WHERE t.user_id = ad_rewards.profile_id))
  ),
  per_user AS (
    SELECT d, profile_id, count(*) AS n FROM r GROUP BY d, profile_id
  ),
  cap AS (SELECT daily_cap FROM public.ad_reward_settings WHERE id)
  SELECT r.d AS day,
         count(*)::bigint AS rewards,
         count(*) FILTER (WHERE r.kind = 'voice')::bigint AS voice_rewards,
         count(*) FILTER (WHERE r.kind = 'scan')::bigint AS scan_rewards,
         COALESCE(sum(r.amount) FILTER (WHERE r.kind = 'voice'), 0)::bigint AS voice_units,
         COALESCE(sum(r.amount) FILTER (WHERE r.kind = 'scan'), 0)::bigint AS scan_units,
         count(DISTINCT r.profile_id)::bigint AS unique_users,
         (SELECT count(*) FROM per_user p, cap c WHERE p.d = r.d AND p.n >= c.daily_cap)::bigint AS cap_hits
    FROM r
   GROUP BY r.d
   ORDER BY r.d DESC;
$$;
REVOKE ALL ON FUNCTION public.waves_admin_ads(integer, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.waves_admin_ads(integer, boolean) TO service_role;

DROP FUNCTION public.waves_admin_ad_events(integer);
CREATE FUNCTION public.waves_admin_ad_events(p_days integer DEFAULT 30, p_include_test boolean DEFAULT false)
 RETURNS TABLE(day date, placement text, shown bigint, completed bigint, skipped bigint, failed bigint, blocked_grace bigint, offline_allowed bigint, owed_offered bigint, owed_declined bigint, blocked_adblock bigint, credit_used bigint, credit_earned bigint, offline_capped bigint, clicked bigint, paid bigint, paid_micros bigint)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
 SELECT (created_at AT TIME ZONE 'UTC')::date, placement,
 count(*) FILTER (WHERE outcome='shown'), count(*) FILTER (WHERE outcome='completed'),
 count(*) FILTER (WHERE outcome='skipped'), count(*) FILTER (WHERE outcome='failed'),
 count(*) FILTER (WHERE outcome='blocked_grace'),
 count(*) FILTER (WHERE outcome='offline_allowed'), count(*) FILTER (WHERE outcome='owed_offered'),
 count(*) FILTER (WHERE outcome='owed_declined'), count(*) FILTER (WHERE outcome='blocked_adblock'),
 count(*) FILTER (WHERE outcome='credit_used'), count(*) FILTER (WHERE outcome='credit_earned'),
 count(*) FILTER (WHERE outcome='offline_capped'),
 count(*) FILTER (WHERE outcome='clicked'), count(*) FILTER (WHERE outcome='paid'),
 COALESCE(sum(NULLIF(substring(detail from 'micros=([0-9]+)'),'')::bigint) FILTER (WHERE outcome='paid'),0)::bigint
 FROM public.ad_events
 WHERE created_at >= now() - make_interval(days => LEAST(GREATEST(p_days,1),365))
   AND (COALESCE(p_include_test, false)
        OR NOT EXISTS (SELECT 1 FROM public.test_accounts t WHERE t.user_id = ad_events.profile_id))
 GROUP BY 1,2 ORDER BY 1 DESC,2;
$function$;
REVOKE ALL ON FUNCTION public.waves_admin_ad_events(integer, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.waves_admin_ad_events(integer, boolean) TO service_role;

DROP FUNCTION public.waves_admin_credit_stats(integer);
CREATE FUNCTION public.waves_admin_credit_stats(p_days integer DEFAULT 30, p_include_test boolean DEFAULT false)
RETURNS TABLE(day date, reason text, events bigint, credits bigint)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public','pg_temp' AS $$
 SELECT (created_at AT TIME ZONE 'UTC')::date,reason,count(*),sum(abs(delta::bigint))::bigint
 FROM public.credit_ledger
 WHERE created_at>=now()-make_interval(days=>LEAST(GREATEST(p_days,1),365))
   AND (COALESCE(p_include_test, false)
        OR NOT EXISTS (SELECT 1 FROM public.test_accounts t WHERE t.user_id = credit_ledger.profile_id))
 GROUP BY 1,2 ORDER BY 1 DESC,2;
$$;
REVOKE ALL ON FUNCTION public.waves_admin_credit_stats(integer, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.waves_admin_credit_stats(integer, boolean) TO service_role;
