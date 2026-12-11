-- Admin Ask cost page fixes (PR #2572 review).
--
--   1. waves_admin_ask_top_users returns the person's display_name, so the
--      top-users table can show a name instead of a bare id. The return type
--      changes, so the function is dropped and made again.
--   2. waves_admin_ask_log takes p_include_test (default false) and leaves test
--      accounts out the way waves_admin_ask_costs does (ask_log.test_account).
--      Callers that name only the first six arguments keep working.
--   3. waves_admin_ask_log returns each row's model cost (cost_minor,
--      cost_currency), model and charge_source.
--
-- Both stay SECURITY DEFINER and callable by service_role only. In Supabase,
-- REVOKE FROM PUBLIC does not stop anon or authenticated (default privileges
-- grant them directly), so both are revoked by name.

-- 1. Top users, with their name ------------------------------------------------

DROP FUNCTION IF EXISTS public.waves_admin_ask_top_users(integer, boolean, integer);

CREATE FUNCTION public.waves_admin_ask_top_users(
  p_days integer DEFAULT 30,
  p_include_test boolean DEFAULT false,
  p_limit integer DEFAULT 50
) RETURNS TABLE(profile_id uuid, display_name text, questions bigint, ai_calls bigint,
                cost_minor numeric, credits_spent bigint, last_at timestamptz)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
  WITH since AS (
    SELECT (current_date - (least(greatest(COALESCE(p_days, 30), 1), 365) - 1))::timestamptz AS t
  ),
  calls AS (
    SELECT u.profile_id,
           count(DISTINCT u.metadata ->> 'eventId') AS questions,
           count(*) AS ai_calls,
           COALESCE(sum(COALESCE((u.metadata ->> 'costMinorExact')::numeric, u.cost_minor)), 0) AS cost_minor,
           max(u.created_at) AS last_at
      FROM public.usage_events u, since
     WHERE u.kind = 'spending_ask' AND u.created_at >= since.t
     GROUP BY 1
  ),
  credits AS (
    SELECT c.profile_id,
           (COALESCE(sum(-c.delta) FILTER (WHERE c.reason = 'spend_ask'), 0)
            - COALESCE(sum(c.delta) FILTER (WHERE c.reason = 'refund' AND c.ref LIKE 'ask\_refund:%'), 0))::bigint AS spent
      FROM public.credit_ledger c, since
     WHERE (c.reason = 'spend_ask' OR (c.reason = 'refund' AND c.ref LIKE 'ask\_refund:%'))
       AND c.created_at >= since.t
     GROUP BY 1
  )
  SELECT k.profile_id, p.display_name, k.questions, k.ai_calls, k.cost_minor,
         COALESCE(c.spent, 0), k.last_at
    FROM calls k
    LEFT JOIN credits c ON c.profile_id = k.profile_id
    LEFT JOIN public.profiles p ON p.id = k.profile_id
   WHERE COALESCE(p_include_test, false)
      OR NOT EXISTS (SELECT 1 FROM public.test_accounts t WHERE t.user_id = k.profile_id)
   ORDER BY k.cost_minor DESC, k.ai_calls DESC, k.profile_id
   LIMIT least(greatest(COALESCE(p_limit, 50), 1), 500);
$$;
REVOKE ALL ON FUNCTION public.waves_admin_ask_top_users(integer, boolean, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.waves_admin_ask_top_users(integer, boolean, integer) TO service_role;

-- 2 + 3. The log, without test accounts unless asked, with each row's cost ------

-- A new argument is a new signature: drop the six-argument one so the two do
-- not sit side by side as ambiguous overloads.
DROP FUNCTION IF EXISTS public.waves_admin_ask_log(integer, text, text, text, integer, integer);

CREATE FUNCTION public.waves_admin_ask_log(
  p_days integer DEFAULT 7,
  p_source text DEFAULT NULL,
  p_intent text DEFAULT NULL,
  p_feedback text DEFAULT NULL,
  p_limit integer DEFAULT 100,
  p_offset integer DEFAULT 0,
  p_include_test boolean DEFAULT false
) RETURNS jsonb
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
  WITH f AS (
    SELECT l.*, max(l.created_at) OVER (PARTITION BY l.chat_id) AS chat_last
      FROM public.ask_log l
     WHERE l.created_at >= now() - make_interval(days => least(greatest(COALESCE(p_days, 7), 1), 365))
       AND (COALESCE(p_include_test, false) OR NOT l.test_account)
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
                 plan, locale, app_version, feedback, created_at, chat_last,
                 cost_minor, cost_currency, model, charge_source
            FROM f
           ORDER BY chat_last DESC, chat_id, turn
           LIMIT least(greatest(COALESCE(p_limit, 100), 1), 500)
          OFFSET greatest(COALESCE(p_offset, 0), 0)
        ) x
    ), '[]'::jsonb)
  );
$$;
REVOKE ALL ON FUNCTION public.waves_admin_ask_log(integer, text, text, text, integer, integer, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.waves_admin_ask_log(integer, text, text, text, integer, integer, boolean) TO service_role;
