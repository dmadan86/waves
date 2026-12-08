-- How often voice fails: one counter per UTC day, platform, path and outcome. Counts only:
-- no transcript, no user id. Written by the voice-agent edge function, read by the admin
-- "Voice attempts" page. RLS on with no policies; service_role only.

CREATE TABLE public.voice_outcomes (
  day      date   NOT NULL,
  platform text   NOT NULL,
  path     text   NOT NULL,
  outcome  text   NOT NULL,
  n        bigint NOT NULL DEFAULT 0,
  PRIMARY KEY (day, platform, path, outcome)
);

ALTER TABLE public.voice_outcomes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.voice_outcomes FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.voice_outcomes TO service_role;

-- Every public table carries the view-only-assistant guard (see 20270118090000).
CREATE TRIGGER zz_agent_read_only_guard BEFORE INSERT OR UPDATE OR DELETE OR TRUNCATE ON public.voice_outcomes
  FOR EACH STATEMENT EXECUTE FUNCTION public.waves_agent_read_only_guard();

-- Increments today's counter. Allow-lists keep the key space tiny; anything else is refused.
CREATE FUNCTION public.waves_record_voice_outcome(p_platform text, p_path text, p_outcome text)
RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
BEGIN
  IF p_platform IS NULL OR p_platform NOT IN ('ios', 'android', 'web', 'unknown')
     OR p_path IS NULL OR p_path NOT IN ('agent', 'stream')
     OR p_outcome IS NULL OR p_outcome NOT IN ('ok', 'no_items', 'empty_transcript', 'error') THEN
    RAISE EXCEPTION 'invalid voice outcome' USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.voice_outcomes (day, platform, path, outcome, n)
  VALUES ((now() AT TIME ZONE 'UTC')::date, p_platform, p_path, p_outcome, 1)
  ON CONFLICT (day, platform, path, outcome) DO UPDATE SET n = public.voice_outcomes.n + 1;
END
$$;
REVOKE ALL ON FUNCTION public.waves_record_voice_outcome(text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.waves_record_voice_outcome(text, text, text) TO service_role;

-- Admin read: counts per day, path and outcome for the last p_days days (1 to 90).
CREATE FUNCTION public.waves_admin_voice_outcomes(p_days integer DEFAULT 30)
RETURNS TABLE(day date, path text, outcome text, n bigint)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
  SELECT v.day, v.path, v.outcome, sum(v.n)::bigint
    FROM public.voice_outcomes v
   WHERE v.day > (now() AT TIME ZONE 'UTC')::date - least(greatest(COALESCE(p_days, 30), 1), 90)
   GROUP BY v.day, v.path, v.outcome
   ORDER BY v.day DESC, v.path, v.outcome;
$$;
REVOKE ALL ON FUNCTION public.waves_admin_voice_outcomes(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.waves_admin_voice_outcomes(integer) TO service_role;
