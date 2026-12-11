-- How people sign in: one row per provider in auth.identities (google, apple,
-- email, phone, ...), for the admin console's Sign-in methods page.
--
-- Per provider:
--   users        people with that identity linked (a person with two providers
--                counts under both, so shares can add up to more than 100)
--   new_users    identities created in the last p_days
--   active_7d / active_30d
--                people whose identity last_sign_in_at is within 7 / 30 days
--   share        users as a share of all people with any identity
-- weekly: new identities per ISO week (Monday, UTC) and provider over the
-- window. multi: people with more than one provider linked.
--
-- Left out like the other admin stats: guests (is_anonymous), deleted users
-- (auth.users.deleted_at) and, unless p_include_test, test accounts.
-- p_days clamped to 1..365. Service role only.
-- Dynamic SQL behind to_regclass: CI's bare Postgres has no auth schema.
CREATE FUNCTION public.waves_admin_sign_in_methods(p_days integer DEFAULT 30, p_include_test boolean DEFAULT false)
  RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $_$
DECLARE
  v_days int := LEAST(GREATEST(COALESCE(p_days, 30), 1), 365);
  v_out  jsonb;
BEGIN
  IF to_regclass('auth.identities') IS NULL OR to_regclass('auth.users') IS NULL THEN
    RETURN jsonb_build_object('total', 0, 'multi', 0, 'providers', '[]'::jsonb, 'weekly', '[]'::jsonb);
  END IF;

  EXECUTE $q$
    WITH since AS (
      SELECT now() - make_interval(days => $1) AS t
    ), ids AS (
      SELECT i.user_id, i.provider, i.created_at, i.last_sign_in_at
        FROM auth.identities i
        JOIN auth.users u ON u.id = i.user_id
       WHERE NOT COALESCE(u.is_anonymous, false)
         AND u.deleted_at IS NULL
         AND ($2 OR NOT EXISTS (SELECT 1 FROM public.test_accounts t WHERE t.user_id = i.user_id))
    ), everyone AS (
      SELECT count(DISTINCT user_id) AS n FROM ids
    ), prov AS (
      SELECT provider,
             count(DISTINCT user_id) AS users,
             count(DISTINCT user_id) FILTER (WHERE created_at >= (SELECT t FROM since)) AS new_users,
             count(DISTINCT user_id) FILTER (WHERE last_sign_in_at >= now() - interval '7 days') AS active_7d,
             count(DISTINCT user_id) FILTER (WHERE last_sign_in_at >= now() - interval '30 days') AS active_30d
        FROM ids GROUP BY provider
    ), wk AS (
      SELECT (date_trunc('week', created_at AT TIME ZONE 'UTC'))::date AS week, provider,
             count(DISTINCT user_id) AS n
        FROM ids
       WHERE created_at >= (SELECT t FROM since)
       GROUP BY 1, 2
    )
    SELECT jsonb_build_object(
      'total', (SELECT n FROM everyone),
      'multi', (SELECT count(*) FROM (SELECT user_id FROM ids GROUP BY user_id
                                       HAVING count(DISTINCT provider) > 1) m),
      'providers', COALESCE((SELECT jsonb_agg(jsonb_build_object(
                     'provider', p.provider, 'users', p.users, 'new_users', p.new_users,
                     'active_7d', p.active_7d, 'active_30d', p.active_30d,
                     'share', round(100.0 * p.users / GREATEST((SELECT n FROM everyone), 1), 1))
                   ORDER BY p.users DESC, p.provider) FROM prov p), '[]'::jsonb),
      'weekly', COALESCE((SELECT jsonb_agg(jsonb_build_object(
                  'week', w.week, 'provider', w.provider, 'users', w.n)
                ORDER BY w.week, w.provider) FROM wk w), '[]'::jsonb))
  $q$ INTO v_out USING v_days, COALESCE(p_include_test, false);

  RETURN v_out;
END
$_$;

REVOKE ALL ON FUNCTION public.waves_admin_sign_in_methods(integer, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.waves_admin_sign_in_methods(integer, boolean) TO service_role;
