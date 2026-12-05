-- Joining a group is consented to: somebody who is already on Waves must
-- ACCEPT before they become a member of any group.
--
-- Until now `waves_add_ghost_member` linked a matched account as a full member
-- at once, so anyone who knew your number could put you in a group and record
-- that you owe them money. Now a match becomes a PLACEHOLDER carrying the
-- address it was found by, plus an invite addressed to the account. The invite
-- is a `member_link_requests` row with kind = 'invite' — the same consent
-- machinery as "an admin says Renny is you" (20261022130000), so accepting is
-- the existing claim: the placeholder row becomes theirs, every bill already
-- split with it comes with it (ADR-004 untouched), and declining leaves the
-- placeholder as it was and tells nobody.
--
-- Invite links and join codes are untouched: there the person acts.
-- Nobody already linked is changed.

ALTER TABLE public.member_link_requests
  ADD COLUMN kind text NOT NULL DEFAULT 'link',
  ADD CONSTRAINT member_link_requests_kind_known CHECK (kind IN ('link', 'invite'));

COMMENT ON COLUMN public.member_link_requests.kind IS
  '''link'': an admin says a placeholder is this person. ''invite'': somebody added this person to the group and they must accept.';

CREATE INDEX member_link_requests_requested_by_kind_created_at_idx
  ON public.member_link_requests (requested_by, kind, created_at);

-- ───────────────────────────────────────────────────── the add, as an ask ──

CREATE OR REPLACE FUNCTION public.waves_add_ghost_member(
  p_group_id uuid,
  p_name text,
  p_member_id uuid DEFAULT NULL::uuid,
  p_email text DEFAULT NULL::text,
  p_phone text DEFAULT NULL::text,
  p_profile_id uuid DEFAULT NULL::uuid
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_profile_id uuid := public.waves_current_profile_id();
  v_member_id  uuid;
  v_email      text := nullif(btrim(lower(coalesce(p_email, ''))), '');
  v_phone      text := nullif(regexp_replace(coalesce(p_phone, ''), '[^0-9+]', '', 'g'), '');
  v_name       text := nullif(btrim(coalesce(p_name, '')), '');
  v_phone_bare text;
  v_target     uuid;
  v_existing   public.group_members%ROWTYPE;
  v_group_name text;
  v_actor_name text;
  v_group_type text;
  v_attach     uuid;
  v_request_id uuid;
  v_contact    boolean := false;
  v_my_member  uuid;
BEGIN
  IF v_profile_id IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.group_members gm
    WHERE gm.group_id = p_group_id AND gm.profile_id = v_profile_id AND gm.left_at IS NULL
  ) THEN
    RAISE EXCEPTION 'NOT_A_MEMBER: you are not in that group'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF public.waves_is_company(p_group_id) AND NOT public.is_group_admin(p_group_id) AND NOT EXISTS(SELECT 1 FROM public.group_members WHERE group_id=p_group_id AND profile_id=v_profile_id AND role::text='manager' AND left_at IS NULL AND removed_at IS NULL) THEN
    RAISE EXCEPTION 'ADMIN_ONLY' USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF public.waves_is_company(p_group_id) THEN PERFORM public.waves_company_actor(p_group_id); PERFORM 1 FROM public.groups WHERE id=p_group_id FOR UPDATE; END IF;
  -- A name is no longer required, because picking an email out of a contact
  -- card often carries no usable one. Something is still required.
  IF v_name IS NULL AND v_email IS NULL AND v_phone IS NULL THEN
    RAISE EXCEPTION 'NOTHING_TO_ADD: give a name, an email or a number'
      USING ERRCODE = 'check_violation';
  END IF;

  -- A number typed without its country code cannot be assumed Indian just
  -- because this is an India-first app — somebody on a trip is exactly the
  -- person whose contacts are foreign. Reject rather than guess wrong.
  IF v_phone IS NOT NULL AND v_phone !~ '^\+' THEN
    RAISE EXCEPTION 'PHONE_NEEDS_COUNTRY_CODE: % has no country code', v_phone
      USING ERRCODE = 'check_violation';
  END IF;

  -- Replay of a queued offline mutation returns the same member (ADR-005).
  IF p_member_id IS NOT NULL THEN
    SELECT id INTO v_member_id FROM public.group_members
     WHERE id = p_member_id AND group_id = p_group_id;
    IF FOUND THEN
      IF public.waves_is_company(p_group_id) AND NOT public.waves_company_detail(p_group_id,v_member_id) THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
      RETURN v_member_id;
    END IF;
  END IF;

  -- Adding the same person twice is the common accident when picking from a
  -- contact list, and two ghosts for one human split their balance in half.
  -- Matched on contact rather than name: two people really can be called Ravi.
  IF v_email IS NOT NULL OR v_phone IS NOT NULL THEN
    SELECT gm.id INTO v_member_id
      FROM public.group_members gm
     WHERE gm.group_id = p_group_id
       AND gm.left_at IS NULL
       AND ((v_email IS NOT NULL AND gm.invite_email = v_email)
         OR (v_phone IS NOT NULL AND gm.invite_phone = v_phone))
     LIMIT 1;
    IF v_member_id IS NOT NULL THEN
      IF public.waves_is_company(p_group_id) AND NOT public.waves_company_detail(p_group_id,v_member_id) THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
      -- A placeholder whose ask was cancelled, or never sent (the daily cap),
      -- goes on to the account lookup below so the person can be asked now.
      -- One still waiting or declined is the answer as it is.
      IF public.waves_is_company(p_group_id)
         OR EXISTS (SELECT 1 FROM public.group_members gm
                     WHERE gm.id = v_member_id AND gm.profile_id IS NOT NULL)
         OR EXISTS (SELECT 1 FROM public.member_link_requests r
                     WHERE r.member_id = v_member_id AND r.status IN ('pending', 'declined')) THEN
        RETURN v_member_id;
      END IF;
      v_attach  := v_member_id;
      v_contact := true;
      v_member_id := NULL;
    END IF;
  END IF;

  -- One person typed once is one member. A form that sends the name first and
  -- the contact a moment later (or a picked contact beside a typed name) must
  -- not leave a "Renny" with no address next to the account her number matched.
  -- Only a placeholder with no address, the same name, made in the last two
  -- minutes, and not in a company (whose onboarding sets people up in steps).
  SELECT gm.id INTO v_my_member FROM public.group_members gm
   WHERE gm.group_id = p_group_id AND gm.profile_id = v_profile_id AND gm.left_at IS NULL;

  IF v_attach IS NULL AND v_name IS NOT NULL AND (v_email IS NOT NULL OR v_phone IS NOT NULL)
     AND NOT public.waves_is_company(p_group_id) THEN
    SELECT gm.id INTO v_attach
      FROM public.group_members gm
     WHERE gm.group_id = p_group_id AND gm.profile_id IS NULL AND gm.left_at IS NULL
       AND gm.removed_at IS NULL AND gm.merged_into_member_id IS NULL
       AND gm.joined_via = 'ghost' AND gm.invite_email IS NULL AND gm.invite_phone IS NULL
       AND gm.created_at > now() - interval '2 minutes'
       AND NOT EXISTS (SELECT 1 FROM public.member_link_requests r WHERE r.member_id = gm.id)
       AND lower(btrim(gm.ghost_name)) = lower(v_name)
       -- Only one this caller just added: never another member's same-named one.
       AND EXISTS (SELECT 1 FROM public.activity_log a
                    WHERE a.group_id = p_group_id AND a.object_type = 'member'
                      AND a.object_id = gm.id AND a.verb = 'member_added'
                      AND a.actor_member_id = v_my_member)
     ORDER BY gm.created_at DESC
     LIMIT 1
     FOR UPDATE;
  END IF;

  -- ── Somebody you know, named by their account ──────────────────────────────
  -- Yourself is the row you already have. Anyone else counts only when you
  -- already share a group with them and they have a real account; otherwise
  -- the id is ignored and the add goes on as a contact match or a ghost.
  IF p_profile_id = v_profile_id THEN
    SELECT gm.id INTO v_member_id
      FROM public.group_members gm
     WHERE gm.group_id = p_group_id AND gm.profile_id = v_profile_id AND gm.left_at IS NULL;
    RETURN v_member_id;
  END IF;
  IF p_profile_id IS NOT NULL
     AND public.waves_profiles_share_group(v_profile_id, p_profile_id)
     AND NOT public.waves_is_guest(p_profile_id) THEN
    v_target := p_profile_id;
  END IF;

  -- ── Is this somebody already on Waves? ─────────────────────────────────────
  -- `auth.users` stores phone as bare E.164 digits (no leading '+'), so the
  -- typed number is compared digits to digits.
  --
  -- Guarded on `auth.users` existing: the DB test suite runs these RPCs against
  -- a bare Postgres with no `auth` schema. No auth table means no accounts to
  -- match, so a plain ghost is exactly right.
  IF v_target IS NULL AND to_regclass('auth.users') IS NOT NULL
     AND (v_email IS NOT NULL OR v_phone IS NOT NULL) THEN
    v_phone_bare := nullif(regexp_replace(coalesce(v_phone, ''), '[^0-9]', '', 'g'), '');

    SELECT u.id INTO v_target
      FROM auth.users u
      JOIN public.profiles p ON p.id = u.id
     WHERE u.deleted_at IS NULL
       AND (
         (v_email IS NOT NULL AND lower(u.email) = v_email AND p.discoverable_by_email)
         OR (v_phone_bare IS NOT NULL
             AND p.discoverable_by_phone
             AND regexp_replace(coalesce(u.phone, ''), '[^0-9]', '', 'g') = v_phone_bare)
       )
     ORDER BY (v_email IS NOT NULL AND lower(u.email) = v_email) DESC
     LIMIT 1;

    -- Yourself, picked from your own contacts: you are already in, so that row
    -- is the answer. Checked against your own account whatever its
    -- discoverability, which only hides you from other people.
    IF NOT v_contact AND EXISTS (
      SELECT 1 FROM auth.users u
       WHERE u.id = v_profile_id
         AND ((v_email IS NOT NULL AND lower(u.email) = v_email)
           OR (v_phone_bare IS NOT NULL
               AND regexp_replace(coalesce(u.phone, ''), '[^0-9]', '', 'g') = v_phone_bare))
    ) THEN
      SELECT gm.id INTO v_member_id
        FROM public.group_members gm
       WHERE gm.group_id = p_group_id AND gm.profile_id = v_profile_id AND gm.left_at IS NULL;
      IF public.waves_is_company(p_group_id) AND NOT public.waves_company_detail(p_group_id,v_member_id) THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
      RETURN v_member_id;
    END IF;

    IF v_target = v_profile_id THEN
      v_target := NULL;
    END IF;
  END IF;

  IF v_target IS NOT NULL THEN
    SELECT * INTO v_existing
      FROM public.group_members gm
     WHERE gm.group_id = p_group_id AND gm.profile_id = v_target;
    IF FOUND THEN
      -- Already inside: that row is who they meant.
      IF v_existing.left_at IS NULL THEN
        IF public.waves_is_company(p_group_id) AND NOT public.waves_company_detail(p_group_id,v_existing.id) THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
        -- A placeholder found by its address stays the answer, as before.
        IF v_contact THEN
          RETURN v_attach;
        END IF;
        -- The name typed a moment ago was this member: fold that empty
        -- placeholder in rather than leave two rows for one person.
        IF v_attach IS NOT NULL AND NOT public.waves_member_has_history(v_attach) THEN
          PERFORM public.waves_fold_member_into(v_attach, v_existing.id, v_my_member);
        END IF;
        RETURN v_existing.id;
      END IF;
      -- Left or removed: a ghost, and no tap — they are not being let back in.
      v_target := NULL;
    END IF;
  END IF;

  -- ── Company spaces keep their own onboarding ───────────────────────────────
  -- An admin or manager (behind the company's two-step gate) adds staff, and the
  -- people they name are staff they hire; employee and vendor onboarding, the
  -- past-people copy and the two-step write guard all assume that row is linked.
  -- So a company add links a matched account as it always did. Revisit by
  -- owner decision: a company invite would need the two-step gate to let a
  -- not-yet-member accept.
  IF v_target IS NOT NULL AND public.waves_is_company(p_group_id) THEN
    INSERT INTO public.group_members
      (id, group_id, profile_id, joined_via, invite_email, invite_phone)
    VALUES
      (COALESCE(p_member_id, gen_random_uuid()), p_group_id, v_target, 'contact', v_email, v_phone)
    RETURNING id INTO v_member_id;

    SELECT g.name INTO v_group_name FROM public.groups g WHERE g.id = p_group_id;
    SELECT p.display_name INTO v_actor_name FROM public.profiles p WHERE p.id = v_profile_id;

    PERFORM public.waves_notify(
      v_target,
      p_group_id,
      'group_added',
      coalesce(v_actor_name, 'Someone') || ' added you to ' || coalesce(v_group_name, 'a group'),
      'Tap to open the group',
      'waves://group/' || p_group_id::text,
      jsonb_build_object(
        'counterparty', coalesce(v_actor_name, ''),
        'group',        coalesce(v_group_name, '')
      ),
      'group_added:' || p_group_id::text || ':' || v_target::text
    );

    RETURN v_member_id;
  END IF;

  -- ── Somebody on Waves is ASKED, never linked ───────────────────────────────
  -- Owner decision 2026-12-04: a person who already has an account becomes a
  -- member of a group only by accepting. They are added as a placeholder that
  -- carries the address they were found by, plus an invite addressed to their
  -- profile (`member_link_requests.kind = 'invite'`). Until they answer they
  -- cannot read the group, and nothing split with the placeholder is theirs.
  IF v_target IS NOT NULL THEN
    -- Two simultaneous adds of one person, or of 30 people, must not both pass the
    -- checks below: take a lock per person and per inviter for this transaction.
    PERFORM pg_advisory_xact_lock(hashtext('invite-person:' || p_group_id::text || v_target::text));
    PERFORM pg_advisory_xact_lock(hashtext('invite-cap:' || v_profile_id::text));
    -- Already asked (still waiting, or said no): that placeholder is the answer,
    -- and nobody is asked, or told, twice.
    SELECT m.id INTO v_member_id
      FROM public.member_link_requests r
      JOIN public.group_members m ON m.id = r.member_id
     WHERE r.group_id = p_group_id AND r.target_profile_id = v_target AND r.kind = 'invite'
       AND r.status IN ('pending', 'declined')
       AND m.profile_id IS NULL AND m.left_at IS NULL
     LIMIT 1;
    IF v_member_id IS NOT NULL THEN
      RETURN v_member_id;
    END IF;

    -- A ceiling on how many people one person can ask in a day. Past it the add
    -- still works, as a plain placeholder nobody is notified about.
    IF (SELECT count(*) FROM public.member_link_requests r
         WHERE r.requested_by = v_profile_id AND r.kind = 'invite'
           AND r.created_at > now() - interval '24 hours') >= 30 THEN
      v_target := NULL;
    END IF;
  END IF;

  IF v_target IS NOT NULL THEN
    IF v_attach IS NOT NULL THEN
      UPDATE public.group_members
         SET invite_email = COALESCE(v_email, invite_email), invite_phone = COALESCE(v_phone, invite_phone)
       WHERE id = v_attach;
      v_member_id := v_attach;
    ELSE
      INSERT INTO public.group_members
        (id, group_id, ghost_name, joined_via, invite_email, invite_phone)
      VALUES
        (COALESCE(p_member_id, gen_random_uuid()), p_group_id,
         COALESCE(v_name, v_email, v_phone), 'ghost', v_email, v_phone)
      RETURNING id INTO v_member_id;
    END IF;

    INSERT INTO public.member_link_requests (group_id, member_id, target_profile_id, requested_by, kind)
    VALUES (p_group_id, v_member_id, v_target, v_profile_id, 'invite')
    RETURNING id INTO v_request_id;

    SELECT g.name, g.type::text INTO v_group_name, v_group_type FROM public.groups g WHERE g.id = p_group_id;
    SELECT p.display_name INTO v_actor_name FROM public.profiles p WHERE p.id = v_profile_id;

    PERFORM public.waves_notify(
      v_target,
      p_group_id,
      'group_invite',
      -- English fallback only; every current build re-renders from kind +
      -- payload in the reader's own language (see render.ts).
      coalesce(v_actor_name, 'Someone') || ' wants to add you to ' || coalesce(v_group_name, 'a group'),
      'Tap to join or decline',
      '/link-requests',
      jsonb_build_object(
        'counterparty', coalesce(v_actor_name, ''),
        'group',        coalesce(v_group_name, ''),
        'group_type',   coalesce(v_group_type, ''),
        'request_id',   v_request_id,
        'member_id',    v_member_id
      ),
      'group_invite:' || v_request_id::text
    );

    RETURN v_member_id;
  END IF;

  IF v_attach IS NOT NULL THEN
    UPDATE public.group_members
       SET invite_email = COALESCE(v_email, invite_email), invite_phone = COALESCE(v_phone, invite_phone)
     WHERE id = v_attach;
    RETURN v_attach;
  END IF;

  INSERT INTO public.group_members
    (id, group_id, ghost_name, joined_via, invite_email, invite_phone)
  VALUES
    (COALESCE(p_member_id, gen_random_uuid()), p_group_id,
     COALESCE(v_name, v_email, v_phone), 'ghost', v_email, v_phone)
  RETURNING id INTO v_member_id;

  RETURN v_member_id;
END
$function$;

REVOKE ALL ON FUNCTION public.waves_add_ghost_member(uuid,text,uuid,text,text,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.waves_add_ghost_member(uuid,text,uuid,text,text,uuid) TO authenticated,service_role;

-- ───────────────────────────────────────────────────────── the answer ──

-- Same function as 20261022130000, with the invite's two differences: a "no"
-- is quiet (the group sees "Declined" on that person; nobody is pushed), and a
-- "yes" tells the inviter "<name> joined <group>".
CREATE OR REPLACE FUNCTION public.waves_decide_member_link(p_request_id uuid, p_accept boolean) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_profile uuid := public.waves_current_profile_id();
  v_req     public.member_link_requests%ROWTYPE;
  v_ghost   public.group_members%ROWTYPE;
  v_own     public.group_members%ROWTYPE;
  v_group   text;
  v_me      text;
  v_role    public."MemberRole" := 'member';
  v_moved   integer;
  v_member  uuid;
BEGIN
  IF v_profile IS NULL THEN
    RAISE EXCEPTION 'NOT_SIGNED_IN';
  END IF;

  SELECT * INTO v_req FROM public.member_link_requests WHERE id = p_request_id FOR UPDATE;
  -- Not yours to answer: the same words as a request that does not exist.
  IF NOT FOUND OR v_req.target_profile_id <> v_profile THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'NO_SUCH_REQUEST');
  END IF;
  IF v_req.status <> 'pending' THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'ALREADY_DECIDED', 'status', v_req.status);
  END IF;

  SELECT name INTO v_group FROM public.groups WHERE id = v_req.group_id;
  SELECT display_name INTO v_me FROM public.profiles WHERE id = v_profile;
  SELECT * INTO v_ghost FROM public.group_members WHERE id = v_req.member_id FOR UPDATE;

  IF NOT p_accept THEN
    UPDATE public.member_link_requests
       SET status = 'declined', decided_at = now()
     WHERE id = p_request_id;

    -- A declined invite is quiet: the group shows "Declined" on that person.
    IF v_req.kind = 'link' THEN
    PERFORM public.waves_notify(
      v_req.requested_by,
      v_req.group_id,
      'member_link_declined',
      COALESCE(v_me, 'They') || ' say they are not ' || COALESCE(v_ghost.ghost_name, 'that person'),
      COALESCE(v_ghost.ghost_name, 'The placeholder') || ' in ' || COALESCE(v_group, 'the group')
        || ' stays as it is.',
      '/group/' || v_req.group_id::text || '/member/' || v_req.member_id::text,
      jsonb_build_object('request_id', p_request_id, 'member_id', v_req.member_id,
                         'ghost_name', v_ghost.ghost_name, 'group_name', v_group),
      'member_link_declined:' || p_request_id::text
    );
    END IF;
    RETURN jsonb_build_object('ok', true, 'status', 'declined');
  END IF;

  IF public.waves_is_guest(v_profile) THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'ACCOUNT_REQUIRED');
  END IF;

  -- An invite to a deleted group, or one the person was removed from, is void.
  IF v_req.kind = 'invite' AND (
       EXISTS (SELECT 1 FROM public.groups g WHERE g.id = v_req.group_id AND g.deleted_at IS NOT NULL)
    OR EXISTS (SELECT 1 FROM public.group_members gm
                WHERE gm.group_id = v_req.group_id AND gm.profile_id = v_profile
                  AND gm.removed_at IS NOT NULL)) THEN
    UPDATE public.member_link_requests
       SET status = 'cancelled', decided_at = now()
     WHERE id = p_request_id;
    RETURN jsonb_build_object('ok', false, 'reason', 'NOT_CLAIMABLE');
  END IF;

  -- The place must still be free.
  IF v_ghost.id IS NULL OR v_ghost.profile_id IS NOT NULL OR v_ghost.left_at IS NOT NULL THEN
    UPDATE public.member_link_requests
       SET status = 'cancelled', decided_at = now()
     WHERE id = p_request_id;
    RETURN jsonb_build_object('ok', false, 'reason', 'NOT_CLAIMABLE');
  END IF;

  SELECT * INTO v_own
    FROM public.group_members
   WHERE group_id = v_req.group_id AND profile_id = v_profile AND left_at IS NULL
   FOR UPDATE;

  IF FOUND AND public.waves_member_has_history(v_own.id) THEN
    -- Already in with money on their own row: fold the placeholder into it.
    PERFORM public.waves_fold_member_into(v_ghost.id, v_own.id, v_own.id);
    v_member := v_own.id;
  ELSE
    IF FOUND THEN
      -- Joined meanwhile, nothing written: retire that row and take the
      -- placeholder, the way an approved join claim does (20260925120000).
      v_role := v_own.role;
      UPDATE public.group_members
         SET profile_id = NULL,
             ghost_name = COALESCE(NULLIF(btrim(v_me), ''), 'Member'),
             role = 'member',
             left_at = now()
       WHERE id = v_own.id;
    END IF;

    UPDATE public.group_members
       SET profile_id = v_profile,
           ghost_name = NULL,
           joined_via = CASE WHEN v_req.kind = 'invite' THEN 'contact' ELSE 'link_request' END,
           role = CASE WHEN v_role = 'admin' THEN 'admin' ELSE role END
     WHERE id = v_ghost.id AND profile_id IS NULL AND left_at IS NULL;
    GET DIAGNOSTICS v_moved = ROW_COUNT;
    IF v_moved = 0 THEN
      RETURN jsonb_build_object('ok', false, 'reason', 'NOT_CLAIMABLE');
    END IF;
    v_member := v_ghost.id;

    -- Anybody else waiting on the same place has lost it.
    UPDATE public.member_claims
       SET status = 'declined', decided_at = now()
     WHERE member_id = v_ghost.id AND status = 'pending';

    INSERT INTO public.activity_log (group_id, actor_member_id, verb, object_type, object_id, payload)
    VALUES (
      v_req.group_id, v_ghost.id, 'claimed', 'member', v_ghost.id,
      jsonb_build_object('via', CASE WHEN v_req.kind = 'invite' THEN 'invite' ELSE 'link_request' END, 'asked_by', v_req.requested_by)
    );
  END IF;

  UPDATE public.member_link_requests
     SET status = 'accepted', decided_at = now()
   WHERE id = p_request_id;

  IF v_req.kind = 'invite' THEN
    -- "<name> joined <group>" to every other member, the inviter among them,
    -- exactly as a link-join tells them.
    PERFORM public.waves_notify_member_joined(v_req.group_id, v_member, v_profile, true);
  ELSE
  PERFORM public.waves_notify(
    v_req.requested_by,
    v_req.group_id,
    'member_link_accepted',
    COALESCE(v_me, 'They') || ' confirmed they are ' || COALESCE(v_ghost.ghost_name, 'that person'),
    'Everything filed under that name in ' || COALESCE(v_group, 'the group') || ' is theirs now.',
    '/group/' || v_req.group_id::text,
    jsonb_build_object('request_id', p_request_id, 'member_id', v_member,
                       'ghost_name', v_ghost.ghost_name, 'group_name', v_group),
    'member_link_accepted:' || p_request_id::text
  );
  END IF;

  RETURN jsonb_build_object('ok', true, 'status', 'accepted', 'member_id', v_member);
END
$$;

REVOKE ALL ON FUNCTION public.waves_decide_member_link(uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.waves_decide_member_link(uuid, boolean) TO authenticated, service_role;

-- The two doors the invite screen uses. Both refuse a request that is not an
-- invite addressed to the caller, in the same words as one that does not exist.
CREATE FUNCTION public.waves_accept_group_invite(p_request_id uuid) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.member_link_requests r
     WHERE r.id = p_request_id AND r.kind = 'invite'
       AND r.target_profile_id = public.waves_current_profile_id()
  ) THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'NO_SUCH_REQUEST');
  END IF;
  RETURN public.waves_decide_member_link(p_request_id, true);
END
$$;

CREATE FUNCTION public.waves_decline_group_invite(p_request_id uuid) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.member_link_requests r
     WHERE r.id = p_request_id AND r.kind = 'invite'
       AND r.target_profile_id = public.waves_current_profile_id()
  ) THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'NO_SUCH_REQUEST');
  END IF;
  RETURN public.waves_decide_member_link(p_request_id, false);
END
$$;

REVOKE ALL ON FUNCTION public.waves_accept_group_invite(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.waves_accept_group_invite(uuid) TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.waves_decline_group_invite(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.waves_decline_group_invite(uuid) TO authenticated, service_role;

-- ───────────────────────────────────────────────────────────── reading ──

-- The asks waiting on me — now of both kinds, and with what the invite screen
-- shows: the group's type, and the placeholder still free to take.
-- DROP then CREATE in one transaction: `prisma migrate deploy` does not wrap a
-- migration (a failed statement leaves the ones before it applied), and callers
-- must never find the function missing between the two.
BEGIN;
DROP FUNCTION public.waves_my_member_links();
CREATE FUNCTION public.waves_my_member_links()
RETURNS TABLE(
  id             uuid,
  group_id       uuid,
  group_name     text,
  member_id      uuid,
  ghost_name     text,
  requester_name text,
  created_at     timestamp with time zone,
  kind           text,
  group_type     text
)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
  SELECT r.id, r.group_id, g.name, r.member_id, m.ghost_name, p.display_name, r.created_at,
         r.kind, g.type::text
    FROM public.member_link_requests r
    JOIN public.groups g        ON g.id = r.group_id
    JOIN public.group_members m ON m.id = r.member_id
    JOIN public.profiles p      ON p.id = r.requested_by
   WHERE r.target_profile_id = public.waves_current_profile_id()
     AND r.status = 'pending'
     AND g.deleted_at IS NULL
     AND m.profile_id IS NULL AND m.left_at IS NULL
   ORDER BY r.created_at;
$$;

REVOKE ALL ON FUNCTION public.waves_my_member_links() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.waves_my_member_links() TO authenticated, service_role;
COMMIT;

-- An admin's list of pending "this placeholder is X" asks must not show who
-- was invited: until they accept, that is theirs to tell. Same as
-- 20261206090000_company_two_step, only `r.kind = 'link'` added.
CREATE OR REPLACE FUNCTION public.waves_group_member_links(p_group_id uuid)
 RETURNS TABLE(id uuid, member_id uuid, target_id uuid, target_name text, target_avatar text, created_at timestamp with time zone)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT r.id, r.member_id, r.target_profile_id, p.display_name, p.avatar_url, r.created_at
    FROM public.member_link_requests r
    JOIN public.profiles p ON p.id = r.target_profile_id
   WHERE r.group_id = p_group_id
     AND r.status = 'pending'
     AND r.kind = 'link'
     AND EXISTS (
       SELECT 1 FROM public.group_members gm
        WHERE gm.group_id = p_group_id
          AND gm.profile_id = public.waves_current_profile_id()
          AND gm.role = 'admin'
          AND gm.left_at IS NULL
          AND public.waves_two_step_ok(p_group_id)
     )
   ORDER BY r.created_at;
$function$;

-- Who in this group is still "Invited · waiting", and who said no. Any member
-- of the group may ask; nothing but the placeholder's id and the state leaves.
CREATE FUNCTION public.waves_group_invites(p_group_id uuid)
RETURNS TABLE(member_id uuid, status text)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
  SELECT DISTINCT ON (r.member_id) r.member_id, r.status
    FROM public.member_link_requests r
    JOIN public.group_members m ON m.id = r.member_id
   WHERE r.group_id = p_group_id
     AND r.kind = 'invite'
     AND r.status IN ('pending', 'declined')
     AND m.profile_id IS NULL AND m.left_at IS NULL
     AND EXISTS (
       SELECT 1 FROM public.group_members me
        WHERE me.group_id = p_group_id
          AND me.profile_id = public.waves_current_profile_id()
          AND me.left_at IS NULL
          AND public.waves_two_step_ok(p_group_id)
     )
   ORDER BY r.member_id, r.created_at DESC;
$$;

REVOKE ALL ON FUNCTION public.waves_group_invites(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.waves_group_invites(uuid) TO authenticated, service_role;

-- ─────────────────────────────────────────────── the new word, under a switch ──

CREATE OR REPLACE FUNCTION public.waves_pref_key_for_kind(p_kind text) RETURNS text
    LANGUAGE sql IMMUTABLE
    SET search_path TO 'public', 'pg_temp'
    AS $$
  SELECT CASE p_kind
    WHEN 'expense_added'             THEN 'involvesMe'
    WHEN 'expense_edited'            THEN 'involvesMe'
    WHEN 'expense_deleted'           THEN 'involvesMe'
    WHEN 'you_owe'                   THEN 'involvesMe'
    WHEN 'expense_disputed'          THEN 'involvesMe'
    WHEN 'expense_dispute_resolved'  THEN 'involvesMe'
    WHEN 'ghost_claimed'             THEN 'involvesMe'
    WHEN 'ghost_claim_requested'     THEN 'involvesMe'
    WHEN 'ghost_claim_approved'      THEN 'involvesMe'
    WHEN 'ghost_claim_declined'      THEN 'involvesMe'
    WHEN 'member_link_requested'     THEN 'involvesMe'
    WHEN 'member_link_accepted'      THEN 'involvesMe'
    WHEN 'member_link_declined'      THEN 'involvesMe'
    WHEN 'member_linked'             THEN 'involvesMe'
    WHEN 'group_invite_accepted'     THEN 'involvesMe'
    WHEN 'group_added'               THEN 'involvesMe'
    WHEN 'group_invite'              THEN 'involvesMe'
    WHEN 'settlement_initiated'      THEN 'settlementRequests'
    WHEN 'settlement_confirm_request' THEN 'settlementRequests'
    WHEN 'settlement_confirmed'      THEN 'settlementRequests'
    WHEN 'settlement_cancelled'      THEN 'settlementRequests'
    WHEN 'settlement_disputed'       THEN 'settlementRequests'
    WHEN 'nudge'                     THEN 'nudges'
    WHEN 'trip_nudge_morning'        THEN 'nudges'
    WHEN 'trip_nudge_evening'        THEN 'nudges'
    WHEN 'digest_daily'              THEN 'groupActivityDigest'
    WHEN 'digest_weekly'             THEN 'groupActivityDigest'
    WHEN 'resplit'                   THEN 'involvesMe'
    WHEN 'group_import'              THEN 'involvesMe'
    WHEN 'rent_recorded'             THEN 'involvesMe'
    WHEN 'company_leave_requested'   THEN 'companyUpdates'
    WHEN 'company_leave_approved'    THEN 'companyUpdates'
    WHEN 'company_leave_rejected'    THEN 'companyUpdates'
    WHEN 'company_claim_submitted'   THEN 'companyUpdates'
    WHEN 'company_claim_approved'    THEN 'companyUpdates'
    WHEN 'company_claim_rejected'    THEN 'companyUpdates'
    WHEN 'company_claim_reimbursed'  THEN 'companyUpdates'
    WHEN 'company_payment'           THEN 'companyUpdates'
    WHEN 'company_payment_undone'    THEN 'companyUpdates'
    WHEN 'company_task_assigned'     THEN 'companyUpdates'
    WHEN 'company_task_done'         THEN 'companyUpdates'
    WHEN 'company_task_blocked'      THEN 'companyUpdates'
    WHEN 'company_event'             THEN 'companyUpdates'
    WHEN 'company_estimate_accepted' THEN 'companyUpdates'
    WHEN 'company_estimate_declined' THEN 'companyUpdates'
    WHEN 'company_bill_paid'         THEN 'companyUpdates'
    WHEN 'company_ticket_assigned'   THEN 'companyUpdates'
    WHEN 'company_ticket_resolved'   THEN 'companyUpdates'
    WHEN 'company_vendor_payment'    THEN 'companyUpdates'
    WHEN 'company_vendor_order'      THEN 'companyUpdates'
    WHEN 'company_vendor_bill_submitted'   THEN 'companyUpdates'
    WHEN 'company_vendor_bill_confirmed'   THEN 'companyUpdates'
    WHEN 'company_vendor_bill_rejected'    THEN 'companyUpdates'
    WHEN 'company_vendor_bill_reply'       THEN 'companyUpdates'
    WHEN 'company_vendor_bill_remind'      THEN 'companyUpdates'
    WHEN 'company_vendor_payment_received'  THEN 'companyUpdates'
    WHEN 'company_vendor_payment_voided'   THEN 'companyUpdates'
    WHEN 'company_vendor_payment_disputed'  THEN 'companyUpdates'
    WHEN 'company_vendor_order_accepted'   THEN 'companyUpdates'
    WHEN 'company_vendor_order_rejected'   THEN 'companyUpdates'
    WHEN 'company_vendor_order_delivered'  THEN 'companyUpdates'
    WHEN 'company_vendor_bill_due'         THEN 'companyUpdates'
    WHEN 'company_vendor_bill_overdue'     THEN 'companyUpdates'
    WHEN 'company_vendor_bills_summary'    THEN 'companyUpdates'
    ELSE NULL
  END;
$$;

REVOKE ALL ON FUNCTION public.waves_pref_key_for_kind(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.waves_pref_key_for_kind(text) TO service_role;
