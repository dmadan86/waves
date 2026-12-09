-- Who signed in, not just how many. The Sign-ins panel counts people per day
-- from auth.sessions (20270316090000); this lists the people behind a day or a
-- range, so the admin console can drill down from a bar to a name.
--
-- Same source and the same caveat: a sign-in creates a row in auth.sessions,
-- a token refresh does not, and a sign-out deletes the row, so this is a floor.
-- Test accounts are left out unless p_test = 'show'.
-- Dynamic SQL behind to_regclass: CI's bare Postgres has no auth schema.
CREATE OR REPLACE FUNCTION public.waves_admin_sign_in_people(
  p_from date,
  p_to date,
  p_test text DEFAULT NULL::text,
  p_limit integer DEFAULT 200
) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $_$
DECLARE
  v_total bigint := 0;
  v_new   bigint := 0;
  v_guests bigint := 0;
  v_rows  jsonb  := '[]'::jsonb;
  v_from  date   := coalesce(p_from, current_date);
  v_to    date   := coalesce(p_to, current_date);
  v_show_test boolean := lower(btrim(coalesce(p_test, ''))) = 'show';
  v_limit int    := least(greatest(coalesce(p_limit, 200), 1), 1000);
BEGIN
  IF v_to < v_from THEN
    RAISE EXCEPTION 'p_to must not be before p_from';
  END IF;
  IF v_to - v_from > 400 THEN
    RAISE EXCEPTION 'range too long: at most 400 days';
  END IF;
  IF to_regclass('auth.sessions') IS NULL OR to_regclass('auth.users') IS NULL THEN
    RETURN jsonb_build_object('total', 0, 'new', 0, 'guests', 0, 'rows', '[]'::jsonb);
  END IF;

  EXECUTE format(
    $q$
      WITH s AS (
        SELECT s.user_id,
               min(s.created_at) AS first_in,
               max(s.created_at) AS last_in,
               count(*)          AS sessions,
               count(DISTINCT s.created_at::date) AS days
          FROM auth.sessions s
         WHERE s.created_at >= %1$L::date
           AND s.created_at <  %2$L::date + 1
           AND (%3$L OR NOT EXISTS (SELECT 1 FROM public.test_accounts t WHERE t.user_id = s.user_id))
         GROUP BY s.user_id
      ), people AS (
        SELECT s.user_id AS id,
               p.display_name,
               u.email,
               COALESCE(u.is_anonymous, false) AS is_anonymous,
               u.created_at AS signed_up_at,
               (u.created_at >= %1$L::date AND u.created_at < %2$L::date + 1) AS is_new,
               p.country_code,
               s.first_in, s.last_in, s.sessions, s.days,
               EXISTS (SELECT 1 FROM public.test_accounts t WHERE t.user_id = s.user_id) AS is_test,
               (SELECT d.platform FROM public.device_sessions d
                 WHERE d.profile_id = s.user_id
                 ORDER BY d.last_seen_at DESC LIMIT 1) AS platform,
               (SELECT d.app_version FROM public.device_sessions d
                 WHERE d.profile_id = s.user_id AND d.app_version IS NOT NULL
                 ORDER BY d.last_seen_at DESC LIMIT 1) AS app_version
          FROM s
          JOIN auth.users u ON u.id = s.user_id
          LEFT JOIN public.profiles p ON p.id = s.user_id
      )
      SELECT
        (SELECT count(*) FROM people),
        (SELECT count(*) FROM people WHERE is_new),
        (SELECT count(*) FROM people WHERE is_anonymous),
        COALESCE(
          (SELECT jsonb_agg(to_jsonb(t))
             FROM (SELECT * FROM people ORDER BY last_in DESC LIMIT %4$s) t),
          '[]'::jsonb
        )
    $q$,
    v_from,       -- %1$L
    v_to,         -- %2$L
    v_show_test,  -- %3$L
    v_limit       -- %4$s
  )
  INTO v_total, v_new, v_guests, v_rows;

  RETURN jsonb_build_object('total', v_total, 'new', v_new, 'guests', v_guests, 'rows', v_rows);
END
$_$;

-- Admin console only (service role). FROM anon too: Supabase grants new
-- functions to anon directly, which a PUBLIC revoke does not touch.
REVOKE ALL ON FUNCTION public.waves_admin_sign_in_people(date, date, text, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.waves_admin_sign_in_people(date, date, text, integer) TO service_role;
