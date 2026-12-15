-- Every group is free: no credit charge and no ad gate on creating a group, for every client version.
--
-- The server never enforced the rule; installed apps decide from what the server tells them:
--   * waves_my_ad_gate_status.createdGroups: apps ask for an ad once it reaches 2. Now always 0, so
--     an online app sees "no ad needed" and creates the group straight away.
--   * costs.group (waves_my_ad_gate_status, waves_credit_status / waves_my_credits): now 0.
--   * waves_spend_credits('group'): now spends nothing and writes no ledger row.
-- Signatures are unchanged. Existing 'spend_group' ledger rows and the ad_reward_settings.group_cost
-- column stay as history. Bodies below are the latest definitions
-- (20261110120000_ad_intelligence, 20270326090000_ask_v2_credits_and_costs) plus the lines above.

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
  'costs',jsonb_build_object('voice',v_set.voice_cost,'scan',v_set.scan_cost,'export',v_set.export_cost,'group',0,'ask',v_set.ask_cost),
  'canWatch',v_reason IS NULL,'reason',v_reason,'nextAt',v_next,
  'rewardedToday',v_daily,'rewardedDailyCap',v_set.rewarded_daily_cap,
  'voluntaryToday',v_vday,'voluntaryDailyCap',v_set.voluntary_daily_cap,
  'voluntaryWeek',v_vweek,'voluntaryWeeklyCap',v_set.voluntary_weekly_cap);
END $$;
REVOKE ALL ON FUNCTION public.waves_credit_status(uuid,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.waves_credit_status(uuid,text) TO service_role;

CREATE OR REPLACE FUNCTION public.waves_spend_credits(p_kind text, p_event_id uuid DEFAULT gen_random_uuid()) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','pg_temp' AS $$
DECLARE
 v_profile uuid := public.waves_current_profile_id();
 v_cost integer; v_balance integer;
BEGIN
 IF p_kind IS NULL OR p_kind NOT IN ('voice','scan','export','group','ask') THEN RAISE EXCEPTION 'Invalid credit kind'; END IF;
 IF v_profile IS NULL THEN RAISE EXCEPTION 'Not signed in'; END IF;
 IF p_event_id IS NULL THEN RAISE EXCEPTION 'Event id required'; END IF;
 -- Groups are free for everyone: no charge, no ledger row. Kept so installed apps that still call it get a clean answer.
 IF p_kind = 'group' THEN RETURN jsonb_build_object('ok',true,'spent',0,'free',true); END IF;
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
    'perAd',v_set.credits_per_ad,'costs',jsonb_build_object('voice',v_set.voice_cost,'scan',v_set.scan_cost,'export',v_set.export_cost,'group',0),
    'createdAt',v_created,'settings',to_jsonb(v_set), 'interstitialToday',v_count,
    'lastAdAt',v_last,'lastRewardedAt',v_rewarded,'lastInterstitialAt',v_interstitial,
    'createdGroups',0);
END $function$
;
REVOKE ALL ON FUNCTION public.waves_my_ad_gate_status() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.waves_my_ad_gate_status() TO authenticated;
