-- Public demo accounts: a shared login whose password is published (the Show HN
-- demo). Such an account must not be able to reach anybody outside itself.
--
-- A separate admin-only table rather than a column on `profiles`: a signed-in
-- user can update their own profile row, so a flag there could unflag itself.
-- Nothing but the service role can write this table.
CREATE TABLE public.public_demo_accounts (
  profile_id uuid PRIMARY KEY,
  marked_at  timestamptz NOT NULL DEFAULT now(),
  note       text CHECK (note IS NULL OR length(note) <= 200)
);
ALTER TABLE public.public_demo_accounts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.public_demo_accounts FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.public_demo_accounts TO service_role;
-- Every public table carries the view-only-assistant guard (see 20270118090000).
CREATE TRIGGER zz_agent_read_only_guard BEFORE INSERT OR UPDATE OR DELETE OR TRUNCATE ON public.public_demo_accounts
  FOR EACH STATEMENT EXECUTE FUNCTION public.waves_agent_read_only_guard();

CREATE FUNCTION public.waves_is_public_demo(p_profile uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$ SELECT p_profile IS NOT NULL AND EXISTS (SELECT 1 FROM public.public_demo_accounts WHERE profile_id = p_profile) $$;
REVOKE ALL ON FUNCTION public.waves_is_public_demo(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.waves_is_public_demo(uuid) TO service_role;

-- 1. A group with a demo account in it holds demo accounts only. This one rule
--    covers every way a stranger could be pulled in or pull the demo in: join
--    links, invites, member claims and links, adding by email or phone. With no
--    real person in the group, nothing the demo does can notify, email or push
--    to anyone (those all start from a group the recipient belongs to).
CREATE FUNCTION public.waves_guard_demo_members() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_demo boolean;
BEGIN
  IF NEW.profile_id IS NULL THEN RETURN NEW; END IF;
  v_demo := public.waves_is_public_demo(NEW.profile_id);
  IF EXISTS (
    SELECT 1 FROM public.group_members m
     WHERE m.group_id = NEW.group_id AND m.id <> NEW.id AND m.profile_id IS NOT NULL
       AND public.waves_is_public_demo(m.profile_id) <> v_demo
  ) THEN
    RAISE EXCEPTION 'PUBLIC_DEMO: the shared demo account cannot share a group with a real account'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN NEW;
END
$$;
REVOKE ALL ON FUNCTION public.waves_guard_demo_members() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER waves_guard_demo_members
  BEFORE INSERT OR UPDATE OF profile_id ON public.group_members
  FOR EACH ROW EXECUTE FUNCTION public.waves_guard_demo_members();

-- 2. No invite or join link for a demo group, whoever mints it.
CREATE FUNCTION public.waves_guard_demo_invites() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
BEGIN
  IF public.waves_is_public_demo(NEW.created_by)
     OR public.waves_is_public_demo(public.waves_current_profile_id())
     OR EXISTS (
       SELECT 1 FROM public.group_members m
        WHERE m.group_id = NEW.group_id AND public.waves_is_public_demo(m.profile_id)
     ) THEN
    RAISE EXCEPTION 'PUBLIC_DEMO: the shared demo account cannot create invite links'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN NEW;
END
$$;
REVOKE ALL ON FUNCTION public.waves_guard_demo_invites() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER waves_guard_demo_invites
  BEFORE INSERT ON public.invites
  FOR EACH ROW EXECUTE FUNCTION public.waves_guard_demo_invites();

-- 3. Generic "a demo account may not do this": the column named in the trigger
--    argument holds the profile. Used for deleting the account, enabling
--    two-step (it would lock everyone out) and registering OAuth apps (a
--    consent screen on our domain with an attacker's name and redirect).
CREATE FUNCTION public.waves_guard_demo_refuses() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_row jsonb := CASE WHEN TG_OP = 'DELETE' THEN to_jsonb(OLD) ELSE to_jsonb(NEW) END;
BEGIN
  IF public.waves_is_public_demo((v_row ->> TG_ARGV[0])::uuid) THEN
    RAISE EXCEPTION 'PUBLIC_DEMO: not available on the shared demo account (% on %)', TG_OP, TG_TABLE_NAME
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END
$$;
REVOKE ALL ON FUNCTION public.waves_guard_demo_refuses() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER waves_demo_no_delete BEFORE DELETE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.waves_guard_demo_refuses('id');
CREATE TRIGGER waves_demo_no_two_step BEFORE INSERT ON public.two_step_secrets
  FOR EACH ROW EXECUTE FUNCTION public.waves_guard_demo_refuses('profile_id');
CREATE TRIGGER waves_demo_no_app BEFORE INSERT ON public.api_apps
  FOR EACH ROW EXECUTE FUNCTION public.waves_guard_demo_refuses('owner_profile_id');

-- 4. Sign-in identity: email, phone and password cannot change, and the account
--    cannot be deleted. A change of email or phone is written to
--    email_change / phone_change before the confirmation mail or SMS goes out,
--    so refusing here also stops those messages. Attached only where auth.users
--    exists (CI runs on bare Postgres, where this is a no-op).
CREATE FUNCTION public.waves_guard_demo_auth() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
BEGIN
  IF NOT public.waves_is_public_demo(OLD.id) THEN
    IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
    RETURN NEW;
  END IF;
  IF TG_OP = 'DELETE'
     OR NEW.email IS DISTINCT FROM OLD.email
     OR NEW.phone IS DISTINCT FROM OLD.phone
     OR NEW.encrypted_password IS DISTINCT FROM OLD.encrypted_password
     OR COALESCE(NEW.email_change, '') <> COALESCE(OLD.email_change, '')
     OR COALESCE(NEW.phone_change, '') <> COALESCE(OLD.phone_change, '') THEN
    RAISE EXCEPTION 'PUBLIC_DEMO: the shared demo account cannot change its sign-in or be deleted'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN NEW;
END
$$;
REVOKE ALL ON FUNCTION public.waves_guard_demo_auth() FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.waves_attach_demo_auth_guard() RETURNS void
    LANGUAGE plpgsql
    SET search_path TO 'public', 'pg_temp'
    AS $$
BEGIN
  IF to_regclass('auth.users') IS NULL THEN
    RAISE NOTICE 'no auth.users (bare Postgres) - demo auth guard skipped';
    RETURN;
  END IF;
  DROP TRIGGER IF EXISTS waves_guard_demo_auth ON auth.users;
  CREATE TRIGGER waves_guard_demo_auth
    BEFORE UPDATE OF email, phone, encrypted_password, email_change, phone_change OR DELETE ON auth.users
    FOR EACH ROW EXECUTE FUNCTION public.waves_guard_demo_auth();
END
$$;
REVOKE ALL ON FUNCTION public.waves_attach_demo_auth_guard() FROM PUBLIC, anon, authenticated;
SELECT public.waves_attach_demo_auth_guard();
