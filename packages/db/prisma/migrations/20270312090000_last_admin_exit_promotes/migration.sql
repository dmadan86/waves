-- B-242: the last admin can leave, or delete their account, and the group is left with nobody
-- who can remove members, change roles or delete it.
--
-- When a real admin goes (left_at is set, or the login is erased: profile_id -> NULL) and no
-- other live admin with an account remains, promote the longest-standing live member with an
-- account, in the same transaction. If nobody else is live nothing is promoted: the group is
-- empty, which harms nobody, and deleting an account must never be blocked.
--
-- A trigger rather than an edit of waves_delete_my_account, which carries a generated agent
-- guard (the same reason 20270305000100 used one). It runs as the function owner, so
-- waves_guard_membership_columns (which refuses a role change from `authenticated`) lets the
-- promotion through. Rollback: DROP TRIGGER group_members_promote_on_admin_exit; DROP FUNCTION
-- public.waves_promote_on_last_admin_exit().
CREATE OR REPLACE FUNCTION public.waves_promote_on_last_admin_exit() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
BEGIN
  -- Two admins leaving at once, in separate transactions, must not each see the other still here:
  -- serialize per group. The second waits for the first to commit, then reads fresh state.
  PERFORM 1 FROM public.groups WHERE id = NEW.group_id FOR UPDATE;
  IF EXISTS (SELECT 1 FROM public.group_members
              WHERE group_id = NEW.group_id AND id <> NEW.id AND role = 'admin'
                AND left_at IS NULL AND profile_id IS NOT NULL) THEN
    RETURN NULL;
  END IF;
  UPDATE public.group_members SET role = 'admin'
   WHERE id = (SELECT id FROM public.group_members
                WHERE group_id = NEW.group_id AND id <> NEW.id
                  AND left_at IS NULL AND profile_id IS NOT NULL
                ORDER BY created_at, id LIMIT 1);
  RETURN NULL;
END
$$;

REVOKE ALL ON FUNCTION public.waves_promote_on_last_admin_exit() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.waves_promote_on_last_admin_exit() TO service_role;

CREATE TRIGGER group_members_promote_on_admin_exit
  AFTER UPDATE OF left_at, profile_id ON public.group_members
  FOR EACH ROW
  WHEN (OLD.role = 'admin' AND OLD.profile_id IS NOT NULL
        AND ((OLD.left_at IS NULL AND NEW.left_at IS NOT NULL) OR NEW.profile_id IS NULL))
  EXECUTE FUNCTION public.waves_promote_on_last_admin_exit();
