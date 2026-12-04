-- Client bills get a due date (G-22). Bills only; an estimate never has one.
-- Old apps never send dueOn: an edit from them keeps the saved date. Drift check: waves_company_doc_save is copied from
-- 20261122090000_company_inquiries (its latest definition) plus dueOn.
ALTER TABLE public.company_documents ADD COLUMN due_on date,
 ADD CONSTRAINT company_documents_due_ck CHECK (due_on IS NULL OR (doc_type = 'bill' AND due_on >= doc_date));

CREATE OR REPLACE FUNCTION public.waves_company_doc_save(p_group_id uuid, p_doc_id uuid, p_data jsonb) RETURNS uuid
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','pg_temp' AS $$
DECLARE v_me uuid; v_role text; r public.company_documents%ROWTYPE; it jsonb; v_type text; v_disc bigint; v_total bigint;
 v_client uuid; v_date text; v_name text; v_phone text; v_notes text; v_cur character(3); v_n integer; v_status text;
 v_inq uuid; v_eff_client uuid; v_eff_inq uuid; v_due date; v_eff_due date;
BEGIN
 v_me := public.waves_company_actor(p_group_id);
 SELECT role::text INTO v_role FROM public.group_members WHERE id = v_me;
 IF v_role NOT IN ('admin','manager') THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE = 'insufficient_privilege'; END IF;
 IF p_doc_id IS NULL OR jsonb_typeof(p_data) IS DISTINCT FROM 'object' OR EXISTS(SELECT 1 FROM jsonb_object_keys(p_data) k
  WHERE k NOT IN ('docType','customerName','customerPhone','docDate','items','discountMinor','notes','clientId','inquiryId','dueOn')) THEN RAISE EXCEPTION 'INVALID_DATA'; END IF;
 v_type := p_data->>'docType'; v_name := btrim(coalesce(p_data->>'customerName','')); v_phone := nullif(btrim(coalesce(p_data->>'customerPhone','')),'');
 v_notes := nullif(btrim(coalesce(p_data->>'notes','')),''); v_date := p_data->>'docDate';
 IF v_type NOT IN ('estimate','bill') OR v_name = '' OR length(v_name) > 120 OR length(coalesce(v_phone,'')) > 32 OR length(coalesce(v_notes,'')) > 1000
  OR coalesce(v_date,'') !~ '^\d{4}-\d{2}-\d{2}$' OR coalesce(p_data->>'discountMinor','0') !~ '^\d{1,16}$' THEN RAISE EXCEPTION 'INVALID_DATA'; END IF;
 v_disc := coalesce(p_data->>'discountMinor','0')::bigint;
 BEGIN v_client := nullif(p_data->>'clientId','')::uuid; EXCEPTION WHEN invalid_text_representation THEN RAISE EXCEPTION 'INVALID_DATA: client'; END;
 -- dueOn: bills only. Absent keeps the saved date (old apps never send it); null clears it.
 BEGIN v_due := nullif(p_data->>'dueOn','')::date; EXCEPTION WHEN OTHERS THEN RAISE EXCEPTION 'INVALID_DATA: due'; END;
 IF v_due IS NOT NULL AND (v_type <> 'bill' OR v_due < v_date::date) THEN RAISE EXCEPTION 'INVALID_DATA: due'; END IF;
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
  v_eff_due := CASE WHEN p_data ? 'dueOn' THEN v_due ELSE r.due_on END;
  -- An old app (no dueOn) moving the bill date past the saved due date cannot see or clear it: drop the stale date instead of refusing.
  IF v_eff_due IS NOT NULL AND v_eff_due < v_date::date AND NOT (p_data ? 'dueOn') THEN v_eff_due := NULL; END IF;
  IF v_eff_due IS NOT NULL AND v_eff_due < v_date::date THEN RAISE EXCEPTION 'INVALID_DATA: due'; END IF;
  -- An inquiry must belong to the document's client: an explicit mismatch is refused, a stale link (client changed) is cleared.
  IF v_eff_inq IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.company_inquiries WHERE id = v_eff_inq AND group_id = p_group_id AND deleted_at IS NULL AND client_id IS NOT DISTINCT FROM v_eff_client) THEN
   IF p_data ? 'inquiryId' THEN RAISE EXCEPTION 'INVALID_DATA: inquiry'; END IF;
   v_eff_inq := NULL;
  END IF;
  UPDATE public.company_documents SET customer_name = v_name, customer_phone = v_phone, doc_date = v_date::date, items = it->'items',
   discount_minor = v_disc, total_minor = v_total, notes = v_notes, status = v_status, client_id = v_eff_client, inquiry_id = v_eff_inq, due_on = v_eff_due, version = version + 1, updated_by = v_me, updated_at = now() WHERE id = p_doc_id;
  RETURN p_doc_id;
 END IF;
 IF v_inq IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.company_inquiries WHERE id = v_inq AND group_id = p_group_id AND deleted_at IS NULL AND client_id IS NOT DISTINCT FROM v_client) THEN RAISE EXCEPTION 'INVALID_DATA: inquiry'; END IF;
 SELECT default_currency INTO v_cur FROM public.groups WHERE id = p_group_id;
 SELECT coalesce(max(number), 0) + 1 INTO v_n FROM public.company_documents WHERE group_id = p_group_id AND doc_type = v_type;
 INSERT INTO public.company_documents(id, group_id, doc_type, number, customer_name, customer_phone, doc_date, items, discount_minor, total_minor, currency, notes, status, created_by, updated_by, client_id, inquiry_id, due_on)
 VALUES(p_doc_id, p_group_id, v_type, v_n, v_name, v_phone, v_date::date, it->'items', v_disc, v_total, v_cur, v_notes, CASE WHEN v_type = 'estimate' THEN 'draft' ELSE 'unpaid' END, v_me, v_me, v_client, v_inq, v_due);
 RETURN p_doc_id;
END $$;

REVOKE ALL ON FUNCTION public.waves_company_doc_save(uuid,uuid,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.waves_company_doc_save(uuid,uuid,jsonb) TO authenticated,service_role;
