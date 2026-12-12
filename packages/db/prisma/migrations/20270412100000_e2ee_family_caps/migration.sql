-- Mailbox families: serialize live membership joins and purge queued ciphertext
-- immediately when a profile stops being a live member.
CREATE OR REPLACE FUNCTION public.waves_e2ee_family_cap_members()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE v_type text;
BEGIN
  IF NEW.profile_id IS NULL OR NEW.left_at IS NOT NULL OR NEW.removed_at IS NOT NULL THEN RETURN NEW; END IF;
  IF TG_OP = 'UPDATE' AND OLD.profile_id IS NOT NULL AND OLD.left_at IS NULL AND OLD.removed_at IS NULL
     AND OLD.group_id = NEW.group_id THEN RETURN NEW; END IF;
  SELECT type::text INTO v_type FROM public.groups WHERE id = NEW.group_id FOR NO KEY UPDATE;
  IF v_type = 'couple' THEN RETURN NEW; END IF; -- Existing two member cap remains authoritative.
  IF v_type = 'home' AND (SELECT count(*) FROM public.group_members m WHERE m.group_id = NEW.group_id
      AND m.id <> NEW.id AND m.profile_id IS NOT NULL AND m.left_at IS NULL AND m.removed_at IS NULL) >= 12 THEN
    RAISE EXCEPTION 'FAMILY_FULL: a family has twelve people' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.waves_e2ee_family_cap_members() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.waves_e2ee_family_cap_members() TO service_role;
DROP TRIGGER IF EXISTS zz_group_members_e2ee_family_cap ON public.group_members;
CREATE TRIGGER zz_group_members_e2ee_family_cap BEFORE INSERT OR UPDATE ON public.group_members
  FOR EACH ROW EXECUTE FUNCTION public.waves_e2ee_family_cap_members();

CREATE OR REPLACE FUNCTION public.waves_e2ee_family_cap_group()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF NEW.type::text = 'couple' AND OLD.type::text IS DISTINCT FROM 'couple' THEN RETURN NEW; END IF;
  IF NEW.type::text = 'home' AND OLD.type::text IS DISTINCT FROM 'home'
     AND (SELECT count(*) FROM public.group_members m WHERE m.group_id = NEW.id AND m.profile_id IS NOT NULL
       AND m.left_at IS NULL AND m.removed_at IS NULL) > 12 THEN
    RAISE EXCEPTION 'FAMILY_FULL: a family has twelve people' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.waves_e2ee_family_cap_group() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.waves_e2ee_family_cap_group() TO service_role;
DROP TRIGGER IF EXISTS zz_groups_e2ee_family_cap ON public.groups;
CREATE TRIGGER zz_groups_e2ee_family_cap BEFORE UPDATE OF type ON public.groups
  FOR EACH ROW EXECUTE FUNCTION public.waves_e2ee_family_cap_group();

CREATE OR REPLACE FUNCTION public.waves_e2ee_purge_departed_member_mail()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF NEW.profile_id IS DISTINCT FROM OLD.profile_id OR
     (OLD.left_at IS NULL AND NEW.left_at IS NOT NULL) OR
     (OLD.removed_at IS NULL AND NEW.removed_at IS NOT NULL) THEN
    DELETE FROM public.group_mailbox mb USING public.e2ee_devices d
      WHERE d.id = mb.recipient_device_id AND d.profile_id = OLD.profile_id AND mb.group_id = OLD.group_id;
    DELETE FROM public.group_mailbox WHERE group_id = OLD.group_id AND sender_profile_id = OLD.profile_id;
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.waves_e2ee_purge_departed_member_mail() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.waves_e2ee_purge_departed_member_mail() TO service_role;
DROP TRIGGER IF EXISTS zz_group_members_e2ee_purge_mail ON public.group_members;
CREATE TRIGGER zz_group_members_e2ee_purge_mail AFTER UPDATE OF profile_id, left_at, removed_at ON public.group_members
  FOR EACH ROW EXECUTE FUNCTION public.waves_e2ee_purge_departed_member_mail();

-- At most 3 live (not replaced, seen within the stale window) devices for a member of a Family
-- ('home') group: 12 members x 3 devices bounds the fan-out. Other profiles keep the global 10.
CREATE OR REPLACE FUNCTION public.waves_register_device(p_public_key bytea) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_profile uuid := public.waves_current_profile_id();
  v_id uuid;
BEGIN
  IF v_profile IS NULL THEN
    RAISE EXCEPTION 'Not signed in' USING ERRCODE = '42501';
  END IF;
  IF p_public_key IS NULL OR octet_length(p_public_key) <> 32 THEN
    RAISE EXCEPTION 'A device key is 32 bytes' USING ERRCODE = '22023';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('e2ee-device-profile:' || v_profile::text, 0));
  IF EXISTS (
    SELECT 1 FROM public.e2ee_revoked_keys
     WHERE profile_id = v_profile AND public_key = p_public_key
  ) THEN
    RAISE EXCEPTION 'DEVICE_REVOKED: this key was removed' USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.e2ee_devices WHERE profile_id = v_profile AND public_key = p_public_key) THEN
    IF (SELECT count(*) FROM public.e2ee_devices WHERE profile_id = v_profile) >= 10 THEN
      RAISE EXCEPTION 'DEVICE_LIMIT_REACHED: at most 10 devices may be registered' USING ERRCODE = '54000';
    END IF;
    IF EXISTS (SELECT 1 FROM public.group_members m JOIN public.groups g ON g.id = m.group_id
                WHERE m.profile_id = v_profile AND m.left_at IS NULL AND m.removed_at IS NULL AND g.type::text = 'home')
       AND (SELECT count(*) FROM public.e2ee_devices d
             WHERE d.profile_id = v_profile
               AND NOT public.waves_e2ee_device_inactive(d.replaced_at, d.last_seen_at)) >= 3 THEN
      RAISE EXCEPTION 'DEVICE_LIMIT_REACHED: at most 3 phones in a family' USING ERRCODE = '54000';
    END IF;
  END IF;
  INSERT INTO public.e2ee_devices (profile_id, public_key)
  VALUES (v_profile, p_public_key)
  ON CONFLICT (profile_id, public_key) DO UPDATE SET last_seen_at = now()
  RETURNING id INTO v_id;
  RETURN v_id;
END
$$;
REVOKE ALL ON FUNCTION public.waves_register_device(bytea) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.waves_register_device(bytea) TO authenticated, service_role;
