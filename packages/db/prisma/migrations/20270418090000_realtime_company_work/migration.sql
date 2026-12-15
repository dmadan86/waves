-- Live company sync: a task or complaint assigned to an employee only reached their phone on the
-- next poll, because these tables were never in supabase_realtime. Realtime still applies each
-- subscriber's RLS select policy to every event. Idempotent, like 20261227090000.
DO $$
DECLARE t text;
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    FOREACH t IN ARRAY ARRAY['company_work_tasks', 'company_tickets', 'company_attendance'] LOOP
      IF NOT EXISTS (
        SELECT 1 FROM pg_publication_tables
        WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = t
      ) THEN
        EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', t);
      END IF;
    END LOOP;
  END IF;
END $$;
