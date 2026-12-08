-- A vendor withdrawing their own bill after the business already reviewed it.
--
-- Withdraw is the vendor voiding their own pending bill. When the owner
-- confirmed (or declined) it first, the vendor's queued withdraw was refused
-- with NOT_ALLOWED, which the app shows as "you do not have permission". The
-- rule is unchanged; the refusal now says what happened: BILL_ALREADY_REVIEWED.
--
-- Latest body: 20261113090000_company_vendors.
CREATE OR REPLACE FUNCTION public.waves_company_vendor_entry_void(p_entry_id uuid,p_reason text) RETURNS void
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','pg_temp' AS $$
DECLARE r public.company_vendor_entries%ROWTYPE; me uuid; rl text;
BEGIN
 SELECT * INTO r FROM public.company_vendor_entries WHERE id=p_entry_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 SELECT * INTO me,rl FROM public.waves_company_vendor_role(r.group_id);
 IF NOT public.waves_company_vendor_visible(r.group_id,r.vendor_id) OR length(coalesce(p_reason,''))>500 THEN
  RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 -- The vendor's own bill, reviewed before the withdraw arrived: say so, rather than "not allowed".
 IF rl='vendor' AND r.created_by=me AND r.kind='bill' AND r.status<>'pending' AND r.deleted_at IS NULL THEN
  RAISE EXCEPTION 'BILL_ALREADY_REVIEWED' USING ERRCODE='check_violation'; END IF;
 IF NOT (rl IN ('admin','manager') OR (rl='vendor' AND r.created_by=me AND r.status='pending')) THEN
  RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 IF r.deleted_at IS NOT NULL THEN RETURN; END IF;
 UPDATE public.company_vendor_entries SET deleted_at=now(),void_reason=p_reason,version=version+1,updated_at=now() WHERE id=r.id;
END $$;

-- Caller model unchanged: signed-in users only (the function checks the caller itself).
REVOKE ALL ON FUNCTION public.waves_company_vendor_entry_void(uuid,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.waves_company_vendor_entry_void(uuid,text) TO authenticated,service_role;
