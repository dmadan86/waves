-- Every new account holds an automatic Pro trial (subscriptions.store = 'trial').
-- The admin campaign numbers counted it as a paid plan, so every registration
-- looked like a conversion. Paid now means a store purchase: not promo, not trial.
-- Bodies are unchanged from 20261212090000 except that one condition; grants stay.

CREATE OR REPLACE FUNCTION public.waves_admin_campaign_funnel(p_campaign_id uuid) RETURNS TABLE(cohort text, people bigint, seen bigint, redeemed bigint, paid bigint)
    LANGUAGE sql STABLE
    SET search_path TO 'public', 'pg_temp'
    AS $$
  WITH c AS (
    SELECT * FROM public.campaigns WHERE id = p_campaign_id
  ),
  audience AS (
    SELECT p.id AS profile_id,
           public.waves_campaign_cohort(c.id, p.id) AS cohort
      FROM public.profiles p
      CROSS JOIN c
     WHERE (c.audience_countries IS NULL OR p.country_code = ANY (c.audience_countries))
       AND p.created_at <= c.ends_at
       AND NOT EXISTS (SELECT 1 FROM public.test_accounts t WHERE t.user_id = p.id)
  )
  SELECT
    a.cohort,
    count(*)::bigint,
    count(*) FILTER (
      WHERE EXISTS (
        SELECT 1 FROM public.campaign_impressions i
         WHERE i.campaign_id = p_campaign_id AND i.profile_id = a.profile_id
      )
    )::bigint,
    count(*) FILTER (
      WHERE EXISTS (
        SELECT 1
          FROM public.promo_redemptions r
          JOIN c ON c.promo_code = r.code
         WHERE r.profile_id = a.profile_id
      )
    )::bigint,
    -- Paid means a real store purchase, not the giveaway. `store NOT IN ('promo','trial')` is
    -- the whole distinction: counting the comped rows here would report every
    -- campaign as a total success.
    count(*) FILTER (
      WHERE EXISTS (
        SELECT 1
          FROM public.subscriptions s
          CROSS JOIN c
         WHERE s.profile_id = a.profile_id
           AND s.store NOT IN ('promo', 'trial')
           AND s.created_at >= c.starts_at
      )
    )::bigint
  FROM audience a
  GROUP BY a.cohort
  ORDER BY a.cohort;
$$;

CREATE OR REPLACE FUNCTION public.waves_admin_campaigns(p_days integer DEFAULT 30) RETURNS TABLE(
  source text,
  medium text,
  campaign text,
  installs bigint,
  registrations bigint,
  activated bigint,
  subscriptions bigint
)
    LANGUAGE sql STABLE
    SET search_path TO 'public', 'pg_temp'
    AS $$
  WITH win AS (
    SELECT (current_date - (GREATEST(p_days, 1) - 1))::date AS since
  ),
  inst AS (
    SELECT DISTINCT ON (e.install_id)
           e.install_id,
           e.occurred_at,
           COALESCE(e.props ->> 'source', '(none)')   AS source,
           COALESCE(e.props ->> 'medium', '(none)')   AS medium,
           COALESCE(e.props ->> 'campaign', '(none)') AS campaign
      FROM public.app_events e, win
     WHERE e.name = 'app_installed' AND e.occurred_at::date >= win.since
       AND NOT EXISTS (SELECT 1 FROM public.app_events x
                          JOIN public.test_accounts t ON t.user_id = x.profile_id
                         WHERE x.install_id = e.install_id)
     ORDER BY e.install_id, e.occurred_at
  ),
  creations AS (SELECT * FROM public.waves_admin_creations((SELECT since FROM win))),
  -- One row per (install, registered profile).
  reg AS (
    SELECT DISTINCT i.install_id, p.id AS profile_id, p.created_at
      FROM inst i
      JOIN public.app_events ev ON ev.install_id = i.install_id AND ev.profile_id IS NOT NULL
      JOIN public.profiles p ON p.id = ev.profile_id
     WHERE NOT public.waves_is_guest(p.id) AND NOT EXISTS (SELECT 1 FROM public.test_accounts t WHERE t.user_id = p.id)
  ),
  reg_flags AS (
    SELECT r.install_id,
           (r.created_at + interval '7 days' <= now()) AS act_mature,
           EXISTS (
             SELECT 1 FROM creations x
              WHERE x.profile_id = r.profile_id
                AND x.created_at >= r.created_at
                AND x.created_at < r.created_at + interval '7 days'
           ) AS is_activated,
           EXISTS (
             SELECT 1 FROM public.subscriptions s
              WHERE s.profile_id = r.profile_id
                AND s.tier IN ('plus', 'pro')
                AND s.store NOT IN ('promo', 'trial')
                AND s.created_at >= (SELECT i.occurred_at FROM inst i WHERE i.install_id = r.install_id)
           ) AS is_subscribed
      FROM reg r
  ),
  per_install AS (
    SELECT i.source, i.medium, i.campaign, i.install_id,
           EXISTS (SELECT 1 FROM reg_flags f WHERE f.install_id = i.install_id) AS registered,
           EXISTS (SELECT 1 FROM reg_flags f WHERE f.install_id = i.install_id AND f.act_mature AND f.is_activated) AS activated,
           EXISTS (SELECT 1 FROM reg_flags f WHERE f.install_id = i.install_id AND f.is_subscribed) AS subscribed
      FROM inst i
  )
  SELECT q.source, q.medium, q.campaign,
         count(*)::bigint,
         count(*) FILTER (WHERE q.registered)::bigint,
         count(*) FILTER (WHERE q.activated)::bigint,
         count(*) FILTER (WHERE q.subscribed)::bigint
    FROM per_install q
   GROUP BY q.source, q.medium, q.campaign
   ORDER BY count(*) DESC, q.source, q.medium, q.campaign;
$$;
