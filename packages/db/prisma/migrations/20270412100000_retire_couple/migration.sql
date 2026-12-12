-- Retire Couple: one Family space. Applied to prod 2026-12-12 (owner approved).

DROP TRIGGER IF EXISTS zz_group_members_couple_cap ON public.group_members;
DROP TRIGGER IF EXISTS zz_groups_couple_cap ON public.groups;
DROP FUNCTION IF EXISTS public.waves_couple_cap_members();
DROP FUNCTION IF EXISTS public.waves_couple_cap_group();

CREATE OR REPLACE FUNCTION public.waves_couple_to_family()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NEW.type::text = 'couple' THEN
    NEW.type := 'home';
  END IF;
  RETURN NEW;
END
$$;
REVOKE ALL ON FUNCTION public.waves_couple_to_family() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.waves_couple_to_family() TO service_role;

CREATE TRIGGER aa_groups_couple_to_family
BEFORE INSERT OR UPDATE OF type ON public.groups
FOR EACH ROW EXECUTE FUNCTION public.waves_couple_to_family();

-- groups_stamp_seq stamps this type change for sync pulls. groups_log_changes
-- records it in activity_log; groups_family_verified skips home-to-home.
UPDATE public.groups SET type = 'home' WHERE type::text = 'couple';
