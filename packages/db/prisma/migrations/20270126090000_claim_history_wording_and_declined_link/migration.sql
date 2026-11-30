-- History says 'invite_link' (not 'this is me') for a claim approved after the joiner joined as themselves via the link,
-- and the "Not confirmed" push opens the join explainer (/join?declined=1) instead of a token-less /join the app drops.

CREATE OR REPLACE FUNCTION public.waves_decide_member_claim(p_claim_id uuid, p_approve boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_profile   uuid := public.waves_current_profile_id();
  v_claim     public.member_claims%ROWTYPE;
  v_admin_id  uuid;
  v_group     text;
  v_ghost     text;
  v_moved     integer;
  v_own       public.group_members%ROWTYPE;
  v_role      text := 'member';
  v_via       text := 'invite_link_claim';
BEGIN
  IF v_profile IS NULL THEN
    RAISE EXCEPTION 'NOT_SIGNED_IN';
  END IF;

  SELECT * INTO v_claim FROM public.member_claims WHERE id = p_claim_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'NO_SUCH_CLAIM');
  END IF;

  SELECT id INTO v_admin_id
    FROM public.group_members
   WHERE group_id = v_claim.group_id
     AND profile_id = v_profile
     AND (role::text='admin' OR public.waves_company_team(v_claim.group_id,v_claim.member_id))
     AND removed_at IS NULL AND merged_into_member_id IS NULL AND left_at IS NULL;

  -- Not an admin of this group. The same answer as a claim that does not
  -- exist, so this cannot be used to find out which claims do.
  IF v_admin_id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'NO_SUCH_CLAIM');
  END IF;

  IF v_claim.status <> 'pending' THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'ALREADY_DECIDED', 'status', v_claim.status);
  END IF;

  IF public.waves_is_company(v_claim.group_id) THEN PERFORM public.waves_company_actor(v_claim.group_id); END IF;
  SELECT name INTO v_group FROM public.groups WHERE id = v_claim.group_id;
  SELECT ghost_name INTO v_ghost FROM public.group_members WHERE id = v_claim.member_id;

  IF NOT p_approve THEN
    UPDATE public.member_claims
       SET status = 'declined', decided_by = v_admin_id, decided_at = now()
     WHERE id = p_claim_id;

    PERFORM public.waves_notify(
      v_claim.requester_id,
      v_claim.group_id,
      'ghost_claim_declined',
      'Not confirmed',
      COALESCE(v_group, 'The group') || ' did not confirm that place. You can still join as yourself.',
      '/join?declined=1',
      jsonb_build_object('claim_id', p_claim_id, 'group_name', v_group),
      'claim_declined:' || p_claim_id::text
    );

    RETURN jsonb_build_object('ok', true, 'status', 'declined');
  END IF;

  -- The place must still be free before anything else is touched: a refusal
  -- after the requester's own row is retired below would leave them out of the
  -- group altogether.
  PERFORM 1 FROM public.group_members
   WHERE id = v_claim.member_id
     AND profile_id IS NULL
     AND left_at IS NULL
   FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'NOT_CLAIMABLE');
  END IF;

  -- Already in the group as themselves: they joined by another route while
  -- this sat waiting, or they are saying "this is me" from inside the group
  -- (20260925120000). One person must not end up as two members, so their own
  -- row gives way to the placeholder, which is the one the history is filed
  -- under. Only an empty row can give way: the ledger is append-only
  -- (ADR-004), so a share or a payment already on it could never be moved.
  SELECT * INTO v_own
    FROM public.group_members
   WHERE group_id = v_claim.group_id
     AND profile_id = v_claim.requester_id
     AND left_at IS NULL
   FOR UPDATE;

  IF FOUND THEN
    IF public.waves_member_has_history(v_own.id) THEN
      RETURN jsonb_build_object('ok', false, 'reason', 'HAS_HISTORY');
    END IF;

    IF public.waves_is_company(v_claim.group_id) AND NOT public.waves_company_detail(v_claim.group_id,v_own.id) THEN RETURN jsonb_build_object('ok',false,'reason','NOT_CLAIMABLE'); END IF;
    v_role := v_own.role;
    v_via := 'self_claim';

    -- Retired, not deleted: the row's id may still be named by an activity
    -- entry or a comment. It lets go of the profile (one live row per person
    -- per group, and the unique index counts left rows too) and keeps the
    -- person's name as its label.
    UPDATE public.group_members
       SET profile_id = NULL,
           ghost_name = COALESCE(
             NULLIF(btrim((SELECT display_name FROM public.profiles WHERE id = v_claim.requester_id)), ''),
             'Member'
           ),
           role = 'member',
           left_at = now()
     WHERE id = v_own.id;
  END IF;

  UPDATE public.group_members
     SET profile_id = v_claim.requester_id,
         ghost_name = NULL,
         joined_via = v_via,
         role = v_role::"MemberRole"
   WHERE id = v_claim.member_id
     AND profile_id IS NULL
     AND left_at IS NULL;

  GET DIAGNOSTICS v_moved = ROW_COUNT;
  IF v_moved = 0 THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'NOT_CLAIMABLE');
  END IF;

  -- The name they gave, written only now. `invite-accept` used to set it while
  -- claiming, which meant an unconfirmed stranger could rename their own
  -- profile through a join request. And only over the placeholder: somebody
  -- who named themselves two years ago must not be renamed by a group they
  -- have just joined.
  IF v_claim.requested_name IS NOT NULL THEN
    UPDATE public.profiles
       SET display_name = v_claim.requested_name
     WHERE id = v_claim.requester_id
       AND (display_name IS NULL OR display_name = '' OR display_name = 'Guest');
  END IF;

  UPDATE public.member_claims
     SET status = 'approved', decided_by = v_admin_id, decided_at = now()
   WHERE id = p_claim_id;

  -- Anybody else waiting on the same place has lost it. Leaving them pending
  -- would mean an admin later approving a claim on a member who now belongs to
  -- somebody, and being told NOT_CLAIMABLE with no idea why.
  UPDATE public.member_claims
     SET status = 'declined', decided_by = v_admin_id, decided_at = now()
   WHERE member_id = v_claim.member_id
     AND status = 'pending'
     AND id <> p_claim_id;

  -- An admin saying "this is me" confirms their own claim; telling them they
  -- are in is noise.
  IF v_claim.requester_id <> v_profile THEN
  PERFORM public.waves_notify(
    v_claim.requester_id,
    v_claim.group_id,
    'ghost_claim_approved',
    'You are in ' || COALESCE(v_group, 'the group'),
    'Everything already filed under ' || COALESCE(v_ghost, 'that name') || ' is yours',
    '/group/' || v_claim.group_id::text,
    jsonb_build_object('claim_id', p_claim_id, 'group_name', v_group, 'ghost_name', v_ghost),
    'claim_approved:' || p_claim_id::text
  );
  END IF;

  INSERT INTO public.activity_log (group_id, actor_member_id, verb, object_type, object_id, payload)
  VALUES (
    v_claim.group_id,
    v_claim.member_id,
    'claimed',
    'member',
    v_claim.member_id,
    jsonb_build_object(
      -- "this is me" only when the person was already in the group before asking; a claim made at the invite link, then
      -- approved after they joined as themselves, is still an invite-link claim.
      'via', CASE WHEN v_via = 'self_claim' AND v_own.created_at <= v_claim.created_at THEN 'this_is_me' ELSE 'invite_link' END,
      'confirmed_by', v_admin_id
    )
  );

  RETURN jsonb_build_object('ok', true, 'status', 'approved', 'member_id', v_claim.member_id);
END
$function$
;

REVOKE ALL ON FUNCTION public.waves_decide_member_claim(uuid,boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.waves_decide_member_claim(uuid,boolean) TO authenticated,service_role;
