-- The weekly digest says what the person actually spent.
--
-- The digest row carried `amount`, the net balance across groups, and nothing
-- for "total spent". This adds a `spent` fact: the sum of the person's own
-- expense shares for the week, in their default currency (minor units).
-- Everything else is 20260910100000_deleted_groups_out_of_balances verbatim,
-- restated because `CREATE OR REPLACE` replaces the whole body. Signature,
-- SECURITY DEFINER, search_path and grants are unchanged.

CREATE OR REPLACE FUNCTION public.waves_enqueue_weekly_digest(p_now timestamp with time zone DEFAULT now()) RETURNS integer
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_since   timestamptz := p_now - interval '7 days';
  v_week    text := to_char(date_trunc('week', p_now), 'IYYY-"W"IW');
  v_person  record;
  v_written integer := 0;
  v_id      uuid;
BEGIN
  FOR v_person IN
    SELECT p.id,
           p.default_currency,
           -- Expenses filed in the last seven days where this person actually
           -- appears: the author/user, a payer/financer, or a share participant
           -- (traveller/rider). A group bystander did not have a week to report.
           (SELECT count(*)
              FROM public.expenses e
              JOIN public.expense_versions v ON v.id = e.current_version_id
              JOIN public.group_members m
                ON m.group_id = e.group_id
               AND m.profile_id = p.id
               AND m.left_at IS NULL
              JOIN public.groups g
                ON g.id = e.group_id
               AND g.archived_at IS NULL
               AND g.deleted_at IS NULL
             WHERE e.deleted_at IS NULL
               AND e.created_at > v_since
               AND (
                 v.author_member_id = m.id
                 OR EXISTS (
                   SELECT 1 FROM public.expense_payers ep
                    WHERE ep.expense_version_id = v.id AND ep.member_id = m.id
                 )
                 OR EXISTS (
                   SELECT 1 FROM public.expense_shares es
                    WHERE es.expense_version_id = v.id AND es.member_id = m.id
                 )
               )) AS expense_count,
           -- What the person's own SHARES of those same expenses add up to, in
           -- minor units: money consumed, not money paid out for others (a
           -- payer's `expense_payers` row is deliberately ignored). Same window
           -- and same exclusions as the count above: filed in the last seven
           -- days, expense not deleted, group neither archived nor deleted,
           -- member still in the group.
           -- Currency: only shares of expenses in the person's own
           -- `default_currency`, exactly as `net_amount` below does. Adding
           -- rupees to dollars would be a lie, so other currencies are left out
           -- rather than converted.
           COALESCE((SELECT SUM(es.amount)
              FROM public.expenses e
              JOIN public.expense_versions v ON v.id = e.current_version_id
              JOIN public.group_members m
                ON m.group_id = e.group_id
               AND m.profile_id = p.id
               AND m.left_at IS NULL
              JOIN public.groups g
                ON g.id = e.group_id
               AND g.archived_at IS NULL
               AND g.deleted_at IS NULL
              JOIN public.expense_shares es
                ON es.expense_version_id = v.id AND es.member_id = m.id
             WHERE e.deleted_at IS NULL
               AND e.created_at > v_since
               AND v.currency = p.default_currency), 0) AS spent_amount,
           -- Net across every group, in their own currency only. Mixing
           -- currencies into one number would be a lie, and picking a
           -- "dominant" one would be a lie that changes week to week.
           COALESCE((
             SELECT SUM(CASE WHEN mine.side = 'to' THEN b.amount ELSE -b.amount END)
             FROM public.pairwise_balances b
             JOIN LATERAL (
               SELECT 'to' AS side FROM public.group_members m
                WHERE m.id = b.to_member_id AND m.profile_id = p.id
               UNION ALL
               SELECT 'from' FROM public.group_members m
                WHERE m.id = b.from_member_id AND m.profile_id = p.id
             ) mine ON TRUE
             JOIN public.groups g
               ON g.id = b.group_id
              AND g.archived_at IS NULL
              AND g.deleted_at IS NULL
             WHERE b.currency = p.default_currency
           ), 0) AS net_amount
    FROM public.profiles p
    WHERE NOT public.waves_is_guest(p.id)
      -- No address, no digest. The claim would suppress it a minute later
      -- anyway; not writing the row keeps the table honest about what was
      -- actually sendable.
      AND public.waves_email_for(p.id) IS NOT NULL
      AND COALESCE((p.notification_prefs ->> 'email')::boolean, TRUE)
      -- Opt-in, and the default is off. Settings → Notifications has carried
      -- "Weekly email digest … Off by default" since before anything produced
      -- one (`DEFAULT_NOTIFICATION_PREFS.weeklyEmail` is false), so a digest
      -- that shipped to everybody would make that screen a lie on the day it
      -- started working. Note the default here is FALSE, unlike every other
      -- preference in this file.
      AND COALESCE((p.notification_prefs ->> 'weeklyEmail')::boolean, FALSE)
  LOOP
    -- Nothing happened: say nothing. This is the whole difference between a
    -- digest people read and a digest people filter.
    CONTINUE WHEN v_person.expense_count = 0;

    v_id := public.waves_notify(
      v_person.id,
      NULL,
      'digest_weekly',
      'Your week on Waves',
      v_person.expense_count::text || ' expenses',
      'waves://activity',
      jsonb_build_object(
        'count', v_person.expense_count::text,
        'amount', v_person.net_amount::text,
        'spent', v_person.spent_amount::text,
        'currency', v_person.default_currency
      ),
      'digest_weekly:' || v_person.id::text || ':' || v_week
    );

    IF v_id IS NOT NULL THEN
      v_written := v_written + 1;
    END IF;
  END LOOP;

  RETURN v_written;
END
$$;

REVOKE ALL ON FUNCTION public.waves_enqueue_weekly_digest(timestamp with time zone) FROM PUBLIC;
GRANT ALL ON FUNCTION public.waves_enqueue_weekly_digest(timestamp with time zone) TO service_role;
