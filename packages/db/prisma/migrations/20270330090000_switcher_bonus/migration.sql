-- Switcher bonus: free Ask Waves questions, once, for bringing your history from another app.
--
-- When somebody imports their history from another money app (Money Manager's Excel export
-- today; a generic CSV import next), the app asks for the bonus. The server decides, from what
-- it can see itself:
--
--   * a signed-in account, not a guest (auth.users.is_anonymous);
--   * at least switcher_bonus_min_entries live personal ledger entries (record_kind 'txn',
--     not deleted) whose data carries an `importSource` tag, spread over at least
--     switcher_bonus_min_days different dates. The app writes that tag on every imported
--     entry (`mmRecords` in @waves/core); the server only ever counts what has synced;
--   * never granted before to this account, nor to any account with the same hashed identity
--     (switcher_bonus_grants keeps the keys and has NO foreign key to profiles, like
--     pro_trials, so deleting the account and signing up again earns nothing).
--
-- The grant is switcher_bonus_questions x ask_cost credits in the one credit wallet
-- (credit_ledger, reason 'switcher_bonus', ref 'switcher_bonus:<profile>' which is unique), so
-- it is spent exactly like any other Ask credit. Undoing the import afterwards does not take it
-- back, and importing again never pays a second time. switcher_bonus_questions = 0 turns the
-- bonus off. Both knobs live in ad_reward_settings: tune in SQL, no app release.
--
-- waves_switcher_bonus_claim takes the profile as an argument, so it is service role only: the
-- `switcher-bonus` edge function reads the profile off the caller's JWT and rate limits it.
-- The tag is written by the client, so the checks above bound the abuse rather than rule it
-- out: one bonus per identity, for an account that went to the trouble of syncing twenty
-- entries over several days, and nothing more.

-- 1. Knobs ---------------------------------------------------------------------------------

ALTER TABLE public.ad_reward_settings
  ADD COLUMN switcher_bonus_questions integer NOT NULL DEFAULT 20
    CHECK (switcher_bonus_questions BETWEEN 0 AND 200),
  ADD COLUMN switcher_bonus_min_entries integer NOT NULL DEFAULT 20
    CHECK (switcher_bonus_min_entries BETWEEN 1 AND 10000),
  ADD COLUMN switcher_bonus_min_days integer NOT NULL DEFAULT 5
    CHECK (switcher_bonus_min_days BETWEEN 1 AND 366);

-- 2. The ledger reason ------------------------------------------------------------------------

ALTER TABLE public.credit_ledger DROP CONSTRAINT credit_ledger_reason_check;
ALTER TABLE public.credit_ledger ADD CONSTRAINT credit_ledger_reason_check CHECK (reason IN
  ('ad_gate','ad_voice','ad_voluntary','ad_offer','spend_voice','spend_scan','spend_export','spend_group',
   'referral','spend_ask','refund','switcher_bonus'));

-- 3. One row per bonus ever paid --------------------------------------------------------------

CREATE TABLE public.switcher_bonus_grants (
  profile_id    uuid PRIMARY KEY,
  -- The importSource most of the counted entries carried ('money_manager', ...).
  source        text NOT NULL,
  -- What the server counted when it paid.
  entries       integer NOT NULL,
  credits       integer NOT NULL,
  identity_keys text[] NOT NULL DEFAULT '{}'::text[],
  granted_at    timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT switcher_bonus_grants_source_shape CHECK (source ~ '^[a-z0-9_:-]{1,40}$'),
  CONSTRAINT switcher_bonus_grants_counts_sane CHECK (entries >= 0 AND credits BETWEEN 0 AND 20000)
);
CREATE INDEX switcher_bonus_grants_identity_idx ON public.switcher_bonus_grants USING gin (identity_keys);
CREATE INDEX switcher_bonus_grants_granted_idx ON public.switcher_bonus_grants (granted_at);
ALTER TABLE public.switcher_bonus_grants ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.switcher_bonus_grants FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.switcher_bonus_grants TO service_role;
CREATE TRIGGER zz_agent_read_only_guard BEFORE INSERT OR UPDATE OR DELETE OR TRUNCATE ON public.switcher_bonus_grants
  FOR EACH STATEMENT EXECUTE FUNCTION public.waves_agent_read_only_guard();

-- 4. The claim ---------------------------------------------------------------------------------

-- {ok:true, granted:true, credits, questions, balance}      paid now
-- {ok:false, reason:'ALREADY_GRANTED', credits?, questions?} this account or identity had it
-- {ok:false, reason:'NOT_ELIGIBLE'}                         no such profile, or a guest
-- {ok:false, reason:'NOT_ENOUGH', found, needed, days, days_needed}  too few imported entries
--                                                           on the server yet (may be sync lag)
-- {ok:false, reason:'OFF'}                                  switcher_bonus_questions = 0
CREATE FUNCTION public.waves_switcher_bonus_claim(p_profile uuid) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_set      public.ad_reward_settings%ROWTYPE;
  v_prior    public.switcher_bonus_grants%ROWTYPE;
  v_keys     text[];
  v_key      text;
  v_found    integer;
  v_days     integer;
  v_source   text;
  v_credits  integer;
BEGIN
  IF p_profile IS NULL OR NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = p_profile)
     OR public.waves_is_guest(p_profile) THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'NOT_ELIGIBLE');
  END IF;

  SELECT * INTO v_set FROM public.ad_reward_settings WHERE id;
  IF COALESCE(v_set.switcher_bonus_questions, 0) <= 0 THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'OFF');
  END IF;

  PERFORM public.waves_profile_lock(p_profile);
  v_keys := public.waves_identity_lookup_keys(p_profile);
  -- Two accounts of one identity claiming at once: the second waits here, then sees the first.
  FOR v_key IN SELECT DISTINCT k FROM unnest(v_keys) k ORDER BY k LOOP
    PERFORM pg_advisory_xact_lock(hashtextextended('switcher_bonus_key:' || v_key, 0));
  END LOOP;

  SELECT * INTO v_prior FROM public.switcher_bonus_grants WHERE profile_id = p_profile;
  IF FOUND THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'ALREADY_GRANTED',
      'credits', v_prior.credits,
      'questions', v_prior.credits / GREATEST(v_set.ask_cost, 1));
  END IF;
  IF cardinality(v_keys) > 0 AND EXISTS (
    SELECT 1 FROM public.switcher_bonus_grants g WHERE g.identity_keys && v_keys
  ) THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'ALREADY_GRANTED');
  END IF;

  SELECT count(*), count(DISTINCT r.data ->> 'date')
    INTO v_found, v_days
    FROM public.personal_records r
   WHERE r.owner_user_id = p_profile
     AND r.record_kind = 'txn'
     AND r.deleted_at IS NULL
     AND jsonb_typeof(r.data -> 'importSource') = 'string';
  IF v_found < v_set.switcher_bonus_min_entries OR v_days < v_set.switcher_bonus_min_days THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'NOT_ENOUGH',
      'found', v_found, 'needed', v_set.switcher_bonus_min_entries,
      'days', v_days, 'days_needed', v_set.switcher_bonus_min_days);
  END IF;

  SELECT s INTO v_source FROM (
    SELECT lower(r.data ->> 'importSource') AS s, count(*) AS n
      FROM public.personal_records r
     WHERE r.owner_user_id = p_profile AND r.record_kind = 'txn' AND r.deleted_at IS NULL
       AND jsonb_typeof(r.data -> 'importSource') = 'string'
     GROUP BY 1 ORDER BY n DESC, s LIMIT 1
  ) top;
  IF v_source IS NULL OR v_source !~ '^[a-z0-9_:-]{1,40}$' THEN v_source := 'other'; END IF;

  v_credits := v_set.switcher_bonus_questions * GREATEST(v_set.ask_cost, 1);
  INSERT INTO public.switcher_bonus_grants (profile_id, source, entries, credits, identity_keys)
  VALUES (p_profile, v_source, v_found, v_credits, COALESCE(public.waves_identity_keys(p_profile), '{}'));
  INSERT INTO public.credit_ledger (profile_id, delta, reason, ref)
  VALUES (p_profile, v_credits, 'switcher_bonus', 'switcher_bonus:' || p_profile::text);

  RETURN jsonb_build_object('ok', true, 'granted', true,
    'credits', v_credits, 'questions', v_set.switcher_bonus_questions,
    'balance', public.waves_credit_balance(p_profile));
END
$$;
REVOKE ALL ON FUNCTION public.waves_switcher_bonus_claim(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.waves_switcher_bonus_claim(uuid) TO service_role;

-- 5. Admin: how many bonuses, and what they cost -----------------------------------------------

-- Over the last p_days days (1..365), UTC: bonuses paid and credits granted, plus the totals
-- ever. Test accounts are left out unless asked.
CREATE FUNCTION public.waves_admin_switcher_bonus_stats(p_days integer DEFAULT 30, p_include_test boolean DEFAULT false)
  RETURNS TABLE(grants bigint, credits bigint, grants_ever bigint, credits_ever bigint)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
  SELECT count(*) FILTER (WHERE g.granted_at >= current_date - (least(greatest(COALESCE(p_days, 30), 1), 365) - 1)),
         COALESCE(sum(g.credits) FILTER (WHERE g.granted_at >= current_date - (least(greatest(COALESCE(p_days, 30), 1), 365) - 1)), 0)::bigint,
         count(*),
         COALESCE(sum(g.credits), 0)::bigint
    FROM public.switcher_bonus_grants g
   WHERE COALESCE(p_include_test, false)
      OR NOT EXISTS (SELECT 1 FROM public.test_accounts t WHERE t.user_id = g.profile_id);
$$;
REVOKE ALL ON FUNCTION public.waves_admin_switcher_bonus_stats(integer, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.waves_admin_switcher_bonus_stats(integer, boolean) TO service_role;
