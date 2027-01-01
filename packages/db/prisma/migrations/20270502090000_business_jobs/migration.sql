-- The scheduled jobs and live updates that cover companies in personal Waves, for the business schema
-- (20270501090000). Same guards as the originals: a local stack has no pg_cron or no supabase_realtime.
--
-- Two more jobs call a function by URL and so are set up by hand per project, like their personal twins:
-- `waves-business-notify-fanout` (docs/notify-fanout-scheduling.md) and `waves-business-storage-sweep` (docs/r2-storage.md).
DO $$
DECLARE j record;
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    FOR j IN SELECT * FROM (VALUES
      ('waves-business-purge-deleted', '25 3 * * *', 'SELECT business.waves_purge_deleted_groups();'),
      ('waves-business-daily-reminders', '5 * * * *', 'SELECT business.waves_company_daily_reminders();'),
      ('waves-business-storage-expire-pending', '*/15 * * * *', 'SELECT business.waves_storage_expire_pending();')
    ) AS v(name, at, command) LOOP
      PERFORM cron.unschedule(j.name) WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = j.name);
      PERFORM cron.schedule(j.name, j.at, j.command);
    END LOOP;
  END IF;
END
$$;

-- Realtime applies each subscriber's select policy to every event, as for the personal tables.
DO $$
DECLARE t text;
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    FOREACH t IN ARRAY ARRAY['group_members', 'activity_log', 'company_work_tasks', 'company_tickets', 'company_attendance'] LOOP
      IF NOT EXISTS (
        SELECT 1 FROM pg_publication_tables
        WHERE pubname = 'supabase_realtime' AND schemaname = 'business' AND tablename = t
      ) THEN
        EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE business.%I', t);
      END IF;
    END LOOP;
  END IF;
END
$$;
