-- Any member of a group can UPDATE its row (groups_update is is_group_member), and the column guard
-- only restricts which columns. In a company that let an employee or a vendor login rename the
-- company, archive it, or change its country and time zone. Details of a company are the owner's.
CREATE OR REPLACE FUNCTION public.waves_company_group_details_owner_only()
RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  -- Allowlist, not denylist: a non-admin may change nothing on a company row except the bookkeeping stamps.
  -- SECURITY DEFINER RPCs run as the table owner, not anon/authenticated, so they skip this on purpose and
  -- each checks the caller's role itself (settings, tags, departments, two-step, slots ...).
  IF current_user NOT IN ('anon','authenticated') OR (OLD.type::text <> 'company' AND NEW.type::text <> 'company') THEN RETURN NEW; END IF;
  IF (to_jsonb(NEW) - ARRAY['updated_at','updated_seq']) IS DISTINCT FROM (to_jsonb(OLD) - ARRAY['updated_at','updated_seq'])
     AND NOT public.is_group_admin(OLD.id) THEN
    RAISE EXCEPTION 'NOT_AN_ADMIN: only the owner changes the company details' USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.waves_company_group_details_owner_only() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS zzz_company_group_details_owner_only ON public.groups;
CREATE TRIGGER zzz_company_group_details_owner_only BEFORE UPDATE ON public.groups
  FOR EACH ROW EXECUTE FUNCTION public.waves_company_group_details_owner_only();
