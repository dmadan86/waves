-- Group Photos (TDR A88): the dormant trip album comes back as the group's
-- Photos tab. Plan and decisions: docs/group-photos.md.
--
-- The album was removed from the app on 2026-08-24 and its table left dormant
-- (docs/trip-album.md). The owner's decisions of 2026-12-17 bring it back:
--
--   * one grid of every photo in a group: free group photos (this table) and
--     bill photos (expense_attachments / legacy receipts, unioned on the phone);
--   * a photo can sit on SEVERAL bills of its group, so the single nullable
--     `trip_photos.expense_id` becomes a link table, `trip_photo_links`. A link
--     made from the Photos tab and one made from the bill ("Choose from group
--     photos") are the same row: no bytes are copied, no storage is charged;
--   * anyone in the group adds, links and unlinks; only the uploader or a group
--     admin edits the caption, replaces or deletes;
--   * images and PDF documents (a bill as a PDF), no video;
--   * every group type except company groups (they have their own Files);
--   * storage stays per person (waves_storage_reserve/record, counted against
--     the uploader); the free cap goes from 10 MB to 25 MB, and paid accounts
--     get a 500 MB ceiling instead of none.
--
-- What this file does:
--
--   1. trip_photos: a `content_type` column (image or PDF), the existing
--      expense links moved into `trip_photo_links`, then `expense_id` dropped
--      (one place for a link, not two that can disagree). Its read policy is
--      re-made for `authenticated` only and anon's table grant is revoked by
--      name (REVOKE FROM PUBLIC does not reach anon on Supabase).
--   2. trip_photo_links: (photo, expense) pairs, seq-stamped, soft-deleted so
--      an unlink reaches every device through the pull.
--   3. Definer RPCs, actor from the session, company groups refused:
--        waves_add_trip_photo           (re-made: + content type, path must sit
--                                        under the group, links if given a bill)
--        waves_set_trip_photo_caption   (uploader or admin)
--        waves_link_trip_photo          (any member)
--        waves_unlink_trip_photo        (any member)
--        waves_replace_trip_photo_image (uploader or admin)
--        waves_remove_trip_photo        (TIGHTENED: was any member, now the
--                                        uploader or an admin; tombstones links)
--   4. app_config.free_storage_cap_bytes: 10 MB -> 25 MB (26214400), and the
--      fallback inside waves_free_storage_cap() to match.
--   5. Paid is no longer unlimited: app_config.paid_storage_cap_mb = 500
--      (500 MB), enforced over every byte a person stores outside company
--      groups by waves_storage_reserve / waves_storage_record (see the end).
--
-- Nothing here moves money: no share, balance, settlement or expense version
-- is read or written beyond checking that a bill belongs to the group.
--
-- Deploy order: this migration, then the `sync` and `r2-sign` edge functions,
-- then any app that shows the Photos tab. No installed app reads these rows
-- today (the album UI was removed), so the migration alone breaks nothing.

-- ──────────────────────────────────────────────────────── trip_photos ──

ALTER TABLE public.trip_photos
  ADD COLUMN content_type text NOT NULL DEFAULT 'image/webp';

ALTER TABLE public.trip_photos
  ADD CONSTRAINT trip_photos_content_type_known CHECK (
    content_type = ANY (ARRAY[
      'image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif', 'application/pdf'
    ])
  );

COMMENT ON COLUMN public.trip_photos.content_type IS
  'What the stored object is: an image type, or application/pdf for a document. The phone shows a PDF as a page icon, never as an image.';

-- ─────────────────────────────────────────────────── trip_photo_links ──

CREATE TABLE public.trip_photo_links (
  id          uuid        NOT NULL DEFAULT gen_random_uuid(),
  photo_id    uuid        NOT NULL,
  expense_id  uuid        NOT NULL,
  group_id    uuid        NOT NULL,
  created_by  uuid,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  updated_seq bigint      NOT NULL DEFAULT 0,
  deleted_at  timestamptz,
  CONSTRAINT trip_photo_links_pkey PRIMARY KEY (id),
  CONSTRAINT trip_photo_links_photo_id_fkey FOREIGN KEY (photo_id)
    REFERENCES public.trip_photos(id) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT trip_photo_links_expense_id_fkey FOREIGN KEY (expense_id)
    REFERENCES public.expenses(id) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT trip_photo_links_group_id_fkey FOREIGN KEY (group_id)
    REFERENCES public.groups(id) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT trip_photo_links_created_by_fkey FOREIGN KEY (created_by)
    REFERENCES public.group_members(id) ON DELETE SET NULL ON UPDATE CASCADE
);

COMMENT ON TABLE public.trip_photo_links IS
  'A group photo shown on a bill of the same group. Many bills per photo. deleted_at = unlinked; the photo itself stays. Never read by shares or balances.';

CREATE UNIQUE INDEX trip_photo_links_photo_id_expense_id_key
  ON public.trip_photo_links (photo_id, expense_id);
CREATE INDEX trip_photo_links_group_id_updated_seq_idx
  ON public.trip_photo_links (group_id, updated_seq);
CREATE INDEX trip_photo_links_expense_id_idx ON public.trip_photo_links (expense_id);
CREATE INDEX trip_photo_links_created_by_idx ON public.trip_photo_links (created_by);

CREATE TRIGGER trip_photo_links_stamp_seq BEFORE INSERT OR UPDATE ON public.trip_photo_links
  FOR EACH ROW EXECUTE FUNCTION public.waves_stamp_seq();

ALTER TABLE public.trip_photo_links ENABLE ROW LEVEL SECURITY;
CREATE POLICY trip_photo_links_select ON public.trip_photo_links
  FOR SELECT TO authenticated USING (public.is_group_member(group_id));

REVOKE ALL ON TABLE public.trip_photo_links FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.trip_photo_links TO authenticated;
GRANT ALL ON TABLE public.trip_photo_links TO service_role;

-- An assistant on a view-only connection writes nothing, here as everywhere.
CREATE TRIGGER zz_agent_read_only_guard BEFORE INSERT OR UPDATE OR DELETE OR TRUNCATE ON public.trip_photo_links
  FOR EACH STATEMENT EXECUTE FUNCTION public.waves_agent_read_only_guard();

-- Carry every existing single link over, then drop the column. Only a link to a
-- bill of the photo's own group is kept (the old RPC enforced that, a direct
-- service-role write might not have). A removed photo's link is born removed.
INSERT INTO public.trip_photo_links (photo_id, expense_id, group_id, created_by, created_at, deleted_at)
SELECT p.id, p.expense_id, p.group_id, p.created_by, p.created_at, p.deleted_at
  FROM public.trip_photos p
  JOIN public.expenses e ON e.id = p.expense_id AND e.group_id = p.group_id
 WHERE p.expense_id IS NOT NULL
ON CONFLICT (photo_id, expense_id) DO NOTHING;

-- The old 6-argument add wrote expense_id; it goes first so the column can.
DROP FUNCTION IF EXISTS public.waves_add_trip_photo(uuid, text, uuid, uuid, date, text);

DROP INDEX IF EXISTS public.trip_photos_expense_idx;
ALTER TABLE public.trip_photos DROP CONSTRAINT IF EXISTS trip_photos_expense_id_fkey;
ALTER TABLE public.trip_photos DROP COLUMN expense_id;

-- Re-make the read policy for signed-in members only (it named anon too), and
-- close anon's table grant by name.
DROP POLICY IF EXISTS trip_photos_select ON public.trip_photos;
CREATE POLICY trip_photos_select ON public.trip_photos
  FOR SELECT TO authenticated USING (public.is_group_member(group_id));
REVOKE ALL ON TABLE public.trip_photos FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.trip_photos TO authenticated;
GRANT ALL ON TABLE public.trip_photos TO service_role;

-- ─────────────────────────────────────────────────────────── helpers ──

-- The caller's live member id in a live, non-company group, or a refusal.
-- Shared by every write below.
CREATE OR REPLACE FUNCTION public.waves_group_photo_actor(p_group_id uuid) RETURNS uuid
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_me uuid;
BEGIN
  IF public.waves_current_profile_id() IS NULL OR NOT public.is_group_member(p_group_id) THEN
    RAISE EXCEPTION 'NOT_A_MEMBER: you are not in that group' USING ERRCODE = 'insufficient_privilege';
  END IF;
  v_me := public.waves_my_member_id(p_group_id);
  IF v_me IS NULL THEN
    RAISE EXCEPTION 'NOT_A_MEMBER: you are not in that group' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.groups g
     WHERE g.id = p_group_id AND g.deleted_at IS NULL AND g.type::text <> 'company'
  ) THEN
    RAISE EXCEPTION 'COMPANY_GROUP: a company keeps its pictures in Files'
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN v_me;
END
$$;

REVOKE ALL ON FUNCTION public.waves_group_photo_actor(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.waves_group_photo_actor(uuid) TO service_role;

-- The content types a group photo may be: the same images r2-sign takes, plus PDF.
CREATE OR REPLACE FUNCTION public.waves_trip_photo_type(p_content_type text) RETURNS text
    LANGUAGE plpgsql IMMUTABLE
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_type text := lower(btrim(coalesce(p_content_type, 'image/webp')));
BEGIN
  IF v_type <> ALL (ARRAY[
      'image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif', 'application/pdf'
    ]) THEN
    RAISE EXCEPTION 'BAD_CONTENT_TYPE: only images and PDF documents' USING ERRCODE = 'check_violation';
  END IF;
  RETURN v_type;
END
$$;

REVOKE ALL ON FUNCTION public.waves_trip_photo_type(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.waves_trip_photo_type(text) TO service_role;

-- A stored object of this group: `<groupId>/<name>`, the shape r2-sign
-- authorises on. Anything else would point a row at bytes the group's members
-- cannot read.
CREATE OR REPLACE FUNCTION public.waves_trip_photo_path(p_group_id uuid, p_path text) RETURNS text
    LANGUAGE plpgsql IMMUTABLE
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_path text := btrim(coalesce(p_path, ''));
BEGIN
  IF v_path = '' THEN
    RAISE EXCEPTION 'INVALID_PATH: a photo needs a stored image' USING ERRCODE = 'check_violation';
  END IF;
  IF left(v_path, length(p_group_id::text) + 1) <> p_group_id::text || '/'
     OR length(v_path) > 512
     OR v_path ~ '(^|/)\.{1,2}(/|$)' OR v_path ~ '//' THEN
    RAISE EXCEPTION 'INVALID_PATH: a photo is stored under its own group' USING ERRCODE = 'check_violation';
  END IF;
  RETURN v_path;
END
$$;

REVOKE ALL ON FUNCTION public.waves_trip_photo_path(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.waves_trip_photo_path(uuid, text) TO service_role;

-- A live bill of this group, or a refusal.
CREATE OR REPLACE FUNCTION public.waves_trip_photo_expense(p_group_id uuid, p_expense_id uuid) RETURNS void
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
BEGIN
  IF p_expense_id IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.expenses e
     WHERE e.id = p_expense_id AND e.group_id = p_group_id AND e.deleted_at IS NULL
  ) THEN
    RAISE EXCEPTION 'UNKNOWN_EXPENSE: that expense is not in this group'
      USING ERRCODE = 'foreign_key_violation';
  END IF;
END
$$;

REVOKE ALL ON FUNCTION public.waves_trip_photo_expense(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.waves_trip_photo_expense(uuid, uuid) TO service_role;

-- Link (or re-link) a photo to a bill. Inner step shared by add and link; the
-- caller has already checked the actor, the photo and the bill.
CREATE OR REPLACE FUNCTION public.waves_trip_photo_link_row(
  p_group_id uuid, p_photo_id uuid, p_expense_id uuid, p_me uuid
) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_live integer;
BEGIN
  -- A photo on every bill of a long trip is still a handful; this stops a
  -- script from making one row per expense times photos.
  SELECT count(*) INTO v_live FROM public.trip_photo_links
   WHERE photo_id = p_photo_id AND deleted_at IS NULL AND expense_id <> p_expense_id;
  IF v_live >= 50 THEN
    RAISE EXCEPTION 'TOO_MANY_LINKS: a photo can be on at most 50 bills' USING ERRCODE = 'check_violation';
  END IF;

  INSERT INTO public.trip_photo_links (photo_id, expense_id, group_id, created_by)
  VALUES (p_photo_id, p_expense_id, p_group_id, p_me)
  ON CONFLICT (photo_id, expense_id) DO UPDATE
    SET deleted_at = NULL, created_by = EXCLUDED.created_by, updated_at = now()
    WHERE public.trip_photo_links.deleted_at IS NOT NULL;
END
$$;

REVOKE ALL ON FUNCTION public.waves_trip_photo_link_row(uuid, uuid, uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.waves_trip_photo_link_row(uuid, uuid, uuid, uuid) TO service_role;

-- The live photo for an action that takes the uploader or an admin, locked, or
-- a refusal. Returns the row so the caller has the group and path.
CREATE OR REPLACE FUNCTION public.waves_trip_photo_owned(p_photo_id uuid) RETURNS public.trip_photos
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_row public.trip_photos%ROWTYPE;
  v_me  uuid;
BEGIN
  SELECT * INTO v_row FROM public.trip_photos WHERE id = p_photo_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'UNKNOWN_PHOTO: no such photo' USING ERRCODE = 'no_data_found';
  END IF;
  v_me := public.waves_group_photo_actor(v_row.group_id);
  IF v_row.created_by IS DISTINCT FROM v_me AND NOT public.is_group_admin(v_row.group_id) THEN
    RAISE EXCEPTION 'NOT_ALLOWED: only whoever added it or a group admin can change this'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN v_row;
END
$$;

REVOKE ALL ON FUNCTION public.waves_trip_photo_owned(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.waves_trip_photo_owned(uuid) TO service_role;

-- ─────────────────────────────────────────────────────────────── RPCs ──

-- Add a photo (or a PDF) whose bytes are already in R2 under `<groupId>/…`,
-- by the id the phone chose. Any live member. Optionally lands already linked
-- to one bill (the "add to this bill" path). Replaying the same id returns it.
CREATE FUNCTION public.waves_add_trip_photo(
  p_group_id uuid,
  p_storage_path text,
  p_photo_id uuid DEFAULT NULL::uuid,
  p_expense_id uuid DEFAULT NULL::uuid,
  p_day date DEFAULT NULL::date,
  p_caption text DEFAULT NULL::text,
  p_content_type text DEFAULT 'image/webp'::text
) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_me      uuid;
  v_id      uuid;
  v_group   uuid;
  v_path    text;
  v_type    text;
  v_caption text := nullif(btrim(coalesce(p_caption, '')), '');
  v_live    integer;
BEGIN
  v_me := public.waves_group_photo_actor(p_group_id);
  v_path := public.waves_trip_photo_path(p_group_id, p_storage_path);
  v_type := public.waves_trip_photo_type(p_content_type);
  IF v_caption IS NOT NULL AND char_length(v_caption) > 500 THEN
    RAISE EXCEPTION 'INVALID_DATA: caption' USING ERRCODE = 'check_violation';
  END IF;

  -- Replaying a create must return the same row, not a second one (ADR-005).
  IF p_photo_id IS NOT NULL THEN
    SELECT id, group_id INTO v_id, v_group FROM public.trip_photos WHERE id = p_photo_id;
    IF v_id IS NOT NULL THEN
      IF v_group <> p_group_id THEN
        RAISE EXCEPTION 'NOT_ALLOWED: that photo belongs to another group'
          USING ERRCODE = 'insufficient_privilege';
      END IF;
      RETURN v_id;
    END IF;
  END IF;

  IF p_expense_id IS NOT NULL THEN
    PERFORM public.waves_trip_photo_expense(p_group_id, p_expense_id);
  END IF;

  -- Bytes are bounded by the storage cap; rows are bounded here, under a lock
  -- on the group so two adds cannot both pass the count.
  PERFORM 1 FROM public.groups WHERE id = p_group_id FOR NO KEY UPDATE;
  SELECT count(*) INTO v_live FROM public.trip_photos
   WHERE group_id = p_group_id AND deleted_at IS NULL;
  IF v_live >= 5000 THEN
    RAISE EXCEPTION 'TOO_MANY_PHOTOS: a group keeps at most 5000 photos' USING ERRCODE = 'check_violation';
  END IF;

  INSERT INTO public.trip_photos (id, group_id, day, storage_path, caption, content_type, created_by)
  VALUES (COALESCE(p_photo_id, gen_random_uuid()), p_group_id, p_day, v_path, v_caption, v_type, v_me)
  RETURNING id INTO v_id;

  IF p_expense_id IS NOT NULL THEN
    PERFORM public.waves_trip_photo_link_row(p_group_id, v_id, p_expense_id, v_me);
  END IF;

  RETURN v_id;
END
$$;

REVOKE ALL ON FUNCTION public.waves_add_trip_photo(uuid, text, uuid, uuid, date, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.waves_add_trip_photo(uuid, text, uuid, uuid, date, text, text) TO authenticated, service_role;

-- Set or clear (NULL / blank) a photo's caption. The uploader or an admin.
CREATE OR REPLACE FUNCTION public.waves_set_trip_photo_caption(p_photo_id uuid, p_caption text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_row     public.trip_photos%ROWTYPE;
  v_caption text := nullif(btrim(coalesce(p_caption, '')), '');
BEGIN
  v_row := public.waves_trip_photo_owned(p_photo_id);
  IF v_row.deleted_at IS NOT NULL THEN
    RAISE EXCEPTION 'UNKNOWN_PHOTO: that photo was deleted' USING ERRCODE = 'no_data_found';
  END IF;
  IF v_caption IS NOT NULL AND char_length(v_caption) > 500 THEN
    RAISE EXCEPTION 'INVALID_DATA: caption' USING ERRCODE = 'check_violation';
  END IF;
  UPDATE public.trip_photos SET caption = v_caption, updated_at = now()
   WHERE id = p_photo_id AND caption IS DISTINCT FROM v_caption;
END
$$;

REVOKE ALL ON FUNCTION public.waves_set_trip_photo_caption(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.waves_set_trip_photo_caption(uuid, text) TO authenticated, service_role;

-- Show a photo on a bill of the same group. Any live member; linking twice is
-- a no-op, linking after an unlink brings the same row back.
CREATE OR REPLACE FUNCTION public.waves_link_trip_photo(p_photo_id uuid, p_expense_id uuid) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_group   uuid;
  v_deleted timestamptz;
  v_me      uuid;
BEGIN
  SELECT group_id, deleted_at INTO v_group, v_deleted
    FROM public.trip_photos WHERE id = p_photo_id FOR SHARE;
  IF v_group IS NULL THEN
    RAISE EXCEPTION 'UNKNOWN_PHOTO: no such photo' USING ERRCODE = 'no_data_found';
  END IF;
  v_me := public.waves_group_photo_actor(v_group);
  IF v_deleted IS NOT NULL THEN
    RAISE EXCEPTION 'UNKNOWN_PHOTO: that photo was deleted' USING ERRCODE = 'no_data_found';
  END IF;
  PERFORM public.waves_trip_photo_expense(v_group, p_expense_id);
  PERFORM public.waves_trip_photo_link_row(v_group, p_photo_id, p_expense_id, v_me);
END
$$;

REVOKE ALL ON FUNCTION public.waves_link_trip_photo(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.waves_link_trip_photo(uuid, uuid) TO authenticated, service_role;

-- Take a photo off one bill; the photo stays in the group's Photos. Any live
-- member. Unlinking what is not linked is a no-op, so a replay is harmless.
CREATE OR REPLACE FUNCTION public.waves_unlink_trip_photo(p_photo_id uuid, p_expense_id uuid) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_group uuid;
BEGIN
  SELECT group_id INTO v_group FROM public.trip_photos WHERE id = p_photo_id;
  IF v_group IS NULL THEN
    RETURN; -- Never existed. Unlinking nothing is not an error.
  END IF;
  PERFORM public.waves_group_photo_actor(v_group);
  UPDATE public.trip_photo_links
     SET deleted_at = now(), updated_at = now()
   WHERE photo_id = p_photo_id AND expense_id = p_expense_id AND deleted_at IS NULL;
END
$$;

REVOKE ALL ON FUNCTION public.waves_unlink_trip_photo(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.waves_unlink_trip_photo(uuid, uuid) TO authenticated, service_role;

-- Point a photo at new bytes (a re-shot or a better scan), keeping its id,
-- caption and links. The uploader or an admin. Returns the old path so the
-- phone can delete those bytes through r2-sign (which frees the storage); the
-- orphan sweep is the backstop. Same path again is a no-op.
CREATE OR REPLACE FUNCTION public.waves_replace_trip_photo_image(
  p_photo_id uuid, p_new_path text, p_content_type text DEFAULT 'image/webp'::text
) RETURNS text
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_row  public.trip_photos%ROWTYPE;
  v_path text;
  v_type text;
BEGIN
  v_row := public.waves_trip_photo_owned(p_photo_id);
  IF v_row.deleted_at IS NOT NULL THEN
    RAISE EXCEPTION 'UNKNOWN_PHOTO: that photo was deleted' USING ERRCODE = 'no_data_found';
  END IF;
  v_path := public.waves_trip_photo_path(v_row.group_id, p_new_path);
  v_type := public.waves_trip_photo_type(p_content_type);
  IF v_path = v_row.storage_path AND v_type = v_row.content_type THEN
    RETURN v_row.storage_path;
  END IF;
  UPDATE public.trip_photos
     SET storage_path = v_path, content_type = v_type, updated_at = now()
   WHERE id = p_photo_id;
  RETURN v_row.storage_path;
END
$$;

REVOKE ALL ON FUNCTION public.waves_replace_trip_photo_image(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.waves_replace_trip_photo_image(uuid, text, text) TO authenticated, service_role;

-- Delete a photo everywhere: the Photos tab and every bill it was on. Was any
-- member (20260824140000); now the uploader or a group admin. A soft delete so
-- the tombstone syncs; its links are tombstoned in the same step. Twice is a
-- no-op, and a photo that never existed is not an error (a replayed queue).
CREATE OR REPLACE FUNCTION public.waves_remove_trip_photo(p_photo_id uuid) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_row public.trip_photos%ROWTYPE;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.trip_photos WHERE id = p_photo_id) THEN
    RETURN;
  END IF;
  v_row := public.waves_trip_photo_owned(p_photo_id);
  IF v_row.deleted_at IS NOT NULL THEN
    RETURN; -- Only when still live, so removing twice does not re-stamp the tombstone.
  END IF;
  UPDATE public.trip_photos SET deleted_at = now(), updated_at = now() WHERE id = p_photo_id;
  UPDATE public.trip_photo_links
     SET deleted_at = now(), updated_at = now()
   WHERE photo_id = p_photo_id AND deleted_at IS NULL;
END
$$;

REVOKE ALL ON FUNCTION public.waves_remove_trip_photo(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.waves_remove_trip_photo(uuid) TO authenticated, service_role;

-- ───────────────────────────────────────────────── free storage cap ──

-- 10 MB held about 50 re-encoded photos per person across every group; an
-- album needs more. 25 MB, the owner's call (2026-12-17). Paid members and
-- paid groups still do not count toward it (they have their own ceiling, below).
INSERT INTO public.app_config (key, value, description, updated_at)
VALUES ('free_storage_cap_bytes', 26214400,
        'Total image and document bytes a free account may store in R2 before it must upgrade.', now())
ON CONFLICT (key) DO UPDATE
  SET value = EXCLUDED.value, description = EXCLUDED.description, updated_at = now();

-- Same signature and grants; only the fallback (used if the row is missing) moves.
CREATE OR REPLACE FUNCTION public.waves_free_storage_cap() RETURNS bigint
    LANGUAGE sql STABLE
    SET search_path TO 'public', 'pg_temp'
    AS $$
  SELECT COALESCE(
    (SELECT value FROM public.app_config WHERE key = 'free_storage_cap_bytes'),
    26214400
  )::bigint;
$$;

-- ─────────────────────────────────────────────────── paid storage cap ──

-- Paid was unlimited: a paid uploader's bytes, and anything in a paid group,
-- were never counted, so one paid account could fill R2 without bound. Owner's
-- call (2026-12-17): paid gets a ceiling too, 500 MB, an admin knob like the free
-- one. Two tallies now, per uploader, outside company groups:
--
--   * bytes that count toward the free cap (`counted`, unchanged rule: not a
--     paid uploader, not a paid group) stay under free_storage_cap_bytes;
--   * EVERY byte the uploader owns, counted or not, stays under
--     paid_storage_cap_bytes.
--
-- A free account is still held at 25 MB for its own groups; what it puts in a
-- paid group, and everything a paid account puts anywhere, is held at 500 MB.
-- Company evidence (`company-entry-images`) keeps its own per-company quota
-- (waves_company_storage_write, company_plans.storage_quota_bytes): its branch
-- returns before any of this, exactly as before.
--
-- This is a behaviour change for existing paid accounts: receipts, attachments,
-- proofs, covers and avatars all now count toward 500 MB. Nobody loses a stored
-- byte; an account already over 500 MB keeps everything and is refused only new
-- uploads (a replacement of a committed object is still recorded, as the free
-- cap does).

-- app_config.value is a 32-bit integer (max 2147483647), one byte short of
-- 2 GiB, so this knob is kept in megabytes: paid_storage_cap_mb = 500.
INSERT INTO public.app_config (key, value, description, updated_at)
VALUES ('paid_storage_cap_mb', 500,
        'Megabytes one person may store in R2 when paid or in a paid group (outside company groups). Free accounts are also held to free_storage_cap_bytes.', now())
ON CONFLICT (key) DO NOTHING;

-- The paid ceiling in bytes (500 MB if the row is missing).
CREATE OR REPLACE FUNCTION public.waves_paid_storage_cap() RETURNS bigint
    LANGUAGE sql STABLE
    SET search_path TO 'public', 'pg_temp'
    AS $$
  SELECT COALESCE(
    (SELECT value FROM public.app_config WHERE key = 'paid_storage_cap_mb'),
    500
  )::bigint * 1048576;
$$;

REVOKE ALL ON FUNCTION public.waves_paid_storage_cap() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.waves_paid_storage_cap() TO authenticated, service_role;

-- Every byte one person owns outside company groups, `p_path` excluded so a
-- replacement measures the delta.
CREATE OR REPLACE FUNCTION public.waves_storage_total_owned(
  p_profile_id uuid, p_logical_bucket text, p_path text
) RETURNS bigint
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
  SELECT COALESCE(SUM(bytes), 0)::bigint
    FROM public.storage_objects
   WHERE owner_profile_id = p_profile_id
     AND company_group_id IS NULL
     AND NOT (logical_bucket = p_logical_bucket AND path = p_path);
$$;

REVOKE ALL ON FUNCTION public.waves_storage_total_owned(uuid, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.waves_storage_total_owned(uuid, text, text) TO service_role;

-- Reserve: the body of 20261105090000_company_expenses_2, plus the paid ceiling
-- for everybody and the in-flight bound for paid uploads too.
CREATE OR REPLACE FUNCTION public.waves_storage_reserve(p_profile_id uuid, p_group_id uuid, p_logical_bucket text, p_path text, p_bytes bigint, p_content_type text DEFAULT 'image/webp'::text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_counted       boolean;
  v_used          bigint;
  v_pending_count integer;
BEGIN
  IF p_logical_bucket='company-entry-images' THEN
    PERFORM public.waves_company_storage_write(p_profile_id,p_group_id,p_path,p_bytes,p_content_type,false);
    RETURN;
  END IF;

  IF p_profile_id IS NULL OR p_bytes IS NULL OR p_bytes < 0 THEN
    RAISE EXCEPTION 'STORAGE_BAD_INPUT' USING ERRCODE = 'check_violation';
  END IF;

  -- Serialise every reserve/commit for this owner so the cap check and the write
  -- are one indivisible step.
  PERFORM pg_advisory_xact_lock(hashtextextended(p_profile_id::text, 0));

  v_counted := public.waves_storage_counts(p_profile_id, p_group_id);

  -- Bound abandoned reservations, for every uploader now (a paid one could
  -- otherwise hold any number of presigns). A re-reservation of the same
  -- object is a replacement, not a new pending, so it is excluded.
  SELECT count(*) INTO v_pending_count
    FROM public.storage_objects
   WHERE owner_profile_id = p_profile_id
     AND pending
     AND company_group_id IS NULL
     AND NOT (logical_bucket = p_logical_bucket AND path = p_path);
  IF v_pending_count >= 8 THEN
    RAISE EXCEPTION 'STORAGE_TOO_MANY_PENDING'
      USING ERRCODE = 'check_violation',
            HINT = 'Too many uploads in flight; finish or wait a moment.';
  END IF;

  IF v_counted THEN
    SELECT COALESCE(SUM(bytes), 0) INTO v_used
      FROM public.storage_objects
     WHERE owner_profile_id = p_profile_id
       AND counted
       AND NOT (logical_bucket = p_logical_bucket AND path = p_path);

    IF v_used + p_bytes > public.waves_free_storage_cap() THEN
      RAISE EXCEPTION 'STORAGE_CAP'
        USING ERRCODE = 'check_violation',
              HINT = 'You have reached your free storage limit; upgrade to add more.';
    END IF;
  END IF;

  -- The ceiling over everything this person stores, paid or not.
  IF public.waves_storage_total_owned(p_profile_id, p_logical_bucket, p_path) + p_bytes
     > public.waves_paid_storage_cap() THEN
    RAISE EXCEPTION 'STORAGE_CAP_PAID: storage limit reached'
      USING ERRCODE = 'check_violation',
            HINT = 'You have reached your storage limit; free up space to add more.';
  END IF;

  INSERT INTO public.storage_objects
    (logical_bucket, path, owner_profile_id, group_id, bytes, content_type, counted, pending)
  VALUES
    (p_logical_bucket, p_path, p_profile_id, p_group_id, p_bytes, p_content_type, v_counted, true)
  ON CONFLICT (logical_bucket, path) DO UPDATE
    SET owner_profile_id = excluded.owner_profile_id,
        group_id         = excluded.group_id,
        bytes            = excluded.bytes,
        content_type     = excluded.content_type,
        counted          = excluded.counted,
        pending          = true,
        updated_at       = now()
    -- Only ever refresh an existing reservation; a committed object at this
    -- path (a replacement) is left as it is (see 20261105090000).
    WHERE storage_objects.pending;
END
$$;

REVOKE ALL ON FUNCTION public.waves_storage_reserve(uuid,uuid,text,text,bigint,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.waves_storage_reserve(uuid,uuid,text,text,bigint,text) TO service_role;

-- Record: the body of 20261105090000_company_expenses_2, plus the paid ceiling
-- for a brand-new object (a replacement of a committed one is recorded
-- honestly even over a ceiling, as before).
CREATE OR REPLACE FUNCTION public.waves_storage_record(
  p_profile_id uuid,
  p_group_id uuid,
  p_logical_bucket text,
  p_path text,
  p_bytes bigint,
  p_content_type text DEFAULT 'image/webp'::text
) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_counted     boolean;
  v_used        bigint;
  v_replacement boolean;
BEGIN
  IF p_logical_bucket='company-entry-images' THEN
    PERFORM public.waves_company_storage_write(p_profile_id,p_group_id,p_path,p_bytes,p_content_type,true);
    RETURN;
  END IF;

  IF p_profile_id IS NULL OR p_bytes IS NULL OR p_bytes < 0 THEN
    RAISE EXCEPTION 'STORAGE_BAD_INPUT' USING ERRCODE = 'check_violation';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended(p_profile_id::text, 0));

  v_counted := public.waves_storage_counts(p_profile_id, p_group_id);
  v_replacement := EXISTS (
    SELECT 1 FROM public.storage_objects
     WHERE logical_bucket = p_logical_bucket AND path = p_path AND NOT pending
  );

  IF v_counted AND NOT v_replacement THEN
    SELECT COALESCE(SUM(bytes), 0) INTO v_used
      FROM public.storage_objects
     WHERE owner_profile_id = p_profile_id
       AND counted
       AND NOT (logical_bucket = p_logical_bucket AND path = p_path);
    IF v_used + p_bytes > public.waves_free_storage_cap() THEN
      RAISE EXCEPTION 'STORAGE_CAP'
        USING ERRCODE = 'check_violation',
              HINT = 'You have reached your free storage limit; upgrade to add more.';
    END IF;
  END IF;

  IF NOT v_replacement
     AND public.waves_storage_total_owned(p_profile_id, p_logical_bucket, p_path) + p_bytes
         > public.waves_paid_storage_cap() THEN
    RAISE EXCEPTION 'STORAGE_CAP_PAID: storage limit reached'
      USING ERRCODE = 'check_violation',
            HINT = 'You have reached your storage limit; free up space to add more.';
  END IF;

  INSERT INTO public.storage_objects
    (logical_bucket, path, owner_profile_id, group_id, bytes, content_type, counted, pending)
  VALUES
    (p_logical_bucket, p_path, p_profile_id, p_group_id, p_bytes, p_content_type, v_counted, false)
  ON CONFLICT (logical_bucket, path) DO UPDATE
    SET owner_profile_id = CASE
                             WHEN storage_objects.pending THEN excluded.owner_profile_id
                             ELSE storage_objects.owner_profile_id
                           END,
        group_id         = excluded.group_id,
        bytes            = excluded.bytes,
        content_type     = excluded.content_type,
        counted          = CASE
                             WHEN storage_objects.pending THEN excluded.counted
                             ELSE public.waves_storage_counts(
                                    storage_objects.owner_profile_id, excluded.group_id)
                           END,
        pending          = false,
        updated_at       = now();
END
$$;

REVOKE ALL ON FUNCTION public.waves_storage_record(uuid,uuid,text,text,bigint,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.waves_storage_record(uuid,uuid,text,text,bigint,text) TO service_role;

-- The settings meter. Same columns; a paid account now sees every byte it
-- stores against the paid ceiling instead of a free tally it is not held to.
CREATE OR REPLACE FUNCTION public.waves_my_storage_usage() RETURNS TABLE(used_bytes bigint, cap_bytes bigint)
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_profile uuid := public.waves_current_profile_id();
BEGIN
  IF v_profile IS NULL THEN
    RETURN;
  END IF;

  IF public.waves_profile_is_paid(v_profile) THEN
    RETURN QUERY
      SELECT COALESCE(SUM(bytes), 0)::bigint, public.waves_paid_storage_cap()
        FROM public.storage_objects
       WHERE owner_profile_id = v_profile
         AND company_group_id IS NULL;
    RETURN;
  END IF;

  RETURN QUERY
    SELECT COALESCE(SUM(bytes), 0)::bigint,
           public.waves_free_storage_cap()
      FROM public.storage_objects
     WHERE owner_profile_id = v_profile
       AND counted;
END
$$;

REVOKE ALL ON FUNCTION public.waves_my_storage_usage() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.waves_my_storage_usage() TO authenticated, service_role;
