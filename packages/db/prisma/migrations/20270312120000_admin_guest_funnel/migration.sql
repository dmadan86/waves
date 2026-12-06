-- Guest funnel for the admin Users page: guests who signed up in the last
-- p_days, and how many of them later linked an email or phone.
--
-- Conversion is not stored as an event. "Continue as guest" makes an anonymous
-- auth user; linking an email or phone flips is_anonymous to false and keeps the
-- id, and GoTrue then adds an identity row whose created_at is later than the
-- user's own. A normal signup gets its identity in the same instant it gets the
-- user, so an identity created more than a minute after the user marks a guest
-- who converted. Test accounts are left out.
CREATE FUNCTION public.waves_admin_guest_funnel(p_days integer DEFAULT 30) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_days int := least(greatest(coalesce(p_days, 30), 1), 365);
  v_guests bigint := 0;
  v_converted bigint := 0;
BEGIN
  IF to_regclass('auth.users') IS NULL OR to_regclass('auth.identities') IS NULL THEN
    RETURN jsonb_build_object('guests', 0, 'converted', 0, 'unavailable', 'no auth schema');
  END IF;
  EXECUTE $q$
    WITH g AS (
      SELECT u.id,
             COALESCE(u.is_anonymous, false) AS still_guest,
             EXISTS (
               SELECT 1 FROM auth.identities i
                WHERE i.user_id = u.id AND i.created_at > u.created_at + interval '1 minute'
             ) AS linked
        FROM auth.users u
       WHERE u.created_at >= now() - make_interval(days => $1)
         AND NOT EXISTS (SELECT 1 FROM public.test_accounts t WHERE t.user_id = u.id)
    )
    SELECT count(*) FILTER (WHERE still_guest OR linked),
           count(*) FILTER (WHERE NOT still_guest AND linked)
      FROM g
  $q$ INTO v_guests, v_converted USING v_days;
  RETURN jsonb_build_object('guests', v_guests, 'converted', v_converted);
END;
$$;
REVOKE ALL ON FUNCTION public.waves_admin_guest_funnel(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.waves_admin_guest_funnel(integer) TO service_role;
