-- Voice clips say which language tag they asked the recogniser for, so the
-- admin can see language failures (an en-CN phone has no en-CN recogniser).
--
-- 1. waves_track_event allows a `lang` prop: a lowercase BCP-47-ish tag of 2 to
--    15 characters (en-us, ta-in, zh-hans-cn). The body is the one in
--    20270401090000_usage_events with only that rule added.
--    MERGE ORDER: any other migration that re-declares waves_track_event after
--    20270401090000 must be folded into this body, or this one drops its changes.
-- 2. waves_admin_voice_breakdown takes p_dim = 'lang' (old clips: no lang, so
--    they are left out here and shown as "unknown" by the admin page).
-- 3. waves_admin_voice_error_langs: error x language, for the Top errors table.
--
-- Read side only, service role only, test accounts left out unless p_include_test.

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
         -- The BCP-47 tag a voice clip asked the recogniser for: en-us, zh-hans-cn.
         OR (e.key = 'lang'
           AND length(e.value #>> '{}') BETWEEN 2 AND 15
           AND (e.value #>> '{}') ~ '^[a-z]{2,3}(-[a-z0-9]{2,8}){0,2}$')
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


CREATE OR REPLACE FUNCTION public.waves_admin_voice_breakdown(p_dim text, p_days integer DEFAULT 30,
                                                              p_include_test boolean DEFAULT false,
                                                              p_limit integer DEFAULT 10)
  RETURNS TABLE(value text, clips bigint, people bigint, errors bigint)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
  SELECT CASE p_dim WHEN 'platform' THEN COALESCE(e.platform, 'unknown')
                    WHEN 'error' THEN e.props ->> 'error'
                    WHEN 'service' THEN e.props ->> 'service'
                    WHEN 'make' THEN e.props ->> 'make'
                    WHEN 'lang' THEN COALESCE(e.props ->> 'lang', 'unknown') END,
         count(*),
         count(DISTINCT COALESCE(e.profile_id::text, e.install_id::text)),
         count(*) FILTER (WHERE e.props ? 'error')
    FROM public.app_events e
   WHERE e.name = 'voice_clip'
     AND p_dim IN ('platform', 'error', 'service', 'make', 'lang')
     AND (p_dim IN ('platform', 'lang') OR e.props ? p_dim)
     AND e.occurred_at >= now() - make_interval(days => LEAST(GREATEST(COALESCE(p_days, 30), 1), 365))
     AND (COALESCE(p_include_test, false)
          OR NOT EXISTS (SELECT 1 FROM public.test_accounts t WHERE t.user_id = e.profile_id))
   GROUP BY 1 ORDER BY 2 DESC, 1 LIMIT LEAST(GREATEST(COALESCE(p_limit, 10), 1), 50);
$$;

-- Failed clips by error and language; clips without a lang are "unknown".
CREATE FUNCTION public.waves_admin_voice_error_langs(p_days integer DEFAULT 30,
                                                     p_include_test boolean DEFAULT false,
                                                     p_limit integer DEFAULT 20)
  RETURNS TABLE(error text, lang text, clips bigint, people bigint)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
  SELECT e.props ->> 'error', COALESCE(e.props ->> 'lang', 'unknown'), count(*),
         count(DISTINCT COALESCE(e.profile_id::text, e.install_id::text))
    FROM public.app_events e
   WHERE e.name = 'voice_clip' AND e.props ? 'error'
     AND e.occurred_at >= now() - make_interval(days => LEAST(GREATEST(COALESCE(p_days, 30), 1), 365))
     AND (COALESCE(p_include_test, false)
          OR NOT EXISTS (SELECT 1 FROM public.test_accounts t WHERE t.user_id = e.profile_id))
   GROUP BY 1, 2 ORDER BY 3 DESC, 1, 2 LIMIT LEAST(GREATEST(COALESCE(p_limit, 20), 1), 100);
$$;

REVOKE ALL ON FUNCTION public.waves_track_event(uuid, text, text, text, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.waves_track_event(uuid, text, text, text, jsonb)
  TO anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.waves_admin_voice_breakdown(text, integer, boolean, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.waves_admin_voice_error_langs(integer, boolean, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.waves_admin_voice_breakdown(text, integer, boolean, integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.waves_admin_voice_error_langs(integer, boolean, integer) TO service_role;
