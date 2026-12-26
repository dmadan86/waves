-- A business could never close an order to a vendor who has no login: only the vendor may say
-- "delivered", so the order stayed "Sent" for good. When the vendor has no live login, the
-- business may mark the goods received. A vendor with a login still answers for themselves.
CREATE OR REPLACE FUNCTION public.waves_company_vendor_order_status(p_order_id uuid,p_to text) RETURNS void
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','pg_temp' AS $$
DECLARE r public.company_vendor_orders%ROWTYPE; me uuid; rl text; ok boolean; has_login boolean;
BEGIN
 SELECT * INTO r FROM public.company_vendor_orders WHERE id=p_order_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 SELECT * INTO me,rl FROM public.waves_company_vendor_role(r.group_id);
 IF r.deleted_at IS NOT NULL OR NOT public.waves_company_vendor_visible(r.group_id,r.vendor_id) OR rl NOT IN ('admin','manager','vendor') THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 IF p_to IS NULL OR p_to NOT IN ('accepted','rejected','delivered','cancelled') THEN RAISE EXCEPTION 'INVALID_DATA' USING ERRCODE='check_violation'; END IF;
 IF r.status=p_to THEN RETURN; END IF;
 SELECT EXISTS(SELECT 1 FROM public.company_vendors v JOIN public.group_members m ON m.id=v.member_id
   WHERE v.id=r.vendor_id AND m.left_at IS NULL AND m.removed_at IS NULL) INTO has_login;
 ok:=CASE WHEN rl='vendor' THEN (r.status='sent' AND p_to IN ('accepted','rejected')) OR (r.status='accepted' AND p_to='delivered')
      ELSE r.status IN ('sent','accepted') AND (p_to='cancelled' OR (p_to='delivered' AND NOT has_login)) END;
 IF NOT ok THEN RAISE EXCEPTION 'INVALID_TRANSITION' USING ERRCODE='check_violation'; END IF;
 UPDATE public.company_vendor_orders SET status=p_to,version=version+1,updated_at=now() WHERE id=r.id;
 INSERT INTO public.company_vendor_order_events(group_id,order_id,status,actor_id) VALUES(r.group_id,r.id,p_to,me);
END $$;

-- Unchanged from 20261118110000, stated again because the function is replaced here.
REVOKE ALL ON FUNCTION public.waves_company_vendor_order_status(uuid,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.waves_company_vendor_order_status(uuid,text) TO authenticated,service_role;
