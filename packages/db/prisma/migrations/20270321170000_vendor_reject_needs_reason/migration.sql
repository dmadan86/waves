-- A rejected vendor bill must say why, the same rule employee claims already follow
-- (waves_company_entry_transition: REVIEW_NOTE_REQUIRED). The vendor sees the reason
-- and replies to it; a bare "rejected" gave them nothing to answer.
CREATE OR REPLACE FUNCTION public.waves_company_vendor_entry_review(p_entry_id uuid, p_to text, p_note text, p_version integer)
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
 IF rl NOT IN ('admin','manager') OR NOT public.waves_company_vendor_visible(r.group_id,r.vendor_id) THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 IF p_to NOT IN ('approved','rejected') OR length(coalesce(p_note,''))>500 THEN RAISE EXCEPTION 'INVALID_DATA' USING ERRCODE='check_violation'; END IF;
 IF r.deleted_at IS NOT NULL OR r.kind<>'bill' THEN RAISE EXCEPTION 'ENTRY_FROZEN'; END IF;
 IF r.status=p_to THEN RETURN; END IF;
 IF p_to='rejected' AND (p_note IS NULL OR p_note !~ '[^[:space:]]') THEN RAISE EXCEPTION 'REVIEW_NOTE_REQUIRED: explain the rejection' USING ERRCODE='check_violation'; END IF;
 IF r.status<>'pending' OR r.version<>p_version THEN RAISE EXCEPTION 'STALE_VERSION' USING ERRCODE='check_violation'; END IF;
 UPDATE public.company_vendor_entries SET status=p_to,review_note=nullif(btrim(coalesce(p_note,'')),''),reviewed_by=me,reviewed_at=now(),version=version+1,updated_at=now() WHERE id=r.id;
END $function$;

REVOKE ALL ON FUNCTION public.waves_company_vendor_entry_review(uuid,text,text,integer) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.waves_company_vendor_entry_review(uuid,text,text,integer) TO authenticated,service_role;
