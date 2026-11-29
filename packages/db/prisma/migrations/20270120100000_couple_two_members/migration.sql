-- PF-2 (docs/security/personal-family-2026-11-29.md): a couple group holds at most 2 live account
-- members, so a stranger who gets hold of a join link cannot receive the couple's rental history.
-- Ghosts (profile_id NULL) do not count: they have no devices. The group row is locked so two
-- joins at once cannot both pass the count.
CREATE OR REPLACE FUNCTION public.waves_couple_cap_members()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF NEW.profile_id IS NULL OR NEW.left_at IS NOT NULL OR NEW.removed_at IS NOT NULL THEN
    RETURN NEW;
  END IF;
  -- An UPDATE that leaves an already live account member live is not a new member.
  IF TG_OP = 'UPDATE' AND OLD.profile_id IS NOT NULL AND OLD.left_at IS NULL AND OLD.removed_at IS NULL
     AND OLD.group_id = NEW.group_id THEN
    RETURN NEW;
  END IF;
  PERFORM 1 FROM public.groups WHERE id = NEW.group_id AND type::text = 'couple' FOR NO KEY UPDATE;
  IF NOT FOUND THEN
    RETURN NEW;
  END IF;
  IF (SELECT count(*) FROM public.group_members m
       WHERE m.group_id = NEW.group_id AND m.id <> NEW.id AND m.profile_id IS NOT NULL
         AND m.left_at IS NULL AND m.removed_at IS NULL) >= 2 THEN
    RAISE EXCEPTION 'COUPLE_FULL: a couple has two people' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.waves_couple_cap_members() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.waves_couple_cap_members() TO service_role;
DROP TRIGGER IF EXISTS zz_group_members_couple_cap ON public.group_members;
CREATE TRIGGER zz_group_members_couple_cap BEFORE INSERT OR UPDATE ON public.group_members
  FOR EACH ROW EXECUTE FUNCTION public.waves_couple_cap_members();

-- Converting a bigger group into a couple would skip the member cap above.
CREATE OR REPLACE FUNCTION public.waves_couple_cap_group()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF NEW.type::text = 'couple' AND OLD.type::text IS DISTINCT FROM 'couple'
     AND (SELECT count(*) FROM public.group_members m
           WHERE m.group_id = NEW.id AND m.profile_id IS NOT NULL
             AND m.left_at IS NULL AND m.removed_at IS NULL) > 2 THEN
    RAISE EXCEPTION 'COUPLE_FULL: a couple has two people' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.waves_couple_cap_group() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.waves_couple_cap_group() TO service_role;
DROP TRIGGER IF EXISTS zz_groups_couple_cap ON public.groups;
CREATE TRIGGER zz_groups_couple_cap BEFORE UPDATE OF type ON public.groups
  FOR EACH ROW EXECUTE FUNCTION public.waves_couple_cap_group();
