-- Watch and home-screen widget usage for the admin console, on the Voice usage
-- page. One set of functions, asked about one source at a time:
--
--   p_source = 'watch'   captures with parsed->>'source' = 'watch' (the phone
--                        bridge files every watch entry), and the app event
--                        feature_used what=watch_paired: at most one a day per
--                        install, sent when the phone hears from its watch app.
--   p_source = 'widget'  captures with parsed->>'source' = 'widget' (a widget,
--                        tile or control tap, and the Android silent voice
--                        drop), and feature_used what=widget_tap, one per tap
--                        that opened the app, props kind = speak | scan |
--                        gallery | capture | other.
--
-- The "signal" columns read those events; they start at the phone release that
-- sends them, so they are empty before it. The capture columns cover all time.
--
-- An entry is a capture of that source that was not dismissed: deleted_at is
-- null, or it was filed to the personal ledger (filing closes the draft with a
-- soft delete, and the personal record keeps the draft's id). An entry is
-- "made an expense" when it was assigned to a group expense (status 'assigned'
-- or assigned_expense_id) or filed to the personal ledger. A voice entry
-- carries parsed ? 'voiceTranscript'.
--
-- A "person" is the profile when signed in, else the install, as in the
-- waves_admin_voice_* functions of 20270402090000_admin_voice_usage. Read side
-- only, service role only, test accounts left out unless p_include_test,
-- p_days clamped to 1..365, an unknown p_source returns zeros or no rows.
--
-- Index: the events reads filter name = 'feature_used' AND occurred_at, which is
-- app_events_name_occurred_at_idx. Captures of a source are few, and the admin
-- page reads them a handful of times per view, so no new index.

-- One row of headline counts.
CREATE FUNCTION public.waves_admin_source_summary(p_source text, p_days integer DEFAULT 30,
                                                  p_include_test boolean DEFAULT false)
  RETURNS TABLE(signal_people bigint, signal_people_all bigint, signal_events bigint,
                senders bigint, senders_all bigint, entries bigint, voice_entries bigint,
                made_expense bigint)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
  WITH span AS (
    SELECT now() - make_interval(days => LEAST(GREATEST(COALESCE(p_days, 30), 1), 365)) AS since
  ), sig AS (
    SELECT CASE p_source WHEN 'watch' THEN 'watch_paired' WHEN 'widget' THEN 'widget_tap' END AS what
  ), ev AS (
    SELECT e.occurred_at AS at, COALESCE(e.profile_id::text, e.install_id::text) AS who
      FROM public.app_events e, sig
     WHERE e.name = 'feature_used' AND e.props ->> 'what' = sig.what
       AND (COALESCE(p_include_test, false)
            OR NOT EXISTS (SELECT 1 FROM public.test_accounts t WHERE t.user_id = e.profile_id))
  ), cap AS (
    SELECT c.created_at AS at, c.owner_user_id::text AS who,
           c.parsed ? 'voiceTranscript' AS voice,
           (c.status = 'assigned' OR c.assigned_expense_id IS NOT NULL OR pr.id IS NOT NULL) AS made
      FROM public.captures c
      LEFT JOIN public.personal_records pr
        ON pr.id = c.id AND pr.owner_user_id = c.owner_user_id AND pr.deleted_at IS NULL
     WHERE p_source IN ('watch', 'widget')
       AND c.parsed ->> 'source' = p_source
       AND (c.deleted_at IS NULL OR pr.id IS NOT NULL)
       AND (COALESCE(p_include_test, false)
            OR NOT EXISTS (SELECT 1 FROM public.test_accounts t WHERE t.user_id = c.owner_user_id))
  )
  SELECT (SELECT count(DISTINCT ev.who) FROM ev, span WHERE ev.at >= span.since),
         (SELECT count(DISTINCT u.who) FROM (SELECT who FROM ev UNION SELECT who FROM cap) u),
         (SELECT count(*) FROM ev, span WHERE ev.at >= span.since),
         (SELECT count(DISTINCT cap.who) FROM cap, span WHERE cap.at >= span.since),
         (SELECT count(DISTINCT cap.who) FROM cap),
         (SELECT count(*) FROM cap, span WHERE cap.at >= span.since),
         (SELECT count(*) FROM cap, span WHERE cap.at >= span.since AND cap.voice),
         (SELECT count(*) FROM cap, span WHERE cap.at >= span.since AND cap.made);
$$;

-- Per UTC day, every day of the window (zeros included): people sending the
-- signal event, people with an entry, entries and voice entries.
CREATE FUNCTION public.waves_admin_source_daily(p_source text, p_days integer DEFAULT 30,
                                                p_include_test boolean DEFAULT false)
  RETURNS TABLE(day date, signal_people bigint, senders bigint, entries bigint,
                voice_entries bigint)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
  WITH span AS (
    SELECT LEAST(GREATEST(COALESCE(p_days, 30), 1), 365) AS n
  ), first_day AS (
    SELECT ((now() AT TIME ZONE 'UTC')::date - (span.n - 1)) AS d FROM span
  ), sig AS (
    SELECT CASE p_source WHEN 'watch' THEN 'watch_paired' WHEN 'widget' THEN 'widget_tap' END AS what
  ), ev AS (
    SELECT (e.occurred_at AT TIME ZONE 'UTC')::date AS d,
           COALESCE(e.profile_id::text, e.install_id::text) AS who
      FROM public.app_events e, sig, first_day f
     WHERE e.name = 'feature_used' AND e.props ->> 'what' = sig.what
       AND e.occurred_at >= f.d::timestamp AT TIME ZONE 'UTC'
       AND (COALESCE(p_include_test, false)
            OR NOT EXISTS (SELECT 1 FROM public.test_accounts t WHERE t.user_id = e.profile_id))
  ), cap AS (
    SELECT (c.created_at AT TIME ZONE 'UTC')::date AS d, c.owner_user_id AS who,
           c.parsed ? 'voiceTranscript' AS voice
      FROM public.captures c
      CROSS JOIN first_day f
      LEFT JOIN public.personal_records pr
        ON pr.id = c.id AND pr.owner_user_id = c.owner_user_id AND pr.deleted_at IS NULL
     WHERE c.parsed ->> 'source' = p_source
       AND c.created_at >= f.d::timestamp AT TIME ZONE 'UTC'
       AND (c.deleted_at IS NULL OR pr.id IS NOT NULL)
       AND (COALESCE(p_include_test, false)
            OR NOT EXISTS (SELECT 1 FROM public.test_accounts t WHERE t.user_id = c.owner_user_id))
  )
  SELECT g.d::date,
         (SELECT count(DISTINCT ev.who) FROM ev WHERE ev.d = g.d::date),
         (SELECT count(DISTINCT cap.who) FROM cap WHERE cap.d = g.d::date),
         (SELECT count(*) FROM cap WHERE cap.d = g.d::date),
         (SELECT count(*) FROM cap WHERE cap.d = g.d::date AND cap.voice)
    FROM first_day f,
         generate_series(f.d, (now() AT TIME ZONE 'UTC')::date, interval '1 day') AS g(d)
   WHERE p_source IN ('watch', 'widget')
   ORDER BY 1;
$$;

-- People and entries by a dimension, top p_limit (1..50):
--   platform  the event's platform; for an entry, the owner's latest app event's
--             (for the watch, ios is an Apple Watch and android a Wear OS one)
--   version   the event's app_version; for an entry, the owner's latest app event's
--   kind      the widget_tap kind (events only; entries have no kind)
-- Anything else returns no rows.
CREATE FUNCTION public.waves_admin_source_breakdown(p_source text, p_dim text,
                                                    p_days integer DEFAULT 30,
                                                    p_include_test boolean DEFAULT false,
                                                    p_limit integer DEFAULT 10)
  RETURNS TABLE(value text, signal_people bigint, signal_events bigint, senders bigint,
                entries bigint)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
  WITH span AS (
    SELECT now() - make_interval(days => LEAST(GREATEST(COALESCE(p_days, 30), 1), 365)) AS since
  ), sig AS (
    SELECT CASE p_source WHEN 'watch' THEN 'watch_paired' WHEN 'widget' THEN 'widget_tap' END AS what
  ), ev AS (
    SELECT CASE p_dim WHEN 'platform' THEN COALESCE(e.platform, 'unknown')
                      WHEN 'version' THEN COALESCE(e.app_version, 'unknown')
                      WHEN 'kind' THEN COALESCE(e.props ->> 'kind', 'unknown') END AS value,
           COALESCE(e.profile_id::text, e.install_id::text) AS who
      FROM public.app_events e, sig, span
     WHERE e.name = 'feature_used' AND e.props ->> 'what' = sig.what
       AND e.occurred_at >= span.since
       AND (COALESCE(p_include_test, false)
            OR NOT EXISTS (SELECT 1 FROM public.test_accounts t WHERE t.user_id = e.profile_id))
  ), cap AS (
    SELECT c.owner_user_id AS who
      FROM public.captures c
      CROSS JOIN span
      LEFT JOIN public.personal_records pr
        ON pr.id = c.id AND pr.owner_user_id = c.owner_user_id AND pr.deleted_at IS NULL
     WHERE p_dim IN ('platform', 'version')
       AND c.parsed ->> 'source' = p_source
       AND c.created_at >= span.since
       AND (c.deleted_at IS NULL OR pr.id IS NOT NULL)
       AND (COALESCE(p_include_test, false)
            OR NOT EXISTS (SELECT 1 FROM public.test_accounts t WHERE t.user_id = c.owner_user_id))
  ), owner_last AS (
    -- Each owner's newest app event, looked up once per owner, not per entry.
    SELECT o.who,
           CASE p_dim WHEN 'platform' THEN COALESCE(l.platform, 'unknown')
                      ELSE COALESCE(l.app_version, 'unknown') END AS value
      FROM (SELECT DISTINCT who FROM cap) o
      LEFT JOIN LATERAL (
        SELECT a.platform, a.app_version FROM public.app_events a
         WHERE a.profile_id = o.who ORDER BY a.occurred_at DESC LIMIT 1) l ON true
  ), agg AS (
    SELECT ev.value, count(DISTINCT ev.who) AS signal_people, count(*) AS signal_events,
           0::bigint AS senders, 0::bigint AS entries
      FROM ev GROUP BY ev.value
    UNION ALL
    SELECT ol.value, 0, 0, count(DISTINCT cap.who), count(*)
      FROM cap JOIN owner_last ol ON ol.who = cap.who GROUP BY ol.value
  )
  SELECT r.value, sum(r.signal_people)::bigint, sum(r.signal_events)::bigint,
         sum(r.senders)::bigint, sum(r.entries)::bigint
    FROM agg r
   WHERE p_source IN ('watch', 'widget') AND p_dim IN ('platform', 'version', 'kind')
   GROUP BY r.value
   ORDER BY 2 DESC, 4 DESC, 5 DESC, 1
   LIMIT LEAST(GREATEST(COALESCE(p_limit, 10), 1), 50);
$$;

REVOKE ALL ON FUNCTION public.waves_admin_source_summary(text, integer, boolean) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.waves_admin_source_daily(text, integer, boolean) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.waves_admin_source_breakdown(text, text, integer, boolean, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.waves_admin_source_summary(text, integer, boolean) TO service_role;
GRANT EXECUTE ON FUNCTION public.waves_admin_source_daily(text, integer, boolean) TO service_role;
GRANT EXECUTE ON FUNCTION public.waves_admin_source_breakdown(text, text, integer, boolean, integer) TO service_role;
