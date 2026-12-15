-- Group creation behind a server flag the owner controls: feature_flags.group_create_gate.
--
--   Flag ON  (the seeded default): today's rule. The first ad_reward_settings.free_groups groups are
--            free; after that a group costs ad_reward_settings.group_cost credits or one rewarded ad.
--   Flag OFF: every group is free: no ad, no credits.
-- Only `enabled` matters; rollout_percent and variants are ignored. A missing row counts as ON.
--
-- The server never enforced this; apps decide from what it reports:
--   * waves_my_ad_gate_status.createdGroups is what installed apps compare with a hard-coded 2. It is
--     0 while the flag is OFF, and groups + 2 - free_groups (floored at 0) while ON, so free_groups
--     can change without a new app release. With the seeded 2 it equals the real count, as before.
--   * New fields for current apps: groupGate, freeGroups, groupsCreated (the real count).
--   * waves_spend_credits('group') spends nothing while the flag is OFF.
-- costs.group stays at group_cost (positive) because installed apps reject a wallet whose costs are
-- not positive integers. Every function keeps its signature.
-- admin_audit records who changed the flag or the two numbers (written by the admin console).
-- Bodies below are the latest definitions (20261110120000_ad_intelligence,
-- 20270326090000_ask_v2_credits_and_costs) plus the lines above. Idempotent.

ALTER TABLE public.ad_reward_settings
  ADD COLUMN IF NOT EXISTS free_groups integer NOT NULL DEFAULT 2 CHECK (free_groups BETWEEN 0 AND 100);

INSERT INTO public.feature_flags (key, description, enabled, rollout_percent, variants)
VALUES ('group_create_gate',
  'ON: groups after the first free_groups cost group_cost credits or a rewarded ad (today). OFF: every group is free. Only Enabled matters.',
  true, 100, ARRAY['control','treatment'])
ON CONFLICT (key) DO NOTHING;

CREATE OR REPLACE FUNCTION public.waves_group_gate_on() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public','pg_temp' AS $$
  SELECT COALESCE((SELECT enabled FROM public.feature_flags WHERE key = 'group_create_gate'), true)
$$;
REVOKE ALL ON FUNCTION public.waves_group_gate_on() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.waves_group_gate_on() TO authenticated, service_role;

CREATE TABLE IF NOT EXISTS public.admin_audit (
  id bigserial PRIMARY KEY,
  at timestamptz NOT NULL DEFAULT now(),
  actor text NOT NULL,
  action text NOT NULL,
  detail jsonb NOT NULL DEFAULT '{}'::jsonb
);
ALTER TABLE public.admin_audit ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.admin_audit FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT ON TABLE public.admin_audit TO service_role;
GRANT USAGE ON SEQUENCE public.admin_audit_id_seq TO service_role;
DROP TRIGGER IF EXISTS zz_agent_read_only_guard ON public.admin_audit;
CREATE TRIGGER zz_agent_read_only_guard BEFORE INSERT OR UPDATE OR DELETE OR TRUNCATE ON public.admin_audit
  FOR EACH STATEMENT EXECUTE FUNCTION public.waves_agent_read_only_guard();

CREATE OR REPLACE FUNCTION public.waves_spend_credits(p_kind text, p_event_id uuid DEFAULT gen_random_uuid()) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','pg_temp' AS $$
DECLARE
 v_profile uuid := public.waves_current_profile_id();
 v_cost integer; v_balance integer;
BEGIN
 IF p_kind IS NULL OR p_kind NOT IN ('voice','scan','export','group','ask') THEN RAISE EXCEPTION 'Invalid credit kind'; END IF;
 IF v_profile IS NULL THEN RAISE EXCEPTION 'Not signed in'; END IF;
 IF p_event_id IS NULL THEN RAISE EXCEPTION 'Event id required'; END IF;
 -- Flag group_create_gate OFF: groups are free, no charge and no ledger row.
 IF p_kind = 'group' AND NOT public.waves_group_gate_on() THEN RETURN jsonb_build_object('ok',true,'spent',0,'free',true); END IF;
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

CREATE OR REPLACE FUNCTION public.waves_my_ad_gate_status()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_profile uuid := public.waves_current_profile_id();
  v_set public.ad_reward_settings%ROWTYPE;
  v_created timestamptz;
  v_enabled boolean := false;
  v_free boolean := false;
  v_count integer;
  v_last timestamptz;
  v_rewarded timestamptz;
  v_interstitial timestamptz;
  v_passive integer;
  v_gate boolean := public.waves_group_gate_on();
  v_groups integer;
BEGIN
  SELECT * INTO v_set FROM public.ad_reward_settings WHERE id;
  SELECT count(*) INTO v_groups FROM public.groups WHERE created_by = v_profile;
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
  SELECT count(*) FILTER (WHERE placement = 'expense_interstitial' AND outcome = 'shown'
      AND created_at >= (date_trunc('day',now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC')),
    max(created_at) FILTER (WHERE outcome IN ('shown','completed','skipped')),
    max(created_at) FILTER (WHERE outcome IN ('shown','completed','skipped') AND placement IN ('quota_rewarded','group_create_rewarded','export_rewarded')),
    max(created_at) FILTER (WHERE outcome IN ('shown','completed','skipped') AND placement = 'expense_interstitial')
    INTO v_count, v_last, v_rewarded, v_interstitial
    FROM public.ad_events WHERE profile_id = v_profile;
  SELECT count(*) INTO v_passive FROM public.ad_events WHERE profile_id = v_profile AND outcome = 'shown'
    AND placement IN ('native_list','review_banner','home_banner','activity_banner','voice_banner','settings_banner')
    AND created_at >= (date_trunc('day',now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC');
  RETURN jsonb_build_object('passiveToday',v_passive,'enabled',v_enabled AND COALESCE(v_free,false),
    'bannerEligible',COALESCE(v_enabled AND v_free AND (v_created <= now() - make_interval(days => v_set.banner_min_account_age_days)
      OR EXISTS (SELECT 1 FROM public.ads_allowlist WHERE profile_id = v_profile)), false),
    'credits',public.waves_credit_balance(v_profile),'walletCap',v_set.wallet_cap,
    'perAd',v_set.credits_per_ad,'costs',jsonb_build_object('voice',v_set.voice_cost,'scan',v_set.scan_cost,'export',v_set.export_cost,'group',v_set.group_cost),
    'createdAt',v_created,'settings',to_jsonb(v_set), 'interstitialToday',v_count,
    'lastAdAt',v_last,'lastRewardedAt',v_rewarded,'lastInterstitialAt',v_interstitial,
    'createdGroups',CASE WHEN v_gate THEN GREATEST(0, v_groups + 2 - v_set.free_groups) ELSE 0 END,
    'groupGate',v_gate,'freeGroups',v_set.free_groups,'groupsCreated',v_groups);
END $function$
;
REVOKE ALL ON FUNCTION public.waves_my_ad_gate_status() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.waves_my_ad_gate_status() TO authenticated;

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
 free_groups=COALESCE((p_settings->>'free_groups')::integer,free_groups),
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
