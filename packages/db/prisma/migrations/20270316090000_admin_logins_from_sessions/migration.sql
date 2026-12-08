-- The Sign-ins panel read auth.audit_log_entries, which this project never writes
-- (0 rows ever: Supabase sends auth audit events to its log stream instead).
-- Count people who started a session each day instead: every sign-in creates a
-- row in auth.sessions, token refreshes do not. Distinct people, because one
-- account can open dozens of sessions in a day while testing. Sessions removed
-- by a sign-out drop out, so this is a floor. Test accounts stay excluded.
-- Dynamic SQL behind to_regclass: CI's bare Postgres has no auth schema.
CREATE OR REPLACE FUNCTION public.waves_admin_logins(p_days integer DEFAULT 30) RETURNS TABLE(day date, sign_ins bigint)
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $_$
BEGIN
  IF to_regclass('auth.sessions') IS NULL THEN
    RETURN;
  END IF;

  RETURN QUERY EXECUTE format(
    $q$
      SELECT s.created_at::date AS day, count(DISTINCT s.user_id)::bigint
        FROM auth.sessions s
       WHERE s.created_at >= current_date - (%s - 1)
         AND NOT EXISTS (SELECT 1 FROM public.test_accounts t WHERE t.user_id = s.user_id)
       GROUP BY 1
       ORDER BY 1 DESC
    $q$,
    GREATEST(p_days, 1)
  );
END
$_$;

-- Admin console only (service role), as before.
REVOKE ALL ON FUNCTION public.waves_admin_logins(p_days integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.waves_admin_logins(p_days integer) TO service_role;
