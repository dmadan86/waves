-- Vendor flow: bill details (invoice no, site), the author editing a pending bill, "Not received" on a payment,
-- "Reply" on a rejected bill, a vendor "Remind", vendor notifications and one daily due / overdue reminder job.
-- Every new column is nullable; old apps never send or read them. No new table.

ALTER TABLE public.company_vendor_entries
 ADD COLUMN invoice_no text CHECK(invoice_no IS NULL OR length(invoice_no) BETWEEN 1 AND 40),
 ADD COLUMN project_id uuid,
 ADD COLUMN disputed_at timestamptz,
 ADD COLUMN dispute_note text CHECK(dispute_note IS NULL OR length(dispute_note)<=500),
 ADD COLUMN reply_note text CHECK(reply_note IS NULL OR length(reply_note)<=500),
 ADD COLUMN replied_at timestamptz,
 ADD COLUMN last_reminded_at timestamptz,
 ADD CONSTRAINT company_vendor_entries_project_id_group_id_fkey FOREIGN KEY(project_id,group_id) REFERENCES public.company_projects(id,group_id),
 -- Bill-only facts on bills; "not received" only on a payment or advance.
 ADD CONSTRAINT vendor_entry_notes CHECK(
  (kind='bill' OR (invoice_no IS NULL AND project_id IS NULL AND reply_note IS NULL AND replied_at IS NULL AND last_reminded_at IS NULL))
  AND (kind<>'bill' OR (disputed_at IS NULL AND dispute_note IS NULL)));

-- ── bills still unpaid, oldest first ──────────────────────────────────────
-- The ledger has one balance per vendor, so "this bill is paid" means payments and advances (oldest first) cover it.
CREATE OR REPLACE FUNCTION public.waves_company_vendor_open_bills(p_group_id uuid) RETURNS TABLE(id uuid, vendor_id uuid, amount bigint, due_on date, remaining bigint)
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public','pg_temp' AS $$
 WITH paid AS (
  SELECT e.vendor_id, sum(e.amount) AS p FROM public.company_vendor_entries e
   WHERE e.group_id=p_group_id AND e.kind<>'bill' AND e.status='approved' AND e.deleted_at IS NULL GROUP BY e.vendor_id),
 bills AS (
  SELECT e.id, e.vendor_id, e.amount, e.due_on,
         sum(e.amount) OVER (PARTITION BY e.vendor_id ORDER BY e.occurred_on, e.created_at, e.id) AS cum
    FROM public.company_vendor_entries e
   WHERE e.group_id=p_group_id AND e.kind='bill' AND e.status='approved' AND e.deleted_at IS NULL)
 SELECT b.id, b.vendor_id, b.amount, b.due_on, least(b.amount, b.cum - coalesce(paid.p,0)) FROM bills b LEFT JOIN paid ON paid.vendor_id=b.vendor_id WHERE b.cum > coalesce(paid.p,0);
$$;
REVOKE ALL ON FUNCTION public.waves_company_vendor_open_bills(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.waves_company_vendor_open_bills(uuid) TO service_role;

-- ── shared validation of the bill fields ──────────────────────────────────
-- Raises INVALID_DATA / INVALID_PROJECT. A site can only be named by someone who can see it (owner, or a manager of its people).
CREATE OR REPLACE FUNCTION public.waves_company_vendor_bill_fields(p_group_id uuid, p_data jsonb, OUT v_invoice text, OUT v_project uuid, OUT v_due date) RETURNS record
 LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public','pg_temp' AS $$
BEGIN
 v_invoice:=nullif(btrim(coalesce(p_data->>'invoiceNo','')),'');
 IF length(coalesce(v_invoice,''))>40 THEN RAISE EXCEPTION 'INVALID_DATA' USING ERRCODE='check_violation'; END IF;
 v_due:=NULL;
 IF nullif(p_data->>'dueOn','') IS NOT NULL THEN
  IF p_data->>'dueOn' !~ '^\d{4}-\d{2}-\d{2}$' THEN RAISE EXCEPTION 'INVALID_DATA' USING ERRCODE='check_violation'; END IF;
  v_due:=(p_data->>'dueOn')::date;
 END IF;
 v_project:=NULL;
 IF nullif(p_data->>'projectId','') IS NOT NULL THEN
  IF p_data->>'projectId' !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN RAISE EXCEPTION 'INVALID_DATA' USING ERRCODE='check_violation'; END IF;
  v_project:=(p_data->>'projectId')::uuid;
  IF NOT EXISTS(SELECT 1 FROM public.company_projects WHERE id=v_project AND group_id=p_group_id AND deleted_at IS NULL AND archived_at IS NULL)
   OR NOT public.waves_company_project_visible(p_group_id,v_project) THEN RAISE EXCEPTION 'INVALID_PROJECT' USING ERRCODE='check_violation'; END IF;
 END IF;
END $$;
REVOKE ALL ON FUNCTION public.waves_company_vendor_bill_fields(uuid,jsonb) FROM PUBLIC,anon,authenticated;

-- ── create: + invoiceNo, projectId (bills only) ───────────────────────────
-- Latest body: 20270116130000_company_vendor_overpayment.
CREATE OR REPLACE FUNCTION public.waves_company_vendor_entry_create(p_group_id uuid, p_entry_id uuid, p_vendor_id uuid, p_kind text, p_data jsonb)
 RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','pg_temp'
AS $function$
DECLARE me uuid; rl text; v public.company_vendors%ROWTYPE; r public.company_vendor_entries%ROWTYPE; h text; v_amount bigint; v_status text:='approved'; v_fund uuid;
 v_due date; v_method text; v_ref text; v_invoice text; v_project uuid;
BEGIN
 SELECT * INTO me,rl FROM public.waves_company_vendor_role(p_group_id);
 IF p_entry_id IS NULL OR p_kind NOT IN ('bill','advance','payment') OR jsonb_typeof(p_data) IS DISTINCT FROM 'object'
  OR EXISTS(SELECT 1 FROM jsonb_object_keys(p_data) k WHERE k NOT IN ('amount','occurredOn','note','dueOn','method','reference','invoiceNo','projectId')) THEN RAISE EXCEPTION 'INVALID_DATA' USING ERRCODE='check_violation'; END IF;
 IF p_data->>'amount' !~ '^[0-9]{1,15}$' OR (p_data->>'amount')::bigint<=0 OR p_data->>'occurredOn' !~ '^\d{4}-\d{2}-\d{2}$'
  OR length(coalesce(p_data->>'note',''))>500 THEN RAISE EXCEPTION 'INVALID_DATA' USING ERRCODE='check_violation'; END IF;
 v_amount:=(p_data->>'amount')::bigint;
 v_method:=nullif(p_data->>'method',''); v_ref:=nullif(btrim(coalesce(p_data->>'reference','')),'');
 IF p_kind<>'bill' AND (nullif(p_data->>'dueOn','') IS NOT NULL OR nullif(p_data->>'invoiceNo','') IS NOT NULL OR nullif(p_data->>'projectId','') IS NOT NULL) THEN RAISE EXCEPTION 'INVALID_DATA' USING ERRCODE='check_violation'; END IF;
 IF (v_method IS NOT NULL OR v_ref IS NOT NULL) AND p_kind<>'payment' THEN RAISE EXCEPTION 'INVALID_DATA' USING ERRCODE='check_violation'; END IF;
 IF v_method IS NOT NULL AND v_method NOT IN ('upi','bank','cash','other') THEN RAISE EXCEPTION 'INVALID_DATA' USING ERRCODE='check_violation'; END IF;
 IF length(coalesce(v_ref,''))>64 THEN RAISE EXCEPTION 'INVALID_DATA' USING ERRCODE='check_violation'; END IF;
 h:=encode(sha256(convert_to(jsonb_build_array(p_group_id,p_vendor_id,p_kind,p_data)::text,'UTF8')),'hex');
 PERFORM pg_advisory_xact_lock(hashtextextended(p_entry_id::text,5));
 SELECT * INTO r FROM public.company_vendor_entries WHERE id=p_entry_id;
 IF FOUND THEN
  IF r.group_id=p_group_id AND public.waves_company_vendor_visible(r.group_id,r.vendor_id) THEN
   IF r.request_hash IS NOT DISTINCT FROM h THEN RETURN r.id; END IF;
   RAISE EXCEPTION 'IDEMPOTENCY_CONFLICT';
  END IF;
  RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege';
 END IF;
 SELECT * INTO v FROM public.company_vendors WHERE id=p_vendor_id AND group_id=p_group_id AND deleted_at IS NULL;
 IF NOT FOUND OR NOT public.waves_company_vendor_visible(p_group_id,p_vendor_id) THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 IF rl='vendor' THEN
  IF p_kind<>'bill' THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
  v_status:='pending';
 ELSIF rl NOT IN ('admin','manager') THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege';
 END IF;
 IF p_kind='bill' THEN SELECT f.v_invoice,f.v_project,f.v_due INTO v_invoice,v_project,v_due FROM public.waves_company_vendor_bill_fields(p_group_id,p_data) f; END IF;
 IF p_kind IN ('advance','payment') AND rl='manager' THEN v_fund:=me; END IF;
 IF p_kind='payment' THEN
  PERFORM 1 FROM public.company_vendors WHERE id=p_vendor_id FOR UPDATE;
  IF v_amount > coalesce((SELECT sum(CASE WHEN kind='bill' THEN amount ELSE -amount END) FROM public.company_vendor_entries WHERE vendor_id=p_vendor_id AND deleted_at IS NULL AND status='approved'),0) THEN
   RAISE EXCEPTION 'OVERPAYMENT: a payment cannot exceed what is owed; record the extra as an advance' USING ERRCODE='check_violation'; END IF;
 END IF;
 INSERT INTO public.company_vendor_entries(id,group_id,vendor_id,kind,amount,occurred_on,note,status,created_by,funding_manager_id,request_hash,due_on,method,reference,invoice_no,project_id)
 VALUES(p_entry_id,p_group_id,p_vendor_id,p_kind,v_amount,(p_data->>'occurredOn')::date,nullif(btrim(coalesce(p_data->>'note','')),''),v_status,me,v_fund,h,v_due,v_method,v_ref,v_invoice,v_project);
 RETURN p_entry_id;
END $function$;
REVOKE ALL ON FUNCTION public.waves_company_vendor_entry_create(uuid,uuid,uuid,text,jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.waves_company_vendor_entry_create(uuid,uuid,uuid,text,jsonb) TO authenticated, service_role;

-- ── edit a pending bill (its author only, version checked) ────────────────
CREATE FUNCTION public.waves_company_vendor_entry_update(p_entry_id uuid, p_data jsonb, p_version integer) RETURNS void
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
 SELECT f.v_invoice,f.v_project,f.v_due INTO v_invoice,v_project,v_due FROM public.waves_company_vendor_bill_fields(r.group_id,p_data) f;
 UPDATE public.company_vendor_entries SET amount=(p_data->>'amount')::bigint, occurred_on=(p_data->>'occurredOn')::date,
  note=nullif(btrim(coalesce(p_data->>'note','')),''), due_on=v_due, invoice_no=v_invoice, project_id=v_project,
  version=version+1, updated_at=now() WHERE id=r.id;
END $$;

-- ── vendor: "Not received" on a payment (one note, once) ──────────────────
CREATE FUNCTION public.waves_company_vendor_entry_dispute(p_entry_id uuid, p_note text) RETURNS void
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','pg_temp' AS $$
DECLARE r public.company_vendor_entries%ROWTYPE; me uuid; rl text; v_note text:=nullif(btrim(coalesce(p_note,'')),'');
BEGIN
 SELECT * INTO r FROM public.company_vendor_entries WHERE id=p_entry_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 SELECT * INTO me,rl FROM public.waves_company_vendor_role(r.group_id);
 IF rl<>'vendor' OR r.kind='bill' OR r.deleted_at IS NOT NULL OR r.status<>'approved' OR NOT public.waves_company_vendor_visible(r.group_id,r.vendor_id) THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 IF v_note IS NULL OR length(v_note)>500 THEN RAISE EXCEPTION 'INVALID_DATA' USING ERRCODE='check_violation'; END IF;
 IF r.disputed_at IS NOT NULL THEN RETURN; END IF;
 UPDATE public.company_vendor_entries SET disputed_at=now(), dispute_note=v_note, received_at=NULL, version=version+1, updated_at=now() WHERE id=r.id;
END $$;

-- ── vendor: one "Reply" on a bill that was rejected ───────────────────────
CREATE FUNCTION public.waves_company_vendor_entry_reply(p_entry_id uuid, p_note text) RETURNS void
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','pg_temp' AS $$
DECLARE r public.company_vendor_entries%ROWTYPE; me uuid; rl text; v_note text:=nullif(btrim(coalesce(p_note,'')),'');
BEGIN
 SELECT * INTO r FROM public.company_vendor_entries WHERE id=p_entry_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 SELECT * INTO me,rl FROM public.waves_company_vendor_role(r.group_id);
 IF rl<>'vendor' OR r.kind<>'bill' OR r.created_by<>me OR r.status<>'rejected' OR r.deleted_at IS NOT NULL
  OR NOT public.waves_company_vendor_visible(r.group_id,r.vendor_id) THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 IF v_note IS NULL OR length(v_note)>500 THEN RAISE EXCEPTION 'INVALID_DATA' USING ERRCODE='check_violation'; END IF;
 IF r.replied_at IS NOT NULL THEN RETURN; END IF;
 UPDATE public.company_vendor_entries SET reply_note=v_note, replied_at=now(), version=version+1, updated_at=now() WHERE id=r.id;
END $$;

-- ── vendor: "Remind" about an unpaid confirmed bill ───────────────────────
-- Once per bill per 24 hours, and at most 3 bills per vendor per 24 hours. Too soon is a quiet no-op: the app hides the button.
CREATE FUNCTION public.waves_company_vendor_entry_remind(p_entry_id uuid) RETURNS void
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','pg_temp' AS $$
DECLARE r public.company_vendor_entries%ROWTYPE; me uuid; rl text;
BEGIN
 SELECT * INTO r FROM public.company_vendor_entries WHERE id=p_entry_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 SELECT * INTO me,rl FROM public.waves_company_vendor_role(r.group_id);
 IF rl<>'vendor' OR r.kind<>'bill' OR r.status<>'approved' OR r.deleted_at IS NOT NULL
  OR NOT public.waves_company_vendor_visible(r.group_id,r.vendor_id) THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.waves_company_vendor_open_bills(r.group_id) b WHERE b.id=r.id) THEN RETURN; END IF;
 -- Serialise the per-vendor daily cap across bills.
 PERFORM 1 FROM public.company_vendors WHERE id=r.vendor_id FOR UPDATE;
 IF r.last_reminded_at > now()-interval '24 hours'
  OR (SELECT count(*) FROM public.company_vendor_entries e WHERE e.vendor_id=r.vendor_id AND e.last_reminded_at > now()-interval '24 hours')>=3 THEN RETURN; END IF;
 UPDATE public.company_vendor_entries SET last_reminded_at=now(), version=version+1, updated_at=now() WHERE id=r.id;
END $$;

-- ── "received" also withdraws an earlier "not received" ───────────────────
CREATE OR REPLACE FUNCTION public.waves_company_vendor_entry_received(p_entry_id uuid,p_received boolean) RETURNS void
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','pg_temp' AS $$
DECLARE r public.company_vendor_entries%ROWTYPE; me uuid; rl text;
BEGIN
 SELECT * INTO r FROM public.company_vendor_entries WHERE id=p_entry_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 SELECT * INTO me,rl FROM public.waves_company_vendor_role(r.group_id);
 IF rl<>'vendor' OR r.kind='bill' OR r.deleted_at IS NOT NULL OR NOT public.waves_company_vendor_visible(r.group_id,r.vendor_id) THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 IF (r.received_at IS NOT NULL)=coalesce(p_received,false) THEN RETURN; END IF;
 UPDATE public.company_vendor_entries SET received_at=CASE WHEN p_received THEN now() END,disputed_at=NULL,dispute_note=NULL,version=version+1,updated_at=now() WHERE id=r.id;
END $$;

REVOKE ALL ON FUNCTION public.waves_company_vendor_entry_update(uuid,jsonb,integer), public.waves_company_vendor_entry_dispute(uuid,text),
 public.waves_company_vendor_entry_reply(uuid,text), public.waves_company_vendor_entry_remind(uuid), public.waves_company_vendor_entry_received(uuid,boolean) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.waves_company_vendor_entry_update(uuid,jsonb,integer), public.waves_company_vendor_entry_dispute(uuid,text),
 public.waves_company_vendor_entry_reply(uuid,text), public.waves_company_vendor_entry_remind(uuid), public.waves_company_vendor_entry_received(uuid,boolean) TO authenticated,service_role;

-- ── the push preference for the new kinds (all under companyUpdates) ──────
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

-- The same helper with an optional deep link (a push opens the right screen). The old 8-argument form is replaced, not overloaded.
DROP FUNCTION public.waves_company_notify(uuid, uuid[], uuid, text, text, text, jsonb, text);
CREATE FUNCTION public.waves_company_notify(
  p_group_id uuid, p_members uuid[], p_actor_member uuid, p_kind text,
  p_title text, p_body text, p_facts jsonb, p_key text, p_url text DEFAULT NULL
) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_actor      uuid;
  v_group_name text;
  v_actor_name text;
  r            record;
BEGIN
  -- The signed-in profile when there is one; else whoever the row says did it
  -- (service jobs and direct SQL carry no JWT).
  v_actor := COALESCE(
    public.waves_current_profile_id(),
    (SELECT m.profile_id FROM public.group_members m WHERE m.id = p_actor_member));

  SELECT g.name INTO v_group_name FROM public.groups g WHERE g.id = p_group_id;
  SELECT p.display_name INTO v_actor_name FROM public.profiles p WHERE p.id = v_actor;

  FOR r IN
    SELECT DISTINCT m.profile_id
      FROM public.group_members m
     WHERE m.group_id = p_group_id
       AND m.id = ANY(p_members)
       AND m.profile_id IS NOT NULL
       AND m.left_at IS NULL AND m.removed_at IS NULL AND m.merged_into_member_id IS NULL
       AND m.profile_id IS DISTINCT FROM v_actor
  LOOP
    PERFORM public.waves_notify(
      r.profile_id, p_group_id, p_kind, p_title, p_body,
      COALESCE(p_url, 'waves://group/' || p_group_id::text),
      jsonb_build_object('group', COALESCE(v_group_name, ''), 'counterparty', COALESCE(v_actor_name, ''))
        || COALESCE(p_facts, '{}'::jsonb),
      p_key || ':' || r.profile_id::text);
  END LOOP;
END
$$;
REVOKE ALL ON FUNCTION public.waves_company_notify(uuid, uuid[], uuid, text, text, text, jsonb, text, text) FROM PUBLIC, anon, authenticated;

-- ── the dispatcher: vendor branches (latest other branches: 20261207090000_company_notifications) ──
CREATE OR REPLACE FUNCTION public.waves_company_notify_trigger() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_to     uuid[];
  v_name   text;
  v_desc   text;
  v_facts  jsonb;
  v_actor  uuid;
  v_kind   text;
  v_title  text;
  v_body   text;
  v_vendor uuid;
  v_vname  text;
  v_added  uuid;
  v_cur    text;
  v_link   text;
BEGIN
  BEGIN
    -- leave ----------------------------------------------------------------
    IF TG_TABLE_NAME = 'company_leave' THEN
      IF TG_OP = 'INSERT' THEN
        IF NEW.status = 'pending' THEN
          v_name := public.waves_company_member_name(NEW.member_id);
          PERFORM public.waves_company_notify(NEW.group_id,
            public.waves_company_approvers(NEW.group_id, NEW.member_id), NEW.created_by,
            'company_leave_requested', v_name || ' asked for leave', 'Tap to review',
            jsonb_build_object('name', v_name), 'company_leave_requested:' || NEW.id || ':' || NEW.updated_seq);
        END IF;
      ELSE
        v_kind := CASE NEW.status WHEN 'approved' THEN 'company_leave_approved' ELSE 'company_leave_rejected' END;
        PERFORM public.waves_company_notify(NEW.group_id, ARRAY[NEW.member_id], NEW.decided_by, v_kind,
          CASE NEW.status WHEN 'approved' THEN 'Your leave was approved' ELSE 'Your leave was declined' END,
          'Tap to open', '{}'::jsonb, v_kind || ':' || NEW.id || ':' || NEW.updated_seq);
      END IF;

    -- expense / payment entries --------------------------------------------
    ELSIF TG_TABLE_NAME = 'company_entries' THEN
      v_desc := COALESCE(NULLIF(NEW.note, ''), NEW.category, '');
      v_facts := jsonb_build_object('amount', NEW.amount::text, 'currency', NEW.currency, 'description', v_desc);
      IF NEW.member_id IS NOT NULL AND NEW.entry_kind IN ('expense', 'allowance')
         AND (TG_OP = 'INSERT' OR OLD.status = 'submitted' OR NEW.status = 'submitted') -- an edited, resubmitted claim needs review again
         AND NEW.status IN ('submitted', 'approved', 'rejected')
         AND (TG_OP = 'INSERT' OR NEW.status <> OLD.status) THEN
        IF NEW.status = 'submitted' THEN
          v_name := public.waves_company_member_name(NEW.member_id);
          PERFORM public.waves_company_notify(NEW.group_id,
            public.waves_company_approvers(NEW.group_id, NEW.member_id), NEW.created_by,
            'company_claim_submitted', v_name || ' submitted an expense', 'Waiting for your approval',
            v_facts || jsonb_build_object('name', v_name), 'company_claim_submitted:' || NEW.id || ':' || NEW.updated_seq);
        ELSIF TG_OP = 'UPDATE' THEN
          v_kind := CASE NEW.status WHEN 'approved' THEN 'company_claim_approved' ELSE 'company_claim_rejected' END;
          PERFORM public.waves_company_notify(NEW.group_id, ARRAY[NEW.member_id], NEW.reviewed_by, v_kind,
            CASE NEW.status WHEN 'approved' THEN 'Your expense was approved' ELSE 'Your expense was declined' END,
            v_desc, v_facts, v_kind || ':' || NEW.id || ':' || NEW.updated_seq);
        END IF;
      ELSIF NEW.member_id IS NOT NULL AND NEW.status = 'approved'
            AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'approved')
            AND (NEW.entry_kind IN ('advance', 'wages', 'wage_payment')
                 OR (NEW.entry_kind = 'reimbursement' AND NEW.direction = 'company_to_employee')) THEN
        v_kind := CASE WHEN NEW.entry_kind = 'reimbursement' THEN 'company_claim_reimbursed' ELSE 'company_payment' END;
        PERFORM public.waves_company_notify(NEW.group_id, ARRAY[NEW.member_id], NEW.updated_by, v_kind,
          CASE WHEN v_kind = 'company_payment' THEN 'A payment was recorded for you' ELSE 'You were reimbursed' END,
          'Tap to open', v_facts, v_kind || ':' || NEW.id);
      END IF;

    -- tasks ----------------------------------------------------------------
    ELSIF TG_TABLE_NAME = 'company_work_tasks' THEN
      v_facts := jsonb_build_object('description', NEW.title);
      IF TG_OP = 'INSERT' THEN
        v_to := ARRAY[NEW.member_id] || NEW.helper_ids;
      ELSE
        v_to := (CASE WHEN NEW.member_id IS DISTINCT FROM OLD.member_id THEN ARRAY[NEW.member_id] ELSE '{}'::uuid[] END)
                || ARRAY(SELECT h FROM unnest(NEW.helper_ids) h WHERE h <> ALL (OLD.helper_ids));
      END IF;
      IF cardinality(v_to) > 0 THEN
        PERFORM public.waves_company_notify(NEW.group_id, v_to, NEW.created_by, 'company_task_assigned',
          'You were given a task', NEW.title, v_facts, 'company_task_assigned:' || NEW.id || ':' || NEW.updated_seq);
      END IF;
      IF TG_OP = 'UPDATE' AND NEW.status IS DISTINCT FROM OLD.status AND NEW.status IN ('done', 'blocked') THEN
        -- Whoever assigned it hears; if that is the assignee themself, the owners do.
        v_kind := 'company_task_' || NEW.status;
        PERFORM public.waves_company_notify(NEW.group_id,
          CASE WHEN NEW.created_by = NEW.member_id THEN public.waves_company_owners(NEW.group_id)
               ELSE ARRAY[NEW.created_by] END,
          NEW.member_id, v_kind,
          CASE NEW.status WHEN 'done' THEN 'A task was finished' ELSE 'A task is blocked' END,
          NEW.title, v_facts, v_kind || ':' || NEW.id || ':' || NEW.updated_seq);
      END IF;

    -- calendar -------------------------------------------------------------
    ELSIF TG_TABLE_NAME = 'company_events' THEN
      IF TG_OP = 'INSERT'
         OR NEW.title IS DISTINCT FROM OLD.title OR NEW.day IS DISTINCT FROM OLD.day
         OR NEW.at_time IS DISTINCT FROM OLD.at_time THEN
        v_to := NEW.people;
      ELSE
        v_to := ARRAY(SELECT p FROM unnest(NEW.people) p WHERE p <> ALL (OLD.people));
      END IF;
      IF cardinality(v_to) > 0 THEN
        PERFORM public.waves_company_notify(NEW.group_id, v_to, NEW.created_by, 'company_event',
          'Calendar: ' || NEW.title, to_char(NEW.day, 'DD Mon') || COALESCE(' ' || NEW.at_time, ''),
          jsonb_build_object('description', NEW.title), 'company_event:' || NEW.id || ':' || NEW.updated_seq);
      END IF;

    -- estimates and bills --------------------------------------------------
    ELSIF TG_TABLE_NAME = 'company_documents' THEN
      v_facts := jsonb_build_object('description', NEW.customer_name, 'amount', NEW.total_minor::text, 'currency', NEW.currency);
      IF NEW.doc_type = 'estimate' THEN
        v_kind := 'company_estimate_' || NEW.status;
        PERFORM public.waves_company_notify(NEW.group_id,
          ARRAY[NEW.created_by] || public.waves_company_owners(NEW.group_id), NEW.updated_by, v_kind,
          'Estimate ' || NEW.status, NEW.customer_name, v_facts, v_kind || ':' || NEW.id || ':' || NEW.updated_seq);
      ELSE
        PERFORM public.waves_company_notify(NEW.group_id, ARRAY[NEW.created_by], NEW.updated_by,
          'company_bill_paid', 'A bill was paid in full', NEW.customer_name, v_facts,
          'company_bill_paid:' || NEW.id || ':' || NEW.updated_seq);
      END IF;

    -- complaints (tickets) -------------------------------------------------
    ELSIF TG_TABLE_NAME = 'company_tickets' THEN
      v_facts := jsonb_build_object('description', NEW.title);
      IF TG_OP = 'INSERT' OR NEW.assignee_member_id IS DISTINCT FROM OLD.assignee_member_id THEN
        PERFORM public.waves_company_notify(NEW.group_id, ARRAY[NEW.assignee_member_id], NEW.updated_by,
          'company_ticket_assigned', 'A complaint was assigned to you', NEW.title, v_facts,
          'company_ticket_assigned:' || NEW.id || ':' || NEW.updated_seq);
      END IF;
      IF TG_OP = 'UPDATE' AND NEW.status IN ('resolved', 'closed') AND OLD.status NOT IN ('resolved', 'closed') THEN
        PERFORM public.waves_company_notify(NEW.group_id, ARRAY[NEW.created_by], NEW.updated_by,
          'company_ticket_resolved', 'Your complaint was resolved', NEW.title, v_facts,
          'company_ticket_resolved:' || NEW.id || ':' || NEW.updated_seq);
      END IF;

    -- vendors --------------------------------------------------------------
    ELSIF TG_TABLE_NAME = 'company_vendor_entries' THEN
      SELECT v.member_id, v.name, v.added_by INTO v_vendor, v_vname, v_added
        FROM public.company_vendors v WHERE v.id = NEW.vendor_id AND v.deleted_at IS NULL;
      IF FOUND THEN
        v_cur   := (SELECT g.default_currency FROM public.groups g WHERE g.id = NEW.group_id);
        v_facts := jsonb_build_object('amount', NEW.amount::text, 'currency', v_cur, 'name', v_vname);
        -- Who runs this vendor on the company side: every owner and whoever added the vendor.
        v_to    := public.waves_company_owners(NEW.group_id)
                   || ARRAY(SELECT m.id FROM public.group_members m WHERE m.id = v_added AND m.role::text = 'manager');
        v_link  := 'waves://group/' || NEW.group_id::text || '/company-vendor-line?entryId=' || NEW.id::text;
        IF TG_OP = 'INSERT' THEN
          IF NEW.kind = 'bill' THEN
            PERFORM public.waves_company_notify(NEW.group_id, v_to, NEW.created_by,
              'company_vendor_bill_submitted', v_vname || ' sent a bill', 'Waiting for your confirmation', v_facts,
              'company_vendor_bill_submitted:' || NEW.id || ':' || NEW.updated_seq, v_link);
          ELSIF v_vendor IS NOT NULL THEN
            PERFORM public.waves_company_notify(NEW.group_id, ARRAY[v_vendor], NEW.created_by,
              'company_vendor_payment', 'A payment was recorded for you', 'Tap to open',
              v_facts, 'company_vendor_payment:' || NEW.id);
          END IF;
        ELSE
          IF NEW.kind = 'bill' AND OLD.status = 'pending' AND NEW.status IN ('approved', 'rejected') AND v_vendor IS NOT NULL THEN
            v_kind := CASE NEW.status WHEN 'approved' THEN 'company_vendor_bill_confirmed' ELSE 'company_vendor_bill_rejected' END;
            PERFORM public.waves_company_notify(NEW.group_id, ARRAY[v_vendor], NEW.reviewed_by, v_kind,
              CASE NEW.status WHEN 'approved' THEN 'Your bill was confirmed' ELSE 'Your bill was declined' END,
              COALESCE(NEW.review_note, 'Tap to open'), v_facts || jsonb_build_object('note', COALESCE(NEW.review_note, '')),
              v_kind || ':' || NEW.id || ':' || NEW.updated_seq, v_link);
          END IF;
          IF NEW.kind <> 'bill' AND NEW.received_at IS NOT NULL AND OLD.received_at IS NULL THEN
            PERFORM public.waves_company_notify(NEW.group_id, ARRAY(SELECT x FROM unnest(v_to) x WHERE x = NEW.created_by), v_vendor,
              'company_vendor_payment_received', v_vname || ' received the payment', 'Tap to open', v_facts,
              'company_vendor_payment_received:' || NEW.id, v_link);
          END IF;
          IF NEW.kind <> 'bill' AND NEW.deleted_at IS NOT NULL AND OLD.deleted_at IS NULL AND v_vendor IS NOT NULL THEN
            PERFORM public.waves_company_notify(NEW.group_id, ARRAY[v_vendor], NULL,
              'company_vendor_payment_voided', 'A payment to you was cancelled', 'Tap to open', v_facts,
              'company_vendor_payment_voided:' || NEW.id || ':' || NEW.updated_seq,
              'waves://group/' || NEW.group_id::text);
          END IF;
          IF NEW.kind <> 'bill' AND NEW.disputed_at IS NOT NULL AND OLD.disputed_at IS NULL THEN
            PERFORM public.waves_company_notify(NEW.group_id, v_to, v_vendor,
              'company_vendor_payment_disputed', v_vname || ' says a payment was not received', COALESCE(NEW.dispute_note, 'Tap to open'),
              v_facts || jsonb_build_object('note', COALESCE(NEW.dispute_note, '')),
              'company_vendor_payment_disputed:' || NEW.id, v_link);
          END IF;
          IF NEW.kind = 'bill' AND NEW.replied_at IS NOT NULL AND OLD.replied_at IS NULL THEN
            PERFORM public.waves_company_notify(NEW.group_id, v_to, v_vendor,
              'company_vendor_bill_reply', v_vname || ' replied about a declined bill', COALESCE(NEW.reply_note, 'Tap to open'),
              v_facts || jsonb_build_object('note', COALESCE(NEW.reply_note, '')),
              'company_vendor_bill_reply:' || NEW.id || ':' || NEW.updated_seq, v_link);
          END IF;
          IF NEW.kind = 'bill' AND NEW.last_reminded_at IS NOT NULL AND OLD.last_reminded_at IS DISTINCT FROM NEW.last_reminded_at THEN
            PERFORM public.waves_company_notify(NEW.group_id, v_to, v_vendor,
              'company_vendor_bill_remind', v_vname || ' is asking about a bill', 'Tap to open',
              v_facts || jsonb_build_object('amount', COALESCE((SELECT b.remaining FROM public.waves_company_vendor_open_bills(NEW.group_id) b WHERE b.id = NEW.id), NEW.amount)::text),
              'company_vendor_bill_remind:' || NEW.id || ':' || NEW.updated_seq, v_link);
          END IF;
        END IF;
      END IF;
    ELSIF TG_TABLE_NAME = 'company_vendor_orders' THEN
      SELECT v.member_id, v.name INTO v_vendor, v_vname FROM public.company_vendors v WHERE v.id = NEW.vendor_id;
      IF TG_OP = 'INSERT' THEN
        IF v_vendor IS NOT NULL THEN
          PERFORM public.waves_company_notify(NEW.group_id, ARRAY[v_vendor], NEW.created_by,
            'company_vendor_order', 'You have a new order', 'Order #' || NEW.order_no, '{}'::jsonb,
            'company_vendor_order:' || NEW.id);
        END IF;
      ELSE
        -- The vendor answered or delivered: whoever sent the order hears.
        v_kind := 'company_vendor_order_' || NEW.status;
        PERFORM public.waves_company_notify(NEW.group_id,
          ARRAY(SELECT m.id FROM public.group_members m WHERE m.id = NEW.created_by AND m.role::text IN ('admin', 'manager')), v_vendor, v_kind,
          v_vname || ' updated your order', 'Order #' || NEW.order_no,
          jsonb_build_object('name', COALESCE(v_vname, ''), 'count', NEW.order_no::text),
          v_kind || ':' || NEW.id || ':' || NEW.updated_seq,
          'waves://group/' || NEW.group_id::text || '/company-vendor-order-detail?orderId=' || NEW.id::text);
      END IF;
    END IF;
  EXCEPTION WHEN OTHERS THEN
    -- A notification must never undo the write that caused it.
    RAISE WARNING 'waves_company_notify_trigger %: %', TG_TABLE_NAME, SQLERRM;
  END;
  RETURN NULL;
END
$$;

REVOKE ALL ON FUNCTION public.waves_company_notify_trigger() FROM PUBLIC, anon, authenticated;

-- ── triggers: bills, and the vendor's own changes ─────────────────────────
DROP TRIGGER zz_company_vendor_entries_notify_ins ON public.company_vendor_entries;
CREATE TRIGGER zz_company_vendor_entries_notify_ins AFTER INSERT ON public.company_vendor_entries
  FOR EACH ROW WHEN (NEW.deleted_at IS NULL AND ((NEW.kind IN ('advance', 'payment') AND NEW.status = 'approved')
                                                 OR (NEW.kind = 'bill' AND NEW.status = 'pending')))
  EXECUTE FUNCTION public.waves_company_notify_trigger();
CREATE TRIGGER zz_company_vendor_entries_notify_upd AFTER UPDATE ON public.company_vendor_entries
  FOR EACH ROW WHEN ((NEW.deleted_at IS NULL AND (OLD.status IS DISTINCT FROM NEW.status
                      OR OLD.received_at IS DISTINCT FROM NEW.received_at OR OLD.disputed_at IS DISTINCT FROM NEW.disputed_at
                      OR OLD.replied_at IS DISTINCT FROM NEW.replied_at OR OLD.last_reminded_at IS DISTINCT FROM NEW.last_reminded_at))
                     OR (NEW.deleted_at IS NOT NULL AND OLD.deleted_at IS NULL AND NEW.kind <> 'bill'))
  EXECUTE FUNCTION public.waves_company_notify_trigger();
CREATE TRIGGER zz_company_vendor_orders_notify_upd AFTER UPDATE ON public.company_vendor_orders
  FOR EACH ROW WHEN (NEW.deleted_at IS NULL AND OLD.status IS DISTINCT FROM NEW.status AND NEW.status IN ('accepted', 'rejected', 'delivered'))
  EXECUTE FUNCTION public.waves_company_notify_trigger();

-- ── the daily reminder job ────────────────────────────────────────────────
-- Who hears about which unpaid confirmed bill today (company side only: owners hear all, a manager the vendors they added).
-- Due tomorrow, or overdue by exactly 1, 7 or 30 days. Never a vendor or a client.
CREATE OR REPLACE FUNCTION public.waves_company_vendor_reminder_rows(p_group_id uuid, p_day date)
 RETURNS TABLE(member_id uuid, bill_id uuid, vendor_name text, amount bigint, kind text, days integer)
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public','pg_temp' AS $$
 WITH due AS (
  SELECT b.id, b.remaining, v.name, v.added_by,
         CASE WHEN b.due_on = p_day + 1 THEN 'company_vendor_bill_due' ELSE 'company_vendor_bill_overdue' END AS kind,
         p_day - b.due_on AS days
    FROM public.waves_company_vendor_open_bills(p_group_id) b
    JOIN public.company_vendors v ON v.id = b.vendor_id AND v.deleted_at IS NULL
   WHERE b.due_on IS NOT NULL AND (b.due_on = p_day + 1 OR p_day - b.due_on IN (1, 7, 30)))
 SELECT m.id, due.id, due.name, due.remaining, due.kind, due.days
   FROM due JOIN public.group_members m ON m.group_id = p_group_id AND m.profile_id IS NOT NULL
    AND m.left_at IS NULL AND m.removed_at IS NULL AND m.merged_into_member_id IS NULL
    AND (m.role::text = 'admin' OR (m.role::text = 'manager' AND m.id = due.added_by));
$$;

-- Runs hourly; a company is handled in the hour its own clock reads 9. More than 5 lines for one person become one summary.
CREATE OR REPLACE FUNCTION public.waves_company_daily_reminders(p_now timestamptz DEFAULT now()) RETURNS integer
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','pg_temp' AS $$
DECLARE g record; r record; b record; v_day date; v_sent integer := 0;
BEGIN
 FOR g IN SELECT x.id, x.default_currency, x.time_zone FROM public.groups x
           WHERE x.type = 'company' AND x.deleted_at IS NULL AND x.suspended_at IS NULL LOOP
  BEGIN
   -- Inside the guard: one company with a bad time zone must not stop the rest.
   IF extract(hour FROM p_now AT TIME ZONE g.time_zone) <> 9 THEN CONTINUE; END IF;
   v_day := (p_now AT TIME ZONE g.time_zone)::date;
   FOR r IN SELECT t.member_id, count(*) AS n FROM public.waves_company_vendor_reminder_rows(g.id, v_day) t GROUP BY t.member_id LOOP
    IF r.n > 5 THEN
     PERFORM public.waves_company_notify(g.id, ARRAY[r.member_id], NULL, 'company_vendor_bills_summary',
       r.n || ' vendor bills need attention', 'Due soon or overdue', jsonb_build_object('count', r.n::text),
       'company_vendor_bills_summary:' || g.id || ':' || v_day, 'waves://group/' || g.id::text);
     v_sent := v_sent + 1;
    ELSE
     FOR b IN SELECT * FROM public.waves_company_vendor_reminder_rows(g.id, v_day) t WHERE t.member_id = r.member_id LOOP
      PERFORM public.waves_company_notify(g.id, ARRAY[r.member_id], NULL, b.kind,
        CASE b.kind WHEN 'company_vendor_bill_due' THEN b.vendor_name || '''s bill is due tomorrow' ELSE b.vendor_name || '''s bill is overdue' END,
        'Tap to open',
        jsonb_build_object('name', b.vendor_name, 'amount', b.amount::text, 'currency', g.default_currency, 'count', abs(b.days)::text),
        b.kind || ':' || b.bill_id || ':' || v_day,
        'waves://group/' || g.id::text || '/company-vendor-line?entryId=' || b.bill_id::text);
      v_sent := v_sent + 1;
     END LOOP;
    END IF;
   END LOOP;
  EXCEPTION WHEN OTHERS THEN
   -- One broken company must not stop the others.
   RAISE WARNING 'waves_company_daily_reminders %: %', g.id, SQLERRM;
  END;
 END LOOP;
 RETURN v_sent;
END $$;

REVOKE ALL ON FUNCTION public.waves_company_vendor_reminder_rows(uuid, date), public.waves_company_daily_reminders(timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.waves_company_vendor_reminder_rows(uuid, date), public.waves_company_daily_reminders(timestamptz) TO service_role;

-- Guarded like the other schedules: a local stack has no pg_cron. Hourly, so each company is reached at its own 9 am.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    PERFORM cron.unschedule('waves-company-daily-reminders')
      WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'waves-company-daily-reminders');
    PERFORM cron.schedule('waves-company-daily-reminders', '5 * * * *', $cron$SELECT public.waves_company_daily_reminders();$cron$);
  END IF;
END
$$;
