-- A vendor bill cannot fall due before its own bill date.
--
-- The app forms already refuse it; the server took it, and a due date before the
-- bill date made a bill "overdue" the moment it was recorded (overdue counts and
-- reminders read due_on). Create and update both validate occurredOn before
-- calling this, so it is a well-formed date here. Existing rows are untouched;
-- an old bill with such a date has to be corrected the next time it is edited.
--
-- Latest body: 20270303090000_company_vendor_notify.
CREATE OR REPLACE FUNCTION public.waves_company_vendor_bill_fields(p_group_id uuid, p_data jsonb, OUT v_invoice text, OUT v_project uuid, OUT v_due date) RETURNS record
 LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public','pg_temp' AS $$
BEGIN
 v_invoice:=nullif(btrim(coalesce(p_data->>'invoiceNo','')),'');
 IF length(coalesce(v_invoice,''))>40 THEN RAISE EXCEPTION 'INVALID_DATA' USING ERRCODE='check_violation'; END IF;
 v_due:=NULL;
 IF nullif(p_data->>'dueOn','') IS NOT NULL THEN
  IF p_data->>'dueOn' !~ '^\d{4}-\d{2}-\d{2}$' THEN RAISE EXCEPTION 'INVALID_DATA' USING ERRCODE='check_violation'; END IF;
  v_due:=(p_data->>'dueOn')::date;
  IF v_due < (p_data->>'occurredOn')::date THEN RAISE EXCEPTION 'DUE_BEFORE_BILL_DATE' USING ERRCODE='check_violation'; END IF;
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
