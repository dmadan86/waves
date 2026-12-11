-- Notifications for the admin console: who has them on, on which devices, what
-- was sent and whether it went out. Read side only, nothing new is collected.
--
-- What each notifications.push_status means, as notify-fanout leaves it:
--
--   sent        Expo accepted the message (waves_finish_push). The furthest this
--               layer can see, so it is what "delivered" means here.
--   failed, push_attempts = 0
--               no device: waves_claim_push_notifications found no live push
--               token for the person and closed the row without trying. A
--               decision, not an error; push_attempts is left alone on purpose.
--   failed, push_attempts > 0
--               a real failure: there was a token, and Expo refused the message
--               or could not be reached (waves_finish_push counts each try and
--               retries up to 3). Rows still waiting on a retry are counted too.
--   suppressed  the person switched that kind off, muted the group, or the bill
--               a reminder was about is already paid.
--   NULL/queued not sent yet, or never: the claim skips rows older than 2 days.
--
-- So "no token" is read from the row itself, not guessed from today's tokens.
-- One exception: a row that failed with a token and later lost the token on a
-- retry keeps push_attempts > 0, and counts as a real failure.
--
-- A live token: revoked_at and invalidated_at both null. read_at is never set
-- (the Inbox screen is gone), so there is no read rate.
--
-- Service role only, test accounts left out unless p_include_test, p_days
-- clamped to 1..365, like the waves_admin_usage_* functions of
-- 20270401090000_usage_events. Tokens and install secrets never leave: only
-- counts, a platform word and a device model with any owner's name cut off.
--
-- No new index: notifications is a few thousand rows a month, and an index
-- here would also have to go into schema.prisma.

-- A device name cut to its model. Old app versions sent the phone's own name
-- ("Raj's iPhone", "iPhone de Raj"), so anything up to an apostrophe and any
-- "de / von / of <name>" tail goes; what is left keeps only plain model
-- characters, at most 40.
CREATE FUNCTION public.waves_admin_notif_model(p_name text) RETURNS text
    LANGUAGE sql IMMUTABLE
    SET search_path TO 'public', 'pg_temp'
    AS $$
  SELECT COALESCE(NULLIF(left(btrim(regexp_replace(
           regexp_replace(
             regexp_replace(COALESCE(p_name, ''), '^.*[''’`ʼ]s?\s*', ''),
             '\s+(de|di|da|do|du|del|von|van|of)\s.*$', '', 'i'),
           '[^A-Za-z0-9 ()+.,_-]', '', 'g')), 40), ''), 'unknown');
$$;

-- One row of headline counts for the window.
--   people_on         people with a live token now
--   active_people     people seen on a device in the window (device_sessions)
--   active_people_on  of those, how many have a live token
CREATE FUNCTION public.waves_admin_notif_summary(p_days integer DEFAULT 30, p_include_test boolean DEFAULT false)
  RETURNS TABLE(people_on bigint, active_people bigint, active_people_on bigint,
                created bigint, delivered bigint, failed_with_token bigint, no_token bigint,
                suppressed bigint, not_sent bigint, emails_sent bigint)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
  WITH span AS (
    SELECT now() - make_interval(days => LEAST(GREATEST(COALESCE(p_days, 30), 1), 365)) AS since
  ), live AS (
    SELECT DISTINCT t.profile_id
      FROM public.push_tokens t
     WHERE t.revoked_at IS NULL AND t.invalidated_at IS NULL
       AND (COALESCE(p_include_test, false)
            OR NOT EXISTS (SELECT 1 FROM public.test_accounts x WHERE x.user_id = t.profile_id))
  ), active AS (
    SELECT DISTINCT d.profile_id
      FROM public.device_sessions d, span
     WHERE d.last_seen_at >= span.since
       AND (COALESCE(p_include_test, false)
            OR NOT EXISTS (SELECT 1 FROM public.test_accounts x WHERE x.user_id = d.profile_id))
  ), sent AS (
    SELECT n.push_status::text AS push, n.push_attempts AS tries, n.email_status::text AS email
      FROM public.notifications n, span
     WHERE n.created_at >= span.since
       AND (COALESCE(p_include_test, false)
            OR NOT EXISTS (SELECT 1 FROM public.test_accounts x WHERE x.user_id = n.profile_id))
  )
  SELECT (SELECT count(*) FROM live),
         (SELECT count(*) FROM active),
         (SELECT count(*) FROM active a WHERE a.profile_id IN (SELECT profile_id FROM live)),
         (SELECT count(*) FROM sent),
         (SELECT count(*) FROM sent WHERE push IN ('sent', 'delivered')),
         (SELECT count(*) FROM sent WHERE push = 'failed' AND tries > 0),
         (SELECT count(*) FROM sent WHERE push = 'failed' AND tries = 0),
         (SELECT count(*) FROM sent WHERE push = 'suppressed'),
         (SELECT count(*) FROM sent WHERE push IS NULL OR push = 'queued'),
         (SELECT count(*) FROM sent WHERE email IN ('sent', 'delivered'));
$$;

-- Per UTC day, every day of the window (zeros included).
CREATE FUNCTION public.waves_admin_notif_daily(p_days integer DEFAULT 30, p_include_test boolean DEFAULT false)
  RETURNS TABLE(day date, created bigint, delivered bigint, failed_with_token bigint, no_token bigint)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
  WITH span AS (
    SELECT LEAST(GREATEST(COALESCE(p_days, 30), 1), 365) AS n
  ), ev AS (
    SELECT (x.created_at AT TIME ZONE 'UTC')::date AS d, x.push_status::text AS push,
           x.push_attempts AS tries
      FROM public.notifications x, span
     WHERE x.created_at >= ((now() AT TIME ZONE 'UTC')::date - (span.n - 1))::timestamp AT TIME ZONE 'UTC'
       AND (COALESCE(p_include_test, false)
            OR NOT EXISTS (SELECT 1 FROM public.test_accounts t WHERE t.user_id = x.profile_id))
  )
  SELECT g.d::date,
         count(ev.d),
         count(ev.d) FILTER (WHERE ev.push IN ('sent', 'delivered')),
         count(ev.d) FILTER (WHERE ev.push = 'failed' AND ev.tries > 0),
         count(ev.d) FILTER (WHERE ev.push = 'failed' AND ev.tries = 0)
    FROM span,
         generate_series((now() AT TIME ZONE 'UTC')::date - (span.n - 1),
                         (now() AT TIME ZONE 'UTC')::date, interval '1 day') AS g(d)
    LEFT JOIN ev ON ev.d = g.d::date
   GROUP BY g.d ORDER BY g.d;
$$;

-- Per notification kind.
CREATE FUNCTION public.waves_admin_notif_by_kind(p_days integer DEFAULT 30, p_include_test boolean DEFAULT false)
  RETURNS TABLE(kind text, created bigint, people bigint, delivered bigint, failed_with_token bigint,
                no_token bigint, suppressed bigint, emails_sent bigint)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
  SELECT n.kind,
         count(*),
         count(DISTINCT n.profile_id),
         count(*) FILTER (WHERE n.push_status::text IN ('sent', 'delivered')),
         count(*) FILTER (WHERE n.push_status::text = 'failed' AND n.push_attempts > 0),
         count(*) FILTER (WHERE n.push_status::text = 'failed' AND n.push_attempts = 0),
         count(*) FILTER (WHERE n.push_status::text = 'suppressed'),
         count(*) FILTER (WHERE n.email_status::text IN ('sent', 'delivered'))
    FROM public.notifications n
   WHERE n.created_at >= now() - make_interval(days => LEAST(GREATEST(COALESCE(p_days, 30), 1), 365))
     AND (COALESCE(p_include_test, false)
          OR NOT EXISTS (SELECT 1 FROM public.test_accounts t WHERE t.user_id = n.profile_id))
   GROUP BY 1 ORDER BY 2 DESC, 1 LIMIT 100;
$$;

-- Live tokens by a dimension, now (not windowed): a token is a current fact.
--   platform     ios | android | web
--   model        platform plus the device model, owner's name cut off
--   app_version  the app version of the devices of people with a live token,
--                from device_sessions (one row per signed-in device)
-- Anything else returns no rows. Top p_limit (1..50).
CREATE FUNCTION public.waves_admin_notif_devices(p_dim text, p_include_test boolean DEFAULT false,
                                                 p_limit integer DEFAULT 15)
  RETURNS TABLE(value text, devices bigint, people bigint)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
  WITH live AS (
    SELECT t.profile_id, t.platform::text AS platform, t.device_name
      FROM public.push_tokens t
     WHERE t.revoked_at IS NULL AND t.invalidated_at IS NULL
       AND (COALESCE(p_include_test, false)
            OR NOT EXISTS (SELECT 1 FROM public.test_accounts x WHERE x.user_id = t.profile_id))
  ), rows_ AS (
    SELECT lower(l.platform) AS value, l.profile_id FROM live l WHERE p_dim = 'platform'
    UNION ALL
    SELECT lower(l.platform) || ' · ' || public.waves_admin_notif_model(l.device_name), l.profile_id
      FROM live l WHERE p_dim = 'model'
    UNION ALL
    SELECT COALESCE(NULLIF(d.app_version, ''), 'unknown'), d.profile_id
      FROM public.device_sessions d
     WHERE p_dim = 'app_version'
       AND d.revoked_at IS NULL
       AND d.profile_id IN (SELECT profile_id FROM live)
  )
  SELECT r.value, count(*), count(DISTINCT r.profile_id)
    FROM rows_ r
   GROUP BY 1 ORDER BY 2 DESC, 1
   LIMIT LEAST(GREATEST(COALESCE(p_limit, 15), 1), 50);
$$;

-- One person: {devices: [{platform, model, last_seen_at}], created, delivered,
-- failed_with_token, no_token in the window, last_delivered_at over all time}.
CREATE FUNCTION public.waves_admin_user_notif(p_user uuid, p_days integer DEFAULT 30) RETURNS jsonb
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
  WITH w AS (
    SELECT now() - make_interval(days => LEAST(GREATEST(COALESCE(p_days, 30), 1), 365)) AS since
  ), mine AS (
    SELECT n.created_at, n.push_status::text AS push, n.push_attempts AS tries
      FROM public.notifications n WHERE n.profile_id = p_user
  )
  SELECT jsonb_build_object(
    'devices', COALESCE((SELECT jsonb_agg(jsonb_build_object(
                                  'platform', lower(t.platform::text),
                                  'model', public.waves_admin_notif_model(t.device_name),
                                  'last_seen_at', t.last_seen_at) ORDER BY t.last_seen_at DESC)
                           FROM public.push_tokens t
                          WHERE t.profile_id = p_user
                            AND t.revoked_at IS NULL AND t.invalidated_at IS NULL), '[]'::jsonb),
    'created', (SELECT count(*) FROM mine, w WHERE mine.created_at >= w.since),
    'delivered', (SELECT count(*) FROM mine, w
                   WHERE mine.created_at >= w.since AND mine.push IN ('sent', 'delivered')),
    'failed_with_token', (SELECT count(*) FROM mine, w
                           WHERE mine.created_at >= w.since AND mine.push = 'failed' AND mine.tries > 0),
    'no_token', (SELECT count(*) FROM mine, w
                  WHERE mine.created_at >= w.since AND mine.push = 'failed' AND mine.tries = 0),
    'last_delivered_at', (SELECT max(created_at) FROM mine WHERE push IN ('sent', 'delivered')));
$$;

REVOKE ALL ON FUNCTION public.waves_admin_notif_model(text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.waves_admin_notif_summary(integer, boolean) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.waves_admin_notif_daily(integer, boolean) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.waves_admin_notif_by_kind(integer, boolean) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.waves_admin_notif_devices(text, boolean, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.waves_admin_user_notif(uuid, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.waves_admin_notif_model(text) TO service_role;
GRANT EXECUTE ON FUNCTION public.waves_admin_notif_summary(integer, boolean) TO service_role;
GRANT EXECUTE ON FUNCTION public.waves_admin_notif_daily(integer, boolean) TO service_role;
GRANT EXECUTE ON FUNCTION public.waves_admin_notif_by_kind(integer, boolean) TO service_role;
GRANT EXECUTE ON FUNCTION public.waves_admin_notif_devices(text, boolean, integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.waves_admin_user_notif(uuid, integer) TO service_role;
