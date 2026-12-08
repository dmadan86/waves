-- OTA update adoption: one row per install (hashed client id), platform, runtime,
-- channel and UTC day, written by the `ota` edge function on every manifest check
-- and read by the admin "App updates" page. No raw device id is stored. RLS on,
-- service_role only.

CREATE TABLE public.ota_checkins (
  day                date NOT NULL,
  client_hash        text NOT NULL,
  platform           text NOT NULL,
  runtime            text NOT NULL,
  channel            text NOT NULL,
  current_update_id  text,
  embedded_update_id text,
  latest_update_id   text,
  latest_message     text,
  latest_created_at  timestamptz,
  checks             integer NOT NULL DEFAULT 1,
  last_seen          timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (day, client_hash, platform, runtime, channel),
  CONSTRAINT ota_checkins_platform_known CHECK (platform = ANY (ARRAY['ios'::text, 'android'::text]))
);

CREATE INDEX ota_checkins_last_seen_idx ON public.ota_checkins (last_seen);

ALTER TABLE public.ota_checkins ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.ota_checkins FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.ota_checkins TO service_role;

-- Every public table carries the view-only-assistant guard (see 20270118090000).
CREATE TRIGGER zz_agent_read_only_guard BEFORE INSERT OR UPDATE OR DELETE OR TRUNCATE ON public.ota_checkins
  FOR EACH STATEMENT EXECUTE FUNCTION public.waves_agent_read_only_guard();

-- Retention: 90 days. Swept daily by pg_cron where it exists (scheduled at the end of this
-- file). pg_cron is not installed by default on a new Supabase project, and that guard skips
-- silently when it is missing, so the check-in write below also prunes on about 1 call in 500:
-- retention holds with or without the cron job. Hand-run form of the schedule, once pg_cron is on:
--   select cron.schedule('waves-prune-ota-checkins', '55 3 * * *', $cron$SELECT public.waves_prune_ota_checkins();$cron$);
CREATE FUNCTION public.waves_prune_ota_checkins() RETURNS integer
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_deleted integer;
BEGIN
  DELETE FROM public.ota_checkins WHERE last_seen < now() - interval '90 days';
  GET DIAGNOSTICS v_deleted = ROW_COUNT;
  RETURN v_deleted;
END
$$;
REVOKE ALL ON FUNCTION public.waves_prune_ota_checkins() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.waves_prune_ota_checkins() TO service_role;

-- The ota function's write: the first check of the day inserts, later ones update.
-- runtime and channel are capped at 128, the same bound the handler validates (SAFE), so
-- distinct accepted values never collapse into one row.
CREATE FUNCTION public.waves_record_ota_checkin(
  p_client_hash text, p_platform text, p_runtime text, p_channel text,
  p_current_update_id text, p_embedded_update_id text,
  p_latest_update_id text, p_latest_message text, p_latest_created_at timestamptz
) RETURNS void
    LANGUAGE sql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
  INSERT INTO public.ota_checkins
    (day, client_hash, platform, runtime, channel, current_update_id, embedded_update_id,
     latest_update_id, latest_message, latest_created_at)
  VALUES ((now() AT TIME ZONE 'UTC')::date, left(p_client_hash, 64), p_platform, left(p_runtime, 128), left(p_channel, 128),
          left(p_current_update_id, 64), left(p_embedded_update_id, 64),
          left(p_latest_update_id, 64), left(p_latest_message, 300), p_latest_created_at)
  ON CONFLICT (day, client_hash, platform, runtime, channel) DO UPDATE
    SET current_update_id = excluded.current_update_id, embedded_update_id = excluded.embedded_update_id,
        latest_update_id = excluded.latest_update_id, latest_message = excluded.latest_message,
        latest_created_at = excluded.latest_created_at,
        checks = public.ota_checkins.checks + 1, last_seen = now();
  -- Opportunistic retention (see waves_prune_ota_checkins); the last_seen index keeps it cheap.
  SELECT public.waves_prune_ota_checkins() WHERE random() < 0.002;
$$;
REVOKE ALL ON FUNCTION public.waves_record_ota_checkin(text, text, text, text, text, text, text, text, timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.waves_record_ota_checkin(text, text, text, text, text, text, text, text, timestamptz) TO service_role;

-- Admin read: each install's most recent check in the last p_days days (max 90).
CREATE FUNCTION public.waves_admin_ota_installs(p_days integer DEFAULT 30) RETURNS jsonb
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
  SELECT COALESCE(jsonb_agg(to_jsonb(x)), '[]'::jsonb) FROM (
    SELECT DISTINCT ON (client_hash, platform, runtime, channel)
           client_hash, platform, runtime, channel, current_update_id, embedded_update_id,
           latest_update_id, latest_message, latest_created_at, last_seen
      FROM public.ota_checkins
     WHERE last_seen >= now() - make_interval(days => least(greatest(COALESCE(p_days, 30), 1), 90))
     ORDER BY client_hash, platform, runtime, channel, last_seen DESC
  ) x;
$$;
REVOKE ALL ON FUNCTION public.waves_admin_ota_installs(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.waves_admin_ota_installs(integer) TO service_role;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    PERFORM cron.unschedule('waves-prune-ota-checkins')
      WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'waves-prune-ota-checkins');
    PERFORM cron.schedule('waves-prune-ota-checkins', '55 3 * * *', $cron$SELECT public.waves_prune_ota_checkins();$cron$);
  END IF;
END
$$;
