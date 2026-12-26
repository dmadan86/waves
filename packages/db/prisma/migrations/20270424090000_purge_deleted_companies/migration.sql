-- A deleted company is erased 30 days after deletion, like every other group.
--
-- `waves_purge_deleted_groups` (20261219090000) skipped `type = 'company'`, so a
-- deleted company's people, pay, vendors, clients and photos were kept for good.
--
--   * Dropping the filter is not enough. Company rows point at each other with
--     plain (NO ACTION) foreign keys: a vendor bill names the member who added
--     it. The cascade removes members before it reaches some of those rows, the
--     check fails, and the whole batch rolls back, ordinary groups included.
--   * Those keys become DEFERRABLE INITIALLY IMMEDIATE. Everyday writes are
--     checked exactly as before; only the purge postpones the check until the
--     company's rows are all gone, then forces it before moving on.
--   * Each company is purged in its own subtransaction. One that cannot be
--     removed is left whole, logged as a warning, and retried the next day.
--   * Files: photos and documents are already queued in `storage_orphans` for
--     storage-sweep when the company is deleted; any left over cascade here.
--   * Kept on purpose: `company_complaints` and `company_moderation_log` outlive
--     the company (20261113130000), and `company_image_keys` / `company_slots`
--     hold ids only (a retired upload key, a store purchase).
--
-- It also fixes the step before that. Deleting a company clears its photos
-- (`waves_company_group_lifecycle`), but the photo guards froze any photo on a
-- paid claim or a wage payment, so the owner of such a company got
-- ENTRY_REIMBURSED and could not delete it at all. The guards now let that one
-- change through: marking a photo deleted when its company is already deleted.
--
-- New company tables: a NO ACTION foreign key must be DEFERRABLE too
-- (packages/db/test/purge-deleted-companies.test.ts checks this).

DO $$
DECLARE k record;
BEGIN
  FOR k IN
    SELECT c.conname, c.conrelid::regclass AS tbl
    FROM pg_constraint c JOIN pg_class r ON r.oid = c.conrelid
    WHERE c.contype = 'f' AND c.confdeltype = 'a' AND NOT c.condeferrable
      AND c.connamespace = 'public'::regnamespace
      AND (r.relname LIKE 'company\_%' OR c.conname IN ('company_member_manager_fk', 'company_invite_manager_fk'))
    ORDER BY r.relname, c.conname
  LOOP
    EXECUTE format('ALTER TABLE %s ALTER CONSTRAINT %I DEFERRABLE INITIALLY IMMEDIATE', k.tbl, k.conname);
  END LOOP;
END
$$;

CREATE OR REPLACE FUNCTION public.waves_company_phase3_photo_guard() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
BEGIN
  -- The company itself is being deleted: its photos go with it.
  IF TG_OP = 'UPDATE' AND OLD.deleted_at IS NULL AND NEW.deleted_at IS NOT NULL
     AND EXISTS (SELECT 1 FROM public.groups WHERE id = OLD.group_id AND deleted_at IS NOT NULL) THEN
    RETURN NEW;
  END IF;
  -- Attachment RPCs hold the employee and entry locks before reaching this row trigger.
  IF EXISTS (SELECT 1 FROM public.company_entries WHERE id = coalesce(NEW.entry_id, OLD.entry_id)
             AND (reimbursement_id IS NOT NULL OR reimbursement_details IS NOT NULL)) THEN
    RAISE EXCEPTION 'ENTRY_REIMBURSED: covered entries are frozen' USING ERRCODE = 'check_violation';
  END IF;
  RETURN coalesce(NEW, OLD);
END
$$;

CREATE OR REPLACE FUNCTION public.waves_company_phase4_photo_guard() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND OLD.deleted_at IS NULL AND NEW.deleted_at IS NOT NULL
     AND EXISTS (SELECT 1 FROM public.groups WHERE id = OLD.group_id AND deleted_at IS NOT NULL) THEN
    RETURN NEW;
  END IF;
  IF EXISTS (SELECT 1 FROM public.company_entries WHERE id = coalesce(NEW.entry_id, OLD.entry_id)
             AND entry_kind IN ('wage_payment', 'allocation', 'pool_return', 'pool_adjustment', 'pool_request')) THEN
    RAISE EXCEPTION 'ENTRY_FROZEN';
  END IF;
  RETURN coalesce(NEW, OLD);
END
$$;

CREATE OR REPLACE FUNCTION public.waves_purge_deleted_groups(p_limit integer DEFAULT 50) RETURNS integer
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_ids uuid[];
  v_companies uuid[];
  v_id uuid;
  v_links text;
  v_purged integer := 0;
  v_rows integer;
BEGIN
  -- Separate limits, so companies that keep failing can never crowd out groups.
  SELECT coalesce(array_agg(id), '{}') INTO v_ids
  FROM (
    SELECT id FROM public.groups
    WHERE deleted_at IS NOT NULL
      AND deleted_at < now() - interval '30 days'
      AND type <> 'company'
    ORDER BY deleted_at
    LIMIT greatest(p_limit, 1)
  ) due;

  SELECT coalesce(array_agg(id ORDER BY deleted_at), '{}') INTO v_companies
  FROM (
    SELECT id, deleted_at FROM public.groups
    WHERE deleted_at IS NOT NULL
      AND deleted_at < now() - interval '30 days'
      AND type = 'company'
    ORDER BY deleted_at
    LIMIT greatest(p_limit, 1)
  ) due;

  IF cardinality(v_ids) = 0 AND cardinality(v_companies) = 0 THEN
    RETURN 0;
  END IF;

  ALTER TABLE public.activity_log DISABLE TRIGGER activity_log_append_only;
  ALTER TABLE public.expense_versions DISABLE TRIGGER expense_versions_append_only;
  ALTER TABLE public.expenses DISABLE TRIGGER expenses_no_hard_delete;
  ALTER TABLE public.settlements DISABLE TRIGGER settlements_no_hard_delete;

  DELETE FROM public.groups WHERE id = ANY (v_ids);
  GET DIAGNOSTICS v_purged = ROW_COUNT;

  IF cardinality(v_companies) > 0 THEN
    SELECT string_agg(DISTINCT format('public.%I', c.conname), ', ') INTO v_links
    FROM pg_constraint c JOIN pg_class r ON r.oid = c.conrelid
    WHERE c.contype = 'f' AND c.confdeltype = 'a' AND c.condeferrable
      AND c.connamespace = 'public'::regnamespace
      AND (r.relname LIKE 'company\_%' OR c.conname IN ('company_member_manager_fk', 'company_invite_manager_fk'));

    FOREACH v_id IN ARRAY v_companies LOOP
      BEGIN
        EXECUTE 'SET CONSTRAINTS ' || v_links || ' DEFERRED';
        DELETE FROM public.groups WHERE id = v_id;
        GET DIAGNOSTICS v_rows = ROW_COUNT;
        -- These two name the company without a foreign key, so nothing cascades.
        DELETE FROM public.agent_writes WHERE group_id = v_id;
        DELETE FROM public.sync_refusals WHERE group_id = v_id;
        EXECUTE 'SET CONSTRAINTS ' || v_links || ' IMMEDIATE';
        v_purged := v_purged + v_rows;
      EXCEPTION WHEN OTHERS THEN
        RAISE WARNING 'waves_purge_deleted_groups: company % was not purged: %', v_id, SQLERRM;
      END;
    END LOOP;
  END IF;

  ALTER TABLE public.activity_log ENABLE TRIGGER activity_log_append_only;
  ALTER TABLE public.expense_versions ENABLE TRIGGER expense_versions_append_only;
  ALTER TABLE public.expenses ENABLE TRIGGER expenses_no_hard_delete;
  ALTER TABLE public.settlements ENABLE TRIGGER settlements_no_hard_delete;

  RETURN v_purged;
END
$$;

REVOKE ALL ON FUNCTION public.waves_purge_deleted_groups(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.waves_purge_deleted_groups(integer) TO service_role;

-- Trigger functions: nobody calls them directly.
REVOKE ALL ON FUNCTION public.waves_company_phase3_photo_guard() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.waves_company_phase4_photo_guard() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.waves_company_phase3_photo_guard() TO service_role;
GRANT EXECUTE ON FUNCTION public.waves_company_phase4_photo_guard() TO service_role;
