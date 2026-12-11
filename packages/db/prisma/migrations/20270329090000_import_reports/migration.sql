-- Failed-import reports: a file that would not import, sent by its owner so the
-- team can fix the reader.
--
-- Opt-in per failure: the app sends nothing until the person taps "Send this
-- file to help fix it" on the error. Text files (CSV, OFX/QFX, JSON, and a
-- spreadsheet's cells as CSV) are redacted on the phone first and again by the
-- `import-report` edge function; PDFs and photos cannot be and are sent as they
-- are, which the button says.
--
-- The file itself is in R2 under `import-reports/<profile>/<id>.<ext>`, written
-- by the edge function only. This table holds what is needed to find and triage
-- it. Every row expires 30 days after it was sent: `waves_import_reports_expire`
-- deletes due rows (daily by pg_cron where it exists, and on every storage-sweep
-- run), and deleting a row for any reason (expiry, the admin's "delete now", an
-- account erasure cascading) queues its R2 key in `import_report_orphans`, which
-- `storage-sweep` drains, because only an edge function holds an R2 credential.
--
-- Nothing here is readable by a client. RLS is on with no policies, the tables
-- are revoked from anon and authenticated by name (in Supabase, REVOKE FROM
-- PUBLIC does not stop them: default privileges grant them directly), and every
-- function is SECURITY DEFINER, revoked from PUBLIC, anon and authenticated, and
-- granted to service_role alone.

CREATE TYPE public.import_report_source AS ENUM ('statement', 'group', 'money_manager');
CREATE TYPE public.import_report_status AS ENUM ('new', 'investigating', 'fixed', 'wontfix');

CREATE TABLE public.import_reports (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_id    uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at    timestamptz NOT NULL DEFAULT now(),
  source        public.import_report_source NOT NULL,
  file_name     text NOT NULL CHECK (char_length(file_name) BETWEEN 1 AND 80),
  mime          text NOT NULL CHECK (char_length(mime) BETWEEN 1 AND 60),
  size_bytes    integer NOT NULL CHECK (size_bytes BETWEEN 1 AND 10485760),
  sha256        text NOT NULL CHECK (sha256 ~ '^[0-9a-f]{64}$'),
  redacted      boolean NOT NULL DEFAULT false,
  error_stage   text CHECK (char_length(error_stage) <= 40),
  error_code    text CHECK (char_length(error_code) <= 60),
  error_message text CHECK (char_length(error_message) <= 300),
  app_version   text CHECK (char_length(app_version) <= 40),
  platform      text CHECK (char_length(platform) <= 20),
  locale        text CHECK (char_length(locale) <= 20),
  r2_key        text NOT NULL UNIQUE CHECK (r2_key LIKE 'import-reports/%'),
  status        public.import_report_status NOT NULL DEFAULT 'new',
  admin_note    text CHECK (char_length(admin_note) <= 2000),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  expires_at    timestamptz NOT NULL DEFAULT (now() + interval '30 days'),
  CONSTRAINT import_reports_profile_sha_key UNIQUE (profile_id, sha256)
);
CREATE INDEX import_reports_created_idx ON public.import_reports (created_at DESC);
CREATE INDEX import_reports_expires_idx ON public.import_reports (expires_at);

ALTER TABLE public.import_reports ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.import_reports FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.import_reports TO service_role;

-- R2 keys whose row is gone and whose object may still exist.
CREATE TABLE public.import_report_orphans (
  r2_key    text PRIMARY KEY CHECK (r2_key LIKE 'import-reports/%'),
  queued_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.import_report_orphans ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.import_report_orphans FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.import_report_orphans TO service_role;

-- Every public table carries the view-only-assistant guard (see 20270118090000).
CREATE TRIGGER zz_agent_read_only_guard BEFORE INSERT OR UPDATE OR DELETE OR TRUNCATE ON public.import_reports
  FOR EACH STATEMENT EXECUTE FUNCTION public.waves_agent_read_only_guard();
CREATE TRIGGER zz_agent_read_only_guard BEFORE INSERT OR UPDATE OR DELETE OR TRUNCATE ON public.import_report_orphans
  FOR EACH STATEMENT EXECUTE FUNCTION public.waves_agent_read_only_guard();

CREATE FUNCTION public.waves_import_report_queue_orphan() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
BEGIN
  INSERT INTO public.import_report_orphans (r2_key) VALUES (OLD.r2_key)
  ON CONFLICT (r2_key) DO NOTHING;
  RETURN OLD;
END;
$$;
REVOKE ALL ON FUNCTION public.waves_import_report_queue_orphan() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER import_reports_queue_orphan
  AFTER DELETE ON public.import_reports
  FOR EACH ROW EXECUTE FUNCTION public.waves_import_report_queue_orphan();

-- The edge function: one row per (person, file hash). A second send of the same
-- file returns the first row with duplicate = true and nothing is stored again.
CREATE FUNCTION public.waves_import_report_create(
  p_profile_id uuid,
  p_source text,
  p_file_name text,
  p_mime text,
  p_size_bytes integer,
  p_sha256 text,
  p_redacted boolean,
  p_error_stage text,
  p_error_code text,
  p_error_message text,
  p_app_version text,
  p_platform text,
  p_locale text,
  p_ext text
) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_id uuid := gen_random_uuid();
  v_existing uuid;
  v_ext text := lower(COALESCE(nullif(p_ext, ''), 'bin'));
BEGIN
  IF v_ext !~ '^[a-z0-9]{1,5}$' THEN
    RAISE EXCEPTION 'bad extension' USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.import_reports (
    id, profile_id, source, file_name, mime, size_bytes, sha256, redacted,
    error_stage, error_code, error_message, app_version, platform, locale, r2_key
  ) VALUES (
    v_id, p_profile_id, p_source::public.import_report_source, p_file_name, p_mime,
    p_size_bytes, lower(p_sha256), COALESCE(p_redacted, false),
    left(nullif(p_error_stage, ''), 40), left(nullif(p_error_code, ''), 60),
    left(nullif(p_error_message, ''), 300), left(nullif(p_app_version, ''), 40),
    left(nullif(p_platform, ''), 20), left(nullif(p_locale, ''), 20),
    'import-reports/' || p_profile_id::text || '/' || v_id::text || '.' || v_ext
  )
  ON CONFLICT ON CONSTRAINT import_reports_profile_sha_key DO NOTHING;

  IF FOUND THEN
    RETURN jsonb_build_object(
      'id', v_id,
      'r2_key', 'import-reports/' || p_profile_id::text || '/' || v_id::text || '.' || v_ext,
      'duplicate', false
    );
  END IF;

  SELECT id INTO v_existing FROM public.import_reports
   WHERE profile_id = p_profile_id AND sha256 = lower(p_sha256);
  RETURN jsonb_build_object('id', v_existing, 'r2_key', NULL, 'duplicate', true);
END;
$$;
REVOKE ALL ON FUNCTION public.waves_import_report_create(uuid, text, text, text, integer, text, boolean, text, text, text, text, text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.waves_import_report_create(uuid, text, text, text, integer, text, boolean, text, text, text, text, text, text, text) TO service_role;

-- The edge function, when the R2 upload failed after the row was made: take the
-- row back so a retry is not refused as a duplicate. The key is queued anyway.
CREATE FUNCTION public.waves_import_report_forget(p_id uuid) RETURNS void
    LANGUAGE sql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
  DELETE FROM public.import_reports WHERE id = p_id;
$$;
REVOKE ALL ON FUNCTION public.waves_import_report_forget(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.waves_import_report_forget(uuid) TO service_role;

-- Delete every report past its 30 days. Their keys are queued for storage-sweep.
CREATE FUNCTION public.waves_import_reports_expire() RETURNS integer
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_count integer;
BEGIN
  DELETE FROM public.import_reports WHERE expires_at <= now();
  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END;
$$;
REVOKE ALL ON FUNCTION public.waves_import_reports_expire() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.waves_import_reports_expire() TO service_role;

CREATE FUNCTION public.waves_import_report_orphans(p_limit integer DEFAULT 100)
  RETURNS TABLE(r2_key text)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
  SELECT o.r2_key FROM public.import_report_orphans o
   ORDER BY o.queued_at
   LIMIT least(greatest(COALESCE(p_limit, 100), 1), 1000);
$$;
REVOKE ALL ON FUNCTION public.waves_import_report_orphans(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.waves_import_report_orphans(integer) TO service_role;

CREATE FUNCTION public.waves_import_report_orphan_clear(p_r2_key text) RETURNS void
    LANGUAGE sql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
  DELETE FROM public.import_report_orphans WHERE r2_key = p_r2_key;
$$;
REVOKE ALL ON FUNCTION public.waves_import_report_orphan_clear(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.waves_import_report_orphan_clear(text) TO service_role;

-- Admin: the list. Test accounts are left out unless asked for, like every
-- other admin list. No name, e-mail or phone: the profile id is enough to look
-- the person up if the team ever has to, and the file is what is being triaged.
CREATE FUNCTION public.waves_admin_import_reports(
  p_source text DEFAULT NULL,
  p_status text DEFAULT NULL,
  p_days integer DEFAULT 30,
  p_include_test boolean DEFAULT false,
  p_limit integer DEFAULT 100,
  p_offset integer DEFAULT 0
) RETURNS jsonb
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
  WITH f AS (
    SELECT r.*, EXISTS (SELECT 1 FROM public.test_accounts t WHERE t.user_id = r.profile_id) AS is_test
      FROM public.import_reports r
     WHERE r.created_at >= now() - make_interval(days => least(greatest(COALESCE(p_days, 30), 1), 365))
       AND (nullif(p_source, '') IS NULL OR r.source::text = p_source)
       AND (nullif(p_status, '') IS NULL OR r.status::text = p_status)
  ), g AS (
    SELECT * FROM f WHERE COALESCE(p_include_test, false) OR NOT f.is_test
  )
  SELECT jsonb_build_object(
    'total', (SELECT count(*) FROM g),
    'rows', COALESCE((
      SELECT jsonb_agg(to_jsonb(x) ORDER BY x.created_at DESC, x.id)
        FROM (
          SELECT id, profile_id, created_at, source, file_name, mime, size_bytes, redacted,
                 error_stage, error_code, error_message, app_version, platform, locale,
                 status, admin_note, expires_at, is_test
            FROM g
           ORDER BY created_at DESC, id
           LIMIT least(greatest(COALESCE(p_limit, 100), 1), 500)
          OFFSET greatest(COALESCE(p_offset, 0), 0)
        ) x
    ), '[]'::jsonb)
  );
$$;
REVOKE ALL ON FUNCTION public.waves_admin_import_reports(text, text, integer, boolean, integer, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.waves_admin_import_reports(text, text, integer, boolean, integer, integer) TO service_role;

-- Admin: one report, with everything including its key and hash.
CREATE FUNCTION public.waves_admin_import_report(p_id uuid) RETURNS jsonb
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
  SELECT to_jsonb(x) FROM (
    SELECT r.*, EXISTS (SELECT 1 FROM public.test_accounts t WHERE t.user_id = r.profile_id) AS is_test
      FROM public.import_reports r WHERE r.id = p_id
  ) x;
$$;
REVOKE ALL ON FUNCTION public.waves_admin_import_report(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.waves_admin_import_report(uuid) TO service_role;

-- Admin: triage. Status and note only; nothing else about a report changes.
CREATE FUNCTION public.waves_admin_import_report_update(p_id uuid, p_status text, p_note text)
  RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
BEGIN
  UPDATE public.import_reports
     SET status = p_status::public.import_report_status,
         admin_note = left(nullif(btrim(p_note), ''), 2000),
         updated_at = now()
   WHERE id = p_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'no such report' USING ERRCODE = 'P0002';
  END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.waves_admin_import_report_update(uuid, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.waves_admin_import_report_update(uuid, text, text) TO service_role;

-- Admin: delete now. Returns the R2 key (queued as an orphan by the trigger) so
-- the caller can remove the object straight away; NULL when there was no row.
CREATE FUNCTION public.waves_admin_import_report_delete(p_id uuid) RETURNS text
    LANGUAGE sql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
  DELETE FROM public.import_reports WHERE id = p_id RETURNING r2_key;
$$;
REVOKE ALL ON FUNCTION public.waves_admin_import_report_delete(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.waves_admin_import_report_delete(uuid) TO service_role;

-- Expire daily where pg_cron exists. storage-sweep also expires on every run and
-- removes the objects, so this only keeps the rows honest if the sweep stops.
-- Hand-run form, once pg_cron is on:
--   select cron.schedule('waves-expire-import-reports', '50 3 * * *', $cron$SELECT public.waves_import_reports_expire();$cron$);
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    PERFORM cron.unschedule('waves-expire-import-reports')
      WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'waves-expire-import-reports');
    PERFORM cron.schedule('waves-expire-import-reports', '50 3 * * *', $cron$SELECT public.waves_import_reports_expire();$cron$);
  END IF;
END
$$;
