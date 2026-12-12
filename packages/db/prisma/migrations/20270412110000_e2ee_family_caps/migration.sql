-- Mailbox families: purge queued ciphertext immediately when a profile stops being a live member.
-- No member cap: family size is not limited (owner rule); fan-out is bounded per send by the existing
-- 200-item, 512 KiB and byte-credit quotas, which the client batches under.
CREATE OR REPLACE FUNCTION public.waves_e2ee_purge_departed_member_mail()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF NEW.profile_id IS DISTINCT FROM OLD.profile_id OR
     (OLD.left_at IS NULL AND NEW.left_at IS NOT NULL) OR
     (OLD.removed_at IS NULL AND NEW.removed_at IS NOT NULL) THEN
    DELETE FROM public.group_mailbox mb USING public.e2ee_devices d
      WHERE d.id = mb.recipient_device_id AND d.profile_id = OLD.profile_id AND mb.group_id = OLD.group_id;
    -- Mail a member already sent is kept when they leave on their own (no data loss for the family);
    -- only an admin removal drops their undelivered outgoing mail.
    IF OLD.removed_at IS NULL AND NEW.removed_at IS NOT NULL THEN
      DELETE FROM public.group_mailbox WHERE group_id = OLD.group_id AND sender_profile_id = OLD.profile_id;
    END IF;
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.waves_e2ee_purge_departed_member_mail() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.waves_e2ee_purge_departed_member_mail() TO service_role;
DROP TRIGGER IF EXISTS zz_group_members_e2ee_purge_mail ON public.group_members;
CREATE TRIGGER zz_group_members_e2ee_purge_mail AFTER UPDATE OF profile_id, left_at, removed_at ON public.group_members
  FOR EACH ROW EXECUTE FUNCTION public.waves_e2ee_purge_departed_member_mail();

-- Phones never see a refusal: a 4th live phone for a Family member quietly retires that member's
-- least-recently-seen live phone (replaced_at, its queued mail purged; it comes back live and resyncs
-- the next time it calls waves_device_seen). Past the global 10 rows the oldest row is dropped the
-- same way instead of failing the registration.
CREATE OR REPLACE FUNCTION public.waves_register_device(p_public_key bytea) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_profile uuid := public.waves_current_profile_id();
  v_id uuid;
  v_old uuid;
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
    IF EXISTS (SELECT 1 FROM public.group_members m JOIN public.groups g ON g.id = m.group_id
                WHERE m.profile_id = v_profile AND m.left_at IS NULL AND m.removed_at IS NULL AND g.type::text = 'home') THEN
      LOOP
        SELECT d.id INTO v_old FROM public.e2ee_devices d
         WHERE d.profile_id = v_profile AND NOT public.waves_e2ee_device_inactive(d.replaced_at, d.last_seen_at)
         ORDER BY d.last_seen_at DESC
         OFFSET 2 LIMIT 1; -- the 3rd newest or older: keep two, so the new one makes three
        EXIT WHEN v_old IS NULL;
        UPDATE public.e2ee_devices SET replaced_at = now() WHERE id = v_old;
        DELETE FROM public.group_mailbox WHERE recipient_device_id = v_old;
      END LOOP;
    END IF;
    WHILE (SELECT count(*) FROM public.e2ee_devices WHERE profile_id = v_profile) >= 10 LOOP
      DELETE FROM public.e2ee_devices
       WHERE id = (SELECT d.id FROM public.e2ee_devices d WHERE d.profile_id = v_profile
                    ORDER BY (public.waves_e2ee_device_inactive(d.replaced_at, d.last_seen_at)) DESC, d.last_seen_at ASC LIMIT 1);
    END LOOP;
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
