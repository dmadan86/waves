-- prod function definitions before company migrations 2027-03-01..07 (backup 2026-12-04)

-- waves_company_attendance_set(p_group_id uuid, p_member_id uuid, p_day date, p_status text, p_note text)
CREATE OR REPLACE FUNCTION public.waves_company_attendance_set(p_group_id uuid, p_member_id uuid, p_day date, p_status text, p_note text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE v_me uuid; v_note text:=nullif(btrim(coalesce(p_note,'')),'');
BEGIN
 v_me:=public.waves_company_actor(p_group_id);
 IF NOT public.is_group_admin(p_group_id) AND NOT public.waves_company_team(p_group_id,p_member_id) THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 IF p_day IS NULL OR p_day>current_date+1 OR p_day<current_date-400 THEN RAISE EXCEPTION 'INVALID_DATA: day'; END IF;
 IF p_status IS NOT NULL AND p_status NOT IN ('present','half','absent') THEN RAISE EXCEPTION 'INVALID_DATA: status'; END IF;
 IF length(coalesce(v_note,''))>200 THEN RAISE EXCEPTION 'INVALID_DATA: note'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.group_members WHERE id=p_member_id AND group_id=p_group_id AND role::text='member' AND left_at IS NULL AND removed_at IS NULL AND merged_into_member_id IS NULL) THEN RAISE EXCEPTION 'UNKNOWN_MEMBER' USING ERRCODE='insufficient_privilege'; END IF;
 IF p_status IS NULL THEN
  UPDATE public.company_attendance SET deleted_at=now(),updated_at=now(),marked_by=v_me WHERE group_id=p_group_id AND member_id=p_member_id AND day=p_day AND deleted_at IS NULL;
 ELSE
  INSERT INTO public.company_attendance(group_id,member_id,day,status,note,marked_by) VALUES(p_group_id,p_member_id,p_day,p_status,v_note,v_me)
  ON CONFLICT(group_id,member_id,day) DO UPDATE SET status=EXCLUDED.status,note=EXCLUDED.note,marked_by=v_me,deleted_at=NULL,updated_at=now();
 END IF;
END $function$;

-- waves_company_doc_payment(p_doc_id uuid, p_payment_id uuid, p_amount bigint, p_paid_on date)
CREATE OR REPLACE FUNCTION public.waves_company_doc_payment(p_doc_id uuid, p_payment_id uuid, p_amount bigint, p_paid_on date)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE r public.company_documents%ROWTYPE; v_me uuid; v_paid bigint;
BEGIN
 SELECT * INTO r FROM public.company_documents WHERE id = p_doc_id FOR UPDATE;
 IF NOT FOUND OR r.deleted_at IS NOT NULL THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE = 'insufficient_privilege'; END IF;
 v_me := public.waves_company_actor(r.group_id);
 IF NOT public.waves_company_paid_visible(r.group_id, r.created_by) THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE = 'insufficient_privilege'; END IF;
 IF r.doc_type <> 'bill' OR p_payment_id IS NULL OR p_amount IS NULL OR p_amount <= 0 OR p_paid_on IS NULL THEN RAISE EXCEPTION 'INVALID_DATA'; END IF;
 IF EXISTS(SELECT 1 FROM jsonb_array_elements(r.payments) p WHERE p->>'id' = p_payment_id::text) THEN RETURN; END IF;
 v_paid := r.paid_minor + p_amount;
 IF v_paid > r.total_minor THEN RAISE EXCEPTION 'OVERPAID'; END IF;
 UPDATE public.company_documents SET payments = payments || jsonb_build_array(jsonb_build_object('id', p_payment_id, 'amountMinor', p_amount, 'paidOn', p_paid_on)),
  paid_minor = v_paid, status = CASE WHEN v_paid < total_minor THEN 'part_paid' ELSE 'paid' END,
  version = version + 1, updated_by = v_me, updated_at = now() WHERE id = p_doc_id;
END $function$;

-- waves_company_doc_save(p_group_id uuid, p_doc_id uuid, p_data jsonb)
CREATE OR REPLACE FUNCTION public.waves_company_doc_save(p_group_id uuid, p_doc_id uuid, p_data jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE v_me uuid; v_role text; r public.company_documents%ROWTYPE; it jsonb; v_type text; v_disc bigint; v_total bigint;
 v_client uuid; v_date text; v_name text; v_phone text; v_notes text; v_cur character(3); v_n integer; v_status text;
 v_inq uuid; v_eff_client uuid; v_eff_inq uuid;
BEGIN
 v_me := public.waves_company_actor(p_group_id);
 SELECT role::text INTO v_role FROM public.group_members WHERE id = v_me;
 IF v_role NOT IN ('admin','manager') THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE = 'insufficient_privilege'; END IF;
 IF p_doc_id IS NULL OR jsonb_typeof(p_data) IS DISTINCT FROM 'object' OR EXISTS(SELECT 1 FROM jsonb_object_keys(p_data) k
  WHERE k NOT IN ('docType','customerName','customerPhone','docDate','items','discountMinor','notes','clientId','inquiryId')) THEN RAISE EXCEPTION 'INVALID_DATA'; END IF;
 v_type := p_data->>'docType'; v_name := btrim(coalesce(p_data->>'customerName','')); v_phone := nullif(btrim(coalesce(p_data->>'customerPhone','')),'');
 v_notes := nullif(btrim(coalesce(p_data->>'notes','')),''); v_date := p_data->>'docDate';
 IF v_type NOT IN ('estimate','bill') OR v_name = '' OR length(v_name) > 120 OR length(coalesce(v_phone,'')) > 32 OR length(coalesce(v_notes,'')) > 1000
  OR coalesce(v_date,'') !~ '^\d{4}-\d{2}-\d{2}$' OR coalesce(p_data->>'discountMinor','0') !~ '^\d{1,16}$' THEN RAISE EXCEPTION 'INVALID_DATA'; END IF;
 v_disc := coalesce(p_data->>'discountMinor','0')::bigint;
 BEGIN v_client := nullif(p_data->>'clientId','')::uuid; EXCEPTION WHEN invalid_text_representation THEN RAISE EXCEPTION 'INVALID_DATA: client'; END;
 BEGIN v_inq := nullif(p_data->>'inquiryId','')::uuid; EXCEPTION WHEN invalid_text_representation THEN RAISE EXCEPTION 'INVALID_DATA: inquiry'; END;
 IF v_client IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.company_clients WHERE id = v_client AND group_id = p_group_id AND deleted_at IS NULL AND public.waves_company_client_visible(p_group_id, id)) THEN RAISE EXCEPTION 'INVALID_DATA: client'; END IF;
 it := public.waves_company_doc_items(p_data->'items');
 IF v_disc >= (it->>'subtotal')::bigint THEN RAISE EXCEPTION 'INVALID_DATA: discount'; END IF;
 v_total := (it->>'subtotal')::bigint - v_disc;
 PERFORM 1 FROM public.groups WHERE id = p_group_id FOR UPDATE;
 SELECT * INTO r FROM public.company_documents WHERE id = p_doc_id;
 IF FOUND THEN
  IF r.group_id <> p_group_id OR r.deleted_at IS NOT NULL OR NOT public.waves_company_paid_visible(r.group_id, r.created_by) THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE = 'insufficient_privilege'; END IF;
  IF r.doc_type <> v_type THEN RAISE EXCEPTION 'DOC_TYPE_IMMUTABLE'; END IF;
  IF r.converted_to IS NOT NULL THEN RAISE EXCEPTION 'ALREADY_CONVERTED'; END IF;
  IF r.doc_type = 'bill' AND v_total < r.paid_minor THEN RAISE EXCEPTION 'TOTAL_BELOW_PAID'; END IF;
  v_status := CASE WHEN r.doc_type = 'estimate' THEN r.status WHEN r.paid_minor = 0 THEN 'unpaid' WHEN r.paid_minor < v_total THEN 'part_paid' ELSE 'paid' END;
  v_eff_client := CASE WHEN p_data ? 'clientId' THEN v_client ELSE r.client_id END;
  v_eff_inq := CASE WHEN p_data ? 'inquiryId' THEN v_inq ELSE r.inquiry_id END;
  -- An inquiry must belong to the document's client: an explicit mismatch is refused, a stale link (client changed) is cleared.
  IF v_eff_inq IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.company_inquiries WHERE id = v_eff_inq AND group_id = p_group_id AND deleted_at IS NULL AND client_id IS NOT DISTINCT FROM v_eff_client) THEN
   IF p_data ? 'inquiryId' THEN RAISE EXCEPTION 'INVALID_DATA: inquiry'; END IF;
   v_eff_inq := NULL;
  END IF;
  UPDATE public.company_documents SET customer_name = v_name, customer_phone = v_phone, doc_date = v_date::date, items = it->'items',
   discount_minor = v_disc, total_minor = v_total, notes = v_notes, status = v_status, client_id = v_eff_client, inquiry_id = v_eff_inq, version = version + 1, updated_by = v_me, updated_at = now() WHERE id = p_doc_id;
  RETURN p_doc_id;
 END IF;
 IF v_inq IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.company_inquiries WHERE id = v_inq AND group_id = p_group_id AND deleted_at IS NULL AND client_id IS NOT DISTINCT FROM v_client) THEN RAISE EXCEPTION 'INVALID_DATA: inquiry'; END IF;
 SELECT default_currency INTO v_cur FROM public.groups WHERE id = p_group_id;
 SELECT coalesce(max(number), 0) + 1 INTO v_n FROM public.company_documents WHERE group_id = p_group_id AND doc_type = v_type;
 INSERT INTO public.company_documents(id, group_id, doc_type, number, customer_name, customer_phone, doc_date, items, discount_minor, total_minor, currency, notes, status, created_by, updated_by, client_id, inquiry_id)
 VALUES(p_doc_id, p_group_id, v_type, v_n, v_name, v_phone, v_date::date, it->'items', v_disc, v_total, v_cur, v_notes, CASE WHEN v_type = 'estimate' THEN 'draft' ELSE 'unpaid' END, v_me, v_me, v_client, v_inq);
 RETURN p_doc_id;
END $function$;

-- waves_company_employment_guard()
CREATE OR REPLACE FUNCTION public.waves_company_employment_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
 IF current_user IN ('anon','authenticated') AND (NEW.employment_ended_on IS DISTINCT FROM OLD.employment_ended_on OR NEW.employment_note IS DISTINCT FROM OLD.employment_note) THEN
  RAISE EXCEPTION 'FORBIDDEN_COLUMN: use the employment RPC' USING ERRCODE='insufficient_privilege'; END IF;
 IF OLD.employment_ended_on IS NOT NULL AND NEW.employment_ended_on IS NOT NULL AND (NEW.left_at IS NULL OR NEW.removed_at IS NULL) THEN
  RAISE EXCEPTION 'NOT_EMPLOYED: mark them as employed first' USING ERRCODE='check_violation'; END IF;
 RETURN NEW;
END $function$;

-- waves_company_employment_set(p_group_id uuid, p_member_id uuid, p_employed boolean, p_ended_on date, p_note text, p_clear_employee_id boolean, p_new_employee_id text)
CREATE OR REPLACE FUNCTION public.waves_company_employment_set(p_group_id uuid, p_member_id uuid, p_employed boolean, p_ended_on date DEFAULT NULL::date, p_note text DEFAULT NULL::text, p_clear_employee_id boolean DEFAULT false, p_new_employee_id text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE me uuid; t public.group_members%ROWTYPE; v_note text:=nullif(btrim(coalesce(p_note,'')),''); v_day date:=coalesce(p_ended_on,current_date);
BEGIN
 me:=public.waves_company_actor(p_group_id);
 IF p_employed IS NULL THEN RAISE EXCEPTION 'INVALID_DATA'; END IF;
 PERFORM 1 FROM public.groups WHERE id=p_group_id FOR UPDATE;
 SELECT * INTO t FROM public.group_members WHERE id=p_member_id AND group_id=p_group_id AND merged_into_member_id IS NULL FOR UPDATE;
 IF NOT FOUND OR t.role::text NOT IN ('member','manager') THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 IF t.id=me THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 IF NOT coalesce(public.is_group_admin(p_group_id) OR (t.role::text='member' AND t.manager_id=me AND EXISTS(SELECT 1 FROM public.group_members WHERE id=me AND role::text='manager')),false) THEN
  RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 IF p_employed THEN
  IF t.left_at IS NULL AND t.removed_at IS NULL THEN RETURN; END IF;
  UPDATE public.group_members SET left_at=NULL,removed_at=NULL,removed_by=NULL,employment_ended_on=NULL,employment_note=NULL,updated_at=now(),
   employee_id=CASE WHEN p_clear_employee_id THEN NULL WHEN p_new_employee_id IS NOT NULL THEN btrim(p_new_employee_id) ELSE employee_id END,
   manager_id=CASE WHEN manager_id IS NOT NULL AND public.waves_company_manager_ok(p_group_id,manager_id) THEN manager_id END
   WHERE id=t.id;
  RETURN;
 END IF;
 IF t.left_at IS NOT NULL OR t.removed_at IS NOT NULL THEN RETURN; END IF;
 IF v_day>current_date OR v_day<current_date-3650 OR length(coalesce(v_note,''))>200 THEN RAISE EXCEPTION 'INVALID_DATA' USING ERRCODE='check_violation'; END IF;
 IF t.role::text='manager' THEN
  IF (public.waves_company_pool_balance(p_group_id,t.id)->>'balance')::numeric<>0 THEN RAISE EXCEPTION 'MANAGER_HAS_POOL'; END IF;
  UPDATE public.group_members SET manager_id=NULL,updated_at=now() WHERE group_id=p_group_id AND manager_id=t.id;
  UPDATE public.invites SET revoked_at=now() WHERE group_id=p_group_id AND company_manager_id=t.id AND revoked_at IS NULL;
 END IF;
 UPDATE public.group_members SET left_at=now(),removed_at=now(),removed_by=public.waves_current_profile_id(),employment_ended_on=v_day,employment_note=v_note,updated_at=now() WHERE id=t.id;
EXCEPTION WHEN unique_violation THEN RAISE EXCEPTION 'EMPLOYEE_ID_TAKEN' USING ERRCODE='check_violation';
END $function$;

-- waves_company_member_rate_set(p_group_id uuid, p_member_id uuid, p_daily_rate_minor bigint)
CREATE OR REPLACE FUNCTION public.waves_company_member_rate_set(p_group_id uuid, p_member_id uuid, p_daily_rate_minor bigint)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
 PERFORM public.waves_company_actor(p_group_id);
 IF NOT public.is_group_admin(p_group_id) AND NOT public.waves_company_team(p_group_id,p_member_id) THEN RAISE EXCEPTION 'ADMIN_ONLY' USING ERRCODE = 'insufficient_privilege'; END IF;
 UPDATE public.group_members SET daily_rate_minor=p_daily_rate_minor, updated_at=now()
 WHERE id=p_member_id AND group_id=p_group_id AND left_at IS NULL;
 IF NOT FOUND THEN RAISE EXCEPTION 'UNKNOWN_MEMBER' USING ERRCODE = 'insufficient_privilege'; END IF;
 -- group_members_stamp_seq stamps this update just like all membership changes.
END $function$;

-- waves_company_notify(p_group_id uuid, p_members uuid[], p_actor_member uuid, p_kind text, p_title text, p_body text, p_facts jsonb, p_key text)
CREATE OR REPLACE FUNCTION public.waves_company_notify(p_group_id uuid, p_members uuid[], p_actor_member uuid, p_kind text, p_title text, p_body text, p_facts jsonb, p_key text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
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
      'waves://group/' || p_group_id::text,
      jsonb_build_object('group', COALESCE(v_group_name, ''), 'counterparty', COALESCE(v_actor_name, ''))
        || COALESCE(p_facts, '{}'::jsonb),
      p_key || ':' || r.profile_id::text);
  END LOOP;
END
$function$;

-- waves_company_notify_trigger()
CREATE OR REPLACE FUNCTION public.waves_company_notify_trigger()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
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

    -- vendors (only a vendor with a login can be told) ---------------------
    ELSIF TG_TABLE_NAME = 'company_vendor_entries' THEN
      SELECT v.member_id INTO v_vendor FROM public.company_vendors v WHERE v.id = NEW.vendor_id;
      IF v_vendor IS NOT NULL THEN
        PERFORM public.waves_company_notify(NEW.group_id, ARRAY[v_vendor], NEW.created_by,
          'company_vendor_payment', 'A payment was recorded for you', 'Tap to open',
          jsonb_build_object('amount', NEW.amount::text, 'currency', (SELECT g.default_currency FROM public.groups g WHERE g.id = NEW.group_id)),
          'company_vendor_payment:' || NEW.id);
      END IF;
    ELSIF TG_TABLE_NAME = 'company_vendor_orders' THEN
      SELECT v.member_id INTO v_vendor FROM public.company_vendors v WHERE v.id = NEW.vendor_id;
      IF v_vendor IS NOT NULL THEN
        PERFORM public.waves_company_notify(NEW.group_id, ARRAY[v_vendor], NEW.created_by,
          'company_vendor_order', 'You have a new order', 'Order #' || NEW.order_no, '{}'::jsonb,
          'company_vendor_order:' || NEW.id);
      END IF;
    END IF;
  EXCEPTION WHEN OTHERS THEN
    -- A notification must never undo the write that caused it.
    RAISE WARNING 'waves_company_notify_trigger %: %', TG_TABLE_NAME, SQLERRM;
  END;
  RETURN NULL;
END
$function$;

-- waves_company_phase3_entry_guard()
CREATE OR REPLACE FUNCTION public.waves_company_phase3_entry_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE rule jsonb; actual numeric; start_on date; end_on date; cover public.company_entries%ROWTYPE;
BEGIN
 IF TG_OP='UPDATE' AND public.waves_company_bookkeeping_update(OLD,NEW) THEN RETURN NEW; END IF;
 IF TG_OP='DELETE' THEN
  IF (OLD.reimbursement_id IS NOT NULL OR OLD.reimbursement_details IS NOT NULL) AND EXISTS(SELECT 1 FROM public.groups WHERE id=OLD.group_id) THEN RAISE EXCEPTION 'ENTRY_REIMBURSED: covered entries are frozen' USING ERRCODE='check_violation'; END IF;
  RETURN OLD;
 END IF;
 -- UPDATE/DELETE already hold a row lock: callers must lock via waves_company_entry_lock first.
 IF TG_OP='INSERT' THEN PERFORM pg_advisory_xact_lock(hashtextextended(NEW.member_id::text,3)); END IF;
 IF TG_OP='UPDATE' AND (OLD.reimbursement_id IS NOT NULL OR OLD.reimbursement_details IS NOT NULL) THEN
  RAISE EXCEPTION 'ENTRY_REIMBURSED: covered entries are frozen' USING ERRCODE='check_violation';
 END IF;
 IF NEW.reimbursement_id IS NOT NULL THEN
  SELECT * INTO cover FROM public.company_entries WHERE id=NEW.reimbursement_id;
  IF cover.id IS NULL OR cover.group_id<>NEW.group_id OR cover.member_id<>NEW.member_id OR ((cover.entry_kind<>'reimbursement' OR cover.reimbursement_details IS NULL) AND cover.entry_kind<>'wage_payment')
   OR current_setting('waves.company_reimburse',true) IS DISTINCT FROM cover.id::text THEN
   RAISE EXCEPTION 'INVALID_REIMBURSEMENT_LINK' USING ERRCODE='check_violation'; END IF;
  NEW.status:=CASE WHEN NEW.entry_kind IN ('expense','allowance') THEN 'reimbursed' ELSE OLD.status END;
  NEW.review_note:=OLD.review_note; NEW.reviewed_by:=OLD.reviewed_by; NEW.reviewed_at:=OLD.reviewed_at;
 END IF;
 IF NEW.reimbursement_details IS NOT NULL THEN
  IF NEW.entry_kind<>'reimbursement' OR NEW.direction<>'company_to_employee' OR current_setting('waves.company_reimburse',true) IS DISTINCT FROM NEW.id::text THEN
   RAISE EXCEPTION 'INVALID_REIMBURSEMENT_LINK' USING ERRCODE='check_violation'; END IF;
  NEW.status:='approved';
 END IF;
 NEW.gstin:=upper(btrim(NEW.gstin));
 IF (NEW.vendor IS NOT NULL OR NEW.gstin IS NOT NULL OR NEW.invoice_no IS NOT NULL OR NEW.gst_rate_bps IS NOT NULL OR NEW.gst_amount_minor IS NOT NULL)
  AND (NEW.entry_kind<>'expense' OR NEW.calc_mode<>'typed' OR NEW.currency<>'INR' OR NOT EXISTS(SELECT 1 FROM public.groups WHERE id=NEW.group_id AND country_code='IN')) THEN
  RAISE EXCEPTION 'GST_NOT_APPLICABLE: GST requires an IN/INR typed expense' USING ERRCODE='check_violation'; END IF;
 IF NOT public.waves_company_gstin_valid(NEW.gstin) THEN RAISE EXCEPTION 'INVALID_GSTIN: invalid format, state code or checksum' USING ERRCODE='check_violation'; END IF;
 IF NEW.calc_mode='distance_rate' THEN
  NEW.amount:=trunc((NEW.distance_km*100*NEW.rate_minor+50)/100)::bigint;
 END IF;
 IF NEW.deleted_at IS NULL AND NOT NEW.paid_by_company AND NEW.entry_kind IN ('expense','allowance') AND NEW.status IN ('submitted','approved','reimbursed') THEN
  -- Bulk status/link updates preserve previously approved claims; settings are prospective.
  IF NEW.reimbursement_id IS NOT NULL THEN RETURN NEW; END IF;
  FOR rule IN SELECT value FROM public.groups g,jsonb_array_elements(g.company_policies->'rules') WHERE g.id=NEW.group_id LOOP
   IF rule->>'type'<>'period_limit' OR rule->>'effect'<>'block' OR rule->>'target'<>(CASE WHEN NEW.entry_kind='allowance' THEN 'allowance' ELSE coalesce(NEW.category,'other') END) THEN CONTINUE; END IF;
   start_on:=CASE WHEN rule->>'period'='month' THEN date_trunc('month',NEW.occurred_on)::date ELSE NEW.occurred_on END;
   end_on:=CASE WHEN rule->>'period'='month' THEN (start_on+interval '1 month')::date ELSE start_on+1 END;
   SELECT coalesce(sum(amount),0)+NEW.amount INTO actual FROM public.company_entries
    WHERE group_id=NEW.group_id AND member_id=NEW.member_id AND id<>NEW.id AND deleted_at IS NULL
    AND status IN ('submitted','approved','reimbursed') AND occurred_on>=start_on AND occurred_on<end_on
    AND CASE WHEN rule->>'target'='allowance' THEN entry_kind='allowance' ELSE entry_kind='expense' AND coalesce(category,'other')=rule->>'target' END;
   IF actual>(rule->>'limitMinor')::numeric THEN RAISE EXCEPTION 'POLICY_BLOCKED: period limit exceeded (rule %)',rule->>'id' USING ERRCODE='check_violation'; END IF;
  END LOOP;
 END IF;
 RETURN NEW;
END $function$;

-- waves_company_phase4_entry_guard()
CREATE OR REPLACE FUNCTION public.waves_company_phase4_entry_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
 IF TG_OP='UPDATE' AND public.waves_company_bookkeeping_update(OLD,NEW) THEN RETURN NEW; END IF;
 IF TG_OP<>'INSERT' AND OLD.entry_kind IN ('allocation','pool_return','pool_adjustment','pool_request','wage_payment') AND NOT (TG_OP='DELETE' AND NOT EXISTS(SELECT 1 FROM public.groups WHERE id=OLD.group_id)) THEN RAISE EXCEPTION 'ENTRY_FROZEN'; END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF;
 IF TG_OP='UPDATE' AND (NEW.funding_manager_id IS DISTINCT FROM OLD.funding_manager_id OR ((OLD.funding_manager_id IS NOT NULL OR OLD.wage_run_id IS NOT NULL) AND (NEW.member_id,NEW.group_id) IS DISTINCT FROM (OLD.member_id,OLD.group_id))) THEN RAISE EXCEPTION 'ENTRY_SCOPE_IMMUTABLE'; END IF;
 IF NEW.project_id IS NOT NULL AND (TG_OP='INSERT' OR NEW.project_id IS DISTINCT FROM OLD.project_id) AND NOT EXISTS(SELECT 1 FROM public.company_projects WHERE id=NEW.project_id AND group_id=NEW.group_id AND archived_at IS NULL AND deleted_at IS NULL) THEN RAISE EXCEPTION 'INVALID_PROJECT'; END IF;
 IF NEW.funding_manager_id IS NOT NULL AND TG_OP='INSERT' AND NOT EXISTS(SELECT 1 FROM public.group_members WHERE id=NEW.funding_manager_id AND group_id=NEW.group_id AND role::text='manager' AND left_at IS NULL AND removed_at IS NULL) THEN RAISE EXCEPTION 'INVALID_MANAGER'; END IF;
 RETURN NEW;
END $function$;

-- waves_company_project_set(p_group_id uuid, p_project_id uuid, p_data jsonb)
CREATE OR REPLACE FUNCTION public.waves_company_project_set(p_group_id uuid, p_project_id uuid, p_data jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
 PERFORM public.waves_company_actor(p_group_id);
 IF NOT public.is_group_admin(p_group_id) THEN RAISE EXCEPTION 'ADMIN_ONLY' USING ERRCODE='insufficient_privilege'; END IF;
 IF p_project_id IS NULL OR jsonb_typeof(p_data) IS DISTINCT FROM 'object' OR EXISTS(SELECT 1 FROM jsonb_object_keys(p_data) k WHERE k NOT IN ('name','budgetMinor','archived')) THEN RAISE EXCEPTION 'INVALID_DATA'; END IF;
 PERFORM 1 FROM public.groups WHERE id=p_group_id FOR UPDATE;
 IF EXISTS(SELECT 1 FROM public.company_projects WHERE id=p_project_id AND group_id<>p_group_id) THEN RAISE EXCEPTION 'NOT_ALLOWED'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.company_projects WHERE id=p_project_id) AND coalesce(btrim(p_data->>'name'),'')='' THEN RAISE EXCEPTION 'INVALID_DATA'; END IF;
 INSERT INTO public.company_projects(id,group_id,name,archived_at) VALUES(p_project_id,p_group_id,btrim(p_data->>'name'),CASE WHEN coalesce((p_data->>'archived')::boolean,false) THEN now() END)
 ON CONFLICT(id) DO UPDATE SET name=coalesce(nullif(btrim(p_data->>'name'),''),company_projects.name),
  archived_at=CASE WHEN p_data ? 'archived' THEN (CASE WHEN (p_data->>'archived')::boolean THEN coalesce(company_projects.archived_at,now()) END) ELSE company_projects.archived_at END,updated_at=now();
 IF p_data ? 'budgetMinor' THEN
  INSERT INTO public.company_project_budgets(project_id,group_id,budget_minor) VALUES(p_project_id,p_group_id,(p_data->>'budgetMinor')::bigint)
  ON CONFLICT(project_id) DO UPDATE SET budget_minor=excluded.budget_minor;
 END IF;
 RETURN p_project_id;
END $function$;

-- waves_company_reimburse(p_group_id uuid, p_reimbursement_id uuid, p_member_id uuid, p_claims jsonb, p_adjustments jsonb, p_cutoff date, p_paid_on date, p_expected_amount_minor bigint, p_note text)
CREATE OR REPLACE FUNCTION public.waves_company_reimburse(p_group_id uuid, p_reimbursement_id uuid, p_member_id uuid, p_claims jsonb, p_adjustments jsonb, p_cutoff date, p_paid_on date, p_expected_amount_minor bigint, p_note text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE actor uuid; existing public.company_entries%ROWTYPE; r public.company_entries%ROWTYPE; item jsonb;
 claims jsonb; ids uuid[]; claim_ids uuid[]; adjustment_ids uuid[]; selected_ids uuid[]; changed_ids uuid[]:='{}'; skipped_ids uuid[];
 claims_minor numeric:=0; credits_minor numeric:=0; payout numeric; request_hash text; currency character(3);
BEGIN
 actor:=public.waves_company_actor(p_group_id);
 IF NOT public.is_group_admin(p_group_id) AND NOT public.waves_company_team(p_group_id,p_member_id) THEN RAISE EXCEPTION 'ADMIN_ONLY' USING ERRCODE='insufficient_privilege'; END IF;
 IF p_reimbursement_id IS NULL OR p_member_id IS NULL OR p_cutoff IS NULL OR p_paid_on IS NULL OR p_expected_amount_minor IS NULL OR p_expected_amount_minor<0
 OR length(p_note)>500 OR jsonb_typeof(p_claims) IS DISTINCT FROM 'array' OR jsonb_typeof(p_adjustments) IS DISTINCT FROM 'array' THEN
  RAISE EXCEPTION 'INVALID_DATA' USING ERRCODE='check_violation'; END IF;
 FOR item IN SELECT value FROM jsonb_array_elements(p_claims||p_adjustments) LOOP
  IF jsonb_typeof(item) IS DISTINCT FROM 'object' OR jsonb_typeof(item->'entryId') IS DISTINCT FROM 'string'
  OR coalesce(item->>'entryId','') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
  OR jsonb_typeof(item->'expectedVersion') IS DISTINCT FROM 'number' OR coalesce(item->>'expectedVersion','') !~ '^[1-9][0-9]{0,9}$'
  OR (item->>'expectedVersion')::numeric>2147483647
  OR EXISTS(SELECT 1 FROM jsonb_object_keys(item) k WHERE k NOT IN ('entryId','expectedVersion')) THEN
   RAISE EXCEPTION 'INVALID_DATA' USING ERRCODE='check_violation'; END IF;
 END LOOP;
 SELECT jsonb_agg(jsonb_build_object('entryId',(value->>'entryId')::uuid,'expectedVersion',(value->>'expectedVersion')::integer) ORDER BY (value->>'entryId')::uuid),array_agg((value->>'entryId')::uuid ORDER BY (value->>'entryId')::uuid)
 INTO claims,selected_ids FROM jsonb_array_elements(p_claims);
 claims:=coalesce(claims,'[]'::jsonb); selected_ids:=coalesce(selected_ids,'{}'::uuid[]);
 SELECT coalesce(array_agg((value->>'entryId')::uuid ORDER BY (value->>'entryId')::uuid),'{}'::uuid[])
 INTO adjustment_ids FROM jsonb_array_elements(p_adjustments);
 ids:=selected_ids||adjustment_ids;
 IF cardinality(ids)<>(SELECT count(DISTINCT id) FROM unnest(ids) id) OR p_reimbursement_id=ANY(ids) THEN RAISE EXCEPTION 'INVALID_DATA' USING ERRCODE='check_violation'; END IF;
 request_hash:=encode(sha256(convert_to(jsonb_build_object('groupId',p_group_id,'memberId',p_member_id,'claims',to_jsonb(selected_ids),'cutoff',p_cutoff,'paidOn',p_paid_on,'expectedAmountMinor',p_expected_amount_minor::text,'note',p_note)::text,'UTF8')),'hex');
 PERFORM pg_advisory_xact_lock(hashtextextended(p_reimbursement_id::text,0));
 SELECT * INTO existing FROM public.company_entries WHERE id=p_reimbursement_id;
 IF FOUND THEN
  IF existing.group_id<>p_group_id THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
  IF existing.reimbursement_details->>'requestHash' IS NOT DISTINCT FROM request_hash THEN RETURN existing.id; END IF;
  RAISE EXCEPTION 'IDEMPOTENCY_CONFLICT: reimbursement ID already used with different payload' USING ERRCODE='check_violation';
 END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(p_member_id::text,3));
 IF NOT EXISTS(SELECT 1 FROM public.group_members WHERE id=p_member_id AND group_id=p_group_id AND role::text<>'vendor') THEN RAISE EXCEPTION 'UNKNOWN_MEMBER' USING ERRCODE='insufficient_privilege'; END IF;
 SELECT default_currency INTO currency FROM public.groups WHERE id=p_group_id AND deleted_at IS NULL FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'GROUP_DELETED' USING ERRCODE='check_violation'; END IF;
 -- Lock selected claims and eligible credits in stable ID order before reading them.
 -- Claim kinds only, so claim locks never overlap the credit locks below (no lock-order cycle); the member advisory lock above serialises credit inserts/approvals.
 PERFORM id FROM public.company_entries WHERE id=ANY(selected_ids) AND entry_kind IN ('expense','allowance') ORDER BY id FOR UPDATE;
 PERFORM id FROM public.company_entries WHERE group_id=p_group_id AND member_id=p_member_id AND deleted_at IS NULL AND status='approved'
 AND reimbursement_id IS NULL AND reimbursement_details IS NULL AND occurred_on<=p_cutoff AND entry_kind IN ('advance','reimbursement') ORDER BY id FOR UPDATE;
 claim_ids:='{}'::uuid[];
 FOR item IN SELECT value FROM jsonb_array_elements(claims) LOOP
  SELECT * INTO r FROM public.company_entries WHERE id=(item->>'entryId')::uuid;
  IF FOUND AND r.group_id=p_group_id AND r.member_id=p_member_id AND r.deleted_at IS NULL
  AND r.status='approved' AND r.reimbursement_id IS NULL AND r.reimbursement_details IS NULL AND r.occurred_on<=p_cutoff
  AND r.entry_kind IN ('expense','allowance') THEN
   claim_ids:=array_append(claim_ids,r.id); claims_minor:=claims_minor+r.amount;
   IF r.version<>(item->>'expectedVersion')::integer THEN changed_ids:=array_append(changed_ids,r.id); END IF;
  END IF;
 END LOOP;
 SELECT coalesce(array_agg(id ORDER BY id),'{}'::uuid[]),
 coalesce(sum(CASE WHEN entry_kind='reimbursement' AND direction='employee_to_company' THEN -amount ELSE amount END),0)
 INTO adjustment_ids,credits_minor FROM public.company_entries
 WHERE group_id=p_group_id AND member_id=p_member_id AND deleted_at IS NULL AND status='approved'
 AND reimbursement_id IS NULL AND reimbursement_details IS NULL AND occurred_on<=p_cutoff AND entry_kind IN ('advance','reimbursement');
 -- Phase 4: advance already taken back through wage runs is not a credit any more.
 credits_minor:=credits_minor-(SELECT coalesce(sum(recovery_minor),0) FROM public.company_entries WHERE group_id=p_group_id AND member_id=p_member_id AND entry_kind='wage_payment' AND deleted_at IS NULL AND reimbursement_id IS NULL AND period_end<=p_cutoff);
 payout:=claims_minor-credits_minor;
 -- Version changes are tolerated unless they would exceed the requested ceiling.
 IF payout>p_expected_amount_minor THEN
  SELECT coalesce(array_agg(id ORDER BY id),'{}'::uuid[]),coalesce(sum(amount),0) INTO claim_ids,claims_minor
  FROM public.company_entries WHERE id=ANY(claim_ids) AND NOT (id=ANY(changed_ids));
  payout:=claims_minor-credits_minor;
 END IF;
 IF payout>p_expected_amount_minor OR payout<0 OR cardinality(claim_ids)=0 THEN RETURN NULL; END IF;
 SELECT coalesce(array_agg(id ORDER BY id),'{}'::uuid[]) INTO skipped_ids FROM unnest(selected_ids) id WHERE NOT (id=ANY(claim_ids));
 ids:=claim_ids||adjustment_ids;
 PERFORM set_config('waves.company_reimburse',p_reimbursement_id::text,true);
 INSERT INTO public.company_entries(id,group_id,member_id,entry_kind,amount,currency,occurred_on,direction,status,note,created_by,updated_by,reimbursement_details,funding_manager_id)
 VALUES(p_reimbursement_id,p_group_id,p_member_id,'reimbursement',payout::bigint,currency,p_paid_on,'company_to_employee','approved',p_note,actor,actor,
 jsonb_build_object('requestHash',request_hash,'cutoff',p_cutoff,'claimIds',to_jsonb(claim_ids),'adjustmentIds',to_jsonb(adjustment_ids),'skippedIds',to_jsonb(skipped_ids),'claimsMinor',claims_minor::text,'creditsMinor',credits_minor::text,'payoutMinor',payout::text),CASE WHEN public.is_group_admin(p_group_id) THEN NULL ELSE actor END);
 UPDATE public.company_entries SET reimbursement_id=p_reimbursement_id,version=version+1,updated_by=actor,updated_at=now()
 WHERE group_id=p_group_id AND member_id=p_member_id AND entry_kind='wage_payment' AND deleted_at IS NULL AND reimbursement_id IS NULL AND recovery_minor>0 AND period_end<=p_cutoff;
 UPDATE public.company_entries SET reimbursement_id=p_reimbursement_id,
 status=CASE WHEN id=ANY(claim_ids) THEN 'reimbursed' ELSE status END,version=version+1,updated_by=actor,updated_at=now() WHERE id=ANY(ids);
 PERFORM set_config('waves.company_reimburse','',true);
 RETURN p_reimbursement_id;
END $function$;

-- waves_company_review_guard()
CREATE OR REPLACE FUNCTION public.waves_company_review_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
 IF NEW.deleted_at IS NULL AND NOT EXISTS(SELECT 1 FROM public.groups WHERE id=NEW.group_id AND deleted_at IS NULL) THEN RAISE EXCEPTION 'GROUP_DELETED'; END IF;
 IF NEW.paid_by_company OR NEW.entry_kind IN ('allocation','pool_return','pool_adjustment','pool_request','wage_payment') OR (NEW.entry_kind IN ('advance','reimbursement') AND EXISTS(SELECT 1 FROM public.group_members WHERE id=NEW.created_by AND role::text='manager')) THEN NEW.status:='approved'; RETURN NEW; END IF;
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
$function$;

-- waves_company_vendor_entry_create(p_group_id uuid, p_entry_id uuid, p_vendor_id uuid, p_kind text, p_data jsonb)
CREATE OR REPLACE FUNCTION public.waves_company_vendor_entry_create(p_group_id uuid, p_entry_id uuid, p_vendor_id uuid, p_kind text, p_data jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE me uuid; rl text; v public.company_vendors%ROWTYPE; r public.company_vendor_entries%ROWTYPE; h text; v_amount bigint; v_status text:='approved'; v_fund uuid;
 v_due date; v_method text; v_ref text;
BEGIN
 SELECT * INTO me,rl FROM public.waves_company_vendor_role(p_group_id);
 IF p_entry_id IS NULL OR p_kind NOT IN ('bill','advance','payment') OR jsonb_typeof(p_data) IS DISTINCT FROM 'object'
  OR EXISTS(SELECT 1 FROM jsonb_object_keys(p_data) k WHERE k NOT IN ('amount','occurredOn','note','dueOn','method','reference')) THEN RAISE EXCEPTION 'INVALID_DATA' USING ERRCODE='check_violation'; END IF;
 IF p_data->>'amount' !~ '^[0-9]{1,15}$' OR (p_data->>'amount')::bigint<=0 OR p_data->>'occurredOn' !~ '^\d{4}-\d{2}-\d{2}$'
  OR length(coalesce(p_data->>'note',''))>500 THEN RAISE EXCEPTION 'INVALID_DATA' USING ERRCODE='check_violation'; END IF;
 v_amount:=(p_data->>'amount')::bigint;
 v_due:=NULL; v_method:=nullif(p_data->>'method',''); v_ref:=nullif(btrim(coalesce(p_data->>'reference','')),'');
 IF nullif(p_data->>'dueOn','') IS NOT NULL THEN
  IF p_kind<>'bill' OR p_data->>'dueOn' !~ '^\d{4}-\d{2}-\d{2}$' THEN RAISE EXCEPTION 'INVALID_DATA' USING ERRCODE='check_violation'; END IF;
  v_due:=(p_data->>'dueOn')::date;
 END IF;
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
 IF p_kind IN ('advance','payment') AND rl='manager' THEN v_fund:=me; END IF;
 IF p_kind='payment' THEN
  PERFORM 1 FROM public.company_vendors WHERE id=p_vendor_id FOR UPDATE;
  IF v_amount > coalesce((SELECT sum(CASE WHEN kind='bill' THEN amount ELSE -amount END) FROM public.company_vendor_entries WHERE vendor_id=p_vendor_id AND deleted_at IS NULL AND status='approved'),0) THEN
   RAISE EXCEPTION 'OVERPAYMENT: a payment cannot exceed what is owed; record the extra as an advance' USING ERRCODE='check_violation'; END IF;
 END IF;
 INSERT INTO public.company_vendor_entries(id,group_id,vendor_id,kind,amount,occurred_on,note,status,created_by,funding_manager_id,request_hash,due_on,method,reference)
 VALUES(p_entry_id,p_group_id,p_vendor_id,p_kind,v_amount,(p_data->>'occurredOn')::date,nullif(btrim(coalesce(p_data->>'note','')),''),v_status,me,v_fund,h,v_due,v_method,v_ref);
 RETURN p_entry_id;
END $function$;

-- waves_company_vendor_entry_received(p_entry_id uuid, p_received boolean)
CREATE OR REPLACE FUNCTION public.waves_company_vendor_entry_received(p_entry_id uuid, p_received boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE r public.company_vendor_entries%ROWTYPE; me uuid; rl text;
BEGIN
 SELECT * INTO r FROM public.company_vendor_entries WHERE id=p_entry_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 SELECT * INTO me,rl FROM public.waves_company_vendor_role(r.group_id);
 IF rl<>'vendor' OR r.kind='bill' OR r.deleted_at IS NOT NULL OR NOT public.waves_company_vendor_visible(r.group_id,r.vendor_id) THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 IF (r.received_at IS NOT NULL)=coalesce(p_received,false) THEN RETURN; END IF;
 UPDATE public.company_vendor_entries SET received_at=CASE WHEN p_received THEN now() END,version=version+1,updated_at=now() WHERE id=r.id;
END $function$;

-- waves_company_wage_pay(p_group_id uuid, p_run_id uuid, p_period_start date, p_period_end date, p_paid_on date, p_lines jsonb)
CREATE OR REPLACE FUNCTION public.waves_company_wage_pay(p_group_id uuid, p_run_id uuid, p_period_start date, p_period_end date, p_paid_on date, p_lines jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE actor uuid; owner boolean; h text; old public.company_wage_runs%ROWTYPE; line jsonb; claim jsonb; r public.company_entries%ROWTYPE;
 splits jsonb; split jsonb; split_sum numeric; split_project uuid; employee uuid; payment uuid; funding uuid; project uuid; mode text; q numeric; rate bigint; base numeric; claims numeric; outstanding numeric; recovery numeric; gross numeric; net numeric; cur character(3); money_key text; lock_id uuid;
BEGIN
 actor:=public.waves_company_actor(p_group_id);
 -- The company row serializes wage, reimbursement, project, membership and entry writers.
 PERFORM pg_advisory_xact_lock(hashtextextended(p_group_id::text,4)); PERFORM 1 FROM public.groups WHERE id=p_group_id FOR UPDATE;
 owner:=public.is_group_admin(p_group_id);
 IF NOT owner AND NOT EXISTS(SELECT 1 FROM public.group_members WHERE id=actor AND role::text='manager') THEN RAISE EXCEPTION 'ADMIN_ONLY' USING ERRCODE='insufficient_privilege'; END IF;
 IF p_run_id IS NULL OR p_period_start IS NULL OR p_period_end IS NULL OR p_period_start>p_period_end OR p_paid_on IS NULL OR jsonb_typeof(p_lines) IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'INVALID_DATA'; END IF;
 IF jsonb_array_length(p_lines) NOT BETWEEN 1 AND 100 THEN RAISE EXCEPTION 'INVALID_DATA'; END IF;
 -- Authorization precedes replay: a former manager cannot retrieve a former-team result.
 FOR line IN SELECT value FROM jsonb_array_elements(p_lines) LOOP
  employee:=(line->>'memberId')::uuid;
  IF NOT EXISTS(SELECT 1 FROM public.group_members WHERE id=employee AND group_id=p_group_id AND role::text='member' AND left_at IS NULL AND removed_at IS NULL AND merged_into_member_id IS NULL) OR (NOT owner AND NOT public.waves_company_team(p_group_id,employee)) THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 END LOOP;
 IF EXISTS(SELECT 1 FROM jsonb_array_elements(p_lines) l GROUP BY l->>'memberId' HAVING count(*)>1) OR EXISTS(SELECT 1 FROM jsonb_array_elements(p_lines) l GROUP BY l->>'paymentEntryId' HAVING count(*)>1) THEN RAISE EXCEPTION 'DUPLICATE_LINE'; END IF;
 h:=encode(sha256(convert_to(jsonb_build_array(p_group_id,p_period_start,p_period_end,p_paid_on,p_lines)::text,'UTF8')),'hex');
 PERFORM pg_advisory_xact_lock(hashtextextended(p_run_id::text,0));
 SELECT * INTO old FROM public.company_wage_runs WHERE id=p_run_id;
 IF FOUND THEN
  IF old.group_id=p_group_id AND old.request_hash=h THEN RETURN p_run_id; END IF;
  RAISE EXCEPTION 'IDEMPOTENCY_CONFLICT';
 END IF;
 FOR lock_id IN SELECT (l->>'memberId')::uuid FROM jsonb_array_elements(p_lines) l ORDER BY (l->>'memberId')::uuid LOOP
  PERFORM pg_advisory_xact_lock(hashtextextended(lock_id::text,3));
 END LOOP;
 SELECT default_currency INTO cur FROM public.groups WHERE id=p_group_id;
 INSERT INTO public.company_wage_runs(id,group_id,period_start,period_end,paid_on,created_by,request_hash) VALUES(p_run_id,p_group_id,p_period_start,p_period_end,p_paid_on,actor,h);
 FOR line IN SELECT value FROM jsonb_array_elements(p_lines) ORDER BY (value->>'memberId')::uuid LOOP
  IF jsonb_typeof(line) IS DISTINCT FROM 'object' OR EXISTS(SELECT 1 FROM jsonb_object_keys(line) k WHERE k NOT IN ('paymentEntryId','memberId','projectId','fundingManagerId','calcMode','days','rateMinor','fixedMinor','claimIds','splits','expectedGrossMinor','expectedRecoveryMinor','expectedNetMinor','note')) THEN RAISE EXCEPTION 'INVALID_DATA'; END IF;
  employee:=(line->>'memberId')::uuid; payment:=(line->>'paymentEntryId')::uuid; project:=(line->>'projectId')::uuid;
  funding:=CASE WHEN owner THEN (line->>'fundingManagerId')::uuid ELSE actor END;
  mode:=line->>'calcMode';
  IF payment IS NULL OR mode IS NULL OR mode NOT IN ('typed','days_rate','fixed_weekly','fixed_monthly') OR length(line->>'note')>500 OR jsonb_typeof(line->'claimIds') IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'INVALID_DATA'; END IF;
  FOREACH money_key IN ARRAY ARRAY['rateMinor','fixedMinor','expectedGrossMinor','expectedRecoveryMinor','expectedNetMinor'] LOOP
   IF line->>money_key IS NOT NULL AND (jsonb_typeof(line->money_key)<>'string' OR (line->>money_key)!~'^[0-9]{1,19}$' OR (line->>money_key)::numeric>9223372036854775807) THEN RAISE EXCEPTION 'INVALID_AMOUNT'; END IF;
  END LOOP;
  q:=NULL; rate:=NULL;
  IF mode='days_rate' THEN
   IF jsonb_typeof(line->'days') IS DISTINCT FROM 'string' OR (line->>'days')!~'^[0-9]{1,6}(\.[0-9]{1,2})?$' OR line->>'rateMinor' IS NULL THEN RAISE EXCEPTION 'INVALID_DAYS'; END IF;
   q:=(line->>'days')::numeric; rate:=(line->>'rateMinor')::bigint;
   IF q<=0 THEN RAISE EXCEPTION 'INVALID_DAYS'; END IF;
   base:=trunc((q*100*rate+50)/100);
  ELSE base:=(line->>'fixedMinor')::bigint;
  END IF;
  IF base IS NULL THEN RAISE EXCEPTION 'INVALID_AMOUNT'; END IF;
  IF EXISTS(SELECT 1 FROM public.company_entries WHERE group_id=p_group_id AND member_id=employee AND entry_kind='wage_payment' AND deleted_at IS NULL AND (period_start<=p_period_end AND period_end>=p_period_start)) THEN RAISE EXCEPTION 'OVERLAPPING_PERIOD'; END IF;
  -- Prevent inserting an earlier run after later recovery has consumed advances.
  IF EXISTS(SELECT 1 FROM public.company_entries WHERE group_id=p_group_id AND member_id=employee AND entry_kind='wage_payment' AND period_end>p_period_end AND deleted_at IS NULL) THEN RAISE EXCEPTION 'WAGE_PERIOD_OUT_OF_ORDER'; END IF;
  claims:=0;
  IF EXISTS(SELECT 1 FROM jsonb_array_elements(line->'claimIds') c GROUP BY c->>'entryId' HAVING count(*)>1) THEN RAISE EXCEPTION 'DUPLICATE_CLAIM'; END IF;
  FOR claim IN SELECT value FROM jsonb_array_elements(line->'claimIds') ORDER BY (value->>'entryId')::uuid LOOP
   IF jsonb_typeof(claim) IS DISTINCT FROM 'object' OR jsonb_typeof(claim->'expectedVersion') IS DISTINCT FROM 'number' OR EXISTS(SELECT 1 FROM jsonb_object_keys(claim) k WHERE k NOT IN ('entryId','expectedVersion')) THEN RAISE EXCEPTION 'INVALID_CLAIM'; END IF;
   r:=public.waves_company_entry_lock((claim->>'entryId')::uuid);
   IF r.group_id<>p_group_id OR r.member_id<>employee OR r.version IS DISTINCT FROM (claim->>'expectedVersion')::integer OR r.status<>'approved' OR r.deleted_at IS NOT NULL OR r.reimbursement_id IS NOT NULL OR r.reimbursement_details IS NOT NULL OR r.entry_kind NOT IN ('expense','allowance') OR (r.entry_kind='expense' AND r.calc_mode<>'distance_rate') OR r.occurred_on>p_period_end THEN RAISE EXCEPTION 'SELECTION_CHANGED'; END IF;
   claims:=claims+r.amount;
  END LOOP;
  SELECT greatest(0,coalesce(sum(CASE WHEN entry_kind='advance' AND status='approved' AND reimbursement_id IS NULL AND occurred_on<=p_period_end THEN amount WHEN entry_kind='wage_payment' AND period_end<p_period_start AND reimbursement_id IS NULL THEN -recovery_minor WHEN entry_kind='reimbursement' AND direction='employee_to_company' AND status='approved' AND reimbursement_id IS NULL AND reimbursement_details IS NULL AND occurred_on<=p_period_end THEN -amount ELSE 0 END),0)) INTO outstanding FROM public.company_entries WHERE group_id=p_group_id AND member_id=employee AND deleted_at IS NULL;
  -- Splits divide the wage base (not the folded claims, which keep their own site) across sites.
  splits:=coalesce(line->'splits','[]'::jsonb); split_sum:=0;
  IF jsonb_typeof(splits) IS DISTINCT FROM 'array' OR jsonb_array_length(splits)>20 THEN RAISE EXCEPTION 'INVALID_SPLITS'; END IF;
  IF jsonb_array_length(splits)>0 AND project IS NOT NULL THEN RAISE EXCEPTION 'INVALID_SPLITS'; END IF;
  IF EXISTS(SELECT 1 FROM jsonb_array_elements(splits) s GROUP BY s->>'projectId' HAVING count(*)>1) THEN RAISE EXCEPTION 'INVALID_SPLITS'; END IF;
  FOR split IN SELECT value FROM jsonb_array_elements(splits) LOOP
   IF jsonb_typeof(split) IS DISTINCT FROM 'object' OR EXISTS(SELECT 1 FROM jsonb_object_keys(split) k WHERE k NOT IN ('projectId','amountMinor')) OR jsonb_typeof(split->'amountMinor') IS DISTINCT FROM 'string' OR (split->>'amountMinor')!~'^[1-9][0-9]{0,18}$' OR (split->>'amountMinor')::numeric>9223372036854775807 THEN RAISE EXCEPTION 'INVALID_SPLITS'; END IF;
   split_project:=(split->>'projectId')::uuid;
   IF NOT EXISTS(SELECT 1 FROM public.company_projects WHERE id=split_project AND group_id=p_group_id AND archived_at IS NULL AND deleted_at IS NULL) THEN RAISE EXCEPTION 'INVALID_PROJECT'; END IF;
   split_sum:=split_sum+(split->>'amountMinor')::numeric;
  END LOOP;
  IF jsonb_array_length(splits)>0 AND split_sum<>base THEN RAISE EXCEPTION 'SPLIT_MISMATCH'; END IF;
  gross:=base+claims; recovery:=least(outstanding,gross); net:=gross-recovery;
  IF (line->>'expectedGrossMinor')::numeric IS DISTINCT FROM gross OR (line->>'expectedRecoveryMinor')::numeric IS DISTINCT FROM recovery OR (line->>'expectedNetMinor')::numeric IS DISTINCT FROM net THEN RAISE EXCEPTION 'AMOUNT_MISMATCH'; END IF;
  INSERT INTO public.company_entries(id,group_id,member_id,entry_kind,amount,currency,calc_mode,days,rate_minor,occurred_on,note,created_by,updated_by,project_id,funding_manager_id,wage_run_id,gross_minor,claims_minor,recovery_minor,period_start,period_end)
  VALUES(payment,p_group_id,employee,'wage_payment',net::bigint,cur,mode,q,rate,p_paid_on,line->>'note',actor,actor,project,funding,p_run_id,gross::bigint,claims::bigint,recovery::bigint,p_period_start,p_period_end);
  INSERT INTO public.company_wage_splits(group_id,entry_id,project_id,amount_minor)
  SELECT p_group_id,payment,(s->>'projectId')::uuid,(s->>'amountMinor')::bigint FROM jsonb_array_elements(splits) s;
  PERFORM set_config('waves.company_reimburse',payment::text,true);
  UPDATE public.company_entries SET reimbursement_id=payment,status='reimbursed',version=version+1,updated_at=now(),updated_by=actor WHERE id IN (SELECT (value->>'entryId')::uuid FROM jsonb_array_elements(line->'claimIds'));
  PERFORM set_config('waves.company_reimburse','',true);
 END LOOP;
 RETURN p_run_id;
END $function$;

-- waves_company_work_set(p_group_id uuid, p_task_id uuid, p_member_id uuid, p_day date, p_title text, p_project_id uuid, p_status text, p_blocked_reason text, p_note text)
CREATE OR REPLACE FUNCTION public.waves_company_work_set(p_group_id uuid, p_task_id uuid, p_member_id uuid, p_day date, p_title text, p_project_id uuid, p_status text, p_blocked_reason text, p_note text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
 PERFORM public.waves_company_work_set(p_group_id,p_task_id,p_member_id,p_day,p_title,p_project_id,p_status,p_blocked_reason,p_note,
  (SELECT due_time FROM public.company_work_tasks WHERE id=p_task_id AND group_id=p_group_id AND deleted_at IS NULL));
END $function$;

-- waves_company_work_set(p_group_id uuid, p_task_id uuid, p_member_id uuid, p_day date, p_title text, p_project_id uuid, p_status text, p_blocked_reason text, p_note text, p_due_time time without time zone)
CREATE OR REPLACE FUNCTION public.waves_company_work_set(p_group_id uuid, p_task_id uuid, p_member_id uuid, p_day date, p_title text, p_project_id uuid, p_status text, p_blocked_reason text, p_note text, p_due_time time without time zone)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
 PERFORM public.waves_company_work_set(p_group_id,p_task_id,p_member_id,p_day,p_title,p_project_id,p_status,p_blocked_reason,p_note,p_due_time,
  (SELECT client_id FROM public.company_work_tasks WHERE id=p_task_id AND group_id=p_group_id AND deleted_at IS NULL));
END $function$;

-- waves_company_work_set(p_group_id uuid, p_task_id uuid, p_member_id uuid, p_day date, p_title text, p_project_id uuid, p_status text, p_blocked_reason text, p_note text, p_due_time time without time zone, p_client_id uuid)
CREATE OR REPLACE FUNCTION public.waves_company_work_set(p_group_id uuid, p_task_id uuid, p_member_id uuid, p_day date, p_title text, p_project_id uuid, p_status text, p_blocked_reason text, p_note text, p_due_time time without time zone, p_client_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE v_me uuid; r public.company_work_tasks; v_boss boolean;
 v_title text:=btrim(coalesce(p_title,'')); v_reason text:=nullif(btrim(coalesce(p_blocked_reason,'')),''); v_note text:=nullif(btrim(coalesce(p_note,'')),'');
 v_roles text[]:=CASE WHEN p_client_id IS NULL THEN ARRAY['member','manager'] ELSE ARRAY['member','manager','admin'] END;
BEGIN
 v_me:=public.waves_company_actor(p_group_id);
 IF p_status IS NULL OR p_status NOT IN ('todo','doing','done','blocked') THEN RAISE EXCEPTION 'INVALID_DATA: status'; END IF;
 IF p_status='blocked' AND v_reason IS NULL THEN RAISE EXCEPTION 'INVALID_DATA: blocked reason'; END IF;
 IF p_status<>'blocked' THEN v_reason:=NULL; END IF;
 IF length(coalesce(v_reason,''))>120 OR length(coalesce(v_note,''))>200 THEN RAISE EXCEPTION 'INVALID_DATA: text too long'; END IF;
 SELECT * INTO r FROM public.company_work_tasks WHERE id=p_task_id AND group_id=p_group_id AND deleted_at IS NULL FOR UPDATE;
 IF FOUND THEN
  v_boss:=public.is_group_admin(p_group_id) OR public.waves_company_team(p_group_id,r.member_id)
   OR (r.member_id=v_me AND r.created_by=v_me); -- a task the caller made for themself is theirs to edit
  IF NOT v_boss AND r.member_id IS DISTINCT FROM v_me AND NOT (v_me = ANY(r.helper_ids)) THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
  IF v_boss THEN
   IF v_title='' OR length(v_title)>200 THEN RAISE EXCEPTION 'INVALID_DATA: title'; END IF;
   IF p_project_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.company_projects WHERE id=p_project_id AND group_id=p_group_id AND deleted_at IS NULL) THEN RAISE EXCEPTION 'INVALID_DATA: site'; END IF;
   IF p_day IS NULL OR p_day>current_date+730 OR p_day<current_date-400 THEN RAISE EXCEPTION 'INVALID_DATA: day'; END IF;
   IF p_client_id IS NOT NULL AND (p_client_id IS DISTINCT FROM r.client_id) AND NOT EXISTS(SELECT 1 FROM public.company_clients WHERE id=p_client_id AND group_id=p_group_id AND deleted_at IS NULL AND public.waves_company_client_visible(p_group_id,id)) THEN RAISE EXCEPTION 'INVALID_DATA: client'; END IF;
   -- Handing a task to someone else: the editor must manage the new assignee too, who must be a live employee.
   IF p_member_id IS DISTINCT FROM r.member_id AND (NOT (public.is_group_admin(p_group_id) OR public.waves_company_team(p_group_id,p_member_id) OR p_member_id=v_me)
    OR NOT EXISTS(SELECT 1 FROM public.group_members WHERE id=p_member_id AND group_id=p_group_id AND role::text=ANY(v_roles) AND left_at IS NULL AND removed_at IS NULL AND merged_into_member_id IS NULL)) THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
   UPDATE public.company_work_tasks SET member_id=p_member_id,title=v_title,project_id=p_project_id,due_time=p_due_time,day=p_day,status=p_status,blocked_reason=v_reason,note=v_note,client_id=p_client_id,updated_at=now() WHERE id=r.id;
  ELSE
   UPDATE public.company_work_tasks SET status=p_status,blocked_reason=v_reason,note=v_note,updated_at=now() WHERE id=r.id;
  END IF;
  RETURN;
 END IF;
 IF EXISTS(SELECT 1 FROM public.company_work_tasks WHERE id=p_task_id) THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 IF NOT public.is_group_admin(p_group_id) AND NOT public.waves_company_team(p_group_id,p_member_id) AND p_member_id IS DISTINCT FROM v_me THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 IF v_title='' OR length(v_title)>200 THEN RAISE EXCEPTION 'INVALID_DATA: title'; END IF;
 IF p_day IS NULL OR p_day>current_date+730 OR p_day<current_date-400 THEN RAISE EXCEPTION 'INVALID_DATA: day'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.group_members WHERE id=p_member_id AND group_id=p_group_id AND role::text=ANY(v_roles) AND left_at IS NULL AND removed_at IS NULL AND merged_into_member_id IS NULL) THEN RAISE EXCEPTION 'UNKNOWN_MEMBER' USING ERRCODE='insufficient_privilege'; END IF;
 IF p_project_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.company_projects WHERE id=p_project_id AND group_id=p_group_id AND deleted_at IS NULL) THEN RAISE EXCEPTION 'INVALID_DATA: site'; END IF;
 IF p_client_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.company_clients WHERE id=p_client_id AND group_id=p_group_id AND deleted_at IS NULL AND public.waves_company_client_visible(p_group_id,id)) THEN RAISE EXCEPTION 'INVALID_DATA: client'; END IF;
 INSERT INTO public.company_work_tasks(id,group_id,member_id,day,title,project_id,status,blocked_reason,note,due_time,created_by,client_id) VALUES(p_task_id,p_group_id,p_member_id,p_day,v_title,p_project_id,p_status,v_reason,v_note,p_due_time,v_me,p_client_id);
END $function$;

-- waves_join_via_invite(p_invite_id uuid, p_profile_id uuid)
CREATE OR REPLACE FUNCTION public.waves_join_via_invite(p_invite_id uuid, p_profile_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE v_vendor uuid; v_group uuid; res jsonb; v_member uuid;
BEGIN
 SELECT company_vendor_id,group_id INTO v_vendor,v_group FROM public.invites WHERE id=p_invite_id;
 IF EXISTS(SELECT 1 FROM public.group_members WHERE group_id=v_group AND profile_id=p_profile_id AND employment_ended_on IS NOT NULL) THEN
  RETURN jsonb_build_object('ok',false,'reason','REMOVED'); END IF;
 IF v_vendor IS NULL THEN RETURN public.waves_join_via_invite_base(p_invite_id,p_profile_id); END IF;
 PERFORM 1 FROM public.company_vendors WHERE id=v_vendor FOR UPDATE;
 IF NOT EXISTS(SELECT 1 FROM public.company_vendors WHERE id=v_vendor AND member_id IS NULL AND deleted_at IS NULL)
  OR EXISTS(SELECT 1 FROM public.group_members WHERE group_id=v_group AND profile_id=p_profile_id AND left_at IS NULL) THEN
  RETURN jsonb_build_object('ok',false,'reason','INVITE_INVALID');
 END IF;
 res:=public.waves_join_via_invite_base(p_invite_id,p_profile_id);
 IF res->>'ok'<>'true' THEN RETURN res; END IF;
 v_member:=(res->>'member_id')::uuid;
 UPDATE public.group_members SET role='vendor',manager_id=NULL WHERE id=v_member;
 UPDATE public.company_vendors SET member_id=v_member,version=version+1,updated_at=now() WHERE id=v_vendor;
 RETURN res;
END $function$;

-- waves_join_via_invite_base(p_invite_id uuid, p_profile_id uuid)
CREATE OR REPLACE FUNCTION public.waves_join_via_invite_base(p_invite_id uuid, p_profile_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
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
$function$;

-- waves_placeholder_is_contact_of(p_member_id uuid, p_profile_id uuid)
CREATE OR REPLACE FUNCTION public.waves_placeholder_is_contact_of(p_member_id uuid, p_profile_id uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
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
$function$;

-- waves_pref_key_for_kind(p_kind text)
CREATE OR REPLACE FUNCTION public.waves_pref_key_for_kind(p_kind text)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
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
    ELSE NULL
  END;
$function$;
