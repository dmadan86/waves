-- Company people lifecycle (QA 2026-11-29, docs/qa/company-flows-2026-11-29.md).
--
-- 1. The last owner could leave a company that still had people in it (Settings > Leave is a plain
--    left_at write). Nobody was left to approve, pay wages, invite or restore anyone. Now refused
--    with LAST_OWNER while other people remain; the group row is locked so two co-owners leaving
--    at the same moment cannot both pass.
-- 2. A vendor login that left, or was removed from the people list, stayed linked to its vendor
--    (company_vendors.member_id). The vendor screen hides "Invite" for a linked vendor and
--    waves_company_vendor_invite refused with VENDOR_ALREADY_LINKED, so the vendor could never come
--    back. Leaving now unlinks the vendor (any path), and existing stale links are cleared.
-- 3. A live vendor login could be turned into an owner, manager or employee by a role change while
--    still linked to the vendor ledger. Refused with VENDOR_ROLE: remove the vendor and invite the
--    person as staff instead.

CREATE FUNCTION public.waves_company_lifecycle_guard() RETURNS trigger
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','pg_temp' AS $$
BEGIN
 IF NOT public.waves_is_company(NEW.group_id) THEN RETURN NEW; END IF;
 IF OLD.role::text='admin' AND OLD.left_at IS NULL AND OLD.removed_at IS NULL
  AND (NEW.left_at IS NOT NULL OR NEW.removed_at IS NOT NULL OR NEW.role IS DISTINCT FROM OLD.role) THEN
  PERFORM 1 FROM public.groups WHERE id=NEW.group_id FOR UPDATE;
  IF NOT EXISTS(SELECT 1 FROM public.group_members o WHERE o.group_id=NEW.group_id AND o.id<>NEW.id AND o.role::text='admin'
     AND o.profile_id IS NOT NULL AND o.left_at IS NULL AND o.removed_at IS NULL)
   AND EXISTS(SELECT 1 FROM public.group_members o WHERE o.group_id=NEW.group_id AND o.id<>NEW.id
     AND o.profile_id IS NOT NULL AND o.left_at IS NULL AND o.removed_at IS NULL) THEN
   RAISE EXCEPTION 'LAST_OWNER: make someone else an owner first' USING ERRCODE='check_violation';
  END IF;
 END IF;
 IF OLD.role::text='vendor' AND OLD.left_at IS NULL AND NEW.left_at IS NULL AND NEW.role IS DISTINCT FROM OLD.role THEN
  RAISE EXCEPTION 'VENDOR_ROLE: remove the vendor and invite them as staff' USING ERRCODE='check_violation';
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.waves_company_lifecycle_guard() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER company_lifecycle_guard BEFORE UPDATE ON public.group_members
 FOR EACH ROW EXECUTE FUNCTION public.waves_company_lifecycle_guard();

CREATE FUNCTION public.waves_company_vendor_login_left() RETURNS trigger
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','pg_temp' AS $$
BEGIN
 UPDATE public.company_vendors SET member_id=NULL,version=version+1,updated_at=now() WHERE member_id=NEW.id;
 RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION public.waves_company_vendor_login_left() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER company_vendor_login_left AFTER UPDATE OF left_at,removed_at ON public.group_members
 FOR EACH ROW WHEN (OLD.left_at IS NULL AND OLD.removed_at IS NULL AND (NEW.left_at IS NOT NULL OR NEW.removed_at IS NOT NULL))
 EXECUTE FUNCTION public.waves_company_vendor_login_left();

UPDATE public.company_vendors v SET member_id=NULL,version=v.version+1,updated_at=now()
 FROM public.group_members m WHERE m.id=v.member_id AND (m.left_at IS NOT NULL OR m.removed_at IS NOT NULL);
