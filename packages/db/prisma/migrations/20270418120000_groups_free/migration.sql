-- Every group is free: no credit charge and no ad gate on creating a group, for every client version.
--
-- The server never enforced the rule; installed apps decide from what the server tells them:
--   * waves_my_ad_gate_status.createdGroups: apps ask for an ad once it reaches 2. Now always 0, so
--     an online app sees "no ad needed" and creates the group straight away.
--   * waves_spend_credits('group'): now spends nothing and writes no ledger row.
-- Signatures are unchanged. costs.group (waves_credit_status, waves_my_credits, the gate status) is
-- left at ad_reward_settings.group_cost on purpose: installed apps reject a wallet whose costs are
-- not positive integers and would hide their credits screen. Existing 'spend_group' ledger rows stay.
-- Bodies below are the latest definitions (20261110120000_ad_intelligence,
-- 20270326090000_ask_v2_credits_and_costs) plus the lines above.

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
    'perAd',v_set.credits_per_ad,'costs',jsonb_build_object('voice',v_set.voice_cost,'scan',v_set.scan_cost,'export',v_set.export_cost,'group',v_set.group_cost),
    'createdAt',v_created,'settings',to_jsonb(v_set), 'interstitialToday',v_count,
    'lastAdAt',v_last,'lastRewardedAt',v_rewarded,'lastInterstitialAt',v_interstitial,
    'createdGroups',0);
END $function$
;
REVOKE ALL ON FUNCTION public.waves_my_ad_gate_status() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.waves_my_ad_gate_status() TO authenticated;
