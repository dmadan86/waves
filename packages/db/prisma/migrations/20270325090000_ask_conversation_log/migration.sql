-- Ask Waves conversation log.
--
-- The app's Ask chat sends each exchange here so the team can read real
-- questions in the admin console and grow the question catalog. The phone masks
-- the text before it leaves the device: amounts become [amount], names [person],
-- groups [group], merchants [merchant]. The person sends it only while
-- Settings > Privacy > "Help improve Ask" is on.
--
-- Nothing here says who asked. There is no profile_id and no device id: a row is
-- a random chat id (minted on the phone per conversation), a turn number and the
-- masked text. A signed-in caller (waves_current_profile_id(), the JWT sub) is
-- required to write, so only a signed-in app can, but the id is never stored, not even as a rate-limit subject (rate_limit_hits keeps its
-- subject for a day, and a subject plus a window start would line up with a
-- row's created_at). The limits are per chat instead, plus one table-wide
-- ceiling per minute.
--
-- Kept 12 months: swept daily by pg_cron where it exists (scheduled at the end
-- of this file), and opportunistically on about 1 write in 500 so retention holds
-- without the cron job too. Hand-run form of the schedule, once pg_cron is on:
--   select cron.schedule('waves-prune-ask-log', '35 3 * * *', $cron$SELECT public.waves_ask_log_prune();$cron$);

CREATE TABLE public.ask_log (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  chat_id     uuid NOT NULL,
  turn        integer NOT NULL,
  question    text,
  chip        text,
  intent      text,
  source      text NOT NULL,
  answer_kind text,
  ai_reply    text,
  plan        text,
  locale      text,
  app_version text,
  feedback    text,
  created_at  timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT ask_log_chat_turn_key UNIQUE (chat_id, turn),
  CONSTRAINT ask_log_turn_range CHECK (turn >= 0 AND turn < 1000),
  CONSTRAINT ask_log_has_question CHECK (question IS NOT NULL OR chip IS NOT NULL),
  CONSTRAINT ask_log_source_known CHECK (source = ANY (ARRAY['chip', 'phone', 'ai', 'pro_prompt', 'no_match'])),
  CONSTRAINT ask_log_plan_known CHECK (plan IS NULL OR plan = ANY (ARRAY['free', 'pro'])),
  CONSTRAINT ask_log_feedback_known CHECK (feedback IS NULL OR feedback = ANY (ARRAY['up', 'down'])),
  CONSTRAINT ask_log_question_len CHECK (char_length(question) <= 1000),
  CONSTRAINT ask_log_chip_len CHECK (char_length(chip) <= 200),
  CONSTRAINT ask_log_intent_len CHECK (char_length(intent) <= 64),
  CONSTRAINT ask_log_answer_kind_len CHECK (char_length(answer_kind) <= 64),
  CONSTRAINT ask_log_ai_reply_len CHECK (char_length(ai_reply) <= 4000),
  CONSTRAINT ask_log_locale_len CHECK (char_length(locale) <= 35),
  CONSTRAINT ask_log_app_version_len CHECK (char_length(app_version) <= 32)
);

CREATE INDEX ask_log_created_idx ON public.ask_log (created_at DESC);

-- No policies: nobody reads or writes the table directly. The two SECURITY
-- DEFINER writers below and the service-role admin reads are the whole surface.
ALTER TABLE public.ask_log ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.ask_log FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.ask_log TO service_role;
REVOKE ALL ON SEQUENCE public.ask_log_id_seq FROM PUBLIC, anon, authenticated;
GRANT ALL ON SEQUENCE public.ask_log_id_seq TO service_role;

-- Every public table carries the view-only-assistant guard (see 20270118090000).
CREATE TRIGGER zz_agent_read_only_guard BEFORE INSERT OR UPDATE OR DELETE OR TRUNCATE ON public.ask_log
  FOR EACH STATEMENT EXECUTE FUNCTION public.waves_agent_read_only_guard();

-- Retention: 12 months.
CREATE FUNCTION public.waves_ask_log_prune() RETURNS integer
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_deleted integer;
BEGIN
  DELETE FROM public.ask_log WHERE created_at < now() - interval '12 months';
  GET DIAGNOSTICS v_deleted = ROW_COUNT;
  RETURN v_deleted;
END
$$;
REVOKE ALL ON FUNCTION public.waves_ask_log_prune() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.waves_ask_log_prune() TO service_role;

-- The phone's write: one row per (chat, turn). A resend of the same turn
-- replaces the text and keeps any feedback already given.
--
-- Enums are checked and refused; free text is trimmed to its cap rather than
-- refused, so a long question is still logged. Limits:
--   * 300 turns per chat (turn 0..999 by the table, 300 rows by this check);
--   * 20 new turns per chat per minute;
--   * 2000 new rows per minute across the whole table, a ceiling on a single
--     account flooding it by minting fresh chat ids.
CREATE FUNCTION public.waves_ask_log_write(
  p_chat_id uuid,
  p_turn integer,
  p_question text,
  p_chip text,
  p_intent text,
  p_source text,
  p_answer_kind text,
  p_ai_reply text,
  p_plan text,
  p_locale text,
  p_app_version text
) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_question text := nullif(left(btrim(p_question), 1000), '');
  v_chip     text := nullif(left(btrim(p_chip), 200), '');
  v_source   text := lower(btrim(p_source));
  v_plan     text := nullif(lower(btrim(p_plan)), '');
BEGIN
  IF public.waves_current_profile_id() IS NULL THEN
    RAISE EXCEPTION 'not signed in' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF p_chat_id IS NULL THEN
    RAISE EXCEPTION 'chat id is required' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF p_turn IS NULL OR p_turn < 0 OR p_turn >= 1000 THEN
    RAISE EXCEPTION 'turn out of range' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF v_question IS NULL AND v_chip IS NULL THEN
    RAISE EXCEPTION 'question or chip is required' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF v_source IS NULL OR v_source NOT IN ('chip', 'phone', 'ai', 'pro_prompt', 'no_match') THEN
    RAISE EXCEPTION 'unknown source' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF v_plan IS NOT NULL AND v_plan NOT IN ('free', 'pro') THEN
    RAISE EXCEPTION 'unknown plan' USING ERRCODE = 'invalid_parameter_value';
  END IF;

  -- Limits apply to new turns only; a resend of a turn already stored is free.
  IF NOT EXISTS (SELECT 1 FROM public.ask_log WHERE chat_id = p_chat_id AND turn = p_turn) THEN
    IF (SELECT count(*) FROM public.ask_log WHERE chat_id = p_chat_id) >= 300 THEN
      RAISE EXCEPTION 'chat is full' USING ERRCODE = 'program_limit_exceeded';
    END IF;
    IF (SELECT count(*) FROM public.ask_log
         WHERE chat_id = p_chat_id AND created_at > now() - interval '1 minute') >= 20 THEN
      RAISE EXCEPTION 'too many turns, slow down' USING ERRCODE = 'program_limit_exceeded';
    END IF;
    IF (SELECT count(*) FROM public.ask_log WHERE created_at > now() - interval '1 minute') >= 2000 THEN
      RAISE EXCEPTION 'ask log is busy, try later' USING ERRCODE = 'program_limit_exceeded';
    END IF;
  END IF;

  INSERT INTO public.ask_log
    (chat_id, turn, question, chip, intent, source, answer_kind, ai_reply, plan, locale, app_version)
  VALUES
    (p_chat_id, p_turn, v_question, v_chip,
     nullif(left(btrim(p_intent), 64), ''), v_source,
     nullif(left(btrim(p_answer_kind), 64), ''),
     nullif(left(btrim(p_ai_reply), 4000), ''), v_plan,
     nullif(left(btrim(p_locale), 35), ''),
     nullif(left(btrim(p_app_version), 32), ''))
  ON CONFLICT (chat_id, turn) DO UPDATE
    SET question = excluded.question, chip = excluded.chip, intent = excluded.intent,
        source = excluded.source, answer_kind = excluded.answer_kind,
        ai_reply = excluded.ai_reply, plan = excluded.plan, locale = excluded.locale,
        app_version = excluded.app_version;

  -- Opportunistic retention (see waves_ask_log_prune); the created_at index keeps it cheap.
  IF random() < 0.002 THEN
    PERFORM public.waves_ask_log_prune();
  END IF;
END
$$;
REVOKE ALL ON FUNCTION public.waves_ask_log_write(uuid, integer, text, text, text, text, text, text, text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.waves_ask_log_write(uuid, integer, text, text, text, text, text, text, text, text, text) TO authenticated, service_role;

-- Thumbs up or down on one answer. NULL (or '') clears it. A turn that was never
-- logged (the person turned "Help improve Ask" on mid-chat) is a quiet no-op.
CREATE FUNCTION public.waves_ask_log_feedback(p_chat_id uuid, p_turn integer, p_feedback text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_feedback text := nullif(lower(btrim(p_feedback)), '');
BEGIN
  IF public.waves_current_profile_id() IS NULL THEN
    RAISE EXCEPTION 'not signed in' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF v_feedback IS NOT NULL AND v_feedback NOT IN ('up', 'down') THEN
    RAISE EXCEPTION 'feedback must be up or down' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  UPDATE public.ask_log SET feedback = v_feedback
   WHERE chat_id = p_chat_id AND turn = p_turn;
END
$$;
REVOKE ALL ON FUNCTION public.waves_ask_log_feedback(uuid, integer, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.waves_ask_log_feedback(uuid, integer, text) TO authenticated, service_role;

-- Admin read: exchanges in the last p_days days (1..365), filtered, grouped by
-- chat (the chat with the newest turn first, its turns in order), paged by row.
-- p_feedback: 'up', 'down', 'none' (no thumb given) or NULL for all.
CREATE FUNCTION public.waves_admin_ask_log(
  p_days integer DEFAULT 7,
  p_source text DEFAULT NULL,
  p_intent text DEFAULT NULL,
  p_feedback text DEFAULT NULL,
  p_limit integer DEFAULT 100,
  p_offset integer DEFAULT 0
) RETURNS jsonb
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
  WITH f AS (
    SELECT l.*, max(l.created_at) OVER (PARTITION BY l.chat_id) AS chat_last
      FROM public.ask_log l
     WHERE l.created_at >= now() - make_interval(days => least(greatest(COALESCE(p_days, 7), 1), 365))
       AND (nullif(p_source, '') IS NULL OR l.source = p_source)
       AND (nullif(p_intent, '') IS NULL OR l.intent = p_intent)
       AND (nullif(p_feedback, '') IS NULL
            OR (p_feedback = 'none' AND l.feedback IS NULL)
            OR l.feedback = p_feedback)
  )
  SELECT jsonb_build_object(
    'total', (SELECT count(*) FROM f),
    'rows', COALESCE((
      SELECT jsonb_agg(to_jsonb(x) ORDER BY x.chat_last DESC, x.chat_id, x.turn)
        FROM (
          SELECT id, chat_id, turn, question, chip, intent, source, answer_kind, ai_reply,
                 plan, locale, app_version, feedback, created_at, chat_last
            FROM f
           ORDER BY chat_last DESC, chat_id, turn
           LIMIT least(greatest(COALESCE(p_limit, 100), 1), 500)
          OFFSET greatest(COALESCE(p_offset, 0), 0)
        ) x
    ), '[]'::jsonb)
  );
$$;
REVOKE ALL ON FUNCTION public.waves_admin_ask_log(integer, text, text, text, integer, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.waves_admin_ask_log(integer, text, text, text, integer, integer) TO service_role;

-- Admin summary over the last p_days days (1..365): totals, counts per source and
-- intent, thumbs, and the most-asked questions nothing on the phone answered.
CREATE FUNCTION public.waves_admin_ask_log_summary(p_days integer DEFAULT 7) RETURNS jsonb
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
  WITH f AS (
    SELECT * FROM public.ask_log
     WHERE created_at >= now() - make_interval(days => least(greatest(COALESCE(p_days, 7), 1), 365))
  )
  SELECT jsonb_build_object(
    'total', (SELECT count(*) FROM f),
    'chats', (SELECT count(DISTINCT chat_id) FROM f),
    'up',    (SELECT count(*) FROM f WHERE feedback = 'up'),
    'down',  (SELECT count(*) FROM f WHERE feedback = 'down'),
    'by_source', COALESCE((SELECT jsonb_object_agg(source, n)
                              FROM (SELECT source, count(*) AS n FROM f GROUP BY source) s), '{}'::jsonb),
    'by_intent', COALESCE((SELECT jsonb_agg(jsonb_build_object('intent', intent, 'n', n) ORDER BY n DESC, intent)
                              FROM (SELECT intent, count(*) AS n FROM f WHERE intent IS NOT NULL
                                     GROUP BY intent ORDER BY count(*) DESC LIMIT 100) i), '[]'::jsonb),
    'top_unanswered', COALESCE((
      SELECT jsonb_agg(jsonb_build_object('question', q, 'n', n, 'last_at', last_at) ORDER BY n DESC, last_at DESC)
        FROM (SELECT lower(COALESCE(question, chip)) AS q, count(*) AS n, max(created_at) AS last_at
                FROM f WHERE source = 'no_match'
               GROUP BY 1 ORDER BY count(*) DESC, max(created_at) DESC LIMIT 50) u
    ), '[]'::jsonb)
  );
$$;
REVOKE ALL ON FUNCTION public.waves_admin_ask_log_summary(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.waves_admin_ask_log_summary(integer) TO service_role;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    PERFORM cron.unschedule('waves-prune-ask-log')
      WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'waves-prune-ask-log');
    PERFORM cron.schedule('waves-prune-ask-log', '35 3 * * *', $cron$SELECT public.waves_ask_log_prune();$cron$);
  END IF;
END
$$;
