-- Company: people leaving (final settlement) and undo for money mistakes (gaps G-05, G-06).
-- Everything is additive: nullable columns, one new entry kind, new RPCs. Old apps keep working; the only change to an
-- existing RPC is waves_company_employment_set gaining an optional p_reason, and waves_company_reimburse netting write-offs.

-- 1. New entry kind: an owner clears an advance nobody will repay, without cash. Counts like a repayment (+amount to "company owes").
ALTER TABLE public.company_entries DROP CONSTRAINT company_entries_kind_v4;
ALTER TABLE public.company_entries ADD CONSTRAINT company_entries_kind_v4 CHECK (entry_kind = ANY (ARRAY['expense','advance','allowance','wages','reimbursement','allocation','pool_return','pool_adjustment','pool_request','wage_payment','advance_writeoff']));

-- 2. Why they left, beside employment_note; voided bill payments kept for audit, out of the live payments list.
ALTER TABLE public.group_members ADD COLUMN employment_reason text,
 ADD CONSTRAINT company_member_employment_reason_ck CHECK (employment_reason IS NULL OR employment_reason IN ('resigned','job_over','removed','absconded','deceased','other'));
ALTER TABLE public.company_documents ADD COLUMN voided_payments jsonb;

CREATE OR REPLACE FUNCTION public.waves_company_employment_guard() RETURNS trigger
 LANGUAGE plpgsql SET search_path TO 'public','pg_temp' AS $$
BEGIN
 IF current_user IN ('anon','authenticated') AND (NEW.employment_ended_on IS DISTINCT FROM OLD.employment_ended_on OR NEW.employment_note IS DISTINCT FROM OLD.employment_note OR NEW.employment_reason IS DISTINCT FROM OLD.employment_reason) THEN
  RAISE EXCEPTION 'FORBIDDEN_COLUMN: use the employment RPC' USING ERRCODE='insufficient_privilege'; END IF;
 IF OLD.employment_ended_on IS NOT NULL AND NEW.employment_ended_on IS NOT NULL AND (NEW.left_at IS NULL OR NEW.removed_at IS NULL) THEN
  RAISE EXCEPTION 'NOT_EMPLOYED: mark them as employed first' USING ERRCODE='check_violation'; END IF;
 RETURN NEW;
END $$;

-- Same body as before plus an optional reason. The old 7-argument form is dropped so a named-argument call stays unambiguous.
DROP FUNCTION public.waves_company_employment_set(uuid, uuid, boolean, date, text, boolean, text);
CREATE FUNCTION public.waves_company_employment_set(p_group_id uuid, p_member_id uuid, p_employed boolean, p_ended_on date DEFAULT NULL::date, p_note text DEFAULT NULL::text, p_clear_employee_id boolean DEFAULT false, p_new_employee_id text DEFAULT NULL::text, p_reason text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE me uuid; t public.group_members%ROWTYPE; v_note text:=nullif(btrim(coalesce(p_note,'')),''); v_day date:=coalesce(p_ended_on,current_date); v_reason text:=nullif(btrim(coalesce(p_reason,'')),'');
BEGIN
 me:=public.waves_company_actor(p_group_id);
 IF p_employed IS NULL THEN RAISE EXCEPTION 'INVALID_DATA'; END IF;
 IF v_reason IS NOT NULL AND v_reason NOT IN ('resigned','job_over','removed','absconded','deceased','other') THEN RAISE EXCEPTION 'INVALID_DATA' USING ERRCODE='check_violation'; END IF;
 PERFORM 1 FROM public.groups WHERE id=p_group_id FOR UPDATE;
 SELECT * INTO t FROM public.group_members WHERE id=p_member_id AND group_id=p_group_id AND merged_into_member_id IS NULL FOR UPDATE;
 IF NOT FOUND OR t.role::text NOT IN ('member','manager') THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 IF t.id=me THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 IF NOT coalesce(public.is_group_admin(p_group_id) OR (t.role::text='member' AND t.manager_id=me AND EXISTS(SELECT 1 FROM public.group_members WHERE id=me AND role::text='manager')),false) THEN
  RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 IF p_employed THEN
  IF t.left_at IS NULL AND t.removed_at IS NULL THEN RETURN; END IF;
  UPDATE public.group_members SET left_at=NULL,removed_at=NULL,removed_by=NULL,employment_ended_on=NULL,employment_note=NULL,employment_reason=NULL,updated_at=now(),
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
 UPDATE public.group_members SET left_at=now(),removed_at=now(),removed_by=public.waves_current_profile_id(),employment_ended_on=v_day,employment_note=v_note,employment_reason=v_reason,updated_at=now() WHERE id=t.id;
 -- Nothing stays open for someone who has left: a pending leave request is declined and they stop being a task helper.
 UPDATE public.company_leave SET status='rejected',decided_by=me,decision_note='Employment ended',updated_at=now() WHERE group_id=p_group_id AND member_id=t.id AND status='pending' AND deleted_at IS NULL;
 UPDATE public.company_work_tasks SET helper_ids=array_remove(helper_ids,t.id),updated_at=now() WHERE group_id=p_group_id AND t.id=ANY(helper_ids);
EXCEPTION WHEN unique_violation THEN RAISE EXCEPTION 'EMPLOYEE_ID_TAKEN' USING ERRCODE='check_violation';
END $function$;
REVOKE ALL ON FUNCTION public.waves_company_employment_set(uuid,uuid,boolean,date,text,boolean,text,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.waves_company_employment_set(uuid,uuid,boolean,date,text,boolean,text,text) TO authenticated,service_role;

-- 3. Guards and the reimbursement netting: write-off kind frozen, undo bypass keyed on waves.company_undo, write-offs reduce credits.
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
 IF TG_OP='UPDATE' AND (OLD.reimbursement_id IS NOT NULL OR OLD.reimbursement_details IS NOT NULL)
  AND current_setting('waves.company_undo',true) IS DISTINCT FROM coalesce(OLD.reimbursement_id,OLD.id)::text THEN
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

CREATE OR REPLACE FUNCTION public.waves_company_review_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
 IF TG_OP='UPDATE' AND current_setting('waves.company_undo',true) IS NOT DISTINCT FROM coalesce(OLD.reimbursement_id,OLD.id)::text THEN RETURN NEW; END IF;
 IF NEW.deleted_at IS NULL AND NOT EXISTS(SELECT 1 FROM public.groups WHERE id=NEW.group_id AND deleted_at IS NULL) THEN RAISE EXCEPTION 'GROUP_DELETED'; END IF;
 IF NEW.paid_by_company OR NEW.entry_kind IN ('allocation','pool_return','pool_adjustment','pool_request','wage_payment','advance_writeoff') OR (NEW.entry_kind IN ('advance','reimbursement') AND EXISTS(SELECT 1 FROM public.group_members WHERE id=NEW.created_by AND role::text='manager')) THEN NEW.status:='approved'; RETURN NEW; END IF;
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

CREATE OR REPLACE FUNCTION public.waves_company_phase4_entry_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
 IF TG_OP='UPDATE' AND public.waves_company_bookkeeping_update(OLD,NEW) THEN RETURN NEW; END IF;
 -- Undo of a wage payment: only the void columns change.
 IF TG_OP='UPDATE' AND OLD.entry_kind='wage_payment' AND current_setting('waves.company_undo',true)=OLD.id::text
  AND (to_jsonb(NEW)-ARRAY['deleted_at','void_reason','version','updated_by','updated_at','updated_seq'])=(to_jsonb(OLD)-ARRAY['deleted_at','void_reason','version','updated_by','updated_at','updated_seq']) THEN RETURN NEW; END IF;
 -- An advance that a write-off was sized against is frozen (editing it would turn the write-off into money owed to the person).
 IF TG_OP<>'INSERT' AND OLD.entry_kind='advance' AND EXISTS(SELECT 1 FROM public.company_entries w WHERE w.group_id=OLD.group_id AND w.member_id=OLD.member_id AND w.entry_kind='advance_writeoff' AND w.deleted_at IS NULL) AND NOT (TG_OP='UPDATE' AND (to_jsonb(NEW)-ARRAY['reimbursement_id','version','updated_by','updated_at','updated_seq'])=(to_jsonb(OLD)-ARRAY['reimbursement_id','version','updated_by','updated_at','updated_seq'])) AND EXISTS(SELECT 1 FROM public.groups WHERE id=OLD.group_id) THEN RAISE EXCEPTION 'ENTRY_FROZEN: advance already written off'; END IF;
 -- A write-off is never edited or voided; only a reimbursement may link/release it.
 IF OLD.entry_kind='advance_writeoff' AND TG_OP<>'INSERT' AND NOT (TG_OP='UPDATE' AND (to_jsonb(NEW)-ARRAY['reimbursement_id','version','updated_by','updated_at','updated_seq'])=(to_jsonb(OLD)-ARRAY['reimbursement_id','version','updated_by','updated_at','updated_seq'])) AND EXISTS(SELECT 1 FROM public.groups WHERE id=OLD.group_id) THEN RAISE EXCEPTION 'ENTRY_FROZEN'; END IF;
 IF TG_OP<>'INSERT' AND OLD.entry_kind IN ('allocation','pool_return','pool_adjustment','pool_request','wage_payment') AND NOT (TG_OP='DELETE' AND NOT EXISTS(SELECT 1 FROM public.groups WHERE id=OLD.group_id)) THEN RAISE EXCEPTION 'ENTRY_FROZEN'; END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF;
 IF TG_OP='UPDATE' AND (NEW.funding_manager_id IS DISTINCT FROM OLD.funding_manager_id OR ((OLD.funding_manager_id IS NOT NULL OR OLD.wage_run_id IS NOT NULL) AND (NEW.member_id,NEW.group_id) IS DISTINCT FROM (OLD.member_id,OLD.group_id))) THEN RAISE EXCEPTION 'ENTRY_SCOPE_IMMUTABLE'; END IF;
 IF NEW.project_id IS NOT NULL AND (TG_OP='INSERT' OR NEW.project_id IS DISTINCT FROM OLD.project_id) AND NOT EXISTS(SELECT 1 FROM public.company_projects WHERE id=NEW.project_id AND group_id=NEW.group_id AND archived_at IS NULL AND deleted_at IS NULL) THEN RAISE EXCEPTION 'INVALID_PROJECT'; END IF;
 IF NEW.funding_manager_id IS NOT NULL AND TG_OP='INSERT' AND NOT EXISTS(SELECT 1 FROM public.group_members WHERE id=NEW.funding_manager_id AND group_id=NEW.group_id AND role::text='manager' AND left_at IS NULL AND removed_at IS NULL) THEN RAISE EXCEPTION 'INVALID_MANAGER'; END IF;
 RETURN NEW;
END $function$;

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
 AND reimbursement_id IS NULL AND reimbursement_details IS NULL AND occurred_on<=p_cutoff AND entry_kind IN ('advance','reimbursement','advance_writeoff') ORDER BY id FOR UPDATE;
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
 coalesce(sum(CASE WHEN (entry_kind='reimbursement' AND direction='employee_to_company') OR entry_kind='advance_writeoff' THEN -amount ELSE amount END),0)
 INTO adjustment_ids,credits_minor FROM public.company_entries
 WHERE group_id=p_group_id AND member_id=p_member_id AND deleted_at IS NULL AND status='approved'
 AND reimbursement_id IS NULL AND reimbursement_details IS NULL AND occurred_on<=p_cutoff AND entry_kind IN ('advance','reimbursement','advance_writeoff');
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

-- 4. What a person still owes the company in advances: unlinked advances + payouts - cash returned - write-offs - recovered through wages.
-- Mirrors the credits waves_company_reimburse nets. Internal: no client may call it.
CREATE FUNCTION public.waves_company_advance_owed(p_group_id uuid, p_member_id uuid) RETURNS bigint
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public','pg_temp' AS $$
 SELECT greatest(0,
  coalesce((SELECT sum(CASE WHEN (entry_kind='reimbursement' AND direction='employee_to_company') OR entry_kind='advance_writeoff' THEN -amount ELSE amount END)
   FROM public.company_entries WHERE group_id=p_group_id AND member_id=p_member_id AND deleted_at IS NULL AND status='approved'
   AND reimbursement_id IS NULL AND reimbursement_details IS NULL AND entry_kind IN ('advance','reimbursement','advance_writeoff')),0)
  - coalesce((SELECT sum(recovery_minor) FROM public.company_entries WHERE group_id=p_group_id AND member_id=p_member_id AND entry_kind='wage_payment' AND deleted_at IS NULL AND reimbursement_id IS NULL),0))::bigint $$;
REVOKE ALL ON FUNCTION public.waves_company_advance_owed(uuid,uuid) FROM PUBLIC,anon,authenticated;

-- 5. Write off an advance (owner only, reason required). Idempotent on the entry id.
CREATE FUNCTION public.waves_company_advance_writeoff(p_group_id uuid, p_entry_id uuid, p_member_id uuid, p_amount bigint, p_reason text) RETURNS uuid
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','pg_temp' AS $function$
DECLARE actor uuid; v_reason text:=btrim(coalesce(p_reason,'')); h text; ex public.company_entries%ROWTYPE; cur character(3);
BEGIN
 actor:=public.waves_company_actor(p_group_id);
 IF public.waves_agent_client_id() IS NOT NULL OR NOT public.is_group_admin(p_group_id) THEN RAISE EXCEPTION 'ADMIN_ONLY' USING ERRCODE='insufficient_privilege'; END IF;
 IF p_entry_id IS NULL OR p_member_id IS NULL OR p_amount IS NULL OR p_amount<=0 THEN RAISE EXCEPTION 'INVALID_DATA' USING ERRCODE='check_violation'; END IF;
 IF length(v_reason)<1 THEN RAISE EXCEPTION 'REASON_REQUIRED' USING ERRCODE='check_violation'; END IF;
 IF length(v_reason)>200 THEN RAISE EXCEPTION 'INVALID_DATA' USING ERRCODE='check_violation'; END IF;
 h:=encode(sha256(convert_to(jsonb_build_array(p_group_id,p_member_id,p_amount::text,v_reason)::text,'UTF8')),'hex');
 PERFORM pg_advisory_xact_lock(hashtextextended(p_entry_id::text,0));
 SELECT * INTO ex FROM public.company_entries WHERE id=p_entry_id;
 IF FOUND THEN
  IF ex.group_id=p_group_id AND ex.entry_kind='advance_writeoff' AND ex.request_hash=h THEN RETURN ex.id; END IF;
  RAISE EXCEPTION 'IDEMPOTENCY_CONFLICT' USING ERRCODE='check_violation';
 END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(p_group_id::text,4)); PERFORM 1 FROM public.groups WHERE id=p_group_id FOR UPDATE;
 PERFORM pg_advisory_xact_lock(hashtextextended(p_member_id::text,3));
 IF NOT EXISTS(SELECT 1 FROM public.group_members WHERE id=p_member_id AND group_id=p_group_id AND role::text IN ('member','manager') AND merged_into_member_id IS NULL) THEN RAISE EXCEPTION 'UNKNOWN_MEMBER' USING ERRCODE='insufficient_privilege'; END IF;
 IF p_amount>public.waves_company_advance_owed(p_group_id,p_member_id) THEN RAISE EXCEPTION 'WRITEOFF_TOO_HIGH' USING ERRCODE='check_violation'; END IF;
 SELECT default_currency INTO cur FROM public.groups WHERE id=p_group_id;
 INSERT INTO public.company_entries(id,group_id,member_id,entry_kind,amount,currency,calc_mode,occurred_on,status,note,created_by,updated_by,request_hash)
 VALUES(p_entry_id,p_group_id,p_member_id,'advance_writeoff',p_amount,cur,'typed',current_date,'approved',v_reason,actor,actor,h);
 RETURN p_entry_id;
END $function$;
REVOKE ALL ON FUNCTION public.waves_company_advance_writeoff(uuid,uuid,uuid,bigint,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.waves_company_advance_writeoff(uuid,uuid,uuid,bigint,text) TO authenticated,service_role;

-- 6. Undo. One rule: the owner, or the person who made the payment within 24 hours (a manager only for their own team).
CREATE FUNCTION public.waves_company_undo_allowed(p_group_id uuid, p_member_id uuid, p_created_by uuid, p_created_at timestamptz, p_actor uuid) RETURNS boolean
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public','pg_temp' AS $$
 SELECT public.waves_agent_client_id() IS NULL AND (public.is_group_admin(p_group_id)
  OR (p_created_by IS NOT DISTINCT FROM p_actor AND p_created_at>now()-interval '24 hours' AND p_member_id IS NOT NULL AND public.waves_company_team(p_group_id,p_member_id))) $$;
REVOKE ALL ON FUNCTION public.waves_company_undo_allowed(uuid,uuid,uuid,timestamptz,uuid) FROM PUBLIC,anon,authenticated;

CREATE FUNCTION public.waves_company_reimburse_undo(p_reimbursement_id uuid, p_reason text) RETURNS void
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','pg_temp' AS $function$
DECLARE r public.company_entries%ROWTYPE; actor uuid; v_reason text:=btrim(coalesce(p_reason,'')); released int;
BEGIN
 r:=public.waves_company_entry_lock(p_reimbursement_id);
 actor:=public.waves_company_actor(r.group_id);
 IF NOT public.waves_company_undo_allowed(r.group_id,r.member_id,r.created_by,r.created_at,actor) THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 IF r.entry_kind<>'reimbursement' OR r.reimbursement_details IS NULL THEN RAISE EXCEPTION 'NOT_UNDOABLE' USING ERRCODE='check_violation'; END IF;
 IF r.deleted_at IS NOT NULL THEN RETURN; END IF;
 IF length(v_reason)<1 THEN RAISE EXCEPTION 'REASON_REQUIRED' USING ERRCODE='check_violation'; END IF;
 IF length(v_reason)>500 THEN RAISE EXCEPTION 'INVALID_DATA' USING ERRCODE='check_violation'; END IF;
 SELECT count(*) INTO released FROM public.company_entries WHERE reimbursement_id=r.id AND id<>r.id AND entry_kind NOT IN ('expense','allowance');
 -- Advances / recoveries released here were netted out of any later payment: undo the latest first.
 IF released>0 AND EXISTS(SELECT 1 FROM public.company_entries x WHERE x.group_id=r.group_id AND x.member_id=r.member_id AND x.deleted_at IS NULL AND x.id<>r.id AND x.created_at>r.created_at
   AND (x.entry_kind='wage_payment' OR (x.entry_kind='reimbursement' AND x.reimbursement_details IS NOT NULL))) THEN RAISE EXCEPTION 'UNDO_LATER_DEPENDS' USING ERRCODE='check_violation'; END IF;
 PERFORM set_config('waves.company_reimburse',r.id::text,true); PERFORM set_config('waves.company_undo',r.id::text,true);
 UPDATE public.company_entries SET reimbursement_id=NULL,status=CASE WHEN entry_kind IN ('expense','allowance') THEN 'approved' ELSE status END,version=version+1,updated_by=actor,updated_at=now()
  WHERE reimbursement_id=r.id AND id<>r.id;
 UPDATE public.company_entries SET deleted_at=now(),void_reason=v_reason,version=version+1,updated_by=actor,updated_at=now() WHERE id=r.id;
 PERFORM set_config('waves.company_reimburse','',true); PERFORM set_config('waves.company_undo','',true);
 PERFORM public.waves_company_notify(r.group_id,ARRAY[r.member_id],actor,'company_payment_undone','A payment to you was undone',v_reason,
  jsonb_build_object('amount',r.amount::text,'currency',r.currency,'description',v_reason),'company_payment_undone:'||r.id);
END $function$;
REVOKE ALL ON FUNCTION public.waves_company_reimburse_undo(uuid,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.waves_company_reimburse_undo(uuid,text) TO authenticated,service_role;

CREATE FUNCTION public.waves_company_wage_undo(p_run_id uuid, p_member_id uuid, p_reason text) RETURNS void
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','pg_temp' AS $function$
DECLARE r public.company_entries%ROWTYPE; actor uuid; v_reason text:=btrim(coalesce(p_reason,'')); eid uuid;
BEGIN
 SELECT id INTO eid FROM public.company_entries WHERE wage_run_id=p_run_id AND member_id=p_member_id AND entry_kind='wage_payment';
 IF eid IS NULL THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 r:=public.waves_company_entry_lock(eid);
 actor:=public.waves_company_actor(r.group_id);
 IF NOT public.waves_company_undo_allowed(r.group_id,r.member_id,r.created_by,r.created_at,actor) THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 IF r.deleted_at IS NOT NULL THEN RETURN; END IF;
 IF length(v_reason)<1 THEN RAISE EXCEPTION 'REASON_REQUIRED' USING ERRCODE='check_violation'; END IF;
 IF length(v_reason)>500 THEN RAISE EXCEPTION 'INVALID_DATA' USING ERRCODE='check_violation'; END IF;
 -- A reimbursement already took this run's recovery into account, and a later run's recovery was computed after it.
 IF r.reimbursement_id IS NOT NULL OR EXISTS(SELECT 1 FROM public.company_entries x WHERE x.group_id=r.group_id AND x.member_id=r.member_id AND x.entry_kind='wage_payment' AND x.deleted_at IS NULL AND x.id<>r.id AND (x.period_end>r.period_end OR (r.wage_due_minor IS NOT NULL AND x.due_paid_minor IS NOT NULL AND x.created_at>r.created_at))) THEN
  RAISE EXCEPTION 'UNDO_LATER_DEPENDS' USING ERRCODE='check_violation'; END IF;
 PERFORM set_config('waves.company_undo',r.id::text,true); PERFORM set_config('waves.company_reimburse',r.id::text,true);
 UPDATE public.company_entries SET reimbursement_id=NULL,status='approved',version=version+1,updated_by=actor,updated_at=now() WHERE reimbursement_id=r.id AND id<>r.id;
 UPDATE public.company_entries SET deleted_at=now(),void_reason=v_reason,version=version+1,updated_by=actor,updated_at=now() WHERE id=r.id;
 PERFORM set_config('waves.company_reimburse','',true); PERFORM set_config('waves.company_undo','',true);
 PERFORM public.waves_company_notify(r.group_id,ARRAY[r.member_id],actor,'company_payment_undone','A payment to you was undone',v_reason,
  jsonb_build_object('amount',r.amount::text,'currency',r.currency,'description',v_reason),'company_payment_undone:'||r.id);
END $function$;
REVOKE ALL ON FUNCTION public.waves_company_wage_undo(uuid,uuid,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.waves_company_wage_undo(uuid,uuid,text) TO authenticated,service_role;

-- Client bill payment (owner only: a payment row carries neither author nor time): the payment leaves the live list (so old apps and PDFs show the right balance) and is kept in voided_payments.
CREATE FUNCTION public.waves_company_doc_payment_void(p_doc_id uuid, p_payment_id uuid, p_reason text) RETURNS void
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','pg_temp' AS $function$
DECLARE r public.company_documents%ROWTYPE; actor uuid; v_reason text:=btrim(coalesce(p_reason,'')); pay jsonb; v_paid bigint;
BEGIN
 SELECT * INTO r FROM public.company_documents WHERE id=p_doc_id FOR UPDATE;
 IF NOT FOUND OR r.deleted_at IS NOT NULL THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 actor:=public.waves_company_actor(r.group_id);
 IF public.waves_agent_client_id() IS NOT NULL OR NOT public.waves_company_paid_visible(r.group_id,r.created_by)
  OR NOT public.is_group_admin(r.group_id) THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 IF r.doc_type<>'bill' OR p_payment_id IS NULL THEN RAISE EXCEPTION 'INVALID_DATA'; END IF;
 IF EXISTS(SELECT 1 FROM jsonb_array_elements(coalesce(r.voided_payments,'[]')) p WHERE p->>'id'=p_payment_id::text) THEN RETURN; END IF;
 SELECT p INTO pay FROM jsonb_array_elements(r.payments) p WHERE p->>'id'=p_payment_id::text;
 IF pay IS NULL THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 IF length(v_reason)<1 THEN RAISE EXCEPTION 'REASON_REQUIRED' USING ERRCODE='check_violation'; END IF;
 IF length(v_reason)>500 THEN RAISE EXCEPTION 'INVALID_DATA' USING ERRCODE='check_violation'; END IF;
 v_paid:=r.paid_minor-(pay->>'amountMinor')::bigint;
 UPDATE public.company_documents SET
  payments=coalesce((SELECT jsonb_agg(p) FROM jsonb_array_elements(r.payments) p WHERE p->>'id'<>p_payment_id::text),'[]'::jsonb),
  voided_payments=coalesce(r.voided_payments,'[]'::jsonb)||jsonb_build_array(pay||jsonb_build_object('voidedAt',now(),'voidedBy',actor,'reason',v_reason)),
  paid_minor=v_paid,status=CASE WHEN v_paid=0 THEN 'unpaid' WHEN v_paid<total_minor THEN 'part_paid' ELSE 'paid' END,
  version=version+1,updated_by=actor,updated_at=now() WHERE id=p_doc_id;
END $function$;
REVOKE ALL ON FUNCTION public.waves_company_doc_payment_void(uuid,uuid,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.waves_company_doc_payment_void(uuid,uuid,text) TO authenticated,service_role;

-- 7. Rejoin wording (G-28): a person the owner marked as not employed is still refused with 'REMOVED' (old edge function and apps
-- keep working), plus a flag so the edge function can tell them to ask the owner to mark them as working again.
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
  RETURN jsonb_build_object('ok',false,'reason','REMOVED','not_employed',true); END IF;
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

-- A retried payment request whose payment was voided is a no-op, not a second payment.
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
 IF EXISTS(SELECT 1 FROM jsonb_array_elements(r.payments||coalesce(r.voided_payments,'[]'::jsonb)) p WHERE p->>'id' = p_payment_id::text) THEN RETURN; END IF;
 v_paid := r.paid_minor + p_amount;
 IF v_paid > r.total_minor THEN RAISE EXCEPTION 'OVERPAID'; END IF;
 UPDATE public.company_documents SET payments = payments || jsonb_build_array(jsonb_build_object('id', p_payment_id, 'amountMinor', p_amount, 'paidOn', p_paid_on)),
  paid_minor = v_paid, status = CASE WHEN v_paid < total_minor THEN 'part_paid' ELSE 'paid' END,
  version = version + 1, updated_by = v_me, updated_at = now() WHERE id = p_doc_id;
END $function$;
