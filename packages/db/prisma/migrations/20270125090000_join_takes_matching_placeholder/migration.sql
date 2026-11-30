-- Joining by link: the placeholder added for you is yours, and the group hears.
--
-- Two gaps in the invite loop (docs/qa/group-invite-merge-2026-11-29.md):
--
-- 1. An admin adds "Sam" with Sam's email or number, files bills against him,
--    and sends him the group link. Sam signs up with that same address and
--    taps Join. Until now he landed as a second person ("Samuel") next to the
--    placeholder, or had to pick "Sam" and wait for an admin to approve a
--    claim the admin had already vouched for by typing his address. Now the
--    join takes that placeholder directly when the joiner's own verified
--    address matches it, exactly one placeholder matches, and the person is
--    findable by that channel (the same rule as adding by contact,
--    20261012170000). The history is already on the placeholder's row, so
--    nothing on the ledger moves. Company groups are left alone.
--
-- 2. `group_invite_accepted` ("{actor} joined {group}") had copy in four
--    languages and a push preference, and no producer: nobody was ever told
--    that somebody joined. Now every other member is. An admin of a group
--    whose one placeholder looks like the newcomer (first names where one
--    starts with the other: Sam / Samuel) is taken straight to "Who is Sam?"
--    on that placeholder, where the newcomer is listed first — a merge is two
--    taps from the notification.
--
-- Body as 20261230090000_self_left_needs_new_invite plus the two blocks
-- marked NEW. Nothing else changes.

-- Whether a placeholder was added with this person's own verified address,
-- by a channel they can be found by (the add-by-contact rule, 20261012170000).
-- Guarded on auth.users existing: the DB test suite runs on a bare Postgres.
CREATE OR REPLACE FUNCTION public.waves_placeholder_is_contact_of(p_member_id uuid, p_profile_id uuid) RETURNS boolean
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_hit boolean := false;
BEGIN
  IF to_regclass('auth.users') IS NULL OR p_member_id IS NULL OR p_profile_id IS NULL THEN
    RETURN false;
  END IF;
  SELECT true INTO v_hit
    FROM public.group_members gm
    JOIN auth.users u ON u.id = p_profile_id
    JOIN public.profiles p ON p.id = p_profile_id
   WHERE gm.id = p_member_id
     AND gm.profile_id IS NULL
     AND gm.left_at IS NULL
     AND gm.merged_into_member_id IS NULL
     AND NOT public.waves_is_company(gm.group_id)
     AND (
       (gm.invite_email IS NOT NULL
        AND (to_jsonb(u) ->> 'email_confirmed_at') IS NOT NULL
        AND lower(to_jsonb(u) ->> 'email') = lower(gm.invite_email)
        AND p.discoverable_by_email)
       OR (gm.invite_phone IS NOT NULL
        AND (to_jsonb(u) ->> 'phone_confirmed_at') IS NOT NULL
        AND p.discoverable_by_phone
        AND regexp_replace(coalesce(to_jsonb(u) ->> 'phone', ''), '[^0-9]', '', 'g')
            = regexp_replace(gm.invite_phone, '[^0-9]', '', 'g'))
     );
  RETURN coalesce(v_hit, false);
END
$$;

-- Hand a placeholder to the person it was added for. Its history is already
-- on its row, so nothing on the ledger moves. Anybody else waiting on the
-- place, or being asked about it, has lost it.
CREATE OR REPLACE FUNCTION public.waves_take_own_placeholder(p_member_id uuid, p_profile_id uuid) RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
BEGIN
  UPDATE public.group_members
     SET profile_id = p_profile_id, ghost_name = NULL, joined_via = 'invite_link_claim'
   WHERE id = p_member_id AND profile_id IS NULL AND left_at IS NULL;
  IF NOT FOUND THEN
    RETURN false;
  END IF;
  UPDATE public.member_claims
     SET status = 'declined', decided_at = now()
   WHERE member_id = p_member_id AND status = 'pending' AND requester_id <> p_profile_id;
  UPDATE public.member_claims
     SET status = 'approved', decided_at = now()
   WHERE member_id = p_member_id AND status = 'pending' AND requester_id = p_profile_id;
  UPDATE public.member_link_requests
     SET status = 'cancelled', decided_at = now()
   WHERE member_id = p_member_id AND status = 'pending';
  RETURN true;
END
$$;

-- "{actor} joined {group}" to everybody else in it. An admin of a group whose
-- one placeholder looks like the newcomer (first names where one starts with
-- the other, three letters at least) is taken to "Who is Sam?" on it.
CREATE OR REPLACE FUNCTION public.waves_notify_member_joined(p_group_id uuid, p_member_id uuid, p_profile_id uuid, p_claimed boolean) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_name       text;
  v_group_name text;
  v_first      text;
  v_lookalike  uuid;
  v_recipient  record;
BEGIN
  IF public.waves_is_company(p_group_id) THEN
    RETURN;
  END IF;
  SELECT NULLIF(btrim(display_name), '') INTO v_name FROM public.profiles WHERE id = p_profile_id;
  SELECT name INTO v_group_name FROM public.groups WHERE id = p_group_id;
  v_first := lower(split_part(coalesce(v_name, ''), ' ', 1));

  IF NOT p_claimed AND length(v_first) >= 3 THEN
    SELECT CASE WHEN count(*) = 1 THEN (array_agg(gm.id))[1] END INTO v_lookalike
      FROM public.group_members gm
     WHERE gm.group_id = p_group_id
       AND gm.profile_id IS NULL
       AND gm.left_at IS NULL
       AND length(split_part(btrim(gm.ghost_name), ' ', 1)) >= 3
       AND (v_first LIKE lower(split_part(btrim(gm.ghost_name), ' ', 1)) || '%'
         OR lower(split_part(btrim(gm.ghost_name), ' ', 1)) LIKE v_first || '%');
  END IF;

  FOR v_recipient IN
    SELECT profile_id, role::text AS role FROM public.group_members
     WHERE group_id = p_group_id AND profile_id IS NOT NULL AND profile_id <> p_profile_id
       AND left_at IS NULL AND removed_at IS NULL
  LOOP
    PERFORM public.waves_notify(
      v_recipient.profile_id,
      p_group_id,
      'group_invite_accepted',
      COALESCE(v_name, 'Someone') || ' joined ' || COALESCE(v_group_name, 'your group'),
      'Say hello',
      CASE WHEN v_lookalike IS NOT NULL AND v_recipient.role = 'admin'
           THEN '/group/' || p_group_id::text || '/member/' || v_lookalike::text || '?link=1'
           ELSE '/group/' || p_group_id::text END,
      jsonb_build_object('counterparty', v_name, 'group', v_group_name,
                         'member_id', p_member_id, 'claimed', p_claimed),
      'joined:' || p_member_id::text || ':' || v_recipient.profile_id::text || ':'
        || floor(extract(epoch FROM now()))::bigint::text
    );
  END LOOP;
END
$$;

CREATE OR REPLACE FUNCTION public.waves_join_via_invite_base(p_invite_id uuid, p_profile_id uuid) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_group_id   uuid;
  v_created_at timestamptz;
  v_inviter    uuid;
  v_member_id  uuid;
  v_left_at    timestamptz;
  v_removed_at timestamptz;
  v_company    boolean;
  v_claimed    boolean := false;
  v_match      uuid;
  v_matches    integer := 0;
  v_lookalike  uuid;
  v_recipient  record;
BEGIN
  IF p_profile_id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'NOT_AUTHENTICATED');
  END IF;

  IF public.waves_is_guest(p_profile_id) THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'ACCOUNT_REQUIRED');
  END IF;

  SELECT group_id, created_at, created_by INTO v_group_id, v_created_at, v_inviter
    FROM public.invites WHERE id = p_invite_id;
  IF v_group_id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'INVITE_INVALID');
  END IF;

  v_company := public.waves_is_company(v_group_id);

  IF v_company THEN
    PERFORM 1 FROM public.groups WHERE id=v_group_id AND deleted_at IS NULL FOR UPDATE;
    IF NOT FOUND OR NOT EXISTS(SELECT 1 FROM public.invites i JOIN public.group_members issuer ON issuer.profile_id=i.created_by AND issuer.group_id=i.group_id
      WHERE i.id=p_invite_id AND issuer.left_at IS NULL AND issuer.removed_at IS NULL AND issuer.role::text IN ('admin','manager')
      AND (i.company_manager_id IS NULL OR EXISTS(SELECT 1 FROM public.group_members m WHERE m.id=i.company_manager_id AND m.role::text='manager' AND m.left_at IS NULL AND m.removed_at IS NULL))) THEN RETURN jsonb_build_object('ok',false,'reason','INVITE_INVALID'); END IF;
  END IF;
  SELECT id, left_at, removed_at INTO v_member_id, v_left_at, v_removed_at
    FROM public.group_members
   WHERE group_id = v_group_id AND profile_id = p_profile_id
   FOR UPDATE;

  IF v_member_id IS NOT NULL AND v_left_at IS NULL THEN
    RETURN jsonb_build_object('ok', true, 'member_id', v_member_id, 'group_id', v_group_id, 'already_member', true);
  END IF;

  IF v_removed_at IS NOT NULL AND v_created_at <= v_removed_at THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'REMOVED');
  END IF;

  IF v_left_at IS NOT NULL AND v_removed_at IS NULL AND v_created_at <= v_left_at THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'LEFT');
  END IF;

  IF public.waves_consume_invite(p_invite_id) IS NOT TRUE THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'INVITE_INVALID');
  END IF;

  -- NEW (1): a placeholder added with this person's own verified address.
  -- Only for somebody with no row here yet (a returning member keeps theirs),
  -- and only when exactly one placeholder matches.
  IF v_member_id IS NULL AND NOT v_company THEN
    SELECT count(*)::int, (array_agg(gm.id))[1] INTO v_matches, v_match
      FROM public.group_members gm
     WHERE gm.group_id = v_group_id
       AND public.waves_placeholder_is_contact_of(gm.id, p_profile_id);
    IF v_matches = 1 AND public.waves_take_own_placeholder(v_match, p_profile_id) THEN
      v_member_id := v_match;
      v_claimed := true;
    END IF;
  END IF;

  IF v_claimed THEN
    NULL;
  ELSIF v_member_id IS NOT NULL THEN
    UPDATE public.group_members
       SET left_at = NULL, removed_at = NULL, removed_by = NULL,
           role = 'member', joined_via = 'invite_link', manager_id=(SELECT company_manager_id FROM public.invites WHERE id=p_invite_id)
     WHERE id = v_member_id;
  ELSE
    INSERT INTO public.group_members (group_id, profile_id, joined_via,manager_id)
    VALUES (v_group_id, p_profile_id, 'invite_link',(SELECT company_manager_id FROM public.invites WHERE id=p_invite_id))
    RETURNING id INTO v_member_id;
  END IF;

  IF v_inviter IS NOT NULL THEN
    BEGIN
      PERFORM public.waves_referral_register(p_profile_id, v_inviter, 'group_invite');
      PERFORM public.waves_referral_try_qualify(p_profile_id);
    EXCEPTION WHEN OTHERS THEN
      RAISE WARNING 'group-invite referral failed for %: %', p_profile_id, SQLERRM;
    END;
  END IF;

  -- NEW (2): tell the others.
  PERFORM public.waves_notify_member_joined(v_group_id, v_member_id, p_profile_id, v_claimed);

  RETURN jsonb_build_object('ok', true, 'member_id', v_member_id, 'group_id', v_group_id,
                            'claimed', v_claimed);
END
$$;

REVOKE ALL ON FUNCTION public.waves_join_via_invite_base(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.waves_join_via_invite_base(uuid, uuid) TO service_role;

-- Picking your own name on the join screen: the same shortcut, so Sam who
-- taps "Sam" is not left waiting on an admin who already vouched for him.
-- Body as 20261230090000_self_left_needs_new_invite plus the block marked NEW.
CREATE OR REPLACE FUNCTION public.waves_request_member_claim(p_group_id uuid, p_member_id uuid, p_profile_id uuid, p_name text DEFAULT NULL::text, p_invite_id uuid DEFAULT NULL::uuid) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_member     public.group_members%ROWTYPE;
  v_group      text;
  v_id         uuid;
  v_admin      record;
  v_consumed   boolean;
  v_removed_at timestamptz;
  v_invited_at timestamptz;
  v_left_at    timestamptz;
BEGIN
  IF public.waves_is_guest(p_profile_id) THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'ACCOUNT_REQUIRED');
  END IF;

  SELECT * INTO v_member
    FROM public.group_members
   WHERE id = p_member_id AND group_id = p_group_id
   FOR UPDATE;

  IF NOT FOUND OR v_member.left_at IS NOT NULL THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'NOT_CLAIMABLE');
  END IF;

  IF public.waves_is_company(p_group_id) AND (p_invite_id IS NOT NULL OR v_member.manager_id IS NOT NULL) AND NOT EXISTS(SELECT 1 FROM public.invites i
    WHERE i.id=p_invite_id AND i.group_id=p_group_id AND i.company_manager_id IS NOT DISTINCT FROM v_member.manager_id) THEN
    RETURN jsonb_build_object('ok',false,'reason','NOT_CLAIMABLE');
  END IF;
  IF v_member.profile_id IS NOT NULL THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'ALREADY_CLAIMED');
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.group_members
     WHERE group_id = p_group_id AND profile_id = p_profile_id AND left_at IS NULL
  ) THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'ALREADY_A_MEMBER');
  END IF;

  -- Removed by an admin: only an invite minted after the removal gets them a
  -- claim. Before any invite use is spent or any row is written.
  SELECT removed_at INTO v_removed_at
    FROM public.group_members
   WHERE group_id = p_group_id AND profile_id = p_profile_id AND removed_at IS NOT NULL
   ORDER BY removed_at DESC
   LIMIT 1;

  IF v_removed_at IS NOT NULL THEN
    SELECT created_at INTO v_invited_at FROM public.invites WHERE id = p_invite_id;
    IF v_invited_at IS NULL OR v_invited_at <= v_removed_at THEN
      RETURN jsonb_build_object('ok', false, 'reason', 'REMOVED');
    END IF;
  END IF;

  -- Left by themselves: same rule, only an invite minted after they left.
  SELECT left_at INTO v_left_at
    FROM public.group_members
   WHERE group_id = p_group_id AND profile_id = p_profile_id
     AND left_at IS NOT NULL AND removed_at IS NULL
   ORDER BY left_at DESC
   LIMIT 1;

  IF v_left_at IS NOT NULL THEN
    SELECT created_at INTO v_invited_at FROM public.invites WHERE id = p_invite_id;
    IF v_invited_at IS NULL OR v_invited_at <= v_left_at THEN
      RETURN jsonb_build_object('ok', false, 'reason', 'LEFT');
    END IF;
  END IF;

  -- NEW: the place was added with this person's own verified address, so the
  -- admin already said who it is. Taken now instead of asked, with the same
  -- invite use a direct join spends.
  IF public.waves_placeholder_is_contact_of(p_member_id, p_profile_id) THEN
    IF p_invite_id IS NOT NULL AND public.waves_consume_invite(p_invite_id) IS NOT TRUE THEN
      RETURN jsonb_build_object('ok', false, 'reason', 'INVITE_INVALID');
    END IF;
    IF public.waves_take_own_placeholder(p_member_id, p_profile_id) THEN
      PERFORM public.waves_notify_member_joined(p_group_id, p_member_id, p_profile_id, true);
      RETURN jsonb_build_object('ok', true, 'claimed', true, 'member_id', p_member_id);
    END IF;
  END IF;

  SELECT id INTO v_id
    FROM public.member_claims
   WHERE member_id = p_member_id AND requester_id = p_profile_id AND status = 'pending';

  IF v_id IS NOT NULL THEN
    RETURN jsonb_build_object('ok', true, 'claim_id', v_id, 'already_pending', true);
  END IF;

  IF p_invite_id IS NOT NULL THEN
    SELECT public.waves_consume_invite(p_invite_id) INTO v_consumed;
    IF v_consumed IS NOT TRUE THEN
      RETURN jsonb_build_object('ok', false, 'reason', 'INVITE_INVALID');
    END IF;
  END IF;

  INSERT INTO public.member_claims (group_id, member_id, requester_id, requested_name)
  VALUES (p_group_id, p_member_id, p_profile_id, NULLIF(btrim(COALESCE(p_name, '')), ''))
  RETURNING id INTO v_id;

  SELECT name INTO v_group FROM public.groups WHERE id = p_group_id;

  FOR v_admin IN
    SELECT profile_id FROM public.group_members
     WHERE group_id = p_group_id AND role = 'admin'
       AND profile_id IS NOT NULL AND left_at IS NULL
  LOOP
    PERFORM public.waves_notify(
      v_admin.profile_id,
      p_group_id,
      'ghost_claim_requested',
      'Someone wants to join ' || COALESCE(v_group, 'a group'),
      'They say they are ' || COALESCE(v_member.ghost_name, 'someone already listed'),
      '/group/' || p_group_id::text || '/members',
      jsonb_build_object(
        'claim_id', v_id,
        'member_id', p_member_id,
        'ghost_name', v_member.ghost_name,
        'requested_name', NULLIF(btrim(COALESCE(p_name, '')), '')
      ),
      'claim:' || v_id::text || ':' || v_admin.profile_id::text
    );
  END LOOP;

  RETURN jsonb_build_object('ok', true, 'claim_id', v_id, 'already_pending', false);
END
$$;

REVOKE ALL ON FUNCTION public.waves_request_member_claim(uuid, uuid, uuid, text, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.waves_request_member_claim(uuid, uuid, uuid, text, uuid) TO service_role;
REVOKE ALL ON FUNCTION public.waves_placeholder_is_contact_of(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.waves_placeholder_is_contact_of(uuid, uuid) TO service_role;
REVOKE ALL ON FUNCTION public.waves_take_own_placeholder(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.waves_take_own_placeholder(uuid, uuid) TO service_role;
REVOKE ALL ON FUNCTION public.waves_notify_member_joined(uuid, uuid, uuid, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.waves_notify_member_joined(uuid, uuid, uuid, boolean) TO service_role;
