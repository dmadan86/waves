-- Remember when a push token died, so the admin can estimate uninstalls.
--
-- `revoked_at` already goes on when Expo says `DeviceNotRegistered`, but it is
-- a general soft-revoke, so on its own it does not say "the app is gone".
-- `invalidated_at` is set only by the dead-token path of `waves_finish_push`
-- (ticket-time refusal and the later receipt both end there). A reinstall
-- re-registers the token and clears `revoked_at`, which makes the token live
-- again for the admin check below whatever `invalidated_at` still says.

ALTER TABLE public.push_tokens ADD COLUMN invalidated_at timestamptz;

CREATE OR REPLACE FUNCTION public.waves_finish_push(p_delivered uuid[] DEFAULT '{}'::uuid[], p_failed uuid[] DEFAULT '{}'::uuid[], p_revoke text[] DEFAULT '{}'::text[]) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
BEGIN
  -- 'sent' rather than 'delivered': Expo accepting a message is as much as
  -- this layer can know. `push_next_retry_at` is cleared alongside it — a
  -- terminal row should not still carry scheduling metadata for a retry
  -- that will never run.
  UPDATE public.notifications
     SET push_status = 'sent',
         push_next_retry_at = NULL
   WHERE id = ANY(p_delivered);

  -- A failure counts itself and, under 3 attempts, schedules the next one —
  -- 3 minutes after the first, 9 after the second. The third leaves
  -- `push_next_retry_at` null: `push_attempts < 3` alone would still be true
  -- at attempt 3, so the claim above needs this to know there is no fourth
  -- try coming.
  UPDATE public.notifications
     SET push_status = 'failed',
         push_attempts = push_attempts + 1,
         push_next_retry_at = CASE
           WHEN push_attempts + 1 < 3
             THEN now() + (power(3, push_attempts + 1) * interval '1 minute')
           ELSE NULL
         END
   WHERE id = ANY(p_failed);

  -- Soft, not deleted: the row is evidence of a device that existed, and the
  -- same token coming back later is a reinstall rather than a new device.
  UPDATE public.push_tokens
     SET revoked_at = now(),
         invalidated_at = now()
   WHERE expo_push_token = ANY(p_revoke) AND revoked_at IS NULL;
END
$$;

-- People whose every push token is dead and who have not been seen since the
-- last one died: the "probably uninstalled" estimate. It needs notifications
-- to have been allowed once (no token, no signal). Service role only, like
-- every waves_admin_* function.
CREATE FUNCTION public.waves_admin_dead_push_users(p_ids uuid[]) RETURNS TABLE(profile_id uuid, died_at timestamptz)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
  SELECT t.profile_id, max(t.invalidated_at) AS died_at
    FROM public.push_tokens t
   WHERE t.profile_id = ANY(p_ids)
   GROUP BY t.profile_id
  HAVING bool_and(t.revoked_at IS NOT NULL AND t.invalidated_at IS NOT NULL)
     AND NOT EXISTS (
       SELECT 1 FROM public.device_sessions d
        WHERE d.profile_id = t.profile_id
          AND d.last_seen_at > max(t.invalidated_at)
     );
$$;

REVOKE ALL ON FUNCTION public.waves_admin_dead_push_users(uuid[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.waves_admin_dead_push_users(uuid[]) TO service_role;

REVOKE ALL ON FUNCTION public.waves_finish_push(uuid[], uuid[], text[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.waves_finish_push(uuid[], uuid[], text[]) TO service_role;
