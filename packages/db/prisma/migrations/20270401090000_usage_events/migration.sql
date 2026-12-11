-- Where people go in the app: `screen_viewed` (a route template and the one
-- before it, under the props `screen` and `from`) and `feature_used` (a fixed
-- word under `what`). Templates only, such as group/[id]/settings: no id,
-- name or amount can travel, and the server refuses any value with a digit run.
-- Allowed in waves_track_event the same way as 20261214090000_voice_events,
-- whose body this is, with one change: `screen` and `from` take a template.
-- The hourly caps (200 per install, 300 per address) are unchanged, so a very
-- busy hour drops the tail of its views quietly, as for any other event.
--
-- Then the read side, service role only, test accounts left out unless
-- p_include_test, like the other waves_admin_* functions. A "user" is the
-- profile when signed in, else the install.

ALTER TABLE public.app_events DROP CONSTRAINT app_events_name_known;
ALTER TABLE public.app_events ADD CONSTRAINT app_events_name_known CHECK (name = ANY (ARRAY[
  'app_installed'::text, 'signup_started'::text, 'onboarding_completed'::text, 'premium_viewed'::text,
  'assistant_opened'::text, 'assistant_command'::text, 'assistant_followup_shown'::text,
  'assistant_followup_answered'::text, 'assistant_followup_skipped'::text,
  'assistant_followup_muted'::text, 'assistant_correction'::text, 'assistant_undo'::text,
  'assistant_question_answered'::text, 'assistant_teaser_viewed'::text,
  'voice_clip'::text, 'voice_fix'::text,
  'bot_chat_created'::text, 'bot_member_joined'::text, 'bot_expense_recorded'::text,
  'bot_claim_opened'::text, 'bot_claim_completed'::text,
  'screen_viewed'::text, 'feature_used'::text
]));

CREATE OR REPLACE FUNCTION public.waves_track_event(
  p_install_id uuid,
  p_name text,
  p_platform text DEFAULT NULL,
  p_app_version text DEFAULT NULL,
  p_props jsonb DEFAULT '{}'::jsonb
) RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_profile    uuid;
  v_platform   text;
  v_version    text;
  v_props      jsonb := '{}'::jsonb;
  v_count      integer;
  v_headers    json;
  v_ip         text;
  v_ip_hash    text;
  v_ip_total   integer;
  v_ip_installs integer;
  v_is_install boolean := (p_name = 'app_installed');
BEGIN
  IF p_install_id IS NULL THEN
    RAISE EXCEPTION 'MISSING_INSTALL_ID';
  END IF;
  IF p_name IS NULL OR p_name <> ALL (ARRAY[
       'app_installed', 'signup_started', 'onboarding_completed', 'premium_viewed',
       'assistant_opened', 'assistant_command', 'assistant_followup_shown',
       'assistant_followup_answered', 'assistant_followup_skipped', 'assistant_followup_muted',
       'assistant_correction', 'assistant_undo', 'assistant_question_answered',
       'assistant_teaser_viewed', 'voice_clip', 'voice_fix',
       'screen_viewed', 'feature_used'
     ]) THEN
    RAISE EXCEPTION 'UNKNOWN_EVENT';
  END IF;

  v_platform := CASE WHEN p_platform IN ('ios', 'android', 'web') THEN p_platform END;
  v_version  := CASE WHEN p_app_version ~ '^[0-9A-Za-z.+_-]{1,32}$' THEN p_app_version END;

  -- Only short lowercase words under a known key survive. Whatever else a
  -- client sends — a number, a sentence, a nested object — is dropped.
  IF p_props IS NOT NULL AND jsonb_typeof(p_props) = 'object' THEN
    SELECT COALESCE(jsonb_object_agg(e.key, e.value), '{}'::jsonb)
      INTO v_props
      FROM jsonb_each(p_props) e
     WHERE jsonb_typeof(e.value) = 'string'
       AND (
         (e.key IN ('method', 'variant', 'kind', 'outcome', 'path', 'scope', 'how', 'field', 'what',
                        'engine', 'service', 'os', 'make', 'error', 'ms')
           AND (e.value #>> '{}') ~ '^[a-z0-9_-]{1,32}$')
         -- A route template such as group/[id]/settings: fixed words and [param]
         -- placeholders only, never a digit run, so a real id cannot ride along.
         OR (e.key IN ('screen', 'from')
           AND length(e.value #>> '{}') <= 64
           AND (e.value #>> '{}') ~ '^([a-z0-9_+-]{1,32}|\[\.{0,3}[a-zA-Z]{1,16}\])(/([a-z0-9_+-]{1,32}|\[\.{0,3}[a-zA-Z]{1,16}\]))*$'
           AND (e.value #>> '{}') !~ '[0-9]{3,}')
         OR (e.key IN ('source', 'medium', 'campaign') AND (e.value #>> '{}') ~ '^[a-z0-9_-]{1,40}$')
       );
  END IF;

  SELECT count(*) INTO v_count
    FROM public.app_events
   WHERE install_id = p_install_id
     AND occurred_at > now() - interval '1 hour';
  IF v_count >= 200 THEN
    RETURN false;
  END IF;

  -- Last-resort ceiling: no matter how many addresses, this many installs an
  -- hour is not organic.
  IF v_is_install THEN
    SELECT count(*) INTO v_count
      FROM public.app_events
     WHERE name = 'app_installed'
       AND occurred_at > now() - interval '1 hour';
    IF v_count >= 5000 THEN
      RETURN false;
    END IF;
  END IF;

  -- The caller's address, from the proxy headers PostgREST exposes. Anything
  -- unparseable is "no address", never an error.
  BEGIN
    v_headers := NULLIF(current_setting('request.headers', true), '')::json;
    v_ip := COALESCE(
      NULLIF(btrim(v_headers ->> 'cf-connecting-ip'), ''),
      NULLIF(btrim(split_part(COALESCE(v_headers ->> 'x-forwarded-for', ''), ',', 1)), '')
    );
  EXCEPTION WHEN OTHERS THEN
    v_ip := NULL;
  END;

  IF v_ip IS NOT NULL THEN
    v_ip_hash := encode(sha256(convert_to('waves-app-events-ip-v1:' || left(v_ip, 64), 'UTF8')), 'hex');

    SELECT count(*), count(*) FILTER (WHERE is_install)
      INTO v_ip_total, v_ip_installs
      FROM public.app_event_ip_hits
     WHERE ip_hash = v_ip_hash
       AND at > now() - interval '1 hour';

    -- Over the limit: dropped quietly, and not logged, so a flood cannot
    -- grow this table past the cap per address.
    IF v_ip_total >= 300 OR (v_is_install AND v_ip_installs >= 20) THEN
      RETURN false;
    END IF;

    INSERT INTO public.app_event_ip_hits (ip_hash, is_install) VALUES (v_ip_hash, v_is_install);

    -- Housekeeping: about one call in a hundred sweeps rows older than two days.
    IF random() < 0.01 THEN
      DELETE FROM public.app_event_ip_hits WHERE at < now() - interval '2 days';
    END IF;
  END IF;

  -- profiles.id is the auth user id. A signed-out call, or one whose profile
  -- is not there yet, is recorded without a profile rather than refused.
  SELECT p.id INTO v_profile
    FROM public.profiles p
   WHERE p.id = public.waves_current_profile_id();

  INSERT INTO public.app_events (install_id, profile_id, name, platform, app_version, props)
  VALUES (p_install_id, v_profile, p_name, v_platform, v_version, v_props)
  ON CONFLICT (install_id) WHERE name = 'app_installed' DO NOTHING;

  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count > 0;
END
$$;

REVOKE ALL ON FUNCTION public.waves_track_event(uuid, text, text, text, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.waves_track_event(uuid, text, text, text, jsonb)
  TO anon, authenticated, service_role;

CREATE INDEX IF NOT EXISTS app_events_usage_idx ON public.app_events (occurred_at)
  WHERE name IN ('screen_viewed', 'feature_used');

-- Views and distinct people per screen.
CREATE FUNCTION public.waves_admin_usage_screens(p_days integer DEFAULT 30, p_include_test boolean DEFAULT false)
  RETURNS TABLE(screen text, views bigint, users bigint)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
  SELECT e.props ->> 'screen', count(*), count(DISTINCT COALESCE(e.profile_id::text, e.install_id::text))
    FROM public.app_events e
   WHERE e.name = 'screen_viewed' AND e.props ? 'screen'
     AND e.occurred_at >= now() - make_interval(days => GREATEST(p_days, 1))
     AND (COALESCE(p_include_test, false)
          OR NOT EXISTS (SELECT 1 FROM public.test_accounts t WHERE t.user_id = e.profile_id))
   GROUP BY 1 ORDER BY 2 DESC, 1 LIMIT 100;
$$;

CREATE FUNCTION public.waves_admin_usage_features(p_days integer DEFAULT 30, p_include_test boolean DEFAULT false)
  RETURNS TABLE(what text, uses bigint, users bigint)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
  SELECT e.props ->> 'what', count(*), count(DISTINCT COALESCE(e.profile_id::text, e.install_id::text))
    FROM public.app_events e
   WHERE e.name = 'feature_used' AND e.props ? 'what'
     AND e.occurred_at >= now() - make_interval(days => GREATEST(p_days, 1))
     AND (COALESCE(p_include_test, false)
          OR NOT EXISTS (SELECT 1 FROM public.test_accounts t WHERE t.user_id = e.profile_id))
   GROUP BY 1 ORDER BY 2 DESC, 1 LIMIT 100;
$$;

-- Top screen-to-screen moves. A first view of a session has no `from` and is left out.
CREATE FUNCTION public.waves_admin_usage_paths(p_days integer DEFAULT 30, p_include_test boolean DEFAULT false)
  RETURNS TABLE(from_screen text, to_screen text, moves bigint, users bigint)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
  SELECT e.props ->> 'from', e.props ->> 'screen', count(*),
         count(DISTINCT COALESCE(e.profile_id::text, e.install_id::text))
    FROM public.app_events e
   WHERE e.name = 'screen_viewed' AND e.props ? 'screen' AND e.props ? 'from'
     AND e.occurred_at >= now() - make_interval(days => GREATEST(p_days, 1))
     AND (COALESCE(p_include_test, false)
          OR NOT EXISTS (SELECT 1 FROM public.test_accounts t WHERE t.user_id = e.profile_id))
   GROUP BY 1, 2 ORDER BY 3 DESC, 1, 2 LIMIT 50;
$$;

CREATE FUNCTION public.waves_admin_usage_by_platform(p_days integer DEFAULT 30, p_include_test boolean DEFAULT false)
  RETURNS TABLE(platform text, views bigint, feature_uses bigint, users bigint)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
  SELECT COALESCE(e.platform, 'unknown'),
         count(*) FILTER (WHERE e.name = 'screen_viewed'),
         count(*) FILTER (WHERE e.name = 'feature_used'),
         count(DISTINCT COALESCE(e.profile_id::text, e.install_id::text))
    FROM public.app_events e
   WHERE e.name IN ('screen_viewed', 'feature_used')
     AND e.occurred_at >= now() - make_interval(days => GREATEST(p_days, 1))
     AND (COALESCE(p_include_test, false)
          OR NOT EXISTS (SELECT 1 FROM public.test_accounts t WHERE t.user_id = e.profile_id))
   GROUP BY 1 ORDER BY 2 DESC;
$$;

-- One person: {screens: [{screen, views}], features: [{what, uses}]}, top 15 each.
CREATE FUNCTION public.waves_admin_user_usage(p_user uuid, p_days integer DEFAULT 30) RETURNS jsonb
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
  SELECT jsonb_build_object(
    'screens', COALESCE((SELECT jsonb_agg(jsonb_build_object('screen', s, 'views', n) ORDER BY n DESC, s)
                           FROM (SELECT props ->> 'screen' AS s, count(*) AS n FROM public.app_events
                                  WHERE profile_id = p_user AND name = 'screen_viewed' AND props ? 'screen'
                                    AND occurred_at >= now() - make_interval(days => LEAST(GREATEST(COALESCE(p_days, 30), 1), 365))
                                  GROUP BY 1 ORDER BY 2 DESC, 1 LIMIT 15) x), '[]'::jsonb),
    'features', COALESCE((SELECT jsonb_agg(jsonb_build_object('what', w, 'uses', n) ORDER BY n DESC, w)
                           FROM (SELECT props ->> 'what' AS w, count(*) AS n FROM public.app_events
                                  WHERE profile_id = p_user AND name = 'feature_used' AND props ? 'what'
                                    AND occurred_at >= now() - make_interval(days => LEAST(GREATEST(COALESCE(p_days, 30), 1), 365))
                                  GROUP BY 1 ORDER BY 2 DESC, 1 LIMIT 15) x), '[]'::jsonb));
$$;

REVOKE ALL ON FUNCTION public.waves_admin_usage_screens(integer, boolean) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.waves_admin_usage_features(integer, boolean) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.waves_admin_usage_paths(integer, boolean) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.waves_admin_usage_by_platform(integer, boolean) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.waves_admin_user_usage(uuid, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.waves_admin_usage_screens(integer, boolean) TO service_role;
GRANT EXECUTE ON FUNCTION public.waves_admin_usage_features(integer, boolean) TO service_role;
GRANT EXECUTE ON FUNCTION public.waves_admin_usage_paths(integer, boolean) TO service_role;
GRANT EXECUTE ON FUNCTION public.waves_admin_usage_by_platform(integer, boolean) TO service_role;
GRANT EXECUTE ON FUNCTION public.waves_admin_user_usage(uuid, integer) TO service_role;
