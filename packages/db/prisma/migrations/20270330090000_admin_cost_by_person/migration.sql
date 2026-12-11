-- Who used how much, and each person's history. The dashboard's "AI receipt
-- cost" card only grouped usage_events by day; these two read-only functions
-- group it by person and show one person's day-by-day activity.
--
-- Same rules as waves_admin_ai_cost: test accounts left out unless
-- p_include_test, service role only (REVOKE by name: Supabase grants new
-- functions to anon directly). Email, sign-up date and sign-ins live in auth.*,
-- which CI's bare Postgres has not got, so they are read by dynamic SQL behind
-- to_regclass, as waves_admin_logins does.

-- Email of one person; NULL when there is no auth schema.
CREATE FUNCTION public.waves_admin_email_of(p_user uuid) RETURNS text
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $_$
DECLARE v text;
BEGIN
  -- Test databases stub auth.users with fewer columns.
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'auth' AND table_name = 'users' AND column_name = 'email') THEN RETURN NULL; END IF;
  EXECUTE 'SELECT email FROM auth.users WHERE id = $1' INTO v USING p_user;
  RETURN v;
END
$_$;
REVOKE ALL ON FUNCTION public.waves_admin_email_of(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.waves_admin_email_of(uuid) TO service_role;

CREATE FUNCTION public.waves_admin_ai_cost_by_user(p_days integer DEFAULT 30, p_include_test boolean DEFAULT false)
  RETURNS TABLE(profile_id uuid, display_name text, email text, currency text, scans bigint,
                input_tokens bigint, output_tokens bigint, cost_minor numeric, last_used_at timestamptz)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
  SELECT u.profile_id,
         p.display_name,
         public.waves_admin_email_of(u.profile_id),
         u.currency::text,
         count(*),
         COALESCE(sum(u.input_tokens), 0)::bigint,
         COALESCE(sum(u.output_tokens), 0)::bigint,
         round(COALESCE(sum(COALESCE((u.metadata ->> 'costMinorExact')::numeric, u.cost_minor)), 0)),
         max(u.created_at)
    FROM public.usage_events u
    LEFT JOIN public.profiles p ON p.id = u.profile_id
   WHERE u.created_at >= current_date - (GREATEST(p_days, 1) - 1)
     AND (COALESCE(p_include_test, false)
          OR NOT EXISTS (SELECT 1 FROM public.test_accounts t WHERE t.user_id = u.profile_id))
   GROUP BY u.profile_id, p.display_name, u.currency
   ORDER BY 8 DESC, 5 DESC, u.profile_id
   LIMIT 100;
$$;
REVOKE ALL ON FUNCTION public.waves_admin_ai_cost_by_user(integer, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.waves_admin_ai_cost_by_user(integer, boolean) TO service_role;

-- One person: {person, days}. days is newest first, only days with activity:
-- sign_ins (auth.sessions), scans + scan_costs (usage_events other than Ask),
-- asks + ask_costs (usage_events kind spending_ask). Costs are per currency.
CREATE FUNCTION public.waves_admin_user_history(p_user uuid, p_days integer DEFAULT 30) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $_$
DECLARE
  v_days int := least(greatest(COALESCE(p_days, 30), 1), 365);
  v_person jsonb;
  v_sessions jsonb := '[]'::jsonb;
  v_rows jsonb;
  v_signed_up timestamptz;
BEGIN
  SELECT jsonb_build_object('id', p.id, 'display_name', p.display_name,
                            'country_code', p.country_code, 'email', public.waves_admin_email_of(p.id),
                            'is_test', EXISTS (SELECT 1 FROM public.test_accounts t WHERE t.user_id = p.id))
    INTO v_person FROM public.profiles p WHERE p.id = p_user;
  IF v_person IS NULL THEN
    RETURN jsonb_build_object('person', NULL, 'days', '[]'::jsonb);
  END IF;
  -- CI's stub auth.users has no created_at; hosted Supabase does.
  IF EXISTS (SELECT 1 FROM information_schema.columns
              WHERE table_schema = 'auth' AND table_name = 'users' AND column_name = 'created_at') THEN
    EXECUTE 'SELECT created_at FROM auth.users WHERE id = $1' INTO v_signed_up USING p_user;
    v_person := v_person || jsonb_build_object('signed_up_at', v_signed_up);
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'auth' AND table_name = 'sessions' AND column_name = 'created_at') THEN
    EXECUTE format(
      $q$SELECT COALESCE(jsonb_agg(jsonb_build_object('day', d, 'n', n)), '[]'::jsonb)
           FROM (SELECT s.created_at::date AS d, count(*) AS n FROM auth.sessions s
                  WHERE s.user_id = %L AND s.created_at >= current_date - %s GROUP BY 1) x$q$,
      p_user, v_days - 1)
    INTO v_sessions;
  END IF;

  WITH u AS (
    SELECT e.created_at::date AS d, (e.kind = 'spending_ask') AS is_ask, e.currency::text AS cur,
           count(*) AS n, round(COALESCE(sum(COALESCE((e.metadata ->> 'costMinorExact')::numeric, e.cost_minor)), 0)) AS cost
      FROM public.usage_events e
     WHERE e.profile_id = p_user AND e.created_at >= current_date - (v_days - 1)
     GROUP BY 1, 2, 3
  ), s AS (
    SELECT (x ->> 'day')::date AS d, (x ->> 'n')::bigint AS n FROM jsonb_array_elements(v_sessions) x
  ), all_days AS (SELECT d FROM u UNION SELECT d FROM s)
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
           'day', a.d,
           'sign_ins', COALESCE((SELECT sum(n) FROM s WHERE s.d = a.d), 0),
           'scans', COALESCE((SELECT sum(n) FROM u WHERE u.d = a.d AND NOT u.is_ask), 0),
           'scan_costs', COALESCE((SELECT jsonb_agg(jsonb_build_object('currency', cur, 'cost_minor', cost::text) ORDER BY cur)
                                     FROM u WHERE u.d = a.d AND NOT u.is_ask), '[]'::jsonb),
           'asks', COALESCE((SELECT sum(n) FROM u WHERE u.d = a.d AND u.is_ask), 0),
           'ask_costs', COALESCE((SELECT jsonb_agg(jsonb_build_object('currency', cur, 'cost_minor', cost::text) ORDER BY cur)
                                     FROM u WHERE u.d = a.d AND u.is_ask), '[]'::jsonb)
         ) ORDER BY a.d DESC), '[]'::jsonb)
    INTO v_rows FROM all_days a;

  RETURN jsonb_build_object('person', v_person, 'days', v_rows);
END
$_$;
REVOKE ALL ON FUNCTION public.waves_admin_user_history(uuid, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.waves_admin_user_history(uuid, integer) TO service_role;

-- The dashboard card agrees with the by-person table: exact cost where recorded.
CREATE OR REPLACE FUNCTION public.waves_admin_ai_cost(p_days integer DEFAULT 30, p_include_test boolean DEFAULT false)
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
    round(COALESCE(sum(COALESCE((u.metadata ->> 'costMinorExact')::numeric, u.cost_minor)), 0))
  FROM public.usage_events u
  WHERE u.created_at >= current_date - (GREATEST(p_days, 1) - 1)
    AND (COALESCE(p_include_test, false)
         OR NOT EXISTS (SELECT 1 FROM public.test_accounts t WHERE t.user_id = u.profile_id))
  GROUP BY 1, 2
  ORDER BY 1 DESC, 2;
$$;
