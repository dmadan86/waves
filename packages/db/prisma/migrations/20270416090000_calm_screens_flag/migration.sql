-- Per-person allowlist for any feature flag, plus the `calm_screens` tester flag.
--
-- Why a separate table and not a uuid[] column on feature_flags: feature_flags
-- is readable by anon and authenticated (the phone reads it to compute its own
-- arm), so an id list on it would hand every tester's profile id to every
-- client. This table has RLS on and one policy: a signed-in person can read
-- only their OWN rows, so the phone learns "is this flag on for me" and nothing
-- about anybody else. Writes are service role only (the console).

CREATE TABLE IF NOT EXISTS public.feature_flag_allowlist (
  flag_key   text NOT NULL REFERENCES public.feature_flags(key) ON UPDATE CASCADE ON DELETE CASCADE,
  profile_id uuid NOT NULL REFERENCES public.profiles(id) ON UPDATE CASCADE ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (flag_key, profile_id)
);

ALTER TABLE public.feature_flag_allowlist ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.feature_flag_allowlist FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.feature_flag_allowlist TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.feature_flag_allowlist TO service_role;
CREATE POLICY feature_flag_allowlist_own ON public.feature_flag_allowlist
  FOR SELECT TO authenticated USING (profile_id = public.waves_current_profile_id());

-- Mirror of `variantFor` in @waves/core: an enabled flag with the person on its
-- allowlist is on for them whatever the rollout says, in the first arm.
-- Still SECURITY INVOKER: RLS above scopes the lookup to the caller, so asking
-- about somebody else returns the rollout answer. anon has no grant on the
-- table, hence the privilege check instead of an error.
CREATE OR REPLACE FUNCTION public.waves_variant(p_key text, p_profile_id uuid) RETURNS text
    LANGUAGE plpgsql STABLE
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_flag public.feature_flags%ROWTYPE;
  v_arms integer;
BEGIN
  SELECT * INTO v_flag FROM public.feature_flags WHERE key = p_key;
  IF NOT FOUND OR NOT v_flag.enabled OR p_profile_id IS NULL THEN
    RETURN NULL;
  END IF;

  v_arms := array_length(v_flag.variants, 1);
  IF v_arms IS NULL OR v_arms < 2 THEN
    RETURN NULL;
  END IF;

  -- Separate statement: Postgres checks table privileges when a query starts,
  -- not when its boolean is reached, so an AND would still fail for anon.
  IF has_table_privilege('public.feature_flag_allowlist', 'SELECT') THEN
    PERFORM 1 FROM public.feature_flag_allowlist
     WHERE flag_key = p_key AND profile_id = p_profile_id;
    IF FOUND THEN
      RETURN v_flag.variants[1];
    END IF;
  END IF;

  IF public.waves_bucket(p_key || ':' || p_profile_id::text) >= v_flag.rollout_percent THEN
    RETURN NULL;
  END IF;

  -- 1-based, so this matches the TypeScript's `variants[bucket % length]`.
  RETURN v_flag.variants[
    1 + (public.waves_bucket(p_key || ':' || p_profile_id::text || ':variant') % v_arms)
  ];
END
$$;

-- Seeded on, at 0%, with an empty allowlist: nobody sees the new screens until
-- the console adds them.
INSERT INTO public.feature_flags (key, description, enabled, rollout_percent, variants)
VALUES ('calm_screens', 'Calm assistant-style screens (Today, Ask Waves, Group expenses). Tester allowlist only; rollout stays 0.', true, 0, '{control,calm}')
ON CONFLICT (key) DO NOTHING;

-- Every public table carries the view-only assistant guard (agent-caps-currency test).
DROP TRIGGER IF EXISTS zz_agent_read_only_guard ON public.feature_flag_allowlist;
CREATE TRIGGER zz_agent_read_only_guard BEFORE INSERT OR UPDATE OR DELETE OR TRUNCATE ON public.feature_flag_allowlist
  FOR EACH STATEMENT EXECUTE FUNCTION public.waves_agent_read_only_guard();
