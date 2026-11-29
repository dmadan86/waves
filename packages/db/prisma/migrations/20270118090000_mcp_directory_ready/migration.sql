-- MCP directory readiness: currency-aware assistant caps, a per-connection request limit, view-only connections.
--
-- * Caps were one number of minor units for every currency, so 5,000,000 meant INR 50,000 but also USD 50,000.
--   `waves_assert_agent_cap(amount, currency)` has per-currency defaults (admin override: app_config keys
--   agent_expense_cap_minor_<CUR> / agent_daily_cap_minor_<CUR>) and sums the day per currency. INR keeps the old keys.
--   The one-argument version stays for old callers; every in-repo caller below now passes a currency.
-- * `waves_agent_session()` is the first call of every remote MCP request: counts it against the (person, client) bucket
--   and says whether that connection is view-only. No client_id claim (the app itself) means always allowed.
-- * `agent_client_modes` holds the "view only" choice per person and client; only the owner can set it.

-- ───────────────────────────────────────────────────────────── currency caps ──

CREATE OR REPLACE FUNCTION public.waves_assert_agent_cap(p_amount_minor bigint, p_currency text)
RETURNS void
    LANGUAGE plpgsql
    SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_client   text := public.waves_agent_client_id();
  v_profile  uuid := public.waves_current_profile_id();
  v_cur      text := upper(btrim(coalesce(p_currency, '')));
  v_per_call bigint;
  v_per_day  bigint;
  v_today    bigint;
BEGIN
  IF v_client IS NULL OR v_profile IS NULL OR p_amount_minor IS NULL THEN
    RETURN;
  END IF;

  -- An amount with no currency cannot be judged: refuse rather than guess.
  IF v_cur !~ '^[A-Z]{3}$' THEN
    RAISE EXCEPTION 'AGENT_CAP_CURRENCY: an assistant write needs a currency'
      USING ERRCODE = 'check_violation';
  END IF;

  SELECT value INTO v_per_call FROM public.app_config WHERE key = 'agent_expense_cap_minor_' || v_cur;
  SELECT value INTO v_per_day  FROM public.app_config WHERE key = 'agent_daily_cap_minor_' || v_cur;
  IF v_cur = 'INR' THEN
    IF v_per_call IS NULL THEN
      SELECT value INTO v_per_call FROM public.app_config WHERE key = 'agent_expense_cap_minor';
    END IF;
    IF v_per_day IS NULL THEN
      SELECT value INTO v_per_day FROM public.app_config WHERE key = 'agent_daily_cap_minor';
    END IF;
  END IF;
  -- Defaults are about 5,000 US dollars per write and four times that a day, in each currency's own minor units
  -- (IDR has two decimals in @waves/core). INR keeps its existing app_config cap of 50,000 rupees.
  -- A missing knob never reads as "no limit".
  v_per_call := coalesce(v_per_call, CASE v_cur
    WHEN 'INR' THEN 5000000
    WHEN 'AED' THEN 2000000 WHEN 'SAR' THEN 2000000
    WHEN 'JPY' THEN 700000  WHEN 'KRW' THEN 7000000
    WHEN 'IDR' THEN 8000000000 WHEN 'VND' THEN 120000000
    ELSE 500000 END);
  v_per_day := coalesce(v_per_day, v_per_call * 4);

  -- One cap check at a time per person, so two writes in flight cannot both fit under the daily total.
  -- Holds to the end of the caller's transaction (the settlement RPC and company guard check and write in one).
  PERFORM pg_advisory_xact_lock(hashtextextended('waves_agent_cap:' || v_profile::text, 0));

  IF p_amount_minor > v_per_call THEN
    RAISE EXCEPTION 'AGENT_CAP_SINGLE: an assistant cannot write an expense this large (% > % %)',
      p_amount_minor, v_per_call, v_cur
      USING ERRCODE = 'check_violation';
  END IF;

  SELECT coalesce(sum(amount_minor), 0) INTO v_today
    FROM public.agent_writes
   WHERE profile_id = v_profile
     AND upper(currency) = v_cur
     AND created_at > now() - interval '24 hours';

  IF v_today + p_amount_minor > v_per_day THEN
    RAISE EXCEPTION 'AGENT_CAP_DAILY: this would take today past what an assistant may write in % (% + % > %)',
      v_cur, v_today, p_amount_minor, v_per_day
      USING ERRCODE = 'check_violation';
  END IF;
END
$$;

REVOKE ALL ON FUNCTION public.waves_assert_agent_cap(bigint, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.waves_assert_agent_cap(bigint, text) TO authenticated, service_role;

-- Company entries and estimates: same body as 20261121090000, now with the row's currency.
CREATE OR REPLACE FUNCTION public.waves_company_agent_money_guard() RETURNS trigger
 LANGUAGE plpgsql SET search_path TO 'public','pg_temp' AS $$
DECLARE v_amount bigint; v_action text;
BEGIN
 IF public.waves_agent_client_id() IS NULL THEN RETURN NEW; END IF;
 IF TG_TABLE_NAME = 'company_entries' THEN
  IF TG_OP = 'UPDATE' AND NEW.amount IS NOT DISTINCT FROM OLD.amount THEN RETURN NEW; END IF;
  v_amount := NEW.amount; v_action := CASE WHEN TG_OP = 'INSERT' THEN 'company_entry.add' ELSE 'company_entry.edit' END;
 ELSE
  IF NEW.doc_type <> 'estimate' OR NEW.status <> 'draft' OR NEW.converted_to IS NOT NULL OR (TG_OP = 'UPDATE' AND (OLD.doc_type <> 'estimate' OR OLD.status <> 'draft' OR OLD.converted_to IS NOT NULL)) THEN
   RAISE EXCEPTION 'NOT_ALLOWED: an assistant can only write draft estimates' USING ERRCODE='insufficient_privilege';
  END IF;
  v_amount := NEW.total_minor; v_action := 'estimate.save';
 END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(public.waves_current_profile_id()::text, 7));
 PERFORM public.waves_assert_agent_cap(v_amount, NEW.currency);
 PERFORM public.waves_record_agent_write(v_action, NEW.group_id, NEW.id, v_amount, NEW.currency);
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.waves_company_agent_money_guard() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.waves_company_agent_money_guard() TO service_role;

-- Settlements: same body as 20270103090000, cap now per currency.
CREATE OR REPLACE FUNCTION public.waves_record_settlement(p_group_id uuid, p_from_member_id uuid, p_to_member_id uuid, p_amount bigint, p_method text, p_currency character DEFAULT NULL::bpchar, p_note text DEFAULT NULL::text, p_allocations jsonb DEFAULT '[]'::jsonb, p_client_mutation_id uuid DEFAULT NULL::uuid, p_rail text DEFAULT NULL::text, p_paid_at date DEFAULT NULL::date) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_settlement_id uuid;
  v_currency      char(3);
  v_group_currency char(3);
  v_converts      boolean;
  v_actor         uuid;
  v_allocation    jsonb;
  v_rail          text := COALESCE(NULLIF(btrim(p_rail), ''), p_method);
  v_parties       record;
  v_paid_at       date;
  v_owed          bigint;
  v_inserted_id   uuid;
BEGIN
  IF NOT public.is_group_member(p_group_id) THEN
    RAISE EXCEPTION 'NOT_A_MEMBER: you are not in this group'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  v_actor := public.waves_my_member_id(p_group_id);
  IF v_actor IS NULL OR v_actor NOT IN (p_from_member_id, p_to_member_id) THEN
    RAISE EXCEPTION 'NOT_A_PARTY: you can only record a settlement you are part of'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF NOT EXISTS (
        SELECT 1 FROM public.group_members gm
        WHERE gm.id = p_from_member_id AND gm.group_id = p_group_id
      )
     OR NOT EXISTS (
        SELECT 1 FROM public.group_members gm
        WHERE gm.id = p_to_member_id AND gm.group_id = p_group_id
      ) THEN
    RAISE EXCEPTION 'UNKNOWN_MEMBER: both parties must be members of this group'
      USING ERRCODE = 'foreign_key_violation';
  END IF;

  IF p_amount <= 0 THEN
    RAISE EXCEPTION 'INVALID_AMOUNT: settle a positive amount' USING ERRCODE = 'check_violation';
  END IF;

  -- A retry of a request already recorded answers at once; a reused id for a
  -- different payment (or group) is refused, never answered with the other row.
  IF p_client_mutation_id IS NOT NULL THEN
    SELECT * INTO v_parties FROM public.settlements WHERE client_mutation_id = p_client_mutation_id;
    IF FOUND THEN
      IF v_parties.group_id = p_group_id
         AND v_parties.from_member_id = p_from_member_id
         AND v_parties.to_member_id = p_to_member_id
         AND v_parties.amount = p_amount
         AND upper(v_parties.currency) = upper(COALESCE(p_currency, (SELECT default_currency FROM public.groups WHERE id = p_group_id))) THEN
        RETURN v_parties.id;
      END IF;
      RAISE EXCEPTION 'IDEMPOTENCY_KEY_REUSED: this request id was used for a different payment'
        USING ERRCODE = 'unique_violation';
    END IF;
  END IF;

  SELECT COALESCE(p_currency, default_currency), default_currency, convert_to_group_currency
    INTO v_currency, v_group_currency, v_converts
  FROM public.groups WHERE id = p_group_id;

  -- ── new: a converting group settles in its own currency only ────────────
  -- Its foreign bills already count in the group currency, so a payment in
  -- theirs would sit in a bucket nobody owes anything in. Only an old build
  -- sends one; the code tells it to ask for an update (ADR-003 amendment).
  IF v_converts AND upper(v_currency) <> v_group_currency THEN
    RAISE EXCEPTION 'UPDATE_APP_TO_SETTLE: this group settles in %, not %; update Waves to settle up',
      v_group_currency, upper(v_currency)
      USING ERRCODE = 'check_violation';
  END IF;

  -- Validate allocations before creating the settlement. Converting groups
  -- settle in group currency, so foreign-currency source expenses are valid.
  FOR v_allocation IN SELECT * FROM jsonb_array_elements(COALESCE(p_allocations, '[]'::jsonb))
  LOOP
    IF (v_allocation ->> 'amount') IS NULL OR (v_allocation ->> 'amount')::bigint <= 0 THEN
      RAISE EXCEPTION 'INVALID_ALLOCATION: amount must be positive' USING ERRCODE = 'check_violation';
    END IF;
    IF NOT EXISTS (
      SELECT 1
      FROM public.expenses e
      JOIN public.expense_versions ev ON ev.id = e.current_version_id
      WHERE e.id = (v_allocation ->> 'expenseId')::uuid
        AND e.group_id = p_group_id
        AND e.deleted_at IS NULL
        AND (v_converts OR upper(ev.currency) = upper(v_currency))
      FOR SHARE OF e
    ) THEN
      RAISE EXCEPTION 'INVALID_ALLOCATION: expense must be active in this group and currency'
        USING ERRCODE = 'check_violation';
    END IF;
  END LOOP;

  PERFORM public.waves_assert_agent_cap(p_amount, v_currency);

  -- The day the money moved. Default today (UTC); a day further ahead than any
  -- timezone can be is a typo, not a payment.
  v_paid_at := COALESCE(p_paid_at, (now() AT TIME ZONE 'UTC')::date);
  IF v_paid_at > (now() AT TIME ZONE 'UTC')::date + 1 THEN
    RAISE EXCEPTION 'INVALID_PAID_AT: a payment cannot be dated in the future'
      USING ERRCODE = 'check_violation';
  END IF;

  -- What the payer owed the payee in this currency before this payment
  -- (the new row is still 'initiated', which the view does not count).
  SELECT COALESCE(
           (SELECT amount FROM public.pairwise_balances
             WHERE group_id = p_group_id AND from_member_id = p_from_member_id
               AND to_member_id = p_to_member_id AND currency = upper(v_currency)), 0)
       - COALESCE(
           (SELECT amount FROM public.pairwise_balances
             WHERE group_id = p_group_id AND from_member_id = p_to_member_id
               AND to_member_id = p_from_member_id AND currency = upper(v_currency)), 0)
    INTO v_owed;

  INSERT INTO public.settlements
    (group_id, from_member_id, to_member_id, currency, amount, method, rail, status, note,
     client_mutation_id, paid_at)
  VALUES
    (p_group_id, p_from_member_id, p_to_member_id, upper(v_currency), p_amount,
     CASE WHEN p_method IN ('upi', 'cash', 'bank', 'other') THEN p_method ELSE 'other' END
       ::"SettlementMethod",
     v_rail, 'initiated', p_note, p_client_mutation_id, v_paid_at)
  ON CONFLICT (client_mutation_id) DO NOTHING
  RETURNING id INTO v_inserted_id;

  IF v_inserted_id IS NULL THEN
    SELECT * INTO v_parties FROM public.settlements
    WHERE client_mutation_id = p_client_mutation_id;
    IF v_parties.group_id = p_group_id
       AND v_parties.from_member_id = p_from_member_id
       AND v_parties.to_member_id = p_to_member_id
       AND v_parties.amount = p_amount
       AND upper(v_parties.currency) = upper(v_currency) THEN
      RETURN v_parties.id;
    END IF;
    RAISE EXCEPTION 'IDEMPOTENCY_KEY_REUSED: this request id was used for a different payment'
      USING ERRCODE = 'unique_violation';
  END IF;
  v_settlement_id := v_inserted_id;

  FOR v_allocation IN SELECT * FROM jsonb_array_elements(COALESCE(p_allocations, '[]'::jsonb))
  LOOP
    INSERT INTO public.settlement_allocations (settlement_id, expense_id, amount)
    VALUES (
      v_settlement_id,
      (v_allocation ->> 'expenseId')::uuid,
      (v_allocation ->> 'amount')::bigint
    )
    ON CONFLICT (settlement_id, expense_id)
    DO UPDATE SET amount = public.settlement_allocations.amount + EXCLUDED.amount;
  END LOOP;

  INSERT INTO public.activity_log (group_id, actor_member_id, verb, object_type, object_id, payload)
  VALUES (p_group_id, v_actor, 'settled', 'settlement', v_settlement_id,
          jsonb_build_object('amount', p_amount::text, 'currency', upper(v_currency),
                             'method', p_method, 'rail', v_rail,
                             'paidAt', v_paid_at)
          || CASE WHEN v_owed > p_amount
                  THEN jsonb_build_object('owed', v_owed::text) ELSE '{}'::jsonb END);

  PERFORM public.waves_record_agent_write(
    'settlement.record', p_group_id, v_settlement_id, p_amount, upper(v_currency)
  );

  IF v_actor = p_to_member_id AND p_from_member_id <> p_to_member_id THEN
    -- The person who was paid is recording it: their say-so IS the confirmation
    -- (ADR-007 only guards against the payer vouching for themselves). Going
    -- through the same UPDATE as waves_confirm_settlement keeps the transition
    -- guard, confirmed_at and the payer's "confirmed" notice working. Without
    -- this the receiver's row waited 7 days, and a placeholder payer never
    -- could confirm anything.
    UPDATE public.settlements SET status = 'confirmed' WHERE id = v_settlement_id;
    INSERT INTO public.activity_log (group_id, actor_member_id, verb, object_type, object_id, payload)
    VALUES (p_group_id, v_actor, 'confirmed', 'settlement', v_settlement_id, '{}'::jsonb);
  ELSIF v_actor = p_from_member_id THEN
    SELECT * INTO v_parties FROM public.waves_settlement_parties(v_settlement_id);
    PERFORM public.waves_notify(
      v_parties.payee_profile,
      p_group_id,
      'settlement_confirm_request',
      COALESCE(v_parties.payer_name, 'Someone') || ' says they paid you',
      'Confirm it so your balance stays right',
      'waves://group/' || p_group_id::text,
      jsonb_build_object(
        'settlementId', v_settlement_id,
        'amount', v_parties.amount,
        'currency', v_parties.currency,
        'role', 'payee',
        'counterparty', v_parties.payer_name,
        'group', v_parties.group_name
      ) || CASE WHEN v_owed > p_amount
                THEN jsonb_build_object('owed', v_owed::text) ELSE '{}'::jsonb END,
      'settle_confirm_req:' || v_settlement_id::text
    );
  END IF;

  RETURN v_settlement_id;
END
$$;

REVOKE ALL ON FUNCTION public.waves_record_settlement(p_group_id uuid, p_from_member_id uuid, p_to_member_id uuid, p_amount bigint, p_method text, p_currency character, p_note text, p_allocations jsonb, p_client_mutation_id uuid, p_rail text, p_paid_at date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.waves_record_settlement(p_group_id uuid, p_from_member_id uuid, p_to_member_id uuid, p_amount bigint, p_method text, p_currency character, p_note text, p_allocations jsonb, p_client_mutation_id uuid, p_rail text, p_paid_at date) TO authenticated, service_role;

-- ───────────────────────────────────────── per-connection limit, view-only ──

CREATE TABLE IF NOT EXISTS public.agent_client_modes (
    profile_id uuid NOT NULL REFERENCES public.profiles(id) ON UPDATE CASCADE ON DELETE CASCADE,
    client_id  text NOT NULL,
    read_only  boolean NOT NULL DEFAULT false,
    updated_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT agent_client_modes_pkey PRIMARY KEY (profile_id, client_id)
);
ALTER TABLE public.agent_client_modes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.agent_client_modes FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.agent_client_modes TO authenticated;
GRANT ALL ON public.agent_client_modes TO service_role;
DROP POLICY IF EXISTS agent_client_modes_own_read ON public.agent_client_modes;
CREATE POLICY agent_client_modes_own_read ON public.agent_client_modes
  FOR SELECT TO authenticated USING (profile_id = public.waves_current_profile_id());

-- A person chooses, per connected assistant, whether it may only look. No write policy: this RPC is the only way in.
CREATE OR REPLACE FUNCTION public.waves_set_agent_read_only(p_client_id text, p_read_only boolean)
RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE v_profile uuid := public.waves_current_profile_id();
BEGIN
  IF v_profile IS NULL THEN
    RAISE EXCEPTION 'NOT_AUTHENTICATED' USING ERRCODE = 'insufficient_privilege';
  END IF;
  -- An assistant must not be able to lift its own restriction.
  IF public.waves_agent_client_id() IS NOT NULL THEN
    RAISE EXCEPTION 'NOT_ALLOWED: an assistant cannot change its own access' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF p_client_id IS NULL OR btrim(p_client_id) = '' THEN
    RAISE EXCEPTION 'INVALID_CLIENT' USING ERRCODE = 'check_violation';
  END IF;
  INSERT INTO public.agent_client_modes (profile_id, client_id, read_only)
  VALUES (v_profile, p_client_id, coalesce(p_read_only, false))
  ON CONFLICT (profile_id, client_id)
  DO UPDATE SET read_only = EXCLUDED.read_only, updated_at = now();
END
$$;
REVOKE ALL ON FUNCTION public.waves_set_agent_read_only(text, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.waves_set_agent_read_only(text, boolean) TO authenticated, service_role;

-- First call of every remote MCP request. Counts it (120 a minute per person and client, tunable through
-- rate_limit_rules bucket 'mcp-agent') and says whether this connection is view-only.
CREATE OR REPLACE FUNCTION public.waves_agent_session() RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_client   text := public.waves_agent_client_id();
  v_profile  uuid := public.waves_current_profile_id();
  v_decision jsonb;
  v_read_only boolean;
BEGIN
  IF v_client IS NULL OR v_profile IS NULL THEN
    RETURN jsonb_build_object('allowed', true, 'readOnly', false, 'retryAfter', 0);
  END IF;
  v_decision := public.waves_rate_limit('mcp:' || v_profile::text || ':' || v_client, 'mcp-agent', 120, 60);
  IF NOT coalesce((v_decision ->> 'allowed')::boolean, false) THEN
    RETURN jsonb_build_object('allowed', false, 'readOnly', true,
      'retryAfter', greatest(coalesce((v_decision ->> 'retryAfter')::int, 1), 1));
  END IF;
  SELECT read_only INTO v_read_only FROM public.agent_client_modes
   WHERE profile_id = v_profile AND client_id = v_client;
  RETURN jsonb_build_object('allowed', true, 'readOnly', coalesce(v_read_only, false), 'retryAfter', 0);
END
$$;
REVOKE ALL ON FUNCTION public.waves_agent_session() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.waves_agent_session() TO authenticated, service_role;

-- ─────────────────────────────── view-only, enforced in the database ──
--
-- An assistant's token is an ordinary Supabase JWT, so it can reach PostgREST and every RPC directly; filtering the
-- MCP tool list is only UX. A statement-level trigger on every public table refuses INSERT, UPDATE, DELETE and
-- TRUNCATE from a connection its owner made view-only. It fires for SECURITY DEFINER RPCs too (the JWT claims stay
-- set), so no write path needs its own check. The app (no client_id claim) takes the first RETURN and is untouched.
-- A table added later needs the same trigger: packages/db/test/agent-caps-currency.test.ts fails until it has one.

CREATE OR REPLACE FUNCTION public.waves_agent_is_read_only() RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.agent_client_modes m
     WHERE m.profile_id = public.waves_current_profile_id()
       AND m.client_id = public.waves_agent_client_id()
       AND m.read_only
  );
$$;
REVOKE ALL ON FUNCTION public.waves_agent_is_read_only() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.waves_agent_is_read_only() TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.waves_agent_read_only_guard() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public', 'pg_temp'
    AS $$
BEGIN
  IF public.waves_agent_client_id() IS NOT NULL AND public.waves_agent_is_read_only() THEN
    RAISE EXCEPTION 'READ_ONLY_CONNECTION: this assistant was set to view only'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN NULL;
END
$$;
REVOKE ALL ON FUNCTION public.waves_agent_read_only_guard() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.waves_agent_read_only_guard() TO service_role;

DO $$
DECLARE t record;
BEGIN
  FOR t IN
    SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
     WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p') AND NOT c.relispartition
       -- Bookkeeping the session check and the audit trail themselves write, and Prisma's own table.
       AND c.relname NOT IN ('rate_limit_hits', 'rate_limit_rules', 'rate_limit_settings',
                             'agent_writes', 'agent_client_modes', '_prisma_migrations')
  LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS zz_agent_read_only_guard ON public.%I', t.relname);
    EXECUTE format(
      'CREATE TRIGGER zz_agent_read_only_guard BEFORE INSERT OR UPDATE OR DELETE OR TRUNCATE ON public.%I '
      'FOR EACH STATEMENT EXECUTE FUNCTION public.waves_agent_read_only_guard()', t.relname);
  END LOOP;
END
$$;

-- The tables left out above are the ones an assistant must never touch directly: its own mode, the audit trail and the
-- limit rules and counters. Their only legitimate writers are SECURITY DEFINER functions, which run as the owner, so
-- the check is the role: a statement made as `authenticated` or `anon` under an assistant's token is refused.
CREATE OR REPLACE FUNCTION public.waves_agent_protected_guard() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public', 'pg_temp'
    AS $$
BEGIN
  IF public.waves_agent_client_id() IS NOT NULL AND current_user IN ('authenticated', 'anon') THEN
    RAISE EXCEPTION 'READ_ONLY_CONNECTION: an assistant cannot change this table'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN NULL;
END
$$;
REVOKE ALL ON FUNCTION public.waves_agent_protected_guard() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.waves_agent_protected_guard() TO service_role;

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['agent_client_modes', 'agent_writes', 'rate_limit_hits', 'rate_limit_rules',
                           'rate_limit_settings', '_prisma_migrations']
  LOOP
    IF to_regclass('public.' || t) IS NOT NULL THEN
      EXECUTE format('DROP TRIGGER IF EXISTS zz_agent_protected_guard ON public.%I', t);
      EXECUTE format(
        'CREATE TRIGGER zz_agent_protected_guard BEFORE INSERT OR UPDATE OR DELETE OR TRUNCATE ON public.%I '
        'FOR EACH STATEMENT EXECUTE FUNCTION public.waves_agent_protected_guard()', t);
    END IF;
  END LOOP;
END
$$;
