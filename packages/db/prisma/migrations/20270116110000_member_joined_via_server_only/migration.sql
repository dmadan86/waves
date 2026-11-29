-- joined_via records how someone came in (invite link, creator, ghost ...). It was writable through the
-- column grant by the member themself; no client writes it, so a direct write is now refused.
CREATE OR REPLACE FUNCTION public.waves_guard_joined_via()
RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  -- A direct insert (the placeholder policy) records nothing; only the server says how someone came in.
  IF TG_OP = 'INSERT' THEN
    IF current_user IN ('anon','authenticated') THEN NEW.joined_via := NULL; END IF;
    RETURN NEW;
  END IF;
  IF current_user IN ('anon','authenticated') AND NEW.joined_via IS DISTINCT FROM OLD.joined_via THEN
    RAISE EXCEPTION 'FORBIDDEN_COLUMN: joined_via is recorded by the server' USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.waves_guard_joined_via() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS zz_group_members_guard_joined_via ON public.group_members;
CREATE TRIGGER zz_group_members_guard_joined_via BEFORE INSERT OR UPDATE ON public.group_members
  FOR EACH ROW EXECUTE FUNCTION public.waves_guard_joined_via();
