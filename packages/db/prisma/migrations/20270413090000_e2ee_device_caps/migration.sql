-- Capability negotiation for the additive authenticated v3 envelope.
ALTER TABLE public.e2ee_devices
  ADD COLUMN sig_key bytea,
  ADD COLUMN kv smallint NOT NULL DEFAULT 2;
ALTER TABLE public.e2ee_devices
  ADD CONSTRAINT e2ee_devices_sig_key_len CHECK (sig_key IS NULL OR octet_length(sig_key) = 32),
  ADD CONSTRAINT e2ee_devices_kv_range CHECK (kv BETWEEN 2 AND 3),
  ADD CONSTRAINT e2ee_devices_v3_sig_key CHECK (kv < 3 OR sig_key IS NOT NULL);

CREATE FUNCTION public.waves_set_device_caps(p_device uuid, p_kv smallint, p_sig_key bytea)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'public', 'pg_temp' AS $$
DECLARE v_profile uuid := public.waves_current_profile_id();
BEGIN
  IF v_profile IS NULL THEN RAISE EXCEPTION 'Not signed in' USING ERRCODE = '42501'; END IF;
  IF p_kv NOT BETWEEN 2 AND 3 OR (p_kv = 3 AND (p_sig_key IS NULL OR octet_length(p_sig_key) <> 32))
     OR (p_sig_key IS NOT NULL AND octet_length(p_sig_key) <> 32) THEN
    RAISE EXCEPTION 'Invalid device capabilities' USING ERRCODE = '22023';
  END IF;
  UPDATE public.e2ee_devices SET kv = p_kv, sig_key = p_sig_key
   WHERE id = p_device AND profile_id = v_profile;
  IF NOT FOUND THEN RAISE EXCEPTION 'Device is not owned by this profile' USING ERRCODE = '42501'; END IF;
END
$$;
REVOKE ALL ON FUNCTION public.waves_set_device_caps(uuid, smallint, bytea) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.waves_set_device_caps(uuid, smallint, bytea) TO authenticated, service_role;

INSERT INTO public.feature_flags (key, description, enabled, rollout_percent, variants)
VALUES ('e2ee_kv3', 'Opt in to authenticated E2EE envelope v3 after device directory adoption.', false, 0, '{control,treatment}')
ON CONFLICT (key) DO NOTHING;

-- Return columns are extended at the end to preserve the existing column names and order.
DROP FUNCTION public.waves_group_devices(uuid);
CREATE FUNCTION public.waves_group_devices(p_group_id uuid)
RETURNS TABLE(device_id uuid, member_id uuid, profile_id uuid, public_key bytea, sig_key bytea, kv smallint)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public', 'pg_temp' AS $$
BEGIN
  IF NOT public.waves_can_use_group_records(p_group_id) THEN
    RAISE EXCEPTION 'Not a member of this group' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
  SELECT d.id, m.id, d.profile_id, d.public_key, d.sig_key, d.kv
    FROM public.group_members m
    JOIN public.e2ee_devices d ON d.profile_id = m.profile_id
   WHERE m.group_id = p_group_id AND m.left_at IS NULL AND m.removed_at IS NULL
     AND NOT public.waves_e2ee_device_gone(d.id);
END
$$;
REVOKE ALL ON FUNCTION public.waves_group_devices(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.waves_group_devices(uuid) TO authenticated, service_role;

NOTIFY pgrst, 'reload schema';
