-- Vendor bill review: a reason to decline, and a second look after the reply.
--
-- 1. Declining a vendor's bill now needs a reason. The vendor reads it in the
--    "declined" notification and on the bill, and a bare "declined" told them
--    nothing to fix. A blank or missing note raises REJECT_REASON_REQUIRED.
-- 2. A declined bill the vendor has replied to can be confirmed. Before this the
--    reply ("PO attached, please recheck") reached the owner, who could do
--    nothing with it: review only moved a pending bill. Only rejected -> approved
--    after a reply, at the current version; never back to rejected, never before
--    a reply. The decline note is kept unless the confirmation brings its own.
-- 3. The notify trigger told the vendor only about pending -> approved/rejected;
--    it now fires on any change of a bill's status into approved/rejected, so the
--    vendor hears when a declined bill is confirmed.
--
-- Previous bodies: waves_company_vendor_entry_review in 20261113090000_company_vendors;
-- waves_company_notify_trigger in 20270303090000_company_vendor_notify (copied
-- unchanged apart from the one condition marked above).

CREATE OR REPLACE FUNCTION public.waves_company_vendor_entry_review(p_entry_id uuid, p_to text, p_note text, p_version integer) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE r public.company_vendor_entries%ROWTYPE; me uuid; rl text; v_note text;
BEGIN
  SELECT * INTO r FROM public.company_vendor_entries WHERE id = p_entry_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE = 'insufficient_privilege'; END IF;
  SELECT * INTO me, rl FROM public.waves_company_vendor_role(r.group_id);
  IF rl NOT IN ('admin', 'manager') OR NOT public.waves_company_vendor_visible(r.group_id, r.vendor_id) THEN
    RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF p_to NOT IN ('approved', 'rejected') OR length(coalesce(p_note, '')) > 500 THEN
    RAISE EXCEPTION 'INVALID_DATA' USING ERRCODE = 'check_violation';
  END IF;
  v_note := nullif(btrim(coalesce(p_note, '')), '');
  IF p_to = 'rejected' AND v_note IS NULL THEN
    RAISE EXCEPTION 'REJECT_REASON_REQUIRED' USING ERRCODE = 'check_violation';
  END IF;
  IF r.deleted_at IS NOT NULL OR r.kind <> 'bill' THEN RAISE EXCEPTION 'ENTRY_FROZEN'; END IF;
  IF r.status = p_to THEN RETURN; END IF;
  IF r.version <> p_version
     OR NOT (r.status = 'pending'
             OR (r.status = 'rejected' AND p_to = 'approved' AND r.replied_at IS NOT NULL)) THEN
    RAISE EXCEPTION 'STALE_VERSION' USING ERRCODE = 'check_violation';
  END IF;
  UPDATE public.company_vendor_entries
     SET status = p_to,
         review_note = COALESCE(v_note, CASE WHEN r.status = 'rejected' THEN r.review_note END),
         reviewed_by = me, reviewed_at = now(), version = version + 1, updated_at = now()
   WHERE id = r.id;
END
$$;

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
          IF NEW.kind = 'bill' AND OLD.status IS DISTINCT FROM NEW.status AND NEW.status IN ('approved', 'rejected') AND v_vendor IS NOT NULL THEN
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

REVOKE ALL ON FUNCTION public.waves_company_vendor_entry_review(uuid,text,text,integer) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.waves_company_vendor_entry_review(uuid,text,text,integer) TO authenticated,service_role;
