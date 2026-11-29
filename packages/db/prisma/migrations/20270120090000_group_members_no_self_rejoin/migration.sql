-- PF-1 (docs/security/personal-family-2026-11-29.md): someone who left cannot clear their own
-- left_at and be back without a new invite. Rejoining goes through the definer join RPCs.
-- Body copied from 20261110090000_company_managers_pools; only the left_at check is new.
CREATE OR REPLACE FUNCTION public.waves_guard_membership_columns()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  IF current_user NOT IN ('anon', 'authenticated') THEN
    RETURN NEW;
  END IF;

  IF NEW.manager_id IS DISTINCT FROM OLD.manager_id THEN RAISE EXCEPTION 'FORBIDDEN_COLUMN: use member assign' USING ERRCODE='insufficient_privilege'; END IF;
  IF NEW.daily_rate_minor IS DISTINCT FROM OLD.daily_rate_minor THEN
    RAISE EXCEPTION 'FORBIDDEN_COLUMN: use company member rate RPC' USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF NEW.role IS DISTINCT FROM OLD.role THEN
    RAISE EXCEPTION 'FORBIDDEN_COLUMN: a role is not yours to change'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF NEW.profile_id IS DISTINCT FROM OLD.profile_id THEN
    RAISE EXCEPTION 'FORBIDDEN_COLUMN: a ghost is claimed by an admin approving a request, not by an update'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF NEW.group_id IS DISTINCT FROM OLD.group_id THEN
    RAISE EXCEPTION 'FORBIDDEN_COLUMN: a membership cannot move between groups'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF NEW.removed_at IS DISTINCT FROM OLD.removed_at
     OR NEW.removed_by IS DISTINCT FROM OLD.removed_by THEN
    RAISE EXCEPTION 'FORBIDDEN_COLUMN: a removal is recorded by waves_remove_member, not by an update'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF OLD.removed_at IS NOT NULL AND NEW.left_at IS DISTINCT FROM OLD.left_at THEN
    RAISE EXCEPTION 'FORBIDDEN_COLUMN: a removed member comes back through a new invite, not an update'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF OLD.left_at IS NOT NULL AND NEW.left_at IS NULL THEN
    RAISE EXCEPTION 'FORBIDDEN_COLUMN: come back through a new invite, not an update'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF NEW.merged_into_member_id IS DISTINCT FROM OLD.merged_into_member_id THEN
    RAISE EXCEPTION 'FORBIDDEN_COLUMN: a placeholder is merged by waves_merge_member_into, not by an update'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF OLD.profile_id IS NULL
     AND (NEW.vpa IS DISTINCT FROM OLD.vpa
       OR NEW.payment_handle IS DISTINCT FROM OLD.payment_handle
       OR NEW.payment_rail IS DISTINCT FROM OLD.payment_rail
       OR NEW.invite_email IS DISTINCT FROM OLD.invite_email
       OR NEW.invite_phone IS DISTINCT FROM OLD.invite_phone)
     AND NOT public.is_group_admin(OLD.group_id) THEN
    RAISE EXCEPTION 'FORBIDDEN_COLUMN: only an admin changes a placeholder''s payment or contact details'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  RETURN NEW;
END
$function$;

REVOKE ALL ON FUNCTION public.waves_guard_membership_columns() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.waves_guard_membership_columns() TO service_role;
