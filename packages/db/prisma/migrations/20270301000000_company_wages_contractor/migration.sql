-- Contractor wages (G-01..G-04, part of G-05): hours + overtime, piece-rate, owner-chosen recovery, deductions,
-- rounding, part pay carried as "wages due", pay type saved on the person, and last wages for a departed person.
-- Everything is a new nullable column or an optional RPC argument: old apps and old payloads behave as before.
ALTER TABLE public.group_members
 ADD COLUMN pay_type text CHECK(pay_type IN ('daily','weekly','monthly','hourly','piece')),
 ADD COLUMN pay_amount_minor bigint CHECK(pay_amount_minor>=0),
 ADD COLUMN hourly_rate_minor bigint CHECK(hourly_rate_minor>=0),
 ADD COLUMN ot_rate_minor bigint CHECK(ot_rate_minor>=0);
ALTER TABLE public.company_attendance
 ADD COLUMN hours numeric(4,2) CHECK(hours>0 AND hours<=24),
 ADD COLUMN ot_hours numeric(4,2) CHECK(ot_hours>0 AND ot_hours<=24),
 ADD CONSTRAINT company_attendance_hours_present CHECK(status<>'absent' OR (hours IS NULL AND ot_hours IS NULL));
ALTER TABLE public.company_entries
 ADD COLUMN hours numeric(8,2), ADD COLUMN qty numeric(12,3), ADD COLUMN unit_label text CHECK(length(unit_label)<=20),
 ADD COLUMN ot_hours numeric(8,2), ADD COLUMN ot_rate_minor bigint,
 ADD COLUMN deductions jsonb, ADD COLUMN rounding_minor bigint, ADD COLUMN wage_due_minor bigint CHECK(wage_due_minor>0), ADD COLUMN due_paid_minor bigint CHECK(due_paid_minor>0);
DO $$ DECLARE c record; BEGIN
 FOR c IN SELECT conname FROM pg_constraint WHERE conrelid='public.company_entries'::regclass AND conname IN ('company_entries_mode_v4','company_entries_rate_v4','company_wage_shape') LOOP
  EXECUTE format('ALTER TABLE public.company_entries DROP CONSTRAINT %I',c.conname);
 END LOOP;
END $$;
ALTER TABLE public.company_entries
 ADD CONSTRAINT company_entries_mode_v5 CHECK(calc_mode IN ('typed','days_rate','fixed_weekly','fixed_monthly','distance_rate','hours_rate','qty_rate')),
 ADD CONSTRAINT company_entries_rate_v5 CHECK(
 (calc_mode='days_rate' AND entry_kind IN ('allowance','wages','wage_payment') AND days>0 AND days IS NOT NULL AND rate_minor>=0 AND rate_minor IS NOT NULL AND distance_km IS NULL) OR
 (calc_mode='distance_rate' AND entry_kind='expense' AND category IN ('fuel','transport') AND category IS NOT NULL AND days IS NULL AND distance_km>0 AND distance_km IS NOT NULL AND rate_minor>=0 AND rate_minor IS NOT NULL) OR
 (calc_mode='hours_rate' AND entry_kind='wage_payment' AND hours>0 AND rate_minor>=0 AND rate_minor IS NOT NULL AND days IS NULL AND distance_km IS NULL) OR
 (calc_mode='qty_rate' AND entry_kind='wage_payment' AND qty>0 AND rate_minor>=0 AND rate_minor IS NOT NULL AND days IS NULL AND distance_km IS NULL) OR
 (calc_mode IN ('typed','fixed_weekly','fixed_monthly') AND days IS NULL AND rate_minor IS NULL AND distance_km IS NULL AND (calc_mode='typed' OR entry_kind IN ('wages','wage_payment')))),
 ADD CONSTRAINT company_entries_wage_extra CHECK(entry_kind='wage_payment' OR (hours IS NULL AND qty IS NULL AND unit_label IS NULL AND ot_hours IS NULL AND ot_rate_minor IS NULL AND deductions IS NULL AND rounding_minor IS NULL AND wage_due_minor IS NULL AND due_paid_minor IS NULL)),
 ADD CONSTRAINT company_entries_hours_qty_shape CHECK((calc_mode='hours_rate' OR hours IS NULL) AND (calc_mode='qty_rate' OR (qty IS NULL AND unit_label IS NULL)) AND ((ot_hours IS NULL)=(ot_rate_minor IS NULL))),
 ADD CONSTRAINT company_wage_shape CHECK((entry_kind='wage_payment' AND wage_run_id IS NOT NULL AND gross_minor IS NOT NULL AND claims_minor IS NOT NULL AND recovery_minor IS NOT NULL AND gross_minor>=claims_minor AND claims_minor>=0 AND recovery_minor BETWEEN 0 AND gross_minor AND period_start IS NOT NULL AND period_end>=period_start
  AND (amount=gross_minor-recovery_minor OR deductions IS NOT NULL OR rounding_minor IS NOT NULL OR wage_due_minor IS NOT NULL OR due_paid_minor IS NOT NULL)) OR
 (entry_kind<>'wage_payment' AND wage_run_id IS NULL AND gross_minor IS NULL AND claims_minor IS NULL AND recovery_minor IS NULL AND period_start IS NULL AND period_end IS NULL));

-- The new pay columns are written only by the rate RPC, like daily_rate_minor.
CREATE FUNCTION public.waves_company_pay_columns_guard() RETURNS trigger
 LANGUAGE plpgsql SET search_path TO 'public','pg_temp' AS $$
BEGIN
 IF current_user IN ('anon','authenticated') AND (
  (TG_OP='INSERT' AND (NEW.pay_type IS NOT NULL OR NEW.pay_amount_minor IS NOT NULL OR NEW.hourly_rate_minor IS NOT NULL OR NEW.ot_rate_minor IS NOT NULL)) OR
  (TG_OP='UPDATE' AND (NEW.pay_type IS DISTINCT FROM OLD.pay_type OR NEW.pay_amount_minor IS DISTINCT FROM OLD.pay_amount_minor OR NEW.hourly_rate_minor IS DISTINCT FROM OLD.hourly_rate_minor OR NEW.ot_rate_minor IS DISTINCT FROM OLD.ot_rate_minor))) THEN
  RAISE EXCEPTION 'FORBIDDEN_COLUMN: use company member rate RPC' USING ERRCODE='insufficient_privilege';
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER company_pay_columns_guard BEFORE INSERT OR UPDATE ON public.group_members FOR EACH ROW EXECUTE FUNCTION public.waves_company_pay_columns_guard();
REVOKE ALL ON FUNCTION public.waves_company_pay_columns_guard() FROM PUBLIC,anon,authenticated;

-- Rate RPC: the new arguments are optional (null = leave as is), so the three-argument call still works.
DROP FUNCTION public.waves_company_member_rate_set(uuid,uuid,bigint);
CREATE FUNCTION public.waves_company_member_rate_set(p_group_id uuid,p_member_id uuid,p_daily_rate_minor bigint,p_pay_type text DEFAULT NULL,p_pay_amount_minor bigint DEFAULT NULL,p_hourly_rate_minor bigint DEFAULT NULL,p_ot_rate_minor bigint DEFAULT NULL) RETURNS void
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','pg_temp' AS $$
BEGIN
 PERFORM public.waves_company_actor(p_group_id);
 IF NOT public.is_group_admin(p_group_id) AND NOT public.waves_company_team(p_group_id,p_member_id) THEN RAISE EXCEPTION 'ADMIN_ONLY' USING ERRCODE='insufficient_privilege'; END IF;
 IF p_pay_type IS NOT NULL AND p_pay_type NOT IN ('daily','weekly','monthly','hourly','piece') THEN RAISE EXCEPTION 'INVALID_DATA: pay type'; END IF;
 IF least(coalesce(p_pay_amount_minor,0),coalesce(p_hourly_rate_minor,0),coalesce(p_ot_rate_minor,0),coalesce(p_daily_rate_minor,0))<0 OR greatest(coalesce(p_pay_amount_minor,0),coalesce(p_hourly_rate_minor,0),coalesce(p_ot_rate_minor,0),coalesce(p_daily_rate_minor,0))>100000000000 THEN RAISE EXCEPTION 'INVALID_RATE'; END IF;
 UPDATE public.group_members SET daily_rate_minor=p_daily_rate_minor,
  pay_type=coalesce(p_pay_type,pay_type), pay_amount_minor=CASE WHEN p_pay_type IS NOT NULL THEN p_pay_amount_minor ELSE pay_amount_minor END,
  hourly_rate_minor=coalesce(p_hourly_rate_minor,hourly_rate_minor), ot_rate_minor=coalesce(p_ot_rate_minor,ot_rate_minor), updated_at=now()
 WHERE id=p_member_id AND group_id=p_group_id AND left_at IS NULL;
 IF NOT FOUND THEN RAISE EXCEPTION 'UNKNOWN_MEMBER' USING ERRCODE='insufficient_privilege'; END IF;
END $$;
REVOKE ALL ON FUNCTION public.waves_company_member_rate_set(uuid,uuid,bigint,text,bigint,bigint,bigint) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.waves_company_member_rate_set(uuid,uuid,bigint,text,bigint,bigint,bigint) TO authenticated,service_role;

-- Attendance: optional hours and overtime hours on a mark (null = keep what is there; 0 clears; refused on an absent day).
DROP FUNCTION public.waves_company_attendance_set(uuid,uuid,date,text,text);
CREATE FUNCTION public.waves_company_attendance_set(p_group_id uuid,p_member_id uuid,p_day date,p_status text,p_note text,p_hours numeric DEFAULT NULL,p_ot_hours numeric DEFAULT NULL) RETURNS void
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','pg_temp' AS $$
DECLARE v_me uuid; v_note text:=nullif(btrim(coalesce(p_note,'')),'');
BEGIN
 v_me:=public.waves_company_actor(p_group_id);
 IF NOT public.is_group_admin(p_group_id) AND NOT public.waves_company_team(p_group_id,p_member_id) THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 IF p_day IS NULL OR p_day>current_date+1 OR p_day<current_date-400 THEN RAISE EXCEPTION 'INVALID_DATA: day'; END IF;
 IF p_status IS NOT NULL AND p_status NOT IN ('present','half','absent') THEN RAISE EXCEPTION 'INVALID_DATA: status'; END IF;
 IF length(coalesce(v_note,''))>200 THEN RAISE EXCEPTION 'INVALID_DATA: note'; END IF;
 IF p_hours<0 OR p_hours>24 OR p_ot_hours<0 OR p_ot_hours>24 OR p_hours<>round(p_hours,2) OR p_ot_hours<>round(p_ot_hours,2) THEN RAISE EXCEPTION 'INVALID_HOURS'; END IF;
 IF p_status='absent' AND (coalesce(p_hours,0)>0 OR coalesce(p_ot_hours,0)>0) THEN RAISE EXCEPTION 'INVALID_HOURS: absent day'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.group_members WHERE id=p_member_id AND group_id=p_group_id AND role::text='member' AND left_at IS NULL AND removed_at IS NULL AND merged_into_member_id IS NULL) THEN RAISE EXCEPTION 'UNKNOWN_MEMBER' USING ERRCODE='insufficient_privilege'; END IF;
 IF p_status IS NULL THEN
  UPDATE public.company_attendance SET deleted_at=now(),updated_at=now(),marked_by=v_me,hours=NULL,ot_hours=NULL WHERE group_id=p_group_id AND member_id=p_member_id AND day=p_day AND deleted_at IS NULL;
 ELSE
  INSERT INTO public.company_attendance(group_id,member_id,day,status,note,marked_by,hours,ot_hours) VALUES(p_group_id,p_member_id,p_day,p_status,v_note,v_me,nullif(p_hours,0),nullif(p_ot_hours,0))
  ON CONFLICT(group_id,member_id,day) DO UPDATE SET status=EXCLUDED.status,note=EXCLUDED.note,marked_by=v_me,deleted_at=NULL,updated_at=now(),
   hours=CASE WHEN EXCLUDED.status='absent' THEN NULL WHEN p_hours IS NOT NULL THEN nullif(p_hours,0) WHEN company_attendance.deleted_at IS NOT NULL THEN NULL ELSE company_attendance.hours END,
   ot_hours=CASE WHEN EXCLUDED.status='absent' THEN NULL WHEN p_ot_hours IS NOT NULL THEN nullif(p_ot_hours,0) WHEN company_attendance.deleted_at IS NOT NULL THEN NULL ELSE company_attendance.ot_hours END;
 END IF;
END $$;
REVOKE ALL ON FUNCTION public.waves_company_attendance_set(uuid,uuid,date,text,text,numeric,numeric) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.waves_company_attendance_set(uuid,uuid,date,text,text,numeric,numeric) TO authenticated,service_role;

CREATE OR REPLACE FUNCTION public.waves_company_wage_pay(p_group_id uuid,p_run_id uuid,p_period_start date,p_period_end date,p_paid_on date,p_lines jsonb) RETURNS uuid
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','pg_temp' AS $$
DECLARE actor uuid; owner boolean; h text; old public.company_wage_runs%ROWTYPE; line jsonb; claim jsonb; r public.company_entries%ROWTYPE;
 splits jsonb; split jsonb; ded jsonb; ded_item jsonb; ded_sum numeric; ded_keep jsonb; due numeric; outstanding_due numeric; payable numeric; paid numeric; rounding numeric; ot numeric; ot_h numeric; ot_rate bigint; hrs numeric; qty_n numeric; unit text; rec_in numeric; exp_digits integer; split_sum numeric; split_project uuid; employee uuid; payment uuid; funding uuid; project uuid; mode text; q numeric; rate bigint; base numeric; claims numeric; outstanding numeric; recovery numeric; gross numeric; net numeric; cur character(3); money_key text; lock_id uuid;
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
  IF NOT EXISTS(SELECT 1 FROM public.group_members WHERE id=employee AND group_id=p_group_id AND role::text='member' AND merged_into_member_id IS NULL AND ((left_at IS NULL AND removed_at IS NULL) OR (employment_ended_on IS NOT NULL AND p_period_end<=employment_ended_on))) OR (NOT owner AND NOT public.waves_company_team(p_group_id,employee)) THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 END LOOP;
 IF EXISTS(SELECT 1 FROM jsonb_array_elements(p_lines) l GROUP BY l->>'memberId' HAVING count(*)>1) OR EXISTS(SELECT 1 FROM jsonb_array_elements(p_lines) l GROUP BY l->>'paymentEntryId' HAVING count(*)>1) THEN RAISE EXCEPTION 'DUPLICATE_LINE'; END IF;
 h:=encode(sha256(convert_to(jsonb_build_array(p_group_id,p_period_start,p_period_end,p_paid_on,p_lines)::text,'UTF8')),'hex');
 PERFORM pg_advisory_xact_lock(hashtextextended(p_run_id::text,0));
 SELECT * INTO old FROM public.company_wage_runs WHERE id=p_run_id;
 IF FOUND THEN
  IF old.group_id=p_group_id AND old.request_hash=h THEN RETURN p_run_id; END IF;
  RAISE EXCEPTION 'IDEMPOTENCY_CONFLICT';
 END IF;
 -- After the replay lookup, so an exact retry of a payment that already went through still answers. Same date bounds as other company entries: nobody dates a payment in the future; a manager is also held to the back-date window.
 IF p_paid_on>current_date+1 THEN RAISE EXCEPTION 'INVALID_DATE: not in the future' USING ERRCODE='check_violation'; END IF;
 PERFORM public.waves_company_entry_bounds(1,p_paid_on,NOT owner);
 FOR lock_id IN SELECT (l->>'memberId')::uuid FROM jsonb_array_elements(p_lines) l ORDER BY (l->>'memberId')::uuid LOOP
  PERFORM pg_advisory_xact_lock(hashtextextended(lock_id::text,3));
 END LOOP;
 SELECT default_currency INTO cur FROM public.groups WHERE id=p_group_id;
 INSERT INTO public.company_wage_runs(id,group_id,period_start,period_end,paid_on,created_by,request_hash) VALUES(p_run_id,p_group_id,p_period_start,p_period_end,p_paid_on,actor,h);
 FOR line IN SELECT value FROM jsonb_array_elements(p_lines) ORDER BY (value->>'memberId')::uuid LOOP
  IF jsonb_typeof(line) IS DISTINCT FROM 'object' OR EXISTS(SELECT 1 FROM jsonb_object_keys(line) k WHERE k NOT IN ('paymentEntryId','memberId','projectId','fundingManagerId','calcMode','days','rateMinor','fixedMinor','claimIds','splits','expectedGrossMinor','expectedRecoveryMinor','expectedNetMinor','note','hours','qty','unitLabel','otHours','otRateMinor','recoveryMinor','deductions','roundingMinor','paidMinor','dueMinor')) THEN RAISE EXCEPTION 'INVALID_DATA'; END IF;
  employee:=(line->>'memberId')::uuid; payment:=(line->>'paymentEntryId')::uuid; project:=(line->>'projectId')::uuid;
  funding:=CASE WHEN owner THEN (line->>'fundingManagerId')::uuid ELSE actor END;
  mode:=line->>'calcMode';
  IF payment IS NULL OR mode IS NULL OR mode NOT IN ('typed','days_rate','fixed_weekly','fixed_monthly','hours_rate','qty_rate') OR length(line->>'note')>500 OR jsonb_typeof(line->'claimIds') IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'INVALID_DATA'; END IF;
  FOREACH money_key IN ARRAY ARRAY['rateMinor','fixedMinor','expectedGrossMinor','expectedRecoveryMinor','expectedNetMinor','otRateMinor','recoveryMinor','paidMinor','dueMinor'] LOOP
   IF line->>money_key IS NOT NULL AND (jsonb_typeof(line->money_key)<>'string' OR (line->>money_key)!~'^[0-9]{1,19}$' OR (line->>money_key)::numeric>9223372036854775807) THEN RAISE EXCEPTION 'INVALID_AMOUNT'; END IF;
  END LOOP;
  q:=NULL; rate:=NULL; hrs:=NULL; qty_n:=NULL; unit:=NULL; ot:=0; ot_h:=NULL; ot_rate:=NULL;
  IF mode='days_rate' THEN
   IF jsonb_typeof(line->'days') IS DISTINCT FROM 'string' OR (line->>'days')!~'^[0-9]{1,6}(\.[0-9]{1,2})?$' OR line->>'rateMinor' IS NULL THEN RAISE EXCEPTION 'INVALID_DAYS'; END IF;
   q:=(line->>'days')::numeric; rate:=(line->>'rateMinor')::bigint;
   IF q<=0 THEN RAISE EXCEPTION 'INVALID_DAYS'; END IF;
   base:=trunc((q*100*rate+50)/100);
  ELSIF mode='hours_rate' THEN
   IF jsonb_typeof(line->'hours') IS DISTINCT FROM 'string' OR (line->>'hours')!~'^[0-9]{1,4}(\.[0-9]{1,2})?$' OR line->>'rateMinor' IS NULL THEN RAISE EXCEPTION 'INVALID_HOURS'; END IF;
   hrs:=(line->>'hours')::numeric; rate:=(line->>'rateMinor')::bigint;
   IF hrs<=0 THEN RAISE EXCEPTION 'INVALID_HOURS'; END IF;
   base:=floor(hrs*rate+0.5);
  ELSIF mode='qty_rate' THEN
   IF jsonb_typeof(line->'qty') IS DISTINCT FROM 'string' OR (line->>'qty')!~'^[0-9]{1,9}(\.[0-9]{1,3})?$' OR line->>'rateMinor' IS NULL THEN RAISE EXCEPTION 'INVALID_QTY'; END IF;
   qty_n:=(line->>'qty')::numeric; rate:=(line->>'rateMinor')::bigint; unit:=nullif(btrim(coalesce(line->>'unitLabel','')),'');
   IF qty_n<=0 OR length(coalesce(unit,''))>20 THEN RAISE EXCEPTION 'INVALID_QTY'; END IF;
   base:=floor(qty_n*rate+0.5);
  ELSE base:=(line->>'fixedMinor')::bigint;
  END IF;
  IF base IS NULL THEN RAISE EXCEPTION 'INVALID_AMOUNT'; END IF;
  -- Overtime rides on any line: round_half_up(otHours x otRate), part of the wage base.
  IF line->>'otHours' IS NOT NULL OR line->>'otRateMinor' IS NOT NULL THEN
   IF jsonb_typeof(line->'otHours') IS DISTINCT FROM 'string' OR (line->>'otHours')!~'^[0-9]{1,4}(\.[0-9]{1,2})?$' OR line->>'otRateMinor' IS NULL THEN RAISE EXCEPTION 'INVALID_HOURS'; END IF;
   ot_h:=(line->>'otHours')::numeric; ot_rate:=(line->>'otRateMinor')::bigint;
   IF ot_h<=0 THEN RAISE EXCEPTION 'INVALID_HOURS'; END IF;
   ot:=floor(ot_h*ot_rate+0.5); base:=base+ot;
  END IF;
  IF base>100000000000 THEN RAISE EXCEPTION 'INVALID_AMOUNT: too large'; END IF;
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
  SELECT greatest(0,coalesce(sum(CASE WHEN entry_kind='advance' AND status='approved' AND reimbursement_id IS NULL AND occurred_on<=p_period_end THEN amount WHEN entry_kind='wage_payment' AND period_end<p_period_start AND reimbursement_id IS NULL THEN -recovery_minor WHEN entry_kind='reimbursement' AND direction='employee_to_company' AND status='approved' AND reimbursement_id IS NULL AND reimbursement_details IS NULL AND occurred_on<=p_period_end THEN -amount WHEN entry_kind::text='advance_writeoff' AND status='approved' AND reimbursement_id IS NULL AND occurred_on<=p_period_end THEN -amount ELSE 0 END),0)) INTO outstanding FROM public.company_entries WHERE group_id=p_group_id AND member_id=employee AND deleted_at IS NULL;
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
  gross:=base+claims; recovery:=least(outstanding,gross);
  -- The owner may recover less than the maximum (0 skips it); never more.
  IF line->>'recoveryMinor' IS NOT NULL THEN
   rec_in:=(line->>'recoveryMinor')::numeric;
   IF rec_in>recovery THEN RAISE EXCEPTION 'INVALID_RECOVERY'; END IF;
   recovery:=rec_in;
  END IF;
  -- Deductions (at most 5, labelled), a signed rounding of at most one major unit, then the net.
  ded:=coalesce(line->'deductions','[]'::jsonb); ded_sum:=0; ded_keep:='[]'::jsonb;
  IF jsonb_typeof(ded) IS DISTINCT FROM 'array' OR jsonb_array_length(ded)>5 THEN RAISE EXCEPTION 'INVALID_DEDUCTIONS'; END IF;
  FOR ded_item IN SELECT value FROM jsonb_array_elements(ded) LOOP
   IF jsonb_typeof(ded_item) IS DISTINCT FROM 'object' OR EXISTS(SELECT 1 FROM jsonb_object_keys(ded_item) k WHERE k NOT IN ('label','amountMinor')) OR jsonb_typeof(ded_item->'label') IS DISTINCT FROM 'string' OR length(btrim(ded_item->>'label')) NOT BETWEEN 1 AND 40 OR jsonb_typeof(ded_item->'amountMinor') IS DISTINCT FROM 'string' OR (ded_item->>'amountMinor')!~'^[1-9][0-9]{0,17}$' THEN RAISE EXCEPTION 'INVALID_DEDUCTIONS'; END IF;
   ded_sum:=ded_sum+(ded_item->>'amountMinor')::numeric;
   ded_keep:=ded_keep||jsonb_build_array(jsonb_build_object('label',btrim(ded_item->>'label'),'amountMinor',ded_item->>'amountMinor'));
  END LOOP;
  rounding:=0;
  IF line->>'roundingMinor' IS NOT NULL THEN
   IF jsonb_typeof(line->'roundingMinor')<>'string' OR (line->>'roundingMinor')!~'^-?[0-9]{1,18}$' THEN RAISE EXCEPTION 'INVALID_ROUNDING'; END IF;
   rounding:=(line->>'roundingMinor')::numeric;
   IF abs(rounding)>power(10,public.waves_currency_exponent(cur::text)) THEN RAISE EXCEPTION 'INVALID_ROUNDING'; END IF;
  END IF;
  net:=gross-recovery-ded_sum+rounding;
  IF net<0 THEN RAISE EXCEPTION 'NEGATIVE_NET'; END IF;
  IF (line->>'expectedGrossMinor')::numeric IS DISTINCT FROM gross OR (line->>'expectedRecoveryMinor')::numeric IS DISTINCT FROM recovery OR (line->>'expectedNetMinor')::numeric IS DISTINCT FROM net THEN RAISE EXCEPTION 'AMOUNT_MISMATCH'; END IF;
  -- Earlier wages left due can be paid in this line; part payment leaves the rest as wages due.
  SELECT coalesce(sum(wage_due_minor),0)-coalesce(sum(due_paid_minor),0) INTO outstanding_due FROM public.company_entries WHERE group_id=p_group_id AND member_id=employee AND entry_kind='wage_payment' AND deleted_at IS NULL;
  due:=coalesce((line->>'dueMinor')::numeric,0);
  IF due>outstanding_due THEN RAISE EXCEPTION 'INVALID_DUE'; END IF;
  payable:=net+due; paid:=coalesce((line->>'paidMinor')::numeric,payable);
  IF paid>payable THEN RAISE EXCEPTION 'INVALID_AMOUNT'; END IF;
  INSERT INTO public.company_entries(id,group_id,member_id,entry_kind,amount,currency,calc_mode,days,rate_minor,occurred_on,note,created_by,updated_by,project_id,funding_manager_id,wage_run_id,gross_minor,claims_minor,recovery_minor,period_start,period_end,hours,qty,unit_label,ot_hours,ot_rate_minor,deductions,rounding_minor,wage_due_minor,due_paid_minor)
  VALUES(payment,p_group_id,employee,'wage_payment',paid::bigint,cur,mode,q,rate,p_paid_on,line->>'note',actor,actor,project,funding,p_run_id,gross::bigint,claims::bigint,recovery::bigint,p_period_start,p_period_end,hrs,qty_n,unit,ot_h,ot_rate,CASE WHEN ded_sum>0 THEN ded_keep END,nullif(rounding,0)::bigint,nullif(payable-paid,0)::bigint,nullif(due,0)::bigint);
  INSERT INTO public.company_wage_splits(group_id,entry_id,project_id,amount_minor)
  SELECT p_group_id,payment,(s->>'projectId')::uuid,(s->>'amountMinor')::bigint FROM jsonb_array_elements(splits) s;
  PERFORM set_config('waves.company_reimburse',payment::text,true);
  UPDATE public.company_entries SET reimbursement_id=payment,status='reimbursed',version=version+1,updated_at=now(),updated_by=actor WHERE id IN (SELECT (value->>'entryId')::uuid FROM jsonb_array_elements(line->'claimIds'));
  PERFORM set_config('waves.company_reimburse','',true);
 END LOOP;
 RETURN p_run_id;
END $$;
REVOKE ALL ON FUNCTION public.waves_company_wage_pay(uuid,uuid,date,date,date,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.waves_company_wage_pay(uuid,uuid,date,date,date,jsonb) TO authenticated,service_role;

-- Pay (part of) the wages still due to a person, with no new wage period: the way to finish a final settlement
-- after a part payment. Recorded as a zero-gross wage_payment on the person's latest paid period (so it never
-- overlaps or reorders a later run); idempotent on the client's entry id. Owner or the person's manager.
CREATE FUNCTION public.waves_company_wage_due_pay(p_group_id uuid,p_entry_id uuid,p_member_id uuid,p_amount bigint,p_paid_on date,p_note text DEFAULT NULL) RETURNS uuid
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','pg_temp' AS $$
DECLARE actor uuid; owner boolean; h text; old public.company_wage_runs%ROWTYPE; due numeric; last_start date; last_end date; cur character(3); funding uuid;
BEGIN
 actor:=public.waves_company_actor(p_group_id);
 PERFORM pg_advisory_xact_lock(hashtextextended(p_group_id::text,4)); PERFORM 1 FROM public.groups WHERE id=p_group_id FOR UPDATE;
 owner:=public.is_group_admin(p_group_id);
 IF NOT owner AND NOT EXISTS(SELECT 1 FROM public.group_members WHERE id=actor AND role::text='manager') THEN RAISE EXCEPTION 'ADMIN_ONLY' USING ERRCODE='insufficient_privilege'; END IF;
 IF p_entry_id IS NULL OR p_member_id IS NULL OR p_paid_on IS NULL OR p_amount IS NULL OR p_amount<=0 OR p_amount>100000000000 OR length(coalesce(p_note,''))>500 THEN RAISE EXCEPTION 'INVALID_DATA'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.group_members WHERE id=p_member_id AND group_id=p_group_id AND role::text='member' AND merged_into_member_id IS NULL AND ((left_at IS NULL AND removed_at IS NULL) OR employment_ended_on IS NOT NULL)) OR (NOT owner AND NOT public.waves_company_team(p_group_id,p_member_id)) THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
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
 SELECT default_currency INTO cur FROM public.groups WHERE id=p_group_id;
 funding:=CASE WHEN owner THEN NULL ELSE actor END;
 INSERT INTO public.company_wage_runs(id,group_id,period_start,period_end,paid_on,created_by,request_hash) VALUES(p_entry_id,p_group_id,last_start,last_end,p_paid_on,actor,h);
 INSERT INTO public.company_entries(id,group_id,member_id,entry_kind,amount,currency,calc_mode,occurred_on,note,created_by,updated_by,funding_manager_id,wage_run_id,gross_minor,claims_minor,recovery_minor,period_start,period_end,due_paid_minor)
 VALUES(p_entry_id,p_group_id,p_member_id,'wage_payment',p_amount,cur,'typed',p_paid_on,p_note,actor,actor,funding,p_entry_id,0,0,0,last_start,last_end,p_amount);
 RETURN p_entry_id;
END $$;
REVOKE ALL ON FUNCTION public.waves_company_wage_due_pay(uuid,uuid,uuid,bigint,date,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.waves_company_wage_due_pay(uuid,uuid,uuid,bigint,date,text) TO authenticated,service_role;
