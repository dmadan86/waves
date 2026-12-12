-- Family groups: who each person is to the others, and the kids who are not
-- members at all (TDR A87).
--
-- The owner's request (2026-12-12): in a Family ('home') group people need a
-- relationship (Wife, Son, Mother-in-law ...), and children without a phone
-- must be addable as dependents. Labels only: nothing here touches a share, a
-- balance, a settlement or the expense write path.
--
-- What this file does:
--
--   1. `group_members.relationship`: a nullable label from a fixed set. Set by
--      `waves_set_member_relationship` only: a group admin for anybody, each
--      member for themselves, in a Family group. A direct write (the member's
--      own-row UPDATE policy, the placeholder policy) is refused by a trigger,
--      so the rule lives in SQL once and an old or hostile client cannot route
--      round it.
--   2. `group_dependents`: a child (or other dependent) of a Family group. No
--      account, no phone, no invite, and NOT a `group_members` row: a dependent
--      can never be a payer, a share, a placeholder or a settle-up party, so
--      the verified-members rule (20270408090000) is untouched. Any live member
--      adds one; the member who added it and the group's admins edit or remove
--      it. Soft-deleted, so the pull carries the removal.
--   3. `expense_dependents`: one optional "for" tag per expense, naming one
--      dependent ("School fees · for Aarav"). Its own table rather than a
--      column on `expense_versions`: a tag is not part of the bill, so it does
--      not mint a version, and `waves_apply_expense` (whose signature differs
--      on prod, see the pots drift) is not touched. Clearing a tag sets
--      `dependent_id` to NULL; the row stays so the pull carries the change.
--
-- All three are read through the mirror (the sync pull, as the caller, under
-- `is_group_member` RLS) and written through the offline queue: the sync
-- function calls the RPCs below as the caller, so the authority is checked here.
--
-- Deploy order: this migration, then the `sync` edge function. Older apps
-- ignore the new column and tables.

-- ───────────────────────────────────────────────────── relationship labels ──

ALTER TABLE public.group_members ADD COLUMN relationship text;

ALTER TABLE public.group_members
  ADD CONSTRAINT group_members_relationship_known CHECK (
    relationship IS NULL OR relationship = ANY (ARRAY[
      'wife', 'husband', 'partner', 'son', 'daughter', 'father', 'mother',
      'father_in_law', 'mother_in_law', 'brother', 'sister', 'grandparent', 'other'
    ])
  );

COMMENT ON COLUMN public.group_members.relationship IS
  'Family groups: who this person is to the family (wife, son, mother_in_law ...). A label only; written by waves_set_member_relationship.';

-- A client never writes the column itself: an insert through the placeholder
-- policy records nothing, and a direct update is refused. The definer RPC runs
-- as its owner, so it passes.
CREATE OR REPLACE FUNCTION public.waves_guard_member_relationship()
RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF current_user IN ('anon', 'authenticated') THEN NEW.relationship := NULL; END IF;
    RETURN NEW;
  END IF;
  IF current_user IN ('anon', 'authenticated') AND NEW.relationship IS DISTINCT FROM OLD.relationship THEN
    RAISE EXCEPTION 'FORBIDDEN_COLUMN: relationship is set through waves_set_member_relationship'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN NEW;
END $$;

REVOKE ALL ON FUNCTION public.waves_guard_member_relationship() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.waves_guard_member_relationship() TO service_role;

DROP TRIGGER IF EXISTS zz_group_members_guard_relationship ON public.group_members;
CREATE TRIGGER zz_group_members_guard_relationship BEFORE INSERT OR UPDATE ON public.group_members
  FOR EACH ROW EXECUTE FUNCTION public.waves_guard_member_relationship();

-- The caller's live member id in a live Family group, or a refusal. Shared by
-- every write below.
CREATE OR REPLACE FUNCTION public.waves_family_actor(p_group_id uuid) RETURNS uuid
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_me uuid;
BEGIN
  v_me := public.waves_my_member_id(p_group_id);
  IF v_me IS NULL OR public.waves_current_profile_id() IS NULL THEN
    RAISE EXCEPTION 'NOT_A_MEMBER: you are not in this group' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.groups g
     WHERE g.id = p_group_id AND g.deleted_at IS NULL AND g.type::text = 'home'
  ) THEN
    RAISE EXCEPTION 'NOT_FAMILY: only a Family group has relationships and dependents'
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN v_me;
END
$$;

REVOKE ALL ON FUNCTION public.waves_family_actor(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.waves_family_actor(uuid) TO service_role;

-- Set (or clear, with NULL) a member's relationship. An admin may label anyone
-- in the group; anybody else only themselves.
CREATE OR REPLACE FUNCTION public.waves_set_member_relationship(
  p_group_id uuid, p_member_id uuid, p_relationship text
) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_me    uuid;
  v_value text := nullif(btrim(coalesce(p_relationship, '')), '');
BEGIN
  v_me := public.waves_family_actor(p_group_id);

  IF v_value IS NOT NULL AND v_value <> ALL (ARRAY[
      'wife', 'husband', 'partner', 'son', 'daughter', 'father', 'mother',
      'father_in_law', 'mother_in_law', 'brother', 'sister', 'grandparent', 'other'
    ]) THEN
    RAISE EXCEPTION 'INVALID_DATA: relationship' USING ERRCODE = 'check_violation';
  END IF;

  PERFORM 1 FROM public.group_members gm
   WHERE gm.id = p_member_id AND gm.group_id = p_group_id
     AND gm.left_at IS NULL AND gm.removed_at IS NULL AND gm.merged_into_member_id IS NULL
   FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'UNKNOWN_MEMBER: not a member of this group' USING ERRCODE = 'check_violation';
  END IF;

  IF p_member_id <> v_me AND NOT public.is_group_admin(p_group_id) THEN
    RAISE EXCEPTION 'NOT_ALLOWED: only an admin can set somebody else''s relationship'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  UPDATE public.group_members
     SET relationship = v_value, updated_at = now()
   WHERE id = p_member_id AND relationship IS DISTINCT FROM v_value;
END
$$;

REVOKE ALL ON FUNCTION public.waves_set_member_relationship(uuid, uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.waves_set_member_relationship(uuid, uuid, text) TO authenticated, service_role;

-- ────────────────────────────────────────────────────────────── dependents ──

CREATE TABLE public.group_dependents (
  id           uuid        NOT NULL DEFAULT gen_random_uuid(),
  group_id     uuid        NOT NULL,
  name         text        NOT NULL,
  relationship text        NOT NULL DEFAULT 'other',
  birth_year   integer,
  created_by   uuid,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now(),
  deleted_at   timestamptz,
  updated_seq  bigint      NOT NULL DEFAULT 0,
  CONSTRAINT group_dependents_pkey PRIMARY KEY (id),
  CONSTRAINT group_dependents_group_id_fkey FOREIGN KEY (group_id)
    REFERENCES public.groups(id) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT group_dependents_created_by_fkey FOREIGN KEY (created_by)
    REFERENCES public.group_members(id) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT group_dependents_name_length CHECK (length(btrim(name)) BETWEEN 1 AND 60),
  CONSTRAINT group_dependents_relationship_known
    CHECK (relationship = ANY (ARRAY['son', 'daughter', 'other'])),
  CONSTRAINT group_dependents_birth_year_range
    CHECK (birth_year IS NULL OR birth_year BETWEEN 1900 AND 2200)
);

COMMENT ON TABLE public.group_dependents IS
  'A child or other dependent of a Family group: no account, never a member, never owes or is owed. Labels and "for" tags only.';

CREATE INDEX group_dependents_group_id_updated_seq_idx ON public.group_dependents (group_id, updated_seq);
CREATE INDEX group_dependents_created_by_idx ON public.group_dependents (created_by);

CREATE TRIGGER group_dependents_stamp_seq BEFORE INSERT OR UPDATE ON public.group_dependents
  FOR EACH ROW EXECUTE FUNCTION public.waves_stamp_seq();

ALTER TABLE public.group_dependents ENABLE ROW LEVEL SECURITY;
CREATE POLICY group_dependents_select ON public.group_dependents
  FOR SELECT TO authenticated USING (public.is_group_member(group_id));

REVOKE ALL ON TABLE public.group_dependents FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.group_dependents TO authenticated;
GRANT ALL ON TABLE public.group_dependents TO service_role;

-- An assistant on a view-only connection writes nothing, here as everywhere.
CREATE TRIGGER zz_agent_read_only_guard BEFORE INSERT OR UPDATE OR DELETE OR TRUNCATE ON public.group_dependents
  FOR EACH STATEMENT EXECUTE FUNCTION public.waves_agent_read_only_guard();

-- Add or edit a dependent, by the id the phone chose (so an expense tagged in
-- the same breath, offline, already names it). Any live member of a Family
-- adds; the member who added it and the admins edit. Editing a removed one
-- brings it back, under the same rule.
CREATE OR REPLACE FUNCTION public.waves_group_dependent_set(
  p_group_id uuid, p_id uuid, p_name text, p_relationship text, p_birth_year integer
) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_me   uuid;
  v_name text := regexp_replace(btrim(coalesce(p_name, '')), '\s+', ' ', 'g');
  v_rel  text := coalesce(nullif(btrim(coalesce(p_relationship, '')), ''), 'other');
  v_row  public.group_dependents%ROWTYPE;
  v_live integer;
BEGIN
  v_me := public.waves_family_actor(p_group_id);

  IF p_id IS NULL THEN
    RAISE EXCEPTION 'INVALID_DATA: id' USING ERRCODE = 'check_violation';
  END IF;
  IF v_name = '' OR length(v_name) > 60 THEN
    RAISE EXCEPTION 'INVALID_DATA: name' USING ERRCODE = 'check_violation';
  END IF;
  IF v_rel <> ALL (ARRAY['son', 'daughter', 'other']) THEN
    RAISE EXCEPTION 'INVALID_DATA: relationship' USING ERRCODE = 'check_violation';
  END IF;
  IF p_birth_year IS NOT NULL
     AND (p_birth_year < 1900 OR p_birth_year > extract(year FROM now())::integer + 1) THEN
    RAISE EXCEPTION 'INVALID_DATA: birth_year' USING ERRCODE = 'check_violation';
  END IF;

  SELECT * INTO v_row FROM public.group_dependents WHERE id = p_id FOR UPDATE;
  IF FOUND THEN
    IF v_row.group_id <> p_group_id THEN
      RAISE EXCEPTION 'NOT_ALLOWED: that dependent belongs to another group'
        USING ERRCODE = 'insufficient_privilege';
    END IF;
    IF v_row.created_by IS DISTINCT FROM v_me AND NOT public.is_group_admin(p_group_id) THEN
      RAISE EXCEPTION 'NOT_ALLOWED: only an admin or whoever added them can change this'
        USING ERRCODE = 'insufficient_privilege';
    END IF;
    UPDATE public.group_dependents
       SET name = v_name, relationship = v_rel, birth_year = p_birth_year,
           deleted_at = NULL, updated_at = now()
     WHERE id = p_id;
    RETURN;
  END IF;

  -- A family, not a school register: a bound so one member cannot fill the
  -- table. Taken under a lock on the group so two adds cannot both pass.
  PERFORM 1 FROM public.groups WHERE id = p_group_id FOR NO KEY UPDATE;
  SELECT count(*) INTO v_live FROM public.group_dependents
   WHERE group_id = p_group_id AND deleted_at IS NULL;
  IF v_live >= 30 THEN
    RAISE EXCEPTION 'TOO_MANY_DEPENDENTS: a family keeps at most 30' USING ERRCODE = 'check_violation';
  END IF;

  INSERT INTO public.group_dependents (id, group_id, name, relationship, birth_year, created_by)
  VALUES (p_id, p_group_id, v_name, v_rel, p_birth_year, v_me);
END
$$;

REVOKE ALL ON FUNCTION public.waves_group_dependent_set(uuid, uuid, text, text, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.waves_group_dependent_set(uuid, uuid, text, text, integer) TO authenticated, service_role;

-- Remove a dependent (a tombstone; tags on past expenses stay, and simply stop
-- being shown). The member who added it and the admins may. Removing one that
-- is already gone is a no-op, so a replayed queue is harmless.
CREATE OR REPLACE FUNCTION public.waves_group_dependent_remove(p_group_id uuid, p_id uuid) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_me  uuid;
  v_row public.group_dependents%ROWTYPE;
BEGIN
  v_me := public.waves_family_actor(p_group_id);
  SELECT * INTO v_row FROM public.group_dependents
   WHERE id = p_id AND group_id = p_group_id FOR UPDATE;
  IF NOT FOUND OR v_row.deleted_at IS NOT NULL THEN
    RETURN;
  END IF;
  IF v_row.created_by IS DISTINCT FROM v_me AND NOT public.is_group_admin(p_group_id) THEN
    RAISE EXCEPTION 'NOT_ALLOWED: only an admin or whoever added them can remove them'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  UPDATE public.group_dependents SET deleted_at = now(), updated_at = now() WHERE id = p_id;
END
$$;

REVOKE ALL ON FUNCTION public.waves_group_dependent_remove(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.waves_group_dependent_remove(uuid, uuid) TO authenticated, service_role;

-- ───────────────────────────────────────────────── "for" tag on an expense ──

CREATE TABLE public.expense_dependents (
  id           uuid        NOT NULL DEFAULT gen_random_uuid(),
  expense_id   uuid        NOT NULL,
  group_id     uuid        NOT NULL,
  dependent_id uuid,
  set_by       uuid,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now(),
  updated_seq  bigint      NOT NULL DEFAULT 0,
  CONSTRAINT expense_dependents_pkey PRIMARY KEY (id),
  CONSTRAINT expense_dependents_expense_id_fkey FOREIGN KEY (expense_id)
    REFERENCES public.expenses(id) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT expense_dependents_group_id_fkey FOREIGN KEY (group_id)
    REFERENCES public.groups(id) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT expense_dependents_dependent_id_fkey FOREIGN KEY (dependent_id)
    REFERENCES public.group_dependents(id) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT expense_dependents_set_by_fkey FOREIGN KEY (set_by)
    REFERENCES public.group_members(id) ON DELETE SET NULL ON UPDATE CASCADE
);

COMMENT ON TABLE public.expense_dependents IS
  'Which dependent a Family expense was for (one per expense; dependent_id NULL = cleared). A label: never read by shares or balances.';

CREATE UNIQUE INDEX expense_dependents_expense_id_key ON public.expense_dependents (expense_id);
CREATE INDEX expense_dependents_group_id_updated_seq_idx ON public.expense_dependents (group_id, updated_seq);
CREATE INDEX expense_dependents_dependent_id_idx ON public.expense_dependents (dependent_id);
CREATE INDEX expense_dependents_set_by_idx ON public.expense_dependents (set_by);

CREATE TRIGGER expense_dependents_stamp_seq BEFORE INSERT OR UPDATE ON public.expense_dependents
  FOR EACH ROW EXECUTE FUNCTION public.waves_stamp_seq();

ALTER TABLE public.expense_dependents ENABLE ROW LEVEL SECURITY;
CREATE POLICY expense_dependents_select ON public.expense_dependents
  FOR SELECT TO authenticated USING (public.is_group_member(group_id));

REVOKE ALL ON TABLE public.expense_dependents FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.expense_dependents TO authenticated;
GRANT ALL ON TABLE public.expense_dependents TO service_role;

CREATE TRIGGER zz_agent_read_only_guard BEFORE INSERT OR UPDATE OR DELETE OR TRUNCATE ON public.expense_dependents
  FOR EACH STATEMENT EXECUTE FUNCTION public.waves_agent_read_only_guard();

-- Mark an expense as "for" one dependent, or clear it (NULL). Any live member
-- of the Family may, the same people who may edit the expense. The expense
-- must be this group's and not deleted; the dependent this group's and live.
CREATE OR REPLACE FUNCTION public.waves_expense_dependent_set(
  p_group_id uuid, p_expense_id uuid, p_dependent_id uuid
) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_me uuid;
BEGIN
  v_me := public.waves_family_actor(p_group_id);

  PERFORM 1 FROM public.expenses e
   WHERE e.id = p_expense_id AND e.group_id = p_group_id AND e.deleted_at IS NULL;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'UNKNOWN_EXPENSE: no such expense in this group' USING ERRCODE = 'check_violation';
  END IF;

  IF p_dependent_id IS NOT NULL THEN
    PERFORM 1 FROM public.group_dependents d
     WHERE d.id = p_dependent_id AND d.group_id = p_group_id AND d.deleted_at IS NULL;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'UNKNOWN_DEPENDENT: no such dependent in this group' USING ERRCODE = 'check_violation';
    END IF;
  END IF;

  INSERT INTO public.expense_dependents (expense_id, group_id, dependent_id, set_by)
  VALUES (p_expense_id, p_group_id, p_dependent_id, v_me)
  ON CONFLICT (expense_id) DO UPDATE
    SET dependent_id = EXCLUDED.dependent_id, set_by = EXCLUDED.set_by, updated_at = now()
    WHERE public.expense_dependents.dependent_id IS DISTINCT FROM EXCLUDED.dependent_id;
END
$$;

REVOKE ALL ON FUNCTION public.waves_expense_dependent_set(uuid, uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.waves_expense_dependent_set(uuid, uuid, uuid) TO authenticated, service_role;
