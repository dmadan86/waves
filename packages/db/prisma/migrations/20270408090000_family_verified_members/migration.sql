-- Family and Couple groups hold real people only.
--
-- The owner's rule (2026-12-11): in a Family ('home') or Couple ('couple')
-- group every member is a real Waves account whose phone number was proved by
-- a one-time code. Nobody is added by name alone, because the point of these
-- groups is that everyone sees the same money from their own phone.
--
-- What this file does:
--
--   1. `waves_verified_phone_digits` / `waves_has_verified_phone`: read
--      `auth.users.phone_confirmed_at` the way the other definer functions do
--      (through `to_jsonb(u)`, so a test stub missing a column reads as NULL
--      instead of failing to plan).
--   2. A trigger on `group_members` that refuses, in family/couple groups,
--        - a new or reactivated placeholder (profile_id NULL): FAMILY_NEEDS_ACCOUNT
--        - a new, reactivated or newly claimed account member without a
--          verified phone: FAMILY_NEEDS_PHONE
--      Placeholders already in such groups are left exactly as they are; they
--      just cannot be added any more. The creator is a member like any other,
--      so creating a Family or Couple needs a verified phone too.
--   3. A trigger on `groups` that refuses turning a group into a Family or a
--      Couple while it holds a live placeholder or an unverified member.
--   4. `family_invites`: an invite addressed to a phone number, with the RPCs
--      to send one, list mine, answer one, list a group's, and cancel one. A
--      number that already belongs to an account gets an in-app notification;
--      either way the person sees the invite once they hold that number,
--      verified, and joining is theirs to accept. Nothing is silently added.
--      This does NOT need 20270310090000_group_invite_consent: it uses neither
--      `member_link_requests.kind` nor any function that migration changes.
--   5. The week-lock on changing a phone number. A number can be taken off an
--      account a week after it was confirmed (20260928160000); swapping it for
--      another number in one step (`phone-verify` attach, or GoTrue's own
--      phone_change) skipped that week. Now the swap waits the same week.
--
-- Old apps cannot route around any of this: the triggers fire whoever writes
-- the row (sync, RPC, edge function or a direct insert) ... once the flag
-- `family_verified_members` is switched on. It ships OFF: apps older than 1.4.0
-- keep adding name-only members and joining without a phone, and are never
-- refused. Turn it on when app_releases.min_version is 1.4.0 (1.4.0 apps
-- enforce the same rule in their own screens regardless of the flag).

-- ─────────────────────────────────────────────── reading the proved number ──

-- The account's phone as bare digits, only when GoTrue says it was confirmed
-- and the account is not deleted; NULL otherwise. GoTrue stores the number
-- without its '+'. Dynamic SQL and `to_jsonb(u)`, like
-- `waves_placeholder_is_contact_of`: CI migrates a bare Postgres with no
-- `auth` schema, and suites stand up stub `auth.users` tables with only the
-- columns they need.
CREATE OR REPLACE FUNCTION public.waves_verified_phone_digits(p_profile_id uuid) RETURNS text
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_digits text;
BEGIN
  IF p_profile_id IS NULL OR to_regclass('auth.users') IS NULL THEN
    RETURN NULL;
  END IF;
  EXECUTE $q$
    SELECT nullif(regexp_replace(coalesce(to_jsonb(u) ->> 'phone', ''), '[^0-9]', '', 'g'), '')
      FROM auth.users u
     WHERE u.id = $1
       AND (to_jsonb(u) ->> 'phone_confirmed_at') IS NOT NULL
       AND (to_jsonb(u) ->> 'deleted_at') IS NULL
  $q$
  INTO v_digits
  USING p_profile_id;
  RETURN v_digits;
END
$$;

REVOKE ALL ON FUNCTION public.waves_verified_phone_digits(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.waves_verified_phone_digits(uuid) TO service_role;

-- True when the account has a confirmed phone. A database with no `auth`
-- schema at all (CI's migrate and drift steps) has nobody to check, so it
-- answers true there; every hosted project has `auth.users`, where a profile
-- with no auth row, or one without a confirmed phone, answers false.
CREATE OR REPLACE FUNCTION public.waves_has_verified_phone(p_profile_id uuid) RETURNS boolean
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
BEGIN
  IF p_profile_id IS NULL THEN
    RETURN false;
  END IF;
  IF to_regclass('auth.users') IS NULL THEN
    RETURN true;
  END IF;
  RETURN public.waves_verified_phone_digits(p_profile_id) IS NOT NULL;
END
$$;

REVOKE ALL ON FUNCTION public.waves_has_verified_phone(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.waves_has_verified_phone(uuid) TO service_role;

-- ─────────────────────────────────────────────── who may be a member there ──

INSERT INTO public.feature_flags (key, description, enabled, rollout_percent)
VALUES ('family_verified_members',
        'Family and Couple take only members with a verified phone number. Off until the minimum app version is 1.4.0.',
        false, 100)
ON CONFLICT (key) DO NOTHING;

CREATE OR REPLACE FUNCTION public.waves_family_verification_on() RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
  SELECT coalesce((SELECT enabled FROM public.feature_flags WHERE key = 'family_verified_members'), false);
$$;

REVOKE ALL ON FUNCTION public.waves_family_verification_on() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.waves_family_verification_on() TO service_role;

CREATE OR REPLACE FUNCTION public.waves_guard_family_member() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_live_now    boolean := NEW.left_at IS NULL AND NEW.removed_at IS NULL;
  v_becomes     boolean;
  v_new_profile boolean := false;
BEGIN
  IF NOT v_live_now OR NEW.merged_into_member_id IS NOT NULL
     OR NOT public.waves_family_verification_on() THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    v_becomes := true;
  ELSE
    -- Coming back (left or removed, now live again), or a different person on
    -- the row (a placeholder being claimed). An edit to somebody already live
    -- and unchanged is not an addition, so existing placeholders keep working.
    v_new_profile := NEW.profile_id IS DISTINCT FROM OLD.profile_id;
    v_becomes := OLD.left_at IS NOT NULL OR OLD.removed_at IS NOT NULL
                 OR OLD.group_id IS DISTINCT FROM NEW.group_id
                 OR v_new_profile;
  END IF;
  IF NOT v_becomes THEN
    RETURN NEW;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.groups g
     WHERE g.id = NEW.group_id AND g.type::text IN ('home', 'couple')
  ) THEN
    RETURN NEW;
  END IF;

  IF NEW.profile_id IS NULL THEN
    RAISE EXCEPTION 'FAMILY_NEEDS_ACCOUNT: family members join with their own Waves account'
      USING ERRCODE = 'check_violation';
  END IF;

  IF NOT public.waves_has_verified_phone(NEW.profile_id) THEN
    RAISE EXCEPTION 'FAMILY_NEEDS_PHONE: add and verify your phone number to join a family'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  RETURN NEW;
END
$$;

REVOKE ALL ON FUNCTION public.waves_guard_family_member() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.waves_guard_family_member() TO service_role;

DROP TRIGGER IF EXISTS group_members_family_verified ON public.group_members;
CREATE TRIGGER group_members_family_verified
  BEFORE INSERT OR UPDATE OF profile_id, left_at, removed_at, group_id, merged_into_member_id
  ON public.group_members
  FOR EACH ROW EXECUTE FUNCTION public.waves_guard_family_member();

-- Turning a trip (with its placeholders) into a Family would bring them in by
-- the side door. Moving between Family and Couple changes nothing here.
CREATE OR REPLACE FUNCTION public.waves_guard_family_type() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
BEGIN
  IF NEW.type::text NOT IN ('home', 'couple') OR OLD.type::text IN ('home', 'couple')
     OR NOT public.waves_family_verification_on() THEN
    RETURN NEW;
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.group_members m
     WHERE m.group_id = NEW.id
       AND m.profile_id IS NULL
       AND m.merged_into_member_id IS NULL
       AND m.left_at IS NULL AND m.removed_at IS NULL
  ) THEN
    RAISE EXCEPTION 'FAMILY_NEEDS_ACCOUNT: family members join with their own Waves account'
      USING ERRCODE = 'check_violation';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.group_members m
     WHERE m.group_id = NEW.id
       AND m.profile_id IS NOT NULL
       AND m.left_at IS NULL AND m.removed_at IS NULL
       AND NOT public.waves_has_verified_phone(m.profile_id)
  ) THEN
    RAISE EXCEPTION 'FAMILY_NEEDS_PHONE: everyone in a family needs a verified phone number'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  RETURN NEW;
END
$$;

REVOKE ALL ON FUNCTION public.waves_guard_family_type() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.waves_guard_family_type() TO service_role;

DROP TRIGGER IF EXISTS groups_family_verified ON public.groups;
CREATE TRIGGER groups_family_verified BEFORE UPDATE OF type ON public.groups
  FOR EACH ROW EXECUTE FUNCTION public.waves_guard_family_type();

-- ───────────────────────────────────────────────── invites by phone number ──

-- One row per number asked into a group. The number is E.164 with its '+'.
-- Read and written only through the definer functions below, which check
-- membership; no client role touches the table.
--
-- "One pending invite per (group, number)" is kept by those functions under a
-- lock on the group row, not by a partial unique index: Prisma's datamodel
-- cannot express one, and an index it cannot see fails `db:drift` (see
-- MemberClaim in schema.prisma).
CREATE TABLE public.family_invites (
  id          uuid        NOT NULL DEFAULT gen_random_uuid(),
  group_id    uuid        NOT NULL,
  phone       text        NOT NULL,
  invited_by  uuid,
  status      text        NOT NULL DEFAULT 'pending',
  answered_by uuid,
  decided_at  timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT family_invites_pkey PRIMARY KEY (id),
  CONSTRAINT family_invites_group_id_fkey FOREIGN KEY (group_id)
    REFERENCES public.groups(id) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT family_invites_invited_by_fkey FOREIGN KEY (invited_by)
    REFERENCES public.profiles(id) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT family_invites_answered_by_fkey FOREIGN KEY (answered_by)
    REFERENCES public.profiles(id) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT family_invites_status_known
    CHECK (status IN ('pending', 'accepted', 'declined', 'cancelled')),
  CONSTRAINT family_invites_phone_e164 CHECK (phone ~ '^\+[1-9][0-9]{6,14}$')
);

COMMENT ON TABLE public.family_invites IS
  'A phone number asked into a Family or Couple group. The holder of that verified number accepts or declines.';

CREATE INDEX family_invites_group_id_status_idx ON public.family_invites (group_id, status);
CREATE INDEX family_invites_phone_status_idx ON public.family_invites (phone, status);
CREATE INDEX family_invites_invited_by_idx ON public.family_invites (invited_by);
CREATE INDEX family_invites_answered_by_idx ON public.family_invites (answered_by);

ALTER TABLE public.family_invites ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.family_invites FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.family_invites TO service_role;

-- An assistant on a view-only connection writes nothing, here as everywhere.
CREATE TRIGGER zz_agent_read_only_guard BEFORE INSERT OR UPDATE OR DELETE OR TRUNCATE ON public.family_invites
  FOR EACH STATEMENT EXECUTE FUNCTION public.waves_agent_read_only_guard();

-- Ask a number into a Family or Couple. Any live member may ask (the same
-- people who could add somebody before). Returns a verdict, never raises for
-- an ordinary refusal.
--
-- `on_waves` is true only when the number belongs to a verified account that
-- lets itself be found by phone (`discoverable_by_phone`), and nothing else
-- about that account is returned. The search spends one of the caller's daily
-- person lookups (`waves_find_person`'s allowance), so this cannot be used to
-- walk through numbers; past the allowance the invite is still made and simply
-- reports `on_waves: false`. The holder is notified in the app whether or not
-- they are findable: that tells the inviter nothing.
CREATE OR REPLACE FUNCTION public.waves_invite_family_by_phone(p_group_id uuid, p_phone text)
RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_me           uuid := public.waves_current_profile_id();
  v_phone        text := nullif(regexp_replace(coalesce(p_phone, ''), '[^0-9+]', '', 'g'), '');
  v_digits       text;
  v_type         text;
  v_group_name   text;
  v_actor_name   text;
  v_target       uuid;
  v_findable     boolean := false;
  v_invite       uuid;
  v_cap          integer;
  v_used         integer;
  v_pending      integer;
  v_accounts     integer;
BEGIN
  IF v_me IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'NOT_A_MEMBER');
  END IF;

  -- Locked: two invites at once cannot both pass the pending and couple counts.
  SELECT g.type::text, g.name INTO v_type, v_group_name
    FROM public.groups g
   WHERE g.id = p_group_id AND g.deleted_at IS NULL
   FOR NO KEY UPDATE;
  IF NOT FOUND OR NOT public.is_group_member(p_group_id) THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'NOT_A_MEMBER');
  END IF;

  IF v_type NOT IN ('home', 'couple') THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'NOT_FAMILY');
  END IF;

  -- A number without its country code is not guessed at (see
  -- waves_add_ghost_member): the app normalises with the person's region.
  IF v_phone IS NULL OR v_phone !~ '^\+[1-9][0-9]{6,14}$' THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'PHONE_NEEDS_COUNTRY_CODE');
  END IF;
  v_digits := substr(v_phone, 2);

  IF public.waves_verified_phone_digits(v_me) = v_digits THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'SELF');
  END IF;

  -- Asked before and still waiting: the same answer, nothing new made or sent.
  SELECT fi.id INTO v_invite
    FROM public.family_invites fi
   WHERE fi.group_id = p_group_id AND fi.phone = v_phone AND fi.status = 'pending'
   LIMIT 1;

  -- Who holds the number, if anybody, within the daily lookup allowance.
  IF public.waves_auth_contact_readable() THEN
    v_cap := coalesce(
      (SELECT value FROM public.app_config WHERE key = 'person_lookup_daily_cap'), 40);
    v_used := public.waves_spend_person_lookup();
    IF v_used <= v_cap THEN
      EXECUTE $q$
        SELECT u.id, coalesce(p.discoverable_by_phone, false)
          FROM auth.users u
          JOIN public.profiles p ON p.id = u.id
         WHERE (to_jsonb(u) ->> 'deleted_at') IS NULL
           AND (to_jsonb(u) ->> 'phone_confirmed_at') IS NOT NULL
           AND regexp_replace(coalesce(to_jsonb(u) ->> 'phone', ''), '[^0-9]', '', 'g') = $1
         LIMIT 1
      $q$
      INTO v_target, v_findable
      USING v_digits;
    END IF;
  END IF;

  IF v_target IS NOT NULL AND v_findable AND EXISTS (
    SELECT 1 FROM public.group_members gm
     WHERE gm.group_id = p_group_id AND gm.profile_id = v_target
       AND gm.left_at IS NULL AND gm.removed_at IS NULL
  ) THEN
    RETURN jsonb_build_object(
      'ok', true, 'invite_id', NULL, 'on_waves', true,
      'already_member', true, 'already_invited', false);
  END IF;

  IF v_invite IS NOT NULL THEN
    RETURN jsonb_build_object(
      'ok', true, 'invite_id', v_invite, 'on_waves', v_target IS NOT NULL AND v_findable,
      'already_member', false, 'already_invited', true);
  END IF;

  SELECT count(*) INTO v_pending
    FROM public.family_invites fi
   WHERE fi.group_id = p_group_id AND fi.status = 'pending';
  IF v_pending >= 20 THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'TOO_MANY_PENDING');
  END IF;

  -- A couple is two people (waves_couple_cap_members): a waiting invite holds
  -- the second place, so a couple cannot have two people asked at once.
  IF v_type = 'couple' THEN
    SELECT count(*) INTO v_accounts
      FROM public.group_members gm
     WHERE gm.group_id = p_group_id AND gm.profile_id IS NOT NULL
       AND gm.left_at IS NULL AND gm.removed_at IS NULL;
    IF v_accounts + v_pending >= 2 THEN
      RETURN jsonb_build_object('ok', false, 'reason', 'COUPLE_FULL');
    END IF;
  END IF;

  INSERT INTO public.family_invites (group_id, phone, invited_by)
  VALUES (p_group_id, v_phone, v_me)
  RETURNING id INTO v_invite;

  IF v_target IS NOT NULL THEN
    SELECT p.display_name INTO v_actor_name FROM public.profiles p WHERE p.id = v_me;
    PERFORM public.waves_notify(
      v_target,
      p_group_id,
      'group_added',
      coalesce(v_actor_name, 'Someone') || ' invited you to ' || coalesce(v_group_name, 'their family'),
      'Open Waves to join or decline.',
      '/link-requests',
      jsonb_build_object('family_invite_id', v_invite, 'group_id', p_group_id),
      'family_invite:' || v_invite::text
    );
  END IF;

  RETURN jsonb_build_object(
    'ok', true, 'invite_id', v_invite, 'on_waves', v_target IS NOT NULL AND v_findable,
    'already_member', false, 'already_invited', false);
END
$$;

REVOKE ALL ON FUNCTION public.waves_invite_family_by_phone(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.waves_invite_family_by_phone(uuid, text) TO authenticated, service_role;

-- The invites waiting on me: addressed to my verified number, for groups that
-- still exist and that I am not already in. No verified number, no list.
CREATE OR REPLACE FUNCTION public.waves_my_family_invites()
RETURNS TABLE(
  id              uuid,
  group_id        uuid,
  group_name      text,
  group_type      text,
  invited_by_name text,
  created_at      timestamptz
)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
  SELECT fi.id, g.id, g.name, g.type::text, p.display_name, fi.created_at
    FROM public.family_invites fi
    JOIN public.groups g ON g.id = fi.group_id AND g.deleted_at IS NULL
    LEFT JOIN public.profiles p ON p.id = fi.invited_by
   WHERE fi.status = 'pending'
     AND substr(fi.phone, 2) = public.waves_verified_phone_digits(public.waves_current_profile_id())
     AND NOT public.is_group_member(fi.group_id)
   ORDER BY fi.created_at DESC
   LIMIT 50;
$$;

REVOKE ALL ON FUNCTION public.waves_my_family_invites() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.waves_my_family_invites() TO authenticated, service_role;

-- Join or decline. Only the holder of the invited number, verified, may
-- answer. Joining inserts (or brings back) their own membership row, so the
-- triggers above and the couple cap judge it like any other join.
CREATE OR REPLACE FUNCTION public.waves_answer_family_invite(p_invite_id uuid, p_accept boolean)
RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_me      uuid := public.waves_current_profile_id();
  v_inv     public.family_invites%ROWTYPE;
  v_digits  text;
  v_row     public.group_members%ROWTYPE;
  v_member  uuid;
BEGIN
  IF v_me IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'NOT_FOUND');
  END IF;

  SELECT * INTO v_inv FROM public.family_invites WHERE id = p_invite_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'NOT_FOUND');
  END IF;

  v_digits := public.waves_verified_phone_digits(v_me);
  IF v_digits IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'PHONE_REQUIRED');
  END IF;
  IF substr(v_inv.phone, 2) <> v_digits THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'NOT_YOURS');
  END IF;
  IF v_inv.status <> 'pending' THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'NOT_PENDING');
  END IF;

  IF NOT coalesce(p_accept, false) THEN
    UPDATE public.family_invites
       SET status = 'declined', answered_by = v_me, decided_at = now()
     WHERE id = v_inv.id;
    RETURN jsonb_build_object('ok', true, 'group_id', v_inv.group_id);
  END IF;

  PERFORM 1 FROM public.groups g WHERE g.id = v_inv.group_id AND g.deleted_at IS NULL;
  IF NOT FOUND THEN
    UPDATE public.family_invites SET status = 'cancelled', decided_at = now() WHERE id = v_inv.id;
    RETURN jsonb_build_object('ok', false, 'reason', 'NOT_FOUND');
  END IF;

  -- Already in (by another door meanwhile): the invite is simply used up.
  IF public.is_group_member(v_inv.group_id) THEN
    SELECT gm.id INTO v_member FROM public.group_members gm
     WHERE gm.group_id = v_inv.group_id AND gm.profile_id = v_me AND gm.left_at IS NULL
     LIMIT 1;
    UPDATE public.family_invites
       SET status = 'accepted', answered_by = v_me, decided_at = now()
     WHERE id = v_inv.id;
    RETURN jsonb_build_object('ok', true, 'group_id', v_inv.group_id, 'member_id', v_member);
  END IF;

  SELECT * INTO v_row
    FROM public.group_members gm
   WHERE gm.group_id = v_inv.group_id AND gm.profile_id = v_me
   ORDER BY (gm.left_at IS NULL AND gm.removed_at IS NULL) DESC, gm.created_at DESC
   LIMIT 1
   FOR UPDATE;

  BEGIN
    IF v_row.id IS NOT NULL AND v_row.left_at IS NULL AND v_row.removed_at IS NULL THEN
      v_member := v_row.id;
    ELSIF v_row.id IS NOT NULL THEN
      -- Removed after this invite was made: the removal stands (an invite
      -- minted before a removal cannot undo it, as with invite links).
      IF v_row.removed_at IS NOT NULL AND v_row.removed_at >= v_inv.created_at THEN
        RETURN jsonb_build_object('ok', false, 'reason', 'REMOVED');
      END IF;
      UPDATE public.group_members
         SET left_at = NULL, removed_at = NULL
       WHERE id = v_row.id
      RETURNING id INTO v_member;
    ELSE
      INSERT INTO public.group_members (group_id, profile_id, role, joined_via)
      VALUES (v_inv.group_id, v_me, 'member', 'invite_link')
      RETURNING id INTO v_member;
    END IF;
  EXCEPTION
    WHEN check_violation THEN
      IF SQLERRM LIKE 'COUPLE_FULL%' THEN
        RETURN jsonb_build_object('ok', false, 'reason', 'COUPLE_FULL');
      END IF;
      RAISE;
    WHEN insufficient_privilege THEN
      IF SQLERRM LIKE 'FAMILY_NEEDS_PHONE%' THEN
        RETURN jsonb_build_object('ok', false, 'reason', 'PHONE_REQUIRED');
      END IF;
      RAISE;
  END;

  UPDATE public.family_invites
     SET status = 'accepted', answered_by = v_me, decided_at = now()
   WHERE id = v_inv.id;

  RETURN jsonb_build_object('ok', true, 'group_id', v_inv.group_id, 'member_id', v_member);
END
$$;

REVOKE ALL ON FUNCTION public.waves_answer_family_invite(uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.waves_answer_family_invite(uuid, boolean) TO authenticated, service_role;

-- The numbers this group is waiting on, for its members.
CREATE OR REPLACE FUNCTION public.waves_group_family_invites(p_group_id uuid)
RETURNS TABLE(
  id              uuid,
  phone           text,
  invited_by_name text,
  created_at      timestamptz
)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
  SELECT fi.id, fi.phone, p.display_name, fi.created_at
    FROM public.family_invites fi
    LEFT JOIN public.profiles p ON p.id = fi.invited_by
   WHERE fi.group_id = p_group_id
     AND fi.status = 'pending'
     AND public.is_group_member(p_group_id)
   ORDER BY fi.created_at DESC;
$$;

REVOKE ALL ON FUNCTION public.waves_group_family_invites(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.waves_group_family_invites(uuid) TO authenticated, service_role;

-- Take a waiting invite back. Any live member of the group may.
CREATE OR REPLACE FUNCTION public.waves_cancel_family_invite(p_invite_id uuid)
RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_me  uuid := public.waves_current_profile_id();
  v_inv public.family_invites%ROWTYPE;
BEGIN
  SELECT * INTO v_inv FROM public.family_invites WHERE id = p_invite_id FOR UPDATE;
  IF NOT FOUND OR v_me IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'NOT_FOUND');
  END IF;
  IF NOT public.is_group_member(v_inv.group_id) THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'NOT_A_MEMBER');
  END IF;
  IF v_inv.status <> 'pending' THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'NOT_PENDING');
  END IF;
  UPDATE public.family_invites
     SET status = 'cancelled', answered_by = v_me, decided_at = now()
   WHERE id = v_inv.id;
  RETURN jsonb_build_object('ok', true);
END
$$;

REVOKE ALL ON FUNCTION public.waves_cancel_family_invite(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.waves_cancel_family_invite(uuid) TO authenticated, service_role;

-- ──────────────────────────────────── changing a number waits the same week ──
--
-- 20260928160000 made a number removable only a week after it was confirmed,
-- so a stolen, unlocked phone cannot take the owner's number off in one
-- sitting. Replacing the number in one step did the same thing without the
-- wait. This is that function again, word for word, plus the last block.
CREATE OR REPLACE FUNCTION public.waves_contact_relink_guard()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_new_phone  text := nullif(btrim(coalesce(NEW.phone, '')), '');
  v_new_email  text := nullif(btrim(coalesce(NEW.email, '')), '');
  v_new_pchg   text := nullif(btrim(coalesce(NEW.phone_change, '')), '');
  v_new_echg   text := nullif(btrim(coalesce(NEW.email_change, '')), '');
  v_old_phone  text := nullif(regexp_replace(coalesce(OLD.phone, ''), '[^0-9]', '', 'g'), '');
  v_old_conf   timestamptz := (to_jsonb(OLD) ->> 'phone_confirmed_at')::timestamptz;
  v_open_at    timestamptz;
BEGIN
  IF (v_new_phone IS NOT NULL AND v_new_phone IS DISTINCT FROM nullif(btrim(coalesce(OLD.phone, '')), ''))
     OR (v_new_pchg IS NOT NULL AND v_new_pchg IS DISTINCT FROM nullif(btrim(coalesce(OLD.phone_change, '')), ''))
  THEN
    v_open_at := public.waves_contact_relink_open_at(NEW.id, 'phone');
    IF v_open_at IS NOT NULL THEN
      RAISE EXCEPTION 'CONTACT_RELINK_COOLDOWN: a new phone can be added from %', v_open_at
        USING ERRCODE = 'P0001';
    END IF;
  END IF;

  IF (v_new_email IS NOT NULL AND lower(v_new_email) IS DISTINCT FROM lower(nullif(btrim(coalesce(OLD.email, '')), '')))
     OR (v_new_echg IS NOT NULL AND lower(v_new_echg) IS DISTINCT FROM lower(nullif(btrim(coalesce(OLD.email_change, '')), '')))
  THEN
    v_open_at := public.waves_contact_relink_open_at(NEW.id, 'email');
    IF v_open_at IS NOT NULL
       AND NOT (
         v_new_echg IS NULL
         AND to_regclass('auth.identities') IS NOT NULL
         AND EXISTS (
           SELECT 1 FROM auth.identities i
            WHERE i.user_id = NEW.id
              AND i.provider IN ('google', 'apple')
              AND lower(i.identity_data ->> 'email') = lower(v_new_email)
         )
       )
    THEN
      RAISE EXCEPTION 'CONTACT_RELINK_COOLDOWN: a new email can be added from %', v_open_at
        USING ERRCODE = 'P0001';
    END IF;
  END IF;

  -- A confirmed number being swapped for a different one (`phone-verify`
  -- attach writes `phone`; GoTrue's own change flow writes `phone_change`
  -- first): only once it has been on the account for seven days.
  IF v_old_phone IS NOT NULL
     AND v_old_conf IS NOT NULL
     AND v_old_conf > now() - interval '7 days'
     AND (
       (v_new_phone IS NOT NULL
        AND regexp_replace(v_new_phone, '[^0-9]', '', 'g') <> v_old_phone)
       OR (v_new_pchg IS NOT NULL
           AND v_new_pchg IS DISTINCT FROM nullif(btrim(coalesce(OLD.phone_change, '')), '')
           AND regexp_replace(v_new_pchg, '[^0-9]', '', 'g') <> v_old_phone)
     )
  THEN
    RAISE EXCEPTION 'CONTACT_CHANGE_TOO_SOON: the number can be changed from %',
      v_old_conf + interval '7 days'
      USING ERRCODE = 'P0001';
  END IF;

  RETURN NEW;
END
$$;

REVOKE ALL ON FUNCTION public.waves_contact_relink_guard() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.waves_contact_relink_guard() TO service_role;
