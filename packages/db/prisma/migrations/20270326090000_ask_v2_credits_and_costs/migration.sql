-- Ask Waves v2, server half: the money chat is no longer Pro-only, the model
-- costs credits, and every model call is costed and linked to the chat log.
--
--   1. Credits: a new credit kind `ask` (ad_reward_settings.ask_cost, default 1),
--      waves_spend_credits accepts it, waves_my_credits returns costs.ask, and the
--      ledger accepts 'spend_ask' and 'refund' rows.
--   2. waves_spending_ask_charge / _deliver / _refund: who pays for one model
--      question, decided atomically and idempotently on the client's event id
--      (ask_charges keeps one row per event). Pro with allowance left -> the
--      plan; else credits; else NO_CREDITS. A delivered answer is never refunded
--      and replays from the stored response. Service role only.
--   3. waves_spending_ask_enabled no longer requires paid (the flag stays the
--      kill switch).
--   4. Cost tracking: ask_log gains the event id and the cost of the call
--      (model, tokens, cost, latency, who paid). waves_spending_ask_record writes
--      a usage_events row per model call and folds the cost onto the ask_log row
--      for the event, creating it when the phone's log has not arrived yet;
--      waves_ask_log_write now takes p_event_id and merges into that row.
--   5. waves_admin_ask_costs / waves_admin_ask_top_users for the admin console.
--
-- ask_log still holds no profile id (its own promise: "nothing here says who
-- asked"). Per-person figures come from usage_events and credit_ledger, which
-- already carry the profile; ask_log only learns whether the asker is a test
-- account, so the admin views can leave test traffic out.
--
-- Bodies of the functions replaced here are the latest definitions
-- (20261029120000_credits, 20261110120000_ad_intelligence,
-- 20261209100000_spending_ask, 20270325090000_ask_conversation_log) plus the new lines.

-- 1. Credits -----------------------------------------------------------------------

ALTER TABLE public.ad_reward_settings
  ADD COLUMN ask_cost integer NOT NULL DEFAULT 1 CHECK (ask_cost BETWEEN 1 AND 100);

ALTER TABLE public.credit_ledger DROP CONSTRAINT credit_ledger_reason_check;
ALTER TABLE public.credit_ledger ADD CONSTRAINT credit_ledger_reason_check CHECK (reason IN
  ('ad_gate','ad_voice','ad_voluntary','ad_offer','spend_voice','spend_scan','spend_export','spend_group',
   'referral','spend_ask','refund'));

CREATE OR REPLACE FUNCTION public.waves_credit_status(p_profile uuid, p_source text) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public','pg_temp' AS $$
DECLARE
 v_profile uuid := p_profile;
 v_set public.ad_reward_settings%ROWTYPE;
 v_created timestamptz; v_enabled boolean; v_free boolean;
 v_balance integer; v_daily integer; v_hourly integer; v_vday integer; v_vweek integer;
 v_last timestamptz; v_hour_first timestamptz; v_reason text; v_next timestamptz;
 v_day timestamptz := date_trunc('day',now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC';
 v_week timestamptz := date_trunc('week',now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC';
BEGIN
 SELECT * INTO v_set FROM public.ad_reward_settings WHERE id;
  SELECT created_at INTO v_created FROM public.profiles WHERE id = v_profile;
  SELECT enabled AND public.waves_bucket('ads_gates:' || v_profile::text) < rollout_percent
    INTO v_enabled FROM public.feature_flags WHERE key = 'ads_gates';
  -- Allowlist is useful for testing rollout, but cannot bypass the master switch.
  v_enabled := COALESCE(v_enabled, false) OR (
    EXISTS (SELECT 1 FROM public.feature_flags WHERE key = 'ads_gates' AND enabled)
    AND EXISTS (SELECT 1 FROM public.ads_allowlist WHERE profile_id = v_profile));
  v_free := v_created IS NOT NULL AND NOT public.waves_is_guest(v_profile)
    AND COALESCE(public.waves_my_plan(v_profile)->>'plan','free') = 'free'
    AND NOT EXISTS (SELECT 1 FROM public.subscriptions s WHERE s.profile_id = v_profile
      AND s.tier IN ('plus','pro') AND s.status IN ('active','grace')
      AND (s.current_period_end IS NULL OR s.current_period_end > now()))
    AND public.waves_pro_trial_active(v_profile) IS NULL
    AND public.waves_voice_trial_until(v_profile) IS NULL;

 v_balance := public.waves_credit_balance(p_profile);
 SELECT count(*) FILTER (WHERE t >= v_day), count(*) FILTER (WHERE t > now()-interval '1 hour'),
 max(t), min(t) FILTER (WHERE t > now()-interval '1 hour')
 INTO v_daily,v_hourly,v_last,v_hour_first
 FROM (
  SELECT created_at AS t FROM public.ad_rewards WHERE profile_id=p_profile
  UNION ALL
  SELECT created_at FROM public.ad_events WHERE profile_id=p_profile AND outcome='completed'
   AND placement IN ('group_create_rewarded','export_rewarded')
 ) rewards;
 SELECT count(*) FILTER (WHERE created_at>=v_day), count(*) FILTER (WHERE created_at>=v_week)
 INTO v_vday,v_vweek FROM public.ad_rewards WHERE profile_id=p_profile AND kind='credit' AND source='voluntary';
 IF NOT COALESCE(v_enabled AND v_free,false) THEN v_reason := 'ineligible';
 ELSIF v_balance>=v_set.wallet_cap THEN v_reason := 'wallet_full';
 ELSIF v_last + make_interval(secs=>v_set.rewarded_gap_seconds)>now() THEN
  v_reason := 'gap'; v_next := v_last + make_interval(secs=>v_set.rewarded_gap_seconds);
 ELSIF v_hourly>=v_set.rewarded_hourly_cap THEN
  v_reason := 'hourly_cap'; v_next := v_hour_first+interval '1 hour';
 ELSIF v_daily>=v_set.rewarded_daily_cap THEN v_reason := 'daily_cap'; v_next := v_day+interval '1 day';
 ELSIF p_source='voluntary' AND v_vday>=v_set.voluntary_daily_cap THEN
  v_reason := 'voluntary_daily'; v_next := v_day+interval '1 day';
 ELSIF p_source='voluntary' AND v_vweek>=v_set.voluntary_weekly_cap THEN
  v_reason := 'voluntary_weekly'; v_next := v_week+interval '1 week';
 END IF;
 RETURN jsonb_build_object('credits',v_balance,'walletCap',v_set.wallet_cap,'perAd',v_set.credits_per_ad,
  'costs',jsonb_build_object('voice',v_set.voice_cost,'scan',v_set.scan_cost,'export',v_set.export_cost,'group',v_set.group_cost,'ask',v_set.ask_cost),
  'canWatch',v_reason IS NULL,'reason',v_reason,'nextAt',v_next,
  'rewardedToday',v_daily,'rewardedDailyCap',v_set.rewarded_daily_cap,
  'voluntaryToday',v_vday,'voluntaryDailyCap',v_set.voluntary_daily_cap,
  'voluntaryWeek',v_vweek,'voluntaryWeeklyCap',v_set.voluntary_weekly_cap);
END $$;
REVOKE ALL ON FUNCTION public.waves_credit_status(uuid,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.waves_credit_status(uuid,text) TO service_role;
-- waves_my_credits() reads waves_credit_status, so it returns costs.ask with no change of its own.

CREATE OR REPLACE FUNCTION public.waves_spend_credits(p_kind text, p_event_id uuid DEFAULT gen_random_uuid()) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','pg_temp' AS $$
DECLARE
 v_profile uuid := public.waves_current_profile_id();
 v_cost integer; v_balance integer;
BEGIN
 IF p_kind IS NULL OR p_kind NOT IN ('voice','scan','export','group','ask') THEN RAISE EXCEPTION 'Invalid credit kind'; END IF;
 IF v_profile IS NULL THEN RAISE EXCEPTION 'Not signed in'; END IF;
 IF p_event_id IS NULL THEN RAISE EXCEPTION 'Event id required'; END IF;
 IF COALESCE(public.waves_my_plan(v_profile)->>'plan','free') <> 'free'
 OR EXISTS (SELECT 1 FROM public.subscriptions WHERE profile_id=v_profile AND tier IN ('plus','pro')
  AND status IN ('active','grace') AND (current_period_end IS NULL OR current_period_end>now()))
 OR public.waves_pro_trial_active(v_profile) IS NOT NULL OR public.waves_voice_trial_until(v_profile) IS NOT NULL THEN
  RETURN jsonb_build_object('ok',true,'spent',0,'bypass',true);
 END IF;
 PERFORM public.waves_profile_lock(v_profile);
 IF EXISTS (SELECT 1 FROM public.credit_ledger WHERE ref=p_event_id::text) THEN
  IF NOT EXISTS (SELECT 1 FROM public.credit_ledger WHERE ref=p_event_id::text AND profile_id=v_profile AND reason='spend_'||p_kind) THEN
   RAISE EXCEPTION 'Event id already used';
  END IF;
  RETURN jsonb_build_object('ok',true,'spent',0,'duplicate',true);
 END IF;
 SELECT CASE p_kind WHEN 'voice' THEN voice_cost WHEN 'scan' THEN scan_cost
  WHEN 'export' THEN export_cost WHEN 'group' THEN group_cost WHEN 'ask' THEN ask_cost END
  INTO v_cost FROM public.ad_reward_settings WHERE id;
 v_balance := public.waves_credit_balance(v_profile);
 IF v_balance<v_cost THEN RETURN jsonb_build_object('ok',false,'reason','insufficient','credits',v_balance); END IF;
 INSERT INTO public.credit_ledger(profile_id,delta,reason,ref) VALUES(v_profile,-v_cost,'spend_'||p_kind,p_event_id::text);
 RETURN jsonb_build_object('ok',true,'spent',v_cost,'credits',v_balance-v_cost);
END $$;
REVOKE ALL ON FUNCTION public.waves_spend_credits(text,uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.waves_spend_credits(text,uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.waves_admin_save_ad_settings(p_settings jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
 IF p_settings ? 'placements' THEN PERFORM public.waves_validate_placements(p_settings->'placements'); END IF;
 UPDATE public.ad_reward_settings SET
 gap_min=COALESCE((p_settings->>'gap_min')::integer,gap_min),
 gap_max=COALESCE((p_settings->>'gap_max')::integer,gap_max),
 cooldown_seconds=COALESCE((p_settings->>'cooldown_seconds')::integer,cooldown_seconds),
 native_daily_cap=CASE WHEN p_settings ? 'native_daily_cap' THEN NULLIF(btrim(p_settings->>'native_daily_cap'),'')::integer ELSE native_daily_cap END,
 interstitial_daily_cap=COALESCE((p_settings->>'interstitial_daily_cap')::integer,interstitial_daily_cap),
 grace_days=COALESCE((p_settings->>'grace_days')::integer,grace_days),
 grace_expenses=COALESCE((p_settings->>'grace_expenses')::integer,grace_expenses),
 rewarded_quiet_seconds=COALESCE((p_settings->>'rewarded_quiet_seconds')::integer,rewarded_quiet_seconds),
 session_grace_seconds=COALESCE((p_settings->>'session_grace_seconds')::integer,session_grace_seconds),
 session_cap=COALESCE((p_settings->>'session_cap')::integer,session_cap),
 voice_per_ad=COALESCE((p_settings->>'voice_per_ad')::integer,voice_per_ad),
 scans_per_ad=COALESCE((p_settings->>'scans_per_ad')::integer,scans_per_ad),
 daily_cap=COALESCE((p_settings->>'daily_cap')::integer,daily_cap),
 min_account_age_days=COALESCE((p_settings->>'min_account_age_days')::integer,min_account_age_days),
 banner_min_account_age_days=COALESCE((p_settings->>'banner_min_account_age_days')::integer,banner_min_account_age_days),
 credits_per_ad=COALESCE((p_settings->>'credits_per_ad')::integer,credits_per_ad),
 voice_cost=COALESCE((p_settings->>'voice_cost')::integer,voice_cost),
 scan_cost=COALESCE((p_settings->>'scan_cost')::integer,scan_cost),
 export_cost=COALESCE((p_settings->>'export_cost')::integer,export_cost),
 group_cost=COALESCE((p_settings->>'group_cost')::integer,group_cost),
 ask_cost=COALESCE((p_settings->>'ask_cost')::integer,ask_cost),
 wallet_cap=COALESCE((p_settings->>'wallet_cap')::integer,wallet_cap),
 rewarded_daily_cap=COALESCE((p_settings->>'rewarded_daily_cap')::integer,rewarded_daily_cap),
 rewarded_hourly_cap=COALESCE((p_settings->>'rewarded_hourly_cap')::integer,rewarded_hourly_cap),
 rewarded_gap_seconds=COALESCE((p_settings->>'rewarded_gap_seconds')::integer,rewarded_gap_seconds),
 voluntary_daily_cap=COALESCE((p_settings->>'voluntary_daily_cap')::integer,voluntary_daily_cap),
 voluntary_weekly_cap=COALESCE((p_settings->>'voluntary_weekly_cap')::integer,voluntary_weekly_cap),
 interstitial_video_enabled=COALESCE((p_settings->>'interstitial_video_enabled')::boolean,interstitial_video_enabled),
 placements=COALESCE(p_settings->'placements',placements) WHERE id;
END $function$
;
REVOKE ALL ON FUNCTION public.waves_admin_save_ad_settings(jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.waves_admin_save_ad_settings(jsonb) TO service_role;

-- 2. Charging one model question ---------------------------------------------------

-- One row per client event id (one question). `attempt` grows when a refunded
-- event is charged again (the app retrying after a model failure), so each
-- attempt has its own ledger refs: 'ask:<event>:<attempt>' and
-- 'ask_refund:<event>:<attempt>'. `uses` counts how many times the charge was
-- asked for this attempt. `delivered_at` / `response` are set when an answer
-- went back to the app (waves_spending_ask_deliver): a delivered charge is never
-- refunded, and a replay of it gets the stored answer instead of a model call.
CREATE TABLE public.ask_charges (
  event_id     text PRIMARY KEY,
  profile_id   uuid NOT NULL REFERENCES public.profiles(id) ON UPDATE CASCADE ON DELETE CASCADE,
  source       text NOT NULL,
  month        text,
  cost         integer NOT NULL DEFAULT 0,
  attempt      integer NOT NULL DEFAULT 1,
  uses         integer NOT NULL DEFAULT 1,
  created_at   timestamptz NOT NULL DEFAULT now(),
  refunded_at  timestamptz,
  delivered_at timestamptz,
  response     jsonb,
  CONSTRAINT ask_charges_event_shape CHECK (event_id ~ '^[0-9A-Za-z-]{8,64}$'),
  CONSTRAINT ask_charges_source_known CHECK (source IN ('plan', 'credits')),
  CONSTRAINT ask_charges_cost_sane CHECK (cost BETWEEN 0 AND 100),
  CONSTRAINT ask_charges_attempt_sane CHECK (attempt BETWEEN 1 AND 100 AND uses BETWEEN 1 AND 100),
  CONSTRAINT ask_charges_response_size CHECK (response IS NULL OR octet_length(response::text) <= 32768),
  CONSTRAINT ask_charges_settled_once CHECK (delivered_at IS NULL OR refunded_at IS NULL)
);
CREATE INDEX ask_charges_profile_created_idx ON public.ask_charges (profile_id, created_at);
ALTER TABLE public.ask_charges ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.ask_charges FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.ask_charges TO service_role;
CREATE TRIGGER zz_agent_read_only_guard BEFORE INSERT OR UPDATE OR DELETE OR TRUNCATE ON public.ask_charges
  FOR EACH STATEMENT EXECUTE FUNCTION public.waves_agent_read_only_guard();

-- Who pays for one model question, in this order:
--   1. paid with this month's allowance left -> {ok, source:'plan', used, limit}
--   2. wallet >= ask_cost                    -> {ok, source:'credits', credits_left, cost}
--   3. otherwise                             -> {ok:false, reason:'NO_CREDITS', credits, cost, per_ad}
-- The same event id again (a retry; another person's id raises):
--   * delivered -> {ok, duplicate, delivered:true, response}: the stored answer, no
--     model call and no charge ({ok:false, reason:'EVENT_USED'} if it was too big to keep);
--   * charged, undelivered, unrefunded (the first call is in flight or died) -> once,
--     within 15 minutes, {ok, duplicate}: one more model call, no charge; after that
--     {ok:false, reason:'EVENT_USED'};
--   * refunded -> charged afresh as its next attempt, unless it was refunded after its
--     free replay (uses = 2): then {ok:false, reason:'EVENT_USED'}.
-- p_pro_limit is PRO_MONTHLY_SPENDING_ASKS (packages/core/src/billing/plans.ts).
CREATE FUNCTION public.waves_spending_ask_charge(p_profile uuid, p_event_id text, p_pro_limit integer DEFAULT 60)
RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_row     public.ask_charges%ROWTYPE;
  v_found   boolean;
  v_attempt integer := 1;
  v_quota   jsonb;
  v_cost    integer;
  v_per_ad  integer;
  v_balance integer;
  v_used    integer;
BEGIN
  IF p_profile IS NULL OR p_event_id IS NULL OR p_event_id !~ '^[0-9A-Za-z-]{8,64}$' THEN
    RAISE EXCEPTION 'invalid ask charge' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  PERFORM public.waves_profile_lock(p_profile);
  -- Two people can never race on one event id: the second waits here.
  PERFORM pg_advisory_xact_lock(hashtextextended('ask_event:' || p_event_id, 0));

  SELECT * INTO v_row FROM public.ask_charges WHERE event_id = p_event_id FOR UPDATE;
  v_found := FOUND;
  IF v_found THEN
    IF v_row.profile_id <> p_profile THEN
      RAISE EXCEPTION 'event id already used' USING ERRCODE = 'unique_violation';
    END IF;
    IF v_row.delivered_at IS NOT NULL THEN
      IF v_row.response IS NULL THEN
        RETURN jsonb_build_object('ok', false, 'reason', 'EVENT_USED');
      END IF;
      RETURN jsonb_build_object('ok', true, 'source', v_row.source, 'duplicate', true,
        'delivered', true, 'response', v_row.response);
    END IF;
    IF v_row.refunded_at IS NULL THEN
      IF v_row.uses < 2 AND v_row.created_at > now() - interval '15 minutes' THEN
        UPDATE public.ask_charges SET uses = uses + 1 WHERE event_id = p_event_id;
        IF v_row.source = 'plan' THEN
          SELECT count INTO v_used FROM public.ai_usage
           WHERE profile_id = p_profile AND feature = 'spending_ask' AND month = v_row.month;
          RETURN jsonb_build_object('ok', true, 'source', 'plan', 'duplicate', true,
            'used', COALESCE(v_used, 0), 'limit', p_pro_limit);
        END IF;
        RETURN jsonb_build_object('ok', true, 'source', 'credits', 'duplicate', true,
          'credits_left', public.waves_credit_balance(p_profile), 'cost', v_row.cost);
      END IF;
      RETURN jsonb_build_object('ok', false, 'reason', 'EVENT_USED');
    END IF;
    -- Refunded after its one free replay: this event id has had its model calls.
    IF v_row.uses >= 2 THEN
      RETURN jsonb_build_object('ok', false, 'reason', 'EVENT_USED');
    END IF;
    v_attempt := v_row.attempt + 1;
    IF v_attempt > 20 THEN
      RETURN jsonb_build_object('ok', false, 'reason', 'EVENT_USED');
    END IF;
  END IF;

  -- 1. The plan's monthly allowance.
  IF public.waves_profile_is_paid(p_profile) THEN
    v_quota := public.waves_ai_usage_reserve(p_profile, 'spending_ask', p_pro_limit);
    IF (v_quota ->> 'allowed')::boolean THEN
      INSERT INTO public.ask_charges AS c (event_id, profile_id, source, month, cost, attempt, uses, created_at, refunded_at)
      VALUES (p_event_id, p_profile, 'plan', v_quota ->> 'month', 0, v_attempt, 1, now(), NULL)
      ON CONFLICT (event_id) DO UPDATE
        SET source = 'plan', month = excluded.month, cost = 0, attempt = excluded.attempt,
            uses = 1, created_at = now(), refunded_at = NULL;
      RETURN jsonb_build_object('ok', true, 'source', 'plan',
        'used', (v_quota ->> 'used')::integer, 'limit', (v_quota ->> 'limit')::integer);
    END IF;
  END IF;

  -- 2. The credit wallet.
  SELECT ask_cost, credits_per_ad INTO v_cost, v_per_ad FROM public.ad_reward_settings WHERE id;
  v_balance := public.waves_credit_balance(p_profile);
  IF v_balance >= v_cost THEN
    INSERT INTO public.credit_ledger (profile_id, delta, reason, ref)
    VALUES (p_profile, -v_cost, 'spend_ask', 'ask:' || p_event_id || ':' || v_attempt);
    INSERT INTO public.ask_charges AS c (event_id, profile_id, source, month, cost, attempt, uses, created_at, refunded_at)
    VALUES (p_event_id, p_profile, 'credits', NULL, v_cost, v_attempt, 1, now(), NULL)
    ON CONFLICT (event_id) DO UPDATE
      SET source = 'credits', month = NULL, cost = excluded.cost, attempt = excluded.attempt,
          uses = 1, created_at = now(), refunded_at = NULL;
    RETURN jsonb_build_object('ok', true, 'source', 'credits', 'credits_left', v_balance - v_cost, 'cost', v_cost);
  END IF;

  -- 3. Nothing to pay with.
  RETURN jsonb_build_object('ok', false, 'reason', 'NO_CREDITS',
    'credits', v_balance, 'cost', v_cost, 'per_ad', v_per_ad);
END
$$;
REVOKE ALL ON FUNCTION public.waves_spending_ask_charge(uuid, text, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.waves_spending_ask_charge(uuid, text, integer) TO service_role;

-- Marks the charge delivered: an answer went back to the app. Keeps the response
-- (when it fits in 32 KB) so a replay of the event gets it without a model call.
-- A refunded or unknown charge is not delivered ({ok:false}).
CREATE FUNCTION public.waves_spending_ask_deliver(p_profile uuid, p_event_id text, p_response jsonb) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
BEGIN
  IF p_profile IS NULL OR p_event_id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'UNKNOWN');
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('ask_event:' || p_event_id, 0));
  UPDATE public.ask_charges
     SET delivered_at = COALESCE(delivered_at, now()),
         response = CASE WHEN p_response IS NOT NULL AND octet_length(p_response::text) <= 32768
                         THEN p_response END
   WHERE event_id = p_event_id AND profile_id = p_profile AND refunded_at IS NULL;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'UNKNOWN');
  END IF;
  RETURN jsonb_build_object('ok', true);
END
$$;
REVOKE ALL ON FUNCTION public.waves_spending_ask_deliver(uuid, text, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.waves_spending_ask_deliver(uuid, text, jsonb) TO service_role;

-- Gives back what waves_spending_ask_charge took for this event, once. A second
-- call, an unknown event or another person's event changes nothing; a delivered
-- charge (the person got their answer) is never refunded ({ok:false, reason:'DELIVERED'}).
CREATE FUNCTION public.waves_spending_ask_refund(p_profile uuid, p_event_id text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_row public.ask_charges%ROWTYPE;
BEGIN
  IF p_profile IS NULL OR p_event_id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'UNKNOWN');
  END IF;
  PERFORM public.waves_profile_lock(p_profile);
  PERFORM pg_advisory_xact_lock(hashtextextended('ask_event:' || p_event_id, 0));
  SELECT * INTO v_row FROM public.ask_charges
   WHERE event_id = p_event_id AND profile_id = p_profile FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'UNKNOWN');
  END IF;
  IF v_row.delivered_at IS NOT NULL THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'DELIVERED');
  END IF;
  IF v_row.refunded_at IS NOT NULL THEN
    RETURN jsonb_build_object('ok', true, 'source', v_row.source, 'duplicate', true,
      'credits_left', public.waves_credit_balance(p_profile));
  END IF;
  IF v_row.source = 'plan' THEN
    PERFORM public.waves_ai_usage_refund(p_profile, 'spending_ask', v_row.month);
  ELSIF v_row.cost > 0 THEN
    INSERT INTO public.credit_ledger (profile_id, delta, reason, ref)
    VALUES (p_profile, v_row.cost, 'refund', 'ask_refund:' || p_event_id || ':' || v_row.attempt);
  END IF;
  UPDATE public.ask_charges SET refunded_at = now() WHERE event_id = p_event_id;
  RETURN jsonb_build_object('ok', true, 'source', v_row.source,
    'credits_left', public.waves_credit_balance(p_profile));
END
$$;
REVOKE ALL ON FUNCTION public.waves_spending_ask_refund(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.waves_spending_ask_refund(uuid, text) TO service_role;

-- 3. The gate no longer asks for a plan ----------------------------------------------
-- guest -> off; allowlisted -> on; flag off -> off (the kill switch wins); rollout hash.
CREATE OR REPLACE FUNCTION public.waves_spending_ask_enabled(p_profile uuid) RETURNS boolean
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_flag public.feature_flags%ROWTYPE;
BEGIN
  IF p_profile IS NULL OR public.waves_is_guest(p_profile) THEN
    RETURN false;
  END IF;
  IF EXISTS (SELECT 1 FROM public.screenshot_import_allowlist WHERE profile_id = p_profile) THEN
    RETURN true;
  END IF;
  SELECT * INTO v_flag FROM public.feature_flags WHERE key = 'spending_ask';
  IF NOT FOUND OR NOT v_flag.enabled THEN
    RETURN false;
  END IF;
  RETURN public.waves_bucket('spending_ask:' || p_profile::text) < v_flag.rollout_percent;
END
$$;
REVOKE ALL ON FUNCTION public.waves_spending_ask_enabled(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.waves_spending_ask_enabled(uuid) TO service_role;

UPDATE public.feature_flags
   SET description = 'Ask Waves model answers (spending-ask edge function). Everyone signed in (not guests); each question is paid by the Pro allowance or by credits. Off except screenshot_import_allowlist; enabled + rollout_percent opens it to a percentage.'
 WHERE key = 'spending_ask';

-- 4. Cost tracking on the chat log ---------------------------------------------------

ALTER TABLE public.ask_log
  ADD COLUMN event_id      text,
  ADD COLUMN model         text,
  ADD COLUMN input_tokens  integer,
  ADD COLUMN output_tokens integer,
  ADD COLUMN cost_minor    numeric(14, 6),
  ADD COLUMN cost_currency text,
  ADD COLUMN latency_ms    integer,
  ADD COLUMN charge_source text,
  ADD COLUMN ai_calls      integer NOT NULL DEFAULT 0,
  ADD COLUMN test_account  boolean NOT NULL DEFAULT false,
  ADD CONSTRAINT ask_log_event_shape CHECK (event_id IS NULL OR event_id ~ '^[0-9A-Za-z-]{8,64}$'),
  ADD CONSTRAINT ask_log_model_len CHECK (char_length(model) <= 120),
  ADD CONSTRAINT ask_log_tokens_nonneg CHECK (COALESCE(input_tokens, 0) >= 0 AND COALESCE(output_tokens, 0) >= 0),
  ADD CONSTRAINT ask_log_cost_nonneg CHECK (cost_minor IS NULL OR cost_minor >= 0),
  ADD CONSTRAINT ask_log_cost_currency_shape CHECK (cost_currency IS NULL OR cost_currency ~ '^[A-Z]{3}$'),
  ADD CONSTRAINT ask_log_latency_nonneg CHECK (latency_ms IS NULL OR latency_ms >= 0),
  ADD CONSTRAINT ask_log_charge_source_known CHECK (charge_source IS NULL OR charge_source IN ('plan', 'credits'));

-- A row the server made before the phone's log arrived has no text yet.
ALTER TABLE public.ask_log DROP CONSTRAINT ask_log_has_question;
ALTER TABLE public.ask_log ADD CONSTRAINT ask_log_has_question
  CHECK (question IS NOT NULL OR chip IS NOT NULL OR event_id IS NOT NULL);
-- Questions answered by an action reader on the phone are logged as 'action'.
ALTER TABLE public.ask_log DROP CONSTRAINT ask_log_source_known;
ALTER TABLE public.ask_log ADD CONSTRAINT ask_log_source_known
  CHECK (source = ANY (ARRAY['chip', 'phone', 'action', 'ai', 'pro_prompt', 'no_match']));

CREATE UNIQUE INDEX ask_log_event_id_key ON public.ask_log (event_id) WHERE event_id IS NOT NULL;
-- (created_at) is ask_log_created_idx from 20270325090000. Per-person cost reads go
-- to usage_events (profile_id, created_at), which already has that index.

-- The phone's write, now with the event id of an AI question. Same checks and
-- limits as before. With p_event_id, the row the server made for that event (if
-- it came first) becomes this turn's row, so one question is one row whichever
-- side writes first; a turn already stored takes the server's cost fields over.
DROP FUNCTION public.waves_ask_log_write(uuid, integer, text, text, text, text, text, text, text, text, text);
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
  p_app_version text,
  p_event_id text DEFAULT NULL
) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_me       uuid := public.waves_current_profile_id();
  v_question text := nullif(left(btrim(p_question), 1000), '');
  v_chip     text := nullif(left(btrim(p_chip), 200), '');
  v_source   text := lower(btrim(p_source));
  v_plan     text := nullif(lower(btrim(p_plan)), '');
  v_event    text := nullif(btrim(p_event_id), '');
  v_test     boolean;
  v_ev       public.ask_log%ROWTYPE;
  v_turn_id  bigint;
BEGIN
  IF v_me IS NULL THEN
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
  IF v_source IS NULL OR v_source NOT IN ('chip', 'phone', 'action', 'ai', 'pro_prompt', 'no_match') THEN
    RAISE EXCEPTION 'unknown source' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF v_plan IS NOT NULL AND v_plan NOT IN ('free', 'pro') THEN
    RAISE EXCEPTION 'unknown plan' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF v_event IS NOT NULL AND v_event !~ '^[0-9A-Za-z-]{8,64}$' THEN
    RAISE EXCEPTION 'bad event id' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  v_test := EXISTS (SELECT 1 FROM public.test_accounts t WHERE t.user_id = v_me);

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

  IF v_event IS NOT NULL THEN
    -- Same lock as waves_spending_ask_record: one of the two writers goes first.
    PERFORM pg_advisory_xact_lock(hashtextextended('ask_log_event:' || v_event, 0));
    SELECT * INTO v_ev FROM public.ask_log WHERE event_id = v_event;
    IF FOUND THEN
      SELECT id INTO v_turn_id FROM public.ask_log WHERE chat_id = p_chat_id AND turn = p_turn;
      IF v_turn_id IS NULL OR v_turn_id = v_ev.id THEN
        -- The server's row becomes this turn.
        UPDATE public.ask_log
           SET chat_id = p_chat_id, turn = p_turn, question = v_question, chip = v_chip,
               intent = nullif(left(btrim(p_intent), 64), ''), source = v_source,
               answer_kind = nullif(left(btrim(p_answer_kind), 64), ''),
               ai_reply = nullif(left(btrim(p_ai_reply), 4000), ''), plan = v_plan,
               locale = nullif(left(btrim(p_locale), 35), ''),
               app_version = nullif(left(btrim(p_app_version), 32), ''),
               test_account = test_account OR v_test
         WHERE id = v_ev.id;
        RETURN;
      END IF;
      -- The turn is already stored: fold the server's cost into it and drop the server's row.
      DELETE FROM public.ask_log WHERE id = v_ev.id;
      UPDATE public.ask_log
         SET event_id = v_event, model = v_ev.model, input_tokens = v_ev.input_tokens,
             output_tokens = v_ev.output_tokens, cost_minor = v_ev.cost_minor,
             cost_currency = v_ev.cost_currency, latency_ms = v_ev.latency_ms,
             charge_source = v_ev.charge_source, ai_calls = v_ev.ai_calls,
             test_account = test_account OR v_ev.test_account
       WHERE id = v_turn_id;
    END IF;
  END IF;

  INSERT INTO public.ask_log
    (chat_id, turn, question, chip, intent, source, answer_kind, ai_reply, plan, locale, app_version,
     event_id, test_account)
  VALUES
    (p_chat_id, p_turn, v_question, v_chip,
     nullif(left(btrim(p_intent), 64), ''), v_source,
     nullif(left(btrim(p_answer_kind), 64), ''),
     nullif(left(btrim(p_ai_reply), 4000), ''), v_plan,
     nullif(left(btrim(p_locale), 35), ''),
     nullif(left(btrim(p_app_version), 32), ''),
     v_event, v_test)
  ON CONFLICT (chat_id, turn) DO UPDATE
    SET question = excluded.question, chip = excluded.chip, intent = excluded.intent,
        source = excluded.source, answer_kind = excluded.answer_kind,
        ai_reply = excluded.ai_reply, plan = excluded.plan, locale = excluded.locale,
        app_version = excluded.app_version,
        event_id = COALESCE(excluded.event_id, ask_log.event_id),
        test_account = ask_log.test_account OR excluded.test_account;

  -- Opportunistic retention (see waves_ask_log_prune); the created_at index keeps it cheap.
  IF random() < 0.002 THEN
    PERFORM public.waves_ask_log_prune();
  END IF;
END
$$;
REVOKE ALL ON FUNCTION public.waves_ask_log_write(uuid, integer, text, text, text, text, text, text, text, text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.waves_ask_log_write(uuid, integer, text, text, text, text, text, text, text, text, text, text) TO authenticated, service_role;

-- The edge function's write, once per model call (success or failure):
--   * a usage_events row (kind 'spending_ask'): tokens, cost in whole US cents
--     (rounded, the column is an integer) and the exact cost, model, event id,
--     outcome and latency in metadata;
--   * the ask_log row for the event, created when the phone has not logged it
--     yet (a random chat id, turn 0, source 'ai', no text), with the calls'
--     tokens and cost added up, the latest model and latency, and who paid.
-- p_cost_usd is OpenRouter's usage.cost (US dollars); NULL when it gave none.
CREATE FUNCTION public.waves_spending_ask_record(
  p_profile uuid,
  p_event_id text,
  p_model text,
  p_input_tokens integer,
  p_output_tokens integer,
  p_cost_usd numeric,
  p_latency_ms integer,
  p_charge_source text,
  p_ok boolean
) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_cents  numeric := round(GREATEST(COALESCE(p_cost_usd, 0), 0) * 100, 6);
  v_in     integer := GREATEST(COALESCE(p_input_tokens, 0), 0);
  v_out    integer := GREATEST(COALESCE(p_output_tokens, 0), 0);
  v_model  text := left(COALESCE(p_model, ''), 120);
  v_source text := CASE WHEN p_charge_source IN ('plan', 'credits') THEN p_charge_source END;
  v_test   boolean;
BEGIN
  IF p_profile IS NULL OR p_event_id IS NULL OR p_event_id !~ '^[0-9A-Za-z-]{8,64}$' THEN
    RAISE EXCEPTION 'invalid ask record' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  v_test := EXISTS (SELECT 1 FROM public.test_accounts t WHERE t.user_id = p_profile);

  INSERT INTO public.usage_events (profile_id, kind, input_tokens, output_tokens, cost_minor, currency, metadata)
  VALUES (p_profile, 'spending_ask', v_in, v_out, round(v_cents)::bigint, 'USD',
          jsonb_build_object('eventId', p_event_id, 'model', v_model, 'ok', COALESCE(p_ok, false),
                             'latencyMs', p_latency_ms, 'costMinorExact', v_cents,
                             'chargeSource', v_source));

  PERFORM pg_advisory_xact_lock(hashtextextended('ask_log_event:' || p_event_id, 0));
  UPDATE public.ask_log
     SET model = v_model,
         input_tokens = COALESCE(input_tokens, 0) + v_in,
         output_tokens = COALESCE(output_tokens, 0) + v_out,
         cost_minor = COALESCE(cost_minor, 0) + v_cents,
         cost_currency = 'USD',
         latency_ms = GREATEST(COALESCE(p_latency_ms, 0), 0),
         charge_source = COALESCE(v_source, charge_source),
         ai_calls = ai_calls + 1,
         test_account = test_account OR v_test
   WHERE event_id = p_event_id;
  IF NOT FOUND THEN
    INSERT INTO public.ask_log
      (chat_id, turn, source, event_id, model, input_tokens, output_tokens, cost_minor,
       cost_currency, latency_ms, charge_source, ai_calls, test_account)
    VALUES
      (gen_random_uuid(), 0, 'ai', p_event_id, v_model, v_in, v_out, v_cents,
       'USD', GREATEST(COALESCE(p_latency_ms, 0), 0), v_source, 1, v_test);
  END IF;
END
$$;
REVOKE ALL ON FUNCTION public.waves_spending_ask_record(uuid, text, text, integer, integer, numeric, integer, text, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.waves_spending_ask_record(uuid, text, text, integer, integer, numeric, integer, text, boolean) TO service_role;

-- 5. Admin cost views ---------------------------------------------------------------

-- Per day (UTC) over the last p_days days (1..365): questions logged and their
-- sources (ask_log), model calls, tokens and cost in US cents (usage_events,
-- kind 'spending_ask'), credits spent on Ask net of refunds (credit_ledger) and
-- distinct people who used the model. Test accounts are left out unless asked.
CREATE FUNCTION public.waves_admin_ask_costs(p_days integer DEFAULT 30, p_include_test boolean DEFAULT false)
  RETURNS TABLE(day date, questions bigint, chip bigint, phone bigint, action bigint, ai bigint,
                no_match bigint, pro_prompt bigint, ai_calls bigint, input_tokens bigint,
                output_tokens bigint, cost_minor numeric, credits_spent bigint, users bigint)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
  WITH days AS (
    SELECT generate_series(current_date - (least(greatest(COALESCE(p_days, 30), 1), 365) - 1), current_date, interval '1 day')::date AS day
  ),
  log AS (
    SELECT (l.created_at AT TIME ZONE 'UTC')::date AS day,
           count(*) FILTER (WHERE l.question IS NOT NULL OR l.chip IS NOT NULL) AS questions,
           count(*) FILTER (WHERE l.source = 'chip') AS chip,
           count(*) FILTER (WHERE l.source = 'phone') AS phone,
           count(*) FILTER (WHERE l.source = 'action') AS action,
           count(*) FILTER (WHERE l.source = 'ai') AS ai,
           count(*) FILTER (WHERE l.source = 'no_match') AS no_match,
           count(*) FILTER (WHERE l.source = 'pro_prompt') AS pro_prompt
      FROM public.ask_log l
     WHERE l.created_at >= current_date - (least(greatest(COALESCE(p_days, 30), 1), 365) - 1)
       AND (COALESCE(p_include_test, false) OR NOT l.test_account)
     GROUP BY 1
  ),
  calls AS (
    SELECT (u.created_at AT TIME ZONE 'UTC')::date AS day,
           count(*) AS ai_calls,
           COALESCE(sum(u.input_tokens), 0)::bigint AS input_tokens,
           COALESCE(sum(u.output_tokens), 0)::bigint AS output_tokens,
           COALESCE(sum(COALESCE((u.metadata ->> 'costMinorExact')::numeric, u.cost_minor)), 0) AS cost_minor,
           count(DISTINCT u.profile_id) AS users
      FROM public.usage_events u
     WHERE u.kind = 'spending_ask'
       AND u.created_at >= current_date - (least(greatest(COALESCE(p_days, 30), 1), 365) - 1)
       AND (COALESCE(p_include_test, false)
            OR NOT EXISTS (SELECT 1 FROM public.test_accounts t WHERE t.user_id = u.profile_id))
     GROUP BY 1
  ),
  credits AS (
    SELECT (c.created_at AT TIME ZONE 'UTC')::date AS day,
           (COALESCE(sum(-c.delta) FILTER (WHERE c.reason = 'spend_ask'), 0)
            - COALESCE(sum(c.delta) FILTER (WHERE c.reason = 'refund' AND c.ref LIKE 'ask\_refund:%'), 0))::bigint AS spent
      FROM public.credit_ledger c
     WHERE (c.reason = 'spend_ask' OR (c.reason = 'refund' AND c.ref LIKE 'ask\_refund:%'))
       AND c.created_at >= current_date - (least(greatest(COALESCE(p_days, 30), 1), 365) - 1)
       AND (COALESCE(p_include_test, false)
            OR NOT EXISTS (SELECT 1 FROM public.test_accounts t WHERE t.user_id = c.profile_id))
     GROUP BY 1
  )
  SELECT d.day,
         COALESCE(l.questions, 0), COALESCE(l.chip, 0), COALESCE(l.phone, 0), COALESCE(l.action, 0),
         COALESCE(l.ai, 0), COALESCE(l.no_match, 0), COALESCE(l.pro_prompt, 0),
         COALESCE(k.ai_calls, 0), COALESCE(k.input_tokens, 0), COALESCE(k.output_tokens, 0),
         COALESCE(k.cost_minor, 0), COALESCE(c.spent, 0), COALESCE(k.users, 0)
    FROM days d
    LEFT JOIN log l ON l.day = d.day
    LEFT JOIN calls k ON k.day = d.day
    LEFT JOIN credits c ON c.day = d.day
   ORDER BY d.day DESC;
$$;
REVOKE ALL ON FUNCTION public.waves_admin_ask_costs(integer, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.waves_admin_ask_costs(integer, boolean) TO service_role;

-- The people whose model questions cost the most over the last p_days days.
-- questions = distinct event ids they asked the model; ai_calls counts every
-- model call (a fallback model is a second call).
CREATE FUNCTION public.waves_admin_ask_top_users(
  p_days integer DEFAULT 30,
  p_include_test boolean DEFAULT false,
  p_limit integer DEFAULT 50
) RETURNS TABLE(profile_id uuid, questions bigint, ai_calls bigint, cost_minor numeric,
                credits_spent bigint, last_at timestamptz)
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
  SELECT k.profile_id, k.questions, k.ai_calls, k.cost_minor, COALESCE(c.spent, 0), k.last_at
    FROM calls k
    LEFT JOIN credits c ON c.profile_id = k.profile_id
   WHERE COALESCE(p_include_test, false)
      OR NOT EXISTS (SELECT 1 FROM public.test_accounts t WHERE t.user_id = k.profile_id)
   ORDER BY k.cost_minor DESC, k.ai_calls DESC, k.profile_id
   LIMIT least(greatest(COALESCE(p_limit, 50), 1), 500);
$$;
REVOKE ALL ON FUNCTION public.waves_admin_ask_top_users(integer, boolean, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.waves_admin_ask_top_users(integer, boolean, integer) TO service_role;
