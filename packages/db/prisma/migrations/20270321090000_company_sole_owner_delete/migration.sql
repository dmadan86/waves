-- Account deletion no longer strands a company without an owner. waves_delete_my_account turns every
-- membership into a nameless ghost (profile_id -> NULL), so the sole owner of a company with employees
-- could delete their account and leave the company with nobody able to pay staff, change roles or delete
-- it (waves_promote_on_last_admin_exit deliberately skips companies).
--
-- Now, erasing the login of a company's only live owner while another live login is still in the company
-- is refused with LAST_OWNER_COMPANY: <group id>, which aborts the whole erasure. A sole owner alone in the
-- company, or one with a second owner, is unaffected.
--
-- A trigger rather than an edit of waves_delete_my_account, which carries a generated agent guard
-- (20270120120000; the same reason 20270305000100 and 20270312090000 used triggers). Two owners erasing
-- at once serialize on the same per-group lock as the B-242 promotion, then recheck.
-- Rollback: DROP TRIGGER group_members_company_owner_erase_guard ON public.group_members;
--           DROP FUNCTION public.waves_company_owner_erase_guard().
CREATE OR REPLACE FUNCTION public.waves_company_owner_erase_guard() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public', 'pg_temp'
    AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.groups
                  WHERE id = NEW.group_id AND type::text = 'company' AND deleted_at IS NULL) THEN
    RETURN NEW;
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(NEW.group_id::text, 242));
  IF NOT EXISTS (SELECT 1 FROM public.group_members o
                  WHERE o.group_id = NEW.group_id AND o.id <> NEW.id AND o.role::text = 'admin'
                    AND o.profile_id IS NOT NULL AND o.left_at IS NULL AND o.removed_at IS NULL)
     AND EXISTS (SELECT 1 FROM public.group_members o
                  WHERE o.group_id = NEW.group_id AND o.id <> NEW.id
                    AND o.profile_id IS NOT NULL AND o.left_at IS NULL AND o.removed_at IS NULL) THEN
    RAISE EXCEPTION 'LAST_OWNER_COMPANY: %', NEW.group_id
      USING ERRCODE = 'check_violation',
            HINT = 'Make someone else an owner of the company, or delete the company, then delete the account.';
  END IF;
  RETURN NEW;
END
$$;
REVOKE ALL ON FUNCTION public.waves_company_owner_erase_guard() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER group_members_company_owner_erase_guard
  BEFORE UPDATE OF profile_id ON public.group_members
  FOR EACH ROW
  WHEN (OLD.profile_id IS NOT NULL AND NEW.profile_id IS NULL AND OLD.role::text = 'admin'
        AND OLD.left_at IS NULL AND OLD.removed_at IS NULL)
  EXECUTE FUNCTION public.waves_company_owner_erase_guard();
