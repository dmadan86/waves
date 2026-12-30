-- Waves Business has no guests: a login that creates a business or joins one needs an account. Personal Waves keeps
-- its guests; nothing in `public` changes.
--
-- One check for every way in, on the two rows that make a person part of a business. People recorded without a login
-- (workers, clients, vendors) have no profile and are not affected.
CREATE FUNCTION business.waves_guard_no_guests() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
DECLARE
  v_person uuid;
BEGIN
  IF TG_TABLE_NAME = 'groups' THEN
    v_person := NEW.created_by;
  ELSIF TG_OP = 'INSERT' OR OLD.profile_id IS DISTINCT FROM NEW.profile_id THEN
    v_person := NEW.profile_id;
  END IF;
  IF v_person IS NOT NULL AND public.waves_is_guest(v_person) THEN
    RAISE EXCEPTION 'ACCOUNT_REQUIRED: sign up or log in to use Waves Business'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN NEW;
END
$$;

REVOKE ALL ON FUNCTION business.waves_guard_no_guests() FROM PUBLIC, anon, authenticated;

-- Named to run before the other row triggers, so that a guest always gets ACCOUNT_REQUIRED.
CREATE TRIGGER a_no_guests BEFORE INSERT ON business.groups
  FOR EACH ROW EXECUTE FUNCTION business.waves_guard_no_guests();
CREATE TRIGGER a_no_guests BEFORE INSERT OR UPDATE OF profile_id ON business.group_members
  FOR EACH ROW EXECUTE FUNCTION business.waves_guard_no_guests();

-- As in 20270501090000, without the guest trial and the one group a guest could have.
CREATE OR REPLACE FUNCTION business.waves_create_group(p_name text DEFAULT NULL::text, p_type text DEFAULT 'other'::text, p_currency character DEFAULT 'INR'::bpchar, p_emoji text DEFAULT NULL::text, p_simplify boolean DEFAULT true, p_group_id uuid DEFAULT NULL::uuid, p_photo_path text DEFAULT NULL::text, p_country character DEFAULT NULL::bpchar, p_creator_member_id uuid DEFAULT NULL::uuid, p_company_default_daily_rate_minor bigint DEFAULT NULL::bigint) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
DECLARE
  v_profile_id uuid := public.waves_current_profile_id();
  v_group_id   uuid;
  v_member_id  uuid;
  v_name       text := nullif(btrim(coalesce(p_name, '')), '');
  v_country    char(2) := nullif(btrim(upper(coalesce(p_country, ''))), '');
BEGIN
  IF v_profile_id IS NULL THEN
    RAISE EXCEPTION 'NOT_AUTHENTICATED: a group needs an owner'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = v_profile_id) THEN
    RAISE EXCEPTION 'NO_PROFILE: profile % does not exist', v_profile_id
      USING ERRCODE = 'foreign_key_violation';
  END IF;

  IF p_group_id IS NOT NULL AND EXISTS (SELECT 1 FROM business.groups WHERE id = p_group_id) THEN
    IF NOT EXISTS (
      SELECT 1 FROM business.group_members gm
      WHERE gm.group_id = p_group_id AND gm.profile_id = v_profile_id AND gm.left_at IS NULL
    ) THEN
      RAISE EXCEPTION 'GROUP_EXISTS: that group id is already taken'
        USING ERRCODE = 'unique_violation';
    END IF;
    RETURN p_group_id;
  END IF;

  INSERT INTO business.groups
    (id, name, type, default_currency, cover_emoji, simplify_debts, created_by, photo_path,
     country_code, convert_to_group_currency, company_default_daily_rate_minor)
  VALUES
    (COALESCE(p_group_id, gen_random_uuid()), v_name, p_type::"GroupType",
     upper(p_currency), p_emoji, p_simplify, v_profile_id, p_photo_path,
     COALESCE(v_country, (SELECT country_code FROM public.profiles WHERE id = v_profile_id)),
     true, p_company_default_daily_rate_minor)
  RETURNING id INTO v_group_id;

  INSERT INTO business.group_members (id, group_id, profile_id, role, joined_via)
  VALUES (COALESCE(p_creator_member_id, gen_random_uuid()), v_group_id, v_profile_id, 'admin', 'creator')
  RETURNING id INTO v_member_id;

  INSERT INTO business.activity_log (group_id, actor_member_id, verb, object_type, object_id, payload)
  VALUES (v_group_id, v_member_id, 'created', 'group', v_group_id,
          jsonb_build_object('name', v_name));

  RETURN v_group_id;
END
$$;
