-- Post-deploy fixes to the company stack (#2298). Every function is the latest definition on main with one change.

-- 1. A rejected advance or reimbursement an owner or manager gave out stayed rejected only until the next write:
--    the "given out by a manager/admin is approved at once" rule rewrote an explicit reject to approved.
--    Latest body: 20270307000100_company_admin_advance_approved. Only the creator-role clause changes: it does not
--    apply to an UPDATE that leaves the row rejected (edits and re-submissions fall through to the approvals rules below).
CREATE OR REPLACE FUNCTION public.waves_company_review_guard() RETURNS trigger
 LANGUAGE plpgsql  SECURITY DEFINER SET search_path TO 'public', 'pg_temp' AS $fn$
BEGIN
 IF TG_OP='UPDATE' AND current_setting('waves.company_undo',true) IS NOT DISTINCT FROM coalesce(OLD.reimbursement_id,OLD.id)::text THEN RETURN NEW; END IF;
 IF NEW.deleted_at IS NULL AND NOT EXISTS(SELECT 1 FROM public.groups WHERE id=NEW.group_id AND deleted_at IS NULL) THEN RAISE EXCEPTION 'GROUP_DELETED'; END IF;
 IF NEW.paid_by_company OR NEW.entry_kind IN ('allocation','pool_return','pool_adjustment','pool_request','wage_payment','advance_writeoff') OR (NEW.entry_kind IN ('advance','reimbursement') AND EXISTS(SELECT 1 FROM public.group_members WHERE id=NEW.created_by AND role::text IN ('manager','admin') AND NOT (TG_OP='UPDATE' AND NEW.status='rejected'))) THEN NEW.status:='approved'; RETURN NEW; END IF;
 IF TG_OP='INSERT' THEN
  IF (SELECT company_approvals_enabled FROM public.groups WHERE id=NEW.group_id)
   OR (public.waves_agent_client_id() IS NOT NULL AND (SELECT company_agent_approval FROM public.groups WHERE id=NEW.group_id)) THEN NEW.status:='submitted'; END IF;
 ELSIF NEW.deleted_at IS NULL AND
  (to_jsonb(NEW)-ARRAY['status','review_note','reviewed_by','reviewed_at','version','updated_by','updated_at','updated_seq'])
  IS DISTINCT FROM
  (to_jsonb(OLD)-ARRAY['status','review_note','reviewed_by','reviewed_at','version','updated_by','updated_at','updated_seq'])
  AND ((SELECT company_approvals_enabled FROM public.groups WHERE id=NEW.group_id)
   OR (public.waves_agent_client_id() IS NOT NULL AND (SELECT company_agent_approval FROM public.groups WHERE id=NEW.group_id))) THEN
  NEW.status:='submitted'; NEW.review_note:=NULL; NEW.reviewed_by:=NULL; NEW.reviewed_at:=NULL;
 ELSIF NEW.deleted_at IS NULL AND OLD.status='rejected' AND NEW.status='rejected'
  AND (to_jsonb(NEW)-ARRAY['status','review_note','reviewed_by','reviewed_at','version','updated_by','updated_at','updated_seq'])
  IS DISTINCT FROM
  (to_jsonb(OLD)-ARRAY['status','review_note','reviewed_by','reviewed_at','version','updated_by','updated_at','updated_seq']) THEN
  -- Approvals are off and a rejected claim was edited: it is approved again, not stuck out of the balance.
  NEW.status:='approved'; NEW.review_note:=NULL; NEW.reviewed_by:=NULL; NEW.reviewed_at:=NULL;
 END IF;
 RETURN NEW;
END
$fn$;

REVOKE ALL ON FUNCTION public.waves_company_review_guard() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.waves_company_review_guard() TO service_role;

-- 3. Editing a pending vendor bill skipped the date window. Latest body: 20270303090000_company_vendor_notify.
CREATE OR REPLACE FUNCTION public.waves_company_vendor_entry_update(p_entry_id uuid, p_data jsonb, p_version integer) RETURNS void
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','pg_temp' AS $$
DECLARE r public.company_vendor_entries%ROWTYPE; me uuid; rl text; v_invoice text; v_project uuid; v_due date;
BEGIN
 SELECT * INTO r FROM public.company_vendor_entries WHERE id=p_entry_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 SELECT * INTO me,rl FROM public.waves_company_vendor_role(r.group_id);
 IF r.created_by<>me OR r.kind<>'bill' OR NOT public.waves_company_vendor_visible(r.group_id,r.vendor_id) THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 IF jsonb_typeof(p_data) IS DISTINCT FROM 'object'
  OR EXISTS(SELECT 1 FROM jsonb_object_keys(p_data) k WHERE k NOT IN ('amount','occurredOn','note','dueOn','invoiceNo','projectId'))
  OR p_data->>'amount' !~ '^[0-9]{1,15}$' OR (p_data->>'amount')::bigint<=0 OR p_data->>'occurredOn' !~ '^\d{4}-\d{2}-\d{2}$'
  OR length(coalesce(p_data->>'note',''))>500 THEN RAISE EXCEPTION 'INVALID_DATA' USING ERRCODE='check_violation'; END IF;
 IF r.deleted_at IS NOT NULL OR r.status<>'pending' THEN RAISE EXCEPTION 'ENTRY_FROZEN'; END IF;
 IF r.version<>p_version THEN RAISE EXCEPTION 'STALE_VERSION' USING ERRCODE='check_violation'; END IF;
 -- The same window as create (the insert trigger covers inserts only); re-checked only when the date changes, so old bills stay editable.
 IF (p_data->>'occurredOn')::date IS DISTINCT FROM r.occurred_on THEN PERFORM public.waves_company_entry_bounds(0,(p_data->>'occurredOn')::date,NOT public.is_group_admin(r.group_id)); END IF;
 SELECT f.v_invoice,f.v_project,f.v_due INTO v_invoice,v_project,v_due FROM public.waves_company_vendor_bill_fields(r.group_id,p_data) f;
 UPDATE public.company_vendor_entries SET amount=(p_data->>'amount')::bigint, occurred_on=(p_data->>'occurredOn')::date,
  note=nullif(btrim(coalesce(p_data->>'note','')),''), due_on=v_due, invoice_no=v_invoice, project_id=v_project,
  version=version+1, updated_at=now() WHERE id=r.id;
END $$;

-- 4 and 5. Paying wages due: the date must not precede the period end, and a person promoted to manager since
--    (whose wages are still due) can be settled. waves_company_team only matches a manager's own employees, so a
--    manager still cannot pay another manager or themselves: only the owner can settle a manager's due.
--    Latest body: 20270301000000_company_wages_contractor.
CREATE OR REPLACE FUNCTION public.waves_company_wage_due_pay(p_group_id uuid,p_entry_id uuid,p_member_id uuid,p_amount bigint,p_paid_on date,p_note text DEFAULT NULL) RETURNS uuid
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','pg_temp' AS $$
DECLARE actor uuid; owner boolean; h text; old public.company_wage_runs%ROWTYPE; due numeric; last_start date; last_end date; cur character(3); funding uuid;
BEGIN
 actor:=public.waves_company_actor(p_group_id);
 PERFORM pg_advisory_xact_lock(hashtextextended(p_group_id::text,4)); PERFORM 1 FROM public.groups WHERE id=p_group_id FOR UPDATE;
 owner:=public.is_group_admin(p_group_id);
 IF NOT owner AND NOT EXISTS(SELECT 1 FROM public.group_members WHERE id=actor AND role::text='manager') THEN RAISE EXCEPTION 'ADMIN_ONLY' USING ERRCODE='insufficient_privilege'; END IF;
 IF p_entry_id IS NULL OR p_member_id IS NULL OR p_paid_on IS NULL OR p_amount IS NULL OR p_amount<=0 OR p_amount>100000000000 OR length(coalesce(p_note,''))>500 THEN RAISE EXCEPTION 'INVALID_DATA'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.group_members WHERE id=p_member_id AND group_id=p_group_id AND role::text IN ('member','manager') AND merged_into_member_id IS NULL AND ((left_at IS NULL AND removed_at IS NULL) OR employment_ended_on IS NOT NULL)) OR (NOT owner AND NOT public.waves_company_team(p_group_id,p_member_id)) THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 h:=encode(sha256(convert_to(jsonb_build_array(p_group_id,p_member_id,p_amount::text,p_paid_on,p_note)::text,'UTF8')),'hex');
 PERFORM pg_advisory_xact_lock(hashtextextended(p_entry_id::text,0));
 SELECT * INTO old FROM public.company_wage_runs WHERE id=p_entry_id;
 IF FOUND THEN
  IF old.group_id=p_group_id AND old.request_hash=h THEN RETURN p_entry_id; END IF;
  RAISE EXCEPTION 'IDEMPOTENCY_CONFLICT';
 END IF;
 IF p_paid_on>current_date+1 THEN RAISE EXCEPTION 'INVALID_DATE: not in the future' USING ERRCODE='check_violation'; END IF;
 PERFORM public.waves_company_entry_bounds(p_amount,p_paid_on,NOT owner);
 PERFORM pg_advisory_xact_lock(hashtextextended(p_member_id::text,3));
 SELECT coalesce(sum(wage_due_minor),0)-coalesce(sum(due_paid_minor),0) INTO due FROM public.company_entries WHERE group_id=p_group_id AND member_id=p_member_id AND entry_kind='wage_payment' AND deleted_at IS NULL;
 IF p_amount>due THEN RAISE EXCEPTION 'INVALID_DUE'; END IF;
 SELECT period_start,period_end INTO last_start,last_end FROM public.company_entries WHERE group_id=p_group_id AND member_id=p_member_id AND entry_kind='wage_payment' AND deleted_at IS NULL ORDER BY period_end DESC,created_at DESC LIMIT 1;
 -- Wages due belong to a finished period: a payment cannot be dated before that period ended.
 IF p_paid_on<last_end THEN RAISE EXCEPTION 'INVALID_DATE: before the period end' USING ERRCODE='check_violation'; END IF;
 SELECT default_currency INTO cur FROM public.groups WHERE id=p_group_id;
 funding:=CASE WHEN owner THEN NULL ELSE actor END;
 INSERT INTO public.company_wage_runs(id,group_id,period_start,period_end,paid_on,created_by,request_hash) VALUES(p_entry_id,p_group_id,last_start,last_end,p_paid_on,actor,h);
 INSERT INTO public.company_entries(id,group_id,member_id,entry_kind,amount,currency,calc_mode,occurred_on,note,created_by,updated_by,funding_manager_id,wage_run_id,gross_minor,claims_minor,recovery_minor,period_start,period_end,due_paid_minor)
 VALUES(p_entry_id,p_group_id,p_member_id,'wage_payment',p_amount,cur,'typed',p_paid_on,p_note,actor,actor,funding,p_entry_id,0,0,0,last_start,last_end,p_amount);
 RETURN p_entry_id;
END $$;

-- 2. Vendor bill reminders are re-checked at send time. Latest body: 20261206090000_company_two_step.
CREATE OR REPLACE FUNCTION public.waves_claim_push_notifications(p_limit integer DEFAULT 200)
 RETURNS TABLE(id uuid, kind text, title text, body text, deep_link text, payload jsonb, locale text, tokens text[])
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_ids UUID[];
BEGIN
  -- `FOR UPDATE SKIP LOCKED` is what lets two runs overlap harmlessly: the
  -- second finds the rows locked and moves on rather than sending them
  -- again. A first try (`push_status IS NULL`) and a retry (`failed`, under
  -- 3 attempts, backoff elapsed) are the same claim, differing only in which
  -- half of the WHERE let the row through.
  WITH picked AS (
    SELECT n.id
    FROM public.notifications n
    WHERE (
            n.push_status IS NULL
         OR (n.push_status = 'failed'
             AND n.push_attempts < 3
             AND n.push_next_retry_at IS NOT NULL
             AND n.push_next_retry_at <= now())
          )
      -- Anything older than this was missed while the fanout was down, and a
      -- buzz about a two-day-old reminder is worse than silence.
      AND n.created_at > now() - interval '2 days'
    ORDER BY n.created_at
    LIMIT p_limit
    FOR UPDATE SKIP LOCKED
  ),
  claimed AS (
    UPDATE public.notifications n
       SET push_status = 'queued'
      FROM picked
     WHERE n.id = picked.id
    RETURNING n.id
  )
  SELECT COALESCE(array_agg(claimed.id), '{}') INTO v_ids FROM claimed;

  -- ── new: the four switches on the notifications screen ──────────────────
  --
  -- Absent key means on: `DEFAULT_NOTIFICATION_PREFS` has all four true, and a
  -- profile written before a switch existed must not be read as having turned
  -- it off. A kind with no mapping, and a kind mapped to NULL, both fall
  -- through untouched.
  UPDATE public.notifications n
     SET push_status = 'suppressed',
         push_next_retry_at = NULL
   WHERE n.id = ANY(v_ids)
     AND public.waves_pref_key_for_kind(n.kind) IS NOT NULL
     AND NOT COALESCE(
           (SELECT (p.notification_prefs ->> public.waves_pref_key_for_kind(n.kind))::boolean
              FROM public.profiles p WHERE p.id = n.profile_id),
           TRUE
         );

  -- A vendor bill reminder (due, overdue, or the vendor's Remind) is stale if the bill was paid between the
  -- reminder being written and this send: nothing is unpaid on it any more, so nobody is buzzed. The inbox row stays.
  UPDATE public.notifications n
     SET push_status = 'suppressed',
         push_next_retry_at = NULL
   WHERE n.id = ANY(v_ids)
     AND n.push_status = 'queued'
     AND n.kind IN ('company_vendor_bill_due', 'company_vendor_bill_overdue', 'company_vendor_bill_remind')
     AND n.group_id IS NOT NULL
     AND substring(n.deep_link from 'entryId=([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})') IS NOT NULL
     AND NOT EXISTS (
       SELECT 1 FROM public.waves_company_vendor_open_bills(n.group_id) b
        WHERE b.id = substring(n.deep_link from 'entryId=([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})')::uuid
     );

  -- ── new: a group this person has muted ─────────────────────────────────
  --
  -- A live row in `group_mutes` for (recipient, the notification's group)
  -- silences the push, whatever the kind: muting a group means "stop buzzing me
  -- about this group", like muting a chat. The row in `notifications` stays —
  -- the inbox still lists it — which is the same line the switches above draw.
  -- A notification with no group (a new-device login, the digests) is never
  -- touched by a mute.
  UPDATE public.notifications n
     SET push_status = 'suppressed',
         push_next_retry_at = NULL
   WHERE n.id = ANY(v_ids)
     AND n.push_status = 'queued'
     AND n.group_id IS NOT NULL
     AND EXISTS (
       SELECT 1 FROM public.group_mutes m
        WHERE m.owner_user_id = n.profile_id
          AND m.group_id = n.group_id
          AND m.deleted_at IS NULL
     );

  -- A separate statement: Postgres will not apply two updates to the same
  -- row inside one statement, so folding this into the CTE above would
  -- silently do nothing.
  --
  -- No device is a decision, not a failure — closed out terminally
  -- (`push_next_retry_at` cleared, not just `push_status`) rather than left
  -- retryable, or it would sit in the claim's way on every future run.
  -- `push_attempts` is left alone: a new token showing up later is a
  -- different signal than time passing, and not this branch's business.
  UPDATE public.notifications n
     SET push_status = 'failed',
         push_next_retry_at = NULL
   WHERE n.id = ANY(v_ids)
     AND n.push_status = 'queued'
     AND NOT EXISTS (
       SELECT 1 FROM public.push_tokens t
       WHERE t.profile_id = n.profile_id AND t.revoked_at IS NULL
     );

  -- A company that requires two-step: the push reaches phones that may not have verified, so it says only that
  -- something happened; the inbox row keeps the detail behind the gate.
  RETURN QUERY
  SELECT n.id, n.kind,
         CASE WHEN g.require_two_step THEN 'New activity in your company' ELSE n.title END,
         CASE WHEN g.require_two_step THEN 'Open Waves to see it.' ELSE n.body END,
         CASE WHEN g.require_two_step THEN NULL ELSE n.deep_link END,
         CASE WHEN g.require_two_step THEN '{}'::jsonb ELSE n.payload END,
         COALESCE(p.locale, 'en'),
         ARRAY_AGG(t.expo_push_token)
  FROM public.notifications n
  LEFT JOIN public.profiles p ON p.id = n.profile_id
  LEFT JOIN public.groups g ON g.id = n.group_id
  JOIN public.push_tokens t
    ON t.profile_id = n.profile_id AND t.revoked_at IS NULL
  WHERE n.id = ANY(v_ids) AND n.push_status = 'queued'
  GROUP BY n.id, n.kind, n.title, n.body, n.deep_link, n.payload, p.locale, g.require_two_step;
END
$function$;

-- 11. Old apps (1.3.4 to 1.3.6) were sent wage rows that read as nothing owed, and a write-off as "cash returned";
--     the sync function now projects both for a client that declares no caps. Rows already pulled keep the old shape
--     on those phones: send every such row again by moving its updated_seq on. (A phone that starts declaring caps
--     holds projected rows and re-pulls from the start by itself: apps/mobile/src/sync/engine.ts, capsToRecord.) Only updated_seq changes, so the row's version and review state stay as
--     they are. A handful of rows: part wage payments, due payments and write-offs, all newer than #2298.
DO $$
DECLARE v_n integer;
BEGIN
 -- Skip the entry guards and the stamp trigger: this is a metadata touch, not a user edit. Without the privilege the
 -- guards would refuse it (a part-paid wage is frozen), so nothing is touched: phones on 1.3.4 and 1.3.5 then keep
 -- the old shape until the rows change, and the notice says so. Phones that update re-pull everything on their own.
 BEGIN
  SET LOCAL session_replication_role = replica;
 EXCEPTION WHEN insufficient_privilege THEN
  RAISE NOTICE 'company_entries not re-sent: this role cannot set session_replication_role';
  RETURN;
 END;
 UPDATE public.company_entries
    SET updated_seq = public.waves_next_group_seq(group_id)
  WHERE entry_kind::text = 'advance_writeoff'
     OR (entry_kind::text = 'wage_payment' AND (wage_due_minor IS NOT NULL OR due_paid_minor IS NOT NULL));
 GET DIAGNOSTICS v_n = ROW_COUNT;
 RAISE NOTICE 'company_entries re-sent to sync clients: %', v_n;
END
$$;
