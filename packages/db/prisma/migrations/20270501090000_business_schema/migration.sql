-- Waves Business gets its own area, separate from personal Waves (Waves Business ADR 0003).
--
-- Only the account (public.profiles, sign-in, devices, two-step secrets) is shared. Businesses, their
-- staff, invites, files, notices and all company records live in `business`. Nothing here changes a
-- personal table or an existing company: the only additions outside `business` are two triggers on
-- public.profiles, so a rename or an account deletion also reaches the business side.
--
-- The tables, rules and functions start as a copy of the company side of `public` as of 20270427090000.
-- Every function looks in `business` first; test/business-schema.test.ts lists which shared tables it may use.

-- A local stack made it already (supabase/roles.sql), because its API will not start without it.
CREATE SCHEMA IF NOT EXISTS business;
GRANT USAGE ON SCHEMA business TO anon, authenticated, service_role;
SET LOCAL check_function_bodies=false;
SET LOCAL search_path='';

CREATE FUNCTION business.waves_company_gstin_valid(p_gstin text) RETURNS boolean
    LANGUAGE plpgsql IMMUTABLE SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $_$
DECLARE alphabet constant text:='0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ'; total integer:=0; n integer; i integer;
BEGIN
 IF p_gstin IS NULL THEN RETURN true; END IF;
 IF p_gstin !~ '^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$' THEN RETURN false; END IF;
 IF NOT (left(p_gstin,2)::integer BETWEEN 1 AND 38 OR left(p_gstin,2) IN ('97','99')) THEN RETURN false; END IF;
 FOR i IN 1..14 LOOP
  n:=(strpos(alphabet,substr(p_gstin,i,1))-1)*CASE WHEN i%2=0 THEN 2 ELSE 1 END;
  total:=total+(n/36)+(n%36);
 END LOOP;
 RETURN substr(p_gstin,15,1)=substr(alphabet,((36-total%36)%36)+1,1);
END $_$;

ALTER FUNCTION business.waves_company_gstin_valid(p_gstin text) OWNER TO postgres;

CREATE FUNCTION business.waves_company_departments_valid(p_list jsonb) RETURNS boolean
    LANGUAGE plpgsql IMMUTABLE SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $_$
DECLARE d jsonb;
BEGIN
 IF jsonb_typeof(p_list) IS DISTINCT FROM 'array' OR jsonb_array_length(p_list)>30 THEN RETURN false; END IF;
 FOR d IN SELECT value FROM jsonb_array_elements(p_list) LOOP
  IF jsonb_typeof(d) IS DISTINCT FROM 'object'
   OR jsonb_typeof(d->'id') IS DISTINCT FROM 'string' OR (d->>'id') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
   OR jsonb_typeof(d->'name') IS DISTINCT FROM 'string' OR length(btrim(d->>'name')) NOT BETWEEN 1 AND 40 OR (d->>'name')<>btrim(d->>'name')
   OR EXISTS(SELECT 1 FROM jsonb_object_keys(d) k WHERE k NOT IN ('id','name')) THEN RETURN false; END IF;
 END LOOP;
 RETURN NOT EXISTS(SELECT 1 FROM jsonb_array_elements(p_list) e GROUP BY lower(e->>'id') HAVING count(*)>1)
  AND NOT EXISTS(SELECT 1 FROM jsonb_array_elements(p_list) e GROUP BY lower(e->>'name') HAVING count(*)>1);
END $_$;

ALTER FUNCTION business.waves_company_departments_valid(p_list jsonb) OWNER TO postgres;

CREATE FUNCTION business.waves_company_tags_valid(p_tags jsonb) RETURNS boolean
    LANGUAGE plpgsql IMMUTABLE SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $_$
DECLARE t jsonb;
BEGIN
 IF jsonb_typeof(p_tags) IS DISTINCT FROM 'array' THEN RETURN false; END IF;
 IF jsonb_array_length(p_tags)>50 THEN RETURN false; END IF;
 FOR t IN SELECT value FROM jsonb_array_elements(p_tags) LOOP
  IF jsonb_typeof(t) IS DISTINCT FROM 'object' THEN RETURN false; END IF;
  IF jsonb_typeof(t->'key') IS DISTINCT FROM 'string' OR coalesce(t->>'key','') !~ '^[a-z0-9][a-z0-9_-]{0,39}$'
   OR jsonb_typeof(t->'label') IS DISTINCT FROM 'string' OR length(btrim(t->>'label')) NOT BETWEEN 1 AND 40
   OR length(t->>'label')>40 THEN RETURN false; END IF;
  IF t ? 'unit' AND (jsonb_typeof(t->'unit') IS DISTINCT FROM 'string' OR length(t->>'unit') NOT BETWEEN 1 AND 16) THEN RETURN false; END IF;
  IF t ? 'hidden' AND jsonb_typeof(t->'hidden') IS DISTINCT FROM 'boolean' THEN RETURN false; END IF;
  IF t ? 'addedBy' AND (jsonb_typeof(t->'addedBy') IS DISTINCT FROM 'string' OR (t->>'addedBy') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$') THEN RETURN false; END IF;
  IF EXISTS(SELECT 1 FROM jsonb_object_keys(t) k WHERE k NOT IN ('key','label','unit','hidden','addedBy')) THEN RETURN false; END IF;
 END LOOP;
 RETURN NOT EXISTS(SELECT 1 FROM jsonb_array_elements(p_tags) e GROUP BY e->>'key' HAVING count(*)>1);
END $_$;

ALTER FUNCTION business.waves_company_tags_valid(p_tags jsonb) OWNER TO postgres;

CREATE TABLE business.company_entries (
    id uuid NOT NULL,
    group_id uuid NOT NULL,
    member_id uuid,
    entry_kind text NOT NULL,
    category text,
    amount bigint NOT NULL,
    currency character(3) NOT NULL,
    calc_mode text DEFAULT 'typed'::text NOT NULL,
    days numeric(8,2),
    rate_minor bigint,
    occurred_on date NOT NULL,
    direction text,
    status text DEFAULT 'approved'::text NOT NULL,
    note text,
    void_reason text,
    created_by uuid NOT NULL,
    updated_by uuid NOT NULL,
    version integer DEFAULT 1 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone,
    updated_seq bigint DEFAULT 0 NOT NULL,
    review_note text,
    reviewed_by uuid,
    reviewed_at timestamp with time zone,
    vendor text,
    gstin character varying(15),
    invoice_no text,
    gst_rate_bps integer,
    gst_amount_minor bigint,
    distance_km numeric(8,2),
    from_text text,
    to_text text,
    reimbursement_id uuid,
    reimbursement_details jsonb,
    project_id uuid,
    funding_manager_id uuid,
    wage_run_id uuid,
    gross_minor bigint,
    claims_minor bigint,
    recovery_minor bigint,
    period_start date,
    period_end date,
    request_hash text,
    paid_by_company boolean DEFAULT false NOT NULL,
    distance_unit text DEFAULT 'km'::text NOT NULL,
    hours numeric(8,2),
    qty numeric(12,3),
    unit_label text,
    ot_hours numeric(8,2),
    ot_rate_minor bigint,
    deductions jsonb,
    rounding_minor bigint,
    wage_due_minor bigint,
    due_paid_minor bigint,
    CONSTRAINT company_entries_amount_v4 CHECK (((amount > 0) OR ((amount = 0) AND ((calc_mode = ANY (ARRAY['days_rate'::text, 'distance_rate'::text])) OR (reimbursement_details IS NOT NULL) OR (entry_kind = 'wage_payment'::text))) OR ((entry_kind = 'pool_adjustment'::text) AND (amount <> 0)))),
    CONSTRAINT company_entries_category_key CHECK (((category IS NULL) OR (category ~ '^[a-z0-9][a-z0-9_-]{0,39}$'::text))),
    CONSTRAINT company_entries_check CHECK (((category IS NULL) OR (entry_kind = 'expense'::text))),
    CONSTRAINT company_entries_check1 CHECK (((entry_kind = 'reimbursement'::text) = (direction IS NOT NULL))),
    CONSTRAINT company_entries_check2 CHECK (((entry_kind <> 'allowance'::text) OR (calc_mode = 'days_rate'::text))),
    CONSTRAINT company_entries_check6 CHECK (((gst_amount_minor >= 0) AND (gst_amount_minor <= amount))),
    CONSTRAINT company_entries_direction_check CHECK ((direction = ANY (ARRAY['company_to_employee'::text, 'employee_to_company'::text]))),
    CONSTRAINT company_entries_distance_unit_check CHECK ((distance_unit = ANY (ARRAY['km'::text, 'mi'::text]))),
    CONSTRAINT company_entries_due_paid_minor_check CHECK ((due_paid_minor > 0)),
    CONSTRAINT company_entries_from_text_check CHECK ((length(from_text) <= 120)),
    CONSTRAINT company_entries_gst_rate_bps_check CHECK (((gst_rate_bps >= 0) AND (gst_rate_bps <= 10000))),
    CONSTRAINT company_entries_gstin_valid CHECK (business.waves_company_gstin_valid((gstin)::text)),
    CONSTRAINT company_entries_hours_qty_shape CHECK ((((calc_mode = 'hours_rate'::text) OR (hours IS NULL)) AND ((calc_mode = 'qty_rate'::text) OR ((qty IS NULL) AND (unit_label IS NULL))) AND ((ot_hours IS NULL) = (ot_rate_minor IS NULL)))),
    CONSTRAINT company_entries_invoice_no_check CHECK ((length(invoice_no) <= 80)),
    CONSTRAINT company_entries_kind_v4 CHECK ((entry_kind = ANY (ARRAY['expense'::text, 'advance'::text, 'allowance'::text, 'wages'::text, 'reimbursement'::text, 'allocation'::text, 'pool_return'::text, 'pool_adjustment'::text, 'pool_request'::text, 'wage_payment'::text, 'advance_writeoff'::text]))),
    CONSTRAINT company_entries_mode_v5 CHECK ((calc_mode = ANY (ARRAY['typed'::text, 'days_rate'::text, 'fixed_weekly'::text, 'fixed_monthly'::text, 'distance_rate'::text, 'hours_rate'::text, 'qty_rate'::text]))),
    CONSTRAINT company_entries_no_self_reimbursement CHECK ((reimbursement_id IS DISTINCT FROM id)),
    CONSTRAINT company_entries_note_check CHECK ((length(note) <= 500)),
    CONSTRAINT company_entries_rate_v5 CHECK ((((calc_mode = 'days_rate'::text) AND (entry_kind = ANY (ARRAY['allowance'::text, 'wages'::text, 'wage_payment'::text])) AND (days > (0)::numeric) AND (days IS NOT NULL) AND (rate_minor >= 0) AND (rate_minor IS NOT NULL) AND (distance_km IS NULL)) OR ((calc_mode = 'distance_rate'::text) AND (entry_kind = 'expense'::text) AND (category = ANY (ARRAY['fuel'::text, 'transport'::text])) AND (category IS NOT NULL) AND (days IS NULL) AND (distance_km > (0)::numeric) AND (distance_km IS NOT NULL) AND (rate_minor >= 0) AND (rate_minor IS NOT NULL)) OR ((calc_mode = 'hours_rate'::text) AND (entry_kind = 'wage_payment'::text) AND (hours > (0)::numeric) AND (rate_minor >= 0) AND (rate_minor IS NOT NULL) AND (days IS NULL) AND (distance_km IS NULL)) OR ((calc_mode = 'qty_rate'::text) AND (entry_kind = 'wage_payment'::text) AND (qty > (0)::numeric) AND (rate_minor >= 0) AND (rate_minor IS NOT NULL) AND (days IS NULL) AND (distance_km IS NULL)) OR ((calc_mode = ANY (ARRAY['typed'::text, 'fixed_weekly'::text, 'fixed_monthly'::text])) AND (days IS NULL) AND (rate_minor IS NULL) AND (distance_km IS NULL) AND ((calc_mode = 'typed'::text) OR (entry_kind = ANY (ARRAY['wages'::text, 'wage_payment'::text])))))),
    CONSTRAINT company_entries_review_note_check CHECK ((length(review_note) <= 500)),
    CONSTRAINT company_entries_route_shape CHECK (((calc_mode = 'distance_rate'::text) OR ((from_text IS NULL) AND (to_text IS NULL)))),
    CONSTRAINT company_entries_status_check CHECK ((status = ANY (ARRAY['submitted'::text, 'approved'::text, 'rejected'::text, 'reimbursed'::text]))),
    CONSTRAINT company_entries_to_text_check CHECK ((length(to_text) <= 120)),
    CONSTRAINT company_entries_unit_label_check CHECK ((length(unit_label) <= 20)),
    CONSTRAINT company_entries_vendor_check CHECK ((length(vendor) <= 120)),
    CONSTRAINT company_entries_wage_due_minor_check CHECK ((wage_due_minor > 0)),
    CONSTRAINT company_entries_wage_extra CHECK (((entry_kind = 'wage_payment'::text) OR ((hours IS NULL) AND (qty IS NULL) AND (unit_label IS NULL) AND (ot_hours IS NULL) AND (ot_rate_minor IS NULL) AND (deductions IS NULL) AND (rounding_minor IS NULL) AND (wage_due_minor IS NULL) AND (due_paid_minor IS NULL)))),
    CONSTRAINT company_paid_shape CHECK (((paid_by_company = (member_id IS NULL)) AND ((NOT paid_by_company) OR ((entry_kind = 'expense'::text) AND (calc_mode = 'typed'::text) AND (amount > 0) AND (direction IS NULL) AND (status = 'approved'::text) AND (distance_km IS NULL) AND (reimbursement_id IS NULL) AND (reimbursement_details IS NULL) AND (wage_run_id IS NULL))))),
    CONSTRAINT company_pool_reason CHECK (((entry_kind <> ALL (ARRAY['pool_return'::text, 'pool_adjustment'::text])) OR ((note IS NOT NULL) AND (note = btrim(note)) AND ((length(note) >= 1) AND (length(note) <= 500))))),
    CONSTRAINT company_pool_shape CHECK (((entry_kind <> ALL (ARRAY['allocation'::text, 'pool_return'::text, 'pool_adjustment'::text, 'pool_request'::text])) OR ((funding_manager_id IS NOT NULL) AND (member_id = funding_manager_id) AND (calc_mode = 'typed'::text)))),
    CONSTRAINT company_wage_shape CHECK ((((entry_kind = 'wage_payment'::text) AND (wage_run_id IS NOT NULL) AND (gross_minor IS NOT NULL) AND (claims_minor IS NOT NULL) AND (recovery_minor IS NOT NULL) AND (gross_minor >= claims_minor) AND (claims_minor >= 0) AND ((recovery_minor >= 0) AND (recovery_minor <= gross_minor)) AND (period_start IS NOT NULL) AND (period_end >= period_start) AND ((amount = (gross_minor - recovery_minor)) OR (deductions IS NOT NULL) OR (rounding_minor IS NOT NULL) OR (wage_due_minor IS NOT NULL) OR (due_paid_minor IS NOT NULL))) OR ((entry_kind <> 'wage_payment'::text) AND (wage_run_id IS NULL) AND (gross_minor IS NULL) AND (claims_minor IS NULL) AND (recovery_minor IS NULL) AND (period_start IS NULL) AND (period_end IS NULL))))
);

ALTER TABLE business.company_entries OWNER TO postgres;

CREATE TABLE business.group_members (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    group_id uuid NOT NULL,
    profile_id uuid,
    ghost_name text,
    role public."MemberRole" DEFAULT 'member'::public."MemberRole" NOT NULL,
    joined_via text,
    vpa text,
    left_at timestamp(6) with time zone,
    updated_seq bigint DEFAULT 0 NOT NULL,
    created_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    invite_email text,
    invite_phone text,
    payment_rail text,
    payment_handle text,
    import_batch_id uuid,
    removed_at timestamp with time zone,
    removed_by uuid,
    merged_into_member_id uuid,
    daily_rate_minor bigint,
    mileage_rate_minor bigint,
    manager_id uuid,
    employee_id text,
    employment_ended_on date,
    employment_note text,
    department_id uuid,
    employment_type text,
    company_two_step boolean DEFAULT false NOT NULL,
    pay_type text,
    pay_amount_minor bigint,
    hourly_rate_minor bigint,
    ot_rate_minor bigint,
    employment_reason text,
    relationship text,
    CONSTRAINT company_member_employee_id_shape CHECK (((employee_id IS NULL) OR ((employee_id = btrim(employee_id)) AND ((length(employee_id) >= 1) AND (length(employee_id) <= 32))))),
    CONSTRAINT company_member_employment_note_len CHECK (((employment_note IS NULL) OR (length(employment_note) <= 200))),
    CONSTRAINT company_member_employment_reason_ck CHECK (((employment_reason IS NULL) OR (employment_reason = ANY (ARRAY['resigned'::text, 'job_over'::text, 'removed'::text, 'absconded'::text, 'deceased'::text, 'other'::text])))),
    CONSTRAINT company_member_manager_not_self CHECK ((manager_id IS DISTINCT FROM id)),
    CONSTRAINT group_members_daily_rate_minor_check CHECK ((daily_rate_minor >= 0)),
    CONSTRAINT group_members_employment_type_valid CHECK (((employment_type IS NULL) OR (employment_type = ANY (ARRAY['full_time'::text, 'part_time'::text, 'contractor'::text])))),
    CONSTRAINT group_members_hourly_rate_minor_check CHECK ((hourly_rate_minor >= 0)),
    CONSTRAINT group_members_invite_email_lowercase CHECK (((invite_email IS NULL) OR (invite_email = lower(invite_email)))),
    CONSTRAINT group_members_invite_email_shape CHECK (((invite_email IS NULL) OR (invite_email ~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'::text))),
    CONSTRAINT group_members_invite_phone_e164 CHECK (((invite_phone IS NULL) OR (invite_phone ~ '^\+[1-9][0-9]{7,14}$'::text))),
    CONSTRAINT group_members_mileage_rate_minor_check CHECK ((mileage_rate_minor >= 0)),
    CONSTRAINT group_members_ot_rate_minor_check CHECK ((ot_rate_minor >= 0)),
    CONSTRAINT group_members_pay_amount_minor_check CHECK ((pay_amount_minor >= 0)),
    CONSTRAINT group_members_pay_type_check CHECK ((pay_type = ANY (ARRAY['daily'::text, 'weekly'::text, 'monthly'::text, 'hourly'::text, 'piece'::text]))),
    CONSTRAINT group_members_payment_rail_known CHECK (((payment_rail IS NULL) OR (payment_rail = ANY (ARRAY['upi'::text, 'pix'::text, 'paynow'::text, 'promptpay'::text, 'qris'::text, 'aani'::text, 'payid'::text, 'zelle'::text, 'venmo'::text, 'cashapp'::text, 'interac'::text, 'wise'::text, 'revolut'::text, 'paypal'::text, 'bank'::text, 'cash'::text, 'other'::text])))),
    CONSTRAINT group_members_profile_xor_ghost CHECK (((profile_id IS NULL) <> (ghost_name IS NULL))),
    CONSTRAINT group_members_relationship_known CHECK (((relationship IS NULL) OR (relationship = ANY (ARRAY['wife'::text, 'husband'::text, 'partner'::text, 'son'::text, 'daughter'::text, 'father'::text, 'mother'::text, 'father_in_law'::text, 'mother_in_law'::text, 'brother'::text, 'sister'::text, 'grandparent'::text, 'other'::text]))))
);

ALTER TABLE business.group_members OWNER TO postgres;

CREATE TABLE business.activity_log (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    group_id uuid NOT NULL,
    actor_member_id uuid,
    verb text NOT NULL,
    object_type text NOT NULL,
    object_id uuid,
    payload jsonb DEFAULT '{}'::jsonb NOT NULL,
    updated_seq bigint DEFAULT 0 NOT NULL,
    created_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);

ALTER TABLE business.activity_log OWNER TO postgres;

CREATE TABLE business.agent_writes (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    profile_id uuid NOT NULL,
    client_id text NOT NULL,
    action text NOT NULL,
    group_id uuid,
    object_id uuid,
    amount_minor bigint,
    currency character(3),
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    status text DEFAULT 'committed'::text NOT NULL,
    CONSTRAINT agent_writes_action_shape CHECK ((action ~ '^[a-z][a-z_]*\.[a-z][a-z_]*$'::text)),
    CONSTRAINT agent_writes_amount_nonneg CHECK (((amount_minor IS NULL) OR (amount_minor >= 0))),
    CONSTRAINT agent_writes_status_check CHECK ((status = ANY (ARRAY['reserved'::text, 'committed'::text])))
);

ALTER TABLE business.agent_writes OWNER TO postgres;

CREATE TABLE business.company_agent_links (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    group_id uuid NOT NULL,
    profile_id uuid NOT NULL,
    client_id text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    last_used_at timestamp with time zone,
    revoked_at timestamp with time zone,
    two_step_verified_at timestamp with time zone,
    CONSTRAINT company_agent_links_client_id_check CHECK (((length(client_id) >= 1) AND (length(client_id) <= 200)))
);

ALTER TABLE business.company_agent_links OWNER TO postgres;

CREATE TABLE business.company_attendance (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    group_id uuid NOT NULL,
    member_id uuid NOT NULL,
    day date NOT NULL,
    status text NOT NULL,
    note text,
    marked_by uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone,
    updated_seq bigint DEFAULT 0 NOT NULL,
    hours numeric(4,2),
    ot_hours numeric(4,2),
    CONSTRAINT company_attendance_hours_check CHECK (((hours > (0)::numeric) AND (hours <= (24)::numeric))),
    CONSTRAINT company_attendance_hours_present CHECK (((status <> 'absent'::text) OR ((hours IS NULL) AND (ot_hours IS NULL)))),
    CONSTRAINT company_attendance_note_check CHECK (((note IS NULL) OR ((length(note) >= 1) AND (length(note) <= 200)))),
    CONSTRAINT company_attendance_ot_hours_check CHECK (((ot_hours > (0)::numeric) AND (ot_hours <= (24)::numeric))),
    CONSTRAINT company_attendance_status_check CHECK ((status = ANY (ARRAY['present'::text, 'half'::text, 'absent'::text])))
);

ALTER TABLE business.company_attendance OWNER TO postgres;

CREATE TABLE business.company_client_assignees (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    group_id uuid NOT NULL,
    client_id uuid NOT NULL,
    member_id uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone,
    updated_seq bigint DEFAULT 0 NOT NULL
);

ALTER TABLE business.company_client_assignees OWNER TO postgres;

CREATE TABLE business.company_client_notes (
    id uuid NOT NULL,
    group_id uuid NOT NULL,
    client_id uuid NOT NULL,
    body text NOT NULL,
    created_by uuid NOT NULL,
    version integer DEFAULT 1 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone,
    updated_seq bigint DEFAULT 0 NOT NULL,
    CONSTRAINT company_client_notes_body_check CHECK (((length(btrim(body)) >= 1) AND (length(btrim(body)) <= 1000)))
);

ALTER TABLE business.company_client_notes OWNER TO postgres;

CREATE TABLE business.company_clients (
    id uuid NOT NULL,
    group_id uuid NOT NULL,
    name text NOT NULL,
    phone text,
    need text,
    source text DEFAULT 'other'::text NOT NULL,
    expected_value bigint,
    address text,
    stage text DEFAULT 'inquiry'::text NOT NULL,
    lost_reason text,
    owner_member_id uuid,
    created_by uuid NOT NULL,
    version integer DEFAULT 1 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone,
    updated_seq bigint DEFAULT 0 NOT NULL,
    email text,
    company_name text,
    category text,
    priority text DEFAULT 'normal'::text NOT NULL,
    CONSTRAINT company_clients_address_check CHECK (((address IS NULL) OR (length(address) <= 300))),
    CONSTRAINT company_clients_category_check CHECK (((category IS NULL) OR (length(category) <= 60))),
    CONSTRAINT company_clients_company_name_check CHECK (((company_name IS NULL) OR (length(company_name) <= 120))),
    CONSTRAINT company_clients_email_check CHECK (((email IS NULL) OR ((length(email) <= 200) AND (email ~ '^[^@\s]+@[^@\s]+$'::text)))),
    CONSTRAINT company_clients_expected_value_check CHECK (((expected_value IS NULL) OR ((expected_value >= 0) AND (expected_value <= '9000000000000000'::bigint)))),
    CONSTRAINT company_clients_lost_reason CHECK (((lost_reason IS NULL) OR (stage = 'lost'::text))),
    CONSTRAINT company_clients_lost_reason_check CHECK (((lost_reason IS NULL) OR (length(lost_reason) <= 200))),
    CONSTRAINT company_clients_name_check CHECK (((length(btrim(name)) >= 1) AND (length(btrim(name)) <= 120))),
    CONSTRAINT company_clients_need_check CHECK (((need IS NULL) OR (length(need) <= 500))),
    CONSTRAINT company_clients_phone_check CHECK (((phone IS NULL) OR (length(phone) <= 32))),
    CONSTRAINT company_clients_priority_check CHECK ((priority = ANY (ARRAY['normal'::text, 'urgent'::text, 'high'::text]))),
    CONSTRAINT company_clients_source_check CHECK ((source = ANY (ARRAY['walk_in'::text, 'call'::text, 'whatsapp'::text, 'referral'::text, 'other'::text]))),
    CONSTRAINT company_clients_stage_check CHECK ((stage = ANY (ARRAY['inquiry'::text, 'quoted'::text, 'client'::text, 'lost'::text])))
);

ALTER TABLE business.company_clients OWNER TO postgres;

CREATE TABLE business.company_complaints (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    group_id uuid NOT NULL,
    reporter_profile_id uuid,
    reporter_role text NOT NULL,
    category text NOT NULL,
    body text NOT NULL,
    status text DEFAULT 'open'::text NOT NULL,
    admin_note text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT company_complaints_admin_note_check CHECK (((admin_note IS NULL) OR (length(admin_note) <= 2000))),
    CONSTRAINT company_complaints_body_check CHECK (((length(btrim(body)) >= 1) AND (length(btrim(body)) <= 1000))),
    CONSTRAINT company_complaints_category_check CHECK ((category = ANY (ARRAY['fraud'::text, 'illegal'::text, 'harassment'::text, 'wages'::text, 'other'::text]))),
    CONSTRAINT company_complaints_status_check CHECK ((status = ANY (ARRAY['open'::text, 'reviewing'::text, 'closed'::text])))
);

ALTER TABLE business.company_complaints OWNER TO postgres;

CREATE TABLE business.company_details (
    group_id uuid NOT NULL,
    id uuid GENERATED ALWAYS AS (group_id) STORED NOT NULL,
    address text,
    phone text,
    email text,
    gstin text,
    note text,
    updated_by uuid,
    updated_by_name text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone,
    updated_seq bigint DEFAULT 0 NOT NULL,
    CONSTRAINT company_details_address_check CHECK (((address IS NULL) OR (length(address) <= 300))),
    CONSTRAINT company_details_email_check CHECK (((email IS NULL) OR (length(email) <= 120))),
    CONSTRAINT company_details_gstin_check CHECK (((gstin IS NULL) OR (gstin ~ '^[0-9A-Z]{15}$'::text))),
    CONSTRAINT company_details_note_check CHECK (((note IS NULL) OR (length(note) <= 500))),
    CONSTRAINT company_details_phone_check CHECK (((phone IS NULL) OR (length(phone) <= 32))),
    CONSTRAINT company_details_updated_by_name_check CHECK (((updated_by_name IS NULL) OR (length(updated_by_name) <= 120)))
);

ALTER TABLE business.company_details OWNER TO postgres;

CREATE TABLE business.company_details_secure (
    group_id uuid NOT NULL,
    id uuid GENERATED ALWAYS AS (group_id) STORED NOT NULL,
    bank_name text,
    bank_account text,
    ifsc text,
    upi text,
    pan text,
    bank_changed_at timestamp with time zone,
    bank_changed_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone,
    updated_seq bigint DEFAULT 0 NOT NULL,
    CONSTRAINT company_details_secure_bank_account_check CHECK (((bank_account IS NULL) OR (bank_account ~ '^[0-9A-Za-z]{4,34}$'::text))),
    CONSTRAINT company_details_secure_bank_name_check CHECK (((bank_name IS NULL) OR (length(bank_name) <= 120))),
    CONSTRAINT company_details_secure_ifsc_check CHECK (((ifsc IS NULL) OR (ifsc ~ '^[A-Z]{4}0[A-Z0-9]{6}$'::text))),
    CONSTRAINT company_details_secure_pan_check CHECK (((pan IS NULL) OR (pan ~ '^[A-Z]{5}[0-9]{4}[A-Z]$'::text))),
    CONSTRAINT company_details_secure_upi_check CHECK (((upi IS NULL) OR (upi ~ '^[^@[:space:]]{1,100}@[^@[:space:]]{1,100}$'::text)))
);

ALTER TABLE business.company_details_secure OWNER TO postgres;

CREATE TABLE business.company_documents (
    id uuid NOT NULL,
    group_id uuid NOT NULL,
    doc_type text NOT NULL,
    number integer NOT NULL,
    customer_name text NOT NULL,
    customer_phone text,
    doc_date date NOT NULL,
    items jsonb NOT NULL,
    discount_minor bigint DEFAULT 0 NOT NULL,
    total_minor bigint NOT NULL,
    currency character(3) NOT NULL,
    notes text,
    status text NOT NULL,
    payments jsonb DEFAULT '[]'::jsonb NOT NULL,
    paid_minor bigint DEFAULT 0 NOT NULL,
    converted_to uuid,
    converted_from uuid,
    created_by uuid NOT NULL,
    updated_by uuid NOT NULL,
    version integer DEFAULT 1 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone,
    updated_seq bigint DEFAULT 0 NOT NULL,
    client_id uuid,
    inquiry_id uuid,
    voided_payments jsonb,
    due_on date,
    tax_label text,
    tax_bp integer,
    tax_minor bigint DEFAULT 0 NOT NULL,
    CONSTRAINT company_documents_check CHECK ((((doc_type = 'estimate'::text) AND (status = ANY (ARRAY['draft'::text, 'sent'::text, 'accepted'::text, 'declined'::text])) AND (paid_minor = 0)) OR ((doc_type = 'bill'::text) AND (status = ANY (ARRAY['unpaid'::text, 'part_paid'::text, 'paid'::text])) AND (paid_minor <= total_minor) AND (status =
CASE
    WHEN (paid_minor = 0) THEN 'unpaid'::text
    WHEN (paid_minor < total_minor) THEN 'part_paid'::text
    ELSE 'paid'::text
END)))),
    CONSTRAINT company_documents_customer_name_check CHECK (((length(btrim(customer_name)) >= 1) AND (length(btrim(customer_name)) <= 120))),
    CONSTRAINT company_documents_customer_phone_check CHECK (((customer_phone IS NULL) OR (length(customer_phone) <= 32))),
    CONSTRAINT company_documents_discount_minor_check CHECK ((discount_minor >= 0)),
    CONSTRAINT company_documents_doc_type_check CHECK ((doc_type = ANY (ARRAY['estimate'::text, 'bill'::text]))),
    CONSTRAINT company_documents_due_ck CHECK (((due_on IS NULL) OR ((doc_type = 'bill'::text) AND (due_on >= doc_date)))),
    CONSTRAINT company_documents_items_check CHECK (((jsonb_typeof(items) = 'array'::text) AND ((jsonb_array_length(items) >= 1) AND (jsonb_array_length(items) <= 50)))),
    CONSTRAINT company_documents_notes_check CHECK ((length(notes) <= 1000)),
    CONSTRAINT company_documents_number_check CHECK ((number > 0)),
    CONSTRAINT company_documents_paid_minor_check CHECK ((paid_minor >= 0)),
    CONSTRAINT company_documents_payments_check CHECK ((jsonb_typeof(payments) = 'array'::text)),
    CONSTRAINT company_documents_tax_ck CHECK ((((tax_label IS NULL) AND (tax_bp IS NULL) AND (tax_minor = 0)) OR ((tax_label IS NOT NULL) AND (tax_bp IS NOT NULL) AND ((length(btrim(tax_label)) >= 1) AND (length(btrim(tax_label)) <= 24)) AND ((tax_bp >= 1) AND (tax_bp <= 10000)) AND (tax_minor >= 0)))),
    CONSTRAINT company_documents_total_minor_check CHECK (((total_minor > 0) AND (total_minor <= '9000000000000000'::bigint)))
);

ALTER TABLE business.company_documents OWNER TO postgres;

CREATE TABLE business.company_entry_attachments (
    id uuid NOT NULL,
    entry_id uuid NOT NULL,
    group_id uuid NOT NULL,
    uploader_member_id uuid NOT NULL,
    storage_path text NOT NULL,
    preview text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone,
    updated_seq bigint DEFAULT 0 NOT NULL,
    CONSTRAINT company_entry_attachments_check CHECK ((storage_path ~ (((('^'::text || (entry_id)::text) || '/'::text) || (id)::text) || '/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jpg$'::text))),
    CONSTRAINT company_entry_attachments_preview_check CHECK (((preview IS NULL) OR ((length(preview) <= 4096) AND (preview ~ '^data:image/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$'::text))))
);

ALTER TABLE business.company_entry_attachments OWNER TO postgres;

CREATE TABLE business.company_events (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    group_id uuid NOT NULL,
    title text NOT NULL,
    day date NOT NULL,
    at_time text,
    project_id uuid,
    people uuid[] DEFAULT '{}'::uuid[] NOT NULL,
    created_by uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone,
    updated_seq bigint DEFAULT 0 NOT NULL,
    CONSTRAINT company_events_at_time_check CHECK (((at_time IS NULL) OR (at_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'::text))),
    CONSTRAINT company_events_title_check CHECK (((length(title) >= 1) AND (length(title) <= 100)))
);

ALTER TABLE business.company_events OWNER TO postgres;

CREATE TABLE business.company_file_folders (
    id uuid NOT NULL,
    group_id uuid NOT NULL,
    name text NOT NULL,
    visibility text DEFAULT 'everyone'::text NOT NULL,
    created_by uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone,
    updated_seq bigint DEFAULT 0 NOT NULL,
    CONSTRAINT company_file_folders_name_check CHECK (((length(btrim(name)) >= 1) AND (length(btrim(name)) <= 80))),
    CONSTRAINT company_file_folders_visibility_check CHECK ((visibility = ANY (ARRAY['everyone'::text, 'managers'::text, 'owners'::text])))
);

ALTER TABLE business.company_file_folders OWNER TO postgres;

CREATE TABLE business.company_files (
    id uuid NOT NULL,
    group_id uuid NOT NULL,
    folder_id uuid,
    kind text NOT NULL,
    name text NOT NULL,
    url text,
    r2_key text,
    size_bytes bigint,
    mime text,
    visibility text DEFAULT 'everyone'::text NOT NULL,
    created_by uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone,
    updated_seq bigint DEFAULT 0 NOT NULL,
    CONSTRAINT company_files_kind_check CHECK ((kind = ANY (ARRAY['file'::text, 'link'::text]))),
    CONSTRAINT company_files_mime_check CHECK (((mime IS NULL) OR (length(mime) <= 100))),
    CONSTRAINT company_files_name_check CHECK (((length(btrim(name)) >= 1) AND (length(btrim(name)) <= 120))),
    CONSTRAINT company_files_shape CHECK ((((kind = 'link'::text) AND (url IS NOT NULL) AND (r2_key IS NULL) AND (size_bytes IS NULL) AND (mime IS NULL)) OR ((kind = 'file'::text) AND (url IS NULL) AND (size_bytes IS NOT NULL) AND (mime IS NOT NULL) AND (r2_key = ((('cf/'::text || (group_id)::text) || '/'::text) || (id)::text))))),
    CONSTRAINT company_files_size_bytes_check CHECK (((size_bytes IS NULL) OR ((size_bytes > 0) AND (size_bytes <= 26214400)))),
    CONSTRAINT company_files_url_check CHECK (((url IS NULL) OR ((length(url) <= 2048) AND (url ~* '^https?://[^[:space:]]+$'::text)))),
    CONSTRAINT company_files_visibility_check CHECK ((visibility = ANY (ARRAY['everyone'::text, 'managers'::text, 'owners'::text])))
);

ALTER TABLE business.company_files OWNER TO postgres;

CREATE TABLE business.company_holidays (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    group_id uuid NOT NULL,
    start_day date NOT NULL,
    end_day date NOT NULL,
    name text NOT NULL,
    created_by uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone,
    updated_seq bigint DEFAULT 0 NOT NULL,
    CONSTRAINT company_holidays_check CHECK (((end_day >= start_day) AND ((end_day - start_day) <= 30))),
    CONSTRAINT company_holidays_name_check CHECK (((length(name) >= 1) AND (length(name) <= 80)))
);

ALTER TABLE business.company_holidays OWNER TO postgres;

CREATE TABLE business.company_image_keys (
    path text NOT NULL,
    group_id uuid
);

ALTER TABLE business.company_image_keys OWNER TO postgres;

CREATE TABLE business.company_inquiries (
    id uuid NOT NULL,
    group_id uuid NOT NULL,
    client_id uuid NOT NULL,
    number integer NOT NULL,
    title text NOT NULL,
    details text,
    expected_value_minor bigint,
    inquiry_date date DEFAULT CURRENT_DATE NOT NULL,
    rejected_at timestamp with time zone,
    reject_reason text,
    created_by uuid NOT NULL,
    updated_by uuid NOT NULL,
    version integer DEFAULT 1 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone,
    updated_seq bigint DEFAULT 0 NOT NULL,
    CONSTRAINT company_inquiries_details_check CHECK (((details IS NULL) OR (length(details) <= 1000))),
    CONSTRAINT company_inquiries_expected_value_minor_check CHECK (((expected_value_minor IS NULL) OR ((expected_value_minor >= 0) AND (expected_value_minor <= '9000000000000000'::bigint)))),
    CONSTRAINT company_inquiries_number_check CHECK ((number > 0)),
    CONSTRAINT company_inquiries_reject_reason CHECK (((reject_reason IS NULL) OR (rejected_at IS NOT NULL))),
    CONSTRAINT company_inquiries_reject_reason_check CHECK (((reject_reason IS NULL) OR (length(reject_reason) <= 200))),
    CONSTRAINT company_inquiries_title_check CHECK (((length(btrim(title)) >= 1) AND (length(btrim(title)) <= 120)))
);

ALTER TABLE business.company_inquiries OWNER TO postgres;

CREATE TABLE business.company_leave (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    group_id uuid NOT NULL,
    member_id uuid NOT NULL,
    start_day date NOT NULL,
    end_day date NOT NULL,
    half_day boolean DEFAULT false NOT NULL,
    kind text NOT NULL,
    reason text,
    status text DEFAULT 'pending'::text NOT NULL,
    decided_by uuid,
    decision_note text,
    created_by uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone,
    updated_seq bigint DEFAULT 0 NOT NULL,
    leave_type_id uuid,
    CONSTRAINT company_leave_check CHECK (((end_day >= start_day) AND ((end_day - start_day) <= 59))),
    CONSTRAINT company_leave_check1 CHECK (((NOT half_day) OR (start_day = end_day))),
    CONSTRAINT company_leave_decision_note_check CHECK (((decision_note IS NULL) OR ((length(decision_note) >= 1) AND (length(decision_note) <= 200)))),
    CONSTRAINT company_leave_kind_check CHECK ((kind = ANY (ARRAY['casual'::text, 'sick'::text, 'other'::text]))),
    CONSTRAINT company_leave_reason_check CHECK (((reason IS NULL) OR ((length(reason) >= 1) AND (length(reason) <= 200)))),
    CONSTRAINT company_leave_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'approved'::text, 'rejected'::text])))
);

ALTER TABLE business.company_leave OWNER TO postgres;

CREATE TABLE business.company_leave_types (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    group_id uuid NOT NULL,
    name text NOT NULL,
    kind text DEFAULT 'other'::text NOT NULL,
    accrual_days_per_month numeric(4,2) DEFAULT 1 NOT NULL,
    carry_forward boolean DEFAULT true NOT NULL,
    carry_forward_cap numeric(6,2),
    annual_cap numeric(6,2),
    paid boolean DEFAULT false NOT NULL,
    allow_overdraw boolean DEFAULT false NOT NULL,
    active boolean DEFAULT true NOT NULL,
    starts_on date DEFAULT ((now() AT TIME ZONE 'UTC'::text))::date NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone,
    updated_seq bigint DEFAULT 0 NOT NULL,
    CONSTRAINT company_leave_types_accrual_days_per_month_check CHECK (((accrual_days_per_month >= (0)::numeric) AND (accrual_days_per_month <= (5)::numeric))),
    CONSTRAINT company_leave_types_annual_cap_check CHECK (((annual_cap IS NULL) OR (annual_cap >= (0)::numeric))),
    CONSTRAINT company_leave_types_carry_forward_cap_check CHECK (((carry_forward_cap IS NULL) OR (carry_forward_cap >= (0)::numeric))),
    CONSTRAINT company_leave_types_kind_check CHECK ((kind = ANY (ARRAY['casual'::text, 'sick'::text, 'other'::text]))),
    CONSTRAINT company_leave_types_name_check CHECK (((length(name) >= 1) AND (length(name) <= 40)))
);

ALTER TABLE business.company_leave_types OWNER TO postgres;

CREATE TABLE business.company_market_links (
    group_id uuid NOT NULL,
    key_enc text NOT NULL,
    buyer_name text NOT NULL,
    linked_by uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);

ALTER TABLE business.company_market_links OWNER TO postgres;

CREATE TABLE business.company_member_dates (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    group_id uuid NOT NULL,
    member_id uuid NOT NULL,
    birth_day smallint,
    birth_month smallint,
    joined_on date,
    show_birthday boolean DEFAULT false NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone,
    updated_seq bigint DEFAULT 0 NOT NULL,
    CONSTRAINT company_member_dates_birth_day_check CHECK (((birth_day >= 1) AND (birth_day <= 31))),
    CONSTRAINT company_member_dates_birth_month_check CHECK (((birth_month >= 1) AND (birth_month <= 12))),
    CONSTRAINT company_member_dates_check CHECK (((birth_day IS NULL) = (birth_month IS NULL)))
);

ALTER TABLE business.company_member_dates OWNER TO postgres;

CREATE TABLE business.company_moderation_log (
    id bigint NOT NULL,
    group_id uuid NOT NULL,
    action text NOT NULL,
    actor text DEFAULT 'admin console'::text NOT NULL,
    category text,
    reason text,
    meta jsonb DEFAULT '{}'::jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT company_moderation_log_action_check CHECK ((action = ANY (ARRAY['block'::text, 'unblock'::text, 'records_opened'::text, 'records_viewed'::text, 'export'::text, 'complaint_update'::text]))),
    CONSTRAINT company_moderation_log_reason_check CHECK (((reason IS NULL) OR (length(reason) <= 2000)))
);

ALTER TABLE business.company_moderation_log OWNER TO postgres;

CREATE TABLE business.company_plans (
    group_id uuid NOT NULL,
    plan text DEFAULT 'free'::text NOT NULL,
    owner_profile_id uuid,
    storage_quota_bytes bigint,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    pack_txn text,
    pack_event_at timestamp with time zone,
    pack_profile uuid,
    join_token text,
    CONSTRAINT company_plans_storage_quota_bytes_check CHECK ((storage_quota_bytes >= 0))
);

ALTER TABLE business.company_plans OWNER TO postgres;

CREATE TABLE business.company_project_budgets (
    project_id uuid NOT NULL,
    group_id uuid NOT NULL,
    id uuid GENERATED ALWAYS AS (project_id) STORED NOT NULL,
    budget_minor bigint,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone,
    updated_seq bigint DEFAULT 0 NOT NULL,
    CONSTRAINT company_project_budgets_budget_minor_check CHECK ((budget_minor >= 0))
);

ALTER TABLE business.company_project_budgets OWNER TO postgres;

CREATE TABLE business.company_project_members (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    group_id uuid NOT NULL,
    project_id uuid NOT NULL,
    member_id uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone,
    updated_seq bigint DEFAULT 0 NOT NULL
);

ALTER TABLE business.company_project_members OWNER TO postgres;

CREATE TABLE business.company_projects (
    id uuid NOT NULL,
    group_id uuid NOT NULL,
    name text NOT NULL,
    archived_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone,
    updated_seq bigint DEFAULT 0 NOT NULL,
    CONSTRAINT company_projects_name_check CHECK (((name = btrim(name)) AND ((length(name) >= 1) AND (length(name) <= 80))))
);

ALTER TABLE business.company_projects OWNER TO postgres;

CREATE TABLE business.company_slots (
    store_txn_id text NOT NULL,
    profile_id uuid NOT NULL,
    active boolean NOT NULL,
    event_at timestamp with time zone,
    group_id uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);

ALTER TABLE business.company_slots OWNER TO postgres;

CREATE TABLE business.company_ticket_events (
    id uuid NOT NULL,
    group_id uuid NOT NULL,
    ticket_id uuid NOT NULL,
    kind text NOT NULL,
    body text,
    to_status text,
    member_id uuid,
    created_by uuid NOT NULL,
    version integer DEFAULT 1 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone,
    updated_seq bigint DEFAULT 0 NOT NULL,
    CONSTRAINT company_ticket_events_body_check CHECK (((body IS NULL) OR (length(body) <= 1000))),
    CONSTRAINT company_ticket_events_kind_check CHECK ((kind = ANY (ARRAY['created'::text, 'assigned'::text, 'status'::text, 'comment'::text]))),
    CONSTRAINT company_ticket_events_to_status_check CHECK (((to_status IS NULL) OR (to_status = ANY (ARRAY['open'::text, 'in_progress'::text, 'resolved'::text, 'closed'::text]))))
);

ALTER TABLE business.company_ticket_events OWNER TO postgres;

CREATE TABLE business.company_tickets (
    id uuid NOT NULL,
    group_id uuid NOT NULL,
    client_id uuid,
    client_name text,
    client_phone text,
    number integer NOT NULL,
    title text NOT NULL,
    details text,
    priority text DEFAULT 'normal'::text NOT NULL,
    status text DEFAULT 'open'::text NOT NULL,
    assignee_member_id uuid NOT NULL,
    due_at timestamp with time zone NOT NULL,
    resolution text,
    resolved_at timestamp with time zone,
    created_by uuid NOT NULL,
    updated_by uuid NOT NULL,
    version integer DEFAULT 1 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone,
    updated_seq bigint DEFAULT 0 NOT NULL,
    CONSTRAINT company_tickets_client_name_check CHECK (((client_name IS NULL) OR (length(client_name) <= 120))),
    CONSTRAINT company_tickets_client_phone_check CHECK (((client_phone IS NULL) OR (length(client_phone) <= 32))),
    CONSTRAINT company_tickets_details_check CHECK (((details IS NULL) OR (length(details) <= 1000))),
    CONSTRAINT company_tickets_number_check CHECK ((number > 0)),
    CONSTRAINT company_tickets_priority_check CHECK ((priority = ANY (ARRAY['low'::text, 'normal'::text, 'high'::text, 'urgent'::text]))),
    CONSTRAINT company_tickets_resolution_check CHECK (((resolution IS NULL) OR (length(resolution) <= 500))),
    CONSTRAINT company_tickets_status_check CHECK ((status = ANY (ARRAY['open'::text, 'in_progress'::text, 'resolved'::text, 'closed'::text]))),
    CONSTRAINT company_tickets_title_check CHECK (((length(btrim(title)) >= 1) AND (length(btrim(title)) <= 120)))
);

ALTER TABLE business.company_tickets OWNER TO postgres;

CREATE TABLE business.company_vendor_details (
    vendor_id uuid NOT NULL,
    group_id uuid NOT NULL,
    id uuid GENERATED ALWAYS AS (vendor_id) STORED NOT NULL,
    bank_name text,
    bank_account text,
    ifsc text,
    upi text,
    pan text,
    address text,
    phone text,
    email text,
    gstin text,
    note text,
    bank_changed_at timestamp with time zone,
    bank_changed_by uuid,
    updated_by uuid,
    updated_by_name text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone,
    updated_seq bigint DEFAULT 0 NOT NULL,
    CONSTRAINT company_vendor_details_address_check CHECK (((address IS NULL) OR (length(address) <= 300))),
    CONSTRAINT company_vendor_details_bank_account_check CHECK (((bank_account IS NULL) OR (bank_account ~ '^[0-9A-Za-z]{4,34}$'::text))),
    CONSTRAINT company_vendor_details_bank_name_check CHECK (((bank_name IS NULL) OR (length(bank_name) <= 120))),
    CONSTRAINT company_vendor_details_email_check CHECK (((email IS NULL) OR (length(email) <= 120))),
    CONSTRAINT company_vendor_details_gstin_check CHECK (((gstin IS NULL) OR (gstin ~ '^[0-9A-Z]{15}$'::text))),
    CONSTRAINT company_vendor_details_ifsc_check CHECK (((ifsc IS NULL) OR (ifsc ~ '^[A-Z]{4}0[A-Z0-9]{6}$'::text))),
    CONSTRAINT company_vendor_details_note_check CHECK (((note IS NULL) OR (length(note) <= 500))),
    CONSTRAINT company_vendor_details_pan_check CHECK (((pan IS NULL) OR (pan ~ '^[A-Z]{5}[0-9]{4}[A-Z]$'::text))),
    CONSTRAINT company_vendor_details_phone_check CHECK (((phone IS NULL) OR (length(phone) <= 32))),
    CONSTRAINT company_vendor_details_updated_by_name_check CHECK (((updated_by_name IS NULL) OR (length(updated_by_name) <= 120))),
    CONSTRAINT company_vendor_details_upi_check CHECK (((upi IS NULL) OR (upi ~ '^[^@[:space:]]{1,100}@[^@[:space:]]{1,100}$'::text)))
);

ALTER TABLE business.company_vendor_details OWNER TO postgres;

CREATE TABLE business.company_vendor_entries (
    id uuid NOT NULL,
    group_id uuid NOT NULL,
    vendor_id uuid NOT NULL,
    kind text NOT NULL,
    amount bigint NOT NULL,
    occurred_on date NOT NULL,
    note text,
    status text DEFAULT 'approved'::text NOT NULL,
    created_by uuid NOT NULL,
    reviewed_by uuid,
    reviewed_at timestamp with time zone,
    review_note text,
    funding_manager_id uuid,
    received_at timestamp with time zone,
    void_reason text,
    request_hash text,
    version integer DEFAULT 1 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone,
    updated_seq bigint DEFAULT 0 NOT NULL,
    due_on date,
    method text,
    reference text,
    receipt_no integer,
    invoice_no text,
    project_id uuid,
    disputed_at timestamp with time zone,
    dispute_note text,
    reply_note text,
    replied_at timestamp with time zone,
    last_reminded_at timestamp with time zone,
    CONSTRAINT company_vendor_entries_amount_check CHECK (((amount > 0) AND (amount <= '100000000000000'::bigint))),
    CONSTRAINT company_vendor_entries_dispute_note_check CHECK (((dispute_note IS NULL) OR (length(dispute_note) <= 500))),
    CONSTRAINT company_vendor_entries_invoice_no_check CHECK (((invoice_no IS NULL) OR ((length(invoice_no) >= 1) AND (length(invoice_no) <= 40)))),
    CONSTRAINT company_vendor_entries_kind_check CHECK ((kind = ANY (ARRAY['bill'::text, 'advance'::text, 'payment'::text]))),
    CONSTRAINT company_vendor_entries_method_check CHECK (((method IS NULL) OR (method = ANY (ARRAY['upi'::text, 'bank'::text, 'cash'::text, 'other'::text])))),
    CONSTRAINT company_vendor_entries_note_check CHECK (((note IS NULL) OR (length(note) <= 500))),
    CONSTRAINT company_vendor_entries_reference_check CHECK (((reference IS NULL) OR (length(reference) <= 64))),
    CONSTRAINT company_vendor_entries_reply_note_check CHECK (((reply_note IS NULL) OR (length(reply_note) <= 500))),
    CONSTRAINT company_vendor_entries_review_note_check CHECK (((review_note IS NULL) OR (length(review_note) <= 500))),
    CONSTRAINT company_vendor_entries_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'approved'::text, 'rejected'::text]))),
    CONSTRAINT company_vendor_entries_void_reason_check CHECK (((void_reason IS NULL) OR (length(void_reason) <= 500))),
    CONSTRAINT vendor_entry_extras CHECK ((((kind = 'bill'::text) OR (due_on IS NULL)) AND ((kind <> 'bill'::text) OR (method IS NULL)) AND ((kind = 'payment'::text) OR ((reference IS NULL) AND (receipt_no IS NULL))))),
    CONSTRAINT vendor_entry_notes CHECK ((((kind = 'bill'::text) OR ((invoice_no IS NULL) AND (project_id IS NULL) AND (reply_note IS NULL) AND (replied_at IS NULL) AND (last_reminded_at IS NULL))) AND ((kind <> 'bill'::text) OR ((disputed_at IS NULL) AND (dispute_note IS NULL))))),
    CONSTRAINT vendor_entry_shape CHECK ((((kind = 'bill'::text) OR (status = 'approved'::text)) AND ((kind <> 'bill'::text) OR ((received_at IS NULL) AND (funding_manager_id IS NULL)))))
);

ALTER TABLE business.company_vendor_entries OWNER TO postgres;

CREATE TABLE business.company_vendor_entry_attachments (
    id uuid NOT NULL,
    entry_id uuid NOT NULL,
    group_id uuid NOT NULL,
    uploader_member_id uuid NOT NULL,
    storage_path text NOT NULL,
    preview text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone,
    updated_seq bigint DEFAULT 0 NOT NULL,
    CONSTRAINT company_vendor_entry_attachments_check CHECK ((storage_path ~ (((('^'::text || (entry_id)::text) || '/'::text) || (id)::text) || '/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jpg$'::text))),
    CONSTRAINT company_vendor_entry_attachments_preview_check CHECK (((preview IS NULL) OR ((length(preview) <= 4096) AND (preview ~ '^data:image/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$'::text))))
);

ALTER TABLE business.company_vendor_entry_attachments OWNER TO postgres;

CREATE TABLE business.company_vendor_order_events (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    group_id uuid NOT NULL,
    order_id uuid NOT NULL,
    status text NOT NULL,
    actor_id uuid NOT NULL,
    at timestamp with time zone DEFAULT now() NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone,
    updated_seq bigint DEFAULT 0 NOT NULL,
    CONSTRAINT company_vendor_order_events_status_check CHECK ((status = ANY (ARRAY['sent'::text, 'accepted'::text, 'rejected'::text, 'delivered'::text, 'cancelled'::text])))
);

ALTER TABLE business.company_vendor_order_events OWNER TO postgres;

CREATE TABLE business.company_vendor_order_items (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    group_id uuid NOT NULL,
    order_id uuid NOT NULL,
    name text NOT NULL,
    qty numeric(12,3) NOT NULL,
    unit text NOT NULL,
    unit_price bigint NOT NULL,
    "position" integer NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone,
    updated_seq bigint DEFAULT 0 NOT NULL,
    CONSTRAINT company_vendor_order_items_name_check CHECK (((length(btrim(name)) >= 1) AND (length(btrim(name)) <= 120))),
    CONSTRAINT company_vendor_order_items_position_check CHECK (("position" >= 0)),
    CONSTRAINT company_vendor_order_items_qty_check CHECK ((qty > (0)::numeric)),
    CONSTRAINT company_vendor_order_items_unit_check CHECK ((unit = ANY (ARRAY['bags'::text, 'pieces'::text, 'kg'::text, 'litres'::text, 'metres'::text, 'other'::text]))),
    CONSTRAINT company_vendor_order_items_unit_price_check CHECK (((unit_price >= 0) AND (unit_price <= '100000000000000'::bigint)))
);

ALTER TABLE business.company_vendor_order_items OWNER TO postgres;

CREATE TABLE business.company_vendor_orders (
    id uuid NOT NULL,
    group_id uuid NOT NULL,
    vendor_id uuid NOT NULL,
    order_no integer NOT NULL,
    status text DEFAULT 'sent'::text NOT NULL,
    expected_on date,
    note text,
    created_by uuid NOT NULL,
    request_hash text,
    version integer DEFAULT 1 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone,
    updated_seq bigint DEFAULT 0 NOT NULL,
    CONSTRAINT company_vendor_orders_note_check CHECK (((note IS NULL) OR (length(note) <= 500))),
    CONSTRAINT company_vendor_orders_status_check CHECK ((status = ANY (ARRAY['sent'::text, 'accepted'::text, 'rejected'::text, 'delivered'::text, 'cancelled'::text])))
);

ALTER TABLE business.company_vendor_orders OWNER TO postgres;

CREATE TABLE business.company_vendors (
    id uuid NOT NULL,
    group_id uuid NOT NULL,
    name text NOT NULL,
    phone text,
    category text,
    added_by uuid NOT NULL,
    member_id uuid,
    version integer DEFAULT 1 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone,
    updated_seq bigint DEFAULT 0 NOT NULL,
    categories text[] DEFAULT '{}'::text[] NOT NULL,
    CONSTRAINT company_vendors_categories_max CHECK ((cardinality(categories) <= 10)),
    CONSTRAINT company_vendors_category_check CHECK (((category IS NULL) OR (length(category) <= 40))),
    CONSTRAINT company_vendors_name_check CHECK (((length(btrim(name)) >= 1) AND (length(btrim(name)) <= 120))),
    CONSTRAINT company_vendors_phone_check CHECK (((phone IS NULL) OR (length(phone) <= 32)))
);

ALTER TABLE business.company_vendors OWNER TO postgres;

CREATE TABLE business.company_wage_runs (
    id uuid NOT NULL,
    group_id uuid NOT NULL,
    period_start date NOT NULL,
    period_end date NOT NULL,
    paid_on date NOT NULL,
    created_by uuid NOT NULL,
    request_hash text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone,
    updated_seq bigint DEFAULT 0 NOT NULL,
    CONSTRAINT company_wage_runs_check CHECK ((period_end >= period_start))
);

ALTER TABLE business.company_wage_runs OWNER TO postgres;

CREATE TABLE business.company_wage_splits (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    group_id uuid NOT NULL,
    entry_id uuid NOT NULL,
    project_id uuid NOT NULL,
    amount_minor bigint NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone,
    updated_seq bigint DEFAULT 0 NOT NULL,
    CONSTRAINT company_wage_splits_amount_minor_check CHECK ((amount_minor > 0))
);

ALTER TABLE business.company_wage_splits OWNER TO postgres;

CREATE TABLE business.company_work_task_attachments (
    id uuid NOT NULL,
    entry_id uuid NOT NULL,
    group_id uuid NOT NULL,
    uploader_member_id uuid NOT NULL,
    storage_path text NOT NULL,
    preview text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone,
    updated_seq bigint DEFAULT 0 NOT NULL,
    CONSTRAINT company_work_task_attachments_check CHECK ((storage_path ~ (((('^'::text || (entry_id)::text) || '/'::text) || (id)::text) || '/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jpg$'::text))),
    CONSTRAINT company_work_task_attachments_preview_check CHECK (((preview IS NULL) OR ((length(preview) <= 4096) AND (preview ~ '^data:image/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$'::text))))
);

ALTER TABLE business.company_work_task_attachments OWNER TO postgres;

CREATE TABLE business.company_work_tasks (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    group_id uuid NOT NULL,
    member_id uuid NOT NULL,
    day date NOT NULL,
    title text NOT NULL,
    project_id uuid,
    status text DEFAULT 'todo'::text NOT NULL,
    blocked_reason text,
    note text,
    created_by uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone,
    updated_seq bigint DEFAULT 0 NOT NULL,
    due_time time without time zone,
    seq integer,
    client_id uuid,
    priority text DEFAULT 'normal'::text NOT NULL,
    helper_ids uuid[] DEFAULT '{}'::uuid[] NOT NULL,
    CONSTRAINT company_work_blocked_reason CHECK (((status = 'blocked'::text) = (blocked_reason IS NOT NULL))),
    CONSTRAINT company_work_tasks_blocked_reason_check CHECK (((blocked_reason IS NULL) OR ((length(blocked_reason) >= 1) AND (length(blocked_reason) <= 120)))),
    CONSTRAINT company_work_tasks_helpers_max CHECK ((cardinality(helper_ids) <= 5)),
    CONSTRAINT company_work_tasks_helpers_not_owner CHECK ((NOT (member_id = ANY (helper_ids)))),
    CONSTRAINT company_work_tasks_note_check CHECK (((note IS NULL) OR ((length(note) >= 1) AND (length(note) <= 200)))),
    CONSTRAINT company_work_tasks_priority_check CHECK ((priority = ANY (ARRAY['normal'::text, 'urgent'::text, 'very_urgent'::text]))),
    CONSTRAINT company_work_tasks_status_check CHECK ((status = ANY (ARRAY['todo'::text, 'doing'::text, 'done'::text, 'blocked'::text]))),
    CONSTRAINT company_work_tasks_title_check CHECK (((length(title) >= 1) AND (length(title) <= 200)))
);

ALTER TABLE business.company_work_tasks OWNER TO postgres;

CREATE TABLE business.groups (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    name text,
    type public."GroupType" DEFAULT 'other'::public."GroupType" NOT NULL,
    default_currency character(3) DEFAULT 'INR'::bpchar NOT NULL,
    simplify_debts boolean DEFAULT true NOT NULL,
    cover_emoji text,
    archived_at timestamp(6) with time zone,
    created_by uuid,
    updated_seq bigint DEFAULT 0 NOT NULL,
    created_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    photo_path text,
    start_date date,
    end_date date,
    time_zone text DEFAULT 'Asia/Kolkata'::text NOT NULL,
    remind_daily boolean DEFAULT true NOT NULL,
    remind_morning_at time without time zone DEFAULT '09:00:00'::time without time zone NOT NULL,
    remind_evening_at time without time zone DEFAULT '21:00:00'::time without time zone NOT NULL,
    country_code character(2),
    budget_minor bigint,
    budget_currency character(3),
    category_budgets jsonb,
    join_token text,
    deleted_at timestamp(6) with time zone,
    fx_rates jsonb,
    description text,
    event_template text,
    custom_tag text,
    convert_to_group_currency boolean DEFAULT false NOT NULL,
    cover_color text,
    trip_stops jsonb,
    units jsonb,
    company_default_daily_rate_minor bigint,
    company_approvals_enabled boolean DEFAULT false NOT NULL,
    company_policies jsonb DEFAULT '{"rules": [], "version": 1}'::jsonb NOT NULL,
    company_policy_revision integer DEFAULT 0 NOT NULL,
    company_default_mileage_rate_minor bigint,
    company_tags jsonb DEFAULT '[]'::jsonb NOT NULL,
    company_industry text,
    company_second_approval boolean DEFAULT false NOT NULL,
    company_second_approval_threshold_minor bigint,
    suspended_at timestamp with time zone,
    company_departments jsonb DEFAULT '[]'::jsonb NOT NULL,
    company_paid_holidays boolean DEFAULT true NOT NULL,
    company_paid_leave boolean DEFAULT false NOT NULL,
    slot_lapsed_at timestamp with time zone,
    company_agents_enabled boolean DEFAULT false NOT NULL,
    company_agent_approval boolean DEFAULT true NOT NULL,
    require_two_step boolean DEFAULT false NOT NULL,
    ledger_mode text DEFAULT 'split'::text NOT NULL,
    distance_unit text DEFAULT 'km'::text NOT NULL,
    company_claim_template text,
    CONSTRAINT groups_budget_sane CHECK (((budget_minor IS NULL) OR (budget_minor >= 0))),
    CONSTRAINT groups_category_budgets_object CHECK (((category_budgets IS NULL) OR (jsonb_typeof(category_budgets) = 'object'::text))),
    CONSTRAINT groups_company_claim_template_check CHECK ((company_claim_template = ANY (ARRAY['classic'::text, 'compact'::text, 'modern'::text]))),
    CONSTRAINT groups_company_default_daily_rate_minor_check CHECK ((company_default_daily_rate_minor >= 0)),
    CONSTRAINT groups_company_default_mileage_rate_minor_check CHECK ((company_default_mileage_rate_minor >= 0)),
    CONSTRAINT groups_company_departments_valid CHECK (business.waves_company_departments_valid(company_departments)),
    CONSTRAINT groups_company_industry_check CHECK ((company_industry = ANY (ARRAY['construction'::text, 'transport'::text, 'field_sales'::text]))),
    CONSTRAINT groups_company_policy_revision_check CHECK ((company_policy_revision >= 0)),
    CONSTRAINT groups_company_second_approval_threshold_minor_check CHECK (((company_second_approval_threshold_minor IS NULL) OR (company_second_approval_threshold_minor >= 0))),
    CONSTRAINT groups_company_settings CHECK (((type = 'company'::public."GroupType") OR ((company_default_daily_rate_minor IS NULL) AND (NOT company_approvals_enabled)))),
    CONSTRAINT groups_company_tags_valid CHECK (business.waves_company_tags_valid(company_tags)),
    CONSTRAINT groups_country_code_shape CHECK (((country_code IS NULL) OR (country_code ~ '^[A-Z]{2}$'::text))),
    CONSTRAINT groups_cover_color_shape CHECK (((cover_color IS NULL) OR (cover_color ~ '^[a-z]{2,16}$'::text))),
    CONSTRAINT groups_currency_upper CHECK (((default_currency)::text = upper((default_currency)::text))),
    CONSTRAINT groups_custom_tag_shape CHECK (((custom_tag IS NULL) OR ((char_length(custom_tag) <= 24) AND (custom_tag = btrim(custom_tag)) AND (custom_tag <> ''::text)))),
    CONSTRAINT groups_dates_in_order CHECK (((start_date IS NULL) OR (end_date IS NULL) OR (start_date <= end_date))),
    CONSTRAINT groups_description_length CHECK (((description IS NULL) OR (char_length(description) <= 280))),
    CONSTRAINT groups_distance_unit_check CHECK ((distance_unit = ANY (ARRAY['km'::text, 'mi'::text]))),
    CONSTRAINT groups_ledger_mode_check CHECK ((ledger_mode = ANY (ARRAY['split'::text, 'pool'::text]))),
    CONSTRAINT groups_name_not_blank CHECK (((name IS NULL) OR (btrim(name) <> ''::text))),
    CONSTRAINT groups_trip_stops_shape CHECK (((trip_stops IS NULL) OR (jsonb_typeof(trip_stops) = 'array'::text)))
);

ALTER TABLE business.groups OWNER TO postgres;

CREATE TABLE business.invites (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    group_id uuid NOT NULL,
    token_hash text NOT NULL,
    created_by uuid,
    expires_at timestamp(6) with time zone NOT NULL,
    revoked_at timestamp(6) with time zone,
    max_uses integer DEFAULT 50 NOT NULL,
    use_count integer DEFAULT 0 NOT NULL,
    created_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    company_manager_id uuid,
    company_vendor_id uuid
);

ALTER TABLE business.invites OWNER TO postgres;

CREATE TABLE business.member_claims (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    group_id uuid NOT NULL,
    member_id uuid NOT NULL,
    requester_id uuid NOT NULL,
    requested_name text,
    status text DEFAULT 'pending'::text NOT NULL,
    decided_by uuid,
    decided_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT member_claims_decided_shape CHECK (((status = 'pending'::text) = (decided_at IS NULL))),
    CONSTRAINT member_claims_status_known CHECK ((status = ANY (ARRAY['pending'::text, 'approved'::text, 'declined'::text, 'withdrawn'::text])))
);

ALTER TABLE business.member_claims OWNER TO postgres;

CREATE TABLE business.member_link_requests (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    group_id uuid NOT NULL,
    member_id uuid NOT NULL,
    target_profile_id uuid NOT NULL,
    requested_by uuid NOT NULL,
    status text DEFAULT 'pending'::text NOT NULL,
    decided_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    kind text DEFAULT 'link'::text NOT NULL,
    CONSTRAINT member_link_requests_decided_shape CHECK (((status = 'pending'::text) = (decided_at IS NULL))),
    CONSTRAINT member_link_requests_kind_known CHECK ((kind = ANY (ARRAY['link'::text, 'invite'::text]))),
    CONSTRAINT member_link_requests_status_known CHECK ((status = ANY (ARRAY['pending'::text, 'accepted'::text, 'declined'::text, 'cancelled'::text])))
);

ALTER TABLE business.member_link_requests OWNER TO postgres;

CREATE TABLE business.notifications (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    profile_id uuid NOT NULL,
    group_id uuid,
    kind text NOT NULL,
    title text NOT NULL,
    body text NOT NULL,
    deep_link text,
    payload jsonb DEFAULT '{}'::jsonb NOT NULL,
    channels text[],
    push_status public."DeliveryStatus",
    email_status public."DeliveryStatus",
    read_at timestamp(6) with time zone,
    created_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    dedupe_key text,
    push_attempts integer DEFAULT 0 NOT NULL,
    push_next_retry_at timestamp with time zone
);

ALTER TABLE business.notifications OWNER TO postgres;

CREATE TABLE business.storage_objects (
    logical_bucket text NOT NULL,
    path text NOT NULL,
    owner_profile_id uuid,
    group_id uuid,
    bytes bigint NOT NULL,
    content_type text DEFAULT 'image/webp'::text NOT NULL,
    counted boolean NOT NULL,
    pending boolean DEFAULT false NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    company_group_id uuid,
    CONSTRAINT storage_objects_bytes_check CHECK ((bytes >= 0)),
    CONSTRAINT storage_objects_company_scope CHECK ((((logical_bucket = 'company-entry-images'::text) AND (company_group_id IS NOT NULL) AND (group_id IS NOT NULL) AND (company_group_id = group_id) AND (NOT counted)) OR ((logical_bucket <> 'company-entry-images'::text) AND (company_group_id IS NULL))))
);

ALTER TABLE business.storage_objects OWNER TO postgres;

ALTER TABLE business.company_moderation_log ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME business.company_moderation_log_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);

CREATE FUNCTION business.is_group_admin(p_group_id uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
  SELECT EXISTS (
    SELECT 1
    FROM business.group_members gm
    WHERE gm.group_id = p_group_id
      AND gm.profile_id = public.waves_current_profile_id()
      AND gm.left_at IS NULL
      AND gm.role = 'admin'
      AND (NOT gm.company_two_step OR business.waves_two_step_ok(p_group_id))
  )
$$;

ALTER FUNCTION business.is_group_admin(p_group_id uuid) OWNER TO postgres;

CREATE FUNCTION business.is_group_member(p_group_id uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
  SELECT EXISTS (
    SELECT 1
    FROM business.group_members gm
    WHERE gm.group_id = p_group_id
      AND gm.profile_id = public.waves_current_profile_id()
      AND gm.left_at IS NULL
      AND (NOT gm.company_two_step OR business.waves_two_step_ok(p_group_id))
  )
$$;

ALTER FUNCTION business.is_group_member(p_group_id uuid) OWNER TO postgres;

-- The day a person means by "today". The server's own day is UTC: at 04:00 in India it is still yesterday, and at
-- 22:00 in New York already tomorrow. The app sends its calendar day; without one (an older app) the server's day is
-- used. A change made offline arrives days later and keeps the day it was made, up to 92 days back as for entries. No
-- place is more than one day ahead of UTC, so anything later is a wrong clock.
CREATE FUNCTION business.waves_company_day(p_local_day date, p_now timestamp with time zone DEFAULT now()) RETURNS date
    LANGUAGE plpgsql STABLE
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
DECLARE v_server date:=(p_now AT TIME ZONE 'UTC')::date;
BEGIN
 IF p_local_day IS NULL THEN RETURN v_server; END IF;
 IF p_local_day NOT BETWEEN v_server-92 AND v_server+1 THEN RAISE EXCEPTION 'INVALID_DATE: check the date on this device' USING ERRCODE='check_violation'; END IF;
 RETURN p_local_day;
END $$;

ALTER FUNCTION business.waves_company_day(p_local_day date, p_now timestamp with time zone) OWNER TO postgres;

-- The calendar day of a moment where the company is. A zone nobody can read counts as UTC.
CREATE FUNCTION business.waves_company_day_at(p_group_id uuid, p_at timestamp with time zone) RETURNS date
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
BEGIN
 RETURN (p_at AT TIME ZONE coalesce((SELECT time_zone FROM business.groups WHERE id=p_group_id),'UTC'))::date;
EXCEPTION WHEN invalid_parameter_value THEN RETURN (p_at AT TIME ZONE 'UTC')::date;
END $$;

ALTER FUNCTION business.waves_company_day_at(p_group_id uuid, p_at timestamp with time zone) OWNER TO postgres;

-- A phone number as a person types it: digits, + first, spaces, ( ) - . and an extension at the end. Digits of the
-- app's other languages, odd spaces and the invisible marks a contacts app adds are made plain. A saved number that comes
-- back unchanged is kept as it is, so an old bad one never blocks a change to another field.
CREATE FUNCTION business.waves_company_phone(p_phone text, p_saved text DEFAULT NULL::text) RETURNS text
    LANGUAGE plpgsql IMMUTABLE
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $_$
DECLARE v text:=nullif(btrim(coalesce(p_phone,'')),'');
BEGIN
 IF v IS NULL OR v=btrim(p_saved) THEN RETURN v; END IF;
 v:=translate(v,U&'\0660\0661\0662\0663\0664\0665\0666\0667\0668\0669\06F0\06F1\06F2\06F3\06F4\06F5\06F6\06F7\06F8\06F9\0966\0967\0968\0969\096A\096B\096C\096D\096E\096F\0BE6\0BE7\0BE8\0BE9\0BEA\0BEB\0BEC\0BED\0BEE\0BEF','0123456789012345678901234567890123456789');
 v:=btrim(regexp_replace(translate(v,U&'\00A0\2007\2009\202F\2010\2011\2012\2013\2212\FF0B','    -----+'),U&'[\200B-\200F\202A-\202E\2060\2066-\2069\FEFF]','','g'));
 IF length(v)>32 OR v !~* '^[+]?[0-9(). -]+((ext[.]?|x|#) ?[0-9]{1,6})?$'
  OR length(regexp_replace(regexp_replace(v,'(ext[.]?|x|#).*$','','i'),'[^0-9]','','g')) NOT BETWEEN 3 AND 15 THEN
  RAISE EXCEPTION 'INVALID_PHONE: use digits, spaces, + ( ) - and an extension' USING ERRCODE='check_violation'; END IF;
 RETURN v;
END $_$;

ALTER FUNCTION business.waves_company_phone(p_phone text, p_saved text) OWNER TO postgres;

CREATE FUNCTION business.waves_add_ghost_member(p_group_id uuid, p_name text, p_member_id uuid DEFAULT NULL::uuid, p_email text DEFAULT NULL::text, p_phone text DEFAULT NULL::text, p_profile_id uuid DEFAULT NULL::uuid) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
DECLARE
  v_profile_id uuid := public.waves_current_profile_id();
  v_member_id  uuid;
  v_email      text := nullif(btrim(lower(coalesce(p_email, ''))), '');
  v_phone      text := nullif(regexp_replace(coalesce(p_phone, ''), '[^0-9+]', '', 'g'), '');
  v_name       text := nullif(btrim(coalesce(p_name, '')), '');
  v_phone_bare text;
  v_target     uuid;
  v_existing   business.group_members%ROWTYPE;
  v_group_name text;
  v_actor_name text;
  v_group_type text;
  v_attach     uuid;
  v_request_id uuid;
  v_contact    boolean := false;
  v_my_member  uuid;
BEGIN
  IF v_profile_id IS NULL OR NOT EXISTS (
    SELECT 1 FROM business.group_members gm
    WHERE gm.group_id = p_group_id AND gm.profile_id = v_profile_id AND gm.left_at IS NULL
  ) THEN
    RAISE EXCEPTION 'NOT_A_MEMBER: you are not in that group'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF business.waves_is_company(p_group_id) AND NOT business.is_group_admin(p_group_id) AND NOT EXISTS(SELECT 1 FROM business.group_members WHERE group_id=p_group_id AND profile_id=v_profile_id AND role::text='manager' AND left_at IS NULL AND removed_at IS NULL) THEN
    RAISE EXCEPTION 'ADMIN_ONLY' USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF business.waves_is_company(p_group_id) THEN PERFORM business.waves_company_actor(p_group_id); PERFORM 1 FROM business.groups WHERE id=p_group_id FOR UPDATE; END IF;
  -- Letters are refused rather than dropped, and an extension cannot be matched to an account: its digits would
  -- otherwise join the number. A replay of somebody already added is answered below.
  IF btrim(coalesce(p_phone, '')) <> '' AND NOT EXISTS (SELECT 1 FROM business.group_members WHERE id = p_member_id AND group_id = p_group_id) THEN
    v_phone := business.waves_company_phone(p_phone);
    IF v_phone ~* '[x#]' THEN
      RAISE EXCEPTION 'INVALID_PHONE: no extension here' USING ERRCODE = 'check_violation';
    END IF;
    v_phone := regexp_replace(v_phone, '[^0-9+]', '', 'g');
    IF v_phone ~ '^\+' AND v_phone !~ '^\+[1-9][0-9]{7,14}$' THEN
      RAISE EXCEPTION 'INVALID_PHONE: not a full number' USING ERRCODE = 'check_violation';
    END IF;
  END IF;

  -- A name is no longer required, because picking an email out of a contact
  -- card often carries no usable one. Something is still required.
  IF v_name IS NULL AND v_email IS NULL AND v_phone IS NULL THEN
    RAISE EXCEPTION 'NOTHING_TO_ADD: give a name, an email or a number'
      USING ERRCODE = 'check_violation';
  END IF;

  -- A number typed without its country code cannot be assumed Indian just
  -- because this is an India-first app — somebody on a trip is exactly the
  -- person whose contacts are foreign. Reject rather than guess wrong.
  IF v_phone IS NOT NULL AND v_phone !~ '^\+' THEN
    RAISE EXCEPTION 'PHONE_NEEDS_COUNTRY_CODE: % has no country code', v_phone
      USING ERRCODE = 'check_violation';
  END IF;

  -- Replay of a queued offline mutation returns the same member (ADR-005).
  IF p_member_id IS NOT NULL THEN
    SELECT id INTO v_member_id FROM business.group_members
     WHERE id = p_member_id AND group_id = p_group_id;
    IF FOUND THEN
      IF business.waves_is_company(p_group_id) AND NOT business.waves_company_detail(p_group_id,v_member_id) THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
      RETURN v_member_id;
    END IF;
  END IF;

  -- Adding the same person twice is the common accident when picking from a
  -- contact list, and two ghosts for one human split their balance in half.
  -- Matched on contact rather than name: two people really can be called Ravi.
  IF v_email IS NOT NULL OR v_phone IS NOT NULL THEN
    SELECT gm.id INTO v_member_id
      FROM business.group_members gm
     WHERE gm.group_id = p_group_id
       AND gm.left_at IS NULL
       AND ((v_email IS NOT NULL AND gm.invite_email = v_email)
         OR (v_phone IS NOT NULL AND gm.invite_phone = v_phone))
     LIMIT 1;
    IF v_member_id IS NOT NULL THEN
      IF business.waves_is_company(p_group_id) AND NOT business.waves_company_detail(p_group_id,v_member_id) THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
      -- A placeholder whose ask was cancelled, or never sent (the daily cap),
      -- goes on to the account lookup below so the person can be asked now.
      -- One still waiting or declined is the answer as it is.
      IF business.waves_is_company(p_group_id)
         OR EXISTS (SELECT 1 FROM business.group_members gm
                     WHERE gm.id = v_member_id AND gm.profile_id IS NOT NULL)
         OR EXISTS (SELECT 1 FROM business.member_link_requests r
                     WHERE r.member_id = v_member_id AND r.status IN ('pending', 'declined')) THEN
        RETURN v_member_id;
      END IF;
      v_attach  := v_member_id;
      v_contact := true;
      v_member_id := NULL;
    END IF;
  END IF;

  -- One person typed once is one member. A form that sends the name first and
  -- the contact a moment later (or a picked contact beside a typed name) must
  -- not leave a "Renny" with no address next to the account her number matched.
  -- Only a placeholder with no address, the same name, made in the last two
  -- minutes, and not in a company (whose onboarding sets people up in steps).
  SELECT gm.id INTO v_my_member FROM business.group_members gm
   WHERE gm.group_id = p_group_id AND gm.profile_id = v_profile_id AND gm.left_at IS NULL;

  IF v_attach IS NULL AND v_name IS NOT NULL AND (v_email IS NOT NULL OR v_phone IS NOT NULL)
     AND NOT business.waves_is_company(p_group_id) THEN
    SELECT gm.id INTO v_attach
      FROM business.group_members gm
     WHERE gm.group_id = p_group_id AND gm.profile_id IS NULL AND gm.left_at IS NULL
       AND gm.removed_at IS NULL AND gm.merged_into_member_id IS NULL
       AND gm.joined_via = 'ghost' AND gm.invite_email IS NULL AND gm.invite_phone IS NULL
       AND gm.created_at > now() - interval '2 minutes'
       AND NOT EXISTS (SELECT 1 FROM business.member_link_requests r WHERE r.member_id = gm.id)
       AND lower(btrim(gm.ghost_name)) = lower(v_name)
       -- Only one this caller just added: never another member's same-named one.
       AND EXISTS (SELECT 1 FROM business.activity_log a
                    WHERE a.group_id = p_group_id AND a.object_type = 'member'
                      AND a.object_id = gm.id AND a.verb = 'member_added'
                      AND a.actor_member_id = v_my_member)
     ORDER BY gm.created_at DESC
     LIMIT 1
     FOR UPDATE;
  END IF;

  -- ── Somebody you know, named by their account ──────────────────────────────
  -- Yourself is the row you already have. Anyone else counts only when you
  -- already share a group with them and they have a real account; otherwise
  -- the id is ignored and the add goes on as a contact match or a ghost.
  IF p_profile_id = v_profile_id THEN
    SELECT gm.id INTO v_member_id
      FROM business.group_members gm
     WHERE gm.group_id = p_group_id AND gm.profile_id = v_profile_id AND gm.left_at IS NULL;
    RETURN v_member_id;
  END IF;
  IF p_profile_id IS NOT NULL
     AND business.waves_profiles_share_group(v_profile_id, p_profile_id)
     AND NOT public.waves_is_guest(p_profile_id) THEN
    v_target := p_profile_id;
  END IF;

  -- ── Is this somebody already on Waves? ─────────────────────────────────────
  -- `auth.users` stores phone as bare E.164 digits (no leading '+'), so the
  -- typed number is compared digits to digits.
  --
  -- Guarded on `auth.users` existing: the DB test suite runs these RPCs against
  -- a bare Postgres with no `auth` schema. No auth table means no accounts to
  -- match, so a plain ghost is exactly right.
  IF v_target IS NULL AND to_regclass('auth.users') IS NOT NULL
     AND (v_email IS NOT NULL OR v_phone IS NOT NULL) THEN
    v_phone_bare := nullif(regexp_replace(coalesce(v_phone, ''), '[^0-9]', '', 'g'), '');

    SELECT u.id INTO v_target
      FROM auth.users u
      JOIN public.profiles p ON p.id = u.id
     WHERE u.deleted_at IS NULL
       AND (
         (v_email IS NOT NULL AND lower(u.email) = v_email AND p.discoverable_by_email)
         OR (v_phone_bare IS NOT NULL
             AND p.discoverable_by_phone
             AND regexp_replace(coalesce(u.phone, ''), '[^0-9]', '', 'g') = v_phone_bare)
       )
     ORDER BY (v_email IS NOT NULL AND lower(u.email) = v_email) DESC
     LIMIT 1;

    -- Yourself, picked from your own contacts: you are already in, so that row
    -- is the answer. Checked against your own account whatever its
    -- discoverability, which only hides you from other people.
    IF NOT v_contact AND EXISTS (
      SELECT 1 FROM auth.users u
       WHERE u.id = v_profile_id
         AND ((v_email IS NOT NULL AND lower(u.email) = v_email)
           OR (v_phone_bare IS NOT NULL
               AND regexp_replace(coalesce(u.phone, ''), '[^0-9]', '', 'g') = v_phone_bare))
    ) THEN
      SELECT gm.id INTO v_member_id
        FROM business.group_members gm
       WHERE gm.group_id = p_group_id AND gm.profile_id = v_profile_id AND gm.left_at IS NULL;
      IF business.waves_is_company(p_group_id) AND NOT business.waves_company_detail(p_group_id,v_member_id) THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
      RETURN v_member_id;
    END IF;

    IF v_target = v_profile_id THEN
      v_target := NULL;
    END IF;
  END IF;

  IF v_target IS NOT NULL THEN
    SELECT * INTO v_existing
      FROM business.group_members gm
     WHERE gm.group_id = p_group_id AND gm.profile_id = v_target;
    IF FOUND THEN
      -- Already inside: that row is who they meant.
      IF v_existing.left_at IS NULL THEN
        IF business.waves_is_company(p_group_id) AND NOT business.waves_company_detail(p_group_id,v_existing.id) THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
        -- A placeholder found by its address stays the answer, as before.
        IF v_contact THEN
          RETURN v_attach;
        END IF;
        -- The name typed a moment ago was this member: fold that empty
        -- placeholder in rather than leave two rows for one person.
        IF v_attach IS NOT NULL AND NOT business.waves_member_has_history(v_attach) THEN
          PERFORM business.waves_fold_member_into(v_attach, v_existing.id, v_my_member);
        END IF;
        RETURN v_existing.id;
      END IF;
      -- Left or removed: a ghost, and no tap — they are not being let back in.
      v_target := NULL;
    END IF;
  END IF;

  -- ── Company spaces keep their own onboarding ───────────────────────────────
  -- An admin or manager (behind the company's two-step gate) adds staff, and the
  -- people they name are staff they hire; employee and vendor onboarding, the
  -- past-people copy and the two-step write guard all assume that row is linked.
  -- So a company add links a matched account as it always did. Revisit by
  -- owner decision: a company invite would need the two-step gate to let a
  -- not-yet-member accept.
  IF v_target IS NOT NULL AND business.waves_is_company(p_group_id) THEN
    INSERT INTO business.group_members
      (id, group_id, profile_id, joined_via, invite_email, invite_phone)
    VALUES
      (COALESCE(p_member_id, gen_random_uuid()), p_group_id, v_target, 'contact', v_email, v_phone)
    RETURNING id INTO v_member_id;

    SELECT g.name INTO v_group_name FROM business.groups g WHERE g.id = p_group_id;
    SELECT p.display_name INTO v_actor_name FROM public.profiles p WHERE p.id = v_profile_id;

    PERFORM business.waves_notify(
      v_target,
      p_group_id,
      'group_added',
      coalesce(v_actor_name, 'Someone') || ' added you to ' || coalesce(v_group_name, 'a group'),
      'Tap to open the group',
      'waves://group/' || p_group_id::text,
      jsonb_build_object(
        'counterparty', coalesce(v_actor_name, ''),
        'group',        coalesce(v_group_name, '')
      ),
      'group_added:' || p_group_id::text || ':' || v_target::text
    );

    RETURN v_member_id;
  END IF;

  -- ── Somebody on Waves is ASKED, never linked ───────────────────────────────
  -- Owner decision 2026-12-04: a person who already has an account becomes a
  -- member of a group only by accepting. They are added as a placeholder that
  -- carries the address they were found by, plus an invite addressed to their
  -- profile (`member_link_requests.kind = 'invite'`). Until they answer they
  -- cannot read the group, and nothing split with the placeholder is theirs.
  IF v_target IS NOT NULL THEN
    -- Two simultaneous adds of one person, or of 30 people, must not both pass the
    -- checks below: take a lock per person and per inviter for this transaction.
    PERFORM pg_advisory_xact_lock(hashtext('invite-person:' || p_group_id::text || v_target::text));
    PERFORM pg_advisory_xact_lock(hashtext('invite-cap:' || v_profile_id::text));
    -- Already asked (still waiting, or said no): that placeholder is the answer,
    -- and nobody is asked, or told, twice.
    SELECT m.id INTO v_member_id
      FROM business.member_link_requests r
      JOIN business.group_members m ON m.id = r.member_id
     WHERE r.group_id = p_group_id AND r.target_profile_id = v_target AND r.kind = 'invite'
       AND r.status IN ('pending', 'declined')
       AND m.profile_id IS NULL AND m.left_at IS NULL
     LIMIT 1;
    IF v_member_id IS NOT NULL THEN
      RETURN v_member_id;
    END IF;

    -- A ceiling on how many people one person can ask in a day. Past it the add
    -- still works, as a plain placeholder nobody is notified about.
    IF (SELECT count(*) FROM business.member_link_requests r
         WHERE r.requested_by = v_profile_id AND r.kind = 'invite'
           AND r.created_at > now() - interval '24 hours') >= 30 THEN
      v_target := NULL;
    END IF;
  END IF;

  IF v_target IS NOT NULL THEN
    IF v_attach IS NOT NULL THEN
      UPDATE business.group_members
         SET invite_email = COALESCE(v_email, invite_email), invite_phone = COALESCE(v_phone, invite_phone)
       WHERE id = v_attach;
      v_member_id := v_attach;
    ELSE
      INSERT INTO business.group_members
        (id, group_id, ghost_name, joined_via, invite_email, invite_phone)
      VALUES
        (COALESCE(p_member_id, gen_random_uuid()), p_group_id,
         COALESCE(v_name, v_email, v_phone), 'ghost', v_email, v_phone)
      RETURNING id INTO v_member_id;
    END IF;

    INSERT INTO business.member_link_requests (group_id, member_id, target_profile_id, requested_by, kind)
    VALUES (p_group_id, v_member_id, v_target, v_profile_id, 'invite')
    RETURNING id INTO v_request_id;

    SELECT g.name, g.type::text INTO v_group_name, v_group_type FROM business.groups g WHERE g.id = p_group_id;
    SELECT p.display_name INTO v_actor_name FROM public.profiles p WHERE p.id = v_profile_id;

    PERFORM business.waves_notify(
      v_target,
      p_group_id,
      'group_invite',
      -- English fallback only; every current build re-renders from kind +
      -- payload in the reader's own language (see render.ts).
      coalesce(v_actor_name, 'Someone') || ' wants to add you to ' || coalesce(v_group_name, 'a group'),
      'Tap to join or decline',
      '/link-requests',
      jsonb_build_object(
        'counterparty', coalesce(v_actor_name, ''),
        'group',        coalesce(v_group_name, ''),
        'group_type',   coalesce(v_group_type, ''),
        'request_id',   v_request_id,
        'member_id',    v_member_id
      ),
      'group_invite:' || v_request_id::text
    );

    RETURN v_member_id;
  END IF;

  IF v_attach IS NOT NULL THEN
    UPDATE business.group_members
       SET invite_email = COALESCE(v_email, invite_email), invite_phone = COALESCE(v_phone, invite_phone)
     WHERE id = v_attach;
    RETURN v_attach;
  END IF;

  INSERT INTO business.group_members
    (id, group_id, ghost_name, joined_via, invite_email, invite_phone)
  VALUES
    (COALESCE(p_member_id, gen_random_uuid()), p_group_id,
     COALESCE(v_name, v_email, v_phone), 'ghost', v_email, v_phone)
  RETURNING id INTO v_member_id;

  RETURN v_member_id;
END
$$;

ALTER FUNCTION business.waves_add_ghost_member(p_group_id uuid, p_name text, p_member_id uuid, p_email text, p_phone text, p_profile_id uuid) OWNER TO postgres;

CREATE FUNCTION business.waves_admin_company_block(p_group_id uuid, p_category text, p_reason text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
DECLARE lid bigint; o record;
BEGIN
 IF p_category NOT IN ('complaint','fraud','spam','other') OR length(btrim(coalesce(p_reason,''))) NOT BETWEEN 1 AND 2000 THEN RAISE EXCEPTION 'INVALID_DATA' USING ERRCODE='check_violation'; END IF;
 PERFORM 1 FROM business.groups WHERE id=p_group_id AND type='company' AND deleted_at IS NULL FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND'; END IF;
 IF business.waves_company_is_blocked(p_group_id) THEN RETURN; END IF;
 UPDATE business.groups SET suspended_at=now() WHERE id=p_group_id;
 INSERT INTO business.company_moderation_log(group_id,action,category,reason) VALUES(p_group_id,'block',p_category,btrim(p_reason)) RETURNING id INTO lid;
 FOR o IN SELECT DISTINCT profile_id FROM business.group_members WHERE group_id=p_group_id AND role::text='admin' AND profile_id IS NOT NULL AND left_at IS NULL LOOP
  PERFORM business.waves_notify(o.profile_id,p_group_id,'company_suspended','Company suspended','This company has been suspended by Waves. It is read-only until the issue is resolved.',NULL,'{}'::jsonb,'company-block:'||lid);
 END LOOP;
END $$;

ALTER FUNCTION business.waves_admin_company_block(p_group_id uuid, p_category text, p_reason text) OWNER TO postgres;

CREATE FUNCTION business.waves_admin_company_complaint_set(p_id uuid, p_status text, p_note text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
DECLARE c business.company_complaints%ROWTYPE;
BEGIN
 IF p_status NOT IN ('open','reviewing','closed') OR length(coalesce(p_note,''))>2000 THEN RAISE EXCEPTION 'INVALID_DATA' USING ERRCODE='check_violation'; END IF;
 UPDATE business.company_complaints SET status=p_status,admin_note=nullif(btrim(coalesce(p_note,'')),''),updated_at=now() WHERE id=p_id RETURNING * INTO c;
 IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND'; END IF;
 INSERT INTO business.company_moderation_log(group_id,action,meta) VALUES(c.group_id,'complaint_update',jsonb_build_object('complaint',p_id,'status',p_status));
END $$;

ALTER FUNCTION business.waves_admin_company_complaint_set(p_id uuid, p_status text, p_note text) OWNER TO postgres;

CREATE FUNCTION business.waves_admin_company_detail(p_group_id uuid) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
DECLARE f jsonb:=business.waves_admin_company_facts(p_group_id);
BEGIN
 IF f IS NULL THEN RETURN NULL; END IF;
 RETURN jsonb_build_object('facts',f,
  'members',coalesce((SELECT jsonb_agg(jsonb_build_object('name',coalesce(p.display_name,m.ghost_name,'Member'),'role',m.role::text) ORDER BY m.role::text,m.created_at)
    FROM business.group_members m LEFT JOIN public.profiles p ON p.id=m.profile_id
    WHERE m.group_id=p_group_id AND m.left_at IS NULL AND m.removed_at IS NULL),'[]'::jsonb),
  'weeks',coalesce((SELECT jsonb_agg(jsonb_build_object('week',w.wk,'entries',w.n) ORDER BY w.wk)
    FROM (SELECT date_trunc('week',e.created_at)::date AS wk,count(*) AS n FROM business.company_entries e
          WHERE e.group_id=p_group_id AND e.created_at>now()-interval '8 weeks' GROUP BY 1) w),'[]'::jsonb),
  'complaints',coalesce((SELECT jsonb_agg(to_jsonb(c)-'reporter_profile_id' ORDER BY c.created_at DESC) FROM business.company_complaints c WHERE c.group_id=p_group_id),'[]'::jsonb),
  'log',coalesce((SELECT jsonb_agg(to_jsonb(l) ORDER BY l.id DESC) FROM business.company_moderation_log l WHERE l.group_id=p_group_id),'[]'::jsonb));
END $$;

ALTER FUNCTION business.waves_admin_company_detail(p_group_id uuid) OWNER TO postgres;

CREATE FUNCTION business.waves_admin_company_entries_json(p_group_id uuid) RETURNS jsonb
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
 SELECT jsonb_build_object(
  'entries',coalesce((SELECT jsonb_agg(x ORDER BY x->>'occurred_on' DESC) FROM (
    SELECT jsonb_build_object('id',e.id,'kind',e.entry_kind,'category',e.category,'amount',e.amount,'currency',e.currency,'occurred_on',e.occurred_on,
     'status',e.status,'note',e.note,'vendor',e.vendor,'invoice_no',e.invoice_no,'paid_by_company',e.paid_by_company,'deleted',e.deleted_at IS NOT NULL,
     'person',(SELECT coalesce(p.display_name,m.ghost_name) FROM business.group_members m LEFT JOIN public.profiles p ON p.id=m.profile_id WHERE m.id=e.member_id),
     'photos',(SELECT count(*) FROM business.company_entry_attachments a WHERE a.entry_id=e.id AND a.deleted_at IS NULL)) AS x
    FROM business.company_entries e WHERE e.group_id=p_group_id ORDER BY e.occurred_on DESC,e.created_at DESC LIMIT 500) s),'[]'::jsonb),
  'vendor_entries',coalesce((SELECT jsonb_agg(x ORDER BY x->>'occurred_on' DESC) FROM (
    SELECT jsonb_build_object('id',ve.id,'vendor',v.name,'kind',ve.kind,'amount',ve.amount,'occurred_on',ve.occurred_on,'status',ve.status,'note',ve.note,'deleted',ve.deleted_at IS NOT NULL) AS x
    FROM business.company_vendor_entries ve JOIN business.company_vendors v ON v.id=ve.vendor_id WHERE ve.group_id=p_group_id ORDER BY ve.occurred_on DESC LIMIT 500) s),'[]'::jsonb));
$$;

ALTER FUNCTION business.waves_admin_company_entries_json(p_group_id uuid) OWNER TO postgres;

CREATE FUNCTION business.waves_admin_company_export(p_group_id uuid) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
DECLARE d jsonb:=business.waves_admin_company_detail(p_group_id); opened boolean; res jsonb;
BEGIN
 IF d IS NULL THEN RAISE EXCEPTION 'NOT_FOUND'; END IF;
 opened:=EXISTS(SELECT 1 FROM business.company_moderation_log WHERE group_id=p_group_id AND action='records_opened' AND created_at>now()-interval '1 hour');
 res:=jsonb_build_object('generated_at',now(),'company',d->'facts','members',d->'members','complaints',d->'complaints','moderation_log',d->'log',
  'records_included',opened)
  || CASE WHEN opened THEN business.waves_admin_company_entries_json(p_group_id) ELSE '{}'::jsonb END;
 INSERT INTO business.company_moderation_log(group_id,action,meta) VALUES(p_group_id,'export',jsonb_build_object('records_included',opened));
 RETURN res;
END $$;

ALTER FUNCTION business.waves_admin_company_export(p_group_id uuid) OWNER TO postgres;

CREATE FUNCTION business.waves_admin_company_facts(p_group_id uuid) RETURNS jsonb
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
 SELECT jsonb_build_object(
  'id',g.id,'name',g.name,'created_at',g.created_at,'suspended_at',g.suspended_at,'currency',g.default_currency,
  'owner_name',(SELECT p.display_name FROM public.profiles p WHERE p.id=o.profile_id),
  'owner_email',(SELECT u.email FROM auth.users u WHERE u.id=o.profile_id),
  'owner_phone',(SELECT u.phone FROM auth.users u WHERE u.id=o.profile_id),
  'owners',(SELECT count(*) FROM business.group_members m WHERE m.group_id=g.id AND m.left_at IS NULL AND m.removed_at IS NULL AND m.role::text='admin'),
  'managers',(SELECT count(*) FROM business.group_members m WHERE m.group_id=g.id AND m.left_at IS NULL AND m.removed_at IS NULL AND m.role::text='manager'),
  'employees',(SELECT count(*) FROM business.group_members m WHERE m.group_id=g.id AND m.left_at IS NULL AND m.removed_at IS NULL AND m.role::text='member'),
  'vendors',(SELECT count(*) FROM business.company_vendors v WHERE v.group_id=g.id AND v.deleted_at IS NULL),
  'last_activity',greatest((SELECT max(e.updated_at) FROM business.company_entries e WHERE e.group_id=g.id),
                           (SELECT max(e.updated_at) FROM business.company_vendor_entries e WHERE e.group_id=g.id)),
  'entries_30d',(SELECT count(*) FROM business.company_entries e WHERE e.group_id=g.id AND e.deleted_at IS NULL AND e.created_at>now()-interval '30 days'),
  'total_30d',(SELECT coalesce(sum(e.amount),0) FROM business.company_entries e WHERE e.group_id=g.id AND e.deleted_at IS NULL AND e.created_at>now()-interval '30 days'),
  'open_complaints',(SELECT count(*) FROM business.company_complaints c WHERE c.group_id=g.id AND c.status<>'closed'))
 FROM business.groups g
 LEFT JOIN LATERAL (SELECT m.profile_id FROM business.group_members m WHERE m.group_id=g.id AND m.role::text='admin' AND m.profile_id IS NOT NULL
   ORDER BY (m.profile_id=g.created_by) DESC,m.created_at LIMIT 1) o ON true
 WHERE g.id=p_group_id AND g.type='company' AND g.deleted_at IS NULL;
$$;

ALTER FUNCTION business.waves_admin_company_facts(p_group_id uuid) OWNER TO postgres;

CREATE FUNCTION business.waves_admin_company_open_records(p_group_id uuid, p_reason text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
BEGIN
 IF length(btrim(coalesce(p_reason,''))) NOT BETWEEN 5 AND 2000 THEN RAISE EXCEPTION 'INVALID_DATA' USING ERRCODE='check_violation'; END IF;
 IF business.waves_admin_company_facts(p_group_id) IS NULL THEN RAISE EXCEPTION 'NOT_FOUND'; END IF;
 INSERT INTO business.company_moderation_log(group_id,action,reason) VALUES(p_group_id,'records_opened',btrim(p_reason));
END $$;

ALTER FUNCTION business.waves_admin_company_open_records(p_group_id uuid, p_reason text) OWNER TO postgres;

CREATE FUNCTION business.waves_admin_company_records(p_group_id uuid) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM business.company_moderation_log WHERE group_id=p_group_id AND action='records_opened' AND created_at>now()-interval '1 hour') THEN
  RAISE EXCEPTION 'REASON_REQUIRED'; END IF;
 INSERT INTO business.company_moderation_log(group_id,action) VALUES(p_group_id,'records_viewed');
 RETURN business.waves_admin_company_entries_json(p_group_id);
END $$;

ALTER FUNCTION business.waves_admin_company_records(p_group_id uuid) OWNER TO postgres;

CREATE FUNCTION business.waves_admin_company_storage(p_group_id uuid) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM business.groups WHERE id=p_group_id AND type='company') THEN RAISE EXCEPTION 'NOT_FOUND'; END IF;
 RETURN jsonb_build_object(
  'used_bytes',(SELECT coalesce(sum(bytes),0)::bigint FROM business.storage_objects WHERE company_group_id=p_group_id),
  'quota_bytes',business.waves_company_storage_quota(p_group_id),
  'override_bytes',(SELECT storage_quota_bytes FROM business.company_plans WHERE group_id=p_group_id));
END $$;

ALTER FUNCTION business.waves_admin_company_storage(p_group_id uuid) OWNER TO postgres;

CREATE FUNCTION business.waves_admin_company_storage_set(p_group_id uuid, p_bytes bigint) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
BEGIN
 IF p_bytes IS NOT NULL AND p_bytes<0 THEN RAISE EXCEPTION 'INVALID_DATA' USING ERRCODE='check_violation'; END IF;
 UPDATE business.company_plans SET storage_quota_bytes=p_bytes WHERE group_id=p_group_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND'; END IF;
END $$;

ALTER FUNCTION business.waves_admin_company_storage_set(p_group_id uuid, p_bytes bigint) OWNER TO postgres;

CREATE FUNCTION business.waves_admin_company_unblock(p_group_id uuid, p_reason text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
DECLARE lid bigint; o record;
BEGIN
 IF length(btrim(coalesce(p_reason,''))) NOT BETWEEN 1 AND 2000 THEN RAISE EXCEPTION 'INVALID_DATA' USING ERRCODE='check_violation'; END IF;
 PERFORM 1 FROM business.groups WHERE id=p_group_id AND type='company' FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND'; END IF;
 IF NOT business.waves_company_is_blocked(p_group_id) THEN RETURN; END IF;
 UPDATE business.groups SET suspended_at=NULL WHERE id=p_group_id;
 INSERT INTO business.company_moderation_log(group_id,action,reason) VALUES(p_group_id,'unblock',btrim(p_reason)) RETURNING id INTO lid;
 FOR o IN SELECT DISTINCT profile_id FROM business.group_members WHERE group_id=p_group_id AND role::text='admin' AND profile_id IS NOT NULL AND left_at IS NULL LOOP
  PERFORM business.waves_notify(o.profile_id,p_group_id,'company_restored','Company restored','Waves has lifted the suspension. You can add and edit again.',NULL,'{}'::jsonb,'company-block:'||lid);
 END LOOP;
END $$;

ALTER FUNCTION business.waves_admin_company_unblock(p_group_id uuid, p_reason text) OWNER TO postgres;

CREATE FUNCTION business.waves_agent_finish_write(p_profile_id uuid, p_id uuid, p_action text, p_object_id uuid DEFAULT NULL::uuid) RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
DECLARE v_done integer;
BEGIN
  IF p_profile_id IS NULL OR p_id IS NULL THEN
    RETURN false;
  END IF;
  IF p_action IS NULL THEN
    DELETE FROM business.agent_writes
     WHERE id = p_id AND profile_id = p_profile_id AND status = 'reserved'
       AND created_at > now() - interval '10 minutes';
  ELSE
    UPDATE business.agent_writes
       SET action = p_action, object_id = coalesce(p_object_id, object_id), status = 'committed'
     WHERE id = p_id AND profile_id = p_profile_id AND status = 'reserved'
       AND created_at > now() - interval '10 minutes'
       AND (action = p_action OR (action = 'expense.write' AND p_action IN ('expense.add', 'expense.edit')));
  END IF;
  GET DIAGNOSTICS v_done = ROW_COUNT;
  RETURN v_done > 0;
END
$$;

ALTER FUNCTION business.waves_agent_finish_write(p_profile_id uuid, p_id uuid, p_action text, p_object_id uuid) OWNER TO postgres;

CREATE FUNCTION business.waves_agent_reserve_write(p_action text, p_group_id uuid DEFAULT NULL::uuid, p_object_id uuid DEFAULT NULL::uuid, p_amount_minor bigint DEFAULT NULL::bigint, p_currency text DEFAULT NULL::text) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
DECLARE v_id uuid;
BEGIN
  IF public.waves_agent_client_id() IS NULL OR public.waves_current_profile_id() IS NULL THEN
    RETURN NULL;
  END IF;
  -- Takes the per-person cap lock, which this transaction keeps through the insert below.
  PERFORM business.waves_assert_agent_cap(p_amount_minor, p_currency);
  v_id := business.waves_record_agent_write(
    p_action, p_group_id, p_object_id, p_amount_minor, upper(p_currency));
  UPDATE business.agent_writes SET status = 'reserved' WHERE id = v_id;
  RETURN v_id;
END
$$;

ALTER FUNCTION business.waves_agent_reserve_write(p_action text, p_group_id uuid, p_object_id uuid, p_amount_minor bigint, p_currency text) OWNER TO postgres;

CREATE FUNCTION business.waves_assert_agent_cap(p_amount_minor bigint) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
DECLARE
  v_client   text := public.waves_agent_client_id();
  v_profile  uuid := public.waves_current_profile_id();
  v_per_call bigint;
  v_per_day  bigint;
  v_today    bigint;
BEGIN
  -- Not an agent: the app, doing what the person asked with their thumb on the
  -- screen. Nothing here applies to it.
  IF v_client IS NULL OR v_profile IS NULL OR p_amount_minor IS NULL THEN
    RETURN;
  END IF;

  SELECT value INTO v_per_call FROM public.app_config WHERE key = 'agent_expense_cap_minor';
  SELECT value INTO v_per_day  FROM public.app_config WHERE key = 'agent_daily_cap_minor';
  -- A missing knob must not read as "no limit". If somebody deletes the row,
  -- the conservative reading is the one that refuses.
  v_per_call := coalesce(v_per_call, 5000000);
  v_per_day  := coalesce(v_per_day, 20000000);

  IF p_amount_minor > v_per_call THEN
    RAISE EXCEPTION 'AGENT_CAP_SINGLE: an assistant cannot write an expense this large (% > %)',
      p_amount_minor, v_per_call
      USING ERRCODE = 'check_violation';
  END IF;

  SELECT coalesce(sum(amount_minor), 0) INTO v_today
    FROM business.agent_writes
   WHERE profile_id = v_profile
     AND created_at > now() - interval '24 hours';

  IF v_today + p_amount_minor > v_per_day THEN
    RAISE EXCEPTION 'AGENT_CAP_DAILY: this would take today past what an assistant may write (% + % > %)',
      v_today, p_amount_minor, v_per_day
      USING ERRCODE = 'check_violation';
  END IF;
END
$$;

ALTER FUNCTION business.waves_assert_agent_cap(p_amount_minor bigint) OWNER TO postgres;

CREATE FUNCTION business.waves_assert_agent_cap(p_amount_minor bigint, p_currency text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $_$
DECLARE
  v_client   text := public.waves_agent_client_id();
  v_profile  uuid := public.waves_current_profile_id();
  v_cur      text := upper(btrim(coalesce(p_currency, '')));
  v_per_call bigint;
  v_per_day  bigint;
  v_today    bigint;
BEGIN
  IF v_client IS NULL OR v_profile IS NULL OR p_amount_minor IS NULL THEN
    RETURN;
  END IF;

  -- An amount with no currency cannot be judged: refuse rather than guess.
  IF v_cur !~ '^[A-Z]{3}$' THEN
    RAISE EXCEPTION 'AGENT_CAP_CURRENCY: an assistant write needs a currency'
      USING ERRCODE = 'check_violation';
  END IF;

  SELECT value INTO v_per_call FROM public.app_config WHERE key = 'agent_expense_cap_minor_' || v_cur;
  SELECT value INTO v_per_day  FROM public.app_config WHERE key = 'agent_daily_cap_minor_' || v_cur;
  IF v_cur = 'INR' THEN
    IF v_per_call IS NULL THEN
      SELECT value INTO v_per_call FROM public.app_config WHERE key = 'agent_expense_cap_minor';
    END IF;
    IF v_per_day IS NULL THEN
      SELECT value INTO v_per_day FROM public.app_config WHERE key = 'agent_daily_cap_minor';
    END IF;
  END IF;
  -- Defaults are about 5,000 US dollars per write and four times that a day, in each currency's own minor units
  -- (IDR has two decimals in @waves/core). INR keeps its existing app_config cap of 50,000 rupees.
  -- A missing knob never reads as "no limit".
  v_per_call := coalesce(v_per_call, CASE v_cur
    WHEN 'INR' THEN 5000000
    WHEN 'AED' THEN 2000000 WHEN 'SAR' THEN 2000000
    WHEN 'JPY' THEN 700000  WHEN 'KRW' THEN 7000000
    WHEN 'IDR' THEN 8000000000 WHEN 'VND' THEN 120000000
    ELSE 500000 END);
  v_per_day := coalesce(v_per_day, v_per_call * 4);

  -- One cap check at a time per person, so two writes in flight cannot both fit under the daily total.
  -- Holds to the end of the caller's transaction (the settlement RPC and company guard check and write in one).
  PERFORM pg_advisory_xact_lock(hashtextextended('waves_agent_cap:' || v_profile::text, 0));

  IF p_amount_minor > v_per_call THEN
    RAISE EXCEPTION 'AGENT_CAP_SINGLE: an assistant cannot write an expense this large (% > % %)',
      p_amount_minor, v_per_call, v_cur
      USING ERRCODE = 'check_violation';
  END IF;

  SELECT coalesce(sum(amount_minor), 0) INTO v_today
    FROM business.agent_writes
   WHERE profile_id = v_profile
     AND upper(currency) = v_cur
     AND created_at > now() - interval '24 hours';

  IF v_today + p_amount_minor > v_per_day THEN
    RAISE EXCEPTION 'AGENT_CAP_DAILY: this would take today past what an assistant may write in % (% + % > %)',
      v_cur, v_today, p_amount_minor, v_per_day
      USING ERRCODE = 'check_violation';
  END IF;
END
$_$;

ALTER FUNCTION business.waves_assert_agent_cap(p_amount_minor bigint, p_currency text) OWNER TO postgres;

CREATE FUNCTION business.waves_attach_company_entry_image(p_entry_id uuid, p_storage_path text, p_attachment_id uuid, p_preview text DEFAULT NULL::text) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
DECLARE e business.company_entries%ROWTYPE; a business.company_entry_attachments%ROWTYPE; actor uuid; o business.storage_objects%ROWTYPE;
BEGIN
 e:=business.waves_company_entry_lock(p_entry_id);
 actor:=business.waves_company_actor(e.group_id);
 IF e.deleted_at IS NOT NULL OR NOT business.waves_can_read_company_entry(e.id) THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 IF e.wage_run_id IS NOT NULL OR e.reimbursement_id IS NOT NULL OR e.reimbursement_details IS NOT NULL THEN RAISE EXCEPTION 'ENTRY_REIMBURSED: covered entries are frozen' USING ERRCODE='check_violation'; END IF;
 SELECT * INTO a FROM business.company_entry_attachments WHERE id=p_attachment_id;
 IF FOUND THEN
  IF a.entry_id=e.id AND a.storage_path=p_storage_path AND a.uploader_member_id=actor
   AND a.preview IS NOT DISTINCT FROM public.waves_clean_image_preview(p_preview) AND a.deleted_at IS NULL THEN RETURN a.id; END IF;
  RAISE EXCEPTION 'ATTACHMENT_CONFLICT' USING ERRCODE='check_violation';
 END IF;
 IF (SELECT count(*) FROM business.company_entry_attachments WHERE entry_id=e.id AND deleted_at IS NULL)>=10 THEN RAISE EXCEPTION 'ATTACHMENT_LIMIT'; END IF;
 SELECT * INTO o FROM business.storage_objects WHERE logical_bucket='company-entry-images' AND path=p_storage_path FOR UPDATE;
 PERFORM business.waves_require_committed_object('company-entry-images',p_storage_path);
 IF o.company_group_id IS DISTINCT FROM e.group_id OR o.owner_profile_id IS DISTINCT FROM public.waves_current_profile_id() THEN RAISE EXCEPTION 'NOT_UPLOADER' USING ERRCODE='insufficient_privilege'; END IF;
 INSERT INTO business.company_entry_attachments(id,entry_id,group_id,uploader_member_id,storage_path,preview)
 VALUES(p_attachment_id,e.id,e.group_id,actor,p_storage_path,public.waves_clean_image_preview(p_preview));
 PERFORM business.waves_company_evidence_changed(e.id,actor);
 RETURN p_attachment_id;
END
$$;

ALTER FUNCTION business.waves_attach_company_entry_image(p_entry_id uuid, p_storage_path text, p_attachment_id uuid, p_preview text) OWNER TO postgres;

CREATE FUNCTION business.waves_attach_company_task_image(p_task_id uuid, p_storage_path text, p_attachment_id uuid, p_preview text DEFAULT NULL::text) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
DECLARE e business.company_work_tasks%ROWTYPE; a business.company_work_task_attachments%ROWTYPE; actor uuid; o business.storage_objects%ROWTYPE;
BEGIN
 SELECT * INTO e FROM business.company_work_tasks WHERE id=p_task_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(e.group_id::text,4));
 SELECT * INTO e FROM business.company_work_tasks WHERE id=p_task_id FOR UPDATE;
 actor:=business.waves_company_task_photo_actor(e.id,public.waves_current_profile_id());
 IF actor IS NULL OR NOT business.waves_can_read_company_work_task(e.id) THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 SELECT * INTO a FROM business.company_work_task_attachments WHERE id=p_attachment_id;
 IF FOUND THEN
  IF a.entry_id=e.id AND a.storage_path=p_storage_path AND a.uploader_member_id=actor
   AND a.preview IS NOT DISTINCT FROM public.waves_clean_image_preview(p_preview) AND a.deleted_at IS NULL THEN RETURN a.id; END IF;
  RAISE EXCEPTION 'ATTACHMENT_CONFLICT' USING ERRCODE='check_violation';
 END IF;
 IF (SELECT count(*) FROM business.company_work_task_attachments WHERE entry_id=e.id AND deleted_at IS NULL)>=10 THEN RAISE EXCEPTION 'ATTACHMENT_LIMIT'; END IF;
 SELECT * INTO o FROM business.storage_objects WHERE logical_bucket='company-entry-images' AND path=p_storage_path FOR UPDATE;
 PERFORM business.waves_require_committed_object('company-entry-images',p_storage_path);
 IF o.company_group_id IS DISTINCT FROM e.group_id OR o.owner_profile_id IS DISTINCT FROM public.waves_current_profile_id() THEN RAISE EXCEPTION 'NOT_UPLOADER' USING ERRCODE='insufficient_privilege'; END IF;
 INSERT INTO business.company_work_task_attachments(id,entry_id,group_id,uploader_member_id,storage_path,preview)
 VALUES(p_attachment_id,e.id,e.group_id,actor,p_storage_path,public.waves_clean_image_preview(p_preview));
 RETURN p_attachment_id;
END
$$;

ALTER FUNCTION business.waves_attach_company_task_image(p_task_id uuid, p_storage_path text, p_attachment_id uuid, p_preview text) OWNER TO postgres;

CREATE FUNCTION business.waves_attach_company_vendor_entry_image(p_entry_id uuid, p_storage_path text, p_attachment_id uuid, p_preview text DEFAULT NULL::text) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
DECLARE e business.company_vendor_entries%ROWTYPE; a business.company_vendor_entry_attachments%ROWTYPE; actor uuid; o business.storage_objects%ROWTYPE;
BEGIN
 SELECT * INTO e FROM business.company_vendor_entries WHERE id=p_entry_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(e.group_id::text,4));
 SELECT * INTO e FROM business.company_vendor_entries WHERE id=p_entry_id FOR UPDATE;
 actor:=business.waves_company_vendor_photo_actor(e.id,public.waves_current_profile_id());
 IF actor IS NULL OR NOT business.waves_can_read_company_vendor_entry(e.id) THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 SELECT * INTO a FROM business.company_vendor_entry_attachments WHERE id=p_attachment_id;
 IF FOUND THEN
  IF a.entry_id=e.id AND a.storage_path=p_storage_path AND a.uploader_member_id=actor
   AND a.preview IS NOT DISTINCT FROM public.waves_clean_image_preview(p_preview) AND a.deleted_at IS NULL THEN RETURN a.id; END IF;
  RAISE EXCEPTION 'ATTACHMENT_CONFLICT' USING ERRCODE='check_violation';
 END IF;
 IF (SELECT count(*) FROM business.company_vendor_entry_attachments WHERE entry_id=e.id AND deleted_at IS NULL)>=10 THEN RAISE EXCEPTION 'ATTACHMENT_LIMIT'; END IF;
 SELECT * INTO o FROM business.storage_objects WHERE logical_bucket='company-entry-images' AND path=p_storage_path FOR UPDATE;
 PERFORM business.waves_require_committed_object('company-entry-images',p_storage_path);
 IF o.company_group_id IS DISTINCT FROM e.group_id OR o.owner_profile_id IS DISTINCT FROM public.waves_current_profile_id() THEN RAISE EXCEPTION 'NOT_UPLOADER' USING ERRCODE='insufficient_privilege'; END IF;
 INSERT INTO business.company_vendor_entry_attachments(id,entry_id,group_id,uploader_member_id,storage_path,preview)
 VALUES(p_attachment_id,e.id,e.group_id,actor,p_storage_path,public.waves_clean_image_preview(p_preview));
 RETURN p_attachment_id;
END
$$;

ALTER FUNCTION business.waves_attach_company_vendor_entry_image(p_entry_id uuid, p_storage_path text, p_attachment_id uuid, p_preview text) OWNER TO postgres;

CREATE FUNCTION business.waves_audit_agent_group_create() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
BEGIN
  PERFORM business.waves_record_agent_write('group.create', NEW.id, NEW.id);
  RETURN NULL;
END
$$;

ALTER FUNCTION business.waves_audit_agent_group_create() OWNER TO postgres;

CREATE FUNCTION business.waves_audit_agent_invite_create() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
BEGIN
  PERFORM business.waves_record_agent_write('invite.create', NEW.group_id, NEW.id);
  RETURN NULL;
END
$$;

ALTER FUNCTION business.waves_audit_agent_invite_create() OWNER TO postgres;

CREATE FUNCTION business.waves_audit_agent_member_add() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
BEGIN
  PERFORM business.waves_record_agent_write('member.add', NEW.group_id, NEW.id);
  RETURN NULL;
END
$$;

ALTER FUNCTION business.waves_audit_agent_member_add() OWNER TO postgres;

CREATE FUNCTION business.waves_can_read_company_entry(p_entry_id uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
 SELECT EXISTS(SELECT 1 FROM business.company_entries e WHERE e.id=p_entry_id
 AND CASE WHEN e.paid_by_company THEN business.waves_company_paid_visible(e.group_id,e.created_by) ELSE business.waves_company_detail(e.group_id,e.member_id) END);
$$;

ALTER FUNCTION business.waves_can_read_company_entry(p_entry_id uuid) OWNER TO postgres;

CREATE FUNCTION business.waves_can_read_company_file(p_file_id uuid, p_path text) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
 SELECT EXISTS(SELECT 1 FROM business.company_files f WHERE f.id=p_file_id AND f.r2_key=p_path AND f.deleted_at IS NULL
  AND business.waves_company_file_can_see(f.group_id,f.visibility)
  AND (f.folder_id IS NULL OR EXISTS(SELECT 1 FROM business.company_file_folders d WHERE d.id=f.folder_id AND d.deleted_at IS NULL AND business.waves_company_file_can_see(d.group_id,d.visibility))));
$$;

ALTER FUNCTION business.waves_can_read_company_file(p_file_id uuid, p_path text) OWNER TO postgres;

CREATE FUNCTION business.waves_can_read_company_vendor_entry(p_entry_id uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
 SELECT EXISTS(SELECT 1 FROM business.company_vendor_entries e WHERE e.id=p_entry_id AND business.waves_company_vendor_visible(e.group_id,e.vendor_id));
$$;

ALTER FUNCTION business.waves_can_read_company_vendor_entry(p_entry_id uuid) OWNER TO postgres;

CREATE FUNCTION business.waves_can_read_company_work_task(p_task_id uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
 SELECT EXISTS(SELECT 1 FROM business.company_work_tasks k WHERE k.id=p_task_id
  AND (business.waves_company_detail(k.group_id,k.member_id) OR business.waves_company_is_helper(k.group_id,k.helper_ids)));
$$;

ALTER FUNCTION business.waves_can_read_company_work_task(p_task_id uuid) OWNER TO postgres;

CREATE FUNCTION business.waves_can_upload_group_photo(p_group_id uuid DEFAULT NULL::uuid) RETURNS boolean
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
DECLARE
  v_profile uuid := public.waves_current_profile_id();
BEGIN
  IF v_profile IS NULL THEN
    RETURN false;
  END IF;

  IF p_group_id IS NULL THEN
    RETURN public.waves_profile_is_paid(v_profile);
  END IF;

  -- Only a member may ask about their group.
  IF NOT EXISTS (
    SELECT 1 FROM business.group_members gm
     WHERE gm.group_id = p_group_id
       AND gm.profile_id = v_profile
       AND gm.left_at IS NULL
  ) THEN
    RETURN false;
  END IF;

  IF EXISTS (SELECT 1 FROM business.groups WHERE id = p_group_id AND type = 'company') THEN
    RETURN business.is_group_admin(p_group_id);
  END IF;

  RETURN EXISTS (
    SELECT 1 FROM business.group_members gm
     WHERE gm.group_id = p_group_id
       AND gm.left_at IS NULL
       AND gm.profile_id IS NOT NULL
       AND public.waves_profile_is_paid(gm.profile_id)
  );
END
$$;

ALTER FUNCTION business.waves_can_upload_group_photo(p_group_id uuid) OWNER TO postgres;

CREATE FUNCTION business.waves_cancel_member_link(p_request_id uuid) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
DECLARE
  v_profile uuid := public.waves_current_profile_id();
  v_req     business.member_link_requests%ROWTYPE;
BEGIN
  IF v_profile IS NULL THEN
    RAISE EXCEPTION 'NOT_SIGNED_IN';
  END IF;

  SELECT * INTO v_req FROM business.member_link_requests WHERE id = p_request_id FOR UPDATE;
  IF NOT FOUND OR NOT (
    v_req.requested_by = v_profile
    OR EXISTS (
      SELECT 1 FROM business.group_members gm
       WHERE gm.group_id = v_req.group_id AND gm.profile_id = v_profile
         AND gm.role = 'admin' AND gm.left_at IS NULL
    )
  ) THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'NO_SUCH_REQUEST');
  END IF;
  IF v_req.status <> 'pending' THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'ALREADY_DECIDED', 'status', v_req.status);
  END IF;

  UPDATE business.member_link_requests
     SET status = 'cancelled', decided_at = now()
   WHERE id = p_request_id;

  RETURN jsonb_build_object('ok', true, 'status', 'cancelled');
END
$$;

ALTER FUNCTION business.waves_cancel_member_link(p_request_id uuid) OWNER TO postgres;

CREATE FUNCTION business.waves_check_group_units(p_group_id uuid, p_units jsonb) RETURNS void
    LANGUAGE plpgsql STABLE
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
DECLARE
  v_weight_key text;
  v_weight jsonb;
  v_key    text;
  v_unit   jsonb;
  v_name   text;
  v_member jsonb;
  v_id     uuid;
  v_seen   uuid[] := ARRAY[]::uuid[];
BEGIN
  IF p_units IS NULL THEN
    RETURN;
  END IF;
  IF jsonb_typeof(p_units) <> 'object' THEN
    RAISE EXCEPTION 'INVALID_UNITS: families must be an object' USING ERRCODE = 'check_violation';
  END IF;
  IF (SELECT count(*) FROM jsonb_object_keys(p_units)) > 50 THEN
    RAISE EXCEPTION 'INVALID_UNITS: at most 50 families' USING ERRCODE = 'check_violation';
  END IF;

  FOR v_key, v_unit IN SELECT key, value FROM jsonb_each(p_units) LOOP
    IF jsonb_typeof(v_unit) <> 'object' THEN
      RAISE EXCEPTION 'INVALID_UNITS: family % must be an object', v_key
        USING ERRCODE = 'check_violation';
    END IF;
    v_name := btrim(v_unit ->> 'name');
    IF v_name IS NULL OR length(v_name) NOT BETWEEN 1 AND 24 THEN
      RAISE EXCEPTION 'INVALID_UNITS: a family name is 1 to 24 characters'
        USING ERRCODE = 'check_violation';
    END IF;
    IF jsonb_typeof(v_unit -> 'members') IS DISTINCT FROM 'array'
       OR jsonb_array_length(v_unit -> 'members') = 0 THEN
      RAISE EXCEPTION 'INVALID_UNITS: family % needs at least one member', v_name
        USING ERRCODE = 'check_violation';
    END IF;
    FOR v_member IN SELECT value FROM jsonb_array_elements(v_unit -> 'members') LOOP
      IF jsonb_typeof(v_member) <> 'string' THEN
        RAISE EXCEPTION 'INVALID_UNITS: family % has a member that is not an id', v_name
          USING ERRCODE = 'check_violation';
      END IF;
      BEGIN
        v_id := (v_member #>> '{}')::uuid;
      EXCEPTION WHEN invalid_text_representation THEN
        RAISE EXCEPTION 'INVALID_UNITS: family % has a member that is not an id', v_name
          USING ERRCODE = 'check_violation';
      END;
      IF NOT EXISTS (
        SELECT 1 FROM business.group_members gm WHERE gm.id = v_id AND gm.group_id = p_group_id
      ) THEN
        RAISE EXCEPTION 'INVALID_UNITS: family % names someone not in this group', v_name
          USING ERRCODE = 'check_violation';
      END IF;
      IF v_id = ANY (v_seen) THEN
        RAISE EXCEPTION 'INVALID_UNITS: % is in two families', v_id
          USING ERRCODE = 'check_violation';
      END IF;
      v_seen := v_seen || v_id;
    END LOOP;
    IF v_unit ? 'weights' THEN
      IF jsonb_typeof(v_unit -> 'weights') IS DISTINCT FROM 'object' THEN
        RAISE EXCEPTION 'INVALID_UNITS: weights must be an object' USING ERRCODE = 'check_violation';
      END IF;
      FOR v_weight_key, v_weight IN SELECT key, value FROM jsonb_each(v_unit -> 'weights') LOOP
        IF NOT (v_unit -> 'members') @> to_jsonb(ARRAY[v_weight_key])
           OR jsonb_typeof(v_weight) <> 'number' THEN
          RAISE EXCEPTION 'INVALID_UNITS: invalid member weight' USING ERRCODE = 'check_violation';
        END IF;
        IF (v_weight #>> '{}')::numeric <= 0 OR (v_weight #>> '{}')::numeric > 10 THEN
          RAISE EXCEPTION 'INVALID_UNITS: member weight must be in (0, 10]' USING ERRCODE = 'check_violation';
        END IF;
      END LOOP;
    END IF;
    IF jsonb_typeof(v_unit -> 'head') NOT IN ('null') THEN
      IF jsonb_typeof(v_unit -> 'head') <> 'string'
         OR NOT (v_unit -> 'members') @> to_jsonb(ARRAY[v_unit ->> 'head']) THEN
        RAISE EXCEPTION 'INVALID_UNITS: family % has a head who is not in it', v_name
          USING ERRCODE = 'check_violation';
      END IF;
    END IF;
  END LOOP;
END
$$;

ALTER FUNCTION business.waves_check_group_units(p_group_id uuid, p_units jsonb) OWNER TO postgres;

CREATE FUNCTION business.waves_claim_email_notifications(p_limit integer DEFAULT 100) RETURNS TABLE(id uuid, kind text, title text, body text, deep_link text, payload jsonb, locale text, address text, group_name text)
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
DECLARE
  v_ids UUID[];
BEGIN
  WITH picked AS (
    SELECT n.id
    FROM business.notifications n
    WHERE n.email_status IS NULL
      -- Same two days as push — a mail about a reminder from Tuesday is
      -- worse than no mail.
      AND n.created_at > now() - interval '2 days'
      AND n.kind IN ('settlement_initiated', 'settlement_confirm_request',
                     'digest_daily', 'digest_weekly', 'nudge', 'group_added',
                     'new_device_login', 'resplit')
      AND (
        n.kind <> 'group_added'
        OR n.push_status = 'sent'
        OR (n.push_status = 'failed' AND n.push_next_retry_at IS NULL)
      )
    ORDER BY n.created_at
    LIMIT p_limit
    FOR UPDATE SKIP LOCKED
  ),
  claimed AS (
    UPDATE business.notifications n
       SET email_status = 'queued'
      FROM picked
     WHERE n.id = picked.id
    RETURNING n.id
  )
  SELECT COALESCE(array_agg(claimed.id), '{}') INTO v_ids FROM claimed;

  -- No address is the end of it for every kind. The *preference* is not:
  -- turning off email means "stop telling me about ledgers", and nobody means
  -- it to include "and stop telling me when my account is opened somewhere".
  -- A hard suppression (bounce, complaint, unsubscribe) still wins below —
  -- that one is the mailbox refusing, not the person choosing.
  UPDATE business.notifications n
     SET email_status = 'suppressed'
   WHERE n.id = ANY(v_ids)
     AND (
       public.waves_email_for(n.profile_id) IS NULL
       OR (
         n.kind <> 'new_device_login'
         AND NOT COALESCE(
              (SELECT (p.notification_prefs ->> 'email')::boolean
               FROM public.profiles p WHERE p.id = n.profile_id),
              TRUE
            )
       )
     );

  UPDATE business.notifications n
     SET email_status = 'suppressed'
   WHERE n.id = ANY(v_ids)
     AND n.email_status = 'queued'
     AND public.waves_email_suppressed(public.waves_email_for(n.profile_id));

  -- TDR §7.4: a nudge goes by email only to somebody with no live device —
  -- everybody else already got a buzz about it. `new_device_login` is
  -- deliberately absent from this rule: the push goes to the devices, and the
  -- device is the thing in question.
  UPDATE business.notifications n
     SET email_status = 'suppressed'
   WHERE n.id = ANY(v_ids)
     AND n.email_status = 'queued'
     AND n.kind = 'nudge'
     AND EXISTS (
       SELECT 1 FROM business.push_tokens t
       WHERE t.profile_id = n.profile_id AND t.revoked_at IS NULL
     );

  UPDATE business.notifications n
     SET email_status = 'suppressed'
   WHERE n.id = ANY(v_ids)
     AND n.email_status = 'queued'
     AND n.kind = 'group_added'
     AND (
       n.push_status = 'sent'
       OR (
         EXISTS (
           SELECT 1 FROM business.push_tokens t
           WHERE t.profile_id = n.profile_id AND t.revoked_at IS NULL
         )
         AND NOT (n.push_status = 'failed' AND n.push_attempts >= 3)
       )
     );

  RETURN QUERY
  SELECT n.id, n.kind, n.title, n.body, n.deep_link, n.payload,
         COALESCE(p.locale, 'en'),
         public.waves_email_for(n.profile_id),
         g.name
  FROM business.notifications n
  LEFT JOIN public.profiles p ON p.id = n.profile_id
  LEFT JOIN business.groups g ON g.id = n.group_id
  WHERE n.id = ANY(v_ids) AND n.email_status = 'queued';
END
$$;

ALTER FUNCTION business.waves_claim_email_notifications(p_limit integer) OWNER TO postgres;

CREATE FUNCTION business.waves_claim_member_as_me(p_member_id uuid) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
DECLARE
  v_profile uuid := public.waves_current_profile_id();
  v_ghost   business.group_members%ROWTYPE;
  v_own     business.group_members%ROWTYPE;
  v_group   text;
  v_name    text;
  v_id      uuid;
  v_admin   record;
BEGIN
  IF v_profile IS NULL THEN
    RAISE EXCEPTION 'NOT_SIGNED_IN';
  END IF;

  -- Locked, as `waves_request_member_claim` locks it, so two asks for one
  -- place are serialised.
  SELECT * INTO v_ghost FROM business.group_members WHERE id = p_member_id FOR UPDATE;
  IF NOT FOUND OR v_ghost.left_at IS NOT NULL THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'NOT_CLAIMABLE');
  END IF;

  SELECT * INTO v_own
    FROM business.group_members
   WHERE group_id = v_ghost.group_id AND profile_id = v_profile AND left_at IS NULL;

  -- Not in this group: the same answer as a place that does not exist, so this
  -- cannot be used to probe other groups. Somebody outside joins by the link,
  -- which has its own claim.
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'NOT_CLAIMABLE');
  END IF;

  IF v_ghost.profile_id IS NOT NULL THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'ALREADY_CLAIMED');
  END IF;

  -- Said now, not after an admin has been asked: they could only approve it
  -- into the same refusal.
  IF business.waves_member_has_history(v_own.id) THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'HAS_HISTORY');
  END IF;

  SELECT id INTO v_id
    FROM business.member_claims
   WHERE member_id = p_member_id AND requester_id = v_profile AND status = 'pending';

  IF v_id IS NULL THEN
    INSERT INTO business.member_claims (group_id, member_id, requester_id)
    VALUES (v_ghost.group_id, p_member_id, v_profile)
    RETURNING id INTO v_id;
  END IF;

  -- An admin can already rewrite this group's ledger by editing it; asking
  -- another admin to confirm their own name would be ceremony.
  IF v_own.role = 'admin' THEN
    RETURN business.waves_decide_member_claim(v_id, true);
  END IF;

  SELECT name INTO v_group FROM business.groups WHERE id = v_ghost.group_id;
  SELECT display_name INTO v_name FROM public.profiles WHERE id = v_profile;

  FOR v_admin IN
    SELECT profile_id FROM business.group_members
     WHERE group_id = v_ghost.group_id AND role = 'admin'
       AND profile_id IS NOT NULL AND left_at IS NULL
  LOOP
    PERFORM business.waves_notify(
      v_admin.profile_id,
      v_ghost.group_id,
      'ghost_claim_requested',
      COALESCE(v_name, 'A member') || ' says they are ' || COALESCE(v_ghost.ghost_name, 'someone listed'),
      'Nothing changes until you confirm.',
      '/group/' || v_ghost.group_id::text || '/members',
      jsonb_build_object(
        'claim_id', v_id,
        'member_id', p_member_id,
        'ghost_name', v_ghost.ghost_name,
        'requested_name', v_name
      ),
      'claim:' || v_id::text || ':' || v_admin.profile_id::text
    );
  END LOOP;

  RETURN jsonb_build_object('ok', true, 'status', 'pending', 'claim_id', v_id);
END
$$;

ALTER FUNCTION business.waves_claim_member_as_me(p_member_id uuid) OWNER TO postgres;

-- Which notification switch covers a kind: the personal list, plus the kinds only a business sends.
CREATE FUNCTION business.waves_pref_key_for_kind(p_kind text) RETURNS text
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
  SELECT CASE p_kind WHEN 'company_vendor_order_received' THEN 'companyUpdates'
         ELSE public.waves_pref_key_for_kind(p_kind) END;
$$;
REVOKE ALL ON FUNCTION business.waves_pref_key_for_kind(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION business.waves_pref_key_for_kind(text) TO service_role;

CREATE FUNCTION business.waves_claim_push_notifications(p_limit integer DEFAULT 200) RETURNS TABLE(id uuid, kind text, title text, body text, deep_link text, payload jsonb, locale text, tokens text[])
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
DECLARE
  v_ids UUID[];
BEGIN
  -- `FOR UPDATE SKIP LOCKED` is what lets two runs overlap harmlessly: the
  -- second finds the rows locked and moves on rather than sending them
  -- again. A first try (`push_status IS NULL`) and a retry (`failed`, under
  -- 3 attempts, backoff elapsed) are the same claim, differing only in which
  -- half of the WHERE let the row through.
  WITH picked AS (
    SELECT n.id
    FROM business.notifications n
    WHERE (
            n.push_status IS NULL
         OR (n.push_status = 'failed'
             AND n.push_attempts < 3
             AND n.push_next_retry_at IS NOT NULL
             AND n.push_next_retry_at <= now())
          )
      -- Anything older than this was missed while the fanout was down, and a
      -- buzz about a two-day-old reminder is worse than silence.
      AND n.created_at > now() - interval '2 days'
    ORDER BY n.created_at
    LIMIT p_limit
    FOR UPDATE SKIP LOCKED
  ),
  claimed AS (
    UPDATE business.notifications n
       SET push_status = 'queued'
      FROM picked
     WHERE n.id = picked.id
    RETURNING n.id
  )
  SELECT COALESCE(array_agg(claimed.id), '{}') INTO v_ids FROM claimed;

  -- ── new: the four switches on the notifications screen ──────────────────
  --
  -- Absent key means on: `DEFAULT_NOTIFICATION_PREFS` has all four true, and a
  -- profile written before a switch existed must not be read as having turned
  -- it off. A kind with no mapping, and a kind mapped to NULL, both fall
  -- through untouched.
  UPDATE business.notifications n
     SET push_status = 'suppressed',
         push_next_retry_at = NULL
   WHERE n.id = ANY(v_ids)
     AND business.waves_pref_key_for_kind(n.kind) IS NOT NULL
     AND NOT COALESCE(
           (SELECT (p.notification_prefs ->> business.waves_pref_key_for_kind(n.kind))::boolean
              FROM public.profiles p WHERE p.id = n.profile_id),
           TRUE
         );

  -- A vendor bill reminder (due, overdue, or the vendor's Remind) is stale if the bill was paid between the
  -- reminder being written and this send: nothing is unpaid on it any more, so nobody is buzzed. The inbox row stays.
  UPDATE business.notifications n
     SET push_status = 'suppressed',
         push_next_retry_at = NULL
   WHERE n.id = ANY(v_ids)
     AND n.push_status = 'queued'
     AND n.kind IN ('company_vendor_bill_due', 'company_vendor_bill_overdue', 'company_vendor_bill_remind')
     AND n.group_id IS NOT NULL
     AND substring(n.deep_link from 'entryId=([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})') IS NOT NULL
     AND NOT EXISTS (
       SELECT 1 FROM business.waves_company_vendor_open_bills(n.group_id) b
        WHERE b.id = substring(n.deep_link from 'entryId=([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})')::uuid
     );

  -- ── new: a group this person has muted ─────────────────────────────────
  --
  -- A live row in `group_mutes` for (recipient, the notification's group)
  -- silences the push, whatever the kind: muting a group means "stop buzzing me
  -- about this group", like muting a chat. The row in `notifications` stays —
  -- the inbox still lists it — which is the same line the switches above draw.
  -- A notification with no group (a new-device login, the digests) is never
  -- touched by a mute.
  UPDATE business.notifications n
     SET push_status = 'suppressed',
         push_next_retry_at = NULL
   WHERE n.id = ANY(v_ids)
     AND n.push_status = 'queued'
     AND n.group_id IS NOT NULL
     AND EXISTS (
       SELECT 1 FROM business.group_mutes m
        WHERE m.owner_user_id = n.profile_id
          AND m.group_id = n.group_id
          AND m.deleted_at IS NULL
     );

  -- A separate statement: Postgres will not apply two updates to the same
  -- row inside one statement, so folding this into the CTE above would
  -- silently do nothing.
  --
  -- No device is a decision, not a failure — closed out terminally
  -- (`push_next_retry_at` cleared, not just `push_status`) rather than left
  -- retryable, or it would sit in the claim's way on every future run.
  -- `push_attempts` is left alone: a new token showing up later is a
  -- different signal than time passing, and not this branch's business.
  UPDATE business.notifications n
     SET push_status = 'failed',
         push_next_retry_at = NULL
   WHERE n.id = ANY(v_ids)
     AND n.push_status = 'queued'
     AND NOT EXISTS (
       SELECT 1 FROM business.push_tokens t
       WHERE t.profile_id = n.profile_id AND t.revoked_at IS NULL
     );

  -- A company that requires two-step: the push reaches phones that may not have verified, so it says only that
  -- something happened; the inbox row keeps the detail behind the gate.
  RETURN QUERY
  SELECT n.id, n.kind,
         CASE WHEN g.require_two_step THEN 'New activity in your company' ELSE n.title END,
         CASE WHEN g.require_two_step THEN 'Open Waves Business to see it.' ELSE n.body END,
         CASE WHEN g.require_two_step THEN NULL ELSE n.deep_link END,
         CASE WHEN g.require_two_step THEN '{}'::jsonb ELSE n.payload END,
         COALESCE(p.locale, 'en'),
         ARRAY_AGG(t.expo_push_token)
  FROM business.notifications n
  LEFT JOIN public.profiles p ON p.id = n.profile_id
  LEFT JOIN business.groups g ON g.id = n.group_id
  JOIN business.push_tokens t
    ON t.profile_id = n.profile_id AND t.revoked_at IS NULL
  WHERE n.id = ANY(v_ids) AND n.push_status = 'queued'
  GROUP BY n.id, n.kind, n.title, n.body, n.deep_link, n.payload, p.locale, g.require_two_step;
END
$$;

ALTER FUNCTION business.waves_claim_push_notifications(p_limit integer) OWNER TO postgres;

CREATE FUNCTION business.waves_company_active_today(p_group_id uuid, p_tz_offset_minutes integer) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
DECLARE v_me uuid; v_role text; v_total int; v_ids uuid[]; v_since timestamptz;
BEGIN
 v_me:=business.waves_company_actor(p_group_id);
 SELECT role::text INTO v_role FROM business.group_members WHERE id=v_me;
 IF v_role NOT IN ('admin','manager') THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 -- Only the start of the caller's local day is ever compared, so repeated calls cannot probe an exact last-seen time.
 IF p_tz_offset_minutes IS NULL OR p_tz_offset_minutes NOT BETWEEN -840 AND 840 THEN RAISE EXCEPTION 'INVALID_DATA: tz'; END IF;
 v_since:=date_trunc('day', now()+make_interval(mins=>p_tz_offset_minutes)) - make_interval(mins=>p_tz_offset_minutes);
 -- Live employees only: someone marked not employed has left_at/removed_at set and is skipped.
 SELECT count(*), coalesce(array_agg(m.id) FILTER (WHERE EXISTS(
   SELECT 1 FROM public.device_sessions d WHERE d.profile_id=m.profile_id AND d.revoked_at IS NULL AND d.last_seen_at>=v_since)), '{}')
  INTO v_total, v_ids
 FROM business.group_members m
 WHERE m.group_id=p_group_id AND m.role::text='member' AND m.profile_id IS NOT NULL
  AND m.left_at IS NULL AND m.removed_at IS NULL AND m.merged_into_member_id IS NULL
  AND (v_role='admin' OR m.manager_id=v_me);
 RETURN jsonb_build_object('total',v_total,'active',coalesce(array_length(v_ids,1),0),'activeMemberIds',to_jsonb(v_ids));
END $$;

ALTER FUNCTION business.waves_company_active_today(p_group_id uuid, p_tz_offset_minutes integer) OWNER TO postgres;

CREATE FUNCTION business.waves_company_actor(p_group_id uuid) RETURNS uuid
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
DECLARE v_me uuid;
BEGIN
 IF public.waves_current_profile_id() IS NULL THEN RAISE EXCEPTION 'NOT_SIGNED_IN' USING ERRCODE='insufficient_privilege'; END IF;
 IF NOT business.waves_company_agent_allowed(p_group_id) THEN RAISE EXCEPTION 'NOT_LINKED: this assistant is not connected to that company' USING ERRCODE='insufficient_privilege'; END IF;
 SELECT m.id INTO v_me FROM business.group_members m JOIN business.groups g ON g.id=m.group_id
 WHERE m.group_id=p_group_id AND m.profile_id=public.waves_current_profile_id() AND m.left_at IS NULL
 AND m.removed_at IS NULL AND m.merged_into_member_id IS NULL AND g.type='company' AND g.deleted_at IS NULL;
 IF v_me IS NULL THEN RAISE EXCEPTION 'NOT_A_MEMBER: live company membership required' USING ERRCODE='insufficient_privilege'; END IF;
 PERFORM business.waves_two_step_assert(p_group_id);
 RETURN v_me;
END $$;

ALTER FUNCTION business.waves_company_actor(p_group_id uuid) OWNER TO postgres;

CREATE FUNCTION business.waves_company_add_past_people(p_target_group uuid, p_source_member_ids uuid[]) RETURNS TABLE(source_member_id uuid, member_id uuid)
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
DECLARE
  v_caller uuid := public.waves_current_profile_id();
  v_id uuid;
  v_source record;
BEGIN
 IF public.waves_agent_client_id() IS NOT NULL THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
  IF NOT EXISTS (
    SELECT 1 FROM business.groups g JOIN business.group_members me ON me.group_id = g.id
    WHERE g.id = p_target_group AND g.type = 'company' AND g.deleted_at IS NULL
      AND me.profile_id = v_caller AND business.waves_two_step_ok(me.group_id) AND me.role::text IN ('admin','manager')
      AND me.left_at IS NULL AND me.removed_at IS NULL AND me.merged_into_member_id IS NULL
  ) THEN
    RAISE EXCEPTION 'ADMIN_ONLY' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF cardinality(p_source_member_ids) > 100 THEN
    RAISE EXCEPTION 'TOO_MANY_PEOPLE' USING ERRCODE = 'check_violation';
  END IF;

  FOREACH v_id IN ARRAY coalesce(p_source_member_ids, ARRAY[]::uuid[]) LOOP
    SELECT m.profile_id, m.invite_email, m.invite_phone,
           CASE WHEN m.profile_id IS NULL THEN m.ghost_name ELSE p.display_name END AS name
    INTO v_source
    FROM business.group_members m
    JOIN business.groups g ON g.id = m.group_id
    LEFT JOIN public.profiles p ON p.id = m.profile_id
    WHERE m.id = v_id AND g.type = 'company' AND g.deleted_at IS NULL
      AND m.left_at IS NULL AND m.removed_at IS NULL AND m.merged_into_member_id IS NULL
      AND EXISTS (
        SELECT 1 FROM business.group_members me
        WHERE me.group_id = g.id AND me.profile_id = v_caller AND business.waves_two_step_ok(me.group_id) AND (me.role::text='admin' OR (me.role::text='manager' AND m.manager_id=me.id AND m.role::text='member'))
          AND me.left_at IS NULL AND me.removed_at IS NULL AND me.merged_into_member_id IS NULL
      );
    IF NOT FOUND THEN
      -- Missing and inaccessible ids deliberately have the same answer. Any
      -- failure aborts the statement, including earlier additions in this batch.
      RAISE EXCEPTION 'FORBIDDEN' USING ERRCODE = 'insufficient_privilege';
    END IF;
    source_member_id := v_id;
    member_id := NULL;
    IF v_source.profile_id IS NULL AND v_source.invite_phone IS NULL AND v_source.invite_email IS NULL THEN
      SELECT t.id INTO member_id FROM business.group_members t
       WHERE t.group_id = p_target_group AND t.left_at IS NULL AND t.removed_at IS NULL
         AND t.merged_into_member_id IS NULL AND t.profile_id IS NULL
         AND t.invite_phone IS NULL AND t.invite_email IS NULL
         AND lower(t.ghost_name) = lower(v_source.name)
       LIMIT 1;
    END IF;
    IF member_id IS NULL THEN
    member_id := business.waves_add_ghost_member(
      p_target_group, v_source.name, NULL, v_source.invite_email,
      CASE WHEN v_source.invite_phone LIKE '+%' THEN v_source.invite_phone ELSE NULL END,
      v_source.profile_id
    );
    END IF;
    IF NOT business.waves_company_detail(p_target_group,member_id) THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
    RETURN NEXT;
  END LOOP;
END
$$;

ALTER FUNCTION business.waves_company_add_past_people(p_target_group uuid, p_source_member_ids uuid[]) OWNER TO postgres;

CREATE FUNCTION business.waves_company_advance_owed(p_group_id uuid, p_member_id uuid) RETURNS bigint
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
 SELECT greatest(0,
  coalesce((SELECT sum(CASE WHEN (entry_kind='reimbursement' AND direction='employee_to_company') OR entry_kind='advance_writeoff' THEN -amount ELSE amount END)
   FROM business.company_entries WHERE group_id=p_group_id AND member_id=p_member_id AND deleted_at IS NULL AND status='approved'
   AND reimbursement_id IS NULL AND reimbursement_details IS NULL AND entry_kind IN ('advance','reimbursement','advance_writeoff')),0)
  - coalesce((SELECT sum(recovery_minor) FROM business.company_entries WHERE group_id=p_group_id AND member_id=p_member_id AND entry_kind='wage_payment' AND deleted_at IS NULL AND reimbursement_id IS NULL),0))::bigint $$;

ALTER FUNCTION business.waves_company_advance_owed(p_group_id uuid, p_member_id uuid) OWNER TO postgres;

CREATE FUNCTION business.waves_company_advance_writeoff(p_group_id uuid, p_entry_id uuid, p_member_id uuid, p_amount bigint, p_reason text, p_local_day date DEFAULT NULL::date) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
DECLARE actor uuid; v_reason text:=btrim(coalesce(p_reason,'')); h text; ex business.company_entries%ROWTYPE; cur character(3);
BEGIN
 actor:=business.waves_company_actor(p_group_id);
 IF public.waves_agent_client_id() IS NOT NULL OR NOT business.is_group_admin(p_group_id) THEN RAISE EXCEPTION 'ADMIN_ONLY' USING ERRCODE='insufficient_privilege'; END IF;
 IF p_entry_id IS NULL OR p_member_id IS NULL OR p_amount IS NULL OR p_amount<=0 THEN RAISE EXCEPTION 'INVALID_DATA' USING ERRCODE='check_violation'; END IF;
 IF length(v_reason)<1 THEN RAISE EXCEPTION 'REASON_REQUIRED' USING ERRCODE='check_violation'; END IF;
 IF length(v_reason)>200 THEN RAISE EXCEPTION 'INVALID_DATA' USING ERRCODE='check_violation'; END IF;
 -- The day is not in the hash: a repeat after midnight is still the same write-off and keeps the day it was saved with.
 h:=encode(sha256(convert_to(jsonb_build_array(p_group_id,p_member_id,p_amount::text,v_reason)::text,'UTF8')),'hex');
 PERFORM pg_advisory_xact_lock(hashtextextended(p_entry_id::text,0));
 SELECT * INTO ex FROM business.company_entries WHERE id=p_entry_id;
 IF FOUND THEN
  IF ex.group_id=p_group_id AND ex.entry_kind='advance_writeoff' AND ex.request_hash=h THEN RETURN ex.id; END IF;
  RAISE EXCEPTION 'IDEMPOTENCY_CONFLICT' USING ERRCODE='check_violation';
 END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(p_group_id::text,4)); PERFORM 1 FROM business.groups WHERE id=p_group_id FOR UPDATE;
 PERFORM pg_advisory_xact_lock(hashtextextended(p_member_id::text,3));
 IF NOT EXISTS(SELECT 1 FROM business.group_members WHERE id=p_member_id AND group_id=p_group_id AND role::text IN ('member','manager') AND merged_into_member_id IS NULL) THEN RAISE EXCEPTION 'UNKNOWN_MEMBER' USING ERRCODE='insufficient_privilege'; END IF;
 IF p_amount>business.waves_company_advance_owed(p_group_id,p_member_id) THEN RAISE EXCEPTION 'WRITEOFF_TOO_HIGH' USING ERRCODE='check_violation'; END IF;
 SELECT default_currency INTO cur FROM business.groups WHERE id=p_group_id;
 INSERT INTO business.company_entries(id,group_id,member_id,entry_kind,amount,currency,calc_mode,occurred_on,status,note,created_by,updated_by,request_hash)
 VALUES(p_entry_id,p_group_id,p_member_id,'advance_writeoff',p_amount,cur,'typed',business.waves_company_day(coalesce(p_local_day,business.waves_company_day_at(p_group_id,now()))),'approved',v_reason,actor,actor,h);
 RETURN p_entry_id;
END $$;

ALTER FUNCTION business.waves_company_advance_writeoff(p_group_id uuid, p_entry_id uuid, p_member_id uuid, p_amount bigint, p_reason text, p_local_day date) OWNER TO postgres;

CREATE FUNCTION business.waves_company_agent_allowed(p_group_id uuid) RETURNS boolean
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
DECLARE v_client text := public.waves_agent_client_id();
BEGIN
 IF v_client IS NULL THEN RETURN true; END IF;
 IF p_group_id IS NULL THEN RETURN false; END IF;
 IF NOT business.waves_is_company(p_group_id) THEN RETURN true; END IF;
 RETURN EXISTS (SELECT 1 FROM business.company_agent_links l JOIN business.groups g ON g.id = l.group_id
  WHERE l.profile_id = public.waves_current_profile_id() AND l.client_id = v_client AND l.group_id = p_group_id
  AND l.revoked_at IS NULL AND g.company_agents_enabled AND g.suspended_at IS NULL AND g.deleted_at IS NULL)
  AND business.waves_two_step_ok(p_group_id);
END $$;

ALTER FUNCTION business.waves_company_agent_allowed(p_group_id uuid) OWNER TO postgres;

CREATE FUNCTION business.waves_company_agent_entry_add(p_group_id uuid, p_entry_id uuid, p_member_id uuid, p_data jsonb) RETURNS text
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $_$
DECLARE v_status text;
BEGIN
 IF public.waves_agent_client_id() IS NULL THEN RAISE EXCEPTION 'NOT_LINKED' USING ERRCODE='insufficient_privilege'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(public.waves_current_profile_id()::text, 7));
 SELECT status INTO v_status FROM business.company_entries WHERE id = p_entry_id AND business.waves_can_read_company_entry(id);
 IF FOUND THEN RETURN v_status; END IF;
 IF coalesce(p_data->>'amount','') !~ '^\d{1,16}$' THEN RAISE EXCEPTION 'INVALID_DATA' USING ERRCODE='check_violation'; END IF;
 PERFORM business.waves_company_entry_create(p_group_id, p_entry_id, p_member_id, 'expense', p_data);
 SELECT status INTO v_status FROM business.company_entries WHERE id = p_entry_id;
 RETURN v_status;
END $_$;

ALTER FUNCTION business.waves_company_agent_entry_add(p_group_id uuid, p_entry_id uuid, p_member_id uuid, p_data jsonb) OWNER TO postgres;

CREATE FUNCTION business.waves_company_agent_estimate_save(p_group_id uuid, p_doc_id uuid, p_data jsonb) RETURNS bigint
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
DECLARE v_total bigint; r business.company_documents%ROWTYPE;
BEGIN
 IF public.waves_agent_client_id() IS NULL THEN RAISE EXCEPTION 'NOT_LINKED' USING ERRCODE='insufficient_privilege'; END IF;
 PERFORM business.waves_company_actor(p_group_id);
 PERFORM pg_advisory_xact_lock(hashtextextended(public.waves_current_profile_id()::text, 7));
 SELECT * INTO r FROM business.company_documents WHERE id = p_doc_id;
 IF FOUND AND (r.group_id <> p_group_id OR r.doc_type <> 'estimate' OR r.status <> 'draft') THEN
  RAISE EXCEPTION 'NOT_ALLOWED: only a draft estimate can be edited by an assistant' USING ERRCODE='insufficient_privilege';
 END IF;
 IF p_data->>'docType' IS DISTINCT FROM 'estimate' THEN RAISE EXCEPTION 'INVALID_DATA' USING ERRCODE='check_violation'; END IF;
 PERFORM business.waves_company_doc_save(p_group_id, p_doc_id, p_data);
 SELECT total_minor INTO v_total FROM business.company_documents WHERE id = p_doc_id;
 RETURN v_total;
END $$;

ALTER FUNCTION business.waves_company_agent_estimate_save(p_group_id uuid, p_doc_id uuid, p_data jsonb) OWNER TO postgres;

CREATE FUNCTION business.waves_company_agent_gate(p_group_id uuid) RETURNS text
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
DECLARE v_client text := public.waves_agent_client_id(); v_me uuid := public.waves_current_profile_id();
 l business.company_agent_links%ROWTYPE; v_role text; v_rpm integer; v_hit jsonb;
BEGIN
 IF v_client IS NULL OR v_me IS NULL OR p_group_id IS NULL THEN RAISE EXCEPTION 'NOT_LINKED: company tools are for connected assistants' USING ERRCODE='insufficient_privilege'; END IF;
 SELECT * INTO l FROM business.company_agent_links WHERE profile_id = v_me AND client_id = v_client;
 IF NOT FOUND OR l.group_id <> p_group_id OR l.revoked_at IS NOT NULL THEN
  RAISE EXCEPTION 'NOT_LINKED: this assistant is not connected to that company' USING ERRCODE='insufficient_privilege';
 END IF;
 IF NOT EXISTS (SELECT 1 FROM business.groups WHERE id = p_group_id AND type = 'company' AND company_agents_enabled AND suspended_at IS NULL AND deleted_at IS NULL) THEN
  RAISE EXCEPTION 'AGENTS_OFF: AI agents are switched off for this company' USING ERRCODE='insufficient_privilege';
 END IF;
 SELECT role::text INTO v_role FROM business.group_members
  WHERE group_id = p_group_id AND profile_id = v_me AND left_at IS NULL AND removed_at IS NULL AND merged_into_member_id IS NULL;
 IF v_role IS NULL OR v_role = 'vendor' THEN RAISE EXCEPTION 'NOT_LINKED: you are no longer part of this company' USING ERRCODE='insufficient_privilege'; END IF;
 PERFORM business.waves_two_step_assert(p_group_id);
 SELECT value INTO v_rpm FROM public.app_config WHERE key = 'agent_company_rpm';
 v_hit := public.waves_rate_limit('agentco:' || p_group_id::text || ':' || v_client, 'agent-company', coalesce(v_rpm, 120), 60);
 IF NOT coalesce((v_hit->>'allowed')::boolean, true) THEN RAISE EXCEPTION 'RATE_LIMITED: slow down' USING ERRCODE='insufficient_privilege'; END IF;
 IF l.last_used_at IS NULL OR l.last_used_at < now() - interval '1 minute' THEN
  UPDATE business.company_agent_links SET last_used_at = now() WHERE id = l.id;
 END IF;
 RETURN v_role;
END $$;

ALTER FUNCTION business.waves_company_agent_gate(p_group_id uuid) OWNER TO postgres;

CREATE FUNCTION business.waves_company_agent_group_guard() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
BEGIN
 IF public.waves_agent_client_id() IS NOT NULL AND NOT business.waves_company_agent_allowed(COALESCE(NEW.id, OLD.id)) THEN
  RAISE EXCEPTION 'NOT_LINKED: this assistant is not connected to that company' USING ERRCODE='insufficient_privilege';
 END IF;
 RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END $$;

ALTER FUNCTION business.waves_company_agent_group_guard() OWNER TO postgres;

CREATE FUNCTION business.waves_company_agent_link(p_group_id uuid, p_client_id text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
DECLARE v_me uuid := public.waves_current_profile_id(); v_client text := btrim(coalesce(p_client_id,''));
BEGIN
 IF v_me IS NULL THEN RAISE EXCEPTION 'NOT_SIGNED_IN' USING ERRCODE='insufficient_privilege'; END IF;
 IF public.waves_agent_client_id() IS NOT NULL THEN RAISE EXCEPTION 'NOT_ALLOWED: an assistant cannot bind itself' USING ERRCODE='insufficient_privilege'; END IF;
 IF v_client = '' OR length(v_client) > 200 THEN RAISE EXCEPTION 'INVALID_DATA: client' USING ERRCODE='check_violation'; END IF;
 IF p_group_id IS NULL THEN
  UPDATE business.company_agent_links SET revoked_at = now() WHERE profile_id = v_me AND client_id = v_client AND revoked_at IS NULL;
  RETURN;
 END IF;
 PERFORM business.waves_company_actor(p_group_id);
 IF NOT EXISTS (SELECT 1 FROM business.groups WHERE id = p_group_id AND company_agents_enabled AND suspended_at IS NULL AND deleted_at IS NULL) THEN
  RAISE EXCEPTION 'AGENTS_OFF: the owner has not allowed AI agents in this company' USING ERRCODE='insufficient_privilege';
 END IF;
 IF EXISTS (SELECT 1 FROM business.group_members WHERE group_id = p_group_id AND profile_id = v_me AND left_at IS NULL AND role::text = 'vendor') THEN
  RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege';
 END IF;
 -- Decision 5: a link only reaches a two-step company when it was made from a verified session.
 INSERT INTO business.company_agent_links(group_id, profile_id, client_id, two_step_verified_at)
 VALUES (p_group_id, v_me, v_client, CASE WHEN public.waves_two_step_session_ok() THEN now() END)
 ON CONFLICT (profile_id, client_id) DO UPDATE SET group_id = EXCLUDED.group_id, revoked_at = NULL, last_used_at = NULL, created_at = now(),
  two_step_verified_at = EXCLUDED.two_step_verified_at;
END $$;

ALTER FUNCTION business.waves_company_agent_link(p_group_id uuid, p_client_id text) OWNER TO postgres;

CREATE FUNCTION business.waves_company_agent_link_revoke(p_link_id uuid) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
DECLARE l business.company_agent_links%ROWTYPE; v_me uuid := public.waves_current_profile_id();
BEGIN
 IF v_me IS NULL OR public.waves_agent_client_id() IS NOT NULL THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 SELECT * INTO l FROM business.company_agent_links WHERE id = p_link_id FOR UPDATE;
 IF NOT FOUND OR NOT (l.profile_id = v_me OR (business.is_group_admin(l.group_id) AND business.waves_is_company(l.group_id))) THEN
  RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege';
 END IF;
 UPDATE business.company_agent_links SET revoked_at = now() WHERE id = l.id AND revoked_at IS NULL;
END $$;

ALTER FUNCTION business.waves_company_agent_link_revoke(p_link_id uuid) OWNER TO postgres;

CREATE FUNCTION business.waves_company_agent_links_list(p_group_id uuid) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
BEGIN
 PERFORM business.waves_company_actor(p_group_id);
 IF NOT business.is_group_admin(p_group_id) THEN RAISE EXCEPTION 'ADMIN_ONLY' USING ERRCODE='insufficient_privilege'; END IF;
 RETURN (SELECT jsonb_build_object('enabled', g.company_agents_enabled, 'approval', g.company_agent_approval,
  'links', coalesce((SELECT jsonb_agg(jsonb_build_object('id', l.id, 'name', coalesce(p.display_name, 'Someone'), 'clientId', l.client_id,
     'createdAt', l.created_at, 'lastUsedAt', l.last_used_at) ORDER BY l.created_at DESC)
    FROM business.company_agent_links l JOIN public.profiles p ON p.id = l.profile_id WHERE l.group_id = g.id AND l.revoked_at IS NULL), '[]'::jsonb))
  FROM business.groups g WHERE g.id = p_group_id);
END $$;

ALTER FUNCTION business.waves_company_agent_links_list(p_group_id uuid) OWNER TO postgres;

CREATE FUNCTION business.waves_company_agent_money_guard() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
DECLARE v_amount bigint; v_action text;
BEGIN
 IF public.waves_agent_client_id() IS NULL THEN RETURN NEW; END IF;
 IF TG_TABLE_NAME = 'company_entries' THEN
  IF TG_OP = 'UPDATE' AND NEW.amount IS NOT DISTINCT FROM OLD.amount THEN RETURN NEW; END IF;
  v_amount := NEW.amount; v_action := CASE WHEN TG_OP = 'INSERT' THEN 'company_entry.add' ELSE 'company_entry.edit' END;
 ELSE
  IF NEW.doc_type <> 'estimate' OR NEW.status <> 'draft' OR NEW.converted_to IS NOT NULL OR (TG_OP = 'UPDATE' AND (OLD.doc_type <> 'estimate' OR OLD.status <> 'draft' OR OLD.converted_to IS NOT NULL)) THEN
   RAISE EXCEPTION 'NOT_ALLOWED: an assistant can only write draft estimates' USING ERRCODE='insufficient_privilege';
  END IF;
  v_amount := NEW.total_minor; v_action := 'estimate.save';
 END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(public.waves_current_profile_id()::text, 7));
 PERFORM business.waves_assert_agent_cap(v_amount, NEW.currency);
 PERFORM business.waves_record_agent_write(v_action, NEW.group_id, NEW.id, v_amount, NEW.currency);
 RETURN NEW;
END $$;

ALTER FUNCTION business.waves_company_agent_money_guard() OWNER TO postgres;

CREATE FUNCTION business.waves_company_agent_no_review() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
BEGIN
 IF public.waves_agent_client_id() IS NULL THEN RETURN NEW; END IF;
 IF NEW.paid_by_company OR NEW.entry_kind NOT IN ('expense','allowance')
  OR (TG_OP = 'UPDATE' AND (OLD.paid_by_company OR OLD.entry_kind NOT IN ('expense','allowance') OR NEW.entry_kind IS DISTINCT FROM OLD.entry_kind OR NEW.paid_by_company IS DISTINCT FROM OLD.paid_by_company)) THEN
  RAISE EXCEPTION 'NOT_ALLOWED: an assistant records expense claims only' USING ERRCODE='insufficient_privilege';
 END IF;
 IF TG_OP = 'UPDATE' AND NEW.status IS DISTINCT FROM OLD.status AND NEW.status IN ('approved','rejected','reimbursed') THEN
  RAISE EXCEPTION 'NOT_ALLOWED: an assistant cannot approve, reject or reimburse claims' USING ERRCODE='insufficient_privilege';
 END IF;
 RETURN NEW;
END $$;

ALTER FUNCTION business.waves_company_agent_no_review() OWNER TO postgres;

CREATE FUNCTION business.waves_company_agent_settings_set(p_group_id uuid, p_enabled boolean, p_approval boolean) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
BEGIN
 IF public.waves_agent_client_id() IS NOT NULL THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 PERFORM business.waves_company_actor(p_group_id);
 IF NOT business.is_group_admin(p_group_id) THEN RAISE EXCEPTION 'ADMIN_ONLY' USING ERRCODE='insufficient_privilege'; END IF;
 IF p_enabled IS NULL OR p_approval IS NULL THEN RAISE EXCEPTION 'INVALID_DATA' USING ERRCODE='check_violation'; END IF;
 UPDATE business.groups SET company_agents_enabled = p_enabled, company_agent_approval = p_approval, updated_at = now() WHERE id = p_group_id AND deleted_at IS NULL;
END $$;

ALTER FUNCTION business.waves_company_agent_settings_set(p_group_id uuid, p_enabled boolean, p_approval boolean) OWNER TO postgres;

CREATE FUNCTION business.waves_company_agent_write_guard() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
DECLARE v_group uuid;
BEGIN
 IF public.waves_agent_client_id() IS NULL THEN RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END; END IF;
 IF TG_OP = 'DELETE' THEN v_group := OLD.group_id; ELSE v_group := NEW.group_id; END IF;
 IF NOT business.waves_company_agent_allowed(v_group) THEN
  RAISE EXCEPTION 'NOT_LINKED: this assistant is not connected to that company' USING ERRCODE='insufficient_privilege';
 END IF;
 -- Inside a company an assistant may only touch what its tools write; money, vendors, people, pools and the rest stay human.
 IF business.waves_is_company(v_group) AND TG_TABLE_NAME <> ALL (ARRAY['company_entries','company_attendance','company_work_tasks','company_clients','company_client_notes','company_documents','company_client_assignees','company_inquiries']) THEN
  RAISE EXCEPTION 'NOT_ALLOWED: an assistant cannot change this' USING ERRCODE='insufficient_privilege';
 END IF;
 RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END $$;

ALTER FUNCTION business.waves_company_agent_write_guard() OWNER TO postgres;

CREATE FUNCTION business.waves_company_agent_writes(p_group_id uuid, p_limit integer DEFAULT 50) RETURNS TABLE(id uuid, person text, client_id text, action text, object_id uuid, amount_minor bigint, currency character, created_at timestamp with time zone)
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
DECLARE v_role text;
BEGIN
 SELECT m.role::text INTO v_role FROM business.group_members m WHERE m.id = business.waves_company_actor(p_group_id);
 IF v_role NOT IN ('admin','manager') THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 RETURN QUERY SELECT w.id, coalesce(p.display_name, 'Someone'), w.client_id, w.action, w.object_id, w.amount_minor, w.currency, w.created_at
  FROM business.agent_writes w JOIN public.profiles p ON p.id = w.profile_id
  WHERE w.group_id = p_group_id ORDER BY w.created_at DESC LIMIT least(greatest(coalesce(p_limit, 50), 1), 200);
END $$;

ALTER FUNCTION business.waves_company_agent_writes(p_group_id uuid, p_limit integer) OWNER TO postgres;

CREATE FUNCTION business.waves_company_approvers(p_group_id uuid, p_member_id uuid) RETURNS uuid[]
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
  SELECT COALESCE(
    (SELECT ARRAY[mg.id]
       FROM business.group_members e
       JOIN business.group_members mg ON mg.id = e.manager_id AND mg.group_id = e.group_id
      WHERE e.id = p_member_id AND e.group_id = p_group_id
        AND mg.profile_id IS NOT NULL AND mg.left_at IS NULL AND mg.removed_at IS NULL),
    (SELECT array_agg(a.id) FROM business.group_members a
      WHERE a.group_id = p_group_id AND a.role::text = 'admin'
        AND a.profile_id IS NOT NULL AND a.left_at IS NULL AND a.removed_at IS NULL),
    '{}'::uuid[]);
$$;

ALTER FUNCTION business.waves_company_approvers(p_group_id uuid, p_member_id uuid) OWNER TO postgres;

CREATE FUNCTION business.waves_company_attendance_set(p_group_id uuid, p_member_id uuid, p_day date, p_status text, p_note text, p_hours numeric DEFAULT NULL::numeric, p_ot_hours numeric DEFAULT NULL::numeric) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
DECLARE v_me uuid; v_note text:=nullif(btrim(coalesce(p_note,'')),'');
BEGIN
 v_me:=business.waves_company_actor(p_group_id);
 IF NOT business.is_group_admin(p_group_id) AND NOT business.waves_company_team(p_group_id,p_member_id) THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 IF p_day IS NULL OR p_day>current_date+1 OR p_day<current_date-400 THEN RAISE EXCEPTION 'INVALID_DATA: day'; END IF;
 IF p_status IS NOT NULL AND p_status NOT IN ('present','half','absent') THEN RAISE EXCEPTION 'INVALID_DATA: status'; END IF;
 IF length(coalesce(v_note,''))>200 THEN RAISE EXCEPTION 'INVALID_DATA: note'; END IF;
 IF p_hours<0 OR p_hours>24 OR p_ot_hours<0 OR p_ot_hours>24 OR p_hours<>round(p_hours,2) OR p_ot_hours<>round(p_ot_hours,2) THEN RAISE EXCEPTION 'INVALID_HOURS'; END IF;
 IF p_status='absent' AND (coalesce(p_hours,0)>0 OR coalesce(p_ot_hours,0)>0) THEN RAISE EXCEPTION 'INVALID_HOURS: absent day'; END IF;
 IF NOT EXISTS(SELECT 1 FROM business.group_members WHERE id=p_member_id AND group_id=p_group_id AND role::text='member' AND left_at IS NULL AND removed_at IS NULL AND merged_into_member_id IS NULL) THEN RAISE EXCEPTION 'UNKNOWN_MEMBER' USING ERRCODE='insufficient_privilege'; END IF;
 IF p_status IS NULL THEN
  UPDATE business.company_attendance SET deleted_at=now(),updated_at=now(),marked_by=v_me,hours=NULL,ot_hours=NULL WHERE group_id=p_group_id AND member_id=p_member_id AND day=p_day AND deleted_at IS NULL;
 ELSE
  INSERT INTO business.company_attendance(group_id,member_id,day,status,note,marked_by,hours,ot_hours) VALUES(p_group_id,p_member_id,p_day,p_status,v_note,v_me,nullif(p_hours,0),nullif(p_ot_hours,0))
  ON CONFLICT(group_id,member_id,day) DO UPDATE SET status=EXCLUDED.status,note=EXCLUDED.note,marked_by=v_me,deleted_at=NULL,updated_at=now(),
   hours=CASE WHEN EXCLUDED.status='absent' THEN NULL WHEN p_hours IS NOT NULL THEN nullif(p_hours,0) WHEN company_attendance.deleted_at IS NOT NULL THEN NULL ELSE company_attendance.hours END,
   ot_hours=CASE WHEN EXCLUDED.status='absent' THEN NULL WHEN p_ot_hours IS NOT NULL THEN nullif(p_ot_hours,0) WHEN company_attendance.deleted_at IS NOT NULL THEN NULL ELSE company_attendance.ot_hours END;
 END IF;
END $$;

ALTER FUNCTION business.waves_company_attendance_set(p_group_id uuid, p_member_id uuid, p_day date, p_status text, p_note text, p_hours numeric, p_ot_hours numeric) OWNER TO postgres;

CREATE FUNCTION business.waves_company_block_group_guard() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
DECLARE keep text[]:=ARRAY['updated_seq','updated_at'];
BEGIN
 IF public.waves_current_profile_id() IS NULL OR (to_jsonb(NEW)-keep)=(to_jsonb(OLD)-keep) THEN RETURN NEW; END IF; -- seq stamping on a member change is not a settings write
 IF NEW.slot_lapsed_at IS DISTINCT FROM OLD.slot_lapsed_at THEN
  IF current_setting('waves.company_slot_sync',true) IS DISTINCT FROM 'on' THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
  RETURN NEW;
 END IF;
 IF NEW.suspended_at IS DISTINCT FROM OLD.suspended_at THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 IF OLD.suspended_at IS NOT NULL THEN RAISE EXCEPTION 'COMPANY_BLOCKED' USING ERRCODE='insufficient_privilege'; END IF;
 IF OLD.slot_lapsed_at IS NOT NULL AND (to_jsonb(NEW)-keep-'deleted_at')<>(to_jsonb(OLD)-keep-'deleted_at') THEN
  RAISE EXCEPTION 'COMPANY_BLOCKED' USING ERRCODE='insufficient_privilege';
 END IF;
 RETURN NEW;
END $$;

ALTER FUNCTION business.waves_company_block_group_guard() OWNER TO postgres;

CREATE FUNCTION business.waves_company_block_guard() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
DECLARE g uuid;
BEGIN
 -- Deleting an account is never refused because of a business's state (see waves_company_storage_profile_cleanup).
 IF current_setting('waves.account_erasure',true)='on' THEN RETURN COALESCE(NEW,OLD); END IF;
 IF TG_ARGV[0] IS DISTINCT FROM 'hard' AND public.waves_current_profile_id() IS NULL THEN RETURN COALESCE(NEW,OLD); END IF;
 g:=(to_jsonb(CASE WHEN TG_OP='DELETE' THEN OLD ELSE NEW END)->>'group_id')::uuid;
 IF business.waves_company_is_blocked(g) THEN RAISE EXCEPTION 'COMPANY_BLOCKED' USING ERRCODE='insufficient_privilege'; END IF;
 RETURN COALESCE(NEW,OLD);
END $$;

ALTER FUNCTION business.waves_company_block_guard() OWNER TO postgres;

CREATE FUNCTION business.waves_company_block_member_guard() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
DECLARE keep text[]:=ARRAY['updated_at','updated_seq'];
BEGIN
 IF current_setting('waves.account_erasure',true)='on' THEN RETURN NEW; END IF;
 IF TG_OP='UPDATE' THEN
  -- Leaving also clears the person's manager link, so that rides along with a left_at change.
  IF NEW.left_at IS DISTINCT FROM OLD.left_at THEN keep:=keep||ARRAY['left_at','manager_id']; END IF;
  IF public.waves_current_profile_id() IS NULL OR (to_jsonb(NEW)-keep)=(to_jsonb(OLD)-keep) THEN RETURN NEW; END IF;
 END IF;
 IF business.waves_company_is_blocked(NEW.group_id) THEN RAISE EXCEPTION 'COMPANY_BLOCKED' USING ERRCODE='insufficient_privilege'; END IF;
 RETURN NEW;
END $$;

ALTER FUNCTION business.waves_company_block_member_guard() OWNER TO postgres;

CREATE FUNCTION business.waves_company_bookkeeping_update(o business.company_entries, n business.company_entries) RETURNS boolean
    LANGUAGE sql STABLE
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
 SELECT (coalesce(current_setting('waves.company_restamp',true),'')=o.member_id::text
   AND (to_jsonb(n)-ARRAY['updated_at','updated_seq'])=(to_jsonb(o)-ARRAY['updated_at','updated_seq']))
  OR (coalesce(current_setting('waves.company_reimburse',true),'')<>'' AND o.entry_kind='wage_payment'
   AND (to_jsonb(n)-ARRAY['reimbursement_id','version','updated_by','updated_at','updated_seq'])=(to_jsonb(o)-ARRAY['reimbursement_id','version','updated_by','updated_at','updated_seq'])) $$;

ALTER FUNCTION business.waves_company_bookkeeping_update(o business.company_entries, n business.company_entries) OWNER TO postgres;

CREATE FUNCTION business.waves_company_calendar_restamp_on_assign() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
BEGIN
 -- Leaving also clears the manager link; a suspended company must not turn that into a refused departure.
 IF NEW.left_at IS NOT NULL OR business.waves_company_is_blocked(NEW.group_id) THEN RETURN NEW; END IF;
 UPDATE business.company_leave SET updated_at=now() WHERE member_id=NEW.id;
 UPDATE business.company_member_dates SET updated_at=now() WHERE member_id=NEW.id;
 UPDATE business.company_events SET updated_at=now() WHERE group_id=NEW.group_id AND NEW.id=ANY(people);
 RETURN NEW;
END $$;

ALTER FUNCTION business.waves_company_calendar_restamp_on_assign() OWNER TO postgres;

CREATE FUNCTION business.waves_company_calendar_settings_set(p_group_id uuid, p_paid_holidays boolean, p_paid_leave boolean) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
BEGIN
 PERFORM business.waves_company_actor(p_group_id);
 IF NOT business.is_group_admin(p_group_id) THEN RAISE EXCEPTION 'ADMIN_ONLY' USING ERRCODE='insufficient_privilege'; END IF;
 IF p_paid_holidays IS NULL OR p_paid_leave IS NULL THEN RAISE EXCEPTION 'INVALID_DATA: setting'; END IF;
 UPDATE business.groups SET company_paid_holidays=p_paid_holidays,company_paid_leave=p_paid_leave,updated_at=now() WHERE id=p_group_id AND deleted_at IS NULL;
END $$;

ALTER FUNCTION business.waves_company_calendar_settings_set(p_group_id uuid, p_paid_holidays boolean, p_paid_leave boolean) OWNER TO postgres;

CREATE FUNCTION business.waves_company_cancel_upload(p_entry_id uuid, p_path text, p_profile_id uuid, p_pending_only boolean DEFAULT false) RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
BEGIN
 IF p_path LIKE 'cf/%' THEN
  RETURN business.waves_company_file_cancel_upload(p_entry_id,p_path,p_profile_id,p_pending_only);
 END IF;
 IF EXISTS(SELECT 1 FROM business.company_work_tasks WHERE id=p_entry_id) THEN
  RETURN business.waves_company_task_cancel_upload(p_entry_id,p_path,p_profile_id,p_pending_only);
 END IF;
 IF EXISTS(SELECT 1 FROM business.company_vendor_entries WHERE id=p_entry_id) THEN
  RETURN business.waves_company_vendor_cancel_upload(p_entry_id,p_path,p_profile_id,p_pending_only);
 END IF;
 RETURN business.waves_company_cancel_upload_entry(p_entry_id,p_path,p_profile_id,p_pending_only);
END $$;

ALTER FUNCTION business.waves_company_cancel_upload(p_entry_id uuid, p_path text, p_profile_id uuid, p_pending_only boolean) OWNER TO postgres;

CREATE FUNCTION business.waves_company_cancel_upload_entry(p_entry_id uuid, p_path text, p_profile_id uuid, p_pending_only boolean DEFAULT false) RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $_$
DECLARE e business.company_entries%ROWTYPE; o business.storage_objects%ROWTYPE;
 base text:=regexp_replace(p_path,'\.thumb\.jpg$',''); is_admin boolean;
BEGIN
 e:=business.waves_company_entry_lock(p_entry_id);
 SELECT EXISTS(SELECT 1 FROM business.group_members m JOIN business.groups g ON g.id=m.group_id
  WHERE m.group_id=e.group_id AND m.profile_id=p_profile_id AND m.left_at IS NULL
   AND m.role='admin' AND g.deleted_at IS NULL) INTO is_admin;
 IF e.id IS NULL OR e.deleted_at IS NOT NULL OR split_part(base,'/',1)<>e.id::text OR NOT EXISTS(
  SELECT 1 FROM business.group_members m JOIN business.groups g ON g.id=m.group_id
  WHERE m.group_id=e.group_id AND m.profile_id=p_profile_id AND m.left_at IS NULL
   AND ((e.paid_by_company AND m.role::text='manager' AND m.id=e.created_by) OR m.id=e.member_id OR m.role::text='admin' OR (m.role::text='manager' AND EXISTS(SELECT 1 FROM business.group_members t WHERE t.id=e.member_id AND t.manager_id=m.id AND t.role::text='member'))) AND m.removed_at IS NULL AND m.merged_into_member_id IS NULL AND g.deleted_at IS NULL
 ) THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 IF e.wage_run_id IS NOT NULL OR e.reimbursement_id IS NOT NULL OR e.reimbursement_details IS NOT NULL OR e.entry_kind IN ('allocation','pool_return','pool_adjustment','pool_request') THEN RAISE EXCEPTION 'ENTRY_REIMBURSED'; END IF;
 IF EXISTS(SELECT 1 FROM business.company_entry_attachments WHERE entry_id=e.id AND storage_path=base) THEN
  RAISE EXCEPTION 'IMMUTABLE_OBJECT';
 END IF;
 SELECT * INTO o FROM business.storage_objects WHERE logical_bucket='company-entry-images' AND path=p_path FOR UPDATE;
 IF o.path IS NULL THEN RETURN false; END IF;
 IF o.company_group_id IS DISTINCT FROM e.group_id OR
  (o.owner_profile_id IS DISTINCT FROM p_profile_id AND NOT is_admin) THEN RAISE EXCEPTION 'NOT_UPLOADER' USING ERRCODE='insufficient_privilege'; END IF;
 IF p_pending_only AND NOT o.pending THEN RETURN false; END IF;
 DELETE FROM business.storage_objects WHERE logical_bucket='company-entry-images'
  AND (path=p_path OR (NOT p_pending_only AND p_path=base AND path=base||'.thumb.jpg'));
 RETURN true;
END $_$;

ALTER FUNCTION business.waves_company_cancel_upload_entry(p_entry_id uuid, p_path text, p_profile_id uuid, p_pending_only boolean) OWNER TO postgres;

CREATE FUNCTION business.waves_company_card_clean(p_data jsonb) RETURNS jsonb
    LANGUAGE plpgsql IMMUTABLE
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $_$
DECLARE k text; v text; o jsonb:='{}'::jsonb;
BEGIN
 IF jsonb_typeof(p_data) IS DISTINCT FROM 'object'
  OR EXISTS(SELECT 1 FROM jsonb_object_keys(p_data) x WHERE x NOT IN ('bankName','bankAccount','ifsc','upi','pan','address','phone','email','gstin','note')) THEN
  RAISE EXCEPTION 'INVALID_DATA' USING ERRCODE='check_violation'; END IF;
 -- The phone is checked by the caller, who knows the saved one.
 FOREACH k IN ARRAY ARRAY['bankName','bankAccount','ifsc','upi','pan','address','phone','email','gstin','note'] LOOP
  IF jsonb_typeof(p_data->k) NOT IN ('string','null') AND p_data ? k THEN RAISE EXCEPTION 'INVALID_DATA' USING ERRCODE='check_violation'; END IF;
  v:=nullif(btrim(coalesce(p_data->>k,'')),'');
  IF v IS NOT NULL THEN
   IF k IN ('ifsc','gstin','pan') THEN v:=upper(v); END IF;
   IF k='gstin' AND NOT business.waves_company_gstin_valid(v) THEN
    RAISE EXCEPTION 'INVALID_GSTIN: invalid format, state code or checksum' USING ERRCODE='check_violation';
   END IF;
   IF (k='bankName' AND length(v)>120) OR (k='bankAccount' AND v !~ '^[0-9A-Za-z]{4,34}$')
    OR (k='ifsc' AND v !~ '^[A-Z]{4}0[A-Z0-9]{6}$') OR (k='upi' AND v !~ '^[^@[:space:]]{1,100}@[^@[:space:]]{1,100}$')
    OR (k='pan' AND v !~ '^[A-Z]{5}[0-9]{4}[A-Z]$') OR (k='address' AND length(v)>300)
    OR (k='email' AND (length(v)>120 OR v !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'))
    OR (k='note' AND length(v)>500) THEN RAISE EXCEPTION 'INVALID_DATA' USING ERRCODE='check_violation'; END IF;
  END IF;
  o:=o||jsonb_build_object(k,v);
 END LOOP;
 RETURN o;
END $_$;

ALTER FUNCTION business.waves_company_card_clean(p_data jsonb) OWNER TO postgres;

CREATE FUNCTION business.waves_company_card_name(p_member_id uuid) RETURNS text
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
 SELECT left(coalesce(p.display_name,m.ghost_name,''),120) FROM business.group_members m LEFT JOIN public.profiles p ON p.id=m.profile_id WHERE m.id=p_member_id;
$$;

ALTER FUNCTION business.waves_company_card_name(p_member_id uuid) OWNER TO postgres;

CREATE FUNCTION business.waves_company_card_role(p_group_id uuid) RETURNS text
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
 SELECT m.role::text FROM business.group_members m JOIN business.groups g ON g.id=m.group_id
 WHERE m.group_id=p_group_id AND g.type='company' AND g.deleted_at IS NULL
 AND m.profile_id=public.waves_current_profile_id() AND m.left_at IS NULL AND m.removed_at IS NULL AND m.merged_into_member_id IS NULL
 AND business.waves_two_step_ok(p_group_id)
 LIMIT 1;
$$;

ALTER FUNCTION business.waves_company_card_role(p_group_id uuid) OWNER TO postgres;

CREATE FUNCTION business.waves_company_claim_template_set(p_group_id uuid, p_template text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
BEGIN
 PERFORM business.waves_company_actor(p_group_id);
 IF NOT business.is_group_admin(p_group_id) THEN RAISE EXCEPTION 'ADMIN_ONLY' USING ERRCODE='insufficient_privilege'; END IF;
 IF p_template IS NOT NULL AND p_template NOT IN ('classic','compact','modern') THEN RAISE EXCEPTION 'INVALID_TEMPLATE' USING ERRCODE='check_violation'; END IF;
 UPDATE business.groups SET company_claim_template=p_template, updated_at=now() WHERE id=p_group_id AND deleted_at IS NULL;
 IF NOT FOUND THEN RAISE EXCEPTION 'GROUP_DELETED' USING ERRCODE='check_violation'; END IF;
END $$;

ALTER FUNCTION business.waves_company_claim_template_set(p_group_id uuid, p_template text) OWNER TO postgres;

CREATE FUNCTION business.waves_company_client_assign(p_group_id uuid, p_client_id uuid, p_member_ids uuid[]) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
DECLARE me uuid; rl text; r business.company_clients%ROWTYPE; ids uuid[]; v_owner uuid;
BEGIN
 IF public.waves_agent_client_id() IS NOT NULL THEN RAISE EXCEPTION 'NOT_ALLOWED: an assistant cannot do this' USING ERRCODE='insufficient_privilege'; END IF;
 me:=business.waves_company_actor(p_group_id);
 SELECT role::text INTO rl FROM business.group_members WHERE id=me;
 IF rl NOT IN ('admin','manager') THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 IF p_client_id IS NULL OR p_member_ids IS NULL OR cardinality(p_member_ids)>30 OR array_position(p_member_ids,NULL) IS NOT NULL THEN RAISE EXCEPTION 'INVALID_DATA' USING ERRCODE='check_violation'; END IF;
 ids:=ARRAY(SELECT DISTINCT x FROM unnest(p_member_ids) x);
 PERFORM 1 FROM business.groups WHERE id=p_group_id FOR UPDATE;
 SELECT * INTO r FROM business.company_clients WHERE id=p_client_id AND group_id=p_group_id AND deleted_at IS NULL FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 IF (SELECT count(*) FROM business.group_members WHERE id=ANY(ids) AND group_id=p_group_id AND role::text IN ('admin','manager','member') AND left_at IS NULL AND removed_at IS NULL AND merged_into_member_id IS NULL)<>cardinality(ids)
  THEN RAISE EXCEPTION 'UNKNOWN_MEMBER' USING ERRCODE='insufficient_privilege'; END IF;
 v_owner:=CASE WHEN r.owner_member_id=ANY(ids) THEN r.owner_member_id ELSE p_member_ids[1] END;
 UPDATE business.company_client_assignees SET deleted_at=now(),updated_at=now() WHERE client_id=r.id AND deleted_at IS NULL AND NOT (member_id=ANY(ids));
 INSERT INTO business.company_client_assignees(group_id,client_id,member_id) SELECT p_group_id,r.id,x FROM unnest(ids) x
  ON CONFLICT(client_id,member_id) DO UPDATE SET deleted_at=NULL,updated_at=now() WHERE business.company_client_assignees.deleted_at IS NOT NULL;
 UPDATE business.company_client_notes SET updated_at=now() WHERE client_id=r.id;
 UPDATE business.company_inquiries SET updated_at=now() WHERE client_id=r.id;
 UPDATE business.company_client_assignees SET updated_at=now() WHERE client_id=r.id;
 UPDATE business.company_clients SET owner_member_id=v_owner,version=version+1,updated_at=now() WHERE id=r.id;
END $$;

ALTER FUNCTION business.waves_company_client_assign(p_group_id uuid, p_client_id uuid, p_member_ids uuid[]) OWNER TO postgres;

CREATE FUNCTION business.waves_company_client_note_add(p_group_id uuid, p_note_id uuid, p_client_id uuid, p_body text) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
DECLARE me uuid; v_body text:=btrim(coalesce(p_body,''));
BEGIN
 me:=business.waves_company_actor(p_group_id);
 IF p_note_id IS NULL OR v_body='' OR length(v_body)>1000 THEN RAISE EXCEPTION 'INVALID_DATA' USING ERRCODE='check_violation'; END IF;
 IF NOT business.waves_company_client_visible(p_group_id,p_client_id) OR EXISTS(SELECT 1 FROM business.company_clients WHERE id=p_client_id AND deleted_at IS NOT NULL) THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 IF EXISTS(SELECT 1 FROM business.company_client_notes WHERE id=p_note_id) THEN
  IF EXISTS(SELECT 1 FROM business.company_client_notes WHERE id=p_note_id AND group_id=p_group_id AND created_by=me) THEN RETURN p_note_id; END IF;
  RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege';
 END IF;
 INSERT INTO business.company_client_notes(id,group_id,client_id,body,created_by) VALUES(p_note_id,p_group_id,p_client_id,v_body,me);
 RETURN p_note_id;
END $$;

ALTER FUNCTION business.waves_company_client_note_add(p_group_id uuid, p_note_id uuid, p_client_id uuid, p_body text) OWNER TO postgres;

CREATE FUNCTION business.waves_company_client_owner_assignee() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
BEGIN
 IF TG_OP='UPDATE' AND OLD.owner_member_id IS NOT NULL AND OLD.owner_member_id IS DISTINCT FROM NEW.owner_member_id THEN
  UPDATE business.company_client_assignees SET deleted_at=now(),updated_at=now() WHERE client_id=NEW.id AND member_id=OLD.owner_member_id AND deleted_at IS NULL;
 END IF;
 IF NEW.owner_member_id IS NOT NULL THEN
  IF TG_OP='UPDATE' THEN
   UPDATE business.company_inquiries SET updated_at=now() WHERE client_id=NEW.id;
   UPDATE business.company_client_assignees SET updated_at=now() WHERE client_id=NEW.id AND deleted_at IS NULL;
  END IF;
  INSERT INTO business.company_client_assignees(group_id,client_id,member_id) VALUES(NEW.group_id,NEW.id,NEW.owner_member_id)
  ON CONFLICT(client_id,member_id) DO UPDATE SET deleted_at=NULL,updated_at=now() WHERE business.company_client_assignees.deleted_at IS NOT NULL;
 END IF;
 RETURN NULL;
END $$;

ALTER FUNCTION business.waves_company_client_owner_assignee() OWNER TO postgres;

CREATE FUNCTION business.waves_company_client_remove(p_client_id uuid) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
DECLARE r business.company_clients%ROWTYPE; me uuid; rl text;
BEGIN
 SELECT * INTO r FROM business.company_clients WHERE id=p_client_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 me:=business.waves_company_actor(r.group_id);
 SELECT role::text INTO rl FROM business.group_members WHERE id=me;
 IF rl NOT IN ('admin','manager') THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 IF r.deleted_at IS NOT NULL THEN RETURN; END IF;
 UPDATE business.company_clients SET deleted_at=now(),version=version+1,updated_at=now() WHERE id=r.id;
END $$;

ALTER FUNCTION business.waves_company_client_remove(p_client_id uuid) OWNER TO postgres;

CREATE FUNCTION business.waves_company_client_set(p_group_id uuid, p_client_id uuid, p_data jsonb) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $_$
DECLARE me uuid; rl text; r business.company_clients%ROWTYPE; boss boolean;
 v_name text; v_phone text; v_need text; v_src text; v_val bigint; v_addr text; v_stage text; v_lost text; v_owner uuid; v_email text; v_comp text; v_cat text; v_prio text;
BEGIN
 me:=business.waves_company_actor(p_group_id);
 SELECT role::text INTO rl FROM business.group_members WHERE id=me;
 IF rl NOT IN ('admin','manager','member') THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 boss:=rl IN ('admin','manager');
 IF p_client_id IS NULL OR jsonb_typeof(p_data) IS DISTINCT FROM 'object'
  OR EXISTS(SELECT 1 FROM jsonb_object_keys(p_data) k WHERE k NOT IN ('name','phone','need','source','expectedValue','address','stage','lostReason','ownerMemberId','email','company','category','priority')) THEN RAISE EXCEPTION 'INVALID_DATA' USING ERRCODE='check_violation'; END IF;
 v_name:=btrim(coalesce(p_data->>'name','')); v_phone:=nullif(btrim(coalesce(p_data->>'phone','')),''); v_need:=nullif(btrim(coalesce(p_data->>'need','')),'');
 v_src:=coalesce(nullif(p_data->>'source',''),'other'); v_addr:=nullif(btrim(coalesce(p_data->>'address','')),'');
 v_stage:=coalesce(nullif(p_data->>'stage',''),'inquiry'); v_lost:=nullif(btrim(coalesce(p_data->>'lostReason','')),'');
 -- An absent key keeps what the client already has (older apps and stage changes do not send these).
 SELECT * INTO r FROM business.company_clients WHERE id=p_client_id;
 v_email:=CASE WHEN p_data ? 'email' THEN nullif(btrim(coalesce(p_data->>'email','')),'') ELSE r.email END;
 v_comp:=CASE WHEN p_data ? 'company' THEN nullif(btrim(coalesce(p_data->>'company','')),'') ELSE r.company_name END;
 v_cat:=CASE WHEN p_data ? 'category' THEN nullif(btrim(coalesce(p_data->>'category','')),'') ELSE r.category END;
 v_prio:=CASE WHEN p_data ? 'priority' THEN coalesce(nullif(p_data->>'priority',''),'normal') ELSE coalesce(r.priority,'normal') END;
 v_phone:=business.waves_company_phone(v_phone,r.phone);
 IF length(coalesce(v_email,''))>200 OR (v_email IS NOT NULL AND v_email !~ '^[^@\s]+@[^@\s]+$') OR length(coalesce(v_comp,''))>120 OR length(coalesce(v_cat,''))>60 OR v_prio NOT IN ('normal','urgent','high') THEN RAISE EXCEPTION 'INVALID_DATA' USING ERRCODE='check_violation'; END IF;
 IF coalesce(p_data->>'expectedValue','') !~ '^\d{0,16}$' THEN RAISE EXCEPTION 'INVALID_DATA: value' USING ERRCODE='check_violation'; END IF;
 v_val:=nullif(p_data->>'expectedValue','')::bigint;
 IF v_name='' OR length(v_name)>120 OR length(coalesce(v_need,''))>500 OR length(coalesce(v_addr,''))>300 OR length(coalesce(v_lost,''))>200
  OR v_src NOT IN ('walk_in','call','whatsapp','referral','other') OR v_stage NOT IN ('inquiry','quoted','client','lost') THEN RAISE EXCEPTION 'INVALID_DATA' USING ERRCODE='check_violation'; END IF;
 IF v_stage<>'lost' THEN v_lost:=NULL; END IF;
 BEGIN v_owner:=nullif(p_data->>'ownerMemberId','')::uuid; EXCEPTION WHEN invalid_text_representation THEN RAISE EXCEPTION 'INVALID_DATA: owner' USING ERRCODE='check_violation'; END;
 PERFORM 1 FROM business.groups WHERE id=p_group_id FOR UPDATE;
 SELECT * INTO r FROM business.company_clients WHERE id=p_client_id;
 IF FOUND THEN
  IF r.group_id<>p_group_id OR r.deleted_at IS NOT NULL OR NOT business.waves_company_client_visible(p_group_id,r.id) THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
  IF NOT boss AND (r.stage<>'inquiry' OR v_stage<>'inquiry' OR v_owner IS DISTINCT FROM r.owner_member_id) THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 ELSE
  IF NOT boss AND (v_stage<>'inquiry' OR v_owner IS DISTINCT FROM me) THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 END IF;
 IF v_owner IS NOT NULL AND NOT EXISTS(SELECT 1 FROM business.group_members WHERE id=v_owner AND group_id=p_group_id AND role::text IN ('admin','manager','member') AND left_at IS NULL AND removed_at IS NULL AND merged_into_member_id IS NULL) THEN RAISE EXCEPTION 'UNKNOWN_MEMBER' USING ERRCODE='insufficient_privilege'; END IF;
 IF r.id IS NOT NULL THEN
  -- A new follow-up person must also receive the history: re-stamp the notes so their next pull carries them.
  IF v_owner IS DISTINCT FROM r.owner_member_id THEN UPDATE business.company_client_notes SET updated_at=now() WHERE client_id=r.id; END IF;
  UPDATE business.company_clients SET name=v_name,phone=v_phone,need=v_need,source=v_src,expected_value=v_val,address=v_addr,email=v_email,company_name=v_comp,category=v_cat,priority=v_prio,stage=v_stage,lost_reason=v_lost,owner_member_id=v_owner,version=version+1,updated_at=now() WHERE id=r.id;
  RETURN r.id;
 END IF;
 INSERT INTO business.company_clients(id,group_id,name,phone,need,source,expected_value,address,email,company_name,category,priority,stage,lost_reason,owner_member_id,created_by) VALUES(p_client_id,p_group_id,v_name,v_phone,v_need,v_src,v_val,v_addr,v_email,v_comp,v_cat,v_prio,v_stage,v_lost,v_owner,me);
 RETURN p_client_id;
END $_$;

ALTER FUNCTION business.waves_company_client_set(p_group_id uuid, p_client_id uuid, p_data jsonb) OWNER TO postgres;

CREATE FUNCTION business.waves_company_client_visible(p_group_id uuid, p_client_id uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
 SELECT (SELECT EXISTS(SELECT 1 FROM business.company_clients c JOIN business.group_members me ON me.group_id=c.group_id JOIN business.groups g ON g.id=c.group_id
 WHERE c.id=p_client_id AND c.group_id=p_group_id AND g.type='company' AND g.deleted_at IS NULL
 AND me.profile_id=public.waves_current_profile_id() AND me.left_at IS NULL AND me.removed_at IS NULL AND me.merged_into_member_id IS NULL
 AND (me.role::text IN ('admin','manager') OR (me.role::text='member' AND (c.owner_member_id=me.id
  OR EXISTS(SELECT 1 FROM business.company_client_assignees a WHERE a.client_id=c.id AND a.member_id=me.id AND a.deleted_at IS NULL))))))
  AND business.waves_two_step_ok(p_group_id);
$$;

ALTER FUNCTION business.waves_company_client_visible(p_group_id uuid, p_client_id uuid) OWNER TO postgres;

CREATE FUNCTION business.waves_company_currency_guard() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
BEGIN
 IF NEW.default_currency IS DISTINCT FROM OLD.default_currency
    AND EXISTS (SELECT 1 FROM business.company_entries WHERE group_id = OLD.id) THEN
   RAISE EXCEPTION 'CURRENCY_LOCKED: a company ledger fixes the group currency'
     USING ERRCODE = 'check_violation';
 END IF;
 RETURN NEW;
END $$;

ALTER FUNCTION business.waves_company_currency_guard() OWNER TO postgres;

CREATE FUNCTION business.waves_company_daily_reminders(p_now timestamp with time zone DEFAULT now()) RETURNS integer
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
DECLARE g record; r record; b record; v_day date; v_sent integer := 0;
BEGIN
 FOR g IN SELECT x.id, x.default_currency, x.time_zone FROM business.groups x
           WHERE x.type = 'company' AND x.deleted_at IS NULL AND x.suspended_at IS NULL LOOP
  BEGIN
   -- Inside the guard: one company with a bad time zone must not stop the rest.
   IF extract(hour FROM p_now AT TIME ZONE g.time_zone) <> 9 THEN CONTINUE; END IF;
   v_day := (p_now AT TIME ZONE g.time_zone)::date;
   FOR r IN SELECT t.member_id, count(*) AS n FROM business.waves_company_vendor_reminder_rows(g.id, v_day) t GROUP BY t.member_id LOOP
    IF r.n > 5 THEN
     PERFORM business.waves_company_notify(g.id, ARRAY[r.member_id], NULL, 'company_vendor_bills_summary',
       r.n || ' vendor bills need attention', 'Due soon or overdue', jsonb_build_object('count', r.n::text),
       'company_vendor_bills_summary:' || g.id || ':' || v_day, 'waves://group/' || g.id::text);
     v_sent := v_sent + 1;
    ELSE
     FOR b IN SELECT * FROM business.waves_company_vendor_reminder_rows(g.id, v_day) t WHERE t.member_id = r.member_id LOOP
      PERFORM business.waves_company_notify(g.id, ARRAY[r.member_id], NULL, b.kind,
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

ALTER FUNCTION business.waves_company_daily_reminders(p_now timestamp with time zone) OWNER TO postgres;

CREATE FUNCTION business.waves_company_dates_set(p_group_id uuid, p_member_id uuid, p_birth_day integer, p_birth_month integer, p_joined_on date, p_show boolean) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
DECLARE v_me uuid; r business.company_member_dates; v_show boolean; v_joined date:=p_joined_on; v_added date;
BEGIN
 v_me:=business.waves_company_actor(p_group_id);
 IF p_member_id IS DISTINCT FROM v_me AND NOT (business.is_group_admin(p_group_id) OR business.waves_company_team(p_group_id,p_member_id)) THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 IF NOT EXISTS(SELECT 1 FROM business.group_members WHERE id=p_member_id AND group_id=p_group_id AND left_at IS NULL AND removed_at IS NULL AND merged_into_member_id IS NULL) THEN RAISE EXCEPTION 'UNKNOWN_MEMBER' USING ERRCODE='insufficient_privilege'; END IF;
 IF (p_birth_day IS NULL)<>(p_birth_month IS NULL) THEN RAISE EXCEPTION 'INVALID_DATA: birthday'; END IF;
 IF p_birth_day IS NOT NULL THEN
  IF p_birth_month NOT BETWEEN 1 AND 12 OR p_birth_day NOT BETWEEN 1 AND 31 THEN RAISE EXCEPTION 'INVALID_DATA: birthday'; END IF;
  BEGIN PERFORM make_date(2000,p_birth_month,p_birth_day); EXCEPTION WHEN OTHERS THEN RAISE EXCEPTION 'INVALID_DATA: birthday'; END; -- 2000 is a leap year: 29 Feb is allowed
 END IF;
 IF p_joined_on IS NOT NULL AND (p_joined_on>current_date+1 OR p_joined_on<DATE '1980-01-01') THEN RAISE EXCEPTION 'INVALID_DATA: joined'; END IF;
 -- Leave accrues from the joining date. A person editing their OWN date cannot reach back before the day they
 -- were added (that would grant themselves leave); the owner and their manager can set any date. Clamped, not refused.
 IF p_member_id=v_me AND NOT (business.is_group_admin(p_group_id) OR business.waves_company_team(p_group_id,p_member_id)) AND v_joined IS NOT NULL
  AND v_joined IS DISTINCT FROM (SELECT joined_on FROM business.company_member_dates WHERE group_id=p_group_id AND member_id=p_member_id AND deleted_at IS NULL) THEN -- an unchanged, owner-set date stays
  SELECT business.waves_company_day_at(p_group_id,created_at) INTO v_added FROM business.group_members WHERE id=p_member_id;
  v_joined:=greatest(v_joined,v_added);
 END IF;
 SELECT * INTO r FROM business.company_member_dates WHERE group_id=p_group_id AND member_id=p_member_id FOR UPDATE;
 v_show:=CASE WHEN p_member_id=v_me THEN coalesce(p_show,false) ELSE coalesce(r.show_birthday AND r.deleted_at IS NULL,false) END;
 IF p_birth_day IS NULL AND p_joined_on IS NULL THEN
  IF FOUND THEN UPDATE business.company_member_dates SET birth_day=NULL,birth_month=NULL,joined_on=NULL,show_birthday=v_show,deleted_at=now(),updated_at=now() WHERE id=r.id; END IF;
  RETURN;
 END IF;
 IF FOUND THEN
  UPDATE business.company_member_dates SET birth_day=p_birth_day,birth_month=p_birth_month,joined_on=v_joined,show_birthday=v_show,deleted_at=NULL,updated_at=now() WHERE id=r.id;
 ELSE
  INSERT INTO business.company_member_dates(group_id,member_id,birth_day,birth_month,joined_on,show_birthday) VALUES(p_group_id,p_member_id,p_birth_day,p_birth_month,v_joined,v_show);
 END IF;
END $$;

ALTER FUNCTION business.waves_company_dates_set(p_group_id uuid, p_member_id uuid, p_birth_day integer, p_birth_month integer, p_joined_on date, p_show boolean) OWNER TO postgres;

CREATE FUNCTION business.waves_company_dates_visible(p_group_id uuid, p_member_id uuid, p_show boolean) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
 SELECT business.waves_company_detail(p_group_id,p_member_id)
 OR (p_show AND business.waves_company_member_ok(p_group_id) AND EXISTS(SELECT 1 FROM business.group_members t
  WHERE t.id=p_member_id AND t.group_id=p_group_id AND t.left_at IS NULL AND t.removed_at IS NULL AND t.merged_into_member_id IS NULL));
$$;

ALTER FUNCTION business.waves_company_dates_visible(p_group_id uuid, p_member_id uuid, p_show boolean) OWNER TO postgres;

CREATE FUNCTION business.waves_company_default_distance_unit() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
BEGIN
 IF NEW.type::text='company' AND NEW.distance_unit='km' AND upper(coalesce(NEW.country_code,'')) IN ('US','GB') THEN NEW.distance_unit:='mi'; END IF;
 RETURN NEW;
END $$;

ALTER FUNCTION business.waves_company_default_distance_unit() OWNER TO postgres;

CREATE FUNCTION business.waves_company_department_set(p_group_id uuid, p_member_id uuid, p_department_id uuid) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
BEGIN
 PERFORM business.waves_company_actor(p_group_id);
 IF NOT business.is_group_admin(p_group_id) AND NOT business.waves_company_team(p_group_id,p_member_id) THEN RAISE EXCEPTION 'ADMIN_ONLY' USING ERRCODE='insufficient_privilege'; END IF;
 IF p_department_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM business.groups g,jsonb_array_elements(g.company_departments) e WHERE g.id=p_group_id AND (e->>'id')::uuid=p_department_id) THEN
  RAISE EXCEPTION 'INVALID_DATA: department' USING ERRCODE='check_violation'; END IF;
 UPDATE business.group_members SET department_id=p_department_id,updated_at=now() WHERE id=p_member_id AND group_id=p_group_id AND left_at IS NULL AND removed_at IS NULL;
 IF NOT FOUND THEN RAISE EXCEPTION 'UNKNOWN_MEMBER' USING ERRCODE='insufficient_privilege'; END IF;
END $$;

ALTER FUNCTION business.waves_company_department_set(p_group_id uuid, p_member_id uuid, p_department_id uuid) OWNER TO postgres;

CREATE FUNCTION business.waves_company_departments_guard() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
BEGIN
 IF current_user IN ('anon','authenticated') AND
  ((TG_OP='INSERT' AND NEW.company_departments<>'[]'::jsonb) OR (TG_OP='UPDATE' AND NEW.company_departments IS DISTINCT FROM OLD.company_departments)) THEN
  RAISE EXCEPTION 'FORBIDDEN_COLUMN: use company department RPCs' USING ERRCODE='insufficient_privilege';
 END IF;
 RETURN NEW;
END $$;

ALTER FUNCTION business.waves_company_departments_guard() OWNER TO postgres;

CREATE FUNCTION business.waves_company_departments_set(p_group_id uuid, p_departments jsonb) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
BEGIN
 PERFORM business.waves_company_actor(p_group_id);
 IF NOT business.is_group_admin(p_group_id) THEN RAISE EXCEPTION 'ADMIN_ONLY' USING ERRCODE='insufficient_privilege'; END IF;
 IF NOT business.waves_company_departments_valid(p_departments) THEN RAISE EXCEPTION 'INVALID_DATA: departments' USING ERRCODE='check_violation'; END IF;
 UPDATE business.groups SET company_departments=p_departments,updated_at=now() WHERE id=p_group_id AND deleted_at IS NULL;
 IF NOT FOUND THEN RAISE EXCEPTION 'GROUP_DELETED' USING ERRCODE='check_violation'; END IF;
 UPDATE business.group_members SET department_id=NULL,updated_at=now() WHERE group_id=p_group_id AND department_id IS NOT NULL
  AND NOT EXISTS(SELECT 1 FROM jsonb_array_elements(p_departments) e WHERE (e->>'id')::uuid=group_members.department_id);
END $$;

ALTER FUNCTION business.waves_company_departments_set(p_group_id uuid, p_departments jsonb) OWNER TO postgres;

CREATE FUNCTION business.waves_company_detail(p_group_id uuid, p_member_id uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
 SELECT (SELECT EXISTS(SELECT 1 FROM business.groups g JOIN business.group_members me ON me.group_id=g.id
 JOIN business.group_members target ON target.group_id=g.id AND target.id=p_member_id
 WHERE g.id=p_group_id AND g.type='company' AND g.deleted_at IS NULL
 AND me.profile_id=public.waves_current_profile_id() AND me.left_at IS NULL AND me.removed_at IS NULL AND me.merged_into_member_id IS NULL
 AND (me.role::text='admin' OR me.id=target.id OR (me.role::text='manager' AND target.role::text='member' AND target.manager_id=me.id))))
  AND business.waves_two_step_ok(p_group_id);
$$;

ALTER FUNCTION business.waves_company_detail(p_group_id uuid, p_member_id uuid) OWNER TO postgres;

CREATE FUNCTION business.waves_company_details_set(p_group_id uuid, p_data jsonb) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
DECLARE me uuid; d jsonb; nm text; old business.company_details_secure%ROWTYPE; chg boolean;
BEGIN
 me:=business.waves_company_actor(p_group_id);
 IF business.waves_company_card_role(p_group_id) IS DISTINCT FROM 'admin' THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 IF business.waves_company_is_blocked(p_group_id) THEN RAISE EXCEPTION 'COMPANY_BLOCKED' USING ERRCODE='insufficient_privilege'; END IF;
 d:=business.waves_company_card_clean(p_data);
 nm:=business.waves_company_card_name(me);
 PERFORM 1 FROM business.groups WHERE id=p_group_id FOR UPDATE;
 SELECT * INTO old FROM business.company_details_secure WHERE group_id=p_group_id;
 chg:=(old.bank_name,old.bank_account,old.ifsc,old.upi) IS DISTINCT FROM (d->>'bankName',d->>'bankAccount',d->>'ifsc',d->>'upi');
 d:=d||jsonb_build_object('phone',business.waves_company_phone(d->>'phone',(SELECT phone FROM business.company_details WHERE group_id=p_group_id)));
 INSERT INTO business.company_details(group_id,address,phone,email,gstin,note,updated_by,updated_by_name)
 VALUES(p_group_id,d->>'address',d->>'phone',d->>'email',d->>'gstin',d->>'note',me,nm)
 ON CONFLICT(group_id) DO UPDATE SET address=excluded.address,phone=excluded.phone,email=excluded.email,gstin=excluded.gstin,note=excluded.note,
  updated_by=me,updated_by_name=nm,updated_at=now(),deleted_at=NULL;
 INSERT INTO business.company_details_secure(group_id,bank_name,bank_account,ifsc,upi,pan,bank_changed_at,bank_changed_by)
 VALUES(p_group_id,d->>'bankName',d->>'bankAccount',d->>'ifsc',d->>'upi',d->>'pan',CASE WHEN chg THEN now() END,CASE WHEN chg THEN me END)
 ON CONFLICT(group_id) DO UPDATE SET bank_name=excluded.bank_name,bank_account=excluded.bank_account,ifsc=excluded.ifsc,upi=excluded.upi,pan=excluded.pan,
  bank_changed_at=CASE WHEN chg THEN now() ELSE company_details_secure.bank_changed_at END,
  bank_changed_by=CASE WHEN chg THEN me ELSE company_details_secure.bank_changed_by END,updated_at=now(),deleted_at=NULL;
END $$;

ALTER FUNCTION business.waves_company_details_set(p_group_id uuid, p_data jsonb) OWNER TO postgres;

CREATE FUNCTION business.waves_company_distance_unit_set(p_group_id uuid, p_unit text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
BEGIN
 PERFORM business.waves_company_actor(p_group_id);
 IF NOT business.is_group_admin(p_group_id) THEN RAISE EXCEPTION 'ADMIN_ONLY' USING ERRCODE='insufficient_privilege'; END IF;
 IF p_unit IS NULL OR p_unit NOT IN ('km','mi') THEN RAISE EXCEPTION 'INVALID_UNIT: use km or mi' USING ERRCODE='check_violation'; END IF;
 IF NOT EXISTS(SELECT 1 FROM business.groups WHERE id=p_group_id AND deleted_at IS NULL) THEN RAISE EXCEPTION 'GROUP_DELETED' USING ERRCODE='check_violation'; END IF;
 UPDATE business.groups SET distance_unit=p_unit,updated_at=now() WHERE id=p_group_id;
END $$;

ALTER FUNCTION business.waves_company_distance_unit_set(p_group_id uuid, p_unit text) OWNER TO postgres;

CREATE FUNCTION business.waves_company_doc_convert(p_doc_id uuid, p_bill_id uuid, p_local_day date DEFAULT NULL::date) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
DECLARE r business.company_documents%ROWTYPE; v_me uuid; v_n integer;
BEGIN
 SELECT * INTO r FROM business.company_documents WHERE id = p_doc_id;
 IF NOT FOUND OR r.deleted_at IS NOT NULL THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE = 'insufficient_privilege'; END IF;
 v_me := business.waves_company_actor(r.group_id);
 IF NOT business.waves_company_paid_visible(r.group_id, r.created_by) OR p_bill_id IS NULL THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE = 'insufficient_privilege'; END IF;
 PERFORM 1 FROM business.groups WHERE id = r.group_id FOR UPDATE;
 SELECT * INTO r FROM business.company_documents WHERE id = p_doc_id FOR UPDATE;
 IF r.doc_type <> 'estimate' THEN RAISE EXCEPTION 'INVALID_DATA'; END IF;
 IF r.converted_to = p_bill_id THEN RETURN p_bill_id; END IF;
 IF r.converted_to IS NOT NULL THEN RAISE EXCEPTION 'ALREADY_CONVERTED'; END IF;
 IF EXISTS(SELECT 1 FROM business.company_documents WHERE id = p_bill_id) THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE = 'insufficient_privilege'; END IF;
 SELECT coalesce(max(number), 0) + 1 INTO v_n FROM business.company_documents WHERE group_id = r.group_id AND doc_type = 'bill';
 INSERT INTO business.company_documents(id, group_id, doc_type, number, customer_name, customer_phone, doc_date, items, discount_minor, total_minor, currency, notes, status, converted_from, created_by, updated_by, client_id, inquiry_id, tax_label, tax_bp, tax_minor)
 VALUES(p_bill_id, r.group_id, 'bill', v_n, r.customer_name, r.customer_phone, business.waves_company_day(coalesce(p_local_day,business.waves_company_day_at(r.group_id,now()))), r.items, r.discount_minor, r.total_minor, r.currency, r.notes, 'unpaid', r.id, v_me, v_me, r.client_id, r.inquiry_id, r.tax_label, r.tax_bp, r.tax_minor);
 UPDATE business.company_documents SET converted_to = p_bill_id, status = CASE WHEN status IN ('draft','sent') THEN 'accepted' ELSE status END,
  version = version + 1, updated_by = v_me, updated_at = now() WHERE id = p_doc_id;
 RETURN p_bill_id;
END $$;

ALTER FUNCTION business.waves_company_doc_convert(p_doc_id uuid, p_bill_id uuid, p_local_day date) OWNER TO postgres;

CREATE FUNCTION business.waves_company_doc_items(p_items jsonb) RETURNS jsonb
    LANGUAGE plpgsql IMMUTABLE
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $_$
DECLARE it jsonb; out jsonb := '[]'; sub numeric := 0; q numeric; r numeric; a numeric; d text;
BEGIN
 IF jsonb_typeof(p_items) IS DISTINCT FROM 'array' OR jsonb_array_length(p_items) NOT BETWEEN 1 AND 50 THEN RAISE EXCEPTION 'INVALID_DATA: items'; END IF;
 FOR it IN SELECT * FROM jsonb_array_elements(p_items) LOOP
  IF jsonb_typeof(it) IS DISTINCT FROM 'object' OR EXISTS(SELECT 1 FROM jsonb_object_keys(it) k WHERE k NOT IN ('description','qtyMilli','rateMinor','amountMinor')) THEN RAISE EXCEPTION 'INVALID_DATA: item'; END IF;
  d := btrim(coalesce(it->>'description',''));
  IF d = '' OR length(d) > 200 OR coalesce(it->>'qtyMilli','') !~ '^\d{1,9}$' OR coalesce(it->>'rateMinor','') !~ '^\d{1,13}$' THEN RAISE EXCEPTION 'INVALID_DATA: item'; END IF;
  q := (it->>'qtyMilli')::numeric; r := (it->>'rateMinor')::numeric;
  IF q <= 0 THEN RAISE EXCEPTION 'INVALID_DATA: qty'; END IF;
  a := div(q * r + 500, 1000);
  sub := sub + a;
  IF sub > 9000000000000000 THEN RAISE EXCEPTION 'INVALID_DATA: too large'; END IF;
  out := out || jsonb_build_array(jsonb_build_object('description', d, 'qtyMilli', q::bigint, 'rateMinor', r::bigint, 'amountMinor', a::bigint));
 END LOOP;
 RETURN jsonb_build_object('items', out, 'subtotal', sub::bigint);
END $_$;

ALTER FUNCTION business.waves_company_doc_items(p_items jsonb) OWNER TO postgres;

CREATE FUNCTION business.waves_company_doc_payment(p_doc_id uuid, p_payment_id uuid, p_amount bigint, p_paid_on date) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
DECLARE r business.company_documents%ROWTYPE; v_me uuid; v_paid bigint;
BEGIN
 SELECT * INTO r FROM business.company_documents WHERE id = p_doc_id FOR UPDATE;
 IF NOT FOUND OR r.deleted_at IS NOT NULL THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE = 'insufficient_privilege'; END IF;
 v_me := business.waves_company_actor(r.group_id);
 IF NOT business.waves_company_paid_visible(r.group_id, r.created_by) THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE = 'insufficient_privilege'; END IF;
 IF r.doc_type <> 'bill' OR p_payment_id IS NULL OR p_amount IS NULL OR p_amount <= 0 OR p_paid_on IS NULL THEN RAISE EXCEPTION 'INVALID_DATA'; END IF;
 IF EXISTS(SELECT 1 FROM jsonb_array_elements(r.payments||coalesce(r.voided_payments,'[]'::jsonb)) p WHERE p->>'id' = p_payment_id::text) THEN RETURN; END IF;
 v_paid := r.paid_minor + p_amount;
 IF v_paid > r.total_minor THEN RAISE EXCEPTION 'OVERPAID'; END IF;
 UPDATE business.company_documents SET payments = payments || jsonb_build_array(jsonb_build_object('id', p_payment_id, 'amountMinor', p_amount, 'paidOn', p_paid_on)),
  paid_minor = v_paid, status = CASE WHEN v_paid < total_minor THEN 'part_paid' ELSE 'paid' END,
  version = version + 1, updated_by = v_me, updated_at = now() WHERE id = p_doc_id;
END $$;

ALTER FUNCTION business.waves_company_doc_payment(p_doc_id uuid, p_payment_id uuid, p_amount bigint, p_paid_on date) OWNER TO postgres;

CREATE FUNCTION business.waves_company_doc_payment_void(p_doc_id uuid, p_payment_id uuid, p_reason text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
DECLARE r business.company_documents%ROWTYPE; actor uuid; v_reason text:=btrim(coalesce(p_reason,'')); pay jsonb; v_paid bigint;
BEGIN
 SELECT * INTO r FROM business.company_documents WHERE id=p_doc_id FOR UPDATE;
 IF NOT FOUND OR r.deleted_at IS NOT NULL THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 actor:=business.waves_company_actor(r.group_id);
 IF public.waves_agent_client_id() IS NOT NULL OR NOT business.waves_company_paid_visible(r.group_id,r.created_by)
  OR NOT business.is_group_admin(r.group_id) THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 IF r.doc_type<>'bill' OR p_payment_id IS NULL THEN RAISE EXCEPTION 'INVALID_DATA'; END IF;
 IF EXISTS(SELECT 1 FROM jsonb_array_elements(coalesce(r.voided_payments,'[]')) p WHERE p->>'id'=p_payment_id::text) THEN RETURN; END IF;
 SELECT p INTO pay FROM jsonb_array_elements(r.payments) p WHERE p->>'id'=p_payment_id::text;
 IF pay IS NULL THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 IF length(v_reason)<1 THEN RAISE EXCEPTION 'REASON_REQUIRED' USING ERRCODE='check_violation'; END IF;
 IF length(v_reason)>500 THEN RAISE EXCEPTION 'INVALID_DATA' USING ERRCODE='check_violation'; END IF;
 v_paid:=r.paid_minor-(pay->>'amountMinor')::bigint;
 UPDATE business.company_documents SET
  payments=coalesce((SELECT jsonb_agg(p) FROM jsonb_array_elements(r.payments) p WHERE p->>'id'<>p_payment_id::text),'[]'::jsonb),
  voided_payments=coalesce(r.voided_payments,'[]'::jsonb)||jsonb_build_array(pay||jsonb_build_object('voidedAt',now(),'voidedBy',actor,'reason',v_reason)),
  paid_minor=v_paid,status=CASE WHEN v_paid=0 THEN 'unpaid' WHEN v_paid<total_minor THEN 'part_paid' ELSE 'paid' END,
  version=version+1,updated_by=actor,updated_at=now() WHERE id=p_doc_id;
END $$;

ALTER FUNCTION business.waves_company_doc_payment_void(p_doc_id uuid, p_payment_id uuid, p_reason text) OWNER TO postgres;

CREATE FUNCTION business.waves_company_doc_save(p_group_id uuid, p_doc_id uuid, p_data jsonb) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $_$
DECLARE v_me uuid; v_role text; r business.company_documents%ROWTYPE; it jsonb; v_type text; v_disc bigint; v_total bigint;
 v_client uuid; v_date text; v_name text; v_phone text; v_notes text; v_cur character(3); v_n integer; v_status text;
 v_inq uuid; v_eff_client uuid; v_eff_inq uuid; v_due date; v_eff_due date;
 v_tax_label text; v_tax_bp integer; v_tax bigint;
BEGIN
 v_me := business.waves_company_actor(p_group_id);
 SELECT role::text INTO v_role FROM business.group_members WHERE id = v_me;
 IF v_role NOT IN ('admin','manager') THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE = 'insufficient_privilege'; END IF;
 IF p_doc_id IS NULL OR jsonb_typeof(p_data) IS DISTINCT FROM 'object' OR EXISTS(SELECT 1 FROM jsonb_object_keys(p_data) k
  WHERE k NOT IN ('docType','customerName','customerPhone','docDate','items','discountMinor','notes','clientId','inquiryId','dueOn','tax')) THEN RAISE EXCEPTION 'INVALID_DATA'; END IF;
 v_type := p_data->>'docType'; v_name := btrim(coalesce(p_data->>'customerName','')); v_phone := nullif(btrim(coalesce(p_data->>'customerPhone','')),'');
 v_notes := nullif(btrim(coalesce(p_data->>'notes','')),''); v_date := p_data->>'docDate';
 IF v_type NOT IN ('estimate','bill') OR v_name = '' OR length(v_name) > 120 OR length(coalesce(v_notes,'')) > 1000
  OR coalesce(v_date,'') !~ '^\d{4}-\d{2}-\d{2}$' OR coalesce(p_data->>'discountMinor','0') !~ '^\d{1,16}$' THEN RAISE EXCEPTION 'INVALID_DATA'; END IF;
 v_disc := coalesce(p_data->>'discountMinor','0')::bigint;
 BEGIN v_client := nullif(p_data->>'clientId','')::uuid; EXCEPTION WHEN invalid_text_representation THEN RAISE EXCEPTION 'INVALID_DATA: client'; END;
 -- dueOn: bills only. Absent keeps the saved date (old apps never send it); null clears it.
 BEGIN v_due := nullif(p_data->>'dueOn','')::date; EXCEPTION WHEN OTHERS THEN RAISE EXCEPTION 'INVALID_DATA: due'; END;
 IF v_due IS NOT NULL AND (v_type <> 'bill' OR v_due < v_date::date) THEN RAISE EXCEPTION 'INVALID_DATA: due'; END IF;
 BEGIN v_inq := nullif(p_data->>'inquiryId','')::uuid; EXCEPTION WHEN invalid_text_representation THEN RAISE EXCEPTION 'INVALID_DATA: inquiry'; END;
 IF v_client IS NOT NULL AND NOT EXISTS(SELECT 1 FROM business.company_clients WHERE id = v_client AND group_id = p_group_id AND deleted_at IS NULL AND business.waves_company_client_visible(p_group_id, id)) THEN RAISE EXCEPTION 'INVALID_DATA: client'; END IF;
 it := business.waves_company_doc_items(p_data->'items');
 IF v_disc >= (it->>'subtotal')::bigint THEN RAISE EXCEPTION 'INVALID_DATA: discount'; END IF;
 -- tax: {label, bp}. Absent keeps the saved tax (old apps never send it); null clears it.
 IF p_data ? 'tax' AND jsonb_typeof(p_data->'tax') <> 'null' THEN
  IF jsonb_typeof(p_data->'tax') <> 'object' OR EXISTS(SELECT 1 FROM jsonb_object_keys(p_data->'tax') k WHERE k NOT IN ('label','bp')) THEN RAISE EXCEPTION 'INVALID_DATA: tax'; END IF;
  v_tax_label := btrim(coalesce(p_data->'tax'->>'label',''));
  IF v_tax_label = '' OR length(v_tax_label) > 24 OR coalesce(p_data->'tax'->>'bp','') !~ '^\d{1,5}$' THEN RAISE EXCEPTION 'INVALID_DATA: tax'; END IF;
  v_tax_bp := (p_data->'tax'->>'bp')::integer;
  IF v_tax_bp NOT BETWEEN 1 AND 10000 THEN RAISE EXCEPTION 'INVALID_DATA: tax'; END IF;
 END IF;
 PERFORM 1 FROM business.groups WHERE id = p_group_id FOR UPDATE;
 SELECT * INTO r FROM business.company_documents WHERE id = p_doc_id;
 v_phone := business.waves_company_phone(v_phone, r.customer_phone);
 IF r.id IS NOT NULL AND NOT (p_data ? 'tax') THEN v_tax_label := r.tax_label; v_tax_bp := r.tax_bp; END IF;
 v_tax := business.waves_company_doc_tax((it->>'subtotal')::bigint - v_disc, v_tax_bp);
 v_total := (it->>'subtotal')::bigint - v_disc + v_tax;
 IF v_total > 9000000000000000 THEN RAISE EXCEPTION 'INVALID_DATA: too large'; END IF;
 IF r.id IS NOT NULL THEN
  IF r.group_id <> p_group_id OR r.deleted_at IS NOT NULL OR NOT business.waves_company_paid_visible(r.group_id, r.created_by) THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE = 'insufficient_privilege'; END IF;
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
  IF v_eff_inq IS NOT NULL AND NOT EXISTS(SELECT 1 FROM business.company_inquiries WHERE id = v_eff_inq AND group_id = p_group_id AND deleted_at IS NULL AND client_id IS NOT DISTINCT FROM v_eff_client) THEN
   IF p_data ? 'inquiryId' THEN RAISE EXCEPTION 'INVALID_DATA: inquiry'; END IF;
   v_eff_inq := NULL;
  END IF;
  UPDATE business.company_documents SET customer_name = v_name, customer_phone = v_phone, doc_date = v_date::date, items = it->'items',
   discount_minor = v_disc, tax_label = v_tax_label, tax_bp = v_tax_bp, tax_minor = v_tax, total_minor = v_total, notes = v_notes, status = v_status, client_id = v_eff_client, inquiry_id = v_eff_inq, due_on = v_eff_due, version = version + 1, updated_by = v_me, updated_at = now() WHERE id = p_doc_id;
  RETURN p_doc_id;
 END IF;
 IF v_inq IS NOT NULL AND NOT EXISTS(SELECT 1 FROM business.company_inquiries WHERE id = v_inq AND group_id = p_group_id AND deleted_at IS NULL AND client_id IS NOT DISTINCT FROM v_client) THEN RAISE EXCEPTION 'INVALID_DATA: inquiry'; END IF;
 SELECT default_currency INTO v_cur FROM business.groups WHERE id = p_group_id;
 SELECT coalesce(max(number), 0) + 1 INTO v_n FROM business.company_documents WHERE group_id = p_group_id AND doc_type = v_type;
 INSERT INTO business.company_documents(id, group_id, doc_type, number, customer_name, customer_phone, doc_date, items, discount_minor, total_minor, currency, notes, status, created_by, updated_by, client_id, inquiry_id, due_on, tax_label, tax_bp, tax_minor)
 VALUES(p_doc_id, p_group_id, v_type, v_n, v_name, v_phone, v_date::date, it->'items', v_disc, v_total, v_cur, v_notes, CASE WHEN v_type = 'estimate' THEN 'draft' ELSE 'unpaid' END, v_me, v_me, v_client, v_inq, v_due, v_tax_label, v_tax_bp, v_tax);
 RETURN p_doc_id;
END $_$;

ALTER FUNCTION business.waves_company_doc_save(p_group_id uuid, p_doc_id uuid, p_data jsonb) OWNER TO postgres;

CREATE FUNCTION business.waves_company_doc_status(p_doc_id uuid, p_status text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
DECLARE r business.company_documents%ROWTYPE; v_me uuid;
BEGIN
 SELECT * INTO r FROM business.company_documents WHERE id = p_doc_id FOR UPDATE;
 IF NOT FOUND OR r.deleted_at IS NOT NULL THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE = 'insufficient_privilege'; END IF;
 v_me := business.waves_company_actor(r.group_id);
 IF NOT business.waves_company_paid_visible(r.group_id, r.created_by) THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE = 'insufficient_privilege'; END IF;
 IF r.doc_type <> 'estimate' OR p_status NOT IN ('draft','sent','accepted','declined') THEN RAISE EXCEPTION 'INVALID_DATA'; END IF;
 UPDATE business.company_documents SET status = p_status, version = version + 1, updated_by = v_me, updated_at = now() WHERE id = p_doc_id;
END $$;

ALTER FUNCTION business.waves_company_doc_status(p_doc_id uuid, p_status text) OWNER TO postgres;

CREATE FUNCTION business.waves_company_doc_tax(p_net bigint, p_bp integer) RETURNS bigint
    LANGUAGE sql IMMUTABLE
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
 SELECT CASE WHEN p_bp IS NULL THEN 0 ELSE div(p_net::numeric * p_bp + 5000, 10000)::bigint END
$$;

ALTER FUNCTION business.waves_company_doc_tax(p_net bigint, p_bp integer) OWNER TO postgres;

CREATE FUNCTION business.waves_company_doc_void(p_doc_id uuid) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
DECLARE r business.company_documents%ROWTYPE; v_me uuid;
BEGIN
 SELECT * INTO r FROM business.company_documents WHERE id = p_doc_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE = 'insufficient_privilege'; END IF;
 v_me := business.waves_company_actor(r.group_id);
 IF NOT business.waves_company_paid_visible(r.group_id, r.created_by) THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE = 'insufficient_privilege'; END IF;
 IF r.deleted_at IS NOT NULL THEN RETURN; END IF;
 IF r.paid_minor > 0 THEN RAISE EXCEPTION 'HAS_PAYMENTS'; END IF;
 UPDATE business.company_documents SET deleted_at = now(), version = version + 1, updated_by = v_me, updated_at = now() WHERE id = p_doc_id;
END $$;

ALTER FUNCTION business.waves_company_doc_void(p_doc_id uuid) OWNER TO postgres;

CREATE FUNCTION business.waves_company_employee_id_set(p_group_id uuid, p_member_id uuid, p_employee_id text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
DECLARE v text:=nullif(btrim(coalesce(p_employee_id,'')),'');
BEGIN
 PERFORM business.waves_company_actor(p_group_id);
 IF NOT business.is_group_admin(p_group_id) AND NOT business.waves_company_team(p_group_id,p_member_id) THEN RAISE EXCEPTION 'ADMIN_ONLY' USING ERRCODE='insufficient_privilege'; END IF;
 IF v IS NOT NULL AND length(v)>32 THEN RAISE EXCEPTION 'INVALID_DATA: employee id too long'; END IF;
 BEGIN
  UPDATE business.group_members SET employee_id=v,updated_at=now() WHERE id=p_member_id AND group_id=p_group_id AND left_at IS NULL AND removed_at IS NULL;
 EXCEPTION WHEN unique_violation THEN
  -- A race (two phones, one ID): a deterministic refusal the sync worker rejects, not a retry loop.
  RAISE EXCEPTION 'DUPLICATE_EMPLOYEE_ID' USING ERRCODE='check_violation';
 END;
 IF NOT FOUND THEN RAISE EXCEPTION 'UNKNOWN_MEMBER' USING ERRCODE='insufficient_privilege'; END IF;
END $$;

ALTER FUNCTION business.waves_company_employee_id_set(p_group_id uuid, p_member_id uuid, p_employee_id text) OWNER TO postgres;

CREATE FUNCTION business.waves_company_employee_id_taken(p_group_id uuid, p_employee_id text, p_except_member uuid) RETURNS boolean
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM business.group_members WHERE id=business.waves_company_actor(p_group_id) AND role::text IN ('admin','manager')) THEN RAISE EXCEPTION 'ADMIN_ONLY' USING ERRCODE='insufficient_privilege'; END IF;
 RETURN EXISTS(SELECT 1 FROM business.group_members WHERE group_id=p_group_id AND lower(employee_id)=lower(btrim(p_employee_id))
  AND left_at IS NULL AND removed_at IS NULL AND merged_into_member_id IS NULL AND id IS DISTINCT FROM p_except_member);
END $$;

ALTER FUNCTION business.waves_company_employee_id_taken(p_group_id uuid, p_employee_id text, p_except_member uuid) OWNER TO postgres;

CREATE FUNCTION business.waves_company_employment_guard() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
BEGIN
 IF current_user IN ('anon','authenticated') AND (NEW.employment_ended_on IS DISTINCT FROM OLD.employment_ended_on OR NEW.employment_note IS DISTINCT FROM OLD.employment_note OR NEW.employment_reason IS DISTINCT FROM OLD.employment_reason) THEN
  RAISE EXCEPTION 'FORBIDDEN_COLUMN: use the employment RPC' USING ERRCODE='insufficient_privilege'; END IF;
 IF OLD.employment_ended_on IS NOT NULL AND NEW.employment_ended_on IS NOT NULL AND (NEW.left_at IS NULL OR NEW.removed_at IS NULL) THEN
  RAISE EXCEPTION 'NOT_EMPLOYED: mark them as employed first' USING ERRCODE='check_violation'; END IF;
 RETURN NEW;
END $$;

ALTER FUNCTION business.waves_company_employment_guard() OWNER TO postgres;

CREATE FUNCTION business.waves_company_employment_set(p_group_id uuid, p_member_id uuid, p_employed boolean, p_ended_on date DEFAULT NULL::date, p_note text DEFAULT NULL::text, p_clear_employee_id boolean DEFAULT false, p_new_employee_id text DEFAULT NULL::text, p_reason text DEFAULT NULL::text, p_local_day date DEFAULT NULL::date) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
DECLARE me uuid; t business.group_members%ROWTYPE; v_note text:=nullif(btrim(coalesce(p_note,'')),''); v_day date; v_reason text:=nullif(btrim(coalesce(p_reason,'')),'');
BEGIN
 me:=business.waves_company_actor(p_group_id);
 IF p_employed IS NULL THEN RAISE EXCEPTION 'INVALID_DATA'; END IF;
 IF v_reason IS NOT NULL AND v_reason NOT IN ('resigned','job_over','removed','absconded','deceased','other') THEN RAISE EXCEPTION 'INVALID_DATA' USING ERRCODE='check_violation'; END IF;
 PERFORM 1 FROM business.groups WHERE id=p_group_id FOR UPDATE;
 SELECT * INTO t FROM business.group_members WHERE id=p_member_id AND group_id=p_group_id AND merged_into_member_id IS NULL FOR UPDATE;
 IF NOT FOUND OR t.role::text NOT IN ('member','manager') THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 IF t.id=me THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 IF NOT coalesce(business.is_group_admin(p_group_id) OR (t.role::text='member' AND t.manager_id=me AND EXISTS(SELECT 1 FROM business.group_members WHERE id=me AND role::text='manager')),false) THEN
  RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 IF p_employed THEN
  IF t.left_at IS NULL AND t.removed_at IS NULL THEN RETURN; END IF;
  UPDATE business.group_members SET left_at=NULL,removed_at=NULL,removed_by=NULL,employment_ended_on=NULL,employment_note=NULL,employment_reason=NULL,updated_at=now(),
   employee_id=CASE WHEN p_clear_employee_id THEN NULL WHEN p_new_employee_id IS NOT NULL THEN btrim(p_new_employee_id) ELSE employee_id END,
   manager_id=CASE WHEN manager_id IS NOT NULL AND business.waves_company_manager_ok(p_group_id,manager_id) THEN manager_id END
   WHERE id=t.id;
  RETURN;
 END IF;
 IF t.left_at IS NOT NULL OR t.removed_at IS NOT NULL THEN RETURN; END IF;
 v_day:=coalesce(p_ended_on,business.waves_company_day(coalesce(p_local_day,business.waves_company_day_at(p_group_id,now()))));
 IF v_day>current_date+1 OR v_day<current_date-3650 OR length(coalesce(v_note,''))>200 THEN RAISE EXCEPTION 'INVALID_DATA' USING ERRCODE='check_violation'; END IF;
 IF t.role::text='manager' THEN
  IF (business.waves_company_pool_balance(p_group_id,t.id)->>'balance')::numeric<>0 THEN RAISE EXCEPTION 'MANAGER_HAS_POOL'; END IF;
  UPDATE business.group_members SET manager_id=NULL,updated_at=now() WHERE group_id=p_group_id AND manager_id=t.id;
  UPDATE business.invites SET revoked_at=now() WHERE group_id=p_group_id AND company_manager_id=t.id AND revoked_at IS NULL;
 END IF;
 UPDATE business.group_members SET left_at=now(),removed_at=now(),removed_by=public.waves_current_profile_id(),employment_ended_on=v_day,employment_note=v_note,employment_reason=v_reason,updated_at=now() WHERE id=t.id;
 -- Nothing stays open for someone who has left: a pending leave request is declined and they stop being a task helper.
 UPDATE business.company_leave SET status='rejected',decided_by=me,decision_note='Employment ended',updated_at=now() WHERE group_id=p_group_id AND member_id=t.id AND status='pending' AND deleted_at IS NULL;
 UPDATE business.company_work_tasks SET helper_ids=array_remove(helper_ids,t.id),updated_at=now() WHERE group_id=p_group_id AND t.id=ANY(helper_ids);
EXCEPTION WHEN unique_violation THEN RAISE EXCEPTION 'EMPLOYEE_ID_TAKEN' USING ERRCODE='check_violation';
END $$;

ALTER FUNCTION business.waves_company_employment_set(p_group_id uuid, p_member_id uuid, p_employed boolean, p_ended_on date, p_note text, p_clear_employee_id boolean, p_new_employee_id text, p_reason text, p_local_day date) OWNER TO postgres;

CREATE FUNCTION business.waves_company_employment_type_set(p_group_id uuid, p_member_id uuid, p_type text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
BEGIN
 PERFORM business.waves_company_actor(p_group_id);
 IF NOT business.is_group_admin(p_group_id) AND NOT business.waves_company_team(p_group_id,p_member_id) THEN RAISE EXCEPTION 'ADMIN_ONLY' USING ERRCODE='insufficient_privilege'; END IF;
 IF p_type IS NOT NULL AND p_type NOT IN ('full_time','part_time','contractor') THEN RAISE EXCEPTION 'INVALID_DATA: employment type' USING ERRCODE='check_violation'; END IF;
 UPDATE business.group_members SET employment_type=p_type,updated_at=now() WHERE id=p_member_id AND group_id=p_group_id AND removed_at IS NULL;
 IF NOT FOUND THEN RAISE EXCEPTION 'UNKNOWN_MEMBER' USING ERRCODE='insufficient_privilege'; END IF;
END $$;

ALTER FUNCTION business.waves_company_employment_type_set(p_group_id uuid, p_member_id uuid, p_type text) OWNER TO postgres;

CREATE FUNCTION business.waves_company_entry_bounds(p_amount numeric, p_day date, p_strict boolean) RETURNS void
    LANGUAGE plpgsql
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
BEGIN
 IF p_amount IS NULL OR p_amount > 100000000000 THEN RAISE EXCEPTION 'INVALID_AMOUNT: too large' USING ERRCODE='check_violation'; END IF;
 IF p_strict AND (p_day IS NULL OR p_day > current_date+1) THEN RAISE EXCEPTION 'INVALID_DATE: not in the future' USING ERRCODE='check_violation'; END IF;
 -- One day of slack: west of UTC the first day an app offers is a day earlier than the server's.
 IF p_strict AND p_day < current_date-1-coalesce((SELECT value FROM public.app_config WHERE key='company_entry_back_days'),92) THEN
  RAISE EXCEPTION 'INVALID_DATE: older than % days',coalesce((SELECT value FROM public.app_config WHERE key='company_entry_back_days'),92) USING ERRCODE='check_violation'; END IF;
END $$;

ALTER FUNCTION business.waves_company_entry_bounds(p_amount numeric, p_day date, p_strict boolean) OWNER TO postgres;

CREATE FUNCTION business.waves_company_entry_create(p_group_id uuid, p_entry_id uuid, p_member_id uuid, p_entry_kind text, p_data jsonb) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
DECLARE v_me uuid; v_admin boolean; r business.company_entries%ROWTYPE; d jsonb; v_currency character(3); funding uuid; project uuid; payload_hash text; v_paid boolean := false;
BEGIN
 v_me := business.waves_company_actor(p_group_id); v_admin := business.is_group_admin(p_group_id);
 PERFORM 1 FROM business.groups WHERE id=p_group_id FOR UPDATE;
 IF p_entry_kind NOT IN ('expense','allowance','advance','wages','reimbursement') THEN RAISE EXCEPTION 'INVALID_KIND'; END IF;
 IF jsonb_typeof(p_data) IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'INVALID_DATA' USING ERRCODE='check_violation'; END IF;
 IF p_data ? 'paidByCompany' THEN
  IF jsonb_typeof(p_data->'paidByCompany') IS DISTINCT FROM 'boolean' THEN RAISE EXCEPTION 'INVALID_DATA' USING ERRCODE='check_violation'; END IF;
  v_paid := (p_data->>'paidByCompany')::boolean;
 END IF;
 IF v_paid THEN
  -- Owners, or a manager (paid from their cash pool). Employees never record company-paid entries.
  IF p_member_id IS NOT NULL OR p_entry_kind<>'expense' OR p_data ? 'fundingManagerId' THEN RAISE EXCEPTION 'INVALID_DATA' USING ERRCODE='check_violation'; END IF;
  IF NOT v_admin AND NOT EXISTS(SELECT 1 FROM business.group_members WHERE id=v_me AND role::text='manager') THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 ELSIF p_member_id IS NULL THEN RAISE EXCEPTION 'INVALID_DATA' USING ERRCODE='check_violation';
 ELSIF NOT v_admin AND business.waves_company_team(p_group_id,p_member_id) THEN
  IF p_entry_kind NOT IN ('expense','allowance','advance','reimbursement') THEN RAISE EXCEPTION 'NOT_ALLOWED'; END IF;
 ELSIF NOT v_admin AND NOT business.waves_company_team(p_group_id,p_member_id) AND (p_member_id IS DISTINCT FROM v_me OR p_entry_kind NOT IN ('expense','allowance')) THEN
  RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege';
 END IF;
 funding:=CASE WHEN v_paid THEN CASE WHEN v_admin THEN NULL ELSE v_me END WHEN NOT v_admin AND p_entry_kind IN ('advance','reimbursement') THEN v_me ELSE (p_data->>'fundingManagerId')::uuid END;
 project:=(p_data->>'projectId')::uuid;
 payload_hash:=encode(sha256(convert_to(CASE WHEN v_paid THEN jsonb_build_array(p_group_id,'company_paid',p_entry_kind,p_data-'paidByCompany') ELSE jsonb_build_array(p_group_id,p_member_id,p_entry_kind,p_data-'paidByCompany') END::text,'UTF8')),'hex');
 -- Serialize same-id creates, including retries from different devices.
 PERFORM pg_advisory_xact_lock(hashtextextended(p_entry_id::text, 0));
 SELECT * INTO r FROM business.company_entries WHERE id = p_entry_id;
 IF FOUND THEN
  IF r.group_id = p_group_id AND business.waves_can_read_company_entry(r.id) THEN
   IF r.request_hash IS NOT DISTINCT FROM payload_hash THEN RETURN r.id; END IF;
   RAISE EXCEPTION 'IDEMPOTENCY_CONFLICT';
  END IF;
  RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE = 'insufficient_privilege';
 END IF;
 IF NOT v_paid AND NOT v_admin AND NOT business.waves_company_team(p_group_id,p_member_id) AND (p_member_id IS DISTINCT FROM v_me OR p_entry_kind NOT IN ('expense','allowance')) THEN
  RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE = 'insufficient_privilege';
 END IF;
 IF NOT v_paid AND NOT EXISTS (SELECT 1 FROM business.group_members WHERE id = p_member_id AND group_id = p_group_id AND left_at IS NULL) THEN
  RAISE EXCEPTION 'UNKNOWN_MEMBER' USING ERRCODE = 'insufficient_privilege';
 END IF;
 SELECT default_currency INTO v_currency FROM business.groups WHERE id = p_group_id FOR SHARE;
 PERFORM pg_advisory_xact_lock(hashtextextended(p_member_id::text,3));
 d := business.waves_company_entry_values_v3(p_entry_kind,p_member_id,p_data-ARRAY['projectId','fundingManagerId','paidByCompany']);
 PERFORM business.waves_company_entry_bounds((d->>'amount')::numeric,(d->>'occurredOn')::date,NOT v_admin);
 IF v_paid AND (d->>'calcMode'<>'typed' OR d->>'direction' IS NOT NULL OR (d->>'amount')::bigint<=0 OR d->>'distanceKm' IS NOT NULL) THEN RAISE EXCEPTION 'INVALID_DATA' USING ERRCODE='check_violation'; END IF;
 INSERT INTO business.company_entries(paid_by_company,id,group_id,member_id,entry_kind,category,amount,currency,calc_mode,days,rate_minor,occurred_on,direction,note,created_by,updated_by,vendor,gstin,invoice_no,gst_rate_bps,gst_amount_minor,distance_km,distance_unit,from_text,to_text,project_id,funding_manager_id,request_hash)
 VALUES(v_paid,p_entry_id,p_group_id,p_member_id,p_entry_kind,d->>'category',(d->>'amount')::bigint,v_currency,d->>'calcMode',(d->>'days')::numeric,(d->>'rateMinor')::bigint,(d->>'occurredOn')::date,d->>'direction',d->>'note',v_me,v_me,d->>'vendor',d->>'gstin',d->>'invoiceNo',(d->>'gstRateBps')::integer,(d->>'gstAmountMinor')::bigint,(d->>'distanceKm')::numeric,coalesce(d->>'distanceUnit','km'),d->>'fromText',d->>'toText',project,funding,payload_hash);
 RETURN p_entry_id;
END $$;

ALTER FUNCTION business.waves_company_entry_create(p_group_id uuid, p_entry_id uuid, p_member_id uuid, p_entry_kind text, p_data jsonb) OWNER TO postgres;

CREATE FUNCTION business.waves_company_entry_image_cleanup() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
BEGIN
 IF TG_OP='DELETE' OR (NEW.deleted_at IS NOT NULL AND OLD.deleted_at IS NULL) THEN
  UPDATE business.company_entry_attachments SET deleted_at=coalesce(deleted_at,now()),updated_at=now() WHERE entry_id=OLD.id AND deleted_at IS NULL;
  DELETE FROM business.storage_objects WHERE logical_bucket='company-entry-images' AND split_part(path,'/',1)=OLD.id::text;
 END IF;
 RETURN OLD;
END
$$;

ALTER FUNCTION business.waves_company_entry_image_cleanup() OWNER TO postgres;

CREATE FUNCTION business.waves_company_entry_lock(p_entry_id uuid) RETURNS business.company_entries
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
DECLARE scope business.company_entries%ROWTYPE; locked business.company_entries%ROWTYPE;
BEGIN
 SELECT * INTO scope FROM business.company_entries WHERE id=p_entry_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(scope.group_id::text,4));
 PERFORM 1 FROM business.groups WHERE id=scope.group_id FOR UPDATE;
 PERFORM pg_advisory_xact_lock(hashtextextended(scope.member_id::text,3));
 SELECT * INTO locked FROM business.company_entries WHERE id=p_entry_id FOR UPDATE;
 IF NOT FOUND OR locked.member_id IS DISTINCT FROM scope.member_id OR locked.group_id IS DISTINCT FROM scope.group_id THEN
  RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege';
 END IF;
 RETURN locked;
END $$;

ALTER FUNCTION business.waves_company_entry_lock(p_entry_id uuid) OWNER TO postgres;

CREATE FUNCTION business.waves_company_entry_scope_guard() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
BEGIN
 IF NOT business.waves_is_company(NEW.group_id) OR EXISTS (
  SELECT 1 FROM unnest(ARRAY[NEW.member_id,NEW.created_by,NEW.updated_by]) AS actor(id)
  WHERE actor.id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM business.group_members m WHERE m.id=actor.id AND m.group_id=NEW.group_id)
 ) THEN RAISE EXCEPTION 'UNKNOWN_MEMBER: company entry scope mismatch' USING ERRCODE = 'foreign_key_violation'; END IF;
 RETURN NEW;
END $$;

ALTER FUNCTION business.waves_company_entry_scope_guard() OWNER TO postgres;

CREATE FUNCTION business.waves_company_entry_transition(p_entry_id uuid, p_to text, p_note text DEFAULT NULL::text, p_expected_version integer DEFAULT NULL::integer) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
DECLARE r business.company_entries%ROWTYPE; actor uuid;
BEGIN
 r:=business.waves_company_entry_lock(p_entry_id);
 actor:=business.waves_company_actor(r.group_id);
 IF NOT business.is_group_admin(r.group_id) AND NOT business.waves_company_team(r.group_id,r.member_id) THEN RAISE EXCEPTION 'ADMIN_ONLY' USING ERRCODE='insufficient_privilege'; END IF;
 -- Second owner: a flagged claim is approved only by an owner who did not raise it.
 IF p_to='approved' AND business.waves_company_second_owner_required(r) AND (NOT business.is_group_admin(r.group_id) OR actor IS NOT DISTINCT FROM r.created_by) THEN RAISE EXCEPTION 'SECOND_OWNER_REQUIRED: another owner must approve this' USING ERRCODE='insufficient_privilege'; END IF;
 IF r.reimbursement_id IS NOT NULL OR r.reimbursement_details IS NOT NULL THEN RAISE EXCEPTION 'ENTRY_REIMBURSED: covered entries are frozen' USING ERRCODE='check_violation'; END IF;
 IF r.deleted_at IS NOT NULL OR r.status<>'submitted' OR p_to IS NULL OR p_to NOT IN ('approved','rejected') THEN RAISE EXCEPTION 'INVALID_TRANSITION' USING ERRCODE='check_violation'; END IF;
 IF p_expected_version IS NULL OR p_expected_version<>r.version THEN RAISE EXCEPTION 'VERSION_CONFLICT: entry changed; refresh before review' USING ERRCODE='check_violation'; END IF;
 IF p_to='rejected' AND (p_note IS NULL OR p_note !~ '[^[:space:]]') THEN RAISE EXCEPTION 'REVIEW_NOTE_REQUIRED: explain the rejection' USING ERRCODE='check_violation'; END IF;
 UPDATE business.company_entries SET status=p_to,review_note=nullif(btrim(p_note),''),reviewed_by=actor,
 reviewed_at=now(),version=version+1,updated_by=actor,updated_at=now() WHERE id=p_entry_id;
END
$$;

ALTER FUNCTION business.waves_company_entry_transition(p_entry_id uuid, p_to text, p_note text, p_expected_version integer) OWNER TO postgres;

CREATE FUNCTION business.waves_company_entry_update(p_entry_id uuid, p_patch jsonb) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
DECLARE r business.company_entries%ROWTYPE; v_me uuid; d jsonb;
BEGIN
 r:=business.waves_company_entry_lock(p_entry_id);
 v_me := business.waves_company_actor(r.group_id);
 PERFORM 1 FROM business.groups WHERE id=r.group_id FOR UPDATE;
 IF r.entry_kind IN ('allocation','pool_return','pool_adjustment','pool_request','wage_payment') THEN RAISE EXCEPTION 'ENTRY_FROZEN'; END IF;
 IF r.entry_kind='wages' AND NOT business.is_group_admin(r.group_id) AND r.created_by IS DISTINCT FROM v_me THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 IF r.entry_kind='advance' AND EXISTS(SELECT 1 FROM business.company_entries w WHERE w.group_id=r.group_id AND w.member_id=r.member_id AND w.entry_kind='wage_payment' AND w.deleted_at IS NULL AND w.recovery_minor>0 AND w.reimbursement_id IS NULL AND w.period_end>=r.occurred_on) THEN RAISE EXCEPTION 'ENTRY_FROZEN: advance already recovered through wages'; END IF;
 IF r.id IS NULL OR r.deleted_at IS NOT NULL OR (CASE WHEN r.paid_by_company THEN NOT business.waves_company_paid_visible(r.group_id,r.created_by) ELSE (NOT business.is_group_admin(r.group_id) AND NOT business.waves_company_team(r.group_id,r.member_id) AND
  (r.member_id <> v_me OR r.created_by <> v_me OR r.entry_kind NOT IN ('expense','allowance'))) END) THEN
  RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE = 'insufficient_privilege';
 END IF;
 IF r.reimbursement_id IS NOT NULL OR r.reimbursement_details IS NOT NULL THEN RAISE EXCEPTION 'ENTRY_REIMBURSED: covered entries are frozen' USING ERRCODE='check_violation'; END IF;
 IF p_patch ? 'fundingManagerId' THEN RAISE EXCEPTION 'FUNDING_IMMUTABLE'; END IF;
 IF p_patch ? 'projectId' THEN UPDATE business.company_entries SET project_id=(p_patch->>'projectId')::uuid WHERE id=p_entry_id; END IF;
 p_patch:=p_patch-'projectId';
 IF jsonb_typeof(p_patch) IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'INVALID_DATA' USING ERRCODE = 'check_violation'; END IF;
 PERFORM set_config('waves.existing_rate', coalesce(r.rate_minor::text,''), true);
 d := business.waves_company_entry_values_v3(r.entry_kind,r.member_id,jsonb_build_object(
  'amount',r.amount::text,'category',r.category,'days',r.days::text,'rateMinor',r.rate_minor::text,'calcMode',r.calc_mode,
  'occurredOn',r.occurred_on,'note',r.note,'direction',r.direction,'vendor',r.vendor,'gstin',r.gstin,'invoiceNo',r.invoice_no,'gstRateBps',r.gst_rate_bps,'gstAmountMinor',r.gst_amount_minor::text,'distanceKm',r.distance_km::text,'distanceUnit',CASE WHEN r.calc_mode='distance_rate' THEN r.distance_unit END,'fromText',r.from_text,'toText',r.to_text) || p_patch);
 PERFORM set_config('waves.existing_rate','', true);
 PERFORM business.waves_company_entry_bounds((d->>'amount')::numeric,CASE WHEN (d->>'occurredOn')::date IS DISTINCT FROM r.occurred_on THEN (d->>'occurredOn')::date ELSE current_date END,NOT business.is_group_admin(r.group_id));
 UPDATE business.company_entries SET amount=(d->>'amount')::bigint, category=d->>'category',
  days=(d->>'days')::numeric, rate_minor=(d->>'rateMinor')::bigint, calc_mode=d->>'calcMode',
  occurred_on=(d->>'occurredOn')::date,note=d->>'note',direction=d->>'direction',
  vendor=d->>'vendor',gstin=d->>'gstin',invoice_no=d->>'invoiceNo',gst_rate_bps=(d->>'gstRateBps')::integer,gst_amount_minor=(d->>'gstAmountMinor')::bigint,distance_km=(d->>'distanceKm')::numeric,distance_unit=coalesce(d->>'distanceUnit',distance_unit),from_text=d->>'fromText',to_text=d->>'toText',
  version=version+1,updated_by=v_me,updated_at=now() WHERE id=p_entry_id;
END $$;

ALTER FUNCTION business.waves_company_entry_update(p_entry_id uuid, p_patch jsonb) OWNER TO postgres;

CREATE FUNCTION business.waves_company_entry_values(p_kind text, p_member uuid, p_data jsonb) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $_$
DECLARE v_mode text := COALESCE(p_data->>'calcMode', CASE WHEN p_kind = 'allowance' THEN 'days_rate' ELSE 'typed' END);
 v_days numeric(8,2); v_rate bigint; v_amount bigint; v_direction text;
BEGIN
 IF p_member IS NOT NULL AND NOT EXISTS (SELECT 1 FROM business.group_members m WHERE m.id = p_member
  AND business.waves_company_actor(m.group_id) IS NOT NULL
  AND (m.id = business.waves_my_member_id(m.group_id) OR business.is_group_admin(m.group_id) OR business.waves_company_team(m.group_id,m.id))) THEN
  RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE = 'insufficient_privilege';
 END IF;
 IF jsonb_typeof(p_data) IS DISTINCT FROM 'object' OR EXISTS (
  SELECT 1 FROM jsonb_object_keys(p_data) k WHERE k NOT IN ('amount','category','days','rateMinor','calcMode','occurredOn','note','direction')
 ) THEN RAISE EXCEPTION 'INVALID_DATA' USING ERRCODE = 'check_violation'; END IF;
 IF v_mode = 'days_rate' THEN
  v_days := (p_data->>'days')::numeric;
  v_rate := CASE WHEN business.waves_company_rate_trusted(p_member) THEN (p_data->>'rateMinor')::bigint
   ELSE nullif(current_setting('waves.existing_rate',true),'')::bigint END;
  IF v_rate IS NULL THEN SELECT coalesce(m.daily_rate_minor,g.company_default_daily_rate_minor) INTO v_rate FROM business.group_members m JOIN business.groups g ON g.id=m.group_id WHERE m.id=p_member; END IF;
  IF v_rate IS NULL OR v_rate < 0 OR v_days IS NULL OR v_days <= 0 THEN
   RAISE EXCEPTION 'INVALID_RATE: days and rate required' USING ERRCODE = 'check_violation';
  END IF;
  v_amount := round(v_days * v_rate)::bigint;
 ELSE v_amount := (p_data->>'amount')::bigint;
 END IF;
 IF p_data->>'occurredOn' IS NULL OR (p_data->>'occurredOn') !~ '^\d{4}-\d{2}-\d{2}$' THEN
  RAISE EXCEPTION 'INVALID_DATE' USING ERRCODE = 'check_violation';
 END IF;
 IF p_kind = 'reimbursement' THEN v_direction := COALESCE(p_data->>'direction','company_to_employee');
 ELSE v_direction := p_data->>'direction'; END IF;
 RETURN p_data || jsonb_build_object('amount',v_amount,'calcMode',v_mode,'days',v_days,'rateMinor',v_rate,'direction',v_direction);
END $_$;

ALTER FUNCTION business.waves_company_entry_values(p_kind text, p_member uuid, p_data jsonb) OWNER TO postgres;

CREATE FUNCTION business.waves_company_entry_values_v3(p_kind text, p_member uuid, p_data jsonb) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $_$
DECLARE d jsonb; base jsonb; mode text; distance numeric; rate bigint; amount bigint; gstin_value text; k text;
BEGIN
 IF jsonb_typeof(p_data) IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'INVALID_DATA' USING ERRCODE='check_violation'; END IF;
 FOR k IN SELECT jsonb_object_keys(p_data) LOOP
  IF k NOT IN ('amount','category','days','rateMinor','calcMode','occurredOn','note','direction','vendor','gstin','invoiceNo','gstRateBps','gstAmountMinor','distanceKm','distanceUnit','fromText','toText') THEN RAISE EXCEPTION 'INVALID_DATA' USING ERRCODE='check_violation'; END IF;
 END LOOP;
 FOREACH k IN ARRAY ARRAY['vendor','gstin','invoiceNo','fromText','toText','category','calcMode','occurredOn','note','direction'] LOOP
  IF p_data ? k AND jsonb_typeof(p_data->k) NOT IN ('string','null') THEN RAISE EXCEPTION 'INVALID_DATA' USING ERRCODE='check_violation'; END IF;
 END LOOP;
 -- RPC inputs and merged stored values use exact decimal strings.
 -- Reject precision loss before casting
 -- to numeric(8,2), whose assignment would otherwise silently round.
 FOREACH k IN ARRAY ARRAY['amount','rateMinor','gstAmountMinor'] LOOP
  IF p_data ? k AND jsonb_typeof(p_data->k) NOT IN ('string','null') THEN RAISE EXCEPTION 'INVALID_DATA' USING ERRCODE='check_violation'; END IF;
  IF p_data->>k IS NOT NULL AND ((p_data->>k) !~ '^[0-9]{1,19}$' OR (p_data->>k)::numeric>9223372036854775807) THEN RAISE EXCEPTION 'INVALID_DATA' USING ERRCODE='check_violation'; END IF;
 END LOOP;
 FOREACH k IN ARRAY ARRAY['distanceKm','days'] LOOP
  IF p_data ? k AND jsonb_typeof(p_data->k) NOT IN ('string','null') THEN RAISE EXCEPTION 'INVALID_DATA' USING ERRCODE='check_violation'; END IF;
  IF p_data->>k IS NOT NULL AND (p_data->>k) !~ '^[0-9]{1,6}(\.[0-9]{1,2})?$' THEN RAISE EXCEPTION 'INVALID_DISTANCE: use at most two decimal places' USING ERRCODE='check_violation'; END IF;
 END LOOP;
 IF p_data ? 'gstRateBps' AND jsonb_typeof(p_data->'gstRateBps') NOT IN ('number','null') THEN RAISE EXCEPTION 'INVALID_DATA' USING ERRCODE='check_violation'; END IF;
 IF p_data->>'gstRateBps' IS NOT NULL AND ((p_data->>'gstRateBps') !~ '^[0-9]{1,5}$' OR (p_data->>'gstRateBps')::integer>10000) THEN RAISE EXCEPTION 'INVALID_GST: GST rate must be 0 to 10000 basis points' USING ERRCODE='check_violation'; END IF;
 IF p_data ? 'distanceUnit' AND (jsonb_typeof(p_data->'distanceUnit') NOT IN ('string','null') OR p_data->>'distanceUnit' NOT IN ('km','mi')) THEN RAISE EXCEPTION 'INVALID_UNIT: use km or mi' USING ERRCODE='check_violation'; END IF;
 mode:=coalesce(p_data->>'calcMode',CASE WHEN p_kind='allowance' THEN 'days_rate' ELSE 'typed' END);
 base:=p_data-ARRAY['vendor','gstin','invoiceNo','gstRateBps','gstAmountMinor','distanceKm','distanceUnit','fromText','toText'];
 IF mode='distance_rate' THEN
  distance:=(p_data->>'distanceKm')::numeric; rate:=coalesce(CASE WHEN business.waves_company_rate_trusted(p_member) THEN (p_data->>'rateMinor')::bigint END,
   nullif(current_setting('waves.existing_rate',true),'')::bigint,
   (SELECT coalesce(m.mileage_rate_minor,g.company_default_mileage_rate_minor) FROM business.group_members m JOIN business.groups g ON g.id=m.group_id WHERE m.id=p_member));
  IF p_kind<>'expense' OR coalesce(p_data->>'category','') NOT IN ('fuel','transport') OR distance IS NULL OR distance<=0 OR rate IS NULL OR rate<0 OR p_data->>'days' IS NOT NULL THEN
   RAISE EXCEPTION 'INVALID_DISTANCE: mileage requires fuel/transport, positive distance and a resolved rate' USING ERRCODE='check_violation'; END IF;
  amount:=trunc((distance*100*rate+50)/100)::bigint;
  base:=base||jsonb_build_object('calcMode','typed','rateMinor',NULL,'amount',amount::text);
 ELSIF p_data->>'distanceKm' IS NOT NULL OR p_data->>'distanceUnit' IS NOT NULL OR p_data->>'fromText' IS NOT NULL OR p_data->>'toText' IS NOT NULL THEN
  RAISE EXCEPTION 'INVALID_DISTANCE: route fields require distance_rate' USING ERRCODE='check_violation';
 END IF;
 d:=business.waves_company_entry_values(p_kind,p_member,base);
 IF mode='distance_rate' THEN d:=d||jsonb_build_object('calcMode',mode,'distanceKm',distance,'rateMinor',rate,'amount',amount); END IF;
 gstin_value:=upper(btrim(p_data->>'gstin'));
 IF NOT business.waves_company_gstin_valid(gstin_value) THEN RAISE EXCEPTION 'INVALID_GSTIN: invalid format, state code or checksum' USING ERRCODE='check_violation'; END IF;
 RETURN d||jsonb_build_object('vendor',p_data->>'vendor','gstin',gstin_value,'invoiceNo',p_data->>'invoiceNo',
 'gstRateBps',(p_data->>'gstRateBps')::integer,'gstAmountMinor',(p_data->>'gstAmountMinor')::bigint,
 'distanceKm',CASE WHEN mode='distance_rate' THEN distance END,'distanceUnit',CASE WHEN mode='distance_rate' THEN coalesce(p_data->>'distanceUnit','km') END,'fromText',p_data->>'fromText','toText',p_data->>'toText');
END $_$;

ALTER FUNCTION business.waves_company_entry_values_v3(p_kind text, p_member uuid, p_data jsonb) OWNER TO postgres;

CREATE FUNCTION business.waves_company_entry_void(p_entry_id uuid, p_reason text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
DECLARE r business.company_entries%ROWTYPE; v_me uuid;
BEGIN
 r:=business.waves_company_entry_lock(p_entry_id);
 v_me := business.waves_company_actor(r.group_id);
 PERFORM 1 FROM business.groups WHERE id=r.group_id FOR UPDATE;
 IF r.entry_kind IN ('allocation','pool_return','pool_adjustment','pool_request','wage_payment') THEN RAISE EXCEPTION 'ENTRY_FROZEN'; END IF;
 IF r.entry_kind='wages' AND NOT business.is_group_admin(r.group_id) AND r.created_by IS DISTINCT FROM v_me THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 IF r.entry_kind='advance' AND EXISTS(SELECT 1 FROM business.company_entries w WHERE w.group_id=r.group_id AND w.member_id=r.member_id AND w.entry_kind='wage_payment' AND w.deleted_at IS NULL AND w.recovery_minor>0 AND w.reimbursement_id IS NULL AND w.period_end>=r.occurred_on) THEN RAISE EXCEPTION 'ENTRY_FROZEN: advance already recovered through wages'; END IF;
 IF r.id IS NULL OR (CASE WHEN r.paid_by_company THEN NOT business.waves_company_paid_visible(r.group_id,r.created_by) ELSE (NOT business.is_group_admin(r.group_id) AND NOT business.waves_company_team(r.group_id,r.member_id) AND
  (r.member_id <> v_me OR r.created_by <> v_me OR r.entry_kind NOT IN ('expense','allowance'))) END) THEN
  RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE = 'insufficient_privilege';
 END IF;
 IF r.reimbursement_id IS NOT NULL OR r.reimbursement_details IS NOT NULL THEN RAISE EXCEPTION 'ENTRY_REIMBURSED: covered entries are frozen' USING ERRCODE='check_violation'; END IF;
 IF r.deleted_at IS NOT NULL THEN RETURN; END IF;
 UPDATE business.company_entries SET deleted_at=now(),void_reason=p_reason,version=version+1,updated_by=v_me,updated_at=now() WHERE id=p_entry_id;
END $$;

ALTER FUNCTION business.waves_company_entry_void(p_entry_id uuid, p_reason text) OWNER TO postgres;

CREATE FUNCTION business.waves_company_event_remove(p_group_id uuid, p_id uuid) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
DECLARE v_me uuid; r business.company_events;
BEGIN
 v_me:=business.waves_company_actor(p_group_id);
 SELECT * INTO r FROM business.company_events WHERE id=p_id AND group_id=p_group_id AND deleted_at IS NULL FOR UPDATE;
 IF NOT FOUND THEN RETURN; END IF;
 IF NOT business.is_group_admin(p_group_id) AND r.created_by<>v_me THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 UPDATE business.company_events SET deleted_at=now(),updated_at=now() WHERE id=r.id;
END $$;

ALTER FUNCTION business.waves_company_event_remove(p_group_id uuid, p_id uuid) OWNER TO postgres;

CREATE FUNCTION business.waves_company_event_set(p_group_id uuid, p_id uuid, p_title text, p_day date, p_time text, p_project_id uuid, p_people uuid[]) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $_$
DECLARE v_me uuid; v_title text:=btrim(coalesce(p_title,'')); v_time text:=nullif(btrim(coalesce(p_time,'')),''); v_people uuid[]:=coalesce(p_people,'{}'); r business.company_events; p uuid;
BEGIN
 v_me:=business.waves_company_actor(p_group_id);
 IF NOT business.is_group_admin(p_group_id) AND NOT EXISTS(SELECT 1 FROM business.group_members WHERE id=v_me AND role::text='manager') THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 IF v_title='' OR length(v_title)>100 THEN RAISE EXCEPTION 'INVALID_DATA: title'; END IF;
 IF v_time IS NOT NULL AND v_time !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' THEN RAISE EXCEPTION 'INVALID_DATA: time'; END IF;
 IF p_day IS NULL OR p_day<current_date-401 OR p_day>current_date+731 THEN RAISE EXCEPTION 'INVALID_DATA: day'; END IF;
 IF cardinality(v_people)>200 THEN RAISE EXCEPTION 'INVALID_DATA: people'; END IF;
 IF p_project_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM business.company_projects WHERE id=p_project_id AND group_id=p_group_id AND deleted_at IS NULL) THEN RAISE EXCEPTION 'INVALID_DATA: site'; END IF;
 SELECT array_agg(DISTINCT x) INTO v_people FROM unnest(v_people) x;
 v_people:=coalesce(v_people,'{}');
 FOREACH p IN ARRAY v_people LOOP
  IF NOT EXISTS(SELECT 1 FROM business.group_members WHERE id=p AND group_id=p_group_id AND left_at IS NULL AND removed_at IS NULL AND merged_into_member_id IS NULL AND profile_id IS NOT NULL) THEN RAISE EXCEPTION 'UNKNOWN_MEMBER' USING ERRCODE='insufficient_privilege'; END IF;
  IF NOT business.is_group_admin(p_group_id) AND p<>v_me AND NOT business.waves_company_team(p_group_id,p) THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 END LOOP;
 IF NOT business.is_group_admin(p_group_id) AND cardinality(v_people)=0 THEN RAISE EXCEPTION 'INVALID_DATA: people'; END IF;
 SELECT * INTO r FROM business.company_events WHERE id=p_id FOR UPDATE;
 IF FOUND THEN
  IF r.group_id<>p_group_id OR (NOT business.is_group_admin(p_group_id) AND r.created_by<>v_me) THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
  UPDATE business.company_events SET title=v_title,day=p_day,at_time=v_time,project_id=p_project_id,people=v_people,deleted_at=NULL,updated_at=now() WHERE id=p_id;
 ELSE
  INSERT INTO business.company_events(id,group_id,title,day,at_time,project_id,people,created_by) VALUES(p_id,p_group_id,v_title,p_day,v_time,p_project_id,v_people,v_me);
 END IF;
END $_$;

ALTER FUNCTION business.waves_company_event_set(p_group_id uuid, p_id uuid, p_title text, p_day date, p_time text, p_project_id uuid, p_people uuid[]) OWNER TO postgres;

CREATE FUNCTION business.waves_company_event_visible(p_group_id uuid, p_people uuid[], p_created_by uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
 SELECT (SELECT EXISTS(SELECT 1 FROM business.group_members me JOIN business.groups g ON g.id=me.group_id
 WHERE me.group_id=p_group_id AND g.type='company' AND g.deleted_at IS NULL
 AND me.profile_id=public.waves_current_profile_id() AND me.left_at IS NULL AND me.removed_at IS NULL AND me.merged_into_member_id IS NULL
 AND (me.role::text='admin' OR me.id=p_created_by OR cardinality(p_people)=0 OR me.id=ANY(p_people)
  OR (me.role::text='manager' AND EXISTS(SELECT 1 FROM business.group_members t WHERE t.group_id=p_group_id AND t.manager_id=me.id AND t.role::text='member' AND t.id=ANY(p_people))))))
  AND business.waves_two_step_ok(p_group_id);
$$;

ALTER FUNCTION business.waves_company_event_visible(p_group_id uuid, p_people uuid[], p_created_by uuid) OWNER TO postgres;

CREATE FUNCTION business.waves_company_evidence_changed(p_entry_id uuid, p_actor uuid) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
BEGIN
 PERFORM business.waves_company_entry_lock(p_entry_id);
 UPDATE business.company_entries e SET version=version+1,updated_at=now(),updated_by=p_actor,
 status=CASE WHEN e.entry_kind IN ('advance','reimbursement') AND EXISTS(SELECT 1 FROM business.group_members WHERE id=e.created_by AND role::text='manager') THEN 'approved' WHEN g.company_approvals_enabled THEN 'submitted' WHEN e.status='rejected' THEN 'approved' ELSE e.status END,
 review_note=CASE WHEN g.company_approvals_enabled OR e.status='rejected' THEN NULL ELSE e.review_note END,
 reviewed_by=CASE WHEN g.company_approvals_enabled OR e.status='rejected' THEN NULL ELSE e.reviewed_by END,
 reviewed_at=CASE WHEN g.company_approvals_enabled OR e.status='rejected' THEN NULL ELSE e.reviewed_at END
 FROM business.groups g WHERE e.id=p_entry_id AND g.id=e.group_id AND e.deleted_at IS NULL;
END
$$;

ALTER FUNCTION business.waves_company_evidence_changed(p_entry_id uuid, p_actor uuid) OWNER TO postgres;

CREATE FUNCTION business.waves_company_expire_unattached() RETURNS integer
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
DECLARE e uuid; n integer:=0; removed integer;
BEGIN
 FOR e IN SELECT DISTINCT ce.id FROM business.company_entries ce JOIN business.storage_objects o
 ON o.company_group_id=ce.group_id AND split_part(o.path,'/',1)=ce.id::text
 WHERE o.logical_bucket='company-entry-images' AND NOT o.pending AND o.updated_at<now()-interval '1 day'
 AND NOT EXISTS(SELECT 1 FROM business.company_entry_attachments a WHERE a.entry_id=ce.id AND
 (o.path=a.storage_path OR o.path=a.storage_path||'.thumb.jpg')) LIMIT 200 LOOP
  PERFORM business.waves_company_entry_lock(e);
  DELETE FROM business.storage_objects o WHERE o.logical_bucket='company-entry-images'
  AND split_part(o.path,'/',1)=e::text AND NOT o.pending AND o.updated_at<now()-interval '1 day'
  AND NOT EXISTS(SELECT 1 FROM business.company_entry_attachments a WHERE a.entry_id=e AND
   (o.path=a.storage_path OR o.path=a.storage_path||'.thumb.jpg'));
  GET DIAGNOSTICS removed=ROW_COUNT; n:=n+removed;
 END LOOP;
 RETURN n;
END $$;

ALTER FUNCTION business.waves_company_expire_unattached() OWNER TO postgres;

CREATE FUNCTION business.waves_company_file_actor(p_group_id uuid, p_created_by uuid, p_visibility text) RETURNS uuid
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
DECLARE me uuid; rl text;
BEGIN
 me:=business.waves_company_actor(p_group_id);
 SELECT role::text INTO rl FROM business.group_members WHERE id=me;
 IF rl NOT IN ('admin','manager') THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 IF p_visibility IS NOT NULL AND p_visibility NOT IN ('everyone','managers','owners') THEN RAISE EXCEPTION 'INVALID_DATA' USING ERRCODE='check_violation'; END IF;
 IF rl='manager' AND (p_visibility='owners' OR (p_created_by IS NOT NULL AND p_created_by<>me)) THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 RETURN me;
END $$;

ALTER FUNCTION business.waves_company_file_actor(p_group_id uuid, p_created_by uuid, p_visibility text) OWNER TO postgres;

CREATE FUNCTION business.waves_company_file_can_see(p_group_id uuid, p_visibility text) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
 SELECT business.waves_company_file_rank(p_group_id)>=CASE p_visibility WHEN 'everyone' THEN 1 WHEN 'managers' THEN 2 ELSE 3 END
 AND business.waves_company_file_rank(p_group_id)>0;
$$;

ALTER FUNCTION business.waves_company_file_can_see(p_group_id uuid, p_visibility text) OWNER TO postgres;

CREATE FUNCTION business.waves_company_file_cancel_upload(p_file_id uuid, p_path text, p_profile_id uuid, p_pending_only boolean DEFAULT false) RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $_$
DECLARE o business.storage_objects%ROWTYPE; g uuid; is_admin boolean;
BEGIN
 IF p_path !~ '^cf/[0-9a-f-]{36}/[0-9a-f-]{36}$' OR split_part(p_path,'/',3)<>p_file_id::text THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 g:=split_part(p_path,'/',2)::uuid;
 SELECT m.role::text='admin' INTO is_admin FROM business.group_members m
  WHERE m.group_id=g AND m.profile_id=p_profile_id AND m.left_at IS NULL AND m.removed_at IS NULL AND m.merged_into_member_id IS NULL AND m.role::text IN ('admin','manager');
 IF is_admin IS NULL THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('company-storage:'||g::text,0));
 IF EXISTS(SELECT 1 FROM business.company_files WHERE r2_key=p_path) THEN RAISE EXCEPTION 'IMMUTABLE_OBJECT'; END IF;
 SELECT * INTO o FROM business.storage_objects WHERE logical_bucket='company-entry-images' AND path=p_path FOR UPDATE;
 IF o.path IS NULL THEN RETURN false; END IF;
 IF o.company_group_id IS DISTINCT FROM g OR (o.owner_profile_id IS DISTINCT FROM p_profile_id AND NOT is_admin) THEN RAISE EXCEPTION 'NOT_UPLOADER' USING ERRCODE='insufficient_privilege'; END IF;
 IF p_pending_only AND NOT o.pending THEN RETURN false; END IF;
 DELETE FROM business.storage_objects WHERE logical_bucket='company-entry-images' AND path=p_path;
 RETURN true;
END $_$;

ALTER FUNCTION business.waves_company_file_cancel_upload(p_file_id uuid, p_path text, p_profile_id uuid, p_pending_only boolean) OWNER TO postgres;

CREATE FUNCTION business.waves_company_file_create(p_group_id uuid, p_id uuid, p_folder_id uuid, p_kind text, p_name text, p_visibility text, p_url text DEFAULT NULL::text) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $_$
DECLARE me uuid; r business.company_files%ROWTYPE; o business.storage_objects%ROWTYPE; v_name text:=btrim(coalesce(p_name,'')); v_key text;
BEGIN
 IF p_id IS NULL OR p_kind NOT IN ('file','link') OR length(v_name) NOT BETWEEN 1 AND 120 THEN RAISE EXCEPTION 'INVALID_DATA' USING ERRCODE='check_violation'; END IF;
 IF p_kind='link' AND (p_url IS NULL OR length(p_url)>2048 OR p_url !~* '^https?://[^[:space:]]+$') THEN RAISE EXCEPTION 'INVALID_DATA: url' USING ERRCODE='check_violation'; END IF;
 me:=business.waves_company_file_actor(p_group_id,NULL,p_visibility);
 SELECT * INTO r FROM business.company_files WHERE id=p_id;
 IF FOUND THEN
  IF r.group_id=p_group_id AND r.created_by=me AND r.deleted_at IS NULL AND r.kind=p_kind AND r.name=v_name THEN RETURN p_id; END IF;
  RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege';
 END IF;
 IF p_folder_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM business.company_file_folders f WHERE f.id=p_folder_id AND f.group_id=p_group_id AND f.deleted_at IS NULL
  AND business.waves_company_file_can_see(f.group_id,f.visibility)) THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 IF p_kind='link' THEN
  INSERT INTO business.company_files(id,group_id,folder_id,kind,name,url,visibility,created_by) VALUES(p_id,p_group_id,p_folder_id,'link',v_name,p_url,p_visibility,me);
 ELSE
  v_key:='cf/'||p_group_id::text||'/'||p_id::text;
  PERFORM pg_advisory_xact_lock(hashtextextended('company-storage:'||p_group_id::text,0));
  SELECT * INTO o FROM business.storage_objects WHERE logical_bucket='company-entry-images' AND path=v_key FOR UPDATE;
  IF o.path IS NULL OR o.pending OR o.company_group_id IS DISTINCT FROM p_group_id OR o.owner_profile_id IS DISTINCT FROM public.waves_current_profile_id()
  THEN RAISE EXCEPTION 'NOT_UPLOADED' USING ERRCODE='check_violation'; END IF;
  INSERT INTO business.company_files(id,group_id,folder_id,kind,name,r2_key,size_bytes,mime,visibility,created_by)
  VALUES(p_id,p_group_id,p_folder_id,'file',v_name,v_key,o.bytes,o.content_type,p_visibility,me);
 END IF;
 RETURN p_id;
END $_$;

ALTER FUNCTION business.waves_company_file_create(p_group_id uuid, p_id uuid, p_folder_id uuid, p_kind text, p_name text, p_visibility text, p_url text) OWNER TO postgres;

CREATE FUNCTION business.waves_company_file_delete(p_id uuid) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
DECLARE r business.company_files%ROWTYPE;
BEGIN
 SELECT * INTO r FROM business.company_files WHERE id=p_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 PERFORM business.waves_company_file_actor(r.group_id,r.created_by,NULL);
 IF NOT business.waves_company_file_row_visible(r.group_id,r.visibility,r.folder_id) THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 IF r.deleted_at IS NOT NULL THEN RETURN; END IF;
 UPDATE business.company_files SET deleted_at=now(),updated_at=now() WHERE id=p_id;
 IF r.r2_key IS NOT NULL THEN DELETE FROM business.storage_objects WHERE logical_bucket='company-entry-images' AND path=r.r2_key; END IF;
END $$;

ALTER FUNCTION business.waves_company_file_delete(p_id uuid) OWNER TO postgres;

CREATE FUNCTION business.waves_company_file_expire_unattached() RETURNS integer
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
DECLARE n integer;
BEGIN
 DELETE FROM business.storage_objects o WHERE o.logical_bucket='company-entry-images' AND o.path LIKE 'cf/%'
  AND NOT o.pending AND o.updated_at<now()-interval '1 day'
  AND NOT EXISTS(SELECT 1 FROM business.company_files f WHERE f.r2_key=o.path);
 GET DIAGNOSTICS n=ROW_COUNT;
 RETURN n;
END $$;

ALTER FUNCTION business.waves_company_file_expire_unattached() OWNER TO postgres;

CREATE FUNCTION business.waves_company_file_folder_delete(p_id uuid) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
DECLARE r business.company_file_folders%ROWTYPE; me uuid;
BEGIN
 SELECT * INTO r FROM business.company_file_folders WHERE id=p_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 me:=business.waves_company_file_actor(r.group_id,r.created_by,NULL);
 IF r.deleted_at IS NOT NULL THEN RETURN; END IF;
 IF NOT business.waves_company_file_can_see(r.group_id,r.visibility) THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 IF EXISTS(SELECT 1 FROM business.company_files f WHERE f.folder_id=p_id AND f.deleted_at IS NULL AND f.created_by<>me)
  AND (SELECT role::text FROM business.group_members WHERE id=me)<>'admin' THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 DELETE FROM business.storage_objects WHERE logical_bucket='company-entry-images' AND company_group_id=r.group_id
  AND path IN(SELECT r2_key FROM business.company_files WHERE folder_id=p_id AND r2_key IS NOT NULL);
 UPDATE business.company_files SET deleted_at=now(),updated_at=now() WHERE folder_id=p_id AND deleted_at IS NULL;
 UPDATE business.company_file_folders SET deleted_at=now(),updated_at=now() WHERE id=p_id;
END $$;

ALTER FUNCTION business.waves_company_file_folder_delete(p_id uuid) OWNER TO postgres;

CREATE FUNCTION business.waves_company_file_folder_set(p_group_id uuid, p_id uuid, p_name text, p_visibility text) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
DECLARE me uuid; r business.company_file_folders%ROWTYPE; v_name text:=btrim(coalesce(p_name,''));
BEGIN
 IF p_id IS NULL OR length(v_name) NOT BETWEEN 1 AND 80 THEN RAISE EXCEPTION 'INVALID_DATA' USING ERRCODE='check_violation'; END IF;
 SELECT * INTO r FROM business.company_file_folders WHERE id=p_id FOR UPDATE;
 IF FOUND THEN
  IF r.group_id<>p_group_id OR r.deleted_at IS NOT NULL OR NOT business.waves_company_file_can_see(r.group_id,r.visibility)
  THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
  me:=business.waves_company_file_actor(p_group_id,r.created_by,p_visibility);
  UPDATE business.company_file_folders SET name=v_name,visibility=p_visibility,updated_at=now() WHERE id=p_id;
 ELSE
  me:=business.waves_company_file_actor(p_group_id,NULL,p_visibility);
  INSERT INTO business.company_file_folders(id,group_id,name,visibility,created_by) VALUES(p_id,p_group_id,v_name,p_visibility,me);
 END IF;
 RETURN p_id;
END $$;

ALTER FUNCTION business.waves_company_file_folder_set(p_group_id uuid, p_id uuid, p_name text, p_visibility text) OWNER TO postgres;

CREATE FUNCTION business.waves_company_file_rank(p_group_id uuid) RETURNS integer
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
 SELECT coalesce((SELECT CASE m.role::text WHEN 'admin' THEN 3 WHEN 'manager' THEN 2 WHEN 'member' THEN 1 ELSE 0 END
  FROM business.group_members m JOIN business.groups g ON g.id=m.group_id
  WHERE m.group_id=p_group_id AND m.profile_id=public.waves_current_profile_id() AND m.left_at IS NULL AND m.removed_at IS NULL
  AND m.merged_into_member_id IS NULL AND g.type='company' AND g.deleted_at IS NULL AND business.waves_two_step_ok(p_group_id)),0);
$$;

ALTER FUNCTION business.waves_company_file_rank(p_group_id uuid) OWNER TO postgres;

CREATE FUNCTION business.waves_company_file_row_visible(p_group_id uuid, p_visibility text, p_folder_id uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
 SELECT business.waves_company_file_can_see(p_group_id,p_visibility)
 AND (p_folder_id IS NULL OR EXISTS(SELECT 1 FROM business.company_file_folders d WHERE d.id=p_folder_id AND d.group_id=p_group_id
  AND business.waves_company_file_can_see(d.group_id,d.visibility)));
$$;

ALTER FUNCTION business.waves_company_file_row_visible(p_group_id uuid, p_visibility text, p_folder_id uuid) OWNER TO postgres;

CREATE FUNCTION business.waves_company_file_storage_write(p_profile_id uuid, p_group_id uuid, p_path text, p_bytes bigint, p_content_type text, p_commit boolean) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $_$
DECLARE o business.storage_objects%ROWTYPE; quota bigint; used bigint; is_admin boolean;
BEGIN
 IF p_bytes IS NULL OR p_bytes<=0 OR p_bytes>26214400 OR p_profile_id IS NULL OR p_content_type NOT IN (
  'application/pdf','image/jpeg','image/png','image/webp','image/heic','image/heif','text/plain','text/csv','application/zip',
  'application/msword','application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-powerpoint','application/vnd.openxmlformats-officedocument.presentationml.presentation')
  OR p_path !~ '^cf/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
  OR split_part(p_path,'/',2)<>p_group_id::text THEN RAISE EXCEPTION 'STORAGE_BAD_INPUT'; END IF;
 SELECT m.role::text='admin' INTO is_admin FROM business.group_members m JOIN business.groups g ON g.id=m.group_id
  WHERE m.group_id=p_group_id AND m.profile_id=p_profile_id AND m.left_at IS NULL AND m.removed_at IS NULL AND m.merged_into_member_id IS NULL
  AND m.role::text IN ('admin','manager') AND g.type='company' AND g.deleted_at IS NULL;
 IF is_admin IS NULL THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('company-storage:'||p_group_id::text,0));
 IF EXISTS(SELECT 1 FROM business.company_files WHERE r2_key=p_path) THEN RAISE EXCEPTION 'IMMUTABLE_OBJECT'; END IF;
 SELECT * INTO o FROM business.storage_objects WHERE logical_bucket='company-entry-images' AND path=p_path FOR UPDATE;
 IF o.path IS NOT NULL AND o.owner_profile_id IS DISTINCT FROM p_profile_id AND NOT is_admin THEN RAISE EXCEPTION 'NOT_UPLOADER' USING ERRCODE='insufficient_privilege'; END IF;
 IF NOT p_commit AND o.path IS NOT NULL AND NOT o.pending THEN RAISE EXCEPTION 'IMMUTABLE_OBJECT'; END IF;
 IF p_commit AND (o.path IS NULL OR NOT o.pending) THEN
  IF o.path IS NOT NULL AND NOT o.pending AND o.bytes=p_bytes AND o.content_type=p_content_type THEN RETURN; END IF;
  RAISE EXCEPTION 'RESERVATION_REQUIRED';
 END IF;
 IF o.path IS NULL THEN INSERT INTO business.company_image_keys(path,group_id) VALUES(p_path,p_group_id); END IF;
 IF NOT p_commit AND (SELECT count(*) FROM business.storage_objects WHERE company_group_id=p_group_id AND owner_profile_id=p_profile_id AND pending AND path<>p_path)>=16 THEN RAISE EXCEPTION 'STORAGE_TOO_MANY_PENDING'; END IF;
 quota:=business.waves_company_storage_quota(p_group_id);
 SELECT coalesce(sum(bytes),0) INTO used FROM business.storage_objects WHERE company_group_id=p_group_id AND path<>p_path;
 IF used+p_bytes>quota THEN RAISE EXCEPTION 'STORAGE_CAP'; END IF;
 INSERT INTO business.storage_objects(logical_bucket,path,owner_profile_id,group_id,company_group_id,bytes,content_type,counted,pending)
 VALUES('company-entry-images',p_path,p_profile_id,p_group_id,p_group_id,p_bytes,p_content_type,false,NOT p_commit)
 ON CONFLICT(logical_bucket,path) DO UPDATE SET bytes=excluded.bytes,content_type=excluded.content_type,pending=excluded.pending,updated_at=now();
END $_$;

ALTER FUNCTION business.waves_company_file_storage_write(p_profile_id uuid, p_group_id uuid, p_path text, p_bytes bigint, p_content_type text, p_commit boolean) OWNER TO postgres;

CREATE FUNCTION business.waves_company_file_update(p_id uuid, p_folder_id uuid, p_name text, p_visibility text, p_url text DEFAULT NULL::text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $_$
DECLARE r business.company_files%ROWTYPE; v_name text:=btrim(coalesce(p_name,''));
BEGIN
 SELECT * INTO r FROM business.company_files WHERE id=p_id FOR UPDATE;
 IF NOT FOUND OR r.deleted_at IS NOT NULL THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 PERFORM business.waves_company_file_actor(r.group_id,r.created_by,p_visibility);
 IF NOT business.waves_company_file_row_visible(r.group_id,r.visibility,r.folder_id) THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 IF length(v_name) NOT BETWEEN 1 AND 120 OR (r.kind='link' AND (p_url IS NULL OR length(p_url)>2048 OR p_url !~* '^https?://[^[:space:]]+$'))
 THEN RAISE EXCEPTION 'INVALID_DATA' USING ERRCODE='check_violation'; END IF;
 IF p_folder_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM business.company_file_folders f WHERE f.id=p_folder_id AND f.group_id=r.group_id AND f.deleted_at IS NULL
  AND business.waves_company_file_can_see(f.group_id,f.visibility)) THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 UPDATE business.company_files SET folder_id=p_folder_id,name=v_name,visibility=p_visibility,url=CASE WHEN kind='link' THEN p_url ELSE NULL END,updated_at=now() WHERE id=p_id;
END $_$;

ALTER FUNCTION business.waves_company_file_update(p_id uuid, p_folder_id uuid, p_name text, p_visibility text, p_url text) OWNER TO postgres;

CREATE FUNCTION business.waves_company_free_storage_bytes() RETURNS bigint
    LANGUAGE sql STABLE
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
 SELECT coalesce((SELECT value FROM public.app_config WHERE key='company_free_storage_bytes'),262144000)::bigint;
$$;

ALTER FUNCTION business.waves_company_free_storage_bytes() OWNER TO postgres;

CREATE FUNCTION business.waves_company_group_details_owner_only() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
BEGIN
  -- Allowlist, not denylist: a non-admin may change nothing on a company row except the bookkeeping stamps.
  -- SECURITY DEFINER RPCs run as the table owner, not anon/authenticated, so they skip this on purpose and
  -- each checks the caller's role itself (settings, tags, departments, two-step, slots ...).
  IF current_user NOT IN ('anon','authenticated') OR (OLD.type::text <> 'company' AND NEW.type::text <> 'company') THEN RETURN NEW; END IF;
  IF (to_jsonb(NEW) - ARRAY['updated_at','updated_seq']) IS DISTINCT FROM (to_jsonb(OLD) - ARRAY['updated_at','updated_seq'])
     AND NOT business.is_group_admin(OLD.id) THEN
    RAISE EXCEPTION 'NOT_AN_ADMIN: only the owner changes the company details' USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN NEW;
END $$;

ALTER FUNCTION business.waves_company_group_details_owner_only() OWNER TO postgres;

CREATE FUNCTION business.waves_company_group_lifecycle() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
BEGIN
 IF TG_OP='INSERT' THEN
  IF NEW.type='company' THEN INSERT INTO business.company_plans(group_id,owner_profile_id) VALUES(NEW.id,NEW.created_by); END IF;
 ELSIF NEW.type='company' AND NEW.deleted_at IS NOT NULL AND OLD.deleted_at IS NULL THEN
  UPDATE business.company_entry_attachments SET deleted_at=coalesce(deleted_at,now()),updated_at=now() WHERE group_id=NEW.id AND deleted_at IS NULL;
  DELETE FROM business.storage_objects WHERE company_group_id=NEW.id;
 END IF;
 RETURN NEW;
END
$$;

ALTER FUNCTION business.waves_company_group_lifecycle() OWNER TO postgres;

CREATE FUNCTION business.waves_company_holiday_remove(p_group_id uuid, p_id uuid) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
BEGIN
 PERFORM business.waves_company_actor(p_group_id);
 IF NOT business.is_group_admin(p_group_id) THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 UPDATE business.company_holidays SET deleted_at=now(),updated_at=now() WHERE id=p_id AND group_id=p_group_id AND deleted_at IS NULL;
END $$;

ALTER FUNCTION business.waves_company_holiday_remove(p_group_id uuid, p_id uuid) OWNER TO postgres;

CREATE FUNCTION business.waves_company_holiday_set(p_group_id uuid, p_id uuid, p_start date, p_end date, p_name text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
DECLARE v_me uuid; v_name text:=btrim(coalesce(p_name,'')); r business.company_holidays;
BEGIN
 v_me:=business.waves_company_actor(p_group_id);
 IF NOT business.is_group_admin(p_group_id) THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 IF v_name='' OR length(v_name)>80 THEN RAISE EXCEPTION 'INVALID_DATA: name'; END IF;
 IF p_start IS NULL OR p_end IS NULL OR p_end<p_start OR p_end-p_start>30 OR p_start<current_date-401 OR p_end>current_date+731 THEN RAISE EXCEPTION 'INVALID_DATA: day'; END IF;
 SELECT * INTO r FROM business.company_holidays WHERE id=p_id FOR UPDATE;
 IF FOUND THEN
  IF r.group_id<>p_group_id THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
  UPDATE business.company_holidays SET start_day=p_start,end_day=p_end,name=v_name,deleted_at=NULL,updated_at=now() WHERE id=p_id;
 ELSE
  INSERT INTO business.company_holidays(id,group_id,start_day,end_day,name,created_by) VALUES(p_id,p_group_id,p_start,p_end,v_name,v_me);
 END IF;
END $$;

ALTER FUNCTION business.waves_company_holiday_set(p_group_id uuid, p_id uuid, p_start date, p_end date, p_name text) OWNER TO postgres;

CREATE FUNCTION business.waves_company_inquiry_reject(p_inquiry_id uuid, p_rejected boolean, p_reason text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
DECLARE r business.company_inquiries%ROWTYPE; me uuid; rl text; v_reason text:=nullif(btrim(coalesce(p_reason,'')),''); st text;
BEGIN
 IF public.waves_agent_client_id() IS NOT NULL THEN RAISE EXCEPTION 'NOT_ALLOWED: an assistant cannot do this' USING ERRCODE='insufficient_privilege'; END IF;
 SELECT * INTO r FROM business.company_inquiries WHERE id=p_inquiry_id FOR UPDATE;
 IF NOT FOUND OR r.deleted_at IS NOT NULL OR p_rejected IS NULL THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 IF length(coalesce(v_reason,''))>200 THEN RAISE EXCEPTION 'INVALID_DATA' USING ERRCODE='check_violation'; END IF;
 me:=business.waves_company_actor(r.group_id);
 SELECT role::text INTO rl FROM business.group_members WHERE id=me;
 SELECT stage INTO st FROM business.company_clients WHERE id=r.client_id;
 IF rl NOT IN ('admin','manager','member') OR NOT business.waves_company_client_visible(r.group_id,r.client_id) OR (rl='member' AND st='lost') THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 IF p_rejected THEN
  IF r.rejected_at IS NULL THEN UPDATE business.company_inquiries SET rejected_at=now(),reject_reason=v_reason,version=version+1,updated_by=me,updated_at=now() WHERE id=r.id; END IF;
 ELSIF r.rejected_at IS NOT NULL THEN
  UPDATE business.company_inquiries SET rejected_at=NULL,reject_reason=NULL,version=version+1,updated_by=me,updated_at=now() WHERE id=r.id;
 END IF;
END $$;

ALTER FUNCTION business.waves_company_inquiry_reject(p_inquiry_id uuid, p_rejected boolean, p_reason text) OWNER TO postgres;

CREATE FUNCTION business.waves_company_inquiry_remove(p_inquiry_id uuid) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
DECLARE r business.company_inquiries%ROWTYPE; me uuid; rl text;
BEGIN
 IF public.waves_agent_client_id() IS NOT NULL THEN RAISE EXCEPTION 'NOT_ALLOWED: an assistant cannot do this' USING ERRCODE='insufficient_privilege'; END IF;
 SELECT * INTO r FROM business.company_inquiries WHERE id=p_inquiry_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 me:=business.waves_company_actor(r.group_id);
 SELECT role::text INTO rl FROM business.group_members WHERE id=me;
 IF rl NOT IN ('admin','manager') THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 IF r.deleted_at IS NOT NULL THEN RETURN; END IF;
 UPDATE business.company_inquiries SET deleted_at=now(),version=version+1,updated_by=me,updated_at=now() WHERE id=r.id;
END $$;

ALTER FUNCTION business.waves_company_inquiry_remove(p_inquiry_id uuid) OWNER TO postgres;

CREATE FUNCTION business.waves_company_inquiry_set(p_group_id uuid, p_inquiry_id uuid, p_client_id uuid, p_data jsonb) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $_$
DECLARE me uuid; rl text; r business.company_inquiries%ROWTYPE; c business.company_clients%ROWTYPE;
 v_title text; v_details text; v_val bigint; v_date date; v_n integer;
BEGIN
 IF public.waves_agent_client_id() IS NOT NULL THEN RAISE EXCEPTION 'NOT_ALLOWED: an assistant cannot do this' USING ERRCODE='insufficient_privilege'; END IF;
 me:=business.waves_company_actor(p_group_id);
 SELECT role::text INTO rl FROM business.group_members WHERE id=me;
 IF rl NOT IN ('admin','manager','member') THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 IF p_inquiry_id IS NULL OR p_client_id IS NULL OR jsonb_typeof(p_data) IS DISTINCT FROM 'object'
  OR EXISTS(SELECT 1 FROM jsonb_object_keys(p_data) k WHERE k NOT IN ('title','details','expectedValue','inquiryDate')) THEN RAISE EXCEPTION 'INVALID_DATA' USING ERRCODE='check_violation'; END IF;
 v_title:=btrim(coalesce(p_data->>'title','')); v_details:=nullif(btrim(coalesce(p_data->>'details','')),'');
 IF v_title='' OR length(v_title)>120 OR length(coalesce(v_details,''))>1000 OR coalesce(p_data->>'expectedValue','') !~ '^\d{0,16}$'
  OR coalesce(p_data->>'inquiryDate','') !~ '^\d{4}-\d{2}-\d{2}$' THEN RAISE EXCEPTION 'INVALID_DATA' USING ERRCODE='check_violation'; END IF;
 v_val:=nullif(p_data->>'expectedValue','')::bigint;
 BEGIN v_date:=(p_data->>'inquiryDate')::date; EXCEPTION WHEN others THEN RAISE EXCEPTION 'INVALID_DATA: date' USING ERRCODE='check_violation'; END;
 IF v_date>current_date+30 OR v_date<current_date-3650 THEN RAISE EXCEPTION 'INVALID_DATA: date' USING ERRCODE='check_violation'; END IF;
 PERFORM 1 FROM business.groups WHERE id=p_group_id FOR UPDATE;
 SELECT * INTO c FROM business.company_clients WHERE id=p_client_id AND group_id=p_group_id AND deleted_at IS NULL;
 IF NOT FOUND OR NOT business.waves_company_client_visible(p_group_id,c.id) OR (rl='member' AND c.stage='lost') THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 SELECT * INTO r FROM business.company_inquiries WHERE id=p_inquiry_id;
 IF FOUND THEN
  IF r.group_id<>p_group_id OR r.client_id<>c.id OR r.deleted_at IS NOT NULL THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
  UPDATE business.company_inquiries SET title=v_title,details=v_details,expected_value_minor=v_val,inquiry_date=v_date,version=version+1,updated_by=me,updated_at=now() WHERE id=r.id;
  RETURN r.id;
 END IF;
 SELECT coalesce(max(number),0)+1 INTO v_n FROM business.company_inquiries WHERE group_id=p_group_id;
 INSERT INTO business.company_inquiries(id,group_id,client_id,number,title,details,expected_value_minor,inquiry_date,created_by,updated_by) VALUES(p_inquiry_id,p_group_id,c.id,v_n,v_title,v_details,v_val,v_date,me,me);
 RETURN p_inquiry_id;
END $_$;

ALTER FUNCTION business.waves_company_inquiry_set(p_group_id uuid, p_inquiry_id uuid, p_client_id uuid, p_data jsonb) OWNER TO postgres;

CREATE FUNCTION business.waves_company_is_blocked(p_group_id uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
 SELECT EXISTS(SELECT 1 FROM business.groups WHERE id=p_group_id AND (suspended_at IS NOT NULL OR slot_lapsed_at IS NOT NULL));
$$;

ALTER FUNCTION business.waves_company_is_blocked(p_group_id uuid) OWNER TO postgres;

CREATE FUNCTION business.waves_company_is_helper(p_group_id uuid, p_helper_ids uuid[]) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
 SELECT EXISTS(SELECT 1 FROM business.group_members me JOIN business.groups g ON g.id=me.group_id
 WHERE me.group_id=p_group_id AND g.type='company' AND g.deleted_at IS NULL AND me.id=ANY(p_helper_ids)
 AND me.profile_id=public.waves_current_profile_id() AND me.left_at IS NULL AND me.removed_at IS NULL AND me.merged_into_member_id IS NULL)
 AND business.waves_two_step_ok(p_group_id);
$$;

ALTER FUNCTION business.waves_company_is_helper(p_group_id uuid, p_helper_ids uuid[]) OWNER TO postgres;

CREATE FUNCTION business.waves_company_leave_balance(p_group_id uuid, p_member_id uuid, p_type_id uuid, p_as_of date, p_exclude uuid DEFAULT NULL::uuid, p_extra_start date DEFAULT NULL::date, p_extra_days numeric DEFAULT 0) RETURNS numeric
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
DECLARE t business.company_leave_types; v_join date; v_first int; v_last int; fy int; ly int; y int;
 m_from int; m_to int; acc numeric; used numeric; closing numeric:=0; carried numeric:=0; v_out numeric:=0;
BEGIN
 SELECT * INTO t FROM business.company_leave_types WHERE id=p_type_id AND group_id=p_group_id;
 IF NOT FOUND THEN RETURN NULL; END IF;
 SELECT coalesce((SELECT joined_on FROM business.company_member_dates WHERE group_id=p_group_id AND member_id=p_member_id AND deleted_at IS NULL),
  (SELECT business.waves_company_day_at(p_group_id,created_at) FROM business.group_members WHERE id=p_member_id AND group_id=p_group_id)) INTO v_join;
 IF v_join IS NULL THEN RETURN NULL; END IF;
 v_first:=extract(year FROM v_join)::int*12+extract(month FROM v_join)::int-1+CASE WHEN extract(day FROM v_join)>15 THEN 1 ELSE 0 END;
 v_last:=extract(year FROM p_as_of)::int*12+extract(month FROM p_as_of)::int-1;
 fy:=v_first/12; ly:=greatest(fy,extract(year FROM p_as_of)::int);
 FOR y IN fy..ly LOOP
  m_from:=greatest(v_first,y*12); m_to:=least(v_last,y*12+11);
  acc:=CASE WHEN m_to>=m_from THEN t.accrual_days_per_month*(m_to-m_from+1) ELSE 0 END;
  IF t.annual_cap IS NOT NULL THEN acc:=least(acc,t.annual_cap); END IF;
  SELECT coalesce(sum(CASE WHEN half_day THEN 0.5 ELSE end_day-start_day+1 END),0) INTO used FROM business.company_leave
   WHERE group_id=p_group_id AND member_id=p_member_id AND leave_type_id=p_type_id AND status='approved' AND deleted_at IS NULL
   AND id IS DISTINCT FROM p_exclude
   AND extract(year FROM start_day)::int*12+extract(month FROM start_day)::int-1<=v_last
   AND greatest(fy,extract(year FROM start_day)::int)=y;
  IF p_extra_start IS NOT NULL AND extract(year FROM p_extra_start)::int*12+extract(month FROM p_extra_start)::int-1<=v_last AND greatest(fy,extract(year FROM p_extra_start)::int)=y THEN used:=used+p_extra_days; END IF;
  closing:=carried+acc-used; v_out:=closing;
  carried:=CASE WHEN NOT t.carry_forward THEN 0 WHEN closing>0 THEN least(closing,coalesce(t.carry_forward_cap,closing)) ELSE closing END;
 END LOOP;
 RETURN v_out;
END $$;

ALTER FUNCTION business.waves_company_leave_balance(p_group_id uuid, p_member_id uuid, p_type_id uuid, p_as_of date, p_exclude uuid, p_extra_start date, p_extra_days numeric) OWNER TO postgres;

CREATE FUNCTION business.waves_company_leave_check(p_group_id uuid, p_member_id uuid, p_type_id uuid, p_start date, p_end date, p_half boolean, p_exclude uuid) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
DECLARE t business.company_leave_types; v_bal numeric; v_days numeric:=CASE WHEN p_half THEN 0.5 ELSE p_end-p_start+1 END; m int; v_to int;
BEGIN
 IF p_type_id IS NULL THEN RETURN; END IF; -- "Unspecified" leave is never deducted
 SELECT * INTO t FROM business.company_leave_types WHERE id=p_type_id AND group_id=p_group_id;
 IF NOT FOUND OR t.allow_overdraw THEN RETURN; END IF;
 SELECT greatest(extract(year FROM p_end)::int,coalesce(max(extract(year FROM start_day)::int),0))*12+11 INTO v_to FROM business.company_leave
  WHERE group_id=p_group_id AND member_id=p_member_id AND leave_type_id=p_type_id AND status='approved' AND deleted_at IS NULL AND id IS DISTINCT FROM p_exclude;
 FOR m IN (extract(year FROM p_start)::int*12+extract(month FROM p_start)::int-1)..v_to LOOP
  v_bal:=business.waves_company_leave_balance(p_group_id,p_member_id,p_type_id,make_date(m/12,m%12+1,1),p_exclude,p_start,v_days);
  IF v_bal IS NULL OR v_bal<0 THEN RAISE EXCEPTION 'INSUFFICIENT_BALANCE: short by % days', coalesce(-v_bal,v_days) USING ERRCODE='check_violation'; END IF;
 END LOOP;
END $$;

ALTER FUNCTION business.waves_company_leave_check(p_group_id uuid, p_member_id uuid, p_type_id uuid, p_start date, p_end date, p_half boolean, p_exclude uuid) OWNER TO postgres;

CREATE FUNCTION business.waves_company_leave_decide(p_group_id uuid, p_id uuid, p_approve boolean, p_note text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
DECLARE v_me uuid; r business.company_leave; v_note text:=nullif(btrim(coalesce(p_note,'')),''); v_to text;
BEGIN
 v_me:=business.waves_company_actor(p_group_id);
 IF p_approve IS NULL THEN RAISE EXCEPTION 'INVALID_DATA: decision'; END IF;
 v_to:=CASE WHEN p_approve THEN 'approved' ELSE 'rejected' END;
 IF length(coalesce(v_note,''))>200 THEN RAISE EXCEPTION 'INVALID_DATA: note'; END IF;
 SELECT * INTO r FROM business.company_leave WHERE id=p_id AND group_id=p_group_id AND deleted_at IS NULL FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 IF r.member_id=v_me OR NOT (business.is_group_admin(p_group_id) OR business.waves_company_team(p_group_id,r.member_id)) THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 IF r.status=v_to THEN RETURN; END IF; -- a retried decision
 IF r.status<>'pending' THEN RAISE EXCEPTION 'INVALID_DATA: already decided'; END IF;
 IF NOT EXISTS(SELECT 1 FROM business.group_members WHERE id=r.member_id AND left_at IS NULL AND removed_at IS NULL AND merged_into_member_id IS NULL) THEN RAISE EXCEPTION 'UNKNOWN_MEMBER' USING ERRCODE='insufficient_privilege'; END IF;
 IF p_approve THEN
  PERFORM 1 FROM business.group_members WHERE id=r.member_id FOR UPDATE; -- serialise concurrent approvals for this person
  PERFORM business.waves_company_leave_check(p_group_id,r.member_id,r.leave_type_id,r.start_day,r.end_day,r.half_day,r.id);
 END IF;
 UPDATE business.company_leave SET status=v_to,decided_by=v_me,decision_note=v_note,updated_at=now() WHERE id=r.id;
END $$;

ALTER FUNCTION business.waves_company_leave_decide(p_group_id uuid, p_id uuid, p_approve boolean, p_note text) OWNER TO postgres;

CREATE FUNCTION business.waves_company_leave_remove(p_group_id uuid, p_id uuid) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
DECLARE v_me uuid; r business.company_leave;
BEGIN
 v_me:=business.waves_company_actor(p_group_id);
 SELECT * INTO r FROM business.company_leave WHERE id=p_id AND group_id=p_group_id AND deleted_at IS NULL FOR UPDATE;
 IF NOT FOUND THEN RETURN; END IF;
 IF NOT (business.is_group_admin(p_group_id) OR business.waves_company_team(p_group_id,r.member_id) OR (r.member_id=v_me AND r.status='pending')) THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 UPDATE business.company_leave SET deleted_at=now(),updated_at=now() WHERE id=r.id;
END $$;

ALTER FUNCTION business.waves_company_leave_remove(p_group_id uuid, p_id uuid) OWNER TO postgres;

CREATE FUNCTION business.waves_company_leave_set(p_group_id uuid, p_id uuid, p_member_id uuid, p_start date, p_end date, p_half boolean, p_kind text, p_reason text, p_leave_type_id uuid DEFAULT NULL::uuid) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
DECLARE v_me uuid; v_reason text:=nullif(btrim(coalesce(p_reason,'')),''); v_boss boolean; v_role text; v_kind text:=p_kind; v_status text; r business.company_leave; t business.company_leave_types; v_join date;
BEGIN
 v_me:=business.waves_company_actor(p_group_id);
 v_boss:=business.is_group_admin(p_group_id) OR business.waves_company_team(p_group_id,p_member_id);
 IF (SELECT role::text FROM business.group_members WHERE id=v_me)='vendor' THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 IF p_member_id IS DISTINCT FROM v_me AND NOT v_boss THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 SELECT * INTO r FROM business.company_leave WHERE id=p_id FOR UPDATE;
 IF FOUND THEN
  IF r.group_id=p_group_id AND r.created_by=v_me AND r.member_id=p_member_id THEN RETURN; END IF; -- a retried request
  RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege';
 END IF;
 IF p_leave_type_id IS NOT NULL THEN
  SELECT * INTO t FROM business.company_leave_types WHERE id=p_leave_type_id AND group_id=p_group_id AND deleted_at IS NULL AND active;
  IF NOT FOUND THEN RAISE EXCEPTION 'INVALID_DATA: leave type'; END IF;
  v_kind:=t.kind;
 END IF;
 IF v_kind IS NULL OR v_kind NOT IN ('casual','sick','other') THEN RAISE EXCEPTION 'INVALID_DATA: kind'; END IF;
 -- No type named: use the active type of the same kind so the balance still applies; refuse if the company has types but none fits.
 IF p_leave_type_id IS NULL THEN
  SELECT id INTO p_leave_type_id FROM business.company_leave_types WHERE group_id=p_group_id AND deleted_at IS NULL AND active AND kind=v_kind ORDER BY created_at,id LIMIT 1;
  IF p_leave_type_id IS NULL AND EXISTS(SELECT 1 FROM business.company_leave_types WHERE group_id=p_group_id AND deleted_at IS NULL) THEN RAISE EXCEPTION 'INVALID_DATA: leave type'; END IF;
 END IF;
 IF length(coalesce(v_reason,''))>200 THEN RAISE EXCEPTION 'INVALID_DATA: reason'; END IF;
 IF p_start IS NULL OR p_end IS NULL OR p_end<p_start OR p_end-p_start>59 OR p_end>current_date+366 THEN RAISE EXCEPTION 'INVALID_DATA: day'; END IF;
 -- Leave may go back to the day the person joined (their employment start), never before it.
 SELECT coalesce((SELECT joined_on FROM business.company_member_dates WHERE group_id=p_group_id AND member_id=p_member_id AND deleted_at IS NULL),
  (SELECT business.waves_company_day_at(p_group_id,created_at) FROM business.group_members WHERE id=p_member_id AND group_id=p_group_id)) INTO v_join;
 IF v_join IS NULL OR p_start<v_join THEN RAISE EXCEPTION 'INVALID_DATA: before joining'; END IF;
 IF coalesce(p_half,false) AND p_start<>p_end THEN RAISE EXCEPTION 'INVALID_DATA: half day'; END IF;
 SELECT role::text INTO v_role FROM business.group_members WHERE id=p_member_id AND group_id=p_group_id AND left_at IS NULL AND removed_at IS NULL AND merged_into_member_id IS NULL;
 IF v_role IS NULL OR (v_role='admin' AND p_member_id<>v_me) THEN RAISE EXCEPTION 'UNKNOWN_MEMBER' USING ERRCODE='insufficient_privilege'; END IF;
 IF EXISTS(SELECT 1 FROM business.company_leave WHERE group_id=p_group_id AND member_id=p_member_id AND deleted_at IS NULL AND status IN ('pending','approved') AND start_day<=p_end AND end_day>=p_start) THEN RAISE EXCEPTION 'INVALID_DATA: overlap'; END IF;
 v_status:=CASE WHEN p_member_id=v_me AND v_role<>'admin' THEN 'pending' ELSE 'approved' END;
 IF v_status='approved' THEN
  PERFORM 1 FROM business.group_members WHERE id=p_member_id FOR UPDATE; -- serialise balance checks per person
  PERFORM business.waves_company_leave_check(p_group_id,p_member_id,p_leave_type_id,p_start,p_end,coalesce(p_half,false),NULL);
 END IF;
 INSERT INTO business.company_leave(id,group_id,member_id,start_day,end_day,half_day,kind,reason,status,decided_by,created_by,leave_type_id)
 VALUES(p_id,p_group_id,p_member_id,p_start,p_end,coalesce(p_half,false),v_kind,v_reason,v_status,
  CASE WHEN v_status='pending' THEN NULL ELSE v_me END,v_me,p_leave_type_id);
END $$;

ALTER FUNCTION business.waves_company_leave_set(p_group_id uuid, p_id uuid, p_member_id uuid, p_start date, p_end date, p_half boolean, p_kind text, p_reason text, p_leave_type_id uuid) OWNER TO postgres;

CREATE FUNCTION business.waves_company_leave_type_remove(p_group_id uuid, p_id uuid) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
BEGIN
 PERFORM business.waves_company_actor(p_group_id);
 IF NOT business.is_group_admin(p_group_id) THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 UPDATE business.company_leave_types SET deleted_at=now(),updated_at=now() WHERE id=p_id AND group_id=p_group_id AND deleted_at IS NULL;
END $$;

ALTER FUNCTION business.waves_company_leave_type_remove(p_group_id uuid, p_id uuid) OWNER TO postgres;

CREATE FUNCTION business.waves_company_leave_type_set(p_group_id uuid, p_id uuid, p_name text, p_accrual numeric, p_carry boolean, p_carry_cap numeric, p_annual_cap numeric, p_paid boolean, p_allow_overdraw boolean, p_active boolean) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
DECLARE v_name text:=btrim(coalesce(p_name,'')); r business.company_leave_types;
BEGIN
 PERFORM business.waves_company_actor(p_group_id);
 IF NOT business.is_group_admin(p_group_id) THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 IF v_name='' OR length(v_name)>40 THEN RAISE EXCEPTION 'INVALID_DATA: name'; END IF;
 IF p_accrual IS NULL OR p_accrual<0 OR p_accrual>5 OR p_accrual*4<>trunc(p_accrual*4) THEN RAISE EXCEPTION 'INVALID_DATA: accrual'; END IF;
 IF p_carry IS NULL OR p_paid IS NULL OR p_allow_overdraw IS NULL OR p_active IS NULL THEN RAISE EXCEPTION 'INVALID_DATA: setting'; END IF;
 IF p_carry_cap<0 OR p_carry_cap>366 OR p_annual_cap<0 OR p_annual_cap>366 THEN RAISE EXCEPTION 'INVALID_DATA: cap'; END IF;
 IF EXISTS(SELECT 1 FROM business.company_leave_types WHERE group_id=p_group_id AND lower(name)=lower(v_name) AND deleted_at IS NULL AND id<>p_id) THEN RAISE EXCEPTION 'INVALID_DATA: name taken'; END IF;
 SELECT * INTO r FROM business.company_leave_types WHERE id=p_id FOR UPDATE;
 IF FOUND THEN
  IF r.group_id<>p_group_id THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
  UPDATE business.company_leave_types SET name=v_name,accrual_days_per_month=p_accrual,carry_forward=p_carry,carry_forward_cap=CASE WHEN p_carry THEN p_carry_cap END,
   annual_cap=p_annual_cap,paid=p_paid,allow_overdraw=p_allow_overdraw,active=p_active,deleted_at=NULL,updated_at=now() WHERE id=p_id;
 ELSE
  INSERT INTO business.company_leave_types(id,group_id,name,accrual_days_per_month,carry_forward,carry_forward_cap,annual_cap,paid,allow_overdraw,active,starts_on)
  VALUES(p_id,p_group_id,v_name,p_accrual,p_carry,CASE WHEN p_carry THEN p_carry_cap END,p_annual_cap,p_paid,p_allow_overdraw,p_active,business.waves_company_day_at(p_group_id,now()));
 END IF;
END $$;

ALTER FUNCTION business.waves_company_leave_type_set(p_group_id uuid, p_id uuid, p_name text, p_accrual numeric, p_carry boolean, p_carry_cap numeric, p_annual_cap numeric, p_paid boolean, p_allow_overdraw boolean, p_active boolean) OWNER TO postgres;

CREATE FUNCTION business.waves_company_leave_types_seed(p_group_id uuid) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
BEGIN
 IF EXISTS(SELECT 1 FROM business.company_leave_types WHERE group_id=p_group_id) THEN RETURN; END IF;
 INSERT INTO business.company_leave_types(group_id,name,kind,accrual_days_per_month,carry_forward,paid,starts_on)
 SELECT g.id,v.name,v.kind,1,v.carry,g.company_paid_leave,business.waves_company_day_at(g.id,now()) FROM business.groups g,
  (VALUES ('Casual','casual',true),('Sick','sick',false)) AS v(name,kind,carry) WHERE g.id=p_group_id;
END $$;

ALTER FUNCTION business.waves_company_leave_types_seed(p_group_id uuid) OWNER TO postgres;

CREATE FUNCTION business.waves_company_leave_types_seed_trg() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
BEGIN
 PERFORM business.waves_company_leave_types_seed(NEW.id);
 RETURN NEW;
END $$;

ALTER FUNCTION business.waves_company_leave_types_seed_trg() OWNER TO postgres;

CREATE FUNCTION business.waves_company_legacy_write_guard() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
BEGIN
 IF business.waves_is_company(NEW.group_id) THEN
  RAISE EXCEPTION 'COMPANY_GROUP: use company entries' USING ERRCODE = 'check_violation';
 END IF;
 RETURN NEW;
END $$;

ALTER FUNCTION business.waves_company_legacy_write_guard() OWNER TO postgres;

CREATE FUNCTION business.waves_company_lifecycle_guard() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
BEGIN
 -- A deleted account has its own last-owner check, waves_company_owner_erase_guard, which names the business.
 IF current_setting('waves.account_erasure',true)='on' THEN RETURN NEW; END IF;
 IF NOT business.waves_is_company(NEW.group_id) THEN RETURN NEW; END IF;
 IF OLD.role::text='admin' AND OLD.left_at IS NULL AND OLD.removed_at IS NULL
  AND (NEW.left_at IS NOT NULL OR NEW.removed_at IS NOT NULL OR NEW.role IS DISTINCT FROM OLD.role) THEN
  PERFORM 1 FROM business.groups WHERE id=NEW.group_id FOR UPDATE;
  IF NOT EXISTS(SELECT 1 FROM business.group_members o WHERE o.group_id=NEW.group_id AND o.id<>NEW.id AND o.role::text='admin'
     AND o.profile_id IS NOT NULL AND o.left_at IS NULL AND o.removed_at IS NULL)
   AND EXISTS(SELECT 1 FROM business.group_members o WHERE o.group_id=NEW.group_id AND o.id<>NEW.id
     AND o.profile_id IS NOT NULL AND o.left_at IS NULL AND o.removed_at IS NULL) THEN
   RAISE EXCEPTION 'LAST_OWNER: make someone else an owner first' USING ERRCODE='check_violation';
  END IF;
 END IF;
 IF OLD.role::text='vendor' AND OLD.left_at IS NULL AND NEW.left_at IS NULL AND NEW.role IS DISTINCT FROM OLD.role THEN
  RAISE EXCEPTION 'VENDOR_ROLE: remove the vendor and invite them as staff' USING ERRCODE='check_violation';
 END IF;
 RETURN NEW;
END $$;

ALTER FUNCTION business.waves_company_lifecycle_guard() OWNER TO postgres;

CREATE FUNCTION business.waves_company_log_append_only() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
BEGIN RAISE EXCEPTION 'LOG_APPEND_ONLY' USING ERRCODE='insufficient_privilege'; END $$;

ALTER FUNCTION business.waves_company_log_append_only() OWNER TO postgres;

CREATE FUNCTION business.waves_company_logo_admin_only() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
BEGIN
  IF NEW.type = 'company'
     AND public.waves_current_profile_id() IS NOT NULL
     AND NOT business.is_group_admin(NEW.id) THEN
    RAISE EXCEPTION 'NOT_AN_ADMIN: only an admin changes the company logo'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN NEW;
END
$$;

ALTER FUNCTION business.waves_company_logo_admin_only() OWNER TO postgres;

CREATE FUNCTION business.waves_company_manager_ok(p_group_id uuid, p_member_id uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
 SELECT EXISTS(SELECT 1 FROM business.group_members WHERE id=p_member_id AND group_id=p_group_id AND role::text='manager' AND left_at IS NULL AND removed_at IS NULL AND merged_into_member_id IS NULL AND business.waves_two_step_ok(p_group_id)) $$;

ALTER FUNCTION business.waves_company_manager_ok(p_group_id uuid, p_member_id uuid) OWNER TO postgres;

CREATE FUNCTION business.waves_company_market_owner(p_group_id uuid, p_write boolean DEFAULT false) RETURNS uuid
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
DECLARE me uuid; rl text;
BEGIN
 IF public.waves_agent_client_id() IS NOT NULL THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 SELECT * INTO me,rl FROM business.waves_company_vendor_role(p_group_id);
 IF rl IS DISTINCT FROM 'admin' THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 IF p_write AND business.waves_company_is_blocked(p_group_id) THEN RAISE EXCEPTION 'COMPANY_BLOCKED' USING ERRCODE='insufficient_privilege'; END IF;
 RETURN me;
END $$;

ALTER FUNCTION business.waves_company_market_owner(p_group_id uuid, p_write boolean) OWNER TO postgres;

CREATE FUNCTION business.waves_company_member_add(p_group_id uuid, p_member_id uuid, p_data jsonb) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
DECLARE actor uuid; manager uuid; r business.group_members%ROWTYPE;
BEGIN
 actor:=business.waves_company_actor(p_group_id);
 PERFORM 1 FROM business.groups WHERE id=p_group_id FOR UPDATE;
 IF NOT EXISTS(SELECT 1 FROM business.group_members WHERE id=actor AND role::text IN ('admin','manager')) THEN RAISE EXCEPTION 'ADMIN_ONLY' USING ERRCODE='insufficient_privilege'; END IF;
 IF p_member_id IS NULL OR jsonb_typeof(p_data) IS DISTINCT FROM 'object' OR EXISTS(SELECT 1 FROM jsonb_object_keys(p_data) k WHERE k NOT IN ('name','managerId','projectIds')) OR coalesce(length(btrim(p_data->>'name')),0) NOT BETWEEN 1 AND 120 THEN RAISE EXCEPTION 'INVALID_DATA'; END IF;
 manager:=CASE WHEN business.is_group_admin(p_group_id) THEN (p_data->>'managerId')::uuid ELSE actor END;
 SELECT * INTO r FROM business.group_members WHERE id=p_member_id;
 IF FOUND THEN
  IF r.group_id=p_group_id AND r.manager_id IS NOT DISTINCT FROM manager AND r.ghost_name=btrim(p_data->>'name') AND business.waves_company_detail(p_group_id,r.id)
   AND ARRAY(SELECT project_id FROM business.company_project_members WHERE member_id=r.id AND deleted_at IS NULL ORDER BY 1)=ARRAY(SELECT DISTINCT value::uuid FROM jsonb_array_elements_text(coalesce(p_data->'projectIds','[]')) ORDER BY 1) THEN RETURN r.id; END IF;
  RAISE EXCEPTION 'IDEMPOTENCY_CONFLICT';
 END IF;
 INSERT INTO business.group_members(id,group_id,ghost_name,role,joined_via,manager_id) VALUES(p_member_id,p_group_id,btrim(p_data->>'name'),'member','ghost',manager);
 PERFORM business.waves_company_member_projects_set(p_member_id,ARRAY(SELECT value::uuid FROM jsonb_array_elements_text(coalesce(p_data->'projectIds','[]'))));
 RETURN p_member_id;
END $$;

ALTER FUNCTION business.waves_company_member_add(p_group_id uuid, p_member_id uuid, p_data jsonb) OWNER TO postgres;

CREATE FUNCTION business.waves_company_member_assign(p_member_id uuid, p_manager_id uuid, p_reason text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
DECLARE g uuid;
BEGIN
 SELECT group_id INTO g FROM business.group_members WHERE id=p_member_id;
 PERFORM business.waves_company_actor(g);
 PERFORM 1 FROM business.groups WHERE id=g FOR UPDATE;
 IF NOT business.is_group_admin(g) THEN RAISE EXCEPTION 'ADMIN_ONLY' USING ERRCODE='insufficient_privilege'; END IF;
 -- The reason is optional (an owner may note why); a note is capped.
 IF length(btrim(coalesce(p_reason,''))) > 500 THEN RAISE EXCEPTION 'REASON_TOO_LONG'; END IF;
 UPDATE business.group_members SET manager_id=p_manager_id,updated_at=now() WHERE id=p_member_id AND role::text='member' AND left_at IS NULL AND removed_at IS NULL;
 IF NOT FOUND THEN RAISE EXCEPTION 'UNKNOWN_MEMBER'; END IF;
 -- History follows the current team: re-stamp it so the new manager's next pull receives it.
 UPDATE business.company_entry_attachments a SET updated_at=now() FROM business.company_entries e WHERE a.entry_id=e.id AND e.member_id=p_member_id;
 -- The new manager's next pull also needs the person's sites, the sites' definitions and any split wage lines.
 UPDATE business.company_project_members SET updated_at=now() WHERE member_id=p_member_id;
 UPDATE business.company_wage_splits s SET updated_at=now() FROM business.company_entries e WHERE s.entry_id=e.id AND e.member_id=p_member_id;
 UPDATE business.company_projects p SET updated_at=now() WHERE p.deleted_at IS NULL AND (p.id IN (SELECT project_id FROM business.company_project_members WHERE member_id=p_member_id AND deleted_at IS NULL) OR p.id IN (SELECT s2.project_id FROM business.company_wage_splits s2 JOIN business.company_entries e2 ON e2.id=s2.entry_id WHERE e2.member_id=p_member_id));
 PERFORM set_config('waves.company_restamp',p_member_id::text,true);
 UPDATE business.company_entries SET updated_at=updated_at WHERE member_id=p_member_id;
 PERFORM set_config('waves.company_restamp','',true);
END $$;

ALTER FUNCTION business.waves_company_member_assign(p_member_id uuid, p_manager_id uuid, p_reason text) OWNER TO postgres;

CREATE FUNCTION business.waves_company_member_name(p_member_id uuid) RETURNS text
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
  SELECT COALESCE(NULLIF(p.display_name, ''), m.ghost_name, '')
    FROM business.group_members m LEFT JOIN public.profiles p ON p.id = m.profile_id
   WHERE m.id = p_member_id;
$$;

ALTER FUNCTION business.waves_company_member_name(p_member_id uuid) OWNER TO postgres;

CREATE FUNCTION business.waves_company_member_ok(p_group_id uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
 SELECT (SELECT EXISTS(SELECT 1 FROM business.group_members me JOIN business.groups g ON g.id=me.group_id
 WHERE me.group_id=p_group_id AND g.type='company' AND g.deleted_at IS NULL
 AND me.profile_id=public.waves_current_profile_id() AND me.left_at IS NULL AND me.removed_at IS NULL AND me.merged_into_member_id IS NULL))
  AND business.waves_two_step_ok(p_group_id);
$$;

ALTER FUNCTION business.waves_company_member_ok(p_group_id uuid) OWNER TO postgres;

CREATE FUNCTION business.waves_company_member_projects_set(p_member_id uuid, p_project_ids uuid[]) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
DECLARE g uuid;
BEGIN
 SELECT group_id INTO g FROM business.group_members WHERE id=p_member_id;
 PERFORM business.waves_company_actor(g);
 PERFORM 1 FROM business.groups WHERE id=g FOR UPDATE;
 IF NOT business.is_group_admin(g) AND NOT business.waves_company_team(g,p_member_id) THEN RAISE EXCEPTION 'ADMIN_ONLY' USING ERRCODE='insufficient_privilege'; END IF;
 IF EXISTS(SELECT 1 FROM unnest(p_project_ids) AS u(pid) WHERE NOT EXISTS(SELECT 1 FROM business.company_projects p WHERE p.id=u.pid AND p.group_id=g AND p.archived_at IS NULL AND p.deleted_at IS NULL)) THEN RAISE EXCEPTION 'INVALID_PROJECT'; END IF;
 UPDATE business.company_project_members SET deleted_at=now(),updated_at=now() WHERE member_id=p_member_id AND deleted_at IS NULL AND NOT(project_id=ANY(coalesce(p_project_ids,'{}'::uuid[])));
 INSERT INTO business.company_project_members(group_id,project_id,member_id)
 SELECT g,id,p_member_id FROM (SELECT DISTINCT unnest(p_project_ids) id) s
 ON CONFLICT(project_id,member_id) DO UPDATE SET deleted_at=NULL,updated_at=now();
END $$;

ALTER FUNCTION business.waves_company_member_projects_set(p_member_id uuid, p_project_ids uuid[]) OWNER TO postgres;

CREATE FUNCTION business.waves_company_member_rate_set(p_group_id uuid, p_member_id uuid, p_daily_rate_minor bigint, p_pay_type text DEFAULT NULL::text, p_pay_amount_minor bigint DEFAULT NULL::bigint, p_hourly_rate_minor bigint DEFAULT NULL::bigint, p_ot_rate_minor bigint DEFAULT NULL::bigint) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
BEGIN
 PERFORM business.waves_company_actor(p_group_id);
 IF NOT business.is_group_admin(p_group_id) AND NOT business.waves_company_team(p_group_id,p_member_id) THEN RAISE EXCEPTION 'ADMIN_ONLY' USING ERRCODE='insufficient_privilege'; END IF;
 IF p_pay_type IS NOT NULL AND p_pay_type NOT IN ('daily','weekly','monthly','hourly','piece') THEN RAISE EXCEPTION 'INVALID_DATA: pay type'; END IF;
 IF least(coalesce(p_pay_amount_minor,0),coalesce(p_hourly_rate_minor,0),coalesce(p_ot_rate_minor,0),coalesce(p_daily_rate_minor,0))<0 OR greatest(coalesce(p_pay_amount_minor,0),coalesce(p_hourly_rate_minor,0),coalesce(p_ot_rate_minor,0),coalesce(p_daily_rate_minor,0))>100000000000 THEN RAISE EXCEPTION 'INVALID_RATE'; END IF;
 UPDATE business.group_members SET daily_rate_minor=p_daily_rate_minor,
  pay_type=coalesce(p_pay_type,pay_type), pay_amount_minor=CASE WHEN p_pay_type IS NOT NULL THEN p_pay_amount_minor ELSE pay_amount_minor END,
  hourly_rate_minor=coalesce(p_hourly_rate_minor,hourly_rate_minor), ot_rate_minor=coalesce(p_ot_rate_minor,ot_rate_minor), updated_at=now()
 WHERE id=p_member_id AND group_id=p_group_id AND left_at IS NULL;
 IF NOT FOUND THEN RAISE EXCEPTION 'UNKNOWN_MEMBER' USING ERRCODE='insufficient_privilege'; END IF;
END $$;

ALTER FUNCTION business.waves_company_member_rate_set(p_group_id uuid, p_member_id uuid, p_daily_rate_minor bigint, p_pay_type text, p_pay_amount_minor bigint, p_hourly_rate_minor bigint, p_ot_rate_minor bigint) OWNER TO postgres;

CREATE FUNCTION business.waves_company_membership_insert_guard() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
BEGIN
 IF current_user IN ('anon','authenticated') AND NEW.daily_rate_minor IS NOT NULL THEN
  RAISE EXCEPTION 'FORBIDDEN_COLUMN: use company member rate RPC' USING ERRCODE = 'insufficient_privilege';
 END IF;
 RETURN NEW;
END $$;

ALTER FUNCTION business.waves_company_membership_insert_guard() OWNER TO postgres;

CREATE FUNCTION business.waves_company_mileage_rate_set(p_group_id uuid, p_member_id uuid, p_rate_minor bigint) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
BEGIN
 PERFORM business.waves_company_actor(p_group_id);
 IF NOT business.is_group_admin(p_group_id) AND NOT business.waves_company_team(p_group_id,p_member_id) THEN RAISE EXCEPTION 'ADMIN_ONLY' USING ERRCODE='insufficient_privilege'; END IF;
 IF NOT EXISTS(SELECT 1 FROM business.groups WHERE id=p_group_id AND deleted_at IS NULL) THEN RAISE EXCEPTION 'GROUP_DELETED' USING ERRCODE='check_violation'; END IF;
 IF p_rate_minor<0 THEN RAISE EXCEPTION 'INVALID_RATE: mileage rate must be nonnegative' USING ERRCODE='check_violation'; END IF;
 IF p_member_id IS NULL THEN
  UPDATE business.groups SET company_default_mileage_rate_minor=p_rate_minor,updated_at=now() WHERE id=p_group_id;
 ELSE
  UPDATE business.group_members SET mileage_rate_minor=p_rate_minor,updated_at=now() WHERE id=p_member_id AND group_id=p_group_id AND left_at IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'UNKNOWN_MEMBER' USING ERRCODE='insufficient_privilege'; END IF;
 END IF;
END $$;

ALTER FUNCTION business.waves_company_mileage_rate_set(p_group_id uuid, p_member_id uuid, p_rate_minor bigint) OWNER TO postgres;

CREATE FUNCTION business.waves_company_no_fold() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
BEGIN
 IF NEW.merged_into_member_id IS DISTINCT FROM OLD.merged_into_member_id AND business.waves_is_company(NEW.group_id) THEN
  RAISE EXCEPTION 'COMPANY_GROUP: members cannot be merged in a company group' USING ERRCODE = 'check_violation';
 END IF;
 RETURN NEW;
END $$;

ALTER FUNCTION business.waves_company_no_fold() OWNER TO postgres;

CREATE FUNCTION business.waves_company_no_vendor_entries() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
BEGIN
 IF EXISTS(SELECT 1 FROM business.group_members WHERE role::text='vendor' AND id IN (NEW.member_id,NEW.created_by)) THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 RETURN NEW;
END $$;

ALTER FUNCTION business.waves_company_no_vendor_entries() OWNER TO postgres;

CREATE FUNCTION business.waves_company_notify(p_group_id uuid, p_members uuid[], p_actor_member uuid, p_kind text, p_title text, p_body text, p_facts jsonb, p_key text, p_url text DEFAULT NULL::text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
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
    (SELECT m.profile_id FROM business.group_members m WHERE m.id = p_actor_member));

  SELECT g.name INTO v_group_name FROM business.groups g WHERE g.id = p_group_id;
  SELECT p.display_name INTO v_actor_name FROM public.profiles p WHERE p.id = v_actor;

  FOR r IN
    SELECT DISTINCT m.profile_id
      FROM business.group_members m
     WHERE m.group_id = p_group_id
       AND m.id = ANY(p_members)
       AND m.profile_id IS NOT NULL
       AND m.left_at IS NULL AND m.removed_at IS NULL AND m.merged_into_member_id IS NULL
       AND m.profile_id IS DISTINCT FROM v_actor
  LOOP
    PERFORM business.waves_notify(
      r.profile_id, p_group_id, p_kind, p_title, p_body,
      COALESCE(p_url, 'waves://group/' || p_group_id::text),
      jsonb_build_object('group', COALESCE(v_group_name, ''), 'counterparty', COALESCE(v_actor_name, ''))
        || COALESCE(p_facts, '{}'::jsonb),
      p_key || ':' || r.profile_id::text);
  END LOOP;
END
$$;

ALTER FUNCTION business.waves_company_notify(p_group_id uuid, p_members uuid[], p_actor_member uuid, p_kind text, p_title text, p_body text, p_facts jsonb, p_key text, p_url text) OWNER TO postgres;

CREATE FUNCTION business.waves_company_notify_trigger() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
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
  v_staff  uuid;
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
          v_name := business.waves_company_member_name(NEW.member_id);
          PERFORM business.waves_company_notify(NEW.group_id,
            business.waves_company_approvers(NEW.group_id, NEW.member_id), NEW.created_by,
            'company_leave_requested', v_name || ' asked for leave', 'Tap to review',
            jsonb_build_object('name', v_name), 'company_leave_requested:' || NEW.id || ':' || NEW.updated_seq);
        END IF;
      ELSE
        v_kind := CASE NEW.status WHEN 'approved' THEN 'company_leave_approved' ELSE 'company_leave_rejected' END;
        PERFORM business.waves_company_notify(NEW.group_id, ARRAY[NEW.member_id], NEW.decided_by, v_kind,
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
          v_name := business.waves_company_member_name(NEW.member_id);
          PERFORM business.waves_company_notify(NEW.group_id,
            business.waves_company_approvers(NEW.group_id, NEW.member_id), NEW.created_by,
            'company_claim_submitted', v_name || ' submitted an expense', 'Waiting for your approval',
            v_facts || jsonb_build_object('name', v_name), 'company_claim_submitted:' || NEW.id || ':' || NEW.updated_seq);
        ELSIF TG_OP = 'UPDATE' THEN
          v_kind := CASE NEW.status WHEN 'approved' THEN 'company_claim_approved' ELSE 'company_claim_rejected' END;
          PERFORM business.waves_company_notify(NEW.group_id, ARRAY[NEW.member_id], NEW.reviewed_by, v_kind,
            CASE NEW.status WHEN 'approved' THEN 'Your expense was approved' ELSE 'Your expense was declined' END,
            v_desc, v_facts, v_kind || ':' || NEW.id || ':' || NEW.updated_seq);
        END IF;
      ELSIF NEW.member_id IS NOT NULL AND NEW.status = 'approved'
            AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'approved')
            AND (NEW.entry_kind IN ('advance', 'wages', 'wage_payment')
                 OR (NEW.entry_kind = 'reimbursement' AND NEW.direction = 'company_to_employee')) THEN
        v_kind := CASE WHEN NEW.entry_kind = 'reimbursement' THEN 'company_claim_reimbursed' ELSE 'company_payment' END;
        PERFORM business.waves_company_notify(NEW.group_id, ARRAY[NEW.member_id], NEW.updated_by, v_kind,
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
        PERFORM business.waves_company_notify(NEW.group_id, v_to, NEW.created_by, 'company_task_assigned',
          'You were given a task', NEW.title, v_facts, 'company_task_assigned:' || NEW.id || ':' || NEW.updated_seq);
      END IF;
      IF TG_OP = 'UPDATE' AND NEW.status IS DISTINCT FROM OLD.status AND NEW.status IN ('done', 'blocked') THEN
        -- Whoever assigned it hears; if that is the assignee themself, the owners do.
        v_kind := 'company_task_' || NEW.status;
        PERFORM business.waves_company_notify(NEW.group_id,
          CASE WHEN NEW.created_by = NEW.member_id THEN business.waves_company_owners(NEW.group_id)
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
        PERFORM business.waves_company_notify(NEW.group_id, v_to, NEW.created_by, 'company_event',
          'Calendar: ' || NEW.title, to_char(NEW.day, 'DD Mon') || COALESCE(' ' || NEW.at_time, ''),
          jsonb_build_object('description', NEW.title), 'company_event:' || NEW.id || ':' || NEW.updated_seq);
      END IF;

    -- estimates and bills --------------------------------------------------
    ELSIF TG_TABLE_NAME = 'company_documents' THEN
      v_facts := jsonb_build_object('description', NEW.customer_name, 'amount', NEW.total_minor::text, 'currency', NEW.currency);
      IF NEW.doc_type = 'estimate' THEN
        v_kind := 'company_estimate_' || NEW.status;
        PERFORM business.waves_company_notify(NEW.group_id,
          ARRAY[NEW.created_by] || business.waves_company_owners(NEW.group_id), NEW.updated_by, v_kind,
          'Estimate ' || NEW.status, NEW.customer_name, v_facts, v_kind || ':' || NEW.id || ':' || NEW.updated_seq);
      ELSE
        PERFORM business.waves_company_notify(NEW.group_id, ARRAY[NEW.created_by], NEW.updated_by,
          'company_bill_paid', 'A bill was paid in full', NEW.customer_name, v_facts,
          'company_bill_paid:' || NEW.id || ':' || NEW.updated_seq);
      END IF;

    -- complaints (tickets) -------------------------------------------------
    ELSIF TG_TABLE_NAME = 'company_tickets' THEN
      v_facts := jsonb_build_object('description', NEW.title);
      IF TG_OP = 'INSERT' OR NEW.assignee_member_id IS DISTINCT FROM OLD.assignee_member_id THEN
        PERFORM business.waves_company_notify(NEW.group_id, ARRAY[NEW.assignee_member_id], NEW.updated_by,
          'company_ticket_assigned', 'A complaint was assigned to you', NEW.title, v_facts,
          'company_ticket_assigned:' || NEW.id || ':' || NEW.updated_seq);
      END IF;
      IF TG_OP = 'UPDATE' AND NEW.status IN ('resolved', 'closed') AND OLD.status NOT IN ('resolved', 'closed') THEN
        PERFORM business.waves_company_notify(NEW.group_id, ARRAY[NEW.created_by], NEW.updated_by,
          'company_ticket_resolved', 'Your complaint was resolved', NEW.title, v_facts,
          'company_ticket_resolved:' || NEW.id || ':' || NEW.updated_seq);
      END IF;

    -- vendors --------------------------------------------------------------
    ELSIF TG_TABLE_NAME = 'company_vendor_entries' THEN
      SELECT v.member_id, v.name, v.added_by INTO v_vendor, v_vname, v_added
        FROM business.company_vendors v WHERE v.id = NEW.vendor_id AND v.deleted_at IS NULL;
      IF FOUND THEN
        v_cur   := (SELECT g.default_currency FROM business.groups g WHERE g.id = NEW.group_id);
        v_facts := jsonb_build_object('amount', NEW.amount::text, 'currency', v_cur, 'name', v_vname);
        -- Who runs this vendor on the company side: every owner and whoever added the vendor.
        v_to    := business.waves_company_owners(NEW.group_id)
                   || ARRAY(SELECT m.id FROM business.group_members m WHERE m.id = v_added AND m.role::text = 'manager');
        v_link  := 'waves://group/' || NEW.group_id::text || '/company-vendor-line?entryId=' || NEW.id::text;
        IF TG_OP = 'INSERT' THEN
          IF NEW.kind = 'bill' THEN
            PERFORM business.waves_company_notify(NEW.group_id, v_to, NEW.created_by,
              'company_vendor_bill_submitted', v_vname || ' sent a bill', 'Waiting for your confirmation', v_facts,
              'company_vendor_bill_submitted:' || NEW.id || ':' || NEW.updated_seq, v_link);
          ELSIF v_vendor IS NOT NULL THEN
            PERFORM business.waves_company_notify(NEW.group_id, ARRAY[v_vendor], NEW.created_by,
              'company_vendor_payment', 'A payment was recorded for you', 'Tap to open',
              v_facts, 'company_vendor_payment:' || NEW.id);
          END IF;
        ELSE
          IF NEW.kind = 'bill' AND OLD.status IS DISTINCT FROM NEW.status AND NEW.status IN ('approved', 'rejected') AND v_vendor IS NOT NULL THEN
            v_kind := CASE NEW.status WHEN 'approved' THEN 'company_vendor_bill_confirmed' ELSE 'company_vendor_bill_rejected' END;
            PERFORM business.waves_company_notify(NEW.group_id, ARRAY[v_vendor], NEW.reviewed_by, v_kind,
              CASE NEW.status WHEN 'approved' THEN 'Your bill was confirmed' ELSE 'Your bill was declined' END,
              COALESCE(NEW.review_note, 'Tap to open'), v_facts || jsonb_build_object('note', COALESCE(NEW.review_note, '')),
              v_kind || ':' || NEW.id || ':' || NEW.updated_seq, v_link);
          END IF;
          IF NEW.kind <> 'bill' AND NEW.received_at IS NOT NULL AND OLD.received_at IS NULL THEN
            PERFORM business.waves_company_notify(NEW.group_id, ARRAY(SELECT x FROM unnest(v_to) x WHERE x = NEW.created_by), v_vendor,
              'company_vendor_payment_received', v_vname || ' received the payment', 'Tap to open', v_facts,
              'company_vendor_payment_received:' || NEW.id, v_link);
          END IF;
          IF NEW.kind <> 'bill' AND NEW.deleted_at IS NOT NULL AND OLD.deleted_at IS NULL AND v_vendor IS NOT NULL THEN
            PERFORM business.waves_company_notify(NEW.group_id, ARRAY[v_vendor], NULL,
              'company_vendor_payment_voided', 'A payment to you was cancelled', 'Tap to open', v_facts,
              'company_vendor_payment_voided:' || NEW.id || ':' || NEW.updated_seq,
              'waves://group/' || NEW.group_id::text);
          END IF;
          IF NEW.kind <> 'bill' AND NEW.disputed_at IS NOT NULL AND OLD.disputed_at IS NULL THEN
            PERFORM business.waves_company_notify(NEW.group_id, v_to, v_vendor,
              'company_vendor_payment_disputed', v_vname || ' says a payment was not received', COALESCE(NEW.dispute_note, 'Tap to open'),
              v_facts || jsonb_build_object('note', COALESCE(NEW.dispute_note, '')),
              'company_vendor_payment_disputed:' || NEW.id, v_link);
          END IF;
          IF NEW.kind = 'bill' AND NEW.replied_at IS NOT NULL AND OLD.replied_at IS NULL THEN
            PERFORM business.waves_company_notify(NEW.group_id, v_to, v_vendor,
              'company_vendor_bill_reply', v_vname || ' replied about a declined bill', COALESCE(NEW.reply_note, 'Tap to open'),
              v_facts || jsonb_build_object('note', COALESCE(NEW.reply_note, '')),
              'company_vendor_bill_reply:' || NEW.id || ':' || NEW.updated_seq, v_link);
          END IF;
          IF NEW.kind = 'bill' AND NEW.last_reminded_at IS NOT NULL AND OLD.last_reminded_at IS DISTINCT FROM NEW.last_reminded_at THEN
            PERFORM business.waves_company_notify(NEW.group_id, v_to, v_vendor,
              'company_vendor_bill_remind', v_vname || ' is asking about a bill', 'Tap to open',
              v_facts || jsonb_build_object('amount', COALESCE((SELECT b.remaining FROM business.waves_company_vendor_open_bills(NEW.group_id) b WHERE b.id = NEW.id), NEW.amount)::text),
              'company_vendor_bill_remind:' || NEW.id || ':' || NEW.updated_seq, v_link);
          END IF;
        END IF;
      END IF;
    ELSIF TG_TABLE_NAME = 'company_vendor_orders' THEN
      SELECT v.member_id, v.name INTO v_vendor, v_vname FROM business.company_vendors v WHERE v.id = NEW.vendor_id;
      IF TG_OP = 'INSERT' THEN
        IF v_vendor IS NOT NULL THEN
          PERFORM business.waves_company_notify(NEW.group_id, ARRAY[v_vendor], NEW.created_by,
            'company_vendor_order', 'You have a new order', 'Order #' || NEW.order_no, '{}'::jsonb,
            'company_vendor_order:' || NEW.id);
        END IF;
      ELSE
        -- Whoever sent the order hears, unless they did it themselves (waves_company_notify leaves the actor out).
        -- Staff close the order of a vendor without a login, so the name is that of the person acting, and "received"
        -- is its own kind: the wording for the vendor's own answer is "delivered your order".
        v_kind := 'company_vendor_order_' || NEW.status;
        v_actor := v_vendor;
        v_title := v_vname || ' updated your order';
        SELECT m.id, COALESCE(NULLIF(btrim(p.display_name), ''), 'Someone') INTO v_staff, v_name
          FROM business.group_members m JOIN public.profiles p ON p.id = m.profile_id
         WHERE m.group_id = NEW.group_id AND m.profile_id = public.waves_current_profile_id()
           AND m.left_at IS NULL AND m.removed_at IS NULL AND m.merged_into_member_id IS NULL
           AND m.id IS DISTINCT FROM v_vendor;
        IF v_staff IS NOT NULL THEN
          v_actor := v_staff;
          v_vname := v_name;
          v_title := v_name || ' updated your order';
          IF NEW.status = 'delivered' THEN
            v_kind := 'company_vendor_order_received';
            v_title := v_name || ' marked your order as received';
          END IF;
        END IF;
        PERFORM business.waves_company_notify(NEW.group_id,
          ARRAY(SELECT m.id FROM business.group_members m WHERE m.id = NEW.created_by AND m.role::text IN ('admin', 'manager')), v_actor, v_kind,
          v_title, 'Order #' || NEW.order_no,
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

ALTER FUNCTION business.waves_company_notify_trigger() OWNER TO postgres;

CREATE FUNCTION business.waves_company_orphan_delay() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
BEGIN
 IF NEW.logical_bucket='company-entry-images' THEN NEW.enqueued_at:=greatest(NEW.enqueued_at,now()+interval '2 minutes'); END IF;
 RETURN NEW;
END $$;

ALTER FUNCTION business.waves_company_orphan_delay() OWNER TO postgres;

CREATE FUNCTION business.waves_company_owner_erase_guard() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM business.groups
                  WHERE id = NEW.group_id AND type::text = 'company' AND deleted_at IS NULL) THEN
    RETURN NEW;
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(NEW.group_id::text, 242));
  IF NOT EXISTS (SELECT 1 FROM business.group_members o
                  WHERE o.group_id = NEW.group_id AND o.id <> NEW.id AND o.role::text = 'admin'
                    AND o.profile_id IS NOT NULL AND o.left_at IS NULL AND o.removed_at IS NULL)
     AND EXISTS (SELECT 1 FROM business.group_members o
                  WHERE o.group_id = NEW.group_id AND o.id <> NEW.id
                    AND o.profile_id IS NOT NULL AND o.left_at IS NULL AND o.removed_at IS NULL) THEN
    RAISE EXCEPTION 'LAST_OWNER_COMPANY: %', NEW.group_id
      USING ERRCODE = 'check_violation',
            HINT = 'Make someone else an owner of the company, or delete the company, then delete the account.';
  END IF;
  RETURN NEW;
END
$$;

ALTER FUNCTION business.waves_company_owner_erase_guard() OWNER TO postgres;

CREATE FUNCTION business.waves_company_owners(p_group_id uuid) RETURNS uuid[]
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
  SELECT COALESCE(array_agg(a.id), '{}'::uuid[]) FROM business.group_members a
   WHERE a.group_id = p_group_id AND a.role::text = 'admin'
     AND a.profile_id IS NOT NULL AND a.left_at IS NULL AND a.removed_at IS NULL;
$$;

ALTER FUNCTION business.waves_company_owners(p_group_id uuid) OWNER TO postgres;

CREATE FUNCTION business.waves_company_paid_guard() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
BEGIN
 IF NEW.paid_by_company IS DISTINCT FROM OLD.paid_by_company
  OR (OLD.paid_by_company AND (NEW.member_id IS DISTINCT FROM OLD.member_id OR NEW.created_by IS DISTINCT FROM OLD.created_by))
 THEN RAISE EXCEPTION 'ENTRY_SCOPE_IMMUTABLE'; END IF;
 RETURN NEW;
END $$;

ALTER FUNCTION business.waves_company_paid_guard() OWNER TO postgres;

CREATE FUNCTION business.waves_company_paid_visible(p_group_id uuid, p_created_by uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
 SELECT (SELECT EXISTS(SELECT 1 FROM business.group_members me JOIN business.groups g ON g.id=me.group_id
 WHERE me.group_id=p_group_id AND me.profile_id=public.waves_current_profile_id() AND me.left_at IS NULL AND me.removed_at IS NULL
 AND me.merged_into_member_id IS NULL AND g.type='company' AND g.deleted_at IS NULL
 AND (me.role::text='admin' OR (me.role::text='manager' AND me.id=p_created_by))))
  AND business.waves_two_step_ok(p_group_id);
$$;

ALTER FUNCTION business.waves_company_paid_visible(p_group_id uuid, p_created_by uuid) OWNER TO postgres;

CREATE FUNCTION business.waves_company_past_people(p_target_group uuid) RETURNS TABLE(source_group_id uuid, source_group_name text, source_member_id uuid, profile_id uuid, display_name text, phone text, email text, is_placeholder boolean)
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
DECLARE
  v_caller uuid := public.waves_current_profile_id();
BEGIN
 IF public.waves_agent_client_id() IS NOT NULL THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
  IF NOT EXISTS (
    SELECT 1 FROM business.groups g JOIN business.group_members me ON me.group_id = g.id
    WHERE g.id = p_target_group AND g.type = 'company' AND g.deleted_at IS NULL
      AND me.profile_id = v_caller AND business.waves_two_step_ok(me.group_id) AND me.role::text IN ('admin','manager')
      AND me.left_at IS NULL AND me.removed_at IS NULL AND me.merged_into_member_id IS NULL
  ) THEN
    RAISE EXCEPTION 'ADMIN_ONLY' USING ERRCODE = 'insufficient_privilege';
  END IF;

  RETURN QUERY
  SELECT g.id, g.name, m.id, m.profile_id,
         CASE WHEN m.profile_id IS NULL THEN m.ghost_name ELSE p.display_name END,
         m.invite_phone, m.invite_email, m.profile_id IS NULL
  FROM business.groups g
  JOIN business.group_members m ON m.group_id = g.id
  LEFT JOIN public.profiles p ON p.id = m.profile_id
  WHERE g.id <> p_target_group AND g.type = 'company' AND g.deleted_at IS NULL
    AND m.left_at IS NULL AND m.removed_at IS NULL AND m.merged_into_member_id IS NULL
    AND (m.profile_id IS NULL OR (m.profile_id <> v_caller AND NOT public.waves_is_guest(m.profile_id)))
    AND EXISTS (
      SELECT 1 FROM business.group_members me
      WHERE me.group_id = g.id AND me.profile_id = v_caller AND business.waves_two_step_ok(me.group_id) AND (me.role::text='admin' OR (me.role::text='manager' AND m.manager_id=me.id AND m.role::text='member'))
        AND me.left_at IS NULL AND me.removed_at IS NULL AND me.merged_into_member_id IS NULL
    )
    AND NOT EXISTS (
      SELECT 1 FROM business.group_members target
      WHERE target.group_id = p_target_group
        AND target.left_at IS NULL AND target.removed_at IS NULL AND target.merged_into_member_id IS NULL
        AND (target.profile_id = m.profile_id OR target.invite_phone = m.invite_phone
             OR target.invite_email = m.invite_email
             -- A placeholder with no contact is matched by name, so a retry cannot copy it twice.
             OR (m.profile_id IS NULL AND m.invite_phone IS NULL AND m.invite_email IS NULL
                 AND target.profile_id IS NULL AND target.invite_phone IS NULL AND target.invite_email IS NULL
                 AND lower(target.ghost_name) = lower(m.ghost_name)))
    )
  ORDER BY g.name, CASE WHEN m.profile_id IS NULL THEN m.ghost_name ELSE p.display_name END, m.id
  LIMIT 500;
END
$$;

ALTER FUNCTION business.waves_company_past_people(p_target_group uuid) OWNER TO postgres;

CREATE FUNCTION business.waves_company_pay_columns_guard() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
BEGIN
 IF current_user IN ('anon','authenticated') AND (
  (TG_OP='INSERT' AND (NEW.pay_type IS NOT NULL OR NEW.pay_amount_minor IS NOT NULL OR NEW.hourly_rate_minor IS NOT NULL OR NEW.ot_rate_minor IS NOT NULL)) OR
  (TG_OP='UPDATE' AND (NEW.pay_type IS DISTINCT FROM OLD.pay_type OR NEW.pay_amount_minor IS DISTINCT FROM OLD.pay_amount_minor OR NEW.hourly_rate_minor IS DISTINCT FROM OLD.hourly_rate_minor OR NEW.ot_rate_minor IS DISTINCT FROM OLD.ot_rate_minor))) THEN
  RAISE EXCEPTION 'FORBIDDEN_COLUMN: use company member rate RPC' USING ERRCODE='insufficient_privilege';
 END IF;
 RETURN NEW;
END $$;

ALTER FUNCTION business.waves_company_pay_columns_guard() OWNER TO postgres;

CREATE FUNCTION business.waves_company_people(p_group_id uuid) RETURNS TABLE(member_id uuid, display_name text, role text, manager_id uuid, detail boolean)
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
DECLARE actor uuid; own_manager uuid; owner boolean; manager boolean;
BEGIN
 actor:=business.waves_company_actor(p_group_id);
 SELECT m.manager_id,m.role::text='admin',m.role::text='manager' INTO own_manager,owner,manager FROM business.group_members m WHERE m.id=actor;
 RETURN QUERY SELECT m.id,coalesce(p.display_name,m.ghost_name,'Someone'),m.role::text,m.manager_id,business.waves_company_detail(p_group_id,m.id)
 FROM business.group_members m LEFT JOIN public.profiles p ON p.id=m.profile_id
 WHERE m.group_id=p_group_id AND ((m.left_at IS NULL AND m.removed_at IS NULL) OR m.employment_ended_on IS NOT NULL) AND m.merged_into_member_id IS NULL
 AND (owner OR m.id=actor OR m.role::text='admin' OR (manager AND m.role::text='member' AND m.manager_id=actor) OR m.id=own_manager)
 ORDER BY m.id;
END $$;

ALTER FUNCTION business.waves_company_people(p_group_id uuid) OWNER TO postgres;

CREATE FUNCTION business.waves_company_phase3_entry_guard() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
DECLARE rule jsonb; actual numeric; start_on date; end_on date; cover business.company_entries%ROWTYPE;
BEGIN
 IF TG_OP='UPDATE' AND business.waves_company_bookkeeping_update(OLD,NEW) THEN RETURN NEW; END IF;
 IF TG_OP='DELETE' THEN
  IF (OLD.reimbursement_id IS NOT NULL OR OLD.reimbursement_details IS NOT NULL) AND EXISTS(SELECT 1 FROM business.groups WHERE id=OLD.group_id) THEN RAISE EXCEPTION 'ENTRY_REIMBURSED: covered entries are frozen' USING ERRCODE='check_violation'; END IF;
  RETURN OLD;
 END IF;
 -- UPDATE/DELETE already hold a row lock: callers must lock via waves_company_entry_lock first.
 IF TG_OP='INSERT' THEN PERFORM pg_advisory_xact_lock(hashtextextended(NEW.member_id::text,3)); END IF;
 IF TG_OP='UPDATE' AND (OLD.reimbursement_id IS NOT NULL OR OLD.reimbursement_details IS NOT NULL)
  AND current_setting('waves.company_undo',true) IS DISTINCT FROM coalesce(OLD.reimbursement_id,OLD.id)::text THEN
  RAISE EXCEPTION 'ENTRY_REIMBURSED: covered entries are frozen' USING ERRCODE='check_violation';
 END IF;
 IF NEW.reimbursement_id IS NOT NULL THEN
  SELECT * INTO cover FROM business.company_entries WHERE id=NEW.reimbursement_id;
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
  AND (NEW.entry_kind<>'expense' OR NEW.calc_mode<>'typed' OR NEW.currency<>'INR' OR NOT EXISTS(SELECT 1 FROM business.groups WHERE id=NEW.group_id AND (country_code='IN' OR default_currency='INR'))) THEN
  RAISE EXCEPTION 'GST_NOT_APPLICABLE: GST requires an INR typed expense in an Indian or rupee business' USING ERRCODE='check_violation'; END IF;
 IF NOT business.waves_company_gstin_valid(NEW.gstin) THEN RAISE EXCEPTION 'INVALID_GSTIN: invalid format, state code or checksum' USING ERRCODE='check_violation'; END IF;
 IF NEW.calc_mode='distance_rate' THEN
  NEW.amount:=trunc((NEW.distance_km*100*NEW.rate_minor+50)/100)::bigint;
 END IF;
 IF NEW.deleted_at IS NULL AND NOT NEW.paid_by_company AND NEW.entry_kind IN ('expense','allowance') AND NEW.status IN ('submitted','approved','reimbursed') THEN
  -- Bulk status/link updates preserve previously approved claims; settings are prospective.
  IF NEW.reimbursement_id IS NOT NULL THEN RETURN NEW; END IF;
  FOR rule IN SELECT value FROM business.groups g,jsonb_array_elements(g.company_policies->'rules') WHERE g.id=NEW.group_id LOOP
   IF rule->>'type'<>'period_limit' OR rule->>'effect'<>'block' OR rule->>'target'<>(CASE WHEN NEW.entry_kind='allowance' THEN 'allowance' ELSE coalesce(NEW.category,'other') END) THEN CONTINUE; END IF;
   start_on:=CASE WHEN rule->>'period'='month' THEN date_trunc('month',NEW.occurred_on)::date ELSE NEW.occurred_on END;
   end_on:=CASE WHEN rule->>'period'='month' THEN (start_on+interval '1 month')::date ELSE start_on+1 END;
   SELECT coalesce(sum(amount),0)+NEW.amount INTO actual FROM business.company_entries
    WHERE group_id=NEW.group_id AND member_id=NEW.member_id AND id<>NEW.id AND deleted_at IS NULL
    AND status IN ('submitted','approved','reimbursed') AND occurred_on>=start_on AND occurred_on<end_on
    AND CASE WHEN rule->>'target'='allowance' THEN entry_kind='allowance' ELSE entry_kind='expense' AND coalesce(category,'other')=rule->>'target' END;
   IF actual>(rule->>'limitMinor')::numeric THEN RAISE EXCEPTION 'POLICY_BLOCKED: period limit exceeded (rule %)',rule->>'id' USING ERRCODE='check_violation'; END IF;
  END LOOP;
 END IF;
 RETURN NEW;
END $$;

ALTER FUNCTION business.waves_company_phase3_entry_guard() OWNER TO postgres;

CREATE FUNCTION business.waves_company_phase3_photo_guard() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
BEGIN
  -- The company itself is being deleted: its photos go with it.
  IF TG_OP = 'UPDATE' AND OLD.deleted_at IS NULL AND NEW.deleted_at IS NOT NULL
     AND EXISTS (SELECT 1 FROM business.groups WHERE id = OLD.group_id AND deleted_at IS NOT NULL) THEN
    RETURN NEW;
  END IF;
  -- Attachment RPCs hold the employee and entry locks before reaching this row trigger.
  IF EXISTS (SELECT 1 FROM business.company_entries WHERE id = coalesce(NEW.entry_id, OLD.entry_id)
             AND (reimbursement_id IS NOT NULL OR reimbursement_details IS NOT NULL)) THEN
    RAISE EXCEPTION 'ENTRY_REIMBURSED: covered entries are frozen' USING ERRCODE = 'check_violation';
  END IF;
  RETURN coalesce(NEW, OLD);
END
$$;

ALTER FUNCTION business.waves_company_phase3_photo_guard() OWNER TO postgres;

CREATE FUNCTION business.waves_company_phase3_settings_guard() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
BEGIN
 IF current_user IN ('anon','authenticated') THEN
  IF TG_TABLE_NAME='groups' THEN
   IF TG_OP='INSERT' THEN
    IF NEW.company_policies<>'{"version":1,"rules":[]}'::jsonb OR NEW.company_policy_revision<>0 OR NEW.company_default_mileage_rate_minor IS NOT NULL THEN
     RAISE EXCEPTION 'FORBIDDEN_COLUMN: use company settings RPCs' USING ERRCODE='insufficient_privilege'; END IF;
   ELSIF (NEW.company_policies,NEW.company_policy_revision,NEW.company_default_mileage_rate_minor)
    IS DISTINCT FROM (OLD.company_policies,OLD.company_policy_revision,OLD.company_default_mileage_rate_minor) THEN
    RAISE EXCEPTION 'FORBIDDEN_COLUMN: use company settings RPCs' USING ERRCODE='insufficient_privilege'; END IF;
  ELSE
   IF TG_OP='INSERT' THEN
    IF NEW.mileage_rate_minor IS NOT NULL THEN RAISE EXCEPTION 'FORBIDDEN_COLUMN: use company mileage rate RPC' USING ERRCODE='insufficient_privilege'; END IF;
   ELSIF NEW.mileage_rate_minor IS DISTINCT FROM OLD.mileage_rate_minor THEN
    RAISE EXCEPTION 'FORBIDDEN_COLUMN: use company mileage rate RPC' USING ERRCODE='insufficient_privilege'; END IF;
  END IF;
 END IF;
 RETURN NEW;
END $$;

ALTER FUNCTION business.waves_company_phase3_settings_guard() OWNER TO postgres;

CREATE FUNCTION business.waves_company_phase4_entry_guard() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
BEGIN
 IF TG_OP='UPDATE' AND business.waves_company_bookkeeping_update(OLD,NEW) THEN RETURN NEW; END IF;
 -- Undo of a wage payment: only the void columns change.
 IF TG_OP='UPDATE' AND OLD.entry_kind='wage_payment' AND current_setting('waves.company_undo',true)=OLD.id::text
  AND (to_jsonb(NEW)-ARRAY['deleted_at','void_reason','version','updated_by','updated_at','updated_seq'])=(to_jsonb(OLD)-ARRAY['deleted_at','void_reason','version','updated_by','updated_at','updated_seq']) THEN RETURN NEW; END IF;
 -- An advance that a write-off was sized against is frozen (editing it would turn the write-off into money owed to the person).
 IF TG_OP<>'INSERT' AND OLD.entry_kind='advance' AND EXISTS(SELECT 1 FROM business.company_entries w WHERE w.group_id=OLD.group_id AND w.member_id=OLD.member_id AND w.entry_kind='advance_writeoff' AND w.deleted_at IS NULL) AND NOT (TG_OP='UPDATE' AND (to_jsonb(NEW)-ARRAY['reimbursement_id','version','updated_by','updated_at','updated_seq'])=(to_jsonb(OLD)-ARRAY['reimbursement_id','version','updated_by','updated_at','updated_seq'])) AND EXISTS(SELECT 1 FROM business.groups WHERE id=OLD.group_id) THEN RAISE EXCEPTION 'ENTRY_FROZEN: advance already written off'; END IF;
 -- A write-off is never edited or voided; only a reimbursement may link/release it.
 IF OLD.entry_kind='advance_writeoff' AND TG_OP<>'INSERT' AND NOT (TG_OP='UPDATE' AND (to_jsonb(NEW)-ARRAY['reimbursement_id','version','updated_by','updated_at','updated_seq'])=(to_jsonb(OLD)-ARRAY['reimbursement_id','version','updated_by','updated_at','updated_seq'])) AND EXISTS(SELECT 1 FROM business.groups WHERE id=OLD.group_id) THEN RAISE EXCEPTION 'ENTRY_FROZEN'; END IF;
 IF TG_OP<>'INSERT' AND OLD.entry_kind IN ('allocation','pool_return','pool_adjustment','pool_request','wage_payment') AND NOT (TG_OP='DELETE' AND NOT EXISTS(SELECT 1 FROM business.groups WHERE id=OLD.group_id)) THEN RAISE EXCEPTION 'ENTRY_FROZEN'; END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF;
 IF TG_OP='UPDATE' AND (NEW.funding_manager_id IS DISTINCT FROM OLD.funding_manager_id OR ((OLD.funding_manager_id IS NOT NULL OR OLD.wage_run_id IS NOT NULL) AND (NEW.member_id,NEW.group_id) IS DISTINCT FROM (OLD.member_id,OLD.group_id))) THEN RAISE EXCEPTION 'ENTRY_SCOPE_IMMUTABLE'; END IF;
 IF NEW.project_id IS NOT NULL AND (TG_OP='INSERT' OR NEW.project_id IS DISTINCT FROM OLD.project_id) AND NOT EXISTS(SELECT 1 FROM business.company_projects WHERE id=NEW.project_id AND group_id=NEW.group_id AND archived_at IS NULL AND deleted_at IS NULL) THEN RAISE EXCEPTION 'INVALID_PROJECT'; END IF;
 -- Cash a manager still held when they deleted their account can be taken back or corrected, but not added to.
 IF NEW.funding_manager_id IS NOT NULL AND TG_OP='INSERT' AND NOT EXISTS(SELECT 1 FROM business.group_members WHERE id=NEW.funding_manager_id AND group_id=NEW.group_id AND role::text='manager' AND (NEW.entry_kind IN ('pool_return','pool_adjustment') OR left_at IS NULL AND removed_at IS NULL)) THEN RAISE EXCEPTION 'INVALID_MANAGER'; END IF;
 RETURN NEW;
END $$;

ALTER FUNCTION business.waves_company_phase4_entry_guard() OWNER TO postgres;

CREATE FUNCTION business.waves_company_phase4_member_guard() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
DECLARE actor uuid;
BEGIN
 -- A deleted account goes with a team, open invites or cash in hand; waves_company_storage_profile_cleanup settles them.
 IF current_setting('waves.account_erasure',true)='on' THEN RETURN NEW; END IF;
 IF NOT business.waves_is_company(NEW.group_id) THEN
  IF NEW.role::text='manager' OR NEW.manager_id IS NOT NULL THEN RAISE EXCEPTION 'COMPANY_ONLY'; END IF;
  RETURN NEW;
 END IF;
 IF TG_OP='INSERT' THEN
  IF current_user IN ('anon','authenticated') AND NEW.manager_id IS NOT NULL AND NOT business.is_group_admin(NEW.group_id) THEN RAISE EXCEPTION 'FORBIDDEN_COLUMN: use company member RPC' USING ERRCODE='insufficient_privilege'; END IF;
  SELECT id INTO actor FROM business.group_members WHERE group_id=NEW.group_id AND profile_id=public.waves_current_profile_id() AND role::text='manager' AND left_at IS NULL AND removed_at IS NULL;
  IF actor IS NOT NULL THEN NEW.manager_id:=actor; NEW.role:='member'; END IF;
 END IF;
 IF NEW.manager_id IS NOT NULL AND (NEW.role::text<>'member' OR NOT business.waves_company_manager_ok(NEW.group_id,NEW.manager_id)) THEN RAISE EXCEPTION 'INVALID_MANAGER'; END IF;
 IF TG_OP='UPDATE' AND OLD.role::text='manager' AND (NEW.role IS DISTINCT FROM OLD.role OR NEW.left_at IS DISTINCT FROM OLD.left_at OR NEW.removed_at IS DISTINCT FROM OLD.removed_at) THEN
  IF EXISTS(SELECT 1 FROM business.group_members WHERE manager_id=OLD.id AND left_at IS NULL AND removed_at IS NULL)
   OR EXISTS(SELECT 1 FROM business.invites WHERE company_manager_id=OLD.id AND revoked_at IS NULL AND expires_at>now()) THEN RAISE EXCEPTION 'MANAGER_HAS_TEAM_OR_INVITES'; END IF;
  IF (business.waves_company_pool_balance(OLD.group_id,OLD.id)->>'balance')::numeric<>0 THEN RAISE EXCEPTION 'MANAGER_HAS_POOL'; END IF;
 END IF;
 RETURN NEW;
END $$;

ALTER FUNCTION business.waves_company_phase4_member_guard() OWNER TO postgres;

CREATE FUNCTION business.waves_company_phase4_photo_guard() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND OLD.deleted_at IS NULL AND NEW.deleted_at IS NOT NULL
     AND EXISTS (SELECT 1 FROM business.groups WHERE id = OLD.group_id AND deleted_at IS NOT NULL) THEN
    RETURN NEW;
  END IF;
  IF EXISTS (SELECT 1 FROM business.company_entries WHERE id = coalesce(NEW.entry_id, OLD.entry_id)
             AND entry_kind IN ('wage_payment', 'allocation', 'pool_return', 'pool_adjustment', 'pool_request')) THEN
    RAISE EXCEPTION 'ENTRY_FROZEN';
  END IF;
  RETURN coalesce(NEW, OLD);
END
$$;

ALTER FUNCTION business.waves_company_phase4_photo_guard() OWNER TO postgres;

CREATE FUNCTION business.waves_company_plan(p_group_id uuid) RETURNS TABLE(plan text, storage_quota_bytes bigint)
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
BEGIN
 PERFORM business.waves_company_actor(p_group_id);
 IF NOT EXISTS(SELECT 1 FROM business.groups WHERE id=p_group_id AND deleted_at IS NULL) THEN RAISE EXCEPTION 'NOT_A_MEMBER'; END IF;
 RETURN QUERY SELECT coalesce((SELECT cp.plan FROM business.company_plans cp WHERE cp.group_id=p_group_id),'free'),business.waves_company_storage_quota(p_group_id);
END
$$;

ALTER FUNCTION business.waves_company_plan(p_group_id uuid) OWNER TO postgres;

CREATE FUNCTION business.waves_company_policies_set(p_group_id uuid, p_policies jsonb, p_expected_revision integer) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $_$
DECLARE r jsonb; revision integer;
BEGIN
 PERFORM business.waves_company_actor(p_group_id);
 IF NOT business.is_group_admin(p_group_id) THEN RAISE EXCEPTION 'ADMIN_ONLY' USING ERRCODE='insufficient_privilege'; END IF;
 SELECT company_policy_revision INTO revision FROM business.groups WHERE id=p_group_id AND deleted_at IS NULL FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'GROUP_DELETED' USING ERRCODE='check_violation'; END IF;
 IF p_expected_revision IS NULL OR revision<>p_expected_revision THEN RAISE EXCEPTION 'VERSION_CONFLICT: policies changed; refresh before saving' USING ERRCODE='check_violation'; END IF;
 IF jsonb_typeof(p_policies) IS DISTINCT FROM 'object' OR p_policies->'version' IS DISTINCT FROM '1'::jsonb
 OR jsonb_typeof(p_policies->'rules') IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'INVALID_POLICIES' USING ERRCODE='check_violation'; END IF;
 IF EXISTS(SELECT 1 FROM jsonb_object_keys(p_policies) k WHERE k NOT IN ('version','rules')) OR jsonb_array_length(p_policies->'rules')>500 THEN RAISE EXCEPTION 'INVALID_POLICIES' USING ERRCODE='check_violation'; END IF;
 FOR r IN SELECT value FROM jsonb_array_elements(p_policies->'rules') LOOP
  IF jsonb_typeof(r) IS DISTINCT FROM 'object' OR jsonb_typeof(r->'id') IS DISTINCT FROM 'string' OR coalesce(length(r->>'id'),0) NOT BETWEEN 1 AND 120
   OR jsonb_typeof(r->'limitMinor') IS DISTINCT FROM 'string' OR coalesce(r->>'limitMinor','') !~ '^[0-9]{1,19}$'
   OR (r->>'limitMinor')::numeric>9223372036854775807 OR coalesce(r->>'effect','') NOT IN ('warn','block')
   OR coalesce(r->>'type','') NOT IN ('receipt_above','period_limit','capital','company_cap') THEN RAISE EXCEPTION 'INVALID_POLICIES' USING ERRCODE='check_violation'; END IF;
  IF r->>'type'='capital' THEN
   IF r->>'effect'<>'warn' OR coalesce(r->>'direction','') NOT IN ('in','out') OR jsonb_typeof(r->'at') IS DISTINCT FROM 'string' OR length(r->>'at')>40
    OR (r ? 'by' AND jsonb_typeof(r->'by') NOT IN ('string','null'))
    OR EXISTS(SELECT 1 FROM jsonb_object_keys(r) k WHERE k NOT IN ('id','type','limitMinor','effect','direction','by','at')) THEN RAISE EXCEPTION 'INVALID_POLICIES' USING ERRCODE='check_violation'; END IF;
  ELSIF r->>'type'='company_cap' THEN
   IF r->>'effect'<>'warn' OR coalesce(r->>'period','') NOT IN ('days','week','month','year')
    OR (r->>'period'='days' AND (jsonb_typeof(r->'days') IS DISTINCT FROM 'number' OR (r->>'days') !~ '^[0-9]{1,4}$' OR (r->>'days')::int<1))
    OR (r->>'period'<>'days' AND r ? 'days')
    OR EXISTS(SELECT 1 FROM jsonb_object_keys(r) k WHERE k NOT IN ('id','type','limitMinor','effect','period','days')) THEN RAISE EXCEPTION 'INVALID_POLICIES' USING ERRCODE='check_violation'; END IF;
  ELSIF r->>'type'='receipt_above' THEN
   IF r->>'effect'<>'warn' OR EXISTS(SELECT 1 FROM jsonb_object_keys(r) k WHERE k NOT IN ('id','type','limitMinor','effect')) THEN RAISE EXCEPTION 'INVALID_POLICIES' USING ERRCODE='check_violation'; END IF;
  ELSE
   IF coalesce(r->>'target','') !~ '^[a-z0-9][a-z0-9_-]{0,39}$' OR coalesce(r->>'period','') NOT IN ('day','month')
    OR EXISTS(SELECT 1 FROM jsonb_object_keys(r) k WHERE k NOT IN ('id','type','limitMinor','effect','target','period')) THEN RAISE EXCEPTION 'INVALID_POLICIES' USING ERRCODE='check_violation'; END IF;
  END IF;
 END LOOP;
 IF EXISTS(SELECT 1 FROM jsonb_array_elements(p_policies->'rules') AS rules(value) GROUP BY rules.value->>'id' HAVING count(*)>1) THEN RAISE EXCEPTION 'INVALID_POLICIES' USING ERRCODE='check_violation'; END IF;
 UPDATE business.groups SET company_policies=p_policies,company_policy_revision=revision+1,updated_at=now() WHERE id=p_group_id;
END $_$;

ALTER FUNCTION business.waves_company_policies_set(p_group_id uuid, p_policies jsonb, p_expected_revision integer) OWNER TO postgres;

CREATE FUNCTION business.waves_company_pool_balance(p_group_id uuid, p_manager_id uuid) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
DECLARE actor uuid; a numeric; r numeric; j numeric; d numeric; b numeric; w numeric; s numeric; c numeric; q numeric; vp numeric;
BEGIN
 actor:=business.waves_company_actor(p_group_id);
 IF NOT business.is_group_admin(p_group_id) AND NOT (actor=p_manager_id AND EXISTS(SELECT 1 FROM business.group_members WHERE id=actor AND role::text='manager')) THEN RAISE EXCEPTION 'ADMIN_ONLY' USING ERRCODE='insufficient_privilege'; END IF;
 IF NOT EXISTS(SELECT 1 FROM business.group_members WHERE id=p_manager_id AND group_id=p_group_id AND role::text='manager') THEN RAISE EXCEPTION 'INVALID_MANAGER'; END IF;
 SELECT coalesce(sum(amount) FILTER(WHERE entry_kind='allocation' AND funding_manager_id=p_manager_id),0),
 coalesce(sum(amount) FILTER(WHERE entry_kind='pool_return' AND funding_manager_id=p_manager_id),0),
 coalesce(sum(amount) FILTER(WHERE entry_kind='pool_adjustment' AND funding_manager_id=p_manager_id),0),
 coalesce(sum(amount) FILTER(WHERE entry_kind='advance' AND funding_manager_id=p_manager_id),0),
 coalesce(sum(amount) FILTER(WHERE entry_kind='reimbursement' AND direction='company_to_employee' AND funding_manager_id=p_manager_id),0),
 coalesce(sum(amount) FILTER(WHERE entry_kind='wage_payment' AND funding_manager_id=p_manager_id),0),
 coalesce(sum(amount) FILTER(WHERE entry_kind IN ('expense','allowance') AND member_id=p_manager_id),0),
 coalesce(sum(amount) FILTER(WHERE entry_kind='reimbursement' AND direction='employee_to_company' AND funding_manager_id=p_manager_id),0),
 coalesce(sum(amount) FILTER(WHERE entry_kind='expense' AND paid_by_company AND funding_manager_id=p_manager_id),0)
 INTO a,r,j,d,b,w,s,c,q FROM business.company_entries WHERE group_id=p_group_id AND deleted_at IS NULL AND status IN ('approved','reimbursed');
 SELECT coalesce(sum(amount),0) INTO vp FROM business.company_vendor_entries WHERE group_id=p_group_id AND funding_manager_id=p_manager_id AND kind IN ('advance','payment') AND status='approved' AND deleted_at IS NULL;
 RETURN jsonb_build_object('allocated',a::text,'returned',r::text,'adjusted',j::text,'advances',d::text,'reimbursed',b::text,'wages',w::text,'ownSpend',s::text,'cashReturned',c::text,'companySpend',q::text,'vendorPaid',vp::text,'balance',(a+j-r-d-b-w-s-q-vp+c)::text);
END $$;

ALTER FUNCTION business.waves_company_pool_balance(p_group_id uuid, p_manager_id uuid) OWNER TO postgres;

CREATE FUNCTION business.waves_company_pool_post(p_group_id uuid, p_entry_id uuid, p_manager_id uuid, p_kind text, p_amount_minor bigint, p_project_id uuid, p_occurred_on date, p_reason text) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
DECLARE actor uuid; h text; r business.company_entries%ROWTYPE;
BEGIN
 actor:=business.waves_company_actor(p_group_id);
 PERFORM 1 FROM business.groups WHERE id=p_group_id FOR UPDATE;
 -- A manager may ask the owners for more cash (a request row the owners see); everything else is owner-only.
 IF p_kind='pool_request' THEN
  IF actor IS DISTINCT FROM p_manager_id OR NOT EXISTS(SELECT 1 FROM business.group_members WHERE id=actor AND role::text='manager' AND left_at IS NULL AND removed_at IS NULL) THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 ELSIF NOT business.is_group_admin(p_group_id) THEN RAISE EXCEPTION 'ADMIN_ONLY' USING ERRCODE='insufficient_privilege'; END IF;
 p_reason:=nullif(btrim(p_reason),''); IF length(p_reason)>500 THEN RAISE EXCEPTION 'INVALID_DATA'; END IF;
 IF p_kind IS NULL OR p_kind NOT IN ('allocation','pool_return','pool_adjustment','pool_request') OR p_amount_minor IS NULL OR p_amount_minor=0 OR (p_kind<>'pool_adjustment' AND p_amount_minor<0) OR p_occurred_on IS NULL OR p_entry_id IS NULL OR p_manager_id IS NULL THEN RAISE EXCEPTION 'INVALID_DATA'; END IF;
 IF p_kind IN ('pool_return','pool_adjustment') AND coalesce(length(btrim(p_reason)),0) NOT BETWEEN 1 AND 500 THEN RAISE EXCEPTION 'REASON_REQUIRED'; END IF;
 h:=encode(sha256(convert_to(jsonb_build_array(p_group_id,p_manager_id,p_kind,p_amount_minor::text,p_project_id,p_occurred_on,btrim(p_reason))::text,'UTF8')),'hex');
 PERFORM pg_advisory_xact_lock(hashtextextended(p_entry_id::text,0));
 SELECT * INTO r FROM business.company_entries WHERE id=p_entry_id;
 IF FOUND THEN
  IF r.group_id=p_group_id AND r.request_hash=h THEN RETURN r.id; END IF;
  RAISE EXCEPTION 'IDEMPOTENCY_CONFLICT';
 END IF;
 INSERT INTO business.company_entries(id,group_id,member_id,entry_kind,amount,currency,occurred_on,note,created_by,updated_by,funding_manager_id,project_id,request_hash)
 SELECT p_entry_id,p_group_id,p_manager_id,p_kind,p_amount_minor,default_currency,p_occurred_on,btrim(p_reason),actor,actor,p_manager_id,p_project_id,h FROM business.groups WHERE id=p_group_id;
 RETURN p_entry_id;
END $$;

ALTER FUNCTION business.waves_company_pool_post(p_group_id uuid, p_entry_id uuid, p_manager_id uuid, p_kind text, p_amount_minor bigint, p_project_id uuid, p_occurred_on date, p_reason text) OWNER TO postgres;

CREATE FUNCTION business.waves_company_project_report(p_group_id uuid, p_from date, p_to date) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
DECLARE projects jsonb; pools jsonb;
BEGIN
 PERFORM business.waves_company_actor(p_group_id);
 IF NOT business.is_group_admin(p_group_id) THEN RAISE EXCEPTION 'ADMIN_ONLY' USING ERRCODE='insufficient_privilege'; END IF;
 IF p_from IS NULL OR p_to IS NULL OR p_from>p_to THEN RAISE EXCEPTION 'INVALID_PERIOD'; END IF;
 SELECT coalesce(jsonb_agg(jsonb_build_object('id',p.id,'name',p.name,'budget',b.budget_minor::text,'allocated',a.allocated::text,'spent',a.spent::text,'remaining',(b.budget_minor-a.spent)::text) ORDER BY p.id),'[]') INTO projects
 FROM business.company_projects p LEFT JOIN business.company_project_budgets b ON b.project_id=p.id
 CROSS JOIN LATERAL (SELECT coalesce(sum(CASE WHEN e.entry_kind='pool_return' THEN -e.amount ELSE e.amount END) FILTER(WHERE e.entry_kind IN ('allocation','pool_return','pool_adjustment','pool_request')),0) allocated,
 coalesce(sum(CASE WHEN e.entry_kind='wage_payment' THEN e.gross_minor-e.claims_minor ELSE e.amount END) FILTER(WHERE e.entry_kind IN ('expense','allowance','wages','wage_payment')),0)
  + (SELECT coalesce(sum(s.amount_minor),0) FROM business.company_wage_splits s JOIN business.company_entries w ON w.id=s.entry_id WHERE s.project_id=p.id AND s.deleted_at IS NULL AND w.deleted_at IS NULL AND w.status IN ('approved','reimbursed') AND w.occurred_on BETWEEN p_from AND p_to)
  -- A vendor's bill is the cost, on the day of the bill; paying it later is not a second one.
  + (SELECT coalesce(sum(v.amount),0) FROM business.company_vendor_entries v WHERE v.group_id=p_group_id AND v.project_id=p.id AND v.kind='bill' AND v.status='approved' AND v.deleted_at IS NULL AND v.occurred_on BETWEEN p_from AND p_to) spent
 FROM business.company_entries e WHERE e.project_id=p.id AND e.deleted_at IS NULL AND e.status IN ('approved','reimbursed') AND e.occurred_on BETWEEN p_from AND p_to) a
 WHERE p.group_id=p_group_id AND p.deleted_at IS NULL;
 SELECT coalesce(jsonb_agg(jsonb_build_object('managerId',m.id,'name',coalesce(p.display_name,m.ghost_name),'balance',business.waves_company_pool_balance(p_group_id,m.id)->>'balance') ORDER BY m.id),'[]') INTO pools FROM business.group_members m LEFT JOIN public.profiles p ON p.id=m.profile_id WHERE m.group_id=p_group_id AND m.role::text='manager' AND m.left_at IS NULL AND m.removed_at IS NULL;
 RETURN jsonb_build_object('projects',projects,'pools',pools);
END $$;

ALTER FUNCTION business.waves_company_project_report(p_group_id uuid, p_from date, p_to date) OWNER TO postgres;

CREATE FUNCTION business.waves_company_project_set(p_group_id uuid, p_project_id uuid, p_data jsonb) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
BEGIN
 PERFORM business.waves_company_actor(p_group_id);
 IF NOT business.is_group_admin(p_group_id) THEN RAISE EXCEPTION 'ADMIN_ONLY' USING ERRCODE='insufficient_privilege'; END IF;
 IF p_project_id IS NULL OR jsonb_typeof(p_data) IS DISTINCT FROM 'object' OR EXISTS(SELECT 1 FROM jsonb_object_keys(p_data) k WHERE k NOT IN ('name','budgetMinor','archived')) THEN RAISE EXCEPTION 'INVALID_DATA'; END IF;
 PERFORM 1 FROM business.groups WHERE id=p_group_id FOR UPDATE;
 IF EXISTS(SELECT 1 FROM business.company_projects WHERE id=p_project_id AND group_id<>p_group_id) THEN RAISE EXCEPTION 'NOT_ALLOWED'; END IF;
 IF NOT EXISTS(SELECT 1 FROM business.company_projects WHERE id=p_project_id) AND coalesce(btrim(p_data->>'name'),'')='' THEN RAISE EXCEPTION 'INVALID_DATA'; END IF;
 IF EXISTS(SELECT 1 FROM business.company_projects WHERE id=p_project_id) THEN
  UPDATE business.company_projects SET name=coalesce(nullif(btrim(p_data->>'name'),''),name),
   archived_at=CASE WHEN p_data ? 'archived' THEN (CASE WHEN (p_data->>'archived')::boolean THEN coalesce(archived_at,now()) END) ELSE archived_at END,updated_at=now() WHERE id=p_project_id;
 ELSE
  INSERT INTO business.company_projects(id,group_id,name,archived_at) VALUES(p_project_id,p_group_id,btrim(p_data->>'name'),CASE WHEN coalesce((p_data->>'archived')::boolean,false) THEN now() END);
 END IF;
 IF p_data ? 'budgetMinor' THEN
  INSERT INTO business.company_project_budgets(project_id,group_id,budget_minor) VALUES(p_project_id,p_group_id,(p_data->>'budgetMinor')::bigint)
  ON CONFLICT(project_id) DO UPDATE SET budget_minor=excluded.budget_minor;
 END IF;
 RETURN p_project_id;
END $$;

ALTER FUNCTION business.waves_company_project_set(p_group_id uuid, p_project_id uuid, p_data jsonb) OWNER TO postgres;

CREATE FUNCTION business.waves_company_project_visible(p_group_id uuid, p_project_id uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
 SELECT (SELECT EXISTS(SELECT 1 FROM business.group_members me JOIN business.groups g ON g.id=me.group_id
 WHERE me.group_id=p_group_id AND me.profile_id=public.waves_current_profile_id() AND me.left_at IS NULL AND me.removed_at IS NULL AND me.merged_into_member_id IS NULL AND g.type='company' AND g.deleted_at IS NULL
 AND (me.role::text='admin' OR EXISTS(SELECT 1 FROM business.company_project_members pm JOIN business.group_members t ON t.id=pm.member_id
 WHERE pm.project_id=p_project_id AND pm.group_id=p_group_id AND pm.deleted_at IS NULL AND
 (pm.member_id=me.id OR (me.role::text='manager' AND t.manager_id=me.id AND t.role::text='member'))))))
  AND business.waves_two_step_ok(p_group_id);
$$;

ALTER FUNCTION business.waves_company_project_visible(p_group_id uuid, p_project_id uuid) OWNER TO postgres;

CREATE FUNCTION business.waves_company_rate_trusted(p_member uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
 SELECT EXISTS (SELECT 1 FROM business.group_members m WHERE m.id = p_member
  AND (business.is_group_admin(m.group_id) OR business.waves_company_team(m.group_id, m.id)));
$$;

ALTER FUNCTION business.waves_company_rate_trusted(p_member uuid) OWNER TO postgres;

CREATE FUNCTION business.waves_company_reimburse(p_group_id uuid, p_reimbursement_id uuid, p_member_id uuid, p_claims jsonb, p_adjustments jsonb, p_cutoff date, p_paid_on date, p_expected_amount_minor bigint, p_note text) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $_$
DECLARE actor uuid; existing business.company_entries%ROWTYPE; r business.company_entries%ROWTYPE; item jsonb;
 claims jsonb; ids uuid[]; claim_ids uuid[]; adjustment_ids uuid[]; selected_ids uuid[]; changed_ids uuid[]:='{}'; skipped_ids uuid[];
 claims_minor numeric:=0; credits_minor numeric:=0; payout numeric; request_hash text; currency character(3);
BEGIN
 actor:=business.waves_company_actor(p_group_id);
 IF NOT business.is_group_admin(p_group_id) AND NOT business.waves_company_team(p_group_id,p_member_id) THEN RAISE EXCEPTION 'ADMIN_ONLY' USING ERRCODE='insufficient_privilege'; END IF;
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
 SELECT * INTO existing FROM business.company_entries WHERE id=p_reimbursement_id;
 IF FOUND THEN
  IF existing.group_id<>p_group_id THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
  IF existing.reimbursement_details->>'requestHash' IS NOT DISTINCT FROM request_hash THEN RETURN existing.id; END IF;
  RAISE EXCEPTION 'IDEMPOTENCY_CONFLICT: reimbursement ID already used with different payload' USING ERRCODE='check_violation';
 END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(p_member_id::text,3));
 IF NOT EXISTS(SELECT 1 FROM business.group_members WHERE id=p_member_id AND group_id=p_group_id AND role::text<>'vendor') THEN RAISE EXCEPTION 'UNKNOWN_MEMBER' USING ERRCODE='insufficient_privilege'; END IF;
 SELECT default_currency INTO currency FROM business.groups WHERE id=p_group_id AND deleted_at IS NULL FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'GROUP_DELETED' USING ERRCODE='check_violation'; END IF;
 -- Lock selected claims and eligible credits in stable ID order before reading them.
 -- Claim kinds only, so claim locks never overlap the credit locks below (no lock-order cycle); the member advisory lock above serialises credit inserts/approvals.
 PERFORM id FROM business.company_entries WHERE id=ANY(selected_ids) AND entry_kind IN ('expense','allowance') ORDER BY id FOR UPDATE;
 PERFORM id FROM business.company_entries WHERE group_id=p_group_id AND member_id=p_member_id AND deleted_at IS NULL AND status='approved'
 AND reimbursement_id IS NULL AND reimbursement_details IS NULL AND occurred_on<=p_cutoff AND entry_kind IN ('advance','reimbursement','advance_writeoff') ORDER BY id FOR UPDATE;
 claim_ids:='{}'::uuid[];
 FOR item IN SELECT value FROM jsonb_array_elements(claims) LOOP
  SELECT * INTO r FROM business.company_entries WHERE id=(item->>'entryId')::uuid;
  IF FOUND AND r.group_id=p_group_id AND r.member_id=p_member_id AND r.deleted_at IS NULL
  AND r.status='approved' AND r.reimbursement_id IS NULL AND r.reimbursement_details IS NULL AND r.occurred_on<=p_cutoff
  AND r.entry_kind IN ('expense','allowance') THEN
   claim_ids:=array_append(claim_ids,r.id); claims_minor:=claims_minor+r.amount;
   IF r.version<>(item->>'expectedVersion')::integer THEN changed_ids:=array_append(changed_ids,r.id); END IF;
  END IF;
 END LOOP;
 SELECT coalesce(array_agg(id ORDER BY id),'{}'::uuid[]),
 coalesce(sum(CASE WHEN (entry_kind='reimbursement' AND direction='employee_to_company') OR entry_kind='advance_writeoff' THEN -amount ELSE amount END),0)
 INTO adjustment_ids,credits_minor FROM business.company_entries
 WHERE group_id=p_group_id AND member_id=p_member_id AND deleted_at IS NULL AND status='approved'
 AND reimbursement_id IS NULL AND reimbursement_details IS NULL AND occurred_on<=p_cutoff AND entry_kind IN ('advance','reimbursement','advance_writeoff');
 -- Phase 4: advance already taken back through wage runs is not a credit any more.
 credits_minor:=credits_minor-(SELECT coalesce(sum(recovery_minor),0) FROM business.company_entries WHERE group_id=p_group_id AND member_id=p_member_id AND entry_kind='wage_payment' AND deleted_at IS NULL AND reimbursement_id IS NULL AND period_end<=p_cutoff);
 payout:=claims_minor-credits_minor;
 -- Version changes are tolerated unless they would exceed the requested ceiling.
 IF payout>p_expected_amount_minor THEN
  SELECT coalesce(array_agg(id ORDER BY id),'{}'::uuid[]),coalesce(sum(amount),0) INTO claim_ids,claims_minor
  FROM business.company_entries WHERE id=ANY(claim_ids) AND NOT (id=ANY(changed_ids));
  payout:=claims_minor-credits_minor;
 END IF;
 IF payout>p_expected_amount_minor OR payout<0 OR cardinality(claim_ids)=0 THEN RETURN NULL; END IF;
 SELECT coalesce(array_agg(id ORDER BY id),'{}'::uuid[]) INTO skipped_ids FROM unnest(selected_ids) id WHERE NOT (id=ANY(claim_ids));
 ids:=claim_ids||adjustment_ids;
 PERFORM set_config('waves.company_reimburse',p_reimbursement_id::text,true);
 INSERT INTO business.company_entries(id,group_id,member_id,entry_kind,amount,currency,occurred_on,direction,status,note,created_by,updated_by,reimbursement_details,funding_manager_id)
 VALUES(p_reimbursement_id,p_group_id,p_member_id,'reimbursement',payout::bigint,currency,p_paid_on,'company_to_employee','approved',p_note,actor,actor,
 jsonb_build_object('requestHash',request_hash,'cutoff',p_cutoff,'claimIds',to_jsonb(claim_ids),'adjustmentIds',to_jsonb(adjustment_ids),'skippedIds',to_jsonb(skipped_ids),'claimsMinor',claims_minor::text,'creditsMinor',credits_minor::text,'payoutMinor',payout::text),CASE WHEN business.is_group_admin(p_group_id) THEN NULL ELSE actor END);
 UPDATE business.company_entries SET reimbursement_id=p_reimbursement_id,version=version+1,updated_by=actor,updated_at=now()
 WHERE group_id=p_group_id AND member_id=p_member_id AND entry_kind='wage_payment' AND deleted_at IS NULL AND reimbursement_id IS NULL AND recovery_minor>0 AND period_end<=p_cutoff;
 UPDATE business.company_entries SET reimbursement_id=p_reimbursement_id,
 status=CASE WHEN id=ANY(claim_ids) THEN 'reimbursed' ELSE status END,version=version+1,updated_by=actor,updated_at=now() WHERE id=ANY(ids);
 PERFORM set_config('waves.company_reimburse','',true);
 RETURN p_reimbursement_id;
END $_$;

ALTER FUNCTION business.waves_company_reimburse(p_group_id uuid, p_reimbursement_id uuid, p_member_id uuid, p_claims jsonb, p_adjustments jsonb, p_cutoff date, p_paid_on date, p_expected_amount_minor bigint, p_note text) OWNER TO postgres;

CREATE FUNCTION business.waves_company_reimburse_undo(p_reimbursement_id uuid, p_reason text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
DECLARE r business.company_entries%ROWTYPE; actor uuid; v_reason text:=btrim(coalesce(p_reason,'')); released int;
BEGIN
 r:=business.waves_company_entry_lock(p_reimbursement_id);
 actor:=business.waves_company_actor(r.group_id);
 IF NOT business.waves_company_undo_allowed(r.group_id,r.member_id,r.created_by,r.created_at,actor) THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 IF r.entry_kind<>'reimbursement' OR r.reimbursement_details IS NULL THEN RAISE EXCEPTION 'NOT_UNDOABLE' USING ERRCODE='check_violation'; END IF;
 IF r.deleted_at IS NOT NULL THEN RETURN; END IF;
 IF length(v_reason)<1 THEN RAISE EXCEPTION 'REASON_REQUIRED' USING ERRCODE='check_violation'; END IF;
 IF length(v_reason)>500 THEN RAISE EXCEPTION 'INVALID_DATA' USING ERRCODE='check_violation'; END IF;
 SELECT count(*) INTO released FROM business.company_entries WHERE reimbursement_id=r.id AND id<>r.id AND entry_kind NOT IN ('expense','allowance');
 -- Advances / recoveries released here were netted out of any later payment: undo the latest first.
 IF released>0 AND EXISTS(SELECT 1 FROM business.company_entries x WHERE x.group_id=r.group_id AND x.member_id=r.member_id AND x.deleted_at IS NULL AND x.id<>r.id AND x.created_at>r.created_at
   AND (x.entry_kind='wage_payment' OR (x.entry_kind='reimbursement' AND x.reimbursement_details IS NOT NULL))) THEN RAISE EXCEPTION 'UNDO_LATER_DEPENDS' USING ERRCODE='check_violation'; END IF;
 PERFORM set_config('waves.company_reimburse',r.id::text,true); PERFORM set_config('waves.company_undo',r.id::text,true);
 UPDATE business.company_entries SET reimbursement_id=NULL,status=CASE WHEN entry_kind IN ('expense','allowance') THEN 'approved' ELSE status END,version=version+1,updated_by=actor,updated_at=now()
  WHERE reimbursement_id=r.id AND id<>r.id;
 UPDATE business.company_entries SET deleted_at=now(),void_reason=v_reason,version=version+1,updated_by=actor,updated_at=now() WHERE id=r.id;
 PERFORM set_config('waves.company_reimburse','',true); PERFORM set_config('waves.company_undo','',true);
 PERFORM business.waves_company_notify(r.group_id,ARRAY[r.member_id],actor,'company_payment_undone','A payment to you was undone',v_reason,
  jsonb_build_object('amount',r.amount::text,'currency',r.currency,'description',v_reason),'company_payment_undone:'||r.id);
END $$;

ALTER FUNCTION business.waves_company_reimburse_undo(p_reimbursement_id uuid, p_reason text) OWNER TO postgres;

CREATE FUNCTION business.waves_company_report(p_group_id uuid, p_category text, p_text text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
DECLARE me uuid:=public.waves_current_profile_id(); rl text; gate jsonb; v_id uuid;
BEGIN
 IF me IS NULL THEN RAISE EXCEPTION 'NOT_SIGNED_IN'; END IF;
 SELECT m.role::text INTO rl FROM business.group_members m JOIN business.groups g ON g.id=m.group_id
  WHERE m.group_id=p_group_id AND g.type='company' AND g.deleted_at IS NULL AND m.profile_id=me
  AND m.left_at IS NULL AND m.removed_at IS NULL AND m.merged_into_member_id IS NULL;
 IF rl IS NULL THEN RAISE EXCEPTION 'NOT_A_MEMBER' USING ERRCODE='insufficient_privilege'; END IF;
 IF p_category NOT IN ('fraud','illegal','harassment','wages','other') OR length(btrim(coalesce(p_text,''))) NOT BETWEEN 1 AND 1000 THEN
  RAISE EXCEPTION 'INVALID_DATA' USING ERRCODE='check_violation'; END IF;
 gate:=public.waves_rate_limit('companyreport:'||me::text,'company-report',5,86400);
 IF NOT (gate->>'allowed')::boolean THEN RETURN jsonb_build_object('ok',false,'reason','RATE_LIMITED'); END IF;
 INSERT INTO business.company_complaints(group_id,reporter_profile_id,reporter_role,category,body)
 VALUES(p_group_id,me,rl,p_category,btrim(p_text)) RETURNING id INTO v_id;
 RETURN jsonb_build_object('ok',true,'id',v_id);
END $$;

ALTER FUNCTION business.waves_company_report(p_group_id uuid, p_category text, p_text text) OWNER TO postgres;

CREATE FUNCTION business.waves_company_restamp_on_assign() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
BEGIN
 UPDATE business.company_attendance SET updated_at=now() WHERE member_id=NEW.id;
 UPDATE business.company_work_tasks SET updated_at=now() WHERE member_id=NEW.id;
 RETURN NEW;
END $$;

ALTER FUNCTION business.waves_company_restamp_on_assign() OWNER TO postgres;

CREATE FUNCTION business.waves_company_review_guard() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
BEGIN
 IF TG_OP='UPDATE' AND current_setting('waves.company_undo',true) IS NOT DISTINCT FROM coalesce(OLD.reimbursement_id,OLD.id)::text THEN RETURN NEW; END IF;
 IF NEW.deleted_at IS NULL AND NOT EXISTS(SELECT 1 FROM business.groups WHERE id=NEW.group_id AND deleted_at IS NULL) THEN RAISE EXCEPTION 'GROUP_DELETED'; END IF;
 IF NEW.paid_by_company OR NEW.entry_kind IN ('allocation','pool_return','pool_adjustment','pool_request','wage_payment','advance_writeoff') OR (NEW.entry_kind IN ('advance','reimbursement','wages') AND EXISTS(SELECT 1 FROM business.group_members WHERE id=NEW.created_by AND role::text IN ('manager','admin') AND NOT (TG_OP='UPDATE' AND NEW.status='rejected'))) THEN NEW.status:='approved'; RETURN NEW; END IF;
 IF TG_OP='INSERT' THEN
  IF (SELECT company_approvals_enabled FROM business.groups WHERE id=NEW.group_id)
   OR (public.waves_agent_client_id() IS NOT NULL AND (SELECT company_agent_approval FROM business.groups WHERE id=NEW.group_id)) THEN NEW.status:='submitted'; END IF;
 ELSIF NEW.deleted_at IS NULL AND
  (to_jsonb(NEW)-ARRAY['status','review_note','reviewed_by','reviewed_at','version','updated_by','updated_at','updated_seq'])
  IS DISTINCT FROM
  (to_jsonb(OLD)-ARRAY['status','review_note','reviewed_by','reviewed_at','version','updated_by','updated_at','updated_seq'])
  AND ((SELECT company_approvals_enabled FROM business.groups WHERE id=NEW.group_id)
   OR (public.waves_agent_client_id() IS NOT NULL AND (SELECT company_agent_approval FROM business.groups WHERE id=NEW.group_id))) THEN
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
$$;

ALTER FUNCTION business.waves_company_review_guard() OWNER TO postgres;

CREATE FUNCTION business.waves_company_second_approval_set(p_group_id uuid, p_enabled boolean, p_threshold_minor bigint) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
BEGIN
 PERFORM business.waves_company_actor(p_group_id);
 IF NOT business.is_group_admin(p_group_id) THEN RAISE EXCEPTION 'ADMIN_ONLY' USING ERRCODE='insufficient_privilege'; END IF;
 PERFORM 1 FROM business.groups WHERE id=p_group_id FOR UPDATE;
 IF p_enabled IS NULL OR p_threshold_minor<0 THEN RAISE EXCEPTION 'INVALID_DATA'; END IF;
 IF p_enabled AND (SELECT count(*) FROM business.group_members o WHERE o.group_id=p_group_id AND o.role::text='admin' AND o.profile_id IS NOT NULL AND o.left_at IS NULL AND o.removed_at IS NULL AND o.merged_into_member_id IS NULL)<2 THEN RAISE EXCEPTION 'NEEDS_SECOND_OWNER'; END IF;
 UPDATE business.groups SET company_second_approval=p_enabled,company_second_approval_threshold_minor=CASE WHEN p_enabled THEN p_threshold_minor END,updated_at=now() WHERE id=p_group_id AND deleted_at IS NULL;
END $$;

ALTER FUNCTION business.waves_company_second_approval_set(p_group_id uuid, p_enabled boolean, p_threshold_minor bigint) OWNER TO postgres;

CREATE FUNCTION business.waves_company_second_owner_required(r business.company_entries) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
 SELECT EXISTS(SELECT 1 FROM business.groups g WHERE g.id=r.group_id AND g.company_approvals_enabled AND g.company_second_approval
  AND (SELECT count(*) FROM business.group_members o WHERE o.group_id=g.id AND o.role::text='admin' AND o.profile_id IS NOT NULL AND o.left_at IS NULL AND o.removed_at IS NULL AND o.merged_into_member_id IS NULL)>1
  AND (EXISTS(SELECT 1 FROM business.group_members c WHERE c.id=r.created_by AND c.group_id=r.group_id AND c.role::text='admin' AND c.left_at IS NULL AND c.removed_at IS NULL)
   OR (g.company_second_approval_threshold_minor IS NOT NULL AND r.amount>=g.company_second_approval_threshold_minor)));
$$;

ALTER FUNCTION business.waves_company_second_owner_required(r business.company_entries) OWNER TO postgres;

CREATE FUNCTION business.waves_company_set_two_step(p_group_id uuid, p_on boolean) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
DECLARE v_me business.group_members; v_name text; r record;
BEGIN
 v_me := business.waves_two_step_manager_guard(p_group_id);
 IF p_on IS NULL THEN RAISE EXCEPTION 'INVALID_DATA' USING ERRCODE = 'check_violation'; END IF;
 IF p_on AND NOT coalesce((SELECT enabled FROM public.feature_flags WHERE key = 'company_two_step'), false) THEN
  RAISE EXCEPTION 'FEATURE_OFF: two-step login is not available yet' USING ERRCODE = 'insufficient_privilege';
 END IF;
 UPDATE business.groups SET require_two_step = p_on, updated_at = now()
  WHERE id = p_group_id AND require_two_step IS DISTINCT FROM p_on RETURNING name INTO v_name;
 IF NOT FOUND THEN RETURN; END IF;
 INSERT INTO business.activity_log (group_id, actor_member_id, verb, object_type, object_id, payload)
 VALUES (p_group_id, v_me.id, CASE WHEN p_on THEN 'two_step_on' ELSE 'two_step_off' END, 'group', p_group_id, '{}'::jsonb);
 FOR r IN SELECT DISTINCT m.profile_id FROM business.group_members m WHERE m.group_id = p_group_id AND m.profile_id IS NOT NULL
   AND m.left_at IS NULL AND m.removed_at IS NULL AND m.profile_id <> v_me.profile_id LOOP
  PERFORM business.waves_two_step_notify(r.profile_id, 'two_step_toggle',
   CASE WHEN p_on THEN v_name || ' now asks for two-step login' ELSE v_name || ' no longer asks for two-step login' END,
   CASE WHEN p_on THEN 'Update Waves Business and keep it on your phone: it shows your code.' ELSE 'Nothing to do.' END,
   'two_step_toggle:' || p_group_id || ':' || p_on || ':' || extract(epoch FROM now())::bigint);
 END LOOP;
END $$;

ALTER FUNCTION business.waves_company_set_two_step(p_group_id uuid, p_on boolean) OWNER TO postgres;

CREATE FUNCTION business.waves_company_settings_set(p_group_id uuid, p_default_daily_rate_minor bigint, p_approvals_enabled boolean) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
BEGIN
 PERFORM business.waves_company_actor(p_group_id);
 IF NOT EXISTS(SELECT 1 FROM business.groups WHERE id=p_group_id AND deleted_at IS NULL) THEN RAISE EXCEPTION 'NOT_A_MEMBER' USING ERRCODE='insufficient_privilege'; END IF;
 IF NOT business.is_group_admin(p_group_id) THEN RAISE EXCEPTION 'ADMIN_ONLY' USING ERRCODE='insufficient_privilege'; END IF;
 UPDATE business.groups SET company_default_daily_rate_minor=p_default_daily_rate_minor,
 company_approvals_enabled=p_approvals_enabled,updated_at=now() WHERE id=p_group_id AND deleted_at IS NULL;
 IF NOT FOUND THEN RAISE EXCEPTION 'NOT_A_MEMBER'; END IF;
END
$$;

ALTER FUNCTION business.waves_company_settings_set(p_group_id uuid, p_default_daily_rate_minor bigint, p_approvals_enabled boolean) OWNER TO postgres;

CREATE FUNCTION business.waves_company_slot_apply(p_event_id text, p_type text, p_app_user_id text, p_event_at timestamp with time zone, p_action jsonb) RETURNS text
    LANGUAGE plpgsql
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $_$
DECLARE
 uuid_re constant text:='^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$';
 v_txn text:=p_action->>'store_txn_id'; v_active boolean:=coalesce((p_action->>'active')::boolean,false);
 v_profile uuid; v_out text; s business.company_slots%ROWTYPE;
BEGIN
 IF p_event_id IS NULL OR length(p_event_id)=0 THEN RAISE EXCEPTION 'waves_company_slot_apply needs an event id'; END IF;
 INSERT INTO public.revenuecat_events(id,type,app_user_id,event_at) VALUES(p_event_id,p_type,p_app_user_id,p_event_at) ON CONFLICT(id) DO NOTHING;
 IF NOT FOUND THEN RETURN 'duplicate'; END IF;
 IF v_txn IS NULL OR length(v_txn)=0 THEN v_out:='ignored';
 ELSE
  PERFORM pg_advisory_xact_lock(hashtextextended('company-slot-txn:'||v_txn,0));
  SELECT * INTO s FROM business.company_slots WHERE store_txn_id=v_txn FOR UPDATE;
  IF NOT FOUND THEN
   IF coalesce(p_app_user_id,'') ~ uuid_re THEN v_profile:=p_app_user_id::uuid; END IF;
   IF v_profile IS NULL OR NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=v_profile) THEN v_out:='unknown_user';
   ELSE
    INSERT INTO business.company_slots(store_txn_id,profile_id,active,event_at) VALUES(v_txn,v_profile,v_active,p_event_at);
    v_out:='applied';
   END IF;
  ELSIF s.event_at IS NOT NULL AND p_event_at IS NOT NULL AND s.event_at>p_event_at THEN v_out:='stale';
  ELSE
   UPDATE business.company_slots SET active=v_active,event_at=p_event_at,updated_at=now() WHERE store_txn_id=v_txn;
   IF s.group_id IS NOT NULL THEN PERFORM business.waves_company_slot_lapse_sync(s.group_id); END IF;
   v_out:='applied';
  END IF;
 END IF;
 UPDATE public.revenuecat_events SET outcome=v_out WHERE id=p_event_id;
 RETURN v_out;
END $_$;

ALTER FUNCTION business.waves_company_slot_apply(p_event_id text, p_type text, p_app_user_id text, p_event_at timestamp with time zone, p_action jsonb) OWNER TO postgres;

CREATE FUNCTION business.waves_company_slot_claim(p_profile_id uuid, p_group_id uuid) RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
DECLARE v_txn text;
BEGIN
 SELECT s.store_txn_id INTO v_txn FROM business.company_slots s
  WHERE s.profile_id=p_profile_id AND s.active
   AND (s.group_id IS NULL OR EXISTS(SELECT 1 FROM business.groups g WHERE g.id=s.group_id AND g.deleted_at IS NOT NULL))
  ORDER BY s.created_at LIMIT 1 FOR UPDATE SKIP LOCKED;
 IF v_txn IS NULL THEN RETURN false; END IF;
 UPDATE business.company_slots SET group_id=p_group_id,updated_at=now() WHERE store_txn_id=v_txn;
 RETURN true;
END $$;

ALTER FUNCTION business.waves_company_slot_claim(p_profile_id uuid, p_group_id uuid) OWNER TO postgres;

CREATE FUNCTION business.waves_company_slot_guard() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
DECLARE v_owner uuid:=NEW.created_by;
BEGIN
 IF NEW.type::text<>'company' OR NEW.deleted_at IS NOT NULL OR v_owner IS NULL
  OR public.waves_current_profile_id() IS NULL THEN RETURN NEW; END IF;
 IF TG_OP='UPDATE' AND OLD.type::text='company' AND OLD.deleted_at IS NULL THEN RETURN NEW; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('company-slot:'||v_owner::text,0));
 -- A restored company keeps the slot it already holds.
 IF TG_OP='UPDATE' AND EXISTS(SELECT 1 FROM business.company_slots WHERE group_id=NEW.id AND active) THEN RETURN NEW; END IF;
 IF NOT EXISTS(SELECT 1 FROM business.groups WHERE created_by=v_owner AND type::text='company' AND deleted_at IS NULL AND id<>NEW.id) THEN
  RETURN NEW; -- the first company is free
 END IF;
 IF NOT business.waves_company_slot_claim(v_owner,NEW.id) THEN
  RAISE EXCEPTION 'COMPANY_SLOT_REQUIRED: an extra company needs a company subscription' USING ERRCODE='insufficient_privilege';
 END IF;
 RETURN NEW;
END $$;

ALTER FUNCTION business.waves_company_slot_guard() OWNER TO postgres;

CREATE FUNCTION business.waves_company_slot_lapse_sync(p_group_id uuid) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
DECLARE v_lapsed boolean;
BEGIN
 IF NOT EXISTS(SELECT 1 FROM business.company_slots WHERE group_id=p_group_id) THEN RETURN; END IF;
 v_lapsed:=NOT EXISTS(SELECT 1 FROM business.company_slots WHERE group_id=p_group_id AND active);
 PERFORM set_config('waves.company_slot_sync','on',true);
 UPDATE business.groups SET slot_lapsed_at=CASE WHEN v_lapsed THEN coalesce(slot_lapsed_at,now()) ELSE NULL END
  WHERE id=p_group_id AND (slot_lapsed_at IS NOT NULL) IS DISTINCT FROM v_lapsed;
 PERFORM set_config('waves.company_slot_sync','off',true);
END $$;

ALTER FUNCTION business.waves_company_slot_lapse_sync(p_group_id uuid) OWNER TO postgres;

CREATE FUNCTION business.waves_company_slot_renew(p_group_id uuid) RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
DECLARE v_profile uuid:=public.waves_current_profile_id();
BEGIN
 IF v_profile IS NULL THEN RAISE EXCEPTION 'NOT_AUTHENTICATED' USING ERRCODE='insufficient_privilege'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('company-slot:'||v_profile::text,0));
 IF NOT EXISTS(SELECT 1 FROM business.groups WHERE id=p_group_id AND created_by=v_profile AND type::text='company'
   AND deleted_at IS NULL AND slot_lapsed_at IS NOT NULL) THEN RETURN false; END IF;
 IF NOT business.waves_company_slot_claim(v_profile,p_group_id) THEN RETURN false; END IF;
 PERFORM business.waves_company_slot_lapse_sync(p_group_id);
 RETURN true;
END $$;

ALTER FUNCTION business.waves_company_slot_renew(p_group_id uuid) OWNER TO postgres;

CREATE FUNCTION business.waves_company_slot_status() RETURNS jsonb
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
 SELECT jsonb_build_object(
  'needs_slot', EXISTS(SELECT 1 FROM business.groups WHERE created_by=public.waves_current_profile_id() AND type::text='company' AND deleted_at IS NULL),
  'has_free_slot', EXISTS(SELECT 1 FROM business.company_slots s WHERE s.profile_id=public.waves_current_profile_id() AND s.active
    AND (s.group_id IS NULL OR EXISTS(SELECT 1 FROM business.groups g WHERE g.id=s.group_id AND g.deleted_at IS NOT NULL))))
$$;

ALTER FUNCTION business.waves_company_slot_status() OWNER TO postgres;

CREATE FUNCTION business.waves_company_storage_pack_apply(p_event_id text, p_type text, p_app_user_id text, p_event_at timestamp with time zone, p_action jsonb) RETURNS text
    LANGUAGE plpgsql
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $_$
DECLARE
 uuid_re constant text:='^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$';
 v_txn text:=p_action->>'store_txn_id'; v_bytes bigint:=coalesce((p_action->>'pack_bytes')::bigint,0);
 v_group uuid; v_profile uuid; v_out text; v_rows integer; plan business.company_plans%ROWTYPE;
BEGIN
 IF p_event_id IS NULL OR length(p_event_id)=0 THEN RAISE EXCEPTION 'waves_company_storage_pack_apply needs an event id'; END IF;
 INSERT INTO public.revenuecat_events(id,type,app_user_id,event_at) VALUES(p_event_id,p_type,p_app_user_id,p_event_at) ON CONFLICT(id) DO NOTHING;
 IF NOT FOUND THEN RETURN 'duplicate'; END IF;

 -- A subscription stays with the company it first paid for: the subscriber attribute is mutable
 -- (a later purchase for another company changes it), so only a subscription with no company yet reads it.
 SELECT group_id INTO v_group FROM business.company_plans WHERE pack_txn=v_txn;
 IF v_group IS NULL AND v_bytes>0 AND coalesce(p_action->>'group_id','') ~ uuid_re THEN v_group:=(p_action->>'group_id')::uuid; END IF;
 IF v_group IS NULL THEN v_out:='unknown_company';
 ELSE
  PERFORM pg_advisory_xact_lock(hashtextextended('company-storage:'||v_group::text,0));
  SELECT * INTO plan FROM business.company_plans WHERE group_id=v_group FOR UPDATE;
  IF NOT FOUND THEN v_out:='unknown_company';
  ELSIF v_bytes>0 THEN
   -- Only an owner of the company can attach a pack to it.
   IF coalesce(p_app_user_id,'') ~ uuid_re THEN v_profile:=p_app_user_id::uuid; END IF;
   IF v_profile IS NULL OR NOT EXISTS(SELECT 1 FROM business.group_members WHERE group_id=v_group AND profile_id=v_profile
     AND role='admin' AND left_at IS NULL) THEN v_out:='not_owner';
   ELSIF plan.pack_event_at IS NOT NULL AND p_event_at IS NOT NULL AND plan.pack_event_at>p_event_at THEN v_out:='stale';
   ELSE
    UPDATE business.company_plans SET storage_quota_bytes=business.waves_company_free_storage_bytes()+v_bytes,
     pack_txn=v_txn,pack_profile=v_profile,pack_event_at=p_event_at,updated_at=now() WHERE group_id=v_group;
    v_out:='applied';
   END IF;
  -- Ending reverts the quota but keeps pack_txn: the binding is permanent, so a late event for this
  -- subscription can never attach it to another company. Only the subscription that holds the pack may end it (a switch can expire the old one late).
  ELSIF plan.pack_txn IS DISTINCT FROM v_txn THEN v_out:='stale';
  ELSIF plan.pack_event_at IS NOT NULL AND p_event_at IS NOT NULL AND plan.pack_event_at>p_event_at THEN v_out:='stale';
  ELSE
   UPDATE business.company_plans SET storage_quota_bytes=NULL,pack_event_at=p_event_at,updated_at=now() WHERE group_id=v_group;
   v_out:='applied';
  END IF;
 END IF;
 UPDATE public.revenuecat_events SET outcome=v_out WHERE id=p_event_id;
 RETURN v_out;
END $_$;

ALTER FUNCTION business.waves_company_storage_pack_apply(p_event_id text, p_type text, p_app_user_id text, p_event_at timestamp with time zone, p_action jsonb) OWNER TO postgres;

CREATE FUNCTION business.waves_company_storage_profile_cleanup() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
DECLARE m record;
BEGIN
 -- The account is going: end the person's part in every business, keep the business's records and drop the person from
 -- them. All of it is one transaction with the deletion. The setting lets this trigger's writes past the guards on a
 -- suspended or lapsed business, a team, cash in hand and two-step; it is off again before anything else runs.
 PERFORM set_config('waves.account_erasure','on',true);
 PERFORM 1 FROM business.groups g WHERE EXISTS(SELECT 1 FROM business.group_members x WHERE x.group_id=g.id AND x.profile_id=OLD.id) ORDER BY g.id FOR UPDATE;
 FOR m IN SELECT id,group_id,role::text AS role,left_at IS NULL AND removed_at IS NULL AS live FROM business.group_members WHERE profile_id=OLD.id ORDER BY group_id,id LOOP
  -- A fault in one step must not cost the person their deletion, nor stop the other steps and businesses: it is undone
  -- alone and leaves a warning in the database log, without a name.
  BEGIN
   IF m.live AND m.role='manager' THEN
    UPDATE business.group_members SET manager_id=NULL,updated_at=now() WHERE group_id=m.group_id AND manager_id=m.id;
    UPDATE business.invites SET revoked_at=now() WHERE group_id=m.group_id AND company_manager_id=m.id AND revoked_at IS NULL;
   END IF;
  EXCEPTION WHEN OTHERS THEN
   RAISE WARNING 'account deletion: business % member % step %: % %',m.group_id,m.id,'team',SQLSTATE,SQLERRM;
  END;
  BEGIN
   UPDATE business.group_members
      SET profile_id=NULL,ghost_name='Former member',payment_handle=NULL,payment_rail=NULL,vpa=NULL,invite_email=NULL,invite_phone=NULL,updated_at=now(),
          left_at=CASE WHEN m.live THEN now() ELSE left_at END,
          removed_at=CASE WHEN m.live AND m.role IN ('member','manager') THEN now() ELSE removed_at END,
          employment_ended_on=CASE WHEN m.live AND m.role IN ('member','manager') THEN business.waves_company_day_at(m.group_id,now()) ELSE employment_ended_on END
    WHERE id=m.id;
  EXCEPTION WHEN OTHERS THEN
   -- The only owner of a business that still has people in it: the one refusal, and it stops the whole deletion.
   IF SQLERRM LIKE 'LAST_OWNER_COMPANY:%' THEN RAISE; END IF;
   RAISE WARNING 'account deletion: business % member % step %: % %',m.group_id,m.id,'member',SQLSTATE,SQLERRM;
   -- Erase the person all the same. The place stays open as "Former member" and an owner can end it by hand.
   UPDATE business.group_members
      SET profile_id=NULL,ghost_name='Former member',payment_handle=NULL,payment_rail=NULL,vpa=NULL,invite_email=NULL,invite_phone=NULL
    WHERE id=m.id;
  END;
  BEGIN
   IF m.live THEN
    UPDATE business.company_leave SET status='rejected',decision_note='Employment ended',updated_at=now() WHERE group_id=m.group_id AND member_id=m.id AND status='pending' AND deleted_at IS NULL;
    UPDATE business.company_work_tasks SET helper_ids=array_remove(helper_ids,m.id),updated_at=now() WHERE group_id=m.group_id AND m.id=ANY(helper_ids);
   END IF;
  EXCEPTION WHEN OTHERS THEN
   RAISE WARNING 'account deletion: business % member % step %: % %',m.group_id,m.id,'leave and tasks',SQLSTATE,SQLERRM;
  END;
 END LOOP;
 -- The foreign keys would clear these after this trigger, when a suspended business refuses the write again.
 UPDATE business.group_members SET removed_by=NULL WHERE removed_by=OLD.id;
 UPDATE business.invites SET created_by=NULL WHERE created_by=OLD.id;
 PERFORM set_config('waves.account_erasure','',true);
 DELETE FROM business.storage_objects WHERE owner_profile_id=OLD.id AND company_group_id IS NULL;
 RETURN OLD;
END $$;

ALTER FUNCTION business.waves_company_storage_profile_cleanup() OWNER TO postgres;

CREATE FUNCTION business.waves_company_storage_quota(p_group_id uuid) RETURNS bigint
    LANGUAGE sql STABLE
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
 SELECT coalesce((SELECT storage_quota_bytes FROM business.company_plans WHERE group_id=p_group_id),
  business.waves_company_free_storage_bytes());
$$;

ALTER FUNCTION business.waves_company_storage_quota(p_group_id uuid) OWNER TO postgres;

CREATE FUNCTION business.waves_company_storage_usage(p_group_id uuid) RETURNS TABLE(used_bytes bigint, reserved_bytes bigint, quota_bytes bigint)
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
DECLARE v_me uuid;
BEGIN
 v_me:=business.waves_company_actor(p_group_id);
 IF NOT EXISTS(SELECT 1 FROM business.groups WHERE id=p_group_id AND deleted_at IS NULL) THEN RAISE EXCEPTION 'NOT_A_MEMBER' USING ERRCODE='insufficient_privilege'; END IF;
 -- Owners and managers see the meter (managers get the 80% banner).
 IF NOT business.is_group_admin(p_group_id) AND NOT business.waves_company_manager_ok(p_group_id,v_me) THEN RAISE EXCEPTION 'ADMIN_ONLY' USING ERRCODE='insufficient_privilege'; END IF;
 RETURN QUERY SELECT coalesce(sum(o.bytes) FILTER(WHERE NOT o.pending),0)::bigint,
 coalesce(sum(o.bytes) FILTER(WHERE o.pending),0)::bigint,
 business.waves_company_storage_quota(p_group_id)
 FROM business.storage_objects o WHERE o.company_group_id=p_group_id;
END
$$;

ALTER FUNCTION business.waves_company_storage_usage(p_group_id uuid) OWNER TO postgres;

CREATE FUNCTION business.waves_company_storage_write(p_profile_id uuid, p_group_id uuid, p_path text, p_bytes bigint, p_content_type text, p_commit boolean) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
BEGIN
 IF p_path LIKE 'cf/%' THEN
  PERFORM business.waves_company_file_storage_write(p_profile_id,p_group_id,p_path,p_bytes,p_content_type,p_commit);
 ELSIF p_path ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/'
  AND EXISTS(SELECT 1 FROM business.company_work_tasks WHERE id=split_part(p_path,'/',1)::uuid) THEN
  PERFORM business.waves_company_task_storage_write(p_profile_id,p_group_id,p_path,p_bytes,p_content_type,p_commit);
 ELSIF p_path ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/'
  AND EXISTS(SELECT 1 FROM business.company_vendor_entries WHERE id=split_part(p_path,'/',1)::uuid) THEN
  PERFORM business.waves_company_vendor_storage_write(p_profile_id,p_group_id,p_path,p_bytes,p_content_type,p_commit);
 ELSE
  PERFORM business.waves_company_storage_write_entry(p_profile_id,p_group_id,p_path,p_bytes,p_content_type,p_commit);
 END IF;
END $$;

ALTER FUNCTION business.waves_company_storage_write(p_profile_id uuid, p_group_id uuid, p_path text, p_bytes bigint, p_content_type text, p_commit boolean) OWNER TO postgres;

CREATE FUNCTION business.waves_company_storage_write_entry(p_profile_id uuid, p_group_id uuid, p_path text, p_bytes bigint, p_content_type text, p_commit boolean) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $_$
DECLARE e business.company_entries%ROWTYPE; o business.storage_objects%ROWTYPE;
 base text:=regexp_replace(p_path,'\.thumb\.jpg$',''); quota bigint; used bigint;
BEGIN
 IF p_bytes IS NULL OR p_bytes<=0 OR p_bytes>12582912 OR p_profile_id IS NULL
  OR p_content_type NOT IN ('image/jpeg','image/png','image/webp','image/heic','image/heif')
  OR p_path !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jpg(\.thumb\.jpg)?$' THEN RAISE EXCEPTION 'STORAGE_BAD_INPUT'; END IF;
 e:=business.waves_company_entry_lock(split_part(base,'/',1)::uuid);
 IF e.id IS NULL OR e.deleted_at IS NOT NULL OR e.group_id IS DISTINCT FROM p_group_id OR NOT EXISTS(
  SELECT 1 FROM business.groups g JOIN business.group_members m ON m.group_id=g.id
  WHERE g.id=e.group_id AND g.type='company' AND g.deleted_at IS NULL AND m.profile_id=p_profile_id
   AND m.left_at IS NULL AND ((e.paid_by_company AND m.role::text='manager' AND m.id=e.created_by) OR m.id=e.member_id OR m.role::text='admin' OR (m.role::text='manager' AND EXISTS(SELECT 1 FROM business.group_members t WHERE t.id=e.member_id AND t.manager_id=m.id AND t.role::text='member'))) AND m.removed_at IS NULL AND m.merged_into_member_id IS NULL
 ) THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 IF e.wage_run_id IS NOT NULL OR e.reimbursement_id IS NOT NULL OR e.reimbursement_details IS NOT NULL OR e.entry_kind IN ('allocation','pool_return','pool_adjustment','pool_request') THEN RAISE EXCEPTION 'ENTRY_REIMBURSED'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('company-storage:'||e.group_id::text,0));
 SELECT * INTO o FROM business.storage_objects WHERE logical_bucket='company-entry-images' AND path=p_path FOR UPDATE;
 IF o.path IS NOT NULL AND o.owner_profile_id IS DISTINCT FROM p_profile_id AND NOT EXISTS(
  SELECT 1 FROM business.group_members WHERE group_id=e.group_id AND profile_id=p_profile_id AND left_at IS NULL AND role='admin'
 ) THEN RAISE EXCEPTION 'NOT_UPLOADER' USING ERRCODE='insufficient_privilege'; END IF;
 IF NOT p_commit AND o.path IS NOT NULL AND NOT o.pending THEN RAISE EXCEPTION 'IMMUTABLE_OBJECT'; END IF;
 IF p_commit AND (o.path IS NULL OR NOT o.pending) THEN
  IF o.path IS NOT NULL AND NOT o.pending AND o.bytes=p_bytes AND o.content_type=p_content_type THEN RETURN; END IF;
  RAISE EXCEPTION 'RESERVATION_REQUIRED';
 END IF;
 IF p_path<>base THEN
  IF p_bytes>524288 OR p_content_type<>'image/jpeg' OR NOT EXISTS(
   SELECT 1 FROM business.storage_objects WHERE logical_bucket='company-entry-images' AND path=base AND NOT pending AND company_group_id=e.group_id
  ) THEN RAISE EXCEPTION 'NO_ORIGINAL'; END IF;
 END IF;
 IF o.path IS NULL THEN
  INSERT INTO business.company_image_keys(path,group_id) VALUES(p_path,e.group_id);
 END IF;
 IF NOT p_commit AND (SELECT count(*) FROM business.storage_objects WHERE company_group_id=e.group_id AND owner_profile_id=p_profile_id AND pending AND path<>p_path)>=16 THEN RAISE EXCEPTION 'STORAGE_TOO_MANY_PENDING'; END IF;
 quota:=business.waves_company_storage_quota(e.group_id);
 SELECT coalesce(sum(bytes),0) INTO used FROM business.storage_objects WHERE company_group_id=e.group_id AND path<>p_path;
 IF used+p_bytes>quota THEN RAISE EXCEPTION 'STORAGE_CAP'; END IF;
 INSERT INTO business.storage_objects(logical_bucket,path,owner_profile_id,group_id,company_group_id,bytes,content_type,counted,pending)
 VALUES('company-entry-images',p_path,p_profile_id,e.group_id,e.group_id,p_bytes,p_content_type,false,NOT p_commit)
 ON CONFLICT(logical_bucket,path) DO UPDATE SET bytes=excluded.bytes,content_type=excluded.content_type,
 pending=excluded.pending,updated_at=now();
END $_$;

ALTER FUNCTION business.waves_company_storage_write_entry(p_profile_id uuid, p_group_id uuid, p_path text, p_bytes bigint, p_content_type text, p_commit boolean) OWNER TO postgres;

CREATE FUNCTION business.waves_company_tag_add(p_group_id uuid, p_key text, p_label text, p_unit text DEFAULT NULL::text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
DECLARE actor uuid; tags jsonb; tag jsonb;
BEGIN
 actor:=business.waves_company_actor(p_group_id);
 SELECT company_tags INTO tags FROM business.groups WHERE id=p_group_id AND deleted_at IS NULL FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'GROUP_DELETED' USING ERRCODE='check_violation'; END IF;
 IF EXISTS(SELECT 1 FROM jsonb_array_elements(tags) t WHERE t->>'key'=p_key OR lower(t->>'label')=lower(p_label)) OR jsonb_array_length(tags)>=50 THEN RETURN; END IF;
 tag:=jsonb_build_object('key',p_key,'label',p_label,'addedBy',actor);
 IF p_unit IS NOT NULL THEN tag:=tag||jsonb_build_object('unit',p_unit); END IF;
 IF NOT business.waves_company_tags_valid(jsonb_build_array(tag)) THEN RAISE EXCEPTION 'INVALID_TAGS' USING ERRCODE='check_violation'; END IF;
 UPDATE business.groups SET company_tags=tags||jsonb_build_array(tag),updated_at=now() WHERE id=p_group_id;
END $$;

ALTER FUNCTION business.waves_company_tag_add(p_group_id uuid, p_key text, p_label text, p_unit text) OWNER TO postgres;

CREATE FUNCTION business.waves_company_tags_guard() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
BEGIN
 IF current_user IN ('anon','authenticated') THEN
  IF TG_OP='INSERT' THEN
   IF NEW.company_tags<>'[]'::jsonb OR NEW.company_industry IS NOT NULL THEN
    RAISE EXCEPTION 'FORBIDDEN_COLUMN: use company tag RPCs' USING ERRCODE='insufficient_privilege'; END IF;
  ELSIF (NEW.company_tags,NEW.company_industry) IS DISTINCT FROM (OLD.company_tags,OLD.company_industry) THEN
   RAISE EXCEPTION 'FORBIDDEN_COLUMN: use company tag RPCs' USING ERRCODE='insufficient_privilege';
  END IF;
 END IF;
 RETURN NEW;
END $$;

ALTER FUNCTION business.waves_company_tags_guard() OWNER TO postgres;

CREATE FUNCTION business.waves_company_tags_set(p_group_id uuid, p_tags jsonb, p_industry text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
DECLARE tags jsonb; merged jsonb;
BEGIN
 PERFORM business.waves_company_actor(p_group_id);
 IF NOT business.is_group_admin(p_group_id) THEN RAISE EXCEPTION 'ADMIN_ONLY' USING ERRCODE='insufficient_privilege'; END IF;
 SELECT company_tags INTO tags FROM business.groups WHERE id=p_group_id AND deleted_at IS NULL FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'GROUP_DELETED' USING ERRCODE='check_violation'; END IF;
 IF NOT business.waves_company_tags_valid(p_tags) OR (p_industry IS NOT NULL AND p_industry NOT IN ('construction','transport','field_sales')) THEN
  RAISE EXCEPTION 'INVALID_TAGS' USING ERRCODE='check_violation'; END IF;
 -- Tags are never deleted. A tag another member added since the admin's list was built
 -- is kept (appended), not refused, so a stale offline replacement still applies.
 SELECT p_tags||coalesce(jsonb_agg(o),'[]'::jsonb) INTO merged FROM jsonb_array_elements(tags) o
  WHERE NOT EXISTS(SELECT 1 FROM jsonb_array_elements(p_tags) f WHERE f->>'key'=o->>'key');
 IF NOT business.waves_company_tags_valid(merged) THEN RAISE EXCEPTION 'INVALID_TAGS' USING ERRCODE='check_violation'; END IF;
 UPDATE business.groups SET company_tags=merged,company_industry=p_industry,updated_at=now() WHERE id=p_group_id;
END $$;

ALTER FUNCTION business.waves_company_tags_set(p_group_id uuid, p_tags jsonb, p_industry text) OWNER TO postgres;

CREATE FUNCTION business.waves_company_task_cancel_upload(p_task_id uuid, p_path text, p_profile_id uuid, p_pending_only boolean DEFAULT false) RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $_$
DECLARE e business.company_work_tasks%ROWTYPE; o business.storage_objects%ROWTYPE;
 base text:=regexp_replace(p_path,'\.thumb\.jpg$',''); is_admin boolean;
BEGIN
 SELECT * INTO e FROM business.company_work_tasks WHERE id=p_task_id;
 IF NOT FOUND OR split_part(base,'/',1)<>e.id::text THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(e.group_id::text,4));
 SELECT * INTO e FROM business.company_work_tasks WHERE id=p_task_id FOR UPDATE;
 IF business.waves_company_task_photo_actor(e.id,p_profile_id) IS NULL THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 SELECT EXISTS(SELECT 1 FROM business.group_members WHERE group_id=e.group_id AND profile_id=p_profile_id AND left_at IS NULL AND role='admin') INTO is_admin;
 IF EXISTS(SELECT 1 FROM business.company_work_task_attachments WHERE entry_id=e.id AND storage_path=base) THEN
  RAISE EXCEPTION 'IMMUTABLE_OBJECT';
 END IF;
 SELECT * INTO o FROM business.storage_objects WHERE logical_bucket='company-entry-images' AND path=p_path FOR UPDATE;
 IF o.path IS NULL THEN RETURN false; END IF;
 IF o.company_group_id IS DISTINCT FROM e.group_id OR
  (o.owner_profile_id IS DISTINCT FROM p_profile_id AND NOT is_admin) THEN RAISE EXCEPTION 'NOT_UPLOADER' USING ERRCODE='insufficient_privilege'; END IF;
 IF p_pending_only AND NOT o.pending THEN RETURN false; END IF;
 DELETE FROM business.storage_objects WHERE logical_bucket='company-entry-images'
  AND (path=p_path OR (NOT p_pending_only AND p_path=base AND path=base||'.thumb.jpg'));
 RETURN true;
END $_$;

ALTER FUNCTION business.waves_company_task_cancel_upload(p_task_id uuid, p_path text, p_profile_id uuid, p_pending_only boolean) OWNER TO postgres;

CREATE FUNCTION business.waves_company_task_helpers_clean() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
BEGIN
 NEW.helper_ids:=array_remove(NEW.helper_ids,NEW.member_id);
 RETURN NEW;
END $$;

ALTER FUNCTION business.waves_company_task_helpers_clean() OWNER TO postgres;

CREATE FUNCTION business.waves_company_task_id_guard() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
BEGIN
 IF EXISTS(SELECT 1 FROM business.company_entries WHERE id=NEW.id) OR EXISTS(SELECT 1 FROM business.company_vendor_entries WHERE id=NEW.id) THEN
  RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 RETURN NEW;
END $$;

ALTER FUNCTION business.waves_company_task_id_guard() OWNER TO postgres;

CREATE FUNCTION business.waves_company_task_image_cleanup() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
BEGIN
 IF NEW.deleted_at IS NOT NULL AND OLD.deleted_at IS NULL THEN
  UPDATE business.company_work_task_attachments SET deleted_at=coalesce(deleted_at,now()),updated_at=now() WHERE entry_id=OLD.id AND deleted_at IS NULL;
  DELETE FROM business.storage_objects WHERE logical_bucket='company-entry-images' AND company_group_id=OLD.group_id AND split_part(path,'/',1)=OLD.id::text;
 END IF;
 RETURN NEW;
END $$;

ALTER FUNCTION business.waves_company_task_image_cleanup() OWNER TO postgres;

CREATE FUNCTION business.waves_company_task_photo_actor(p_task_id uuid, p_profile_id uuid) RETURNS uuid
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
 SELECT m.id FROM business.company_work_tasks k
 JOIN business.group_members a ON a.id=k.member_id AND a.group_id=k.group_id
 JOIN business.group_members m ON m.group_id=k.group_id
 JOIN business.groups g ON g.id=k.group_id
 WHERE k.id=p_task_id AND k.deleted_at IS NULL AND g.type='company' AND g.deleted_at IS NULL
 AND m.profile_id=p_profile_id AND m.left_at IS NULL AND m.removed_at IS NULL AND m.merged_into_member_id IS NULL
 AND (m.role::text='admin' OR (m.role::text='manager' AND a.role::text='member' AND a.manager_id=m.id)
  OR m.id=k.member_id OR m.id=ANY(k.helper_ids)); -- changed: assignee and helpers
$$;

ALTER FUNCTION business.waves_company_task_photo_actor(p_task_id uuid, p_profile_id uuid) OWNER TO postgres;

CREATE FUNCTION business.waves_company_task_photo_restamp() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
BEGIN
 IF TG_TABLE_NAME='company_work_tasks' THEN
  UPDATE business.company_work_task_attachments SET updated_at=now() WHERE entry_id=NEW.id;
 ELSE
  UPDATE business.company_work_task_attachments SET updated_at=now() WHERE entry_id IN(SELECT id FROM business.company_work_tasks WHERE member_id=NEW.id);
 END IF;
 RETURN NEW;
END $$;

ALTER FUNCTION business.waves_company_task_photo_restamp() OWNER TO postgres;

CREATE FUNCTION business.waves_company_task_seq() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
BEGIN
 IF TG_OP='UPDATE' THEN NEW.seq:=OLD.seq; RETURN NEW; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(NEW.group_id::text,9));
 SELECT coalesce(max(seq),0)+1 INTO NEW.seq FROM business.company_work_tasks WHERE group_id=NEW.group_id;
 RETURN NEW;
END $$;

ALTER FUNCTION business.waves_company_task_seq() OWNER TO postgres;

CREATE FUNCTION business.waves_company_task_storage_write(p_profile_id uuid, p_group_id uuid, p_path text, p_bytes bigint, p_content_type text, p_commit boolean) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $_$
DECLARE e business.company_work_tasks%ROWTYPE; o business.storage_objects%ROWTYPE;
 base text:=regexp_replace(p_path,'\.thumb\.jpg$',''); quota bigint; used bigint;
BEGIN
 IF p_bytes IS NULL OR p_bytes<=0 OR p_bytes>12582912 OR p_profile_id IS NULL
  OR p_content_type NOT IN ('image/jpeg','image/png','image/webp','image/heic','image/heif')
  OR p_path !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jpg(\.thumb\.jpg)?$' THEN RAISE EXCEPTION 'STORAGE_BAD_INPUT'; END IF;
 SELECT * INTO e FROM business.company_work_tasks WHERE id=split_part(base,'/',1)::uuid;
 IF NOT FOUND THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(e.group_id::text,4));
 SELECT * INTO e FROM business.company_work_tasks WHERE id=e.id FOR UPDATE;
 IF e.group_id IS DISTINCT FROM p_group_id OR business.waves_company_task_photo_actor(e.id,p_profile_id) IS NULL THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('company-storage:'||e.group_id::text,0));
 SELECT * INTO o FROM business.storage_objects WHERE logical_bucket='company-entry-images' AND path=p_path FOR UPDATE;
 IF o.path IS NOT NULL AND o.owner_profile_id IS DISTINCT FROM p_profile_id AND NOT EXISTS(
  SELECT 1 FROM business.group_members WHERE group_id=e.group_id AND profile_id=p_profile_id AND left_at IS NULL AND role='admin'
 ) THEN RAISE EXCEPTION 'NOT_UPLOADER' USING ERRCODE='insufficient_privilege'; END IF;
 IF NOT p_commit AND o.path IS NOT NULL AND NOT o.pending THEN RAISE EXCEPTION 'IMMUTABLE_OBJECT'; END IF;
 IF p_commit AND (o.path IS NULL OR NOT o.pending) THEN
  IF o.path IS NOT NULL AND NOT o.pending AND o.bytes=p_bytes AND o.content_type=p_content_type THEN RETURN; END IF;
  RAISE EXCEPTION 'RESERVATION_REQUIRED';
 END IF;
 IF p_path<>base THEN
  IF p_bytes>524288 OR p_content_type<>'image/jpeg' OR NOT EXISTS(
   SELECT 1 FROM business.storage_objects WHERE logical_bucket='company-entry-images' AND path=base AND NOT pending AND company_group_id=e.group_id
  ) THEN RAISE EXCEPTION 'NO_ORIGINAL'; END IF;
 END IF;
 IF o.path IS NULL THEN
  INSERT INTO business.company_image_keys(path,group_id) VALUES(p_path,e.group_id);
 END IF;
 IF NOT p_commit AND (SELECT count(*) FROM business.storage_objects WHERE company_group_id=e.group_id AND owner_profile_id=p_profile_id AND pending AND path<>p_path)>=16 THEN RAISE EXCEPTION 'STORAGE_TOO_MANY_PENDING'; END IF;
 quota:=business.waves_company_storage_quota(e.group_id);
 SELECT coalesce(sum(bytes),0) INTO used FROM business.storage_objects WHERE company_group_id=e.group_id AND path<>p_path;
 IF used+p_bytes>quota THEN RAISE EXCEPTION 'STORAGE_CAP'; END IF;
 INSERT INTO business.storage_objects(logical_bucket,path,owner_profile_id,group_id,company_group_id,bytes,content_type,counted,pending)
 VALUES('company-entry-images',p_path,p_profile_id,e.group_id,e.group_id,p_bytes,p_content_type,false,NOT p_commit)
 ON CONFLICT(logical_bucket,path) DO UPDATE SET bytes=excluded.bytes,content_type=excluded.content_type,
 pending=excluded.pending,updated_at=now();
END $_$;

ALTER FUNCTION business.waves_company_task_storage_write(p_profile_id uuid, p_group_id uuid, p_path text, p_bytes bigint, p_content_type text, p_commit boolean) OWNER TO postgres;

CREATE FUNCTION business.waves_company_team(p_group_id uuid, p_member_id uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
 SELECT (SELECT EXISTS(SELECT 1 FROM business.group_members me JOIN business.group_members t ON t.group_id=me.group_id
 JOIN business.groups g ON g.id=me.group_id WHERE me.group_id=p_group_id AND t.id=p_member_id
 AND me.profile_id=public.waves_current_profile_id() AND me.role::text='manager'
 AND me.left_at IS NULL AND me.removed_at IS NULL AND me.merged_into_member_id IS NULL
 AND t.role::text='member' AND t.manager_id=me.id AND g.deleted_at IS NULL AND g.type='company'))
  AND business.waves_two_step_ok(p_group_id);
$$;

ALTER FUNCTION business.waves_company_team(p_group_id uuid, p_member_id uuid) OWNER TO postgres;

CREATE FUNCTION business.waves_company_ticket_can(p_group_id uuid, p_assignee uuid, p_created_by uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
 SELECT (SELECT EXISTS(SELECT 1 FROM business.group_members me JOIN business.groups g ON g.id=me.group_id
 WHERE me.group_id=p_group_id AND g.type='company' AND g.deleted_at IS NULL
 AND me.profile_id=public.waves_current_profile_id() AND me.left_at IS NULL AND me.removed_at IS NULL AND me.merged_into_member_id IS NULL
 AND (me.role::text='admin'
  OR (me.role::text IN ('manager','member') AND (p_assignee=me.id OR p_created_by=me.id))
  OR (me.role::text='manager' AND EXISTS(SELECT 1 FROM business.group_members a WHERE a.id=p_assignee AND a.group_id=p_group_id AND a.role::text='member' AND a.manager_id=me.id)))))
  AND business.waves_two_step_ok(p_group_id);
$$;

ALTER FUNCTION business.waves_company_ticket_can(p_group_id uuid, p_assignee uuid, p_created_by uuid) OWNER TO postgres;

CREATE FUNCTION business.waves_company_ticket_comment_add(p_group_id uuid, p_event_id uuid, p_ticket_id uuid, p_body text) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
DECLARE me uuid; v_body text:=btrim(coalesce(p_body,''));
BEGIN
 me:=business.waves_company_actor(p_group_id);
 IF p_event_id IS NULL OR v_body='' OR length(v_body)>1000 THEN RAISE EXCEPTION 'INVALID_DATA' USING ERRCODE='check_violation'; END IF;
 IF NOT business.waves_company_ticket_visible(p_group_id,p_ticket_id) OR EXISTS(SELECT 1 FROM business.company_tickets WHERE id=p_ticket_id AND deleted_at IS NOT NULL) THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 IF EXISTS(SELECT 1 FROM business.company_ticket_events WHERE id=p_event_id) THEN
  IF EXISTS(SELECT 1 FROM business.company_ticket_events WHERE id=p_event_id AND group_id=p_group_id AND ticket_id=p_ticket_id AND kind='comment' AND created_by=me) THEN RETURN p_event_id; END IF;
  RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege';
 END IF;
 INSERT INTO business.company_ticket_events(id,group_id,ticket_id,kind,body,created_by) VALUES(p_event_id,p_group_id,p_ticket_id,'comment',v_body,me);
 RETURN p_event_id;
END $$;

ALTER FUNCTION business.waves_company_ticket_comment_add(p_group_id uuid, p_event_id uuid, p_ticket_id uuid, p_body text) OWNER TO postgres;

CREATE FUNCTION business.waves_company_ticket_remove(p_ticket_id uuid) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
DECLARE r business.company_tickets%ROWTYPE; me uuid; rl text;
BEGIN
 SELECT * INTO r FROM business.company_tickets WHERE id=p_ticket_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 me:=business.waves_company_actor(r.group_id);
 SELECT role::text INTO rl FROM business.group_members WHERE id=me;
 IF rl NOT IN ('admin','manager') OR NOT business.waves_company_ticket_can(r.group_id,r.assignee_member_id,r.created_by) THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 IF r.deleted_at IS NOT NULL THEN RETURN; END IF;
 UPDATE business.company_tickets SET deleted_at=now(),version=version+1,updated_by=me,updated_at=now() WHERE id=r.id;
END $$;

ALTER FUNCTION business.waves_company_ticket_remove(p_ticket_id uuid) OWNER TO postgres;

CREATE FUNCTION business.waves_company_ticket_restamp() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
BEGIN
 UPDATE business.company_ticket_events SET updated_at=now() WHERE ticket_id IN (SELECT id FROM business.company_tickets WHERE assignee_member_id=NEW.id);
 UPDATE business.company_tickets SET updated_at=now() WHERE assignee_member_id=NEW.id;
 RETURN NEW;
END $$;

ALTER FUNCTION business.waves_company_ticket_restamp() OWNER TO postgres;

CREATE FUNCTION business.waves_company_ticket_set(p_group_id uuid, p_ticket_id uuid, p_data jsonb) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
DECLARE me uuid; rl text; r business.company_tickets%ROWTYPE;
 v_title text; v_details text; v_prio text; v_assignee uuid; v_client uuid; v_due timestamptz; v_cname text; v_cphone text; v_n integer;
BEGIN
 me:=business.waves_company_actor(p_group_id);
 SELECT role::text INTO rl FROM business.group_members WHERE id=me;
 IF rl NOT IN ('admin','manager','member') THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 IF p_ticket_id IS NULL OR jsonb_typeof(p_data) IS DISTINCT FROM 'object'
  OR EXISTS(SELECT 1 FROM jsonb_object_keys(p_data) k WHERE k NOT IN ('clientId','title','details','priority','assigneeMemberId','dueAt')) THEN RAISE EXCEPTION 'INVALID_DATA' USING ERRCODE='check_violation'; END IF;
 v_title:=btrim(coalesce(p_data->>'title','')); v_details:=nullif(btrim(coalesce(p_data->>'details','')),''); v_prio:=coalesce(nullif(p_data->>'priority',''),'normal');
 IF v_title='' OR length(v_title)>120 OR length(coalesce(v_details,''))>1000 OR v_prio NOT IN ('low','normal','high','urgent') THEN RAISE EXCEPTION 'INVALID_DATA' USING ERRCODE='check_violation'; END IF;
 BEGIN
  v_client:=nullif(p_data->>'clientId','')::uuid; v_assignee:=nullif(p_data->>'assigneeMemberId','')::uuid; v_due:=nullif(p_data->>'dueAt','')::timestamptz;
 EXCEPTION WHEN invalid_text_representation OR datetime_field_overflow OR invalid_datetime_format THEN RAISE EXCEPTION 'INVALID_DATA' USING ERRCODE='check_violation'; END;
 IF v_assignee IS NULL THEN RAISE EXCEPTION 'INVALID_DATA: assignee' USING ERRCODE='check_violation'; END IF;
 v_due:=coalesce(v_due,now()+CASE v_prio WHEN 'urgent' THEN interval '4 hours' WHEN 'high' THEN interval '1 day' WHEN 'normal' THEN interval '3 days' ELSE interval '7 days' END);
 IF v_due>now()+interval '400 days' OR v_due<now()-interval '400 days' THEN RAISE EXCEPTION 'INVALID_DATA: due' USING ERRCODE='check_violation'; END IF;
 IF NOT EXISTS(SELECT 1 FROM business.group_members WHERE id=v_assignee AND group_id=p_group_id AND role::text IN ('admin','manager','member') AND left_at IS NULL AND removed_at IS NULL AND merged_into_member_id IS NULL) THEN RAISE EXCEPTION 'UNKNOWN_MEMBER' USING ERRCODE='insufficient_privilege'; END IF;
 PERFORM 1 FROM business.groups WHERE id=p_group_id FOR UPDATE;
 SELECT * INTO r FROM business.company_tickets WHERE id=p_ticket_id;
 IF FOUND THEN
  IF r.group_id<>p_group_id OR r.deleted_at IS NOT NULL OR NOT business.waves_company_ticket_can(r.group_id,r.assignee_member_id,r.created_by) THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 END IF;
 -- A newly linked client must be one the caller can see; an unchanged link stays even if the caller cannot see the client.
 IF v_client IS NOT NULL AND v_client IS DISTINCT FROM r.client_id THEN
  SELECT name,phone INTO v_cname,v_cphone FROM business.company_clients WHERE id=v_client AND group_id=p_group_id AND deleted_at IS NULL AND business.waves_company_client_visible(p_group_id,id);
  IF NOT FOUND THEN RAISE EXCEPTION 'INVALID_DATA: client' USING ERRCODE='check_violation'; END IF;
 ELSIF v_client IS NOT NULL THEN v_cname:=r.client_name; v_cphone:=r.client_phone; END IF;
 IF r.id IS NOT NULL THEN
  IF r.title=v_title AND r.details IS NOT DISTINCT FROM v_details AND r.priority=v_prio AND r.assignee_member_id=v_assignee AND r.client_id IS NOT DISTINCT FROM v_client AND r.due_at=v_due THEN RETURN r.id; END IF;
  IF v_assignee<>r.assignee_member_id THEN
   INSERT INTO business.company_ticket_events(id,group_id,ticket_id,kind,member_id,created_by) VALUES(gen_random_uuid(),p_group_id,r.id,'assigned',v_assignee,me);
   -- The new assignee's next pull must carry the history.
   UPDATE business.company_ticket_events SET updated_at=now() WHERE ticket_id=r.id;
  END IF;
  UPDATE business.company_tickets SET client_id=v_client,client_name=v_cname,client_phone=v_cphone,title=v_title,details=v_details,priority=v_prio,assignee_member_id=v_assignee,due_at=v_due,
   version=version+1,updated_by=me,updated_at=now() WHERE id=r.id;
  RETURN r.id;
 END IF;
 IF EXISTS(SELECT 1 FROM business.company_tickets WHERE id=p_ticket_id) THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 SELECT coalesce(max(number),0)+1 INTO v_n FROM business.company_tickets WHERE group_id=p_group_id;
 INSERT INTO business.company_tickets(id,group_id,client_id,client_name,client_phone,number,title,details,priority,assignee_member_id,due_at,created_by,updated_by)
 VALUES(p_ticket_id,p_group_id,v_client,v_cname,v_cphone,v_n,v_title,v_details,v_prio,v_assignee,v_due,me,me);
 INSERT INTO business.company_ticket_events(id,group_id,ticket_id,kind,member_id,created_by) VALUES(gen_random_uuid(),p_group_id,p_ticket_id,'created',v_assignee,me);
 RETURN p_ticket_id;
END $$;

ALTER FUNCTION business.waves_company_ticket_set(p_group_id uuid, p_ticket_id uuid, p_data jsonb) OWNER TO postgres;

CREATE FUNCTION business.waves_company_ticket_status(p_ticket_id uuid, p_status text, p_note text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
DECLARE r business.company_tickets%ROWTYPE; me uuid; v_note text:=nullif(btrim(coalesce(p_note,'')),'');
BEGIN
 IF p_status IS NULL OR p_status NOT IN ('open','in_progress','resolved','closed') OR length(coalesce(v_note,''))>500 THEN RAISE EXCEPTION 'INVALID_DATA' USING ERRCODE='check_violation'; END IF;
 SELECT * INTO r FROM business.company_tickets WHERE id=p_ticket_id FOR UPDATE;
 IF NOT FOUND OR r.deleted_at IS NOT NULL THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 me:=business.waves_company_actor(r.group_id);
 IF NOT business.waves_company_ticket_can(r.group_id,r.assignee_member_id,r.created_by) THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 IF r.status=p_status THEN RETURN; END IF;
 IF NOT ((r.status='open' AND p_status IN ('in_progress','resolved'))
  OR (r.status='in_progress' AND p_status='resolved')
  OR (r.status='resolved' AND p_status IN ('open','closed'))
  OR (r.status='closed' AND p_status='open')) THEN RETURN; END IF;
 IF p_status='resolved' AND v_note IS NULL THEN RAISE EXCEPTION 'INVALID_DATA: note' USING ERRCODE='check_violation'; END IF;
 UPDATE business.company_tickets SET status=p_status,
  resolution=CASE WHEN p_status='resolved' THEN v_note WHEN p_status='open' THEN NULL ELSE resolution END,
  resolved_at=CASE WHEN p_status='resolved' THEN now() WHEN p_status='open' THEN NULL ELSE coalesce(resolved_at,now()) END,
  due_at=CASE WHEN p_status='open' THEN now()+CASE priority WHEN 'urgent' THEN interval '4 hours' WHEN 'high' THEN interval '1 day' WHEN 'normal' THEN interval '3 days' ELSE interval '7 days' END ELSE due_at END,
  version=version+1,updated_by=me,updated_at=now() WHERE id=r.id;
 INSERT INTO business.company_ticket_events(id,group_id,ticket_id,kind,body,to_status,created_by) VALUES(gen_random_uuid(),r.group_id,r.id,'status',CASE WHEN p_status='resolved' THEN v_note END,p_status,me);
END $$;

ALTER FUNCTION business.waves_company_ticket_status(p_ticket_id uuid, p_status text, p_note text) OWNER TO postgres;

CREATE FUNCTION business.waves_company_ticket_visible(p_group_id uuid, p_ticket_id uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
 SELECT EXISTS(SELECT 1 FROM business.company_tickets t WHERE t.id=p_ticket_id AND t.group_id=p_group_id
 AND business.waves_company_ticket_can(t.group_id,t.assignee_member_id,t.created_by));
$$;

ALTER FUNCTION business.waves_company_ticket_visible(p_group_id uuid, p_ticket_id uuid) OWNER TO postgres;

CREATE FUNCTION business.waves_company_two_step_overview(p_group_id uuid) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
DECLARE v_me business.group_members;
BEGIN
 v_me := business.waves_two_step_manager_guard(p_group_id);
 RETURN jsonb_build_object(
  'requireTwoStep', (SELECT require_two_step FROM business.groups WHERE id = p_group_id),
  'members', coalesce((SELECT jsonb_agg(jsonb_build_object('memberId', m.id, 'name', coalesce(p.display_name, 'Someone'),
     'role', m.role::text, 'canReset', business.waves_two_step_may_act_for(p_group_id, m.profile_id),
     'hasFactor', EXISTS (SELECT 1 FROM public.two_step_secrets s WHERE s.profile_id = m.profile_id AND s.active),
     'appVersion', (SELECT d.app_version FROM public.device_sessions d WHERE d.profile_id = m.profile_id AND d.revoked_at IS NULL
        ORDER BY d.last_seen_at DESC LIMIT 1)) ORDER BY p.display_name)
    FROM business.group_members m JOIN public.profiles p ON p.id = m.profile_id
   WHERE m.group_id = p_group_id AND m.left_at IS NULL AND m.removed_at IS NULL AND m.merged_into_member_id IS NULL
     AND (v_me.role::text = 'admin' OR business.waves_company_detail(p_group_id, m.id))), '[]'::jsonb),
  'pendingDevices', coalesce((SELECT jsonb_agg(jsonb_build_object('requestId', r.id, 'memberId', m.id,
     'name', coalesce(p.display_name, 'Someone'), 'platform', r.platform, 'createdAt', r.created_at) ORDER BY r.created_at)
    FROM public.two_step_device_requests r JOIN business.group_members m ON m.profile_id = r.profile_id AND m.group_id = p_group_id
    JOIN public.profiles p ON p.id = r.profile_id
   WHERE r.status = 'pending' AND r.created_at > now() - interval '7 days' AND m.left_at IS NULL AND m.removed_at IS NULL
     AND r.profile_id <> v_me.profile_id
     AND business.waves_two_step_may_act_for(p_group_id, r.profile_id)), '[]'::jsonb));
END $$;

ALTER FUNCTION business.waves_company_two_step_overview(p_group_id uuid) OWNER TO postgres;

CREATE FUNCTION business.waves_company_type_guard() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
BEGIN
 IF NEW.type IS DISTINCT FROM OLD.type AND (NEW.type = 'company' OR OLD.type = 'company') THEN
  RAISE EXCEPTION 'COMPANY_TYPE_IMMUTABLE' USING ERRCODE = 'check_violation';
 END IF;
 RETURN NEW;
END $$;

ALTER FUNCTION business.waves_company_type_guard() OWNER TO postgres;

CREATE FUNCTION business.waves_company_undo_allowed(p_group_id uuid, p_member_id uuid, p_created_by uuid, p_created_at timestamp with time zone, p_actor uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
 SELECT public.waves_agent_client_id() IS NULL AND (business.is_group_admin(p_group_id)
  OR (p_created_by IS NOT DISTINCT FROM p_actor AND p_created_at>now()-interval '24 hours' AND p_member_id IS NOT NULL AND business.waves_company_team(p_group_id,p_member_id))) $$;

ALTER FUNCTION business.waves_company_undo_allowed(p_group_id uuid, p_member_id uuid, p_created_by uuid, p_created_at timestamp with time zone, p_actor uuid) OWNER TO postgres;

CREATE FUNCTION business.waves_company_vendor_bill_fields(p_group_id uuid, p_data jsonb, OUT v_invoice text, OUT v_project uuid, OUT v_due date) RETURNS record
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $_$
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
  IF NOT EXISTS(SELECT 1 FROM business.company_projects WHERE id=v_project AND group_id=p_group_id AND deleted_at IS NULL AND archived_at IS NULL)
   OR NOT business.waves_company_project_visible(p_group_id,v_project) THEN RAISE EXCEPTION 'INVALID_PROJECT' USING ERRCODE='check_violation'; END IF;
 END IF;
END $_$;

ALTER FUNCTION business.waves_company_vendor_bill_fields(p_group_id uuid, p_data jsonb, OUT v_invoice text, OUT v_project uuid, OUT v_due date) OWNER TO postgres;

CREATE FUNCTION business.waves_company_vendor_cancel_upload(p_entry_id uuid, p_path text, p_profile_id uuid, p_pending_only boolean DEFAULT false) RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $_$
DECLARE e business.company_vendor_entries%ROWTYPE; o business.storage_objects%ROWTYPE;
 base text:=regexp_replace(p_path,'\.thumb\.jpg$',''); is_admin boolean;
BEGIN
 SELECT * INTO e FROM business.company_vendor_entries WHERE id=p_entry_id;
 IF NOT FOUND OR split_part(base,'/',1)<>e.id::text THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(e.group_id::text,4));
 SELECT * INTO e FROM business.company_vendor_entries WHERE id=p_entry_id FOR UPDATE;
 IF business.waves_company_vendor_photo_actor(e.id,p_profile_id) IS NULL THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 SELECT EXISTS(SELECT 1 FROM business.group_members WHERE group_id=e.group_id AND profile_id=p_profile_id AND left_at IS NULL AND role='admin') INTO is_admin;
 IF EXISTS(SELECT 1 FROM business.company_vendor_entry_attachments WHERE entry_id=e.id AND storage_path=base) THEN
  RAISE EXCEPTION 'IMMUTABLE_OBJECT';
 END IF;
 SELECT * INTO o FROM business.storage_objects WHERE logical_bucket='company-entry-images' AND path=p_path FOR UPDATE;
 IF o.path IS NULL THEN RETURN false; END IF;
 IF o.company_group_id IS DISTINCT FROM e.group_id OR
  (o.owner_profile_id IS DISTINCT FROM p_profile_id AND NOT is_admin) THEN RAISE EXCEPTION 'NOT_UPLOADER' USING ERRCODE='insufficient_privilege'; END IF;
 IF p_pending_only AND NOT o.pending THEN RETURN false; END IF;
 DELETE FROM business.storage_objects WHERE logical_bucket='company-entry-images'
  AND (path=p_path OR (NOT p_pending_only AND p_path=base AND path=base||'.thumb.jpg'));
 RETURN true;
END $_$;

ALTER FUNCTION business.waves_company_vendor_cancel_upload(p_entry_id uuid, p_path text, p_profile_id uuid, p_pending_only boolean) OWNER TO postgres;

CREATE FUNCTION business.waves_company_vendor_categories_sync() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
DECLARE a text[]; x text; c text; seen text[]:='{}'; res text[]:='{}';
BEGIN
 IF TG_OP='UPDATE' AND NEW.categories IS NOT DISTINCT FROM OLD.categories AND NEW.category IS DISTINCT FROM OLD.category THEN
  -- Old client: it only knows `category`. Replace (or clear) the first one and keep the rest.
  c:=nullif(btrim(coalesce(NEW.category,'')),'');
  a:=CASE WHEN c IS NULL THEN '{}' ELSE ARRAY[c] END;
  FOREACH x IN ARRAY coalesce(OLD.categories[2:],'{}') LOOP
   IF c IS NULL OR lower(x)<>lower(c) THEN a:=a||x; END IF;
  END LOOP;
 ELSIF TG_OP='INSERT' AND cardinality(NEW.categories)=0 AND nullif(btrim(coalesce(NEW.category,'')),'') IS NOT NULL THEN
  a:=ARRAY[btrim(NEW.category)];
 ELSE
  a:=NEW.categories;
 END IF;
 FOREACH x IN ARRAY a LOOP
  x:=btrim(x);
  IF x IS NULL OR length(x) NOT BETWEEN 1 AND 40 OR lower(x)=ANY(seen) THEN RAISE EXCEPTION 'INVALID_DATA: category' USING ERRCODE='check_violation'; END IF;
  seen:=seen||lower(x); res:=res||x;
 END LOOP;
 NEW.categories:=res;
 NEW.category:=res[1];
 RETURN NEW;
END $$;

ALTER FUNCTION business.waves_company_vendor_categories_sync() OWNER TO postgres;

CREATE FUNCTION business.waves_company_vendor_details_set(p_group_id uuid, p_vendor_id uuid, p_data jsonb) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
DECLARE me uuid; rl text; d jsonb; nm text; old business.company_vendor_details%ROWTYPE; chg boolean;
BEGIN
 SELECT * INTO me,rl FROM business.waves_company_vendor_role(p_group_id);
 IF p_vendor_id IS NULL OR rl NOT IN ('admin','manager','vendor')
  OR NOT EXISTS(SELECT 1 FROM business.company_vendors WHERE id=p_vendor_id AND group_id=p_group_id AND deleted_at IS NULL)
  OR NOT business.waves_company_vendor_visible(p_group_id,p_vendor_id) THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 IF business.waves_company_is_blocked(p_group_id) THEN RAISE EXCEPTION 'COMPANY_BLOCKED' USING ERRCODE='insufficient_privilege'; END IF;
 d:=business.waves_company_card_clean(p_data);
 nm:=business.waves_company_card_name(me);
 PERFORM 1 FROM business.company_vendors WHERE id=p_vendor_id FOR UPDATE;
 SELECT * INTO old FROM business.company_vendor_details WHERE vendor_id=p_vendor_id;
 chg:=(old.bank_name,old.bank_account,old.ifsc,old.upi) IS DISTINCT FROM (d->>'bankName',d->>'bankAccount',d->>'ifsc',d->>'upi');
 d:=d||jsonb_build_object('phone',business.waves_company_phone(d->>'phone',old.phone));
 INSERT INTO business.company_vendor_details(vendor_id,group_id,bank_name,bank_account,ifsc,upi,pan,address,phone,email,gstin,note,bank_changed_at,bank_changed_by,updated_by,updated_by_name)
 VALUES(p_vendor_id,p_group_id,d->>'bankName',d->>'bankAccount',d->>'ifsc',d->>'upi',d->>'pan',d->>'address',d->>'phone',d->>'email',d->>'gstin',d->>'note',
  CASE WHEN chg THEN now() END,CASE WHEN chg THEN me END,me,nm)
 ON CONFLICT(vendor_id) DO UPDATE SET bank_name=excluded.bank_name,bank_account=excluded.bank_account,ifsc=excluded.ifsc,upi=excluded.upi,pan=excluded.pan,
  address=excluded.address,phone=excluded.phone,email=excluded.email,gstin=excluded.gstin,note=excluded.note,
  bank_changed_at=CASE WHEN chg THEN now() ELSE company_vendor_details.bank_changed_at END,
  bank_changed_by=CASE WHEN chg THEN me ELSE company_vendor_details.bank_changed_by END,
  updated_by=me,updated_by_name=nm,updated_at=now(),deleted_at=NULL;
END $$;

ALTER FUNCTION business.waves_company_vendor_details_set(p_group_id uuid, p_vendor_id uuid, p_data jsonb) OWNER TO postgres;

CREATE FUNCTION business.waves_company_vendor_entry_bounds_guard() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
BEGIN
 PERFORM business.waves_company_entry_bounds(0,NEW.occurred_on,NOT business.is_group_admin(NEW.group_id));
 RETURN NEW;
END $$;

ALTER FUNCTION business.waves_company_vendor_entry_bounds_guard() OWNER TO postgres;

CREATE FUNCTION business.waves_company_vendor_entry_create(p_group_id uuid, p_entry_id uuid, p_vendor_id uuid, p_kind text, p_data jsonb) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $_$
DECLARE me uuid; rl text; v business.company_vendors%ROWTYPE; r business.company_vendor_entries%ROWTYPE; h text; v_amount bigint; v_status text:='approved'; v_fund uuid;
 v_due date; v_method text; v_ref text; v_invoice text; v_project uuid;
BEGIN
 SELECT * INTO me,rl FROM business.waves_company_vendor_role(p_group_id);
 IF p_entry_id IS NULL OR p_kind NOT IN ('bill','advance','payment') OR jsonb_typeof(p_data) IS DISTINCT FROM 'object'
  OR EXISTS(SELECT 1 FROM jsonb_object_keys(p_data) k WHERE k NOT IN ('amount','occurredOn','note','dueOn','method','reference','invoiceNo','projectId')) THEN RAISE EXCEPTION 'INVALID_DATA' USING ERRCODE='check_violation'; END IF;
 IF p_data->>'amount' !~ '^[0-9]{1,15}$' OR (p_data->>'amount')::bigint<=0 OR p_data->>'occurredOn' !~ '^\d{4}-\d{2}-\d{2}$'
  OR length(coalesce(p_data->>'note',''))>500 THEN RAISE EXCEPTION 'INVALID_DATA' USING ERRCODE='check_violation'; END IF;
 v_amount:=(p_data->>'amount')::bigint;
 v_method:=nullif(p_data->>'method',''); v_ref:=nullif(btrim(coalesce(p_data->>'reference','')),'');
 IF p_kind<>'bill' AND (nullif(p_data->>'dueOn','') IS NOT NULL OR nullif(p_data->>'invoiceNo','') IS NOT NULL OR nullif(p_data->>'projectId','') IS NOT NULL) THEN RAISE EXCEPTION 'INVALID_DATA' USING ERRCODE='check_violation'; END IF;
 IF (v_method IS NOT NULL AND p_kind='bill') OR (v_ref IS NOT NULL AND p_kind<>'payment') THEN RAISE EXCEPTION 'INVALID_DATA' USING ERRCODE='check_violation'; END IF;
 IF v_method IS NOT NULL AND v_method NOT IN ('upi','bank','cash','other') THEN RAISE EXCEPTION 'INVALID_DATA' USING ERRCODE='check_violation'; END IF;
 IF length(coalesce(v_ref,''))>64 THEN RAISE EXCEPTION 'INVALID_DATA' USING ERRCODE='check_violation'; END IF;
 h:=encode(sha256(convert_to(jsonb_build_array(p_group_id,p_vendor_id,p_kind,p_data)::text,'UTF8')),'hex');
 PERFORM pg_advisory_xact_lock(hashtextextended(p_entry_id::text,5));
 SELECT * INTO r FROM business.company_vendor_entries WHERE id=p_entry_id;
 IF FOUND THEN
  IF r.group_id=p_group_id AND business.waves_company_vendor_visible(r.group_id,r.vendor_id) THEN
   IF r.request_hash IS NOT DISTINCT FROM h THEN RETURN r.id; END IF;
   RAISE EXCEPTION 'IDEMPOTENCY_CONFLICT';
  END IF;
  RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege';
 END IF;
 SELECT * INTO v FROM business.company_vendors WHERE id=p_vendor_id AND group_id=p_group_id AND deleted_at IS NULL;
 IF NOT FOUND OR NOT business.waves_company_vendor_visible(p_group_id,p_vendor_id) THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 IF rl='vendor' THEN
  IF p_kind<>'bill' THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
  v_status:='pending';
 ELSIF rl NOT IN ('admin','manager') THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege';
 END IF;
 IF p_kind='bill' THEN SELECT f.v_invoice,f.v_project,f.v_due INTO v_invoice,v_project,v_due FROM business.waves_company_vendor_bill_fields(p_group_id,p_data) f; END IF;
 IF p_kind IN ('advance','payment') AND rl='manager' THEN v_fund:=me; END IF;
 IF p_kind='payment' THEN
  PERFORM 1 FROM business.company_vendors WHERE id=p_vendor_id FOR UPDATE;
  IF v_amount > coalesce((SELECT sum(CASE WHEN kind='bill' THEN amount ELSE -amount END) FROM business.company_vendor_entries WHERE vendor_id=p_vendor_id AND deleted_at IS NULL AND status='approved'),0) THEN
   RAISE EXCEPTION 'OVERPAYMENT: a payment cannot exceed what is owed; record the extra as an advance' USING ERRCODE='check_violation'; END IF;
 END IF;
 INSERT INTO business.company_vendor_entries(id,group_id,vendor_id,kind,amount,occurred_on,note,status,created_by,funding_manager_id,request_hash,due_on,method,reference,invoice_no,project_id)
 VALUES(p_entry_id,p_group_id,p_vendor_id,p_kind,v_amount,(p_data->>'occurredOn')::date,nullif(btrim(coalesce(p_data->>'note','')),''),v_status,me,v_fund,h,v_due,v_method,v_ref,v_invoice,v_project);
 RETURN p_entry_id;
END $_$;

ALTER FUNCTION business.waves_company_vendor_entry_create(p_group_id uuid, p_entry_id uuid, p_vendor_id uuid, p_kind text, p_data jsonb) OWNER TO postgres;

CREATE FUNCTION business.waves_company_vendor_entry_dispute(p_entry_id uuid, p_note text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
DECLARE r business.company_vendor_entries%ROWTYPE; me uuid; rl text; v_note text:=nullif(btrim(coalesce(p_note,'')),'');
BEGIN
 SELECT * INTO r FROM business.company_vendor_entries WHERE id=p_entry_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 SELECT * INTO me,rl FROM business.waves_company_vendor_role(r.group_id);
 IF rl<>'vendor' OR r.kind='bill' OR r.deleted_at IS NOT NULL OR r.status<>'approved' OR NOT business.waves_company_vendor_visible(r.group_id,r.vendor_id) THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 IF v_note IS NULL OR length(v_note)>500 THEN RAISE EXCEPTION 'INVALID_DATA' USING ERRCODE='check_violation'; END IF;
 IF r.disputed_at IS NOT NULL THEN RETURN; END IF;
 UPDATE business.company_vendor_entries SET disputed_at=now(), dispute_note=v_note, received_at=NULL, version=version+1, updated_at=now() WHERE id=r.id;
END $$;

ALTER FUNCTION business.waves_company_vendor_entry_dispute(p_entry_id uuid, p_note text) OWNER TO postgres;

CREATE FUNCTION business.waves_company_vendor_entry_id_guard() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
BEGIN
 IF EXISTS(SELECT 1 FROM business.company_entries WHERE id=NEW.id) THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 RETURN NEW;
END $$;

ALTER FUNCTION business.waves_company_vendor_entry_id_guard() OWNER TO postgres;

CREATE FUNCTION business.waves_company_vendor_entry_image_cleanup() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
BEGIN
 IF NEW.deleted_at IS NOT NULL AND OLD.deleted_at IS NULL THEN
  UPDATE business.company_vendor_entry_attachments SET deleted_at=coalesce(deleted_at,now()),updated_at=now() WHERE entry_id=OLD.id AND deleted_at IS NULL;
  DELETE FROM business.storage_objects WHERE logical_bucket='company-entry-images' AND company_group_id=OLD.group_id AND split_part(path,'/',1)=OLD.id::text;
 END IF;
 RETURN NEW;
END $$;

ALTER FUNCTION business.waves_company_vendor_entry_image_cleanup() OWNER TO postgres;

CREATE FUNCTION business.waves_company_vendor_entry_received(p_entry_id uuid, p_received boolean) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
DECLARE r business.company_vendor_entries%ROWTYPE; me uuid; rl text;
BEGIN
 SELECT * INTO r FROM business.company_vendor_entries WHERE id=p_entry_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 SELECT * INTO me,rl FROM business.waves_company_vendor_role(r.group_id);
 IF rl<>'vendor' OR r.kind='bill' OR r.deleted_at IS NOT NULL OR NOT business.waves_company_vendor_visible(r.group_id,r.vendor_id) THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 IF (r.received_at IS NOT NULL)=coalesce(p_received,false) THEN RETURN; END IF;
 UPDATE business.company_vendor_entries SET received_at=CASE WHEN p_received THEN now() END,disputed_at=NULL,dispute_note=NULL,version=version+1,updated_at=now() WHERE id=r.id;
END $$;

ALTER FUNCTION business.waves_company_vendor_entry_received(p_entry_id uuid, p_received boolean) OWNER TO postgres;

CREATE FUNCTION business.waves_company_vendor_entry_remind(p_entry_id uuid) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
DECLARE r business.company_vendor_entries%ROWTYPE; me uuid; rl text;
BEGIN
 SELECT * INTO r FROM business.company_vendor_entries WHERE id=p_entry_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 SELECT * INTO me,rl FROM business.waves_company_vendor_role(r.group_id);
 IF rl<>'vendor' OR r.kind<>'bill' OR r.status<>'approved' OR r.deleted_at IS NOT NULL
  OR NOT business.waves_company_vendor_visible(r.group_id,r.vendor_id) THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 IF NOT EXISTS(SELECT 1 FROM business.waves_company_vendor_open_bills(r.group_id) b WHERE b.id=r.id) THEN RETURN; END IF;
 -- Serialise the per-vendor daily cap across bills.
 PERFORM 1 FROM business.company_vendors WHERE id=r.vendor_id FOR UPDATE;
 IF r.last_reminded_at > now()-interval '24 hours'
  OR (SELECT count(*) FROM business.company_vendor_entries e WHERE e.vendor_id=r.vendor_id AND e.last_reminded_at > now()-interval '24 hours')>=3 THEN RETURN; END IF;
 UPDATE business.company_vendor_entries SET last_reminded_at=now(), version=version+1, updated_at=now() WHERE id=r.id;
END $$;

ALTER FUNCTION business.waves_company_vendor_entry_remind(p_entry_id uuid) OWNER TO postgres;

CREATE FUNCTION business.waves_company_vendor_entry_reply(p_entry_id uuid, p_note text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
DECLARE r business.company_vendor_entries%ROWTYPE; me uuid; rl text; v_note text:=nullif(btrim(coalesce(p_note,'')),'');
BEGIN
 SELECT * INTO r FROM business.company_vendor_entries WHERE id=p_entry_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 SELECT * INTO me,rl FROM business.waves_company_vendor_role(r.group_id);
 IF rl<>'vendor' OR r.kind<>'bill' OR r.created_by<>me OR r.status<>'rejected' OR r.deleted_at IS NOT NULL
  OR NOT business.waves_company_vendor_visible(r.group_id,r.vendor_id) THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 IF v_note IS NULL OR length(v_note)>500 THEN RAISE EXCEPTION 'INVALID_DATA' USING ERRCODE='check_violation'; END IF;
 IF r.replied_at IS NOT NULL THEN RETURN; END IF;
 UPDATE business.company_vendor_entries SET reply_note=v_note, replied_at=now(), version=version+1, updated_at=now() WHERE id=r.id;
END $$;

ALTER FUNCTION business.waves_company_vendor_entry_reply(p_entry_id uuid, p_note text) OWNER TO postgres;

CREATE FUNCTION business.waves_company_vendor_entry_review(p_entry_id uuid, p_to text, p_note text, p_version integer) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
DECLARE r business.company_vendor_entries%ROWTYPE; me uuid; rl text; v_note text;
BEGIN
  SELECT * INTO r FROM business.company_vendor_entries WHERE id = p_entry_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE = 'insufficient_privilege'; END IF;
  SELECT * INTO me, rl FROM business.waves_company_vendor_role(r.group_id);
  IF rl NOT IN ('admin', 'manager') OR NOT business.waves_company_vendor_visible(r.group_id, r.vendor_id) THEN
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
  UPDATE business.company_vendor_entries
     SET status = p_to,
         review_note = COALESCE(v_note, CASE WHEN r.status = 'rejected' THEN r.review_note END),
         reviewed_by = me, reviewed_at = now(), version = version + 1, updated_at = now()
   WHERE id = r.id;
END
$$;

ALTER FUNCTION business.waves_company_vendor_entry_review(p_entry_id uuid, p_to text, p_note text, p_version integer) OWNER TO postgres;

CREATE FUNCTION business.waves_company_vendor_entry_update(p_entry_id uuid, p_data jsonb, p_version integer) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $_$
DECLARE r business.company_vendor_entries%ROWTYPE; me uuid; rl text; v_invoice text; v_project uuid; v_due date;
BEGIN
 SELECT * INTO r FROM business.company_vendor_entries WHERE id=p_entry_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 SELECT * INTO me,rl FROM business.waves_company_vendor_role(r.group_id);
 IF r.created_by<>me OR r.kind<>'bill' OR NOT business.waves_company_vendor_visible(r.group_id,r.vendor_id) THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 IF jsonb_typeof(p_data) IS DISTINCT FROM 'object'
  OR EXISTS(SELECT 1 FROM jsonb_object_keys(p_data) k WHERE k NOT IN ('amount','occurredOn','note','dueOn','invoiceNo','projectId'))
  OR p_data->>'amount' !~ '^[0-9]{1,15}$' OR (p_data->>'amount')::bigint<=0 OR p_data->>'occurredOn' !~ '^\d{4}-\d{2}-\d{2}$'
  OR length(coalesce(p_data->>'note',''))>500 THEN RAISE EXCEPTION 'INVALID_DATA' USING ERRCODE='check_violation'; END IF;
 IF r.deleted_at IS NOT NULL OR r.status<>'pending' THEN RAISE EXCEPTION 'ENTRY_FROZEN'; END IF;
 IF r.version<>p_version THEN RAISE EXCEPTION 'STALE_VERSION' USING ERRCODE='check_violation'; END IF;
 -- The same window as create (the insert trigger covers inserts only); re-checked only when the date changes, so old bills stay editable.
 IF (p_data->>'occurredOn')::date IS DISTINCT FROM r.occurred_on THEN PERFORM business.waves_company_entry_bounds(0,(p_data->>'occurredOn')::date,NOT business.is_group_admin(r.group_id)); END IF;
 SELECT f.v_invoice,f.v_project,f.v_due INTO v_invoice,v_project,v_due FROM business.waves_company_vendor_bill_fields(r.group_id,p_data) f;
 UPDATE business.company_vendor_entries SET amount=(p_data->>'amount')::bigint, occurred_on=(p_data->>'occurredOn')::date,
  note=nullif(btrim(coalesce(p_data->>'note','')),''), due_on=v_due, invoice_no=v_invoice, project_id=v_project,
  version=version+1, updated_at=now() WHERE id=r.id;
END $_$;

ALTER FUNCTION business.waves_company_vendor_entry_update(p_entry_id uuid, p_data jsonb, p_version integer) OWNER TO postgres;

CREATE FUNCTION business.waves_company_vendor_entry_void(p_entry_id uuid, p_reason text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
DECLARE r business.company_vendor_entries%ROWTYPE; me uuid; rl text;
BEGIN
 SELECT * INTO r FROM business.company_vendor_entries WHERE id=p_entry_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 SELECT * INTO me,rl FROM business.waves_company_vendor_role(r.group_id);
 IF NOT business.waves_company_vendor_visible(r.group_id,r.vendor_id) OR length(coalesce(p_reason,''))>500 THEN
  RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 -- The vendor's own bill, reviewed before the withdraw arrived: say so, rather than "not allowed".
 IF rl='vendor' AND r.created_by=me AND r.kind='bill' AND r.status<>'pending' AND r.deleted_at IS NULL THEN
  RAISE EXCEPTION 'BILL_ALREADY_REVIEWED' USING ERRCODE='check_violation'; END IF;
 IF NOT (rl IN ('admin','manager') OR (rl='vendor' AND r.created_by=me AND r.status='pending')) THEN
  RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 IF r.deleted_at IS NOT NULL THEN RETURN; END IF;
 UPDATE business.company_vendor_entries SET deleted_at=now(),void_reason=p_reason,version=version+1,updated_at=now() WHERE id=r.id;
END $$;

ALTER FUNCTION business.waves_company_vendor_entry_void(p_entry_id uuid, p_reason text) OWNER TO postgres;

CREATE FUNCTION business.waves_company_vendor_invite(p_vendor_id uuid) RETURNS text
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
DECLARE r business.company_vendors%ROWTYPE; me uuid; rl text; v_token text;
BEGIN
 SELECT * INTO r FROM business.company_vendors WHERE id=p_vendor_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 SELECT * INTO me,rl FROM business.waves_company_vendor_role(r.group_id);
 IF rl NOT IN ('admin','manager') OR NOT business.waves_company_vendor_visible(r.group_id,r.id) OR r.deleted_at IS NOT NULL THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 IF r.member_id IS NOT NULL THEN RAISE EXCEPTION 'VENDOR_ALREADY_LINKED' USING ERRCODE='check_violation'; END IF;
 UPDATE business.invites SET revoked_at=now() WHERE company_vendor_id=r.id AND revoked_at IS NULL;
 v_token:=replace(gen_random_uuid()::text||gen_random_uuid()::text,'-','');
 INSERT INTO business.invites(group_id,token_hash,created_by,expires_at,max_uses,company_vendor_id)
 VALUES(r.group_id,encode(extensions.digest(v_token,'sha256'),'hex'),public.waves_current_profile_id(),now()+interval '30 days',1,r.id);
 RETURN v_token;
END $$;

ALTER FUNCTION business.waves_company_vendor_invite(p_vendor_id uuid) OWNER TO postgres;

CREATE FUNCTION business.waves_company_vendor_login_erased() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
BEGIN
 UPDATE business.company_vendors SET member_id=NULL,version=version+1,updated_at=now() WHERE member_id=NEW.id;
 RETURN NULL;
END $$;

ALTER FUNCTION business.waves_company_vendor_login_erased() OWNER TO postgres;

CREATE FUNCTION business.waves_company_vendor_login_left() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
BEGIN
 UPDATE business.company_vendors SET member_id=NULL,version=version+1,updated_at=now() WHERE member_id=NEW.id;
 RETURN NULL;
END $$;

ALTER FUNCTION business.waves_company_vendor_login_left() OWNER TO postgres;

CREATE FUNCTION business.waves_company_vendor_open_bills(p_group_id uuid) RETURNS TABLE(id uuid, vendor_id uuid, amount bigint, due_on date, remaining bigint)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
 WITH paid AS (
  SELECT e.vendor_id, sum(e.amount) AS p FROM business.company_vendor_entries e
   WHERE e.group_id=p_group_id AND e.kind<>'bill' AND e.status='approved' AND e.deleted_at IS NULL GROUP BY e.vendor_id),
 bills AS (
  SELECT e.id, e.vendor_id, e.amount, e.due_on,
         sum(e.amount) OVER (PARTITION BY e.vendor_id ORDER BY e.occurred_on, e.created_at, e.id) AS cum
    FROM business.company_vendor_entries e
   WHERE e.group_id=p_group_id AND e.kind='bill' AND e.status='approved' AND e.deleted_at IS NULL)
 SELECT b.id, b.vendor_id, b.amount, b.due_on, least(b.amount, b.cum - coalesce(paid.p,0)) FROM bills b LEFT JOIN paid ON paid.vendor_id=b.vendor_id WHERE b.cum > coalesce(paid.p,0);
$$;

ALTER FUNCTION business.waves_company_vendor_open_bills(p_group_id uuid) OWNER TO postgres;

CREATE FUNCTION business.waves_company_vendor_order_no() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
BEGIN
 IF TG_OP='UPDATE' THEN NEW.order_no:=OLD.order_no; RETURN NEW; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(NEW.group_id::text,12));
 SELECT coalesce(max(order_no),0)+1 INTO NEW.order_no FROM business.company_vendor_orders WHERE group_id=NEW.group_id;
 RETURN NEW;
END $$;

ALTER FUNCTION business.waves_company_vendor_order_no() OWNER TO postgres;

CREATE FUNCTION business.waves_company_vendor_order_set(p_group_id uuid, p_order_id uuid, p_vendor_id uuid, p_data jsonb) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $_$
DECLARE me uuid; rl text; r business.company_vendor_orders%ROWTYPE; h text; it jsonb; i integer:=0; v_exp date; v_note text; n integer;
BEGIN
 SELECT * INTO me,rl FROM business.waves_company_vendor_role(p_group_id);
 IF rl NOT IN ('admin','manager') THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 IF p_order_id IS NULL OR p_vendor_id IS NULL OR jsonb_typeof(p_data) IS DISTINCT FROM 'object'
  OR EXISTS(SELECT 1 FROM jsonb_object_keys(p_data) k WHERE k NOT IN ('expectedOn','note','items'))
  OR jsonb_typeof(p_data->'items') IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'INVALID_DATA' USING ERRCODE='check_violation'; END IF;
 n:=jsonb_array_length(p_data->'items');
 IF n NOT BETWEEN 1 AND 50 OR length(coalesce(p_data->>'note',''))>500
  OR (nullif(p_data->>'expectedOn','') IS NOT NULL AND p_data->>'expectedOn' !~ '^\d{4}-\d{2}-\d{2}$') THEN RAISE EXCEPTION 'INVALID_DATA' USING ERRCODE='check_violation'; END IF;
 FOR it IN SELECT * FROM jsonb_array_elements(p_data->'items') LOOP
  IF jsonb_typeof(it) IS DISTINCT FROM 'object' OR EXISTS(SELECT 1 FROM jsonb_object_keys(it) k WHERE k NOT IN ('name','qty','unit','unitPrice'))
   OR length(btrim(coalesce(it->>'name','')))NOT BETWEEN 1 AND 120
   OR coalesce(it->>'qty','') !~ '^[0-9]{1,9}(\.[0-9]{1,3})?$' OR (it->>'qty')::numeric<=0
   OR coalesce(it->>'unit','') NOT IN ('bags','pieces','kg','litres','metres','other')
   OR coalesce(it->>'unitPrice','') !~ '^[0-9]{1,15}$' THEN RAISE EXCEPTION 'INVALID_DATA' USING ERRCODE='check_violation'; END IF;
 END LOOP;
 v_exp:=nullif(p_data->>'expectedOn','')::date; v_note:=nullif(btrim(coalesce(p_data->>'note','')),'');
 h:=encode(sha256(convert_to(jsonb_build_array(p_group_id,p_vendor_id,p_data)::text,'UTF8')),'hex');
 PERFORM pg_advisory_xact_lock(hashtextextended(p_order_id::text,13));
 SELECT * INTO r FROM business.company_vendor_orders WHERE id=p_order_id FOR UPDATE;
 IF FOUND THEN
  IF r.group_id<>p_group_id OR r.vendor_id<>p_vendor_id OR r.deleted_at IS NOT NULL OR NOT business.waves_company_vendor_visible(r.group_id,r.vendor_id) THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
  IF r.request_hash IS NOT DISTINCT FROM h THEN RETURN r.id; END IF;
  IF r.status<>'sent' THEN RAISE EXCEPTION 'ORDER_LOCKED' USING ERRCODE='check_violation'; END IF;
  UPDATE business.company_vendor_orders SET expected_on=v_exp,note=v_note,request_hash=h,version=version+1,updated_at=now() WHERE id=r.id;
  UPDATE business.company_vendor_order_items SET deleted_at=now(),updated_at=now() WHERE order_id=r.id AND deleted_at IS NULL;
 ELSE
  IF NOT EXISTS(SELECT 1 FROM business.company_vendors WHERE id=p_vendor_id AND group_id=p_group_id AND deleted_at IS NULL)
   OR NOT business.waves_company_vendor_visible(p_group_id,p_vendor_id) THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
  INSERT INTO business.company_vendor_orders(id,group_id,vendor_id,expected_on,note,created_by,request_hash) VALUES(p_order_id,p_group_id,p_vendor_id,v_exp,v_note,me,h);
  INSERT INTO business.company_vendor_order_events(group_id,order_id,status,actor_id) VALUES(p_group_id,p_order_id,'sent',me);
 END IF;
 FOR it IN SELECT * FROM jsonb_array_elements(p_data->'items') LOOP
  INSERT INTO business.company_vendor_order_items(group_id,order_id,name,qty,unit,unit_price,position)
  VALUES(p_group_id,p_order_id,btrim(it->>'name'),(it->>'qty')::numeric,it->>'unit',(it->>'unitPrice')::bigint,i);
  i:=i+1;
 END LOOP;
 RETURN p_order_id;
END $_$;

ALTER FUNCTION business.waves_company_vendor_order_set(p_group_id uuid, p_order_id uuid, p_vendor_id uuid, p_data jsonb) OWNER TO postgres;

CREATE FUNCTION business.waves_company_vendor_order_status(p_order_id uuid, p_to text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
DECLARE r business.company_vendor_orders%ROWTYPE; me uuid; rl text; ok boolean; has_login boolean;
BEGIN
 SELECT * INTO r FROM business.company_vendor_orders WHERE id=p_order_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 SELECT * INTO me,rl FROM business.waves_company_vendor_role(r.group_id);
 IF r.deleted_at IS NOT NULL OR NOT business.waves_company_vendor_visible(r.group_id,r.vendor_id) OR rl NOT IN ('admin','manager','vendor') THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 IF p_to IS NULL OR p_to NOT IN ('accepted','rejected','delivered','cancelled') THEN RAISE EXCEPTION 'INVALID_DATA' USING ERRCODE='check_violation'; END IF;
 IF r.status=p_to THEN RETURN; END IF;
 SELECT EXISTS(SELECT 1 FROM business.company_vendors v JOIN business.group_members m ON m.id=v.member_id
   WHERE v.id=r.vendor_id AND m.left_at IS NULL AND m.removed_at IS NULL) INTO has_login;
 ok:=CASE WHEN rl='vendor' THEN (r.status='sent' AND p_to IN ('accepted','rejected')) OR (r.status='accepted' AND p_to='delivered')
      ELSE r.status IN ('sent','accepted') AND (p_to='cancelled' OR (p_to='delivered' AND NOT has_login)) END;
 IF NOT ok THEN RAISE EXCEPTION 'INVALID_TRANSITION' USING ERRCODE='check_violation'; END IF;
 UPDATE business.company_vendor_orders SET status=p_to,version=version+1,updated_at=now() WHERE id=r.id;
 INSERT INTO business.company_vendor_order_events(group_id,order_id,status,actor_id) VALUES(r.group_id,r.id,p_to,me);
END $$;

ALTER FUNCTION business.waves_company_vendor_order_status(p_order_id uuid, p_to text) OWNER TO postgres;

CREATE FUNCTION business.waves_company_vendor_photo_actor(p_entry_id uuid, p_profile_id uuid) RETURNS uuid
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
 SELECT m.id FROM business.company_vendor_entries e
 JOIN business.company_vendors v ON v.id=e.vendor_id AND v.group_id=e.group_id
 JOIN business.group_members m ON m.group_id=e.group_id
 JOIN business.groups g ON g.id=e.group_id
 WHERE e.id=p_entry_id AND e.deleted_at IS NULL AND v.deleted_at IS NULL AND g.type='company' AND g.deleted_at IS NULL
 AND m.profile_id=p_profile_id AND m.left_at IS NULL AND m.removed_at IS NULL AND m.merged_into_member_id IS NULL
 AND (m.role::text='admin' OR (m.role::text='manager' AND v.added_by=m.id)
  OR (m.role::text='vendor' AND v.member_id=m.id AND e.kind='bill' AND e.status='pending' AND e.created_by=m.id));
$$;

ALTER FUNCTION business.waves_company_vendor_photo_actor(p_entry_id uuid, p_profile_id uuid) OWNER TO postgres;

CREATE FUNCTION business.waves_company_vendor_receipt_no() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
BEGIN
 IF TG_OP='UPDATE' THEN NEW.receipt_no:=OLD.receipt_no; RETURN NEW; END IF;
 IF NEW.kind<>'payment' THEN NEW.receipt_no:=NULL; RETURN NEW; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(NEW.group_id::text,11));
 SELECT coalesce(max(receipt_no),0)+1 INTO NEW.receipt_no FROM business.company_vendor_entries WHERE group_id=NEW.group_id;
 RETURN NEW;
END $$;

ALTER FUNCTION business.waves_company_vendor_receipt_no() OWNER TO postgres;

CREATE FUNCTION business.waves_company_vendor_reminder_rows(p_group_id uuid, p_day date) RETURNS TABLE(member_id uuid, bill_id uuid, vendor_name text, amount bigint, kind text, days integer)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
 WITH due AS (
  SELECT b.id, b.remaining, v.name, v.added_by,
         CASE WHEN b.due_on = p_day + 1 THEN 'company_vendor_bill_due' ELSE 'company_vendor_bill_overdue' END AS kind,
         p_day - b.due_on AS days
    FROM business.waves_company_vendor_open_bills(p_group_id) b
    JOIN business.company_vendors v ON v.id = b.vendor_id AND v.deleted_at IS NULL
   WHERE b.due_on IS NOT NULL AND (b.due_on = p_day + 1 OR p_day - b.due_on IN (1, 7, 30)))
 SELECT m.id, due.id, due.name, due.remaining, due.kind, due.days
   FROM due JOIN business.group_members m ON m.group_id = p_group_id AND m.profile_id IS NOT NULL
    AND m.left_at IS NULL AND m.removed_at IS NULL AND m.merged_into_member_id IS NULL
    AND (m.role::text = 'admin' OR (m.role::text = 'manager' AND m.id = due.added_by));
$$;

ALTER FUNCTION business.waves_company_vendor_reminder_rows(p_group_id uuid, p_day date) OWNER TO postgres;

CREATE FUNCTION business.waves_company_vendor_remove(p_vendor_id uuid) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
DECLARE r business.company_vendors%ROWTYPE; rl text; me uuid;
BEGIN
 SELECT * INTO r FROM business.company_vendors WHERE id=p_vendor_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 SELECT * INTO me,rl FROM business.waves_company_vendor_role(r.group_id);
 IF rl NOT IN ('admin','manager') OR NOT business.waves_company_vendor_visible(r.group_id,r.id) THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 IF r.deleted_at IS NOT NULL THEN RETURN; END IF;
 UPDATE business.company_vendors SET deleted_at=now(),version=version+1,updated_at=now() WHERE id=r.id;
 -- A linked vendor login stops seeing the ledger once the vendor is removed.
 IF r.member_id IS NOT NULL THEN
  UPDATE business.group_members SET left_at=now() WHERE id=r.member_id AND left_at IS NULL;
  UPDATE business.company_vendors SET member_id=NULL WHERE id=r.id;
 END IF;
END $$;

ALTER FUNCTION business.waves_company_vendor_remove(p_vendor_id uuid) OWNER TO postgres;

CREATE FUNCTION business.waves_company_vendor_role(p_group_id uuid, OUT v_me uuid, OUT v_role text) RETURNS record
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
BEGIN
 v_me:=business.waves_company_actor(p_group_id);
 SELECT role::text INTO v_role FROM business.group_members WHERE id=v_me;
END $$;

ALTER FUNCTION business.waves_company_vendor_role(p_group_id uuid, OUT v_me uuid, OUT v_role text) OWNER TO postgres;

CREATE FUNCTION business.waves_company_vendor_set(p_group_id uuid, p_vendor_id uuid, p_data jsonb) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
DECLARE me uuid; rl text; r business.company_vendors%ROWTYPE; v_name text; v_phone text; v_cat text; v_cats text[];
BEGIN
 SELECT * INTO me,rl FROM business.waves_company_vendor_role(p_group_id);
 IF rl NOT IN ('admin','manager') THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 IF p_vendor_id IS NULL OR jsonb_typeof(p_data) IS DISTINCT FROM 'object'
  OR EXISTS(SELECT 1 FROM jsonb_object_keys(p_data) k WHERE k NOT IN ('name','phone','category','categories')) THEN RAISE EXCEPTION 'INVALID_DATA' USING ERRCODE='check_violation'; END IF;
 v_name:=btrim(p_data->>'name'); v_phone:=nullif(btrim(coalesce(p_data->>'phone','')),''); v_cat:=nullif(btrim(coalesce(p_data->>'category','')),'');
 IF coalesce(length(v_name),0) NOT BETWEEN 1 AND 120 THEN RAISE EXCEPTION 'INVALID_DATA' USING ERRCODE='check_violation'; END IF;
 IF p_data ? 'categories' THEN
  IF jsonb_typeof(p_data->'categories') IS DISTINCT FROM 'array' OR jsonb_array_length(p_data->'categories')>10
   OR EXISTS(SELECT 1 FROM jsonb_array_elements(p_data->'categories') e WHERE jsonb_typeof(e) IS DISTINCT FROM 'string') THEN RAISE EXCEPTION 'INVALID_DATA' USING ERRCODE='check_violation'; END IF;
  SELECT coalesce(array_agg(btrim(e)),'{}') INTO v_cats FROM jsonb_array_elements_text(p_data->'categories') e;
 END IF;
 PERFORM 1 FROM business.groups WHERE id=p_group_id FOR UPDATE;
 SELECT * INTO r FROM business.company_vendors WHERE id=p_vendor_id;
 v_phone:=business.waves_company_phone(v_phone,r.phone);
 IF r.id IS NOT NULL THEN
  IF r.group_id<>p_group_id OR NOT business.waves_company_vendor_visible(p_group_id,r.id) OR r.deleted_at IS NOT NULL THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
  IF v_cats IS NULL THEN
   UPDATE business.company_vendors SET name=v_name,phone=v_phone,category=v_cat,version=version+1,updated_at=now() WHERE id=r.id;
  ELSE
   UPDATE business.company_vendors SET name=v_name,phone=v_phone,categories=v_cats,version=version+1,updated_at=now() WHERE id=r.id;
  END IF;
  RETURN r.id;
 END IF;
 INSERT INTO business.company_vendors(id,group_id,name,phone,category,categories,added_by) VALUES(p_vendor_id,p_group_id,v_name,v_phone,v_cat,coalesce(v_cats,'{}'),me);
 RETURN p_vendor_id;
END $$;

ALTER FUNCTION business.waves_company_vendor_set(p_group_id uuid, p_vendor_id uuid, p_data jsonb) OWNER TO postgres;

CREATE FUNCTION business.waves_company_vendor_storage_write(p_profile_id uuid, p_group_id uuid, p_path text, p_bytes bigint, p_content_type text, p_commit boolean) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $_$
DECLARE e business.company_vendor_entries%ROWTYPE; o business.storage_objects%ROWTYPE;
 base text:=regexp_replace(p_path,'\.thumb\.jpg$',''); quota bigint; used bigint;
BEGIN
 IF p_bytes IS NULL OR p_bytes<=0 OR p_bytes>12582912 OR p_profile_id IS NULL
  OR p_content_type NOT IN ('image/jpeg','image/png','image/webp','image/heic','image/heif')
  OR p_path !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jpg(\.thumb\.jpg)?$' THEN RAISE EXCEPTION 'STORAGE_BAD_INPUT'; END IF;
 SELECT * INTO e FROM business.company_vendor_entries WHERE id=split_part(base,'/',1)::uuid;
 IF NOT FOUND THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(e.group_id::text,4));
 SELECT * INTO e FROM business.company_vendor_entries WHERE id=e.id FOR UPDATE;
 IF e.group_id IS DISTINCT FROM p_group_id OR business.waves_company_vendor_photo_actor(e.id,p_profile_id) IS NULL THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('company-storage:'||e.group_id::text,0));
 SELECT * INTO o FROM business.storage_objects WHERE logical_bucket='company-entry-images' AND path=p_path FOR UPDATE;
 IF o.path IS NOT NULL AND o.owner_profile_id IS DISTINCT FROM p_profile_id AND NOT EXISTS(
  SELECT 1 FROM business.group_members WHERE group_id=e.group_id AND profile_id=p_profile_id AND left_at IS NULL AND role='admin'
 ) THEN RAISE EXCEPTION 'NOT_UPLOADER' USING ERRCODE='insufficient_privilege'; END IF;
 IF NOT p_commit AND o.path IS NOT NULL AND NOT o.pending THEN RAISE EXCEPTION 'IMMUTABLE_OBJECT'; END IF;
 IF p_commit AND (o.path IS NULL OR NOT o.pending) THEN
  IF o.path IS NOT NULL AND NOT o.pending AND o.bytes=p_bytes AND o.content_type=p_content_type THEN RETURN; END IF;
  RAISE EXCEPTION 'RESERVATION_REQUIRED';
 END IF;
 IF p_path<>base THEN
  IF p_bytes>524288 OR p_content_type<>'image/jpeg' OR NOT EXISTS(
   SELECT 1 FROM business.storage_objects WHERE logical_bucket='company-entry-images' AND path=base AND NOT pending AND company_group_id=e.group_id
  ) THEN RAISE EXCEPTION 'NO_ORIGINAL'; END IF;
 END IF;
 IF o.path IS NULL THEN
  INSERT INTO business.company_image_keys(path,group_id) VALUES(p_path,e.group_id);
 END IF;
 IF NOT p_commit AND (SELECT count(*) FROM business.storage_objects WHERE company_group_id=e.group_id AND owner_profile_id=p_profile_id AND pending AND path<>p_path)>=16 THEN RAISE EXCEPTION 'STORAGE_TOO_MANY_PENDING'; END IF;
 quota:=business.waves_company_storage_quota(e.group_id);
 SELECT coalesce(sum(bytes),0) INTO used FROM business.storage_objects WHERE company_group_id=e.group_id AND path<>p_path;
 IF used+p_bytes>quota THEN RAISE EXCEPTION 'STORAGE_CAP'; END IF;
 INSERT INTO business.storage_objects(logical_bucket,path,owner_profile_id,group_id,company_group_id,bytes,content_type,counted,pending)
 VALUES('company-entry-images',p_path,p_profile_id,e.group_id,e.group_id,p_bytes,p_content_type,false,NOT p_commit)
 ON CONFLICT(logical_bucket,path) DO UPDATE SET bytes=excluded.bytes,content_type=excluded.content_type,
 pending=excluded.pending,updated_at=now();
END $_$;

ALTER FUNCTION business.waves_company_vendor_storage_write(p_profile_id uuid, p_group_id uuid, p_path text, p_bytes bigint, p_content_type text, p_commit boolean) OWNER TO postgres;

CREATE FUNCTION business.waves_company_vendor_visible(p_group_id uuid, p_vendor_id uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
 SELECT (SELECT EXISTS(SELECT 1 FROM business.company_vendors v JOIN business.group_members me ON me.group_id=v.group_id JOIN business.groups g ON g.id=v.group_id
 WHERE v.id=p_vendor_id AND v.group_id=p_group_id AND g.type='company' AND g.deleted_at IS NULL
 AND me.profile_id=public.waves_current_profile_id() AND me.left_at IS NULL AND me.removed_at IS NULL AND me.merged_into_member_id IS NULL
 AND (me.role::text='admin' OR (me.role::text='manager' AND v.added_by=me.id) OR (me.role::text='vendor' AND v.member_id=me.id))))
  AND business.waves_two_step_ok(p_group_id);
$$;

ALTER FUNCTION business.waves_company_vendor_visible(p_group_id uuid, p_vendor_id uuid) OWNER TO postgres;

CREATE FUNCTION business.waves_company_wage_due_pay(p_group_id uuid, p_entry_id uuid, p_member_id uuid, p_amount bigint, p_paid_on date, p_note text DEFAULT NULL::text) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
DECLARE actor uuid; owner boolean; h text; old business.company_wage_runs%ROWTYPE; due numeric; last_start date; last_end date; cur character(3); funding uuid;
BEGIN
 actor:=business.waves_company_actor(p_group_id);
 PERFORM pg_advisory_xact_lock(hashtextextended(p_group_id::text,4)); PERFORM 1 FROM business.groups WHERE id=p_group_id FOR UPDATE;
 owner:=business.is_group_admin(p_group_id);
 IF NOT owner AND NOT EXISTS(SELECT 1 FROM business.group_members WHERE id=actor AND role::text='manager') THEN RAISE EXCEPTION 'ADMIN_ONLY' USING ERRCODE='insufficient_privilege'; END IF;
 IF p_entry_id IS NULL OR p_member_id IS NULL OR p_paid_on IS NULL OR p_amount IS NULL OR p_amount<=0 OR p_amount>100000000000 OR length(coalesce(p_note,''))>500 THEN RAISE EXCEPTION 'INVALID_DATA'; END IF;
 IF NOT EXISTS(SELECT 1 FROM business.group_members WHERE id=p_member_id AND group_id=p_group_id AND role::text IN ('member','manager') AND merged_into_member_id IS NULL AND ((left_at IS NULL AND removed_at IS NULL) OR employment_ended_on IS NOT NULL)) OR (NOT owner AND NOT business.waves_company_team(p_group_id,p_member_id)) THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 h:=encode(sha256(convert_to(jsonb_build_array(p_group_id,p_member_id,p_amount::text,p_paid_on,p_note)::text,'UTF8')),'hex');
 PERFORM pg_advisory_xact_lock(hashtextextended(p_entry_id::text,0));
 SELECT * INTO old FROM business.company_wage_runs WHERE id=p_entry_id;
 IF FOUND THEN
  IF old.group_id=p_group_id AND old.request_hash=h THEN RETURN p_entry_id; END IF;
  RAISE EXCEPTION 'IDEMPOTENCY_CONFLICT';
 END IF;
 IF p_paid_on>current_date+1 THEN RAISE EXCEPTION 'INVALID_DATE: not in the future' USING ERRCODE='check_violation'; END IF;
 PERFORM business.waves_company_entry_bounds(p_amount,p_paid_on,NOT owner);
 PERFORM pg_advisory_xact_lock(hashtextextended(p_member_id::text,3));
 SELECT coalesce(sum(wage_due_minor),0)-coalesce(sum(due_paid_minor),0) INTO due FROM business.company_entries WHERE group_id=p_group_id AND member_id=p_member_id AND entry_kind='wage_payment' AND deleted_at IS NULL;
 IF p_amount>due THEN RAISE EXCEPTION 'INVALID_DUE'; END IF;
 SELECT period_start,period_end INTO last_start,last_end FROM business.company_entries WHERE group_id=p_group_id AND member_id=p_member_id AND entry_kind='wage_payment' AND deleted_at IS NULL ORDER BY period_end DESC,created_at DESC LIMIT 1;
 -- Wages due belong to a finished period: a payment cannot be dated before that period ended.
 IF p_paid_on<last_end THEN RAISE EXCEPTION 'INVALID_DATE: before the period end' USING ERRCODE='check_violation'; END IF;
 SELECT default_currency INTO cur FROM business.groups WHERE id=p_group_id;
 funding:=CASE WHEN owner THEN NULL ELSE actor END;
 INSERT INTO business.company_wage_runs(id,group_id,period_start,period_end,paid_on,created_by,request_hash) VALUES(p_entry_id,p_group_id,last_start,last_end,p_paid_on,actor,h);
 INSERT INTO business.company_entries(id,group_id,member_id,entry_kind,amount,currency,calc_mode,occurred_on,note,created_by,updated_by,funding_manager_id,wage_run_id,gross_minor,claims_minor,recovery_minor,period_start,period_end,due_paid_minor)
 VALUES(p_entry_id,p_group_id,p_member_id,'wage_payment',p_amount,cur,'typed',p_paid_on,p_note,actor,actor,funding,p_entry_id,0,0,0,last_start,last_end,p_amount);
 RETURN p_entry_id;
END $$;

ALTER FUNCTION business.waves_company_wage_due_pay(p_group_id uuid, p_entry_id uuid, p_member_id uuid, p_amount bigint, p_paid_on date, p_note text) OWNER TO postgres;

CREATE FUNCTION business.waves_company_wage_pay(p_group_id uuid, p_run_id uuid, p_period_start date, p_period_end date, p_paid_on date, p_lines jsonb) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $_$
DECLARE actor uuid; owner boolean; h text; old business.company_wage_runs%ROWTYPE; line jsonb; claim jsonb; r business.company_entries%ROWTYPE;
 splits jsonb; split jsonb; ded jsonb; ded_item jsonb; ded_sum numeric; ded_keep jsonb; due numeric; outstanding_due numeric; payable numeric; paid numeric; rounding numeric; ot numeric; ot_h numeric; ot_rate bigint; hrs numeric; qty_n numeric; unit text; rec_in numeric; exp_digits integer; split_sum numeric; split_project uuid; employee uuid; payment uuid; funding uuid; project uuid; mode text; q numeric; rate bigint; base numeric; claims numeric; outstanding numeric; recovery numeric; gross numeric; net numeric; cur character(3); money_key text; lock_id uuid;
BEGIN
 actor:=business.waves_company_actor(p_group_id);
 -- The company row serializes wage, reimbursement, project, membership and entry writers.
 PERFORM pg_advisory_xact_lock(hashtextextended(p_group_id::text,4)); PERFORM 1 FROM business.groups WHERE id=p_group_id FOR UPDATE;
 owner:=business.is_group_admin(p_group_id);
 IF NOT owner AND NOT EXISTS(SELECT 1 FROM business.group_members WHERE id=actor AND role::text='manager') THEN RAISE EXCEPTION 'ADMIN_ONLY' USING ERRCODE='insufficient_privilege'; END IF;
 IF p_run_id IS NULL OR p_period_start IS NULL OR p_period_end IS NULL OR p_period_start>p_period_end OR p_paid_on IS NULL OR jsonb_typeof(p_lines) IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'INVALID_DATA'; END IF;
 IF jsonb_array_length(p_lines) NOT BETWEEN 1 AND 100 THEN RAISE EXCEPTION 'INVALID_DATA'; END IF;
 -- Authorization precedes replay: a former manager cannot retrieve a former-team result.
 FOR line IN SELECT value FROM jsonb_array_elements(p_lines) LOOP
  employee:=(line->>'memberId')::uuid;
  IF NOT EXISTS(SELECT 1 FROM business.group_members WHERE id=employee AND group_id=p_group_id AND role::text='member' AND merged_into_member_id IS NULL AND ((left_at IS NULL AND removed_at IS NULL) OR (employment_ended_on IS NOT NULL AND p_period_end<=employment_ended_on))) OR (NOT owner AND NOT business.waves_company_team(p_group_id,employee)) THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 END LOOP;
 IF EXISTS(SELECT 1 FROM jsonb_array_elements(p_lines) l GROUP BY l->>'memberId' HAVING count(*)>1) OR EXISTS(SELECT 1 FROM jsonb_array_elements(p_lines) l GROUP BY l->>'paymentEntryId' HAVING count(*)>1) THEN RAISE EXCEPTION 'DUPLICATE_LINE'; END IF;
 h:=encode(sha256(convert_to(jsonb_build_array(p_group_id,p_period_start,p_period_end,p_paid_on,p_lines)::text,'UTF8')),'hex');
 PERFORM pg_advisory_xact_lock(hashtextextended(p_run_id::text,0));
 SELECT * INTO old FROM business.company_wage_runs WHERE id=p_run_id;
 IF FOUND THEN
  IF old.group_id=p_group_id AND old.request_hash=h THEN RETURN p_run_id; END IF;
  RAISE EXCEPTION 'IDEMPOTENCY_CONFLICT';
 END IF;
 -- After the replay lookup, so an exact retry of a payment that already went through still answers. Same date bounds as other company entries: nobody dates a payment in the future; a manager is also held to the back-date window.
 IF p_paid_on>current_date+1 THEN RAISE EXCEPTION 'INVALID_DATE: not in the future' USING ERRCODE='check_violation'; END IF;
 PERFORM business.waves_company_entry_bounds(1,p_paid_on,NOT owner);
 FOR lock_id IN SELECT (l->>'memberId')::uuid FROM jsonb_array_elements(p_lines) l ORDER BY (l->>'memberId')::uuid LOOP
  PERFORM pg_advisory_xact_lock(hashtextextended(lock_id::text,3));
 END LOOP;
 SELECT default_currency INTO cur FROM business.groups WHERE id=p_group_id;
 INSERT INTO business.company_wage_runs(id,group_id,period_start,period_end,paid_on,created_by,request_hash) VALUES(p_run_id,p_group_id,p_period_start,p_period_end,p_paid_on,actor,h);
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
  IF EXISTS(SELECT 1 FROM business.company_entries WHERE group_id=p_group_id AND member_id=employee AND entry_kind='wage_payment' AND deleted_at IS NULL AND (period_start<=p_period_end AND period_end>=p_period_start)) THEN RAISE EXCEPTION 'OVERLAPPING_PERIOD'; END IF;
  -- Prevent inserting an earlier run after later recovery has consumed advances.
  IF EXISTS(SELECT 1 FROM business.company_entries WHERE group_id=p_group_id AND member_id=employee AND entry_kind='wage_payment' AND period_end>p_period_end AND deleted_at IS NULL) THEN RAISE EXCEPTION 'WAGE_PERIOD_OUT_OF_ORDER'; END IF;
  claims:=0;
  IF EXISTS(SELECT 1 FROM jsonb_array_elements(line->'claimIds') c GROUP BY c->>'entryId' HAVING count(*)>1) THEN RAISE EXCEPTION 'DUPLICATE_CLAIM'; END IF;
  FOR claim IN SELECT value FROM jsonb_array_elements(line->'claimIds') ORDER BY (value->>'entryId')::uuid LOOP
   IF jsonb_typeof(claim) IS DISTINCT FROM 'object' OR jsonb_typeof(claim->'expectedVersion') IS DISTINCT FROM 'number' OR EXISTS(SELECT 1 FROM jsonb_object_keys(claim) k WHERE k NOT IN ('entryId','expectedVersion')) THEN RAISE EXCEPTION 'INVALID_CLAIM'; END IF;
   r:=business.waves_company_entry_lock((claim->>'entryId')::uuid);
   IF r.group_id<>p_group_id OR r.member_id<>employee OR r.version IS DISTINCT FROM (claim->>'expectedVersion')::integer OR r.status<>'approved' OR r.deleted_at IS NOT NULL OR r.reimbursement_id IS NOT NULL OR r.reimbursement_details IS NOT NULL OR r.entry_kind NOT IN ('expense','allowance') OR (r.entry_kind='expense' AND r.calc_mode<>'distance_rate') OR r.occurred_on>p_period_end THEN RAISE EXCEPTION 'SELECTION_CHANGED'; END IF;
   claims:=claims+r.amount;
  END LOOP;
  SELECT greatest(0,coalesce(sum(CASE WHEN entry_kind='advance' AND status='approved' AND reimbursement_id IS NULL AND occurred_on<=p_period_end THEN amount WHEN entry_kind='wage_payment' AND period_end<p_period_start AND reimbursement_id IS NULL THEN -recovery_minor WHEN entry_kind='reimbursement' AND direction='employee_to_company' AND status='approved' AND reimbursement_id IS NULL AND reimbursement_details IS NULL AND occurred_on<=p_period_end THEN -amount WHEN entry_kind::text='advance_writeoff' AND status='approved' AND reimbursement_id IS NULL THEN -amount ELSE 0 END),0)) INTO outstanding FROM business.company_entries WHERE group_id=p_group_id AND member_id=employee AND deleted_at IS NULL;
  -- Splits divide the wage base (not the folded claims, which keep their own site) across sites.
  splits:=coalesce(line->'splits','[]'::jsonb); split_sum:=0;
  IF jsonb_typeof(splits) IS DISTINCT FROM 'array' OR jsonb_array_length(splits)>20 THEN RAISE EXCEPTION 'INVALID_SPLITS'; END IF;
  IF jsonb_array_length(splits)>0 AND project IS NOT NULL THEN RAISE EXCEPTION 'INVALID_SPLITS'; END IF;
  IF EXISTS(SELECT 1 FROM jsonb_array_elements(splits) s GROUP BY s->>'projectId' HAVING count(*)>1) THEN RAISE EXCEPTION 'INVALID_SPLITS'; END IF;
  FOR split IN SELECT value FROM jsonb_array_elements(splits) LOOP
   IF jsonb_typeof(split) IS DISTINCT FROM 'object' OR EXISTS(SELECT 1 FROM jsonb_object_keys(split) k WHERE k NOT IN ('projectId','amountMinor')) OR jsonb_typeof(split->'amountMinor') IS DISTINCT FROM 'string' OR (split->>'amountMinor')!~'^[1-9][0-9]{0,18}$' OR (split->>'amountMinor')::numeric>9223372036854775807 THEN RAISE EXCEPTION 'INVALID_SPLITS'; END IF;
   split_project:=(split->>'projectId')::uuid;
   IF NOT EXISTS(SELECT 1 FROM business.company_projects WHERE id=split_project AND group_id=p_group_id AND archived_at IS NULL AND deleted_at IS NULL) THEN RAISE EXCEPTION 'INVALID_PROJECT'; END IF;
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
  SELECT coalesce(sum(wage_due_minor),0)-coalesce(sum(due_paid_minor),0) INTO outstanding_due FROM business.company_entries WHERE group_id=p_group_id AND member_id=employee AND entry_kind='wage_payment' AND deleted_at IS NULL;
  due:=coalesce((line->>'dueMinor')::numeric,0);
  IF due>outstanding_due THEN RAISE EXCEPTION 'INVALID_DUE'; END IF;
  payable:=net+due; paid:=coalesce((line->>'paidMinor')::numeric,payable);
  IF paid>payable THEN RAISE EXCEPTION 'INVALID_AMOUNT'; END IF;
  INSERT INTO business.company_entries(id,group_id,member_id,entry_kind,amount,currency,calc_mode,days,rate_minor,occurred_on,note,created_by,updated_by,project_id,funding_manager_id,wage_run_id,gross_minor,claims_minor,recovery_minor,period_start,period_end,hours,qty,unit_label,ot_hours,ot_rate_minor,deductions,rounding_minor,wage_due_minor,due_paid_minor)
  VALUES(payment,p_group_id,employee,'wage_payment',paid::bigint,cur,mode,q,rate,p_paid_on,line->>'note',actor,actor,project,funding,p_run_id,gross::bigint,claims::bigint,recovery::bigint,p_period_start,p_period_end,hrs,qty_n,unit,ot_h,ot_rate,CASE WHEN ded_sum>0 THEN ded_keep END,nullif(rounding,0)::bigint,nullif(payable-paid,0)::bigint,nullif(due,0)::bigint);
  INSERT INTO business.company_wage_splits(group_id,entry_id,project_id,amount_minor)
  SELECT p_group_id,payment,(s->>'projectId')::uuid,(s->>'amountMinor')::bigint FROM jsonb_array_elements(splits) s;
  PERFORM set_config('waves.company_reimburse',payment::text,true);
  UPDATE business.company_entries SET reimbursement_id=payment,status='reimbursed',version=version+1,updated_at=now(),updated_by=actor WHERE id IN (SELECT (value->>'entryId')::uuid FROM jsonb_array_elements(line->'claimIds'));
  PERFORM set_config('waves.company_reimburse','',true);
 END LOOP;
 RETURN p_run_id;
END $_$;

ALTER FUNCTION business.waves_company_wage_pay(p_group_id uuid, p_run_id uuid, p_period_start date, p_period_end date, p_paid_on date, p_lines jsonb) OWNER TO postgres;

CREATE FUNCTION business.waves_company_wage_undo(p_run_id uuid, p_member_id uuid, p_reason text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
DECLARE r business.company_entries%ROWTYPE; actor uuid; v_reason text:=btrim(coalesce(p_reason,'')); eid uuid;
BEGIN
 SELECT id INTO eid FROM business.company_entries WHERE wage_run_id=p_run_id AND member_id=p_member_id AND entry_kind='wage_payment';
 IF eid IS NULL THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 r:=business.waves_company_entry_lock(eid);
 actor:=business.waves_company_actor(r.group_id);
 IF NOT business.waves_company_undo_allowed(r.group_id,r.member_id,r.created_by,r.created_at,actor) THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 IF r.deleted_at IS NOT NULL THEN RETURN; END IF;
 IF length(v_reason)<1 THEN RAISE EXCEPTION 'REASON_REQUIRED' USING ERRCODE='check_violation'; END IF;
 IF length(v_reason)>500 THEN RAISE EXCEPTION 'INVALID_DATA' USING ERRCODE='check_violation'; END IF;
 -- A reimbursement already took this run's recovery into account, and a later run's recovery was computed after it.
 IF r.reimbursement_id IS NOT NULL OR EXISTS(SELECT 1 FROM business.company_entries x WHERE x.group_id=r.group_id AND x.member_id=r.member_id AND x.entry_kind='wage_payment' AND x.deleted_at IS NULL AND x.id<>r.id AND (x.period_end>r.period_end OR (r.wage_due_minor IS NOT NULL AND x.due_paid_minor IS NOT NULL AND x.created_at>r.created_at))) THEN
  RAISE EXCEPTION 'UNDO_LATER_DEPENDS' USING ERRCODE='check_violation'; END IF;
 PERFORM set_config('waves.company_undo',r.id::text,true); PERFORM set_config('waves.company_reimburse',r.id::text,true);
 UPDATE business.company_entries SET reimbursement_id=NULL,status='approved',version=version+1,updated_by=actor,updated_at=now() WHERE reimbursement_id=r.id AND id<>r.id;
 UPDATE business.company_entries SET deleted_at=now(),void_reason=v_reason,version=version+1,updated_by=actor,updated_at=now() WHERE id=r.id;
 PERFORM set_config('waves.company_reimburse','',true); PERFORM set_config('waves.company_undo','',true);
 PERFORM business.waves_company_notify(r.group_id,ARRAY[r.member_id],actor,'company_payment_undone','A payment to you was undone',v_reason,
  jsonb_build_object('amount',r.amount::text,'currency',r.currency,'description',v_reason),'company_payment_undone:'||r.id);
END $$;

ALTER FUNCTION business.waves_company_wage_undo(p_run_id uuid, p_member_id uuid, p_reason text) OWNER TO postgres;

CREATE FUNCTION business.waves_company_work_helpers_set(p_group_id uuid, p_task_id uuid, p_helper_ids uuid[]) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
DECLARE r business.company_work_tasks; h uuid;
BEGIN
 PERFORM business.waves_company_actor(p_group_id);
 IF p_helper_ids IS NULL OR cardinality(p_helper_ids)>5 OR array_position(p_helper_ids,NULL) IS NOT NULL
  OR cardinality(p_helper_ids)<>(SELECT count(DISTINCT x) FROM unnest(p_helper_ids) x) THEN RAISE EXCEPTION 'INVALID_DATA: helpers'; END IF;
 SELECT * INTO r FROM business.company_work_tasks WHERE id=p_task_id AND group_id=p_group_id AND deleted_at IS NULL FOR UPDATE;
 -- A task gone between the writer and this call must fail the mutation (the client retries), not report success unsaved.
 IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND: task' USING ERRCODE='no_data_found'; END IF;
 IF r.helper_ids IS NOT DISTINCT FROM p_helper_ids THEN RETURN; END IF;
 IF NOT (business.is_group_admin(p_group_id) OR business.waves_company_team(p_group_id,r.member_id)) THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 IF r.member_id=ANY(p_helper_ids) THEN RAISE EXCEPTION 'INVALID_DATA: the responsible person cannot also be a helper'; END IF;
 FOREACH h IN ARRAY p_helper_ids LOOP
  IF NOT EXISTS(SELECT 1 FROM business.group_members WHERE id=h AND group_id=p_group_id AND role::text='member' AND left_at IS NULL AND removed_at IS NULL AND merged_into_member_id IS NULL)
   THEN RAISE EXCEPTION 'INVALID_DATA: helper'; END IF;
  IF NOT (h=ANY(r.helper_ids)) AND NOT (business.is_group_admin(p_group_id) OR business.waves_company_team(p_group_id,h))
   THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 END LOOP;
 UPDATE business.company_work_tasks SET helper_ids=p_helper_ids,updated_at=now() WHERE id=r.id;
END $$;

ALTER FUNCTION business.waves_company_work_helpers_set(p_group_id uuid, p_task_id uuid, p_helper_ids uuid[]) OWNER TO postgres;

CREATE FUNCTION business.waves_company_work_priority_set(p_group_id uuid, p_task_id uuid, p_priority text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
DECLARE v_me uuid;
BEGIN
 v_me:=business.waves_company_actor(p_group_id);
 IF p_priority IS NULL OR p_priority NOT IN ('normal','urgent','very_urgent') THEN RAISE EXCEPTION 'INVALID_DATA: priority'; END IF;
 IF NOT EXISTS(SELECT 1 FROM business.company_work_tasks WHERE id=p_task_id AND group_id=p_group_id AND deleted_at IS NULL) THEN RAISE EXCEPTION 'NOT_FOUND: task' USING ERRCODE='no_data_found'; END IF;
 UPDATE business.company_work_tasks SET priority=p_priority,updated_at=now()
  WHERE id=p_task_id AND group_id=p_group_id AND deleted_at IS NULL AND priority IS DISTINCT FROM p_priority
   AND (business.is_group_admin(p_group_id) OR business.waves_company_team(p_group_id,member_id) OR (member_id=v_me AND created_by=v_me));
END $$;

ALTER FUNCTION business.waves_company_work_priority_set(p_group_id uuid, p_task_id uuid, p_priority text) OWNER TO postgres;

CREATE FUNCTION business.waves_company_work_remove(p_group_id uuid, p_task_id uuid) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
DECLARE r business.company_work_tasks; v_me uuid;
BEGIN
 v_me:=business.waves_company_actor(p_group_id);
 SELECT * INTO r FROM business.company_work_tasks WHERE id=p_task_id AND group_id=p_group_id AND deleted_at IS NULL FOR UPDATE;
 IF NOT FOUND THEN RETURN; END IF;
 IF NOT business.is_group_admin(p_group_id) AND NOT business.waves_company_team(p_group_id,r.member_id)
  AND NOT (r.member_id=v_me AND r.created_by=v_me) THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 UPDATE business.company_work_tasks SET deleted_at=now(),updated_at=now() WHERE id=r.id;
END $$;

ALTER FUNCTION business.waves_company_work_remove(p_group_id uuid, p_task_id uuid) OWNER TO postgres;

CREATE FUNCTION business.waves_company_work_set(p_group_id uuid, p_task_id uuid, p_member_id uuid, p_day date, p_title text, p_project_id uuid, p_status text, p_blocked_reason text, p_note text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
BEGIN
 PERFORM business.waves_company_work_set(p_group_id,p_task_id,p_member_id,p_day,p_title,p_project_id,p_status,p_blocked_reason,p_note,
  (SELECT due_time FROM business.company_work_tasks WHERE id=p_task_id AND group_id=p_group_id AND deleted_at IS NULL));
END $$;

ALTER FUNCTION business.waves_company_work_set(p_group_id uuid, p_task_id uuid, p_member_id uuid, p_day date, p_title text, p_project_id uuid, p_status text, p_blocked_reason text, p_note text) OWNER TO postgres;

CREATE FUNCTION business.waves_company_work_set(p_group_id uuid, p_task_id uuid, p_member_id uuid, p_day date, p_title text, p_project_id uuid, p_status text, p_blocked_reason text, p_note text, p_due_time time without time zone) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
BEGIN
 PERFORM business.waves_company_work_set(p_group_id,p_task_id,p_member_id,p_day,p_title,p_project_id,p_status,p_blocked_reason,p_note,p_due_time,
  (SELECT client_id FROM business.company_work_tasks WHERE id=p_task_id AND group_id=p_group_id AND deleted_at IS NULL));
END $$;

ALTER FUNCTION business.waves_company_work_set(p_group_id uuid, p_task_id uuid, p_member_id uuid, p_day date, p_title text, p_project_id uuid, p_status text, p_blocked_reason text, p_note text, p_due_time time without time zone) OWNER TO postgres;

CREATE FUNCTION business.waves_company_work_set(p_group_id uuid, p_task_id uuid, p_member_id uuid, p_day date, p_title text, p_project_id uuid, p_status text, p_blocked_reason text, p_note text, p_due_time time without time zone, p_client_id uuid) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
DECLARE v_me uuid; r business.company_work_tasks; v_boss boolean;
 v_title text:=btrim(coalesce(p_title,'')); v_reason text:=nullif(btrim(coalesce(p_blocked_reason,'')),''); v_note text:=nullif(btrim(coalesce(p_note,'')),'');
 v_roles text[]:=ARRAY['member','manager','admin']; -- an owner can be given a task (the permission checks below still decide who may assign)
BEGIN
 v_me:=business.waves_company_actor(p_group_id);
 IF p_status IS NULL OR p_status NOT IN ('todo','doing','done','blocked') THEN RAISE EXCEPTION 'INVALID_DATA: status'; END IF;
 IF p_status='blocked' AND v_reason IS NULL THEN RAISE EXCEPTION 'INVALID_DATA: blocked reason'; END IF;
 IF p_status<>'blocked' THEN v_reason:=NULL; END IF;
 IF length(coalesce(v_reason,''))>120 OR length(coalesce(v_note,''))>200 THEN RAISE EXCEPTION 'INVALID_DATA: text too long'; END IF;
 SELECT * INTO r FROM business.company_work_tasks WHERE id=p_task_id AND group_id=p_group_id AND deleted_at IS NULL FOR UPDATE;
 IF FOUND THEN
  v_boss:=business.is_group_admin(p_group_id) OR business.waves_company_team(p_group_id,r.member_id)
   OR (r.member_id=v_me AND r.created_by=v_me); -- a task the caller made for themself is theirs to edit
  IF NOT v_boss AND r.member_id IS DISTINCT FROM v_me AND NOT (v_me = ANY(r.helper_ids)) THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
  IF v_boss THEN
   IF v_title='' OR length(v_title)>200 THEN RAISE EXCEPTION 'INVALID_DATA: title'; END IF;
   IF p_project_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM business.company_projects WHERE id=p_project_id AND group_id=p_group_id AND deleted_at IS NULL) THEN RAISE EXCEPTION 'INVALID_DATA: site'; END IF;
   IF p_day IS NULL OR p_day>current_date+730 OR p_day<current_date-400 THEN RAISE EXCEPTION 'INVALID_DATA: day'; END IF;
   IF p_client_id IS NOT NULL AND (p_client_id IS DISTINCT FROM r.client_id) AND NOT EXISTS(SELECT 1 FROM business.company_clients WHERE id=p_client_id AND group_id=p_group_id AND deleted_at IS NULL AND business.waves_company_client_visible(p_group_id,id)) THEN RAISE EXCEPTION 'INVALID_DATA: client'; END IF;
   -- Handing a task to someone else: the editor must manage the new assignee too, who must be a live employee.
   IF p_member_id IS DISTINCT FROM r.member_id AND (NOT (business.is_group_admin(p_group_id) OR business.waves_company_team(p_group_id,p_member_id) OR p_member_id=v_me)
    OR NOT EXISTS(SELECT 1 FROM business.group_members WHERE id=p_member_id AND group_id=p_group_id AND role::text=ANY(v_roles) AND left_at IS NULL AND removed_at IS NULL AND merged_into_member_id IS NULL)) THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
   UPDATE business.company_work_tasks SET member_id=p_member_id,title=v_title,project_id=p_project_id,due_time=p_due_time,day=p_day,status=p_status,blocked_reason=v_reason,note=v_note,client_id=p_client_id,updated_at=now() WHERE id=r.id;
  ELSE
   UPDATE business.company_work_tasks SET status=p_status,blocked_reason=v_reason,note=v_note,updated_at=now() WHERE id=r.id;
  END IF;
  RETURN;
 END IF;
 IF EXISTS(SELECT 1 FROM business.company_work_tasks WHERE id=p_task_id) THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 IF NOT business.is_group_admin(p_group_id) AND NOT business.waves_company_team(p_group_id,p_member_id) AND p_member_id IS DISTINCT FROM v_me THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 IF v_title='' OR length(v_title)>200 THEN RAISE EXCEPTION 'INVALID_DATA: title'; END IF;
 IF p_day IS NULL OR p_day>current_date+730 OR p_day<current_date-400 THEN RAISE EXCEPTION 'INVALID_DATA: day'; END IF;
 IF NOT EXISTS(SELECT 1 FROM business.group_members WHERE id=p_member_id AND group_id=p_group_id AND role::text=ANY(v_roles) AND left_at IS NULL AND removed_at IS NULL AND merged_into_member_id IS NULL) THEN RAISE EXCEPTION 'UNKNOWN_MEMBER' USING ERRCODE='insufficient_privilege'; END IF;
 IF p_project_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM business.company_projects WHERE id=p_project_id AND group_id=p_group_id AND deleted_at IS NULL) THEN RAISE EXCEPTION 'INVALID_DATA: site'; END IF;
 IF p_client_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM business.company_clients WHERE id=p_client_id AND group_id=p_group_id AND deleted_at IS NULL AND business.waves_company_client_visible(p_group_id,id)) THEN RAISE EXCEPTION 'INVALID_DATA: client'; END IF;
 INSERT INTO business.company_work_tasks(id,group_id,member_id,day,title,project_id,status,blocked_reason,note,due_time,created_by,client_id) VALUES(p_task_id,p_group_id,p_member_id,p_day,v_title,p_project_id,p_status,v_reason,v_note,p_due_time,v_me,p_client_id);
END $$;

ALTER FUNCTION business.waves_company_work_set(p_group_id uuid, p_task_id uuid, p_member_id uuid, p_day date, p_title text, p_project_id uuid, p_status text, p_blocked_reason text, p_note text, p_due_time time without time zone, p_client_id uuid) OWNER TO postgres;

CREATE FUNCTION business.waves_consume_invite(p_invite_id uuid) RETURNS boolean
    LANGUAGE sql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
 UPDATE business.invites i SET use_count = use_count + 1
 WHERE i.id = p_invite_id AND i.revoked_at IS NULL AND i.expires_at > now() AND i.use_count < i.max_uses
 AND EXISTS (SELECT 1 FROM business.groups g WHERE g.id = i.group_id AND g.deleted_at IS NULL AND g.suspended_at IS NULL)
 RETURNING true;
$$;

ALTER FUNCTION business.waves_consume_invite(p_invite_id uuid) OWNER TO postgres;

CREATE FUNCTION business.waves_create_group(p_name text DEFAULT NULL::text, p_type text DEFAULT 'other'::text, p_currency character DEFAULT 'INR'::bpchar, p_emoji text DEFAULT NULL::text, p_simplify boolean DEFAULT true, p_group_id uuid DEFAULT NULL::uuid, p_photo_path text DEFAULT NULL::text, p_country character DEFAULT NULL::bpchar, p_creator_member_id uuid DEFAULT NULL::uuid, p_company_default_daily_rate_minor bigint DEFAULT NULL::bigint) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
DECLARE
  v_profile_id uuid := public.waves_current_profile_id();
  v_group_id   uuid;
  v_member_id  uuid;
  v_name       text := nullif(btrim(coalesce(p_name, '')), '');
  v_country    char(2) := nullif(btrim(upper(coalesce(p_country, ''))), '');
  v_is_guest   boolean;
  v_created_at timestamptz;
  v_group_count integer;
BEGIN
  IF v_profile_id IS NULL THEN
    RAISE EXCEPTION 'NOT_AUTHENTICATED: a group needs an owner'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = v_profile_id) THEN
    RAISE EXCEPTION 'NO_PROFILE: profile % does not exist', v_profile_id
      USING ERRCODE = 'foreign_key_violation';
  END IF;

  IF p_group_id IS NOT NULL AND EXISTS (SELECT 1 FROM business.groups WHERE id = p_group_id) THEN
    IF NOT EXISTS (
      SELECT 1 FROM business.group_members gm
      WHERE gm.group_id = p_group_id AND gm.profile_id = v_profile_id AND gm.left_at IS NULL
    ) THEN
      RAISE EXCEPTION 'GROUP_EXISTS: that group id is already taken'
        USING ERRCODE = 'unique_violation';
    END IF;
    RETURN p_group_id;
  END IF;

  IF to_regclass('auth.users') IS NOT NULL
     AND EXISTS (
       SELECT 1 FROM information_schema.columns
       WHERE table_schema = 'auth'
         AND table_name = 'users'
         AND column_name = 'is_anonymous'
     ) THEN
    SELECT u.is_anonymous, u.created_at
      INTO v_is_guest, v_created_at
      FROM auth.users u
      WHERE u.id = v_profile_id;

    IF coalesce(v_is_guest, false) THEN
      IF now() >= v_created_at + interval '10 days' THEN
        RAISE EXCEPTION 'GUEST_TRIAL_EXPIRED: sign up to keep using Waves'
          USING ERRCODE = 'insufficient_privilege';
      END IF;

      SELECT count(*) INTO v_group_count
        FROM business.group_members
        WHERE profile_id = v_profile_id AND left_at IS NULL;

      IF v_group_count >= 1 THEN
        RAISE EXCEPTION 'GUEST_GROUP_LIMIT: sign up to be in more than one group'
          USING ERRCODE = 'insufficient_privilege';
      END IF;
    END IF;
  END IF;

  INSERT INTO business.groups
    (id, name, type, default_currency, cover_emoji, simplify_debts, created_by, photo_path,
     country_code, convert_to_group_currency, company_default_daily_rate_minor)
  VALUES
    (COALESCE(p_group_id, gen_random_uuid()), v_name, p_type::"GroupType",
     upper(p_currency), p_emoji, p_simplify, v_profile_id, p_photo_path,
     COALESCE(v_country, (SELECT country_code FROM public.profiles WHERE id = v_profile_id)),
     true, p_company_default_daily_rate_minor)
  RETURNING id INTO v_group_id;

  INSERT INTO business.group_members (id, group_id, profile_id, role, joined_via)
  VALUES (COALESCE(p_creator_member_id, gen_random_uuid()), v_group_id, v_profile_id, 'admin', 'creator')
  RETURNING id INTO v_member_id;

  INSERT INTO business.activity_log (group_id, actor_member_id, verb, object_type, object_id, payload)
  VALUES (v_group_id, v_member_id, 'created', 'group', v_group_id,
          jsonb_build_object('name', v_name));

  RETURN v_group_id;
END
$$;

ALTER FUNCTION business.waves_create_group(p_name text, p_type text, p_currency character, p_emoji text, p_simplify boolean, p_group_id uuid, p_photo_path text, p_country character, p_creator_member_id uuid, p_company_default_daily_rate_minor bigint) OWNER TO postgres;

CREATE FUNCTION business.waves_decide_member_claim(p_claim_id uuid, p_approve boolean) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
DECLARE
  v_profile   uuid := public.waves_current_profile_id();
  v_claim     business.member_claims%ROWTYPE;
  v_admin_id  uuid;
  v_group     text;
  v_ghost     text;
  v_moved     integer;
  v_own       business.group_members%ROWTYPE;
  v_role      text := 'member';
  v_via       text := 'invite_link_claim';
BEGIN
  IF v_profile IS NULL THEN
    RAISE EXCEPTION 'NOT_SIGNED_IN';
  END IF;

  SELECT * INTO v_claim FROM business.member_claims WHERE id = p_claim_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'NO_SUCH_CLAIM');
  END IF;

  SELECT id INTO v_admin_id
    FROM business.group_members
   WHERE group_id = v_claim.group_id
     AND profile_id = v_profile
     AND (role::text='admin' OR business.waves_company_team(v_claim.group_id,v_claim.member_id))
     AND removed_at IS NULL AND merged_into_member_id IS NULL AND left_at IS NULL;

  -- Not an admin of this group. The same answer as a claim that does not
  -- exist, so this cannot be used to find out which claims do.
  IF v_admin_id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'NO_SUCH_CLAIM');
  END IF;

  IF v_claim.status <> 'pending' THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'ALREADY_DECIDED', 'status', v_claim.status);
  END IF;

  IF business.waves_is_company(v_claim.group_id) THEN PERFORM business.waves_company_actor(v_claim.group_id); END IF;
  SELECT name INTO v_group FROM business.groups WHERE id = v_claim.group_id;
  SELECT ghost_name INTO v_ghost FROM business.group_members WHERE id = v_claim.member_id;

  IF NOT p_approve THEN
    UPDATE business.member_claims
       SET status = 'declined', decided_by = v_admin_id, decided_at = now()
     WHERE id = p_claim_id;

    PERFORM business.waves_notify(
      v_claim.requester_id,
      v_claim.group_id,
      'ghost_claim_declined',
      'Not confirmed',
      COALESCE(v_group, 'The group') || ' did not confirm that place. You can still join as yourself.',
      '/join?declined=1',
      jsonb_build_object('claim_id', p_claim_id, 'group_name', v_group),
      'claim_declined:' || p_claim_id::text
    );

    RETURN jsonb_build_object('ok', true, 'status', 'declined');
  END IF;

  -- The place must still be free before anything else is touched: a refusal
  -- after the requester's own row is retired below would leave them out of the
  -- group altogether.
  PERFORM 1 FROM business.group_members
   WHERE id = v_claim.member_id
     AND profile_id IS NULL
     AND left_at IS NULL
   FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'NOT_CLAIMABLE');
  END IF;

  -- Already in the group as themselves: they joined by another route while
  -- this sat waiting, or they are saying "this is me" from inside the group
  -- (20260925120000). One person must not end up as two members, so their own
  -- row gives way to the placeholder, which is the one the history is filed
  -- under. Only an empty row can give way: the ledger is append-only
  -- (ADR-004), so a share or a payment already on it could never be moved.
  SELECT * INTO v_own
    FROM business.group_members
   WHERE group_id = v_claim.group_id
     AND profile_id = v_claim.requester_id
     AND left_at IS NULL
   FOR UPDATE;

  IF FOUND THEN
    IF business.waves_member_has_history(v_own.id) THEN
      RETURN jsonb_build_object('ok', false, 'reason', 'HAS_HISTORY');
    END IF;

    IF business.waves_is_company(v_claim.group_id) AND NOT business.waves_company_detail(v_claim.group_id,v_own.id) THEN RETURN jsonb_build_object('ok',false,'reason','NOT_CLAIMABLE'); END IF;
    v_role := v_own.role;
    v_via := 'self_claim';

    -- Retired, not deleted: the row's id may still be named by an activity
    -- entry or a comment. It lets go of the profile (one live row per person
    -- per group, and the unique index counts left rows too) and keeps the
    -- person's name as its label.
    UPDATE business.group_members
       SET profile_id = NULL,
           ghost_name = COALESCE(
             NULLIF(btrim((SELECT display_name FROM public.profiles WHERE id = v_claim.requester_id)), ''),
             'Member'
           ),
           role = 'member',
           left_at = now()
     WHERE id = v_own.id;
  END IF;

  UPDATE business.group_members
     SET profile_id = v_claim.requester_id,
         ghost_name = NULL,
         joined_via = v_via,
         role = v_role::"MemberRole"
   WHERE id = v_claim.member_id
     AND profile_id IS NULL
     AND left_at IS NULL;

  GET DIAGNOSTICS v_moved = ROW_COUNT;
  IF v_moved = 0 THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'NOT_CLAIMABLE');
  END IF;

  -- The name they gave, written only now. `invite-accept` used to set it while
  -- claiming, which meant an unconfirmed stranger could rename their own
  -- profile through a join request. And only over the placeholder: somebody
  -- who named themselves two years ago must not be renamed by a group they
  -- have just joined.
  IF v_claim.requested_name IS NOT NULL THEN
    UPDATE public.profiles
       SET display_name = v_claim.requested_name
     WHERE id = v_claim.requester_id
       AND (display_name IS NULL OR display_name = '' OR display_name = 'Guest');
  END IF;

  UPDATE business.member_claims
     SET status = 'approved', decided_by = v_admin_id, decided_at = now()
   WHERE id = p_claim_id;

  -- Anybody else waiting on the same place has lost it. Leaving them pending
  -- would mean an admin later approving a claim on a member who now belongs to
  -- somebody, and being told NOT_CLAIMABLE with no idea why.
  UPDATE business.member_claims
     SET status = 'declined', decided_by = v_admin_id, decided_at = now()
   WHERE member_id = v_claim.member_id
     AND status = 'pending'
     AND id <> p_claim_id;

  -- An admin saying "this is me" confirms their own claim; telling them they
  -- are in is noise.
  IF v_claim.requester_id <> v_profile THEN
  PERFORM business.waves_notify(
    v_claim.requester_id,
    v_claim.group_id,
    'ghost_claim_approved',
    'You are in ' || COALESCE(v_group, 'the group'),
    'Everything already filed under ' || COALESCE(v_ghost, 'that name') || ' is yours',
    '/group/' || v_claim.group_id::text,
    jsonb_build_object('claim_id', p_claim_id, 'group_name', v_group, 'ghost_name', v_ghost),
    'claim_approved:' || p_claim_id::text
  );
  END IF;

  INSERT INTO business.activity_log (group_id, actor_member_id, verb, object_type, object_id, payload)
  VALUES (
    v_claim.group_id,
    v_claim.member_id,
    'claimed',
    'member',
    v_claim.member_id,
    jsonb_build_object(
      -- "this is me" only when the person was already in the group before asking; a claim made at the invite link, then
      -- approved after they joined as themselves, is still an invite-link claim.
      'via', CASE WHEN v_via = 'self_claim' AND v_own.created_at <= v_claim.created_at THEN 'this_is_me' ELSE 'invite_link' END,
      'confirmed_by', v_admin_id
    )
  );

  RETURN jsonb_build_object('ok', true, 'status', 'approved', 'member_id', v_claim.member_id);
END
$$;

ALTER FUNCTION business.waves_decide_member_claim(p_claim_id uuid, p_approve boolean) OWNER TO postgres;

CREATE FUNCTION business.waves_decide_member_link(p_request_id uuid, p_accept boolean) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
DECLARE
  v_profile uuid := public.waves_current_profile_id();
  v_req     business.member_link_requests%ROWTYPE;
  v_ghost   business.group_members%ROWTYPE;
  v_own     business.group_members%ROWTYPE;
  v_group   text;
  v_me      text;
  v_role    public."MemberRole" := 'member';
  v_moved   integer;
  v_member  uuid;
BEGIN
  IF v_profile IS NULL THEN
    RAISE EXCEPTION 'NOT_SIGNED_IN';
  END IF;

  SELECT * INTO v_req FROM business.member_link_requests WHERE id = p_request_id FOR UPDATE;
  -- Not yours to answer: the same words as a request that does not exist.
  IF NOT FOUND OR v_req.target_profile_id <> v_profile THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'NO_SUCH_REQUEST');
  END IF;
  IF v_req.status <> 'pending' THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'ALREADY_DECIDED', 'status', v_req.status);
  END IF;

  SELECT name INTO v_group FROM business.groups WHERE id = v_req.group_id;
  SELECT display_name INTO v_me FROM public.profiles WHERE id = v_profile;
  SELECT * INTO v_ghost FROM business.group_members WHERE id = v_req.member_id FOR UPDATE;

  IF NOT p_accept THEN
    UPDATE business.member_link_requests
       SET status = 'declined', decided_at = now()
     WHERE id = p_request_id;

    -- A declined invite is quiet: the group shows "Declined" on that person.
    IF v_req.kind = 'link' THEN
    PERFORM business.waves_notify(
      v_req.requested_by,
      v_req.group_id,
      'member_link_declined',
      COALESCE(v_me, 'They') || ' say they are not ' || COALESCE(v_ghost.ghost_name, 'that person'),
      COALESCE(v_ghost.ghost_name, 'The placeholder') || ' in ' || COALESCE(v_group, 'the group')
        || ' stays as it is.',
      '/group/' || v_req.group_id::text || '/member/' || v_req.member_id::text,
      jsonb_build_object('request_id', p_request_id, 'member_id', v_req.member_id,
                         'ghost_name', v_ghost.ghost_name, 'group_name', v_group),
      'member_link_declined:' || p_request_id::text
    );
    END IF;
    RETURN jsonb_build_object('ok', true, 'status', 'declined');
  END IF;

  IF public.waves_is_guest(v_profile) THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'ACCOUNT_REQUIRED');
  END IF;

  -- An invite to a deleted group, or one the person was removed from, is void.
  IF v_req.kind = 'invite' AND (
       EXISTS (SELECT 1 FROM business.groups g WHERE g.id = v_req.group_id AND g.deleted_at IS NOT NULL)
    OR EXISTS (SELECT 1 FROM business.group_members gm
                WHERE gm.group_id = v_req.group_id AND gm.profile_id = v_profile
                  AND gm.removed_at IS NOT NULL)) THEN
    UPDATE business.member_link_requests
       SET status = 'cancelled', decided_at = now()
     WHERE id = p_request_id;
    RETURN jsonb_build_object('ok', false, 'reason', 'NOT_CLAIMABLE');
  END IF;

  -- The place must still be free.
  IF v_ghost.id IS NULL OR v_ghost.profile_id IS NOT NULL OR v_ghost.left_at IS NOT NULL THEN
    UPDATE business.member_link_requests
       SET status = 'cancelled', decided_at = now()
     WHERE id = p_request_id;
    RETURN jsonb_build_object('ok', false, 'reason', 'NOT_CLAIMABLE');
  END IF;

  SELECT * INTO v_own
    FROM business.group_members
   WHERE group_id = v_req.group_id AND profile_id = v_profile AND left_at IS NULL
   FOR UPDATE;

  IF FOUND AND business.waves_member_has_history(v_own.id) THEN
    -- Already in with money on their own row: fold the placeholder into it.
    PERFORM business.waves_fold_member_into(v_ghost.id, v_own.id, v_own.id);
    v_member := v_own.id;
  ELSE
    IF FOUND THEN
      -- Joined meanwhile, nothing written: retire that row and take the
      -- placeholder, the way an approved join claim does (20260925120000).
      v_role := v_own.role;
      UPDATE business.group_members
         SET profile_id = NULL,
             ghost_name = COALESCE(NULLIF(btrim(v_me), ''), 'Member'),
             role = 'member',
             left_at = now()
       WHERE id = v_own.id;
    END IF;

    UPDATE business.group_members
       SET profile_id = v_profile,
           ghost_name = NULL,
           joined_via = CASE WHEN v_req.kind = 'invite' THEN 'contact' ELSE 'link_request' END,
           role = CASE WHEN v_role = 'admin' THEN 'admin' ELSE role END
     WHERE id = v_ghost.id AND profile_id IS NULL AND left_at IS NULL;
    GET DIAGNOSTICS v_moved = ROW_COUNT;
    IF v_moved = 0 THEN
      RETURN jsonb_build_object('ok', false, 'reason', 'NOT_CLAIMABLE');
    END IF;
    v_member := v_ghost.id;

    -- Anybody else waiting on the same place has lost it.
    UPDATE business.member_claims
       SET status = 'declined', decided_at = now()
     WHERE member_id = v_ghost.id AND status = 'pending';

    INSERT INTO business.activity_log (group_id, actor_member_id, verb, object_type, object_id, payload)
    VALUES (
      v_req.group_id, v_ghost.id, 'claimed', 'member', v_ghost.id,
      jsonb_build_object('via', CASE WHEN v_req.kind = 'invite' THEN 'invite' ELSE 'link_request' END, 'asked_by', v_req.requested_by)
    );
  END IF;

  UPDATE business.member_link_requests
     SET status = 'accepted', decided_at = now()
   WHERE id = p_request_id;

  IF v_req.kind = 'invite' THEN
    -- "<name> joined <group>" to every other member, the inviter among them,
    -- exactly as a link-join tells them.
    PERFORM business.waves_notify_member_joined(v_req.group_id, v_member, v_profile, true);
  ELSE
  PERFORM business.waves_notify(
    v_req.requested_by,
    v_req.group_id,
    'member_link_accepted',
    COALESCE(v_me, 'They') || ' confirmed they are ' || COALESCE(v_ghost.ghost_name, 'that person'),
    'Everything filed under that name in ' || COALESCE(v_group, 'the group') || ' is theirs now.',
    '/group/' || v_req.group_id::text,
    jsonb_build_object('request_id', p_request_id, 'member_id', v_member,
                       'ghost_name', v_ghost.ghost_name, 'group_name', v_group),
    'member_link_accepted:' || p_request_id::text
  );
  END IF;

  RETURN jsonb_build_object('ok', true, 'status', 'accepted', 'member_id', v_member);
END
$$;

ALTER FUNCTION business.waves_decide_member_link(p_request_id uuid, p_accept boolean) OWNER TO postgres;

CREATE FUNCTION business.waves_delete_group(p_group_id uuid) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
DECLARE
  v_profile_id uuid := public.waves_current_profile_id();
  v_deleted_at timestamptz;
  v_actor      uuid;
BEGIN
  IF public.waves_agent_client_id() IS NOT NULL AND (
       EXISTS (SELECT 1 FROM business.company_entries WHERE group_id = p_group_id)) THEN
    RAISE EXCEPTION 'NOT_ALLOWED: an assistant cannot do this' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF v_profile_id IS NULL THEN
    RAISE EXCEPTION 'NOT_AUTHENTICATED: sign in to delete a group'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  -- Lock the group row up front (FOR UPDATE), so the read of `deleted_at` and
  -- the tombstone that follows see the same serialized view of the row. This
  -- closes the delete-vs-delete window and gives a single coordination point a
  -- balance-mutating writer can share (take the same row lock) to be serialized
  -- against a delete; on its own it does not stop a writer that never locks
  -- this row (see A49 review notes).
  SELECT deleted_at INTO v_deleted_at FROM business.groups WHERE id = p_group_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'NOT_FOUND: no such group' USING ERRCODE = 'no_data_found';
  END IF;

  -- Only an admin/owner may delete the group for everyone. The button hides for
  -- everyone else, but the client gate is a courtesy — this is the boundary.
  IF NOT business.is_group_admin(p_group_id) THEN
    RAISE EXCEPTION 'NOT_ADMIN: only an admin deletes a group'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  -- Idempotent: deleting an already-deleted group is a no-op, so a retried queue
  -- flush or a second tap lands cleanly rather than raising. Checked after the
  -- admin gate so a re-delete still answers a non-admin with NOT_ADMIN.
  IF v_deleted_at IS NOT NULL THEN
    RETURN;
  END IF;

  v_actor := business.waves_my_member_id_for(p_group_id, v_profile_id);

  INSERT INTO business.activity_log
    (group_id, actor_member_id, verb, object_type, object_id, payload)
  SELECT p_group_id, v_actor, 'group_deleted', 'group', p_group_id,
         jsonb_build_object('name', g.name)
    FROM business.groups g
   WHERE g.id = p_group_id;

  -- The tombstone. The stamp trigger bumps `updated_seq`, so the change reaches
  -- every member's mirror on their next sync and the group leaves all their lists.
  UPDATE business.groups SET deleted_at = now() WHERE id = p_group_id;
END
$$;

ALTER FUNCTION business.waves_delete_group(p_group_id uuid) OWNER TO postgres;

CREATE FUNCTION business.waves_ensure_group_join_token(p_group_id uuid) RETURNS text
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
DECLARE v_token text; v_live boolean;
BEGIN
  IF public.waves_agent_client_id() IS NOT NULL AND NOT business.waves_company_agent_allowed(p_group_id) THEN RAISE EXCEPTION 'NOT_LINKED' USING ERRCODE='insufficient_privilege'; END IF;
  IF NOT business.is_group_member(p_group_id) THEN
    RAISE EXCEPTION 'NOT_A_MEMBER: you are not in that group' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF business.waves_is_company(p_group_id) AND NOT business.is_group_admin(p_group_id) THEN
    RAISE EXCEPTION 'NOT_ALLOWED: only an admin can share the company link' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF business.waves_is_company(p_group_id) THEN SELECT join_token INTO v_token FROM business.company_plans WHERE group_id = p_group_id;
  ELSE SELECT join_token INTO v_token FROM business.groups WHERE id = p_group_id; END IF;
  IF v_token IS NOT NULL THEN
    SELECT EXISTS (SELECT 1 FROM business.invites WHERE group_id = p_group_id
       AND token_hash = encode(extensions.digest(v_token, 'sha256'), 'hex')
       AND revoked_at IS NULL AND expires_at > now() AND use_count < max_uses) INTO v_live;
    IF v_live THEN RETURN v_token; END IF;
  END IF;
  RETURN business.waves_new_group_join_token(p_group_id, false);
END $$;

ALTER FUNCTION business.waves_ensure_group_join_token(p_group_id uuid) OWNER TO postgres;

CREATE FUNCTION business.waves_finish_email(p_results jsonb DEFAULT '[]'::jsonb) RETURNS integer
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
DECLARE
  v_row     jsonb;
  v_id      uuid;
  v_status  text;
  v_count   integer := 0;
BEGIN
  FOR v_row IN SELECT * FROM jsonb_array_elements(COALESCE(p_results, '[]'::jsonb))
  LOOP
    v_id := (v_row ->> 'id')::uuid;
    v_status := COALESCE(v_row ->> 'status', 'failed');
    IF v_status NOT IN ('sent', 'failed', 'retry') THEN
      v_status := 'failed';
    END IF;

    IF v_status = 'retry' THEN
      -- Back to unclaimed. Resend being rate-limited or briefly down is not a
      -- reason to lose a settlement confirmation; the next run picks it up, and
      -- the two-day window in the claim is what stops it retrying forever.
      UPDATE business.notifications SET email_status = NULL WHERE id = v_id;
    ELSE
      UPDATE business.notifications
         SET email_status = v_status::public."DeliveryStatus"
       WHERE id = v_id;
    END IF;

    -- The send itself is an event. Without this row the webhook has nothing to
    -- match its `delivered` and `bounced` reports against — Resend reports an
    -- email id, and this is the only place that id is ever written down.
    IF v_status = 'sent' THEN
      INSERT INTO public.email_events
        (notification_id, profile_id, resend_email_id, template, event, payload)
      -- notification_id links to personal notifications, so the business one is kept in the payload.
      SELECT NULL, n.profile_id, v_row ->> 'resend_email_id',
             COALESCE(v_row ->> 'template', 'unknown'), 'sent',
             jsonb_build_object('business_notification_id', n.id)
      FROM business.notifications n
      WHERE n.id = v_id;
    END IF;

    v_count := v_count + 1;
  END LOOP;

  RETURN v_count;
END
$$;

ALTER FUNCTION business.waves_finish_email(p_results jsonb) OWNER TO postgres;

CREATE FUNCTION business.waves_finish_push(p_delivered uuid[] DEFAULT '{}'::uuid[], p_failed uuid[] DEFAULT '{}'::uuid[], p_revoke text[] DEFAULT '{}'::text[]) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
BEGIN
  -- 'sent' rather than 'delivered': Expo accepting a message is as much as
  -- this layer can know. `push_next_retry_at` is cleared alongside it — a
  -- terminal row should not still carry scheduling metadata for a retry
  -- that will never run.
  UPDATE business.notifications
     SET push_status = 'sent',
         push_next_retry_at = NULL
   WHERE id = ANY(p_delivered);

  -- A failure counts itself and, under 3 attempts, schedules the next one —
  -- 3 minutes after the first, 9 after the second. The third leaves
  -- `push_next_retry_at` null: `push_attempts < 3` alone would still be true
  -- at attempt 3, so the claim above needs this to know there is no fourth
  -- try coming.
  UPDATE business.notifications
     SET push_status = 'failed',
         push_attempts = push_attempts + 1,
         push_next_retry_at = CASE
           WHEN push_attempts + 1 < 3
             THEN now() + (power(3, push_attempts + 1) * interval '1 minute')
           ELSE NULL
         END
   WHERE id = ANY(p_failed);

  -- Soft, not deleted: the row is evidence of a device that existed, and the
  -- same token coming back later is a reinstall rather than a new device.
  UPDATE business.push_tokens
     SET revoked_at = now(),
         invalidated_at = now()
   WHERE expo_push_token = ANY(p_revoke) AND revoked_at IS NULL;
END
$$;

ALTER FUNCTION business.waves_finish_push(p_delivered uuid[], p_failed uuid[], p_revoke text[]) OWNER TO postgres;

CREATE FUNCTION business.waves_fold_member_into(p_from_member_id uuid, p_into_member_id uuid, p_actor_member_id uuid) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
BEGIN
  RAISE EXCEPTION 'COMPANY_GROUP: members cannot be merged in a company group' USING ERRCODE = 'check_violation';
END
$$;

ALTER FUNCTION business.waves_fold_member_into(p_from_member_id uuid, p_into_member_id uuid, p_actor_member_id uuid) OWNER TO postgres;

CREATE FUNCTION business.waves_group_invites(p_group_id uuid) RETURNS TABLE(member_id uuid, status text)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
  SELECT DISTINCT ON (r.member_id) r.member_id, r.status
    FROM business.member_link_requests r
    JOIN business.group_members m ON m.id = r.member_id
   WHERE r.group_id = p_group_id
     AND r.kind = 'invite'
     AND r.status IN ('pending', 'declined')
     AND m.profile_id IS NULL AND m.left_at IS NULL
     AND EXISTS (
       SELECT 1 FROM business.group_members me
        WHERE me.group_id = p_group_id
          AND me.profile_id = public.waves_current_profile_id()
          AND me.left_at IS NULL
          AND business.waves_two_step_ok(p_group_id)
     )
   ORDER BY r.member_id, r.created_at DESC;
$$;

ALTER FUNCTION business.waves_group_invites(p_group_id uuid) OWNER TO postgres;

CREATE FUNCTION business.waves_group_is_paid(p_group_id uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
  SELECT EXISTS (
    SELECT 1 FROM business.group_members gm
     WHERE gm.group_id = p_group_id
       AND gm.left_at IS NULL
       AND gm.profile_id IS NOT NULL
       AND public.waves_profile_is_paid(gm.profile_id)
  );
$$;

ALTER FUNCTION business.waves_group_is_paid(p_group_id uuid) OWNER TO postgres;

CREATE FUNCTION business.waves_group_member_claims(p_group_id uuid) RETURNS TABLE(id uuid, member_id uuid, ghost_name text, requester_name text, requested_name text, created_at timestamp with time zone)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
  SELECT c.id,
         c.member_id,
         m.ghost_name,
         p.display_name,
         c.requested_name,
         c.created_at
    FROM business.member_claims c
    JOIN business.group_members m ON m.id = c.member_id
    JOIN public.profiles p      ON p.id = c.requester_id
   WHERE c.group_id = p_group_id
     AND c.status = 'pending'
     AND EXISTS (
       SELECT 1 FROM business.group_members gm
        WHERE gm.group_id = p_group_id
          AND gm.profile_id = public.waves_current_profile_id()
          AND gm.role = 'admin'
          AND gm.left_at IS NULL
          AND business.waves_two_step_ok(p_group_id)
     )
   ORDER BY c.created_at;
$$;

ALTER FUNCTION business.waves_group_member_claims(p_group_id uuid) OWNER TO postgres;

CREATE FUNCTION business.waves_group_member_links(p_group_id uuid) RETURNS TABLE(id uuid, member_id uuid, target_id uuid, target_name text, target_avatar text, created_at timestamp with time zone)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
  SELECT r.id, r.member_id, r.target_profile_id, p.display_name, p.avatar_url, r.created_at
    FROM business.member_link_requests r
    JOIN public.profiles p ON p.id = r.target_profile_id
   WHERE r.group_id = p_group_id
     AND r.status = 'pending'
     AND r.kind = 'link'
     AND EXISTS (
       SELECT 1 FROM business.group_members gm
        WHERE gm.group_id = p_group_id
          AND gm.profile_id = public.waves_current_profile_id()
          AND gm.role = 'admin'
          AND gm.left_at IS NULL
          AND business.waves_two_step_ok(p_group_id)
     )
   ORDER BY r.created_at;
$$;

ALTER FUNCTION business.waves_group_member_links(p_group_id uuid) OWNER TO postgres;

CREATE FUNCTION business.waves_group_two_step_fanout() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
BEGIN
 UPDATE business.group_members SET company_two_step = NEW.require_two_step
  WHERE group_id = NEW.id AND company_two_step IS DISTINCT FROM NEW.require_two_step;
 RETURN NEW;
END $$;

ALTER FUNCTION business.waves_group_two_step_fanout() OWNER TO postgres;

CREATE FUNCTION business.waves_guard_demo_invites() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
BEGIN
  IF public.waves_is_public_demo(NEW.created_by)
     OR public.waves_is_public_demo(public.waves_current_profile_id())
     OR EXISTS (
       SELECT 1 FROM business.group_members m
        WHERE m.group_id = NEW.group_id AND public.waves_is_public_demo(m.profile_id)
     ) THEN
    RAISE EXCEPTION 'PUBLIC_DEMO: the shared demo account cannot create invite links'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN NEW;
END
$$;

ALTER FUNCTION business.waves_guard_demo_invites() OWNER TO postgres;

CREATE FUNCTION business.waves_guard_demo_members() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
DECLARE
  v_demo boolean;
BEGIN
  IF NEW.profile_id IS NULL THEN RETURN NEW; END IF;
  v_demo := public.waves_is_public_demo(NEW.profile_id);
  IF EXISTS (
    SELECT 1 FROM business.group_members m
     WHERE m.group_id = NEW.group_id AND m.id <> NEW.id AND m.profile_id IS NOT NULL
       AND public.waves_is_public_demo(m.profile_id) <> v_demo
  ) THEN
    RAISE EXCEPTION 'PUBLIC_DEMO: the shared demo account cannot share a group with a real account'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN NEW;
END
$$;

ALTER FUNCTION business.waves_guard_demo_members() OWNER TO postgres;

CREATE FUNCTION business.waves_guard_group_columns() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
DECLARE
  v_allowed constant text[] := ARRAY[
    'name',
    'description',
    'type',
    'cover_emoji',
    'photo_path',
    'simplify_debts',
    'default_currency',
    'country_code',
    'archived_at',
    'start_date',
    'end_date',
    'time_zone',
    'remind_daily',
    'remind_morning_at',
    'remind_evening_at',
    'event_template',
    'custom_tag',
    'cover_color',
    'units',
    'ledger_mode'
  ];
  v_refused text;
BEGIN
  IF NEW.default_currency IS DISTINCT FROM OLD.default_currency
     AND (
       EXISTS (SELECT 1 FROM business.company_entries ce WHERE ce.group_id = NEW.id)
       OR COALESCE(OLD.fx_rates, '{}'::jsonb) <> '{}'::jsonb
     ) THEN
    RAISE EXCEPTION
      'CURRENCY_LOCKED: a group''s currency cannot change once it has bills, rates or settlements'
      USING ERRCODE = 'check_violation';
  END IF;

  IF current_user NOT IN ('anon', 'authenticated') THEN
    RETURN NEW;
  END IF;

  SELECT string_agg(changed.key, ', ' ORDER BY changed.key)
    INTO v_refused
    FROM jsonb_each(to_jsonb(NEW)) AS changed(key, value)
   WHERE changed.value IS DISTINCT FROM (to_jsonb(OLD) -> changed.key)
     AND NOT (changed.key = ANY (v_allowed));

  IF v_refused IS NOT NULL THEN
    RAISE EXCEPTION
      'FORBIDDEN_COLUMN: % is set by the server or through its own RPC, not by a direct write', v_refused
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF NEW.photo_path IS DISTINCT FROM OLD.photo_path
     AND NEW.photo_path IS NOT NULL
     AND NOT business.waves_can_upload_group_photo(NEW.id) THEN
    RAISE EXCEPTION 'PHOTO_GATE: a group photo is a paid feature'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  -- ── new: only an admin arranges the families ────────────────────────────
  IF NEW.units IS DISTINCT FROM OLD.units THEN
    IF NOT business.is_group_admin(NEW.id) THEN
      RAISE EXCEPTION 'NOT_AN_ADMIN: only an admin changes the families'
        USING ERRCODE = 'insufficient_privilege';
    END IF;
    PERFORM business.waves_check_group_units(NEW.id, NEW.units);
  END IF;

  -- ── new: only an admin switches Split / Share ───────────────────────────
  IF NEW.ledger_mode IS DISTINCT FROM OLD.ledger_mode
     AND NOT business.is_group_admin(NEW.id) THEN
    RAISE EXCEPTION 'NOT_AN_ADMIN: only an admin changes how the group handles money'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  RETURN NEW;
END
$$;

ALTER FUNCTION business.waves_guard_group_columns() OWNER TO postgres;

CREATE FUNCTION business.waves_guard_invite_insert() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
BEGIN
  IF current_user IN ('anon', 'authenticated') THEN
    NEW.use_count := 0;
    NEW.max_uses := LEAST(GREATEST(COALESCE(NEW.max_uses, 50), 1), 100);
    NEW.expires_at := LEAST(COALESCE(NEW.expires_at, now() + interval '30 days'), now() + interval '30 days');
    NEW.revoked_at := NULL;
  END IF;
  IF business.waves_is_company(NEW.group_id) THEN
    IF current_user IN ('anon','authenticated') THEN
      NEW.created_by:=public.waves_current_profile_id();
      IF NOT business.is_group_admin(NEW.group_id) AND NOT EXISTS(SELECT 1 FROM business.group_members WHERE group_id=NEW.group_id AND profile_id=NEW.created_by AND role::text='manager' AND left_at IS NULL) THEN RETURN NEW; END IF;
    END IF;
    IF NOT EXISTS(SELECT 1 FROM business.group_members m JOIN business.groups g ON g.id=m.group_id WHERE m.group_id=NEW.group_id AND m.profile_id=NEW.created_by AND m.left_at IS NULL AND m.removed_at IS NULL AND m.merged_into_member_id IS NULL AND m.role::text IN ('admin','manager') AND g.deleted_at IS NULL) THEN RAISE EXCEPTION 'ADMIN_ONLY' USING ERRCODE='insufficient_privilege'; END IF;
    IF EXISTS(SELECT 1 FROM business.group_members WHERE group_id=NEW.group_id AND profile_id=NEW.created_by AND role::text='manager') THEN
      SELECT id INTO NEW.company_manager_id FROM business.group_members WHERE group_id=NEW.group_id AND profile_id=NEW.created_by AND left_at IS NULL;
    END IF;
    IF NEW.company_manager_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM business.group_members WHERE id=NEW.company_manager_id AND group_id=NEW.group_id AND role::text='manager' AND left_at IS NULL AND removed_at IS NULL) THEN RAISE EXCEPTION 'INVALID_MANAGER'; END IF;
  END IF;
  RETURN NEW;
END
$$;

ALTER FUNCTION business.waves_guard_invite_insert() OWNER TO postgres;

CREATE FUNCTION business.waves_guard_member_employment_type() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
BEGIN
 IF current_user IN ('anon','authenticated') AND
  ((TG_OP='INSERT' AND NEW.employment_type IS NOT NULL) OR (TG_OP='UPDATE' AND NEW.employment_type IS DISTINCT FROM OLD.employment_type)) THEN
  RAISE EXCEPTION 'FORBIDDEN_COLUMN: use waves_company_employment_type_set' USING ERRCODE='insufficient_privilege';
 END IF;
 RETURN NEW;
END $$;

ALTER FUNCTION business.waves_guard_member_employment_type() OWNER TO postgres;

CREATE FUNCTION business.waves_guard_membership_columns() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
BEGIN
  IF current_user NOT IN ('anon', 'authenticated') THEN
    RETURN NEW;
  END IF;

  IF NEW.manager_id IS DISTINCT FROM OLD.manager_id THEN RAISE EXCEPTION 'FORBIDDEN_COLUMN: use member assign' USING ERRCODE='insufficient_privilege'; END IF;
  IF NEW.daily_rate_minor IS DISTINCT FROM OLD.daily_rate_minor THEN
    RAISE EXCEPTION 'FORBIDDEN_COLUMN: use company member rate RPC' USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF NEW.role IS DISTINCT FROM OLD.role THEN
    RAISE EXCEPTION 'FORBIDDEN_COLUMN: a role is not yours to change'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF NEW.profile_id IS DISTINCT FROM OLD.profile_id THEN
    RAISE EXCEPTION 'FORBIDDEN_COLUMN: a ghost is claimed by an admin approving a request, not by an update'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF NEW.group_id IS DISTINCT FROM OLD.group_id THEN
    RAISE EXCEPTION 'FORBIDDEN_COLUMN: a membership cannot move between groups'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF NEW.removed_at IS DISTINCT FROM OLD.removed_at
     OR NEW.removed_by IS DISTINCT FROM OLD.removed_by THEN
    RAISE EXCEPTION 'FORBIDDEN_COLUMN: a removal is recorded by waves_remove_member, not by an update'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF OLD.removed_at IS NOT NULL AND NEW.left_at IS DISTINCT FROM OLD.left_at THEN
    RAISE EXCEPTION 'FORBIDDEN_COLUMN: a removed member comes back through a new invite, not an update'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF OLD.left_at IS NOT NULL AND NEW.left_at IS NULL THEN
    RAISE EXCEPTION 'FORBIDDEN_COLUMN: come back through a new invite, not an update'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF NEW.merged_into_member_id IS DISTINCT FROM OLD.merged_into_member_id THEN
    RAISE EXCEPTION 'FORBIDDEN_COLUMN: a placeholder is merged by waves_merge_member_into, not by an update'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF OLD.profile_id IS NULL
     AND (NEW.vpa IS DISTINCT FROM OLD.vpa
       OR NEW.payment_handle IS DISTINCT FROM OLD.payment_handle
       OR NEW.payment_rail IS DISTINCT FROM OLD.payment_rail
       OR NEW.invite_email IS DISTINCT FROM OLD.invite_email
       OR NEW.invite_phone IS DISTINCT FROM OLD.invite_phone)
     AND NOT business.is_group_admin(OLD.group_id) THEN
    RAISE EXCEPTION 'FORBIDDEN_COLUMN: only an admin changes a placeholder''s payment or contact details'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  RETURN NEW;
END
$$;

ALTER FUNCTION business.waves_guard_membership_columns() OWNER TO postgres;

CREATE FUNCTION business.waves_is_company(p_group_id uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
 SELECT EXISTS (SELECT 1 FROM business.groups WHERE id = p_group_id AND type = 'company');
$$;

ALTER FUNCTION business.waves_is_company(p_group_id uuid) OWNER TO postgres;

-- One opening of an invite link, counted against the address it came from (business-invite-accept). A code this
-- database never issued is a guess and spends the small allowance; any code it did issue, live or not, spends only the
-- large one, so a whole crew can join from one Wi-Fi. Both are decided here in one step: requests sent at the same
-- moment cannot slip past the count. Once the small one is spent, every code from that address is refused, or a right
-- guess would still show.
CREATE FUNCTION business.waves_invite_attempt(p_subject text, p_token_hash text, p_limit integer, p_miss_limit integer, p_window_seconds integer) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
DECLARE v_all jsonb; v_miss jsonb; v_known boolean;
BEGIN
 v_all:=public.waves_rate_limit(p_subject,'business-invite-accept',p_limit,p_window_seconds);
 IF NOT (v_all->>'allowed')::boolean THEN RETURN v_all; END IF;
 v_known:=EXISTS(SELECT 1 FROM business.invites WHERE token_hash=p_token_hash);
 BEGIN
  v_miss:=public.waves_rate_limit(p_subject,'business-invite-miss',p_miss_limit,p_window_seconds);
  -- Not a miss after all: undo the count, keep the answer.
  IF v_known AND (v_miss->>'allowed')::boolean THEN RAISE SQLSTATE 'WV001'; END IF;
 EXCEPTION WHEN SQLSTATE 'WV001' THEN NULL;
 END;
 RETURN CASE WHEN (v_miss->>'allowed')::boolean THEN v_all ELSE v_miss END;
END $$;

ALTER FUNCTION business.waves_invite_attempt(p_subject text, p_token_hash text, p_limit integer, p_miss_limit integer, p_window_seconds integer) OWNER TO postgres;

CREATE FUNCTION business.waves_join_via_invite(p_invite_id uuid, p_profile_id uuid) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
DECLARE v_vendor uuid; v_group uuid; res jsonb; v_member uuid;
BEGIN
 SELECT company_vendor_id,group_id INTO v_vendor,v_group FROM business.invites WHERE id=p_invite_id;
 IF EXISTS(SELECT 1 FROM business.group_members WHERE group_id=v_group AND profile_id=p_profile_id AND employment_ended_on IS NOT NULL) THEN
  RETURN jsonb_build_object('ok',false,'reason','REMOVED','not_employed',true); END IF;
 IF v_vendor IS NULL THEN RETURN business.waves_join_via_invite_base(p_invite_id,p_profile_id); END IF;
 PERFORM 1 FROM business.company_vendors WHERE id=v_vendor FOR UPDATE;
 IF NOT EXISTS(SELECT 1 FROM business.company_vendors WHERE id=v_vendor AND member_id IS NULL AND deleted_at IS NULL)
  OR EXISTS(SELECT 1 FROM business.group_members WHERE group_id=v_group AND profile_id=p_profile_id AND left_at IS NULL) THEN
  RETURN jsonb_build_object('ok',false,'reason','INVITE_INVALID');
 END IF;
 res:=business.waves_join_via_invite_base(p_invite_id,p_profile_id);
 IF res->>'ok'<>'true' THEN RETURN res; END IF;
 v_member:=(res->>'member_id')::uuid;
 UPDATE business.group_members SET role='vendor',manager_id=NULL WHERE id=v_member;
 UPDATE business.company_vendors SET member_id=v_member,version=version+1,updated_at=now() WHERE id=v_vendor;
 RETURN res;
END $$;

ALTER FUNCTION business.waves_join_via_invite(p_invite_id uuid, p_profile_id uuid) OWNER TO postgres;

CREATE FUNCTION business.waves_join_via_invite_base(p_invite_id uuid, p_profile_id uuid) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
DECLARE
  v_group_id   uuid;
  v_created_at timestamptz;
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

  SELECT group_id, created_at INTO v_group_id, v_created_at
    FROM business.invites WHERE id = p_invite_id;
  IF v_group_id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'INVITE_INVALID');
  END IF;

  v_company := business.waves_is_company(v_group_id);

  IF v_company THEN
    PERFORM 1 FROM business.groups WHERE id=v_group_id AND deleted_at IS NULL FOR UPDATE;
    IF NOT FOUND OR NOT EXISTS(SELECT 1 FROM business.invites i JOIN business.group_members issuer ON issuer.profile_id=i.created_by AND issuer.group_id=i.group_id
      WHERE i.id=p_invite_id AND issuer.left_at IS NULL AND issuer.removed_at IS NULL AND issuer.role::text IN ('admin','manager')
      AND (i.company_manager_id IS NULL OR EXISTS(SELECT 1 FROM business.group_members m WHERE m.id=i.company_manager_id AND m.role::text='manager' AND m.left_at IS NULL AND m.removed_at IS NULL))) THEN RETURN jsonb_build_object('ok',false,'reason','INVITE_INVALID'); END IF;
  END IF;
  SELECT id, left_at, removed_at INTO v_member_id, v_left_at, v_removed_at
    FROM business.group_members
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

  IF business.waves_consume_invite(p_invite_id) IS NOT TRUE THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'INVITE_INVALID');
  END IF;

  -- NEW (1): a placeholder added with this person's own verified address.
  -- Only for somebody with no row here yet (a returning member keeps theirs),
  -- and only when exactly one placeholder matches.
  -- Company groups too (an owner types the employee's number); the helper applies the invite rules.
  IF v_member_id IS NULL THEN
    SELECT count(*)::int, (array_agg(gm.id))[1] INTO v_matches, v_match
      FROM business.group_members gm
     WHERE gm.group_id = v_group_id
       AND business.waves_placeholder_is_contact_of(gm.id, p_profile_id, p_invite_id);
    IF v_matches = 1 AND business.waves_take_own_placeholder(v_match, p_profile_id) THEN
      v_member_id := v_match;
      v_claimed := true;
    END IF;
  END IF;

  IF v_claimed THEN
    NULL;
  ELSIF v_member_id IS NOT NULL THEN
    UPDATE business.group_members
       SET left_at = NULL, removed_at = NULL, removed_by = NULL,
           role = 'member', joined_via = 'invite_link', manager_id=(SELECT company_manager_id FROM business.invites WHERE id=p_invite_id)
     WHERE id = v_member_id;
  ELSE
    INSERT INTO business.group_members (group_id, profile_id, joined_via,manager_id)
    VALUES (v_group_id, p_profile_id, 'invite_link',(SELECT company_manager_id FROM business.invites WHERE id=p_invite_id))
    RETURNING id INTO v_member_id;
  END IF;

  -- NEW (2): tell the others.
  PERFORM business.waves_notify_member_joined(v_group_id, v_member_id, p_profile_id, v_claimed);

  RETURN jsonb_build_object('ok', true, 'member_id', v_member_id, 'group_id', v_group_id,
                            'claimed', v_claimed);
END
$$;

ALTER FUNCTION business.waves_join_via_invite_base(p_invite_id uuid, p_profile_id uuid) OWNER TO postgres;

CREATE FUNCTION business.waves_log_group_changes() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
DECLARE
  v_actor   uuid;
  v_old_fx  jsonb := COALESCE(OLD.fx_rates, '{}'::jsonb);
  v_new_fx  jsonb := COALESCE(NEW.fx_rates, '{}'::jsonb);
  v_code    text;
  v_changes jsonb[] := ARRAY[]::jsonb[];
  v_change  jsonb;
BEGIN
  IF NEW.deleted_at IS NOT NULL OR OLD.deleted_at IS NOT NULL THEN
    RETURN NEW;
  END IF;

  v_actor := business.waves_my_member_id(NEW.id);

  IF NEW.name IS DISTINCT FROM OLD.name THEN
    v_changes := v_changes || jsonb_build_object('field', 'name', 'from', OLD.name, 'to', NEW.name);
  END IF;

  IF NEW.description IS DISTINCT FROM OLD.description THEN
    v_changes := v_changes || jsonb_build_object(
      'field', 'description', 'from', OLD.description, 'to', NEW.description);
  END IF;

  IF NEW.type IS DISTINCT FROM OLD.type THEN
    v_changes := v_changes || jsonb_build_object(
      'field', 'type', 'from', OLD.type::text, 'to', NEW.type::text);
  END IF;

  IF NEW.start_date IS DISTINCT FROM OLD.start_date
     OR NEW.end_date IS DISTINCT FROM OLD.end_date THEN
    v_changes := v_changes || jsonb_build_object(
      'field', 'dates',
      'from', jsonb_build_object('start', OLD.start_date, 'end', OLD.end_date),
      'to',   jsonb_build_object('start', NEW.start_date, 'end', NEW.end_date));
  END IF;

  IF NEW.custom_tag IS DISTINCT FROM OLD.custom_tag THEN
    v_changes := v_changes || jsonb_build_object(
      'field', 'tag', 'from', OLD.custom_tag, 'to', NEW.custom_tag);
  END IF;

  IF NEW.default_currency IS DISTINCT FROM OLD.default_currency THEN
    v_changes := v_changes || jsonb_build_object(
      'field', 'currency', 'from', OLD.default_currency, 'to', NEW.default_currency);
  END IF;

  IF NEW.convert_to_group_currency IS DISTINCT FROM OLD.convert_to_group_currency THEN
    v_changes := v_changes || jsonb_build_object(
      'field', 'convert',
      'from', OLD.convert_to_group_currency, 'to', NEW.convert_to_group_currency,
      'currency', NEW.default_currency);
  END IF;

  IF NEW.cover_emoji IS DISTINCT FROM OLD.cover_emoji
     OR NEW.photo_path IS DISTINCT FROM OLD.photo_path
     OR NEW.cover_color IS DISTINCT FROM OLD.cover_color THEN
    v_changes := v_changes || jsonb_build_object(
      'field', 'cover',
      'from', jsonb_build_object(
        'emoji', OLD.cover_emoji, 'color', OLD.cover_color, 'photo', OLD.photo_path IS NOT NULL),
      'to', jsonb_build_object(
        'emoji', NEW.cover_emoji, 'color', NEW.cover_color, 'photo', NEW.photo_path IS NOT NULL));
  END IF;

  IF v_new_fx IS DISTINCT FROM v_old_fx THEN
    FOR v_code IN
      SELECT DISTINCT k FROM (
        SELECT jsonb_object_keys(v_old_fx) AS k
        UNION
        SELECT jsonb_object_keys(v_new_fx)
      ) keys ORDER BY k
    LOOP
      IF NOT (v_old_fx ? v_code) THEN
        v_changes := v_changes || jsonb_build_object(
          'field', 'fx', 'change', 'added', 'currency', v_code,
          'to', jsonb_build_object('num', v_new_fx -> v_code ->> 'num', 'den', v_new_fx -> v_code ->> 'den'));
      ELSIF NOT (v_new_fx ? v_code) THEN
        v_changes := v_changes || jsonb_build_object(
          'field', 'fx', 'change', 'removed', 'currency', v_code,
          'from', jsonb_build_object('num', v_old_fx -> v_code ->> 'num', 'den', v_old_fx -> v_code ->> 'den'));
      ELSIF (v_old_fx -> v_code ->> 'num') IS DISTINCT FROM (v_new_fx -> v_code ->> 'num')
         OR (v_old_fx -> v_code ->> 'den') IS DISTINCT FROM (v_new_fx -> v_code ->> 'den') THEN
        v_changes := v_changes || jsonb_build_object(
          'field', 'fx', 'change', 'rate', 'currency', v_code,
          'from', jsonb_build_object('num', v_old_fx -> v_code ->> 'num', 'den', v_old_fx -> v_code ->> 'den'),
          'to',   jsonb_build_object('num', v_new_fx -> v_code ->> 'num', 'den', v_new_fx -> v_code ->> 'den'));
      END IF;
    END LOOP;
  END IF;

  IF (NEW.archived_at IS NOT NULL) IS DISTINCT FROM (OLD.archived_at IS NOT NULL)
     AND v_actor IS NOT NULL THEN
    v_changes := v_changes || jsonb_build_object(
      'field', 'archived', 'from', OLD.archived_at IS NOT NULL, 'to', NEW.archived_at IS NOT NULL);
  END IF;

  IF NEW.simplify_debts IS DISTINCT FROM OLD.simplify_debts THEN
    v_changes := v_changes || jsonb_build_object(
      'field', 'simplify', 'from', OLD.simplify_debts, 'to', NEW.simplify_debts);
  END IF;

  IF NEW.budget_minor IS DISTINCT FROM OLD.budget_minor
     OR NEW.budget_currency IS DISTINCT FROM OLD.budget_currency THEN
    v_changes := v_changes || jsonb_build_object(
      'field', 'budget',
      'from', CASE WHEN OLD.budget_minor IS NULL THEN NULL ELSE
        jsonb_build_object('amount', OLD.budget_minor::text, 'currency', OLD.budget_currency) END,
      'to', CASE WHEN NEW.budget_minor IS NULL THEN NULL ELSE
        jsonb_build_object('amount', NEW.budget_minor::text, 'currency', NEW.budget_currency) END);
  END IF;

  IF NEW.trip_stops IS DISTINCT FROM OLD.trip_stops THEN
    v_changes := v_changes || jsonb_build_object(
      'field', 'stops',
      'from', COALESCE(jsonb_array_length(OLD.trip_stops), 0),
      'to',   COALESCE(jsonb_array_length(NEW.trip_stops), 0));
  END IF;

  -- ── families: full jsonb maps so the app can render specific titles ──────
  -- `from`/`to` are the raw `groups.units` objects (null when there are none).
  -- `fromCount`/`toCount` let older app builds keep their count-based wording.
  IF NEW.units IS DISTINCT FROM OLD.units THEN
    v_changes := v_changes || jsonb_build_object(
      'field',     'families',
      'from',      OLD.units,
      'to',        NEW.units,
      'fromCount', CASE WHEN jsonb_typeof(OLD.units) = 'object'
                        THEN (SELECT count(*) FROM jsonb_object_keys(OLD.units))::int
                        ELSE 0 END,
      'toCount',   CASE WHEN jsonb_typeof(NEW.units) = 'object'
                        THEN (SELECT count(*) FROM jsonb_object_keys(NEW.units))::int
                        ELSE 0 END);
  END IF;

  FOREACH v_change IN ARRAY v_changes LOOP
    INSERT INTO business.activity_log
      (group_id, actor_member_id, verb, object_type, object_id, payload)
    VALUES
      (NEW.id, v_actor, 'group_updated', 'group', NEW.id, v_change);
  END LOOP;

  RETURN NEW;
END
$$;

ALTER FUNCTION business.waves_log_group_changes() OWNER TO postgres;

CREATE FUNCTION business.waves_log_member_changes() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
DECLARE
  v_profile uuid := public.waves_current_profile_id();
  v_actor   uuid;
  v_name    text;
  v_verb    text;
  v_payload jsonb;
BEGIN
  -- The caller's membership in this group. Somebody leaving has `left_at` set
  -- on the very row being written, so their own row still counts for them.
  IF v_profile IS NOT NULL THEN
    SELECT gm.id INTO v_actor
      FROM business.group_members gm
     WHERE gm.group_id = NEW.group_id
       AND gm.profile_id = v_profile
       AND (gm.left_at IS NULL OR gm.id = NEW.id)
     ORDER BY (gm.left_at IS NULL) DESC
     LIMIT 1;
  END IF;

  v_name := COALESCE(
    NEW.ghost_name,
    (SELECT p.display_name FROM public.profiles p WHERE p.id = NEW.profile_id));

  IF TG_OP = 'INSERT' THEN
    -- Only a person somebody put in by hand. A join writes `joined` itself, the
    -- creator is covered by `created`, and an import batch by `imported`.
    IF NEW.joined_via IN ('ghost', 'contact')
       AND NEW.import_batch_id IS NULL
       AND NEW.left_at IS NULL THEN
      v_verb := 'member_added';
      v_payload := jsonb_build_object(
        'name', v_name, 'via', NEW.joined_via, 'placeholder', NEW.profile_id IS NULL);
    END IF;

  ELSIF TG_OP = 'UPDATE' THEN
    IF OLD.left_at IS NULL AND NEW.left_at IS NOT NULL THEN
      -- A merge and a claim approval both retire a row and say so themselves.
      IF NEW.merged_into_member_id IS NOT NULL
         OR (OLD.profile_id IS NOT NULL AND NEW.profile_id IS NULL) THEN
        RETURN NEW;
      END IF;
      IF NEW.removed_at IS NOT NULL THEN
        v_verb := 'member_removed';
      ELSIF NEW.import_batch_id IS NOT NULL THEN
        -- An import's placeholder cannot leave; the only thing that retires
        -- it is waves_undo_import, whose one `import_undone` row covers them.
        RETURN NEW;
      ELSE
        v_verb := 'member_left';
      END IF;
      v_payload := jsonb_build_object('name', v_name);
    ELSIF NEW.role IS DISTINCT FROM OLD.role
          AND NEW.left_at IS NULL
          -- A claim approval may set the role on the placeholder it hands
          -- over; that is the claim, already logged, not a promotion.
          AND NEW.profile_id IS NOT DISTINCT FROM OLD.profile_id THEN
      v_verb := 'member_role_changed';
      v_payload := jsonb_build_object(
        'name', v_name, 'from', OLD.role::text, 'to', NEW.role::text);
    END IF;
  END IF;

  IF v_verb IS NOT NULL THEN
    INSERT INTO business.activity_log
      (group_id, actor_member_id, verb, object_type, object_id, payload)
    VALUES
      (NEW.group_id, v_actor, v_verb, 'member', NEW.id, v_payload);
  END IF;

  RETURN NEW;
END
$$;

ALTER FUNCTION business.waves_log_member_changes() OWNER TO postgres;

CREATE FUNCTION business.waves_mark_notifications_read(p_ids uuid[]) RETURNS integer
    LANGUAGE sql
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
  -- SECURITY INVOKER on purpose: `notifications_update_own` is what decides
  -- whose inbox this is, and it is the same policy a direct PATCH would meet.
  WITH marked AS (
    UPDATE business.notifications
       SET read_at = now()
     WHERE id = ANY(p_ids) AND read_at IS NULL
    RETURNING 1
  )
  SELECT COUNT(*)::integer FROM marked;
$$;

ALTER FUNCTION business.waves_mark_notifications_read(p_ids uuid[]) OWNER TO postgres;

CREATE FUNCTION business.waves_member_has_history(p_member_id uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
  SELECT EXISTS (SELECT 1 FROM business.company_entries WHERE member_id = p_member_id OR created_by = p_member_id OR updated_by = p_member_id);
$$;

ALTER FUNCTION business.waves_member_has_history(p_member_id uuid) OWNER TO postgres;

CREATE FUNCTION business.waves_member_link_candidates(p_group_id uuid) RETURNS TABLE(profile_id uuid, display_name text, avatar_url text)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
  SELECT DISTINCT ON (p.id) p.id, p.display_name, p.avatar_url
    FROM business.group_members mine
    JOIN business.group_members theirs
      ON theirs.group_id = mine.group_id
     AND theirs.profile_id IS NOT NULL
     AND theirs.left_at IS NULL
     AND theirs.profile_id <> mine.profile_id
    JOIN public.profiles p ON p.id = theirs.profile_id
   WHERE mine.profile_id = public.waves_current_profile_id()
     AND mine.left_at IS NULL
     AND (NOT business.waves_is_company(mine.group_id) OR business.waves_company_detail(mine.group_id,theirs.id))
     AND EXISTS (
       SELECT 1 FROM business.group_members gm
        WHERE gm.group_id = p_group_id
          AND gm.profile_id = public.waves_current_profile_id()
          AND gm.left_at IS NULL
          AND business.waves_two_step_ok(p_group_id)
     )
     AND NOT EXISTS (
       SELECT 1 FROM business.group_members here
        WHERE here.group_id = p_group_id
          AND here.profile_id = p.id
          AND here.left_at IS NULL
     )
     AND NOT public.waves_is_guest(p.id)
   ORDER BY p.id, p.display_name
   LIMIT 200;
$$;

ALTER FUNCTION business.waves_member_link_candidates(p_group_id uuid) OWNER TO postgres;

CREATE FUNCTION business.waves_member_two_step_copy() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
BEGIN
 NEW.company_two_step := coalesce((SELECT g.require_two_step FROM business.groups g WHERE g.id = NEW.group_id), false);
 RETURN NEW;
END $$;

ALTER FUNCTION business.waves_member_two_step_copy() OWNER TO postgres;

CREATE FUNCTION business.waves_merge_member_into(p_member_id uuid, p_into_member_id uuid) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
DECLARE
  v_profile  uuid := public.waves_current_profile_id();
  v_ghost    business.group_members%ROWTYPE;
  v_into     business.group_members%ROWTYPE;
  v_admin_id uuid;
  v_group    text;
  v_result   jsonb;
BEGIN
  IF v_profile IS NULL THEN
    RAISE EXCEPTION 'NOT_SIGNED_IN';
  END IF;

  SELECT * INTO v_ghost FROM business.group_members WHERE id = p_member_id FOR UPDATE;

  -- Not an admin of that group, or no such member: one answer, so this cannot
  -- be used to find out which ids exist.
  IF FOUND THEN
    SELECT id INTO v_admin_id
      FROM business.group_members
     WHERE group_id = v_ghost.group_id AND profile_id = v_profile
       AND role = 'admin' AND left_at IS NULL;
  END IF;
  IF v_admin_id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'NOT_ALLOWED');
  END IF;

  IF v_ghost.profile_id IS NOT NULL OR v_ghost.left_at IS NOT NULL THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'NOT_A_PLACEHOLDER');
  END IF;

  SELECT * INTO v_into FROM business.group_members WHERE id = p_into_member_id FOR UPDATE;
  IF NOT FOUND OR v_into.group_id <> v_ghost.group_id
     OR v_into.profile_id IS NULL OR v_into.left_at IS NOT NULL THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'NOT_IN_GROUP');
  END IF;
  IF public.waves_is_guest(v_into.profile_id) THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'GUEST');
  END IF;

  v_result := business.waves_fold_member_into(v_ghost.id, v_into.id, v_admin_id);

  -- The person it went to is told, unless they are the one who did it.
  IF v_into.profile_id <> v_profile THEN
    SELECT name INTO v_group FROM business.groups WHERE id = v_ghost.group_id;
    PERFORM business.waves_notify(
      v_into.profile_id,
      v_ghost.group_id,
      'member_linked',
      'Everything under ' || COALESCE(v_ghost.ghost_name, 'a placeholder') || ' is yours now',
      'An admin of ' || COALESCE(v_group, 'the group') || ' said that was you.',
      '/group/' || v_ghost.group_id::text,
      jsonb_build_object('member_id', v_into.id, 'ghost_name', v_ghost.ghost_name, 'group_name', v_group),
      'member_linked:' || v_ghost.id::text
    );
  END IF;

  RETURN v_result || jsonb_build_object('member_id', v_into.id);
END
$$;

ALTER FUNCTION business.waves_merge_member_into(p_member_id uuid, p_into_member_id uuid) OWNER TO postgres;

CREATE FUNCTION business.waves_my_agent_writes(p_limit integer DEFAULT 50) RETURNS TABLE(id uuid, client_id text, action text, group_id uuid, object_id uuid, amount_minor bigint, currency character, created_at timestamp with time zone)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
  SELECT w.id, w.client_id, w.action, w.group_id, w.object_id,
         w.amount_minor, w.currency, w.created_at
    FROM business.agent_writes w
   WHERE w.profile_id = public.waves_current_profile_id()
   ORDER BY w.created_at DESC
   LIMIT least(greatest(coalesce(p_limit, 50), 1), 200);
$$;

ALTER FUNCTION business.waves_my_agent_writes(p_limit integer) OWNER TO postgres;

CREATE FUNCTION business.waves_my_member_claims() RETURNS TABLE(id uuid, group_id uuid, group_name text, ghost_name text, status text, created_at timestamp with time zone, decided_at timestamp with time zone)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
  SELECT c.id, c.group_id, g.name, m.ghost_name, c.status, c.created_at, c.decided_at
    FROM business.member_claims c
    JOIN business.groups g        ON g.id = c.group_id
    JOIN business.group_members m ON m.id = c.member_id
   WHERE c.requester_id = public.waves_current_profile_id()
   ORDER BY c.created_at DESC;
$$;

ALTER FUNCTION business.waves_my_member_claims() OWNER TO postgres;

CREATE FUNCTION business.waves_my_member_id(p_group_id uuid) RETURNS uuid
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
  SELECT gm.id
  FROM business.group_members gm
  WHERE gm.group_id = p_group_id
    AND gm.profile_id = public.waves_current_profile_id()
    AND gm.left_at IS NULL
    AND (NOT gm.company_two_step OR business.waves_two_step_ok(p_group_id))
  LIMIT 1
$$;

ALTER FUNCTION business.waves_my_member_id(p_group_id uuid) OWNER TO postgres;

CREATE FUNCTION business.waves_my_member_id_for(p_group_id uuid, p_profile_id uuid) RETURNS uuid
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
  SELECT id FROM business.group_members
   WHERE group_id = p_group_id
     AND profile_id = CASE
       WHEN COALESCE(NULLIF(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role', '') IN ('anon', 'authenticated')
         THEN public.waves_current_profile_id()
       ELSE p_profile_id
     END
     AND left_at IS NULL
     AND business.waves_two_step_ok(p_group_id)
   LIMIT 1;
$$;

ALTER FUNCTION business.waves_my_member_id_for(p_group_id uuid, p_profile_id uuid) OWNER TO postgres;

CREATE FUNCTION business.waves_my_member_links() RETURNS TABLE(id uuid, group_id uuid, group_name text, member_id uuid, ghost_name text, requester_name text, created_at timestamp with time zone, kind text, group_type text)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
  SELECT r.id, r.group_id, g.name, r.member_id, m.ghost_name, p.display_name, r.created_at,
         r.kind, g.type::text
    FROM business.member_link_requests r
    JOIN business.groups g        ON g.id = r.group_id
    JOIN business.group_members m ON m.id = r.member_id
    JOIN public.profiles p      ON p.id = r.requested_by
   WHERE r.target_profile_id = public.waves_current_profile_id()
     AND r.status = 'pending'
     AND g.deleted_at IS NULL
     AND m.profile_id IS NULL AND m.left_at IS NULL
   ORDER BY r.created_at;
$$;

ALTER FUNCTION business.waves_my_member_links() OWNER TO postgres;

CREATE FUNCTION business.waves_my_pack_company() RETURNS uuid
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
 SELECT group_id FROM business.company_plans WHERE pack_profile=public.waves_current_profile_id() AND storage_quota_bytes IS NOT NULL LIMIT 1
$$;

ALTER FUNCTION business.waves_my_pack_company() OWNER TO postgres;

CREATE FUNCTION business.waves_my_storage_usage() RETURNS TABLE(used_bytes bigint, cap_bytes bigint)
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
DECLARE
  v_profile uuid := public.waves_current_profile_id();
BEGIN
  IF v_profile IS NULL THEN
    RETURN;
  END IF;

  IF public.waves_profile_is_paid(v_profile) THEN
    RETURN QUERY
      SELECT COALESCE(SUM(bytes), 0)::bigint, public.waves_paid_storage_cap()
        FROM business.storage_objects
       WHERE owner_profile_id = v_profile
         AND company_group_id IS NULL;
    RETURN;
  END IF;

  RETURN QUERY
    SELECT COALESCE(SUM(bytes), 0)::bigint,
           public.waves_free_storage_cap()
      FROM business.storage_objects
     WHERE owner_profile_id = v_profile
       AND counted;
END
$$;

ALTER FUNCTION business.waves_my_storage_usage() OWNER TO postgres;

CREATE FUNCTION business.waves_new_group_join_token(p_group_id uuid, p_revoke_existing boolean) RETURNS text
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
DECLARE v_old text; v_token text; v_company boolean := business.waves_is_company(p_group_id);
BEGIN
  IF v_company THEN SELECT join_token INTO v_old FROM business.company_plans WHERE group_id = p_group_id;
  ELSE SELECT join_token INTO v_old FROM business.groups WHERE id = p_group_id; END IF;
  IF p_revoke_existing AND v_old IS NOT NULL THEN
    UPDATE business.invites SET revoked_at = now()
     WHERE group_id = p_group_id AND token_hash = encode(extensions.digest(v_old, 'sha256'), 'hex') AND revoked_at IS NULL;
  END IF;
  v_token := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  INSERT INTO business.invites (group_id, token_hash, created_by, expires_at, max_uses)
  VALUES (p_group_id, encode(extensions.digest(v_token, 'sha256'), 'hex'), public.waves_current_profile_id(),
    CASE WHEN v_company THEN now() + interval '90 days' ELSE now() + interval '100 years' END,
    CASE WHEN v_company THEN 1000 ELSE 1000000 END);
  IF v_company THEN
    INSERT INTO business.company_plans(group_id, join_token) VALUES (p_group_id, v_token)
      ON CONFLICT (group_id) DO UPDATE SET join_token = EXCLUDED.join_token;
  ELSE UPDATE business.groups SET join_token = v_token WHERE id = p_group_id; END IF;
  RETURN v_token;
END $$;

ALTER FUNCTION business.waves_new_group_join_token(p_group_id uuid, p_revoke_existing boolean) OWNER TO postgres;

CREATE FUNCTION business.waves_next_group_seq(p_group_id uuid) RETURNS bigint
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
DECLARE
  v_seq bigint;
BEGIN
  UPDATE business.groups
     SET updated_seq = updated_seq + 1
   WHERE id = p_group_id
  RETURNING updated_seq INTO v_seq;
  RETURN COALESCE(v_seq, 0);
END
$$;

ALTER FUNCTION business.waves_next_group_seq(p_group_id uuid) OWNER TO postgres;

CREATE FUNCTION business.waves_notify(p_profile_id uuid, p_group_id uuid, p_kind text, p_title text, p_body text, p_deep_link text, p_payload jsonb, p_dedupe_key text) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
DECLARE
  v_id uuid;
BEGIN
  IF p_profile_id IS NULL THEN
    RETURN NULL;
  END IF;
  IF p_group_id IS NOT NULL AND business.waves_is_company(p_group_id)
     AND EXISTS(SELECT 1 FROM business.group_members WHERE group_id=p_group_id AND profile_id=p_profile_id AND (left_at IS NOT NULL OR removed_at IS NOT NULL))
     AND NOT EXISTS(SELECT 1 FROM business.group_members WHERE group_id=p_group_id AND profile_id=p_profile_id AND left_at IS NULL AND removed_at IS NULL) THEN
    RETURN NULL;
  END IF;
  INSERT INTO business.notifications
    (profile_id, group_id, kind, title, body, deep_link, payload, channels, dedupe_key)
  VALUES
    (p_profile_id, p_group_id, p_kind, p_title, p_body, p_deep_link,
     COALESCE(p_payload, '{}'::jsonb), ARRAY['in_app']::text[], p_dedupe_key)
  ON CONFLICT (dedupe_key) DO NOTHING
  RETURNING id INTO v_id;
  RETURN v_id;
END
$$;

ALTER FUNCTION business.waves_notify(p_profile_id uuid, p_group_id uuid, p_kind text, p_title text, p_body text, p_deep_link text, p_payload jsonb, p_dedupe_key text) OWNER TO postgres;

CREATE FUNCTION business.waves_notify_member_joined(p_group_id uuid, p_member_id uuid, p_profile_id uuid, p_claimed boolean) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
DECLARE
  v_name       text;
  v_group_name text;
  v_first      text;
  v_lookalike  uuid;
  v_recipient  record;
BEGIN
  IF business.waves_is_company(p_group_id) THEN
    RETURN;
  END IF;
  SELECT NULLIF(btrim(display_name), '') INTO v_name FROM public.profiles WHERE id = p_profile_id;
  SELECT name INTO v_group_name FROM business.groups WHERE id = p_group_id;
  v_first := lower(split_part(coalesce(v_name, ''), ' ', 1));

  IF NOT p_claimed AND length(v_first) >= 3 THEN
    SELECT CASE WHEN count(*) = 1 THEN (array_agg(gm.id))[1] END INTO v_lookalike
      FROM business.group_members gm
     WHERE gm.group_id = p_group_id
       AND gm.profile_id IS NULL
       AND gm.left_at IS NULL
       AND length(split_part(btrim(gm.ghost_name), ' ', 1)) >= 3
       AND (v_first LIKE lower(split_part(btrim(gm.ghost_name), ' ', 1)) || '%'
         OR lower(split_part(btrim(gm.ghost_name), ' ', 1)) LIKE v_first || '%');
  END IF;

  FOR v_recipient IN
    SELECT profile_id, role::text AS role FROM business.group_members
     WHERE group_id = p_group_id AND profile_id IS NOT NULL AND profile_id <> p_profile_id
       AND left_at IS NULL AND removed_at IS NULL
  LOOP
    PERFORM business.waves_notify(
      v_recipient.profile_id,
      p_group_id,
      'group_invite_accepted',
      COALESCE(v_name, 'Someone') || ' joined ' || COALESCE(v_group_name, 'your group'),
      'Say hello',
      CASE WHEN v_lookalike IS NOT NULL AND v_recipient.role = 'admin'
           THEN '/group/' || p_group_id::text || '/member/' || v_lookalike::text || '?link=1'
           ELSE '/group/' || p_group_id::text END,
      jsonb_build_object('counterparty', v_name, 'group', v_group_name,
                         'member_id', p_member_id, 'claimed', p_claimed),
      'joined:' || p_member_id::text || ':' || v_recipient.profile_id::text || ':'
        || floor(extract(epoch FROM now()))::bigint::text
    );
  END LOOP;
END
$$;

ALTER FUNCTION business.waves_notify_member_joined(p_group_id uuid, p_member_id uuid, p_profile_id uuid, p_claimed boolean) OWNER TO postgres;

CREATE FUNCTION business.waves_placeholder_is_contact_of(p_member_id uuid, p_profile_id uuid, p_invite_id uuid DEFAULT NULL::uuid) RETURNS boolean
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
DECLARE
  v_hit boolean := false;
BEGIN
  IF to_regclass('auth.users') IS NULL OR p_member_id IS NULL OR p_profile_id IS NULL THEN
    RETURN false;
  END IF;
  SELECT true INTO v_hit
    FROM business.group_members gm
    JOIN auth.users u ON u.id = p_profile_id
    JOIN public.profiles p ON p.id = p_profile_id
   WHERE gm.id = p_member_id
     AND gm.profile_id IS NULL
     AND gm.left_at IS NULL
     AND gm.merged_into_member_id IS NULL
     -- Company: only through a staff invite (never a vendor's), and a manager's invite only takes that manager's people.
     AND (NOT business.waves_is_company(gm.group_id) OR EXISTS (
          SELECT 1 FROM business.invites i WHERE i.id = p_invite_id AND i.company_vendor_id IS NULL
             AND (i.company_manager_id IS NULL OR i.company_manager_id IS NOT DISTINCT FROM gm.manager_id)))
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
$$;

ALTER FUNCTION business.waves_placeholder_is_contact_of(p_member_id uuid, p_profile_id uuid, p_invite_id uuid) OWNER TO postgres;

CREATE FUNCTION business.waves_profile_touch_memberships() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
BEGIN
  UPDATE business.group_members
     SET profile_id = profile_id
   WHERE profile_id = NEW.id
     AND left_at IS NULL;
  RETURN NEW;
END
$$;

ALTER FUNCTION business.waves_profile_touch_memberships() OWNER TO postgres;

CREATE FUNCTION business.waves_profiles_share_group(p_a uuid, p_b uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
  SELECT p_a = p_b OR EXISTS (
    SELECT 1
      FROM business.group_members ma
      JOIN business.group_members mb ON mb.group_id = ma.group_id
     WHERE ma.profile_id = p_a AND ma.left_at IS NULL
       AND mb.profile_id = p_b AND mb.left_at IS NULL
       AND (NOT business.waves_is_company(ma.group_id) OR business.waves_company_detail(ma.group_id,mb.id))
  );
$$;

ALTER FUNCTION business.waves_profiles_share_group(p_a uuid, p_b uuid) OWNER TO postgres;

CREATE FUNCTION business.waves_promote_on_last_admin_exit() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
BEGIN
  -- A company's admin is its owner or manager: handing that to the longest-standing crew member would
  -- expose coworkers' entries. A company keeps an explicit successor (the owner picks one), so skip it.
  IF EXISTS (SELECT 1 FROM business.groups WHERE id = NEW.group_id AND type = 'company') THEN
    RETURN NULL;
  END IF;
  -- Two admins leaving at once, in separate transactions, must not each see the other still here:
  -- serialize per group, then recheck under the lock (the second waits, then reads fresh state).
  PERFORM pg_advisory_xact_lock(hashtextextended(NEW.group_id::text, 242));
  IF EXISTS (SELECT 1 FROM business.group_members
              WHERE group_id = NEW.group_id AND id <> NEW.id AND role = 'admin'
                AND left_at IS NULL AND profile_id IS NOT NULL) THEN
    RETURN NULL;
  END IF;
  UPDATE business.group_members SET role = 'admin'
   WHERE id = (SELECT id FROM business.group_members
                WHERE group_id = NEW.group_id AND id <> NEW.id
                  AND left_at IS NULL AND profile_id IS NOT NULL
                ORDER BY created_at, id LIMIT 1);
  RETURN NULL;
END
$$;

ALTER FUNCTION business.waves_promote_on_last_admin_exit() OWNER TO postgres;

CREATE FUNCTION business.waves_purge_deleted_groups(p_limit integer DEFAULT 50) RETURNS integer
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
DECLARE
  v_companies uuid[];
  v_id uuid;
  v_links text;
  v_purged integer := 0;
  v_rows integer;
BEGIN

  SELECT coalesce(array_agg(id ORDER BY deleted_at), '{}') INTO v_companies
  FROM (
    SELECT id, deleted_at FROM business.groups
    WHERE deleted_at IS NOT NULL
      AND deleted_at < now() - interval '30 days'
      AND type = 'company'
    ORDER BY deleted_at
    LIMIT greatest(p_limit, 1)
  ) due;

  IF cardinality(v_companies) = 0 THEN
    RETURN 0;
  END IF;

  ALTER TABLE business.activity_log DISABLE TRIGGER activity_log_append_only;

  IF cardinality(v_companies) > 0 THEN
    SELECT string_agg(DISTINCT format('business.%I', c.conname), ', ') INTO v_links
    FROM pg_constraint c JOIN pg_class r ON r.oid = c.conrelid
    WHERE c.contype = 'f' AND c.confdeltype = 'a' AND c.condeferrable
      AND c.connamespace = 'business'::regnamespace
      AND (r.relname LIKE 'company\_%' OR c.conname IN ('company_member_manager_fk', 'company_invite_manager_fk'));

    FOREACH v_id IN ARRAY v_companies LOOP
      BEGIN
        EXECUTE 'SET CONSTRAINTS ' || v_links || ' DEFERRED';
        DELETE FROM business.groups WHERE id = v_id;
        GET DIAGNOSTICS v_rows = ROW_COUNT;
        -- These two name the company without a foreign key, so nothing cascades.
        DELETE FROM business.agent_writes WHERE group_id = v_id;
        DELETE FROM business.sync_refusals WHERE group_id = v_id;
        EXECUTE 'SET CONSTRAINTS ' || v_links || ' IMMEDIATE';
        v_purged := v_purged + v_rows;
      EXCEPTION WHEN OTHERS THEN
        RAISE WARNING 'waves_purge_deleted_groups: company % was not purged: %', v_id, SQLERRM;
      END;
    END LOOP;
  END IF;

  ALTER TABLE business.activity_log ENABLE TRIGGER activity_log_append_only;

  RETURN v_purged;
END
$$;

ALTER FUNCTION business.waves_purge_deleted_groups(p_limit integer) OWNER TO postgres;

CREATE FUNCTION business.waves_record_agent_write(p_action text, p_group_id uuid DEFAULT NULL::uuid, p_object_id uuid DEFAULT NULL::uuid, p_amount_minor bigint DEFAULT NULL::bigint, p_currency character DEFAULT NULL::bpchar) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
DECLARE
  v_client  text := public.waves_agent_client_id();
  v_profile uuid := public.waves_current_profile_id();
  v_id      uuid;
  v_limit   integer := public.waves_agent_action_cap(p_action);
  v_today   integer;
BEGIN
  IF v_client IS NULL OR v_profile IS NULL THEN
    RETURN NULL;
  END IF;

  IF v_limit IS NOT NULL THEN
    PERFORM pg_advisory_xact_lock(hashtextextended('waves_agent_count:' || v_profile::text, 0));
    SELECT count(*) INTO v_today FROM business.agent_writes
     WHERE profile_id = v_profile AND action = p_action AND created_at > now() - interval '24 hours';
    IF v_today >= v_limit THEN
      RAISE EXCEPTION 'AGENT_CAP_COUNT: an assistant may do % at most % times a day', p_action, v_limit
        USING ERRCODE = 'check_violation';
    END IF;
  END IF;

  INSERT INTO business.agent_writes
    (profile_id, client_id, action, group_id, object_id, amount_minor, currency)
  VALUES
    (v_profile, v_client, p_action, p_group_id, p_object_id, p_amount_minor, p_currency)
  RETURNING id INTO v_id;

  RETURN v_id;
END
$$;

ALTER FUNCTION business.waves_record_agent_write(p_action text, p_group_id uuid, p_object_id uuid, p_amount_minor bigint, p_currency character) OWNER TO postgres;

CREATE FUNCTION business.waves_record_email_event(p_resend_email_id text, p_event text, p_address text DEFAULT NULL::text, p_payload jsonb DEFAULT '{}'::jsonb) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
DECLARE
  v_sent        record;
  v_address     text := lower(trim(COALESCE(p_address, '')));
  v_bounce_type text := p_payload #>> '{data,bounce,type}';
  v_suppressed  boolean := FALSE;
BEGIN
  IF p_event IS NULL OR p_event = '' THEN
    RAISE EXCEPTION 'waves_record_email_event needs an event';
  END IF;

  -- waves_finish_email keeps the business notification in the payload.
  SELECT (e.payload ->> 'business_notification_id')::uuid AS notification_id, e.profile_id, e.template
    INTO v_sent
  FROM public.email_events e
  WHERE e.resend_email_id = p_resend_email_id
    AND e.event = 'sent'
  ORDER BY e.created_at
  LIMIT 1;

  IF v_sent.profile_id IS NOT NULL THEN
    INSERT INTO public.email_events
      (notification_id, profile_id, resend_email_id, template, event, payload)
    VALUES
      (NULL, v_sent.profile_id, p_resend_email_id,
       COALESCE(v_sent.template, 'unknown'), p_event, COALESCE(p_payload, '{}'::jsonb));

    -- The inbox row keeps up with what actually happened, so "we emailed you"
    -- in the UI is never a claim the evidence contradicts.
    IF p_event IN ('delivered', 'bounced', 'complained') AND v_sent.notification_id IS NOT NULL THEN
      UPDATE business.notifications
         SET email_status = p_event::public."DeliveryStatus"
       WHERE id = v_sent.notification_id;
    END IF;
  END IF;

  IF p_event = 'complained' THEN
    v_suppressed := public.waves_suppress_email(v_address, 'complained', COALESCE(p_payload, '{}'::jsonb));
  ELSIF p_event = 'bounced' AND COALESCE(v_bounce_type, '') <> 'Transient' THEN
    v_suppressed := public.waves_suppress_email(v_address, 'bounced', COALESCE(p_payload, '{}'::jsonb));
  END IF;

  RETURN jsonb_build_object(
    'matched', v_sent.profile_id IS NOT NULL,
    'suppressed', v_suppressed
  );
END
$$;

ALTER FUNCTION business.waves_record_email_event(p_resend_email_id text, p_event text, p_address text, p_payload jsonb) OWNER TO postgres;

CREATE FUNCTION business.waves_referral_try_qualify(p_referee uuid) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
BEGIN
  -- Referral rewards belong to personal Waves.
  RETURN '{}'::jsonb;
END
$$;

ALTER FUNCTION business.waves_referral_try_qualify(p_referee uuid) OWNER TO postgres;

CREATE FUNCTION business.waves_remove_company_entry_image(p_attachment_id uuid) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
DECLARE a business.company_entry_attachments%ROWTYPE; actor uuid; attachment_entry uuid;
BEGIN
 SELECT * INTO a FROM business.company_entry_attachments WHERE id=p_attachment_id;
 PERFORM business.waves_company_entry_lock(a.entry_id);
 -- Re-read the attachment after the entry lock and reject a changed association.
 attachment_entry:=a.entry_id;
 SELECT * INTO a FROM business.company_entry_attachments WHERE id=p_attachment_id FOR UPDATE;
 IF NOT FOUND OR a.entry_id IS DISTINCT FROM attachment_entry THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 actor:=business.waves_company_actor(a.group_id);
 IF NOT business.waves_can_read_company_entry(a.entry_id) OR (a.uploader_member_id<>actor AND NOT business.is_group_admin(a.group_id) AND NOT EXISTS(SELECT 1 FROM business.company_entries pe WHERE pe.id=a.entry_id AND pe.paid_by_company AND pe.created_by=actor) AND NOT business.waves_company_team(a.group_id,(SELECT member_id FROM business.company_entries WHERE id=a.entry_id))) THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 IF EXISTS(SELECT 1 FROM business.company_entries WHERE id=a.entry_id AND (reimbursement_id IS NOT NULL OR reimbursement_details IS NOT NULL)) THEN RAISE EXCEPTION 'ENTRY_REIMBURSED: covered entries are frozen' USING ERRCODE='check_violation'; END IF;
 IF a.deleted_at IS NOT NULL THEN RETURN; END IF;
 UPDATE business.company_entry_attachments SET deleted_at=now(),updated_at=now() WHERE id=a.id;
 DELETE FROM business.storage_objects WHERE logical_bucket='company-entry-images' AND path IN(a.storage_path,a.storage_path||'.thumb.jpg');
 PERFORM business.waves_company_evidence_changed(a.entry_id,actor);
END
$$;

ALTER FUNCTION business.waves_remove_company_entry_image(p_attachment_id uuid) OWNER TO postgres;

CREATE FUNCTION business.waves_remove_company_task_image(p_attachment_id uuid) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
DECLARE a business.company_work_task_attachments%ROWTYPE; actor uuid; v_member uuid;
BEGIN
 SELECT * INTO a FROM business.company_work_task_attachments WHERE id=p_attachment_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(a.group_id::text,4));
 SELECT * INTO a FROM business.company_work_task_attachments WHERE id=p_attachment_id FOR UPDATE;
 actor:=business.waves_company_task_photo_actor(a.entry_id,public.waves_current_profile_id());
 IF actor IS NULL OR NOT business.waves_can_read_company_work_task(a.entry_id) THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 SELECT member_id INTO v_member FROM business.company_work_tasks WHERE id=a.entry_id;
 IF a.uploader_member_id IS DISTINCT FROM actor AND NOT (business.is_group_admin(a.group_id) OR business.waves_company_team(a.group_id,v_member))
  THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 IF a.deleted_at IS NOT NULL THEN RETURN; END IF;
 UPDATE business.company_work_task_attachments SET deleted_at=now(),updated_at=now() WHERE id=a.id;
 DELETE FROM business.storage_objects WHERE logical_bucket='company-entry-images' AND path IN(a.storage_path,a.storage_path||'.thumb.jpg');
END
$$;

ALTER FUNCTION business.waves_remove_company_task_image(p_attachment_id uuid) OWNER TO postgres;

CREATE FUNCTION business.waves_remove_company_vendor_entry_image(p_attachment_id uuid) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
DECLARE a business.company_vendor_entry_attachments%ROWTYPE; actor uuid;
BEGIN
 SELECT * INTO a FROM business.company_vendor_entry_attachments WHERE id=p_attachment_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(a.group_id::text,4));
 SELECT * INTO a FROM business.company_vendor_entry_attachments WHERE id=p_attachment_id FOR UPDATE;
 actor:=business.waves_company_vendor_photo_actor(a.entry_id,public.waves_current_profile_id());
 -- The vendor removes only their own photo; the owner and the vendor's manager remove any.
 IF actor IS NULL OR NOT business.waves_can_read_company_vendor_entry(a.entry_id)
  OR (a.uploader_member_id<>actor AND NOT EXISTS(SELECT 1 FROM business.group_members WHERE id=actor AND role::text IN ('admin','manager'))) THEN
  RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE='insufficient_privilege'; END IF;
 IF a.deleted_at IS NOT NULL THEN RETURN; END IF;
 UPDATE business.company_vendor_entry_attachments SET deleted_at=now(),updated_at=now() WHERE id=a.id;
 DELETE FROM business.storage_objects WHERE logical_bucket='company-entry-images' AND path IN(a.storage_path,a.storage_path||'.thumb.jpg');
END
$$;

ALTER FUNCTION business.waves_remove_company_vendor_entry_image(p_attachment_id uuid) OWNER TO postgres;

CREATE FUNCTION business.waves_remove_member(p_member_id uuid) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
DECLARE
  v_group_id   uuid;
  v_profile_id uuid;
  v_left_at    timestamptz;
  v_me         uuid := public.waves_current_profile_id();
  v_group_name text;
  v_admin_name text;
BEGIN
  PERFORM 1 FROM business.groups WHERE id=(SELECT group_id FROM business.group_members WHERE id=p_member_id) FOR UPDATE;
  SELECT group_id, profile_id, left_at
    INTO v_group_id, v_profile_id, v_left_at
  FROM business.group_members WHERE id = p_member_id
  FOR UPDATE;

  IF v_group_id IS NULL THEN
    RAISE EXCEPTION 'NOT_FOUND: no such member' USING ERRCODE = 'no_data_found';
  END IF;

  IF NOT business.is_group_admin(v_group_id) AND NOT business.waves_company_team(v_group_id,p_member_id) THEN
    RAISE EXCEPTION 'NOT_ADMIN: only an admin removes a member'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF v_profile_id IS NOT DISTINCT FROM v_me THEN
    RAISE EXCEPTION 'CANNOT_REMOVE_SELF: use Leave group'
      USING ERRCODE = 'check_violation';
  END IF;

  IF v_left_at IS NOT NULL THEN
    RAISE EXCEPTION 'NOT_A_MEMBER: they are no longer in this group'
      USING ERRCODE = 'check_violation';
  END IF;

  UPDATE business.group_members
     SET left_at = now(),
         removed_at = now(),
         removed_by = v_me,
         updated_at = now()
   WHERE id = p_member_id;

  IF v_profile_id IS NOT NULL THEN
    SELECT g.name INTO v_group_name FROM business.groups g WHERE g.id = v_group_id;
    SELECT p.display_name INTO v_admin_name FROM public.profiles p WHERE p.id = v_me;

    PERFORM business.waves_notify(
      v_profile_id,
      v_group_id,
      'member_removed',
      -- English fallback only; current builds re-render from kind + payload.
      'You were removed from ' || coalesce(nullif(v_group_name, ''), 'a group'),
      'Your past expenses stay in the group history',
      NULL,
      jsonb_build_object(
        'counterparty', coalesce(v_admin_name, ''),
        'group',        coalesce(v_group_name, '')
      ),
      'member_removed:' || p_member_id::text || ':' || floor(extract(epoch FROM now()))::text
    );
  END IF;
END
$$;

ALTER FUNCTION business.waves_remove_member(p_member_id uuid) OWNER TO postgres;

CREATE FUNCTION business.waves_request_member_claim(p_group_id uuid, p_member_id uuid, p_profile_id uuid, p_name text DEFAULT NULL::text, p_invite_id uuid DEFAULT NULL::uuid) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
DECLARE
  v_member     business.group_members%ROWTYPE;
  v_group      text;
  v_id         uuid;
  v_admin      record;
  v_consumed   boolean;
  v_removed_at timestamptz;
  v_invited_at timestamptz;
  v_left_at    timestamptz;
BEGIN
  IF public.waves_is_guest(p_profile_id) THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'ACCOUNT_REQUIRED');
  END IF;

  SELECT * INTO v_member
    FROM business.group_members
   WHERE id = p_member_id AND group_id = p_group_id
   FOR UPDATE;

  IF NOT FOUND OR v_member.left_at IS NOT NULL THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'NOT_CLAIMABLE');
  END IF;

  IF business.waves_is_company(p_group_id) AND (p_invite_id IS NOT NULL OR v_member.manager_id IS NOT NULL) AND NOT EXISTS(SELECT 1 FROM business.invites i
    WHERE i.id=p_invite_id AND i.group_id=p_group_id AND i.company_manager_id IS NOT DISTINCT FROM v_member.manager_id) THEN
    RETURN jsonb_build_object('ok',false,'reason','NOT_CLAIMABLE');
  END IF;
  IF v_member.profile_id IS NOT NULL THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'ALREADY_CLAIMED');
  END IF;

  IF EXISTS (
    SELECT 1 FROM business.group_members
     WHERE group_id = p_group_id AND profile_id = p_profile_id AND left_at IS NULL
  ) THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'ALREADY_A_MEMBER');
  END IF;

  -- Removed by an admin: only an invite minted after the removal gets them a
  -- claim. Before any invite use is spent or any row is written.
  SELECT removed_at INTO v_removed_at
    FROM business.group_members
   WHERE group_id = p_group_id AND profile_id = p_profile_id AND removed_at IS NOT NULL
   ORDER BY removed_at DESC
   LIMIT 1;

  IF v_removed_at IS NOT NULL THEN
    SELECT created_at INTO v_invited_at FROM business.invites WHERE id = p_invite_id;
    IF v_invited_at IS NULL OR v_invited_at <= v_removed_at THEN
      RETURN jsonb_build_object('ok', false, 'reason', 'REMOVED');
    END IF;
  END IF;

  -- Left by themselves: same rule, only an invite minted after they left.
  SELECT left_at INTO v_left_at
    FROM business.group_members
   WHERE group_id = p_group_id AND profile_id = p_profile_id
     AND left_at IS NOT NULL AND removed_at IS NULL
   ORDER BY left_at DESC
   LIMIT 1;

  IF v_left_at IS NOT NULL THEN
    SELECT created_at INTO v_invited_at FROM business.invites WHERE id = p_invite_id;
    IF v_invited_at IS NULL OR v_invited_at <= v_left_at THEN
      RETURN jsonb_build_object('ok', false, 'reason', 'LEFT');
    END IF;
  END IF;

  -- NEW: the place was added with this person's own verified address, so the
  -- admin already said who it is. Taken now instead of asked, with the same
  -- invite use a direct join spends.
  IF business.waves_placeholder_is_contact_of(p_member_id, p_profile_id) THEN
    IF p_invite_id IS NOT NULL AND business.waves_consume_invite(p_invite_id) IS NOT TRUE THEN
      RETURN jsonb_build_object('ok', false, 'reason', 'INVITE_INVALID');
    END IF;
    IF business.waves_take_own_placeholder(p_member_id, p_profile_id) THEN
      PERFORM business.waves_notify_member_joined(p_group_id, p_member_id, p_profile_id, true);
      RETURN jsonb_build_object('ok', true, 'claimed', true, 'member_id', p_member_id);
    END IF;
  END IF;

  SELECT id INTO v_id
    FROM business.member_claims
   WHERE member_id = p_member_id AND requester_id = p_profile_id AND status = 'pending';

  IF v_id IS NOT NULL THEN
    RETURN jsonb_build_object('ok', true, 'claim_id', v_id, 'already_pending', true);
  END IF;

  IF p_invite_id IS NOT NULL THEN
    SELECT business.waves_consume_invite(p_invite_id) INTO v_consumed;
    IF v_consumed IS NOT TRUE THEN
      RETURN jsonb_build_object('ok', false, 'reason', 'INVITE_INVALID');
    END IF;
  END IF;

  INSERT INTO business.member_claims (group_id, member_id, requester_id, requested_name)
  VALUES (p_group_id, p_member_id, p_profile_id, NULLIF(btrim(COALESCE(p_name, '')), ''))
  RETURNING id INTO v_id;

  SELECT name INTO v_group FROM business.groups WHERE id = p_group_id;

  FOR v_admin IN
    SELECT profile_id FROM business.group_members
     WHERE group_id = p_group_id AND role = 'admin'
       AND profile_id IS NOT NULL AND left_at IS NULL
  LOOP
    PERFORM business.waves_notify(
      v_admin.profile_id,
      p_group_id,
      'ghost_claim_requested',
      'Someone wants to join ' || COALESCE(v_group, 'a group'),
      'They say they are ' || COALESCE(v_member.ghost_name, 'someone already listed'),
      '/group/' || p_group_id::text || '/members',
      jsonb_build_object(
        'claim_id', v_id,
        'member_id', p_member_id,
        'ghost_name', v_member.ghost_name,
        'requested_name', NULLIF(btrim(COALESCE(p_name, '')), '')
      ),
      'claim:' || v_id::text || ':' || v_admin.profile_id::text
    );
  END LOOP;

  RETURN jsonb_build_object('ok', true, 'claim_id', v_id, 'already_pending', false);
END
$$;

ALTER FUNCTION business.waves_request_member_claim(p_group_id uuid, p_member_id uuid, p_profile_id uuid, p_name text, p_invite_id uuid) OWNER TO postgres;

CREATE FUNCTION business.waves_request_member_link(p_member_id uuid, p_target_profile_id uuid) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
DECLARE
  v_profile   uuid := public.waves_current_profile_id();
  v_ghost     business.group_members%ROWTYPE;
  v_target    public.profiles%ROWTYPE;
  v_admin_id  uuid;
  v_own_id    uuid;
  v_id        uuid;
  v_group     text;
  v_me        text;
  v_today     integer;
BEGIN
  IF v_profile IS NULL THEN
    RAISE EXCEPTION 'NOT_SIGNED_IN';
  END IF;

  SELECT * INTO v_ghost FROM business.group_members WHERE id = p_member_id FOR UPDATE;
  IF FOUND THEN
    SELECT id INTO v_admin_id
      FROM business.group_members
     WHERE group_id = v_ghost.group_id AND profile_id = v_profile
       AND role = 'admin' AND left_at IS NULL;
  END IF;
  IF v_admin_id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'NOT_ALLOWED');
  END IF;

  IF v_ghost.profile_id IS NOT NULL OR v_ghost.left_at IS NOT NULL THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'NOT_A_PLACEHOLDER');
  END IF;

  -- Yourself: that is "This is me", which needs no asking.
  IF p_target_profile_id = v_profile THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'THAT_IS_YOU');
  END IF;

  -- The person must be real, with an account, and somebody the asker could
  -- already see: a group-mate, or a person who has chosen to be findable.
  -- Anything else is "nobody there", the same words as an id that does not
  -- exist, so the function is not an oracle for which ids do.
  SELECT * INTO v_target FROM public.profiles WHERE id = p_target_profile_id;
  IF NOT FOUND
     OR NOT (
       business.waves_profiles_share_group(v_profile, p_target_profile_id)
       OR COALESCE(v_target.discoverable_by_phone, false)
       OR COALESCE(v_target.discoverable_by_email, false)
     ) THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'NOT_FOUND');
  END IF;
  IF public.waves_is_guest(p_target_profile_id) THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'GUEST');
  END IF;

  -- Already in the group as themselves: that is a merge, not an ask.
  SELECT id INTO v_own_id
    FROM business.group_members
   WHERE group_id = v_ghost.group_id AND profile_id = p_target_profile_id AND left_at IS NULL;
  IF v_own_id IS NOT NULL THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'ALREADY_IN_GROUP', 'member_id', v_own_id);
  END IF;

  SELECT id INTO v_id
    FROM business.member_link_requests
   WHERE member_id = v_ghost.id AND status = 'pending';
  IF v_id IS NOT NULL THEN
    RETURN jsonb_build_object('ok', true, 'status', 'pending', 'request_id', v_id, 'already_pending', true);
  END IF;

  -- A ceiling on how many people one person can ask in a day, so this cannot
  -- be used to pepper strangers with cards.
  SELECT count(*) INTO v_today
    FROM business.member_link_requests
   WHERE requested_by = v_profile AND created_at > now() - interval '24 hours';
  IF v_today >= 20 THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'RATE_LIMITED');
  END IF;

  INSERT INTO business.member_link_requests (group_id, member_id, target_profile_id, requested_by)
  VALUES (v_ghost.group_id, v_ghost.id, p_target_profile_id, v_profile)
  RETURNING id INTO v_id;

  SELECT name INTO v_group FROM business.groups WHERE id = v_ghost.group_id;
  SELECT display_name INTO v_me FROM public.profiles WHERE id = v_profile;

  PERFORM business.waves_notify(
    p_target_profile_id,
    v_ghost.group_id,
    'member_link_requested',
    COALESCE(v_me, 'Someone') || ' says you are ' || COALESCE(v_ghost.ghost_name, 'someone listed')
      || ' in ' || COALESCE(v_group, 'a group'),
    'Accept to take that place and what is filed under it. Not you? Say so.',
    '/link-requests',
    jsonb_build_object(
      'request_id', v_id,
      'member_id', v_ghost.id,
      'ghost_name', v_ghost.ghost_name,
      'group_name', v_group,
      'requester_name', v_me
    ),
    'member_link:' || v_id::text
  );

  RETURN jsonb_build_object('ok', true, 'status', 'pending', 'request_id', v_id);
END
$$;

ALTER FUNCTION business.waves_request_member_link(p_member_id uuid, p_target_profile_id uuid) OWNER TO postgres;

CREATE FUNCTION business.waves_require_committed_object(p_logical_bucket text, p_path text) RETURNS void
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
      FROM business.storage_objects
     WHERE logical_bucket = p_logical_bucket
       AND path = p_path
       AND NOT pending
  ) THEN
    RAISE EXCEPTION 'OBJECT_NOT_COMMITTED: no uploaded image backs this path'
      USING ERRCODE = 'check_violation',
            HINT = 'Upload the image (put + commit) before recording its metadata.';
  END IF;
END
$$;

ALTER FUNCTION business.waves_require_committed_object(p_logical_bucket text, p_path text) OWNER TO postgres;

CREATE FUNCTION business.waves_reset_group_join_token(p_group_id uuid) RETURNS text
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
BEGIN
  IF NOT business.is_group_admin(p_group_id) THEN
    RAISE EXCEPTION 'ADMIN_ONLY: only an admin can reset the join link'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  RETURN business.waves_new_group_join_token(p_group_id, true);
END
$$;

ALTER FUNCTION business.waves_reset_group_join_token(p_group_id uuid) OWNER TO postgres;

CREATE FUNCTION business.waves_set_member_role(p_member_id uuid, p_role text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
DECLARE
  v_group_id   uuid;
  v_profile_id uuid;
  v_old_role   public."MemberRole";
  v_admins     int;
BEGIN
  PERFORM 1 FROM business.groups WHERE id=(SELECT group_id FROM business.group_members WHERE id=p_member_id) FOR UPDATE;
  SELECT group_id, profile_id, role
    INTO v_group_id, v_profile_id, v_old_role
  FROM business.group_members WHERE id = p_member_id;

  IF v_group_id IS NULL THEN
    RAISE EXCEPTION 'NOT_FOUND: no such member' USING ERRCODE = 'no_data_found';
  END IF;

  IF NOT business.is_group_admin(v_group_id) THEN
    RAISE EXCEPTION 'NOT_AN_ADMIN: only an admin changes another member''s role'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF p_role NOT IN ('admin','member') AND NOT (p_role='manager' AND business.waves_is_company(v_group_id)) THEN
    RAISE EXCEPTION 'INVALID_ROLE: admin or member' USING ERRCODE = 'check_violation';
  END IF;

  -- A ghost has no login; an admin ghost is authority nobody holds.
  IF p_role IN ('admin','manager') AND v_profile_id IS NULL THEN
    RAISE EXCEPTION 'GHOST_CANNOT_ADMIN: a ghost has no account to act with'
      USING ERRCODE = 'check_violation';
  END IF;

  -- Never demote the last admin — a group with no admin can promote nobody.
  IF p_role <> 'admin' AND v_old_role = 'admin' THEN
    SELECT count(*) INTO v_admins
    FROM business.group_members
    WHERE group_id = v_group_id AND role = 'admin' AND left_at IS NULL;
    IF v_admins <= 1 THEN
      RAISE EXCEPTION 'LAST_ADMIN: a group keeps at least one admin'
        USING ERRCODE = 'check_violation';
    END IF;
  END IF;

  UPDATE business.group_members
     SET role = p_role::public."MemberRole", manager_id=CASE WHEN p_role='member' THEN manager_id ELSE NULL END,
         updated_at = now()
   WHERE id = p_member_id;
END
$$;

ALTER FUNCTION business.waves_set_member_role(p_member_id uuid, p_role text) OWNER TO postgres;

CREATE FUNCTION business.waves_shares_a_group_with(p_profile_id uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
  SELECT p_profile_id IS NOT NULL
     AND (
       -- Your own face, always.
       p_profile_id = public.waves_current_profile_id()
       OR EXISTS (
         SELECT 1
         FROM business.group_members mine
         JOIN business.group_members theirs ON theirs.group_id = mine.group_id
         WHERE mine.profile_id = public.waves_current_profile_id()
           AND theirs.profile_id = p_profile_id
           AND mine.left_at IS NULL
           AND (NOT business.waves_is_company(mine.group_id) OR business.waves_company_detail(mine.group_id,theirs.id))
       )
     )
$$;

ALTER FUNCTION business.waves_shares_a_group_with(p_profile_id uuid) OWNER TO postgres;

CREATE FUNCTION business.waves_stamp_seq() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
BEGIN
  NEW.updated_seq := business.waves_next_group_seq(NEW.group_id);
  RETURN NEW;
END
$$;

ALTER FUNCTION business.waves_stamp_seq() OWNER TO postgres;

CREATE FUNCTION business.waves_storage_counts(p_profile_id uuid, p_group_id uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
  SELECT NOT public.waves_profile_is_paid(p_profile_id)
     AND NOT (p_group_id IS NOT NULL AND business.waves_group_is_paid(p_group_id));
$$;

ALTER FUNCTION business.waves_storage_counts(p_profile_id uuid, p_group_id uuid) OWNER TO postgres;

CREATE FUNCTION business.waves_storage_expire_pending(p_age interval DEFAULT '00:30:00'::interval) RETURNS integer
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
DECLARE
  v_count integer;
BEGIN
  WITH gone AS (
    DELETE FROM business.storage_objects
     WHERE pending AND updated_at <= now() - p_age
    RETURNING 1
  )
  SELECT count(*) INTO v_count FROM gone;
  RETURN v_count;
END
$$;

ALTER FUNCTION business.waves_storage_expire_pending(p_age interval) OWNER TO postgres;

CREATE FUNCTION business.waves_storage_record(p_profile_id uuid, p_group_id uuid, p_logical_bucket text, p_path text, p_bytes bigint, p_content_type text DEFAULT 'image/webp'::text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
DECLARE
  v_counted     boolean;
  v_used        bigint;
  v_replacement boolean;
BEGIN
  IF p_logical_bucket='company-entry-images' THEN
    PERFORM business.waves_company_storage_write(p_profile_id,p_group_id,p_path,p_bytes,p_content_type,true);
    RETURN;
  END IF;

  IF p_profile_id IS NULL OR p_bytes IS NULL OR p_bytes < 0 THEN
    RAISE EXCEPTION 'STORAGE_BAD_INPUT' USING ERRCODE = 'check_violation';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended(p_profile_id::text, 0));

  v_counted := business.waves_storage_counts(p_profile_id, p_group_id);
  v_replacement := EXISTS (
    SELECT 1 FROM business.storage_objects
     WHERE logical_bucket = p_logical_bucket AND path = p_path AND NOT pending
  );

  IF v_counted AND NOT v_replacement THEN
    SELECT COALESCE(SUM(bytes), 0) INTO v_used
      FROM business.storage_objects
     WHERE owner_profile_id = p_profile_id
       AND counted
       AND NOT (logical_bucket = p_logical_bucket AND path = p_path);
    IF v_used + p_bytes > public.waves_free_storage_cap() THEN
      RAISE EXCEPTION 'STORAGE_CAP'
        USING ERRCODE = 'check_violation',
              HINT = 'You have reached your free storage limit; upgrade to add more.';
    END IF;
  END IF;

  IF NOT v_replacement
     AND business.waves_storage_total_owned(p_profile_id, p_logical_bucket, p_path) + p_bytes
         > public.waves_paid_storage_cap() THEN
    RAISE EXCEPTION 'STORAGE_CAP_PAID: storage limit reached'
      USING ERRCODE = 'check_violation',
            HINT = 'You have reached your storage limit; free up space to add more.';
  END IF;

  INSERT INTO business.storage_objects
    (logical_bucket, path, owner_profile_id, group_id, bytes, content_type, counted, pending)
  VALUES
    (p_logical_bucket, p_path, p_profile_id, p_group_id, p_bytes, p_content_type, v_counted, false)
  ON CONFLICT (logical_bucket, path) DO UPDATE
    SET owner_profile_id = CASE
                             WHEN storage_objects.pending THEN excluded.owner_profile_id
                             ELSE storage_objects.owner_profile_id
                           END,
        group_id         = excluded.group_id,
        bytes            = excluded.bytes,
        content_type     = excluded.content_type,
        counted          = CASE
                             WHEN storage_objects.pending THEN excluded.counted
                             ELSE business.waves_storage_counts(
                                    storage_objects.owner_profile_id, excluded.group_id)
                           END,
        pending          = false,
        updated_at       = now();
END
$$;

ALTER FUNCTION business.waves_storage_record(p_profile_id uuid, p_group_id uuid, p_logical_bucket text, p_path text, p_bytes bigint, p_content_type text) OWNER TO postgres;

CREATE FUNCTION business.waves_storage_recount(p_logical_bucket text, p_path text, p_bytes bigint, p_content_type text DEFAULT 'image/webp'::text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
BEGIN
  IF p_bytes IS NULL OR p_bytes < 0 THEN
    RAISE EXCEPTION 'STORAGE_BAD_INPUT' USING ERRCODE = 'check_violation';
  END IF;

  UPDATE business.storage_objects
     SET bytes        = p_bytes,
         content_type = p_content_type,
         counted      = CASE WHEN logical_bucket='company-entry-images' OR owner_profile_id IS NULL THEN false ELSE business.waves_storage_counts(owner_profile_id, group_id) END,
         updated_at   = now()
   WHERE logical_bucket = p_logical_bucket
     AND path = p_path
     AND NOT pending;
END
$$;

ALTER FUNCTION business.waves_storage_recount(p_logical_bucket text, p_path text, p_bytes bigint, p_content_type text) OWNER TO postgres;

CREATE FUNCTION business.waves_storage_release(p_logical_bucket text, p_path text) RETURNS void
    LANGUAGE sql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
  DELETE FROM business.storage_objects
   WHERE logical_bucket = p_logical_bucket AND path = p_path;
$$;

ALTER FUNCTION business.waves_storage_release(p_logical_bucket text, p_path text) OWNER TO postgres;

CREATE FUNCTION business.waves_storage_release_reservation(p_logical_bucket text, p_path text) RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
DECLARE
  v_deleted integer;
BEGIN
  DELETE FROM business.storage_objects
   WHERE logical_bucket = p_logical_bucket AND path = p_path AND pending;
  GET DIAGNOSTICS v_deleted = ROW_COUNT;
  RETURN v_deleted > 0;
END
$$;

ALTER FUNCTION business.waves_storage_release_reservation(p_logical_bucket text, p_path text) OWNER TO postgres;

CREATE FUNCTION business.waves_storage_reserve(p_profile_id uuid, p_group_id uuid, p_logical_bucket text, p_path text, p_bytes bigint, p_content_type text DEFAULT 'image/webp'::text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
DECLARE
  v_counted       boolean;
  v_used          bigint;
  v_pending_count integer;
BEGIN
  IF p_logical_bucket='company-entry-images' THEN
    PERFORM business.waves_company_storage_write(p_profile_id,p_group_id,p_path,p_bytes,p_content_type,false);
    RETURN;
  END IF;

  IF p_profile_id IS NULL OR p_bytes IS NULL OR p_bytes < 0 THEN
    RAISE EXCEPTION 'STORAGE_BAD_INPUT' USING ERRCODE = 'check_violation';
  END IF;

  -- Serialise every reserve/commit for this owner so the cap check and the write
  -- are one indivisible step.
  PERFORM pg_advisory_xact_lock(hashtextextended(p_profile_id::text, 0));

  v_counted := business.waves_storage_counts(p_profile_id, p_group_id);

  -- Bound abandoned reservations, for every uploader now (a paid one could
  -- otherwise hold any number of presigns). A re-reservation of the same
  -- object is a replacement, not a new pending, so it is excluded.
  SELECT count(*) INTO v_pending_count
    FROM business.storage_objects
   WHERE owner_profile_id = p_profile_id
     AND pending
     AND company_group_id IS NULL
     AND NOT (logical_bucket = p_logical_bucket AND path = p_path);
  IF v_pending_count >= 8 THEN
    RAISE EXCEPTION 'STORAGE_TOO_MANY_PENDING'
      USING ERRCODE = 'check_violation',
            HINT = 'Too many uploads in flight; finish or wait a moment.';
  END IF;

  IF v_counted THEN
    SELECT COALESCE(SUM(bytes), 0) INTO v_used
      FROM business.storage_objects
     WHERE owner_profile_id = p_profile_id
       AND counted
       AND NOT (logical_bucket = p_logical_bucket AND path = p_path);

    IF v_used + p_bytes > public.waves_free_storage_cap() THEN
      RAISE EXCEPTION 'STORAGE_CAP'
        USING ERRCODE = 'check_violation',
              HINT = 'You have reached your free storage limit; upgrade to add more.';
    END IF;
  END IF;

  -- The ceiling over everything this person stores, paid or not.
  IF business.waves_storage_total_owned(p_profile_id, p_logical_bucket, p_path) + p_bytes
     > public.waves_paid_storage_cap() THEN
    RAISE EXCEPTION 'STORAGE_CAP_PAID: storage limit reached'
      USING ERRCODE = 'check_violation',
            HINT = 'You have reached your storage limit; free up space to add more.';
  END IF;

  INSERT INTO business.storage_objects
    (logical_bucket, path, owner_profile_id, group_id, bytes, content_type, counted, pending)
  VALUES
    (p_logical_bucket, p_path, p_profile_id, p_group_id, p_bytes, p_content_type, v_counted, true)
  ON CONFLICT (logical_bucket, path) DO UPDATE
    SET owner_profile_id = excluded.owner_profile_id,
        group_id         = excluded.group_id,
        bytes            = excluded.bytes,
        content_type     = excluded.content_type,
        counted          = excluded.counted,
        pending          = true,
        updated_at       = now()
    -- Only ever refresh an existing reservation; a committed object at this
    -- path (a replacement) is left as it is (see 20261105090000).
    WHERE storage_objects.pending;
END
$$;

ALTER FUNCTION business.waves_storage_reserve(p_profile_id uuid, p_group_id uuid, p_logical_bucket text, p_path text, p_bytes bigint, p_content_type text) OWNER TO postgres;

CREATE FUNCTION business.waves_storage_total_owned(p_profile_id uuid, p_logical_bucket text, p_path text) RETURNS bigint
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
  SELECT COALESCE(SUM(bytes), 0)::bigint
    FROM business.storage_objects
   WHERE owner_profile_id = p_profile_id
     AND company_group_id IS NULL
     AND NOT (logical_bucket = p_logical_bucket AND path = p_path);
$$;

ALTER FUNCTION business.waves_storage_total_owned(p_profile_id uuid, p_logical_bucket text, p_path text) OWNER TO postgres;

CREATE FUNCTION business.waves_take_own_placeholder(p_member_id uuid, p_profile_id uuid) RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
BEGIN
  UPDATE business.group_members
     SET profile_id = p_profile_id, ghost_name = NULL, joined_via = 'invite_link_claim'
   WHERE id = p_member_id AND profile_id IS NULL AND left_at IS NULL;
  IF NOT FOUND THEN
    RETURN false;
  END IF;
  UPDATE business.member_claims
     SET status = 'declined', decided_at = now()
   WHERE member_id = p_member_id AND status = 'pending' AND requester_id <> p_profile_id;
  UPDATE business.member_claims
     SET status = 'approved', decided_at = now()
   WHERE member_id = p_member_id AND status = 'pending' AND requester_id = p_profile_id;
  UPDATE business.member_link_requests
     SET status = 'cancelled', decided_at = now()
   WHERE member_id = p_member_id AND status = 'pending';
  RETURN true;
END
$$;

ALTER FUNCTION business.waves_take_own_placeholder(p_member_id uuid, p_profile_id uuid) OWNER TO postgres;

CREATE FUNCTION business.waves_two_step_assert(p_group_id uuid) RETURNS void
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
BEGIN
 IF NOT business.waves_two_step_ok(p_group_id) THEN
  RAISE EXCEPTION 'TWO_STEP_REQUIRED: verify two-step to keep working in this company' USING ERRCODE = 'insufficient_privilege';
 END IF;
END $$;

ALTER FUNCTION business.waves_two_step_assert(p_group_id uuid) OWNER TO postgres;

CREATE FUNCTION business.waves_two_step_decide_device(p_request_id uuid, p_group_id uuid, p_approve boolean) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
DECLARE v_me business.group_members; v_req public.two_step_device_requests; v_role text; v_name text;
BEGIN
 v_me := business.waves_two_step_manager_guard(p_group_id);
 IF p_approve IS NULL THEN RAISE EXCEPTION 'INVALID_DATA' USING ERRCODE = 'check_violation'; END IF;
 SELECT * INTO v_req FROM public.two_step_device_requests WHERE id = p_request_id AND status = 'pending' FOR UPDATE;
 SELECT m.role::text INTO v_role FROM business.group_members m WHERE m.group_id = p_group_id AND m.profile_id = v_req.profile_id
  AND m.left_at IS NULL AND m.removed_at IS NULL AND m.merged_into_member_id IS NULL;
 IF v_req.id IS NULL OR v_role IS NULL OR NOT business.waves_two_step_may_act_for(p_group_id, v_req.profile_id) THEN
  RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE = 'insufficient_privilege';
 END IF;
 UPDATE public.two_step_device_requests SET status = CASE WHEN p_approve THEN 'approved' ELSE 'declined' END,
  decided_by = v_me.profile_id, decided_at = now() WHERE id = v_req.id;
 INSERT INTO business.activity_log (group_id, actor_member_id, verb, object_type, object_id, payload)
 VALUES (p_group_id, v_me.id, CASE WHEN p_approve THEN 'two_step_device_approved' ELSE 'two_step_device_declined' END,
  'two_step_device', v_req.id, '{}'::jsonb);
 SELECT name INTO v_name FROM business.groups WHERE id = p_group_id;
 PERFORM business.waves_two_step_notify(v_req.profile_id, 'two_step_new_phone',
  CASE WHEN p_approve THEN 'Your new phone was approved' ELSE 'Your new phone was not approved' END,
  CASE WHEN p_approve THEN 'Open Waves Business on it to keep working in ' || v_name || '.'
   ELSE 'Ask an owner of ' || v_name || ' if this was not expected.' END,
  'two_step_device:' || v_req.id);
END $$;

ALTER FUNCTION business.waves_two_step_decide_device(p_request_id uuid, p_group_id uuid, p_approve boolean) OWNER TO postgres;

CREATE FUNCTION business.waves_two_step_manager_guard(p_group_id uuid) RETURNS business.group_members
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
DECLARE v_me business.group_members;
BEGIN
 IF public.waves_current_profile_id() IS NULL THEN RAISE EXCEPTION 'NOT_SIGNED_IN' USING ERRCODE = 'insufficient_privilege'; END IF;
 IF public.waves_agent_client_id() IS NOT NULL OR public.waves_api_token_id() IS NOT NULL THEN
  RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE = 'insufficient_privilege';
 END IF;
 v_me := business.waves_two_step_role(p_group_id);
 IF v_me.id IS NULL THEN RAISE EXCEPTION 'NOT_ALLOWED: owners and managers only' USING ERRCODE = 'insufficient_privilege'; END IF;
 IF NOT public.waves_two_step_session_ok() THEN
  RAISE EXCEPTION 'TWO_STEP_REQUIRED: verify two-step on this device first' USING ERRCODE = 'insufficient_privilege';
 END IF;
 RETURN v_me;
END $$;

ALTER FUNCTION business.waves_two_step_manager_guard(p_group_id uuid) OWNER TO postgres;

CREATE FUNCTION business.waves_two_step_may_act_for(p_group_id uuid, p_target uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
 SELECT EXISTS (SELECT 1 FROM business.groups WHERE id = p_group_id AND type = 'company' AND require_two_step AND deleted_at IS NULL)
  AND p_target IS DISTINCT FROM public.waves_current_profile_id()
  AND NOT EXISTS (
   SELECT 1 FROM business.group_members t JOIN business.groups g ON g.id = t.group_id
    WHERE t.profile_id = p_target AND t.left_at IS NULL AND t.removed_at IS NULL AND t.merged_into_member_id IS NULL
      AND g.type = 'company' AND g.require_two_step AND g.deleted_at IS NULL
      AND NOT EXISTS (SELECT 1 FROM business.group_members me WHERE me.group_id = g.id
        AND me.profile_id = public.waves_current_profile_id() AND me.left_at IS NULL AND me.removed_at IS NULL
        AND me.merged_into_member_id IS NULL
        AND (me.role::text = 'admin' OR (me.role::text = 'manager' AND t.role::text = 'member'))))
$$;

ALTER FUNCTION business.waves_two_step_may_act_for(p_group_id uuid, p_target uuid) OWNER TO postgres;

CREATE FUNCTION business.waves_two_step_notify(p_profile uuid, p_kind text, p_title text, p_body text, p_dedupe text) RETURNS void
    LANGUAGE sql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
 SELECT business.waves_notify(p_profile, NULL, p_kind, p_title, p_body, '/settings/two-step', '{}'::jsonb, p_dedupe)
$$;

ALTER FUNCTION business.waves_two_step_notify(p_profile uuid, p_kind text, p_title text, p_body text, p_dedupe text) OWNER TO postgres;

CREATE FUNCTION business.waves_two_step_ok(p_group_id uuid) RETURNS boolean
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
DECLARE v_key text; v_stamp text; v_hit text; v_me uuid; v_client text; v_token uuid; v_ok boolean;
BEGIN
 IF NOT EXISTS (SELECT 1 FROM business.groups WHERE id = p_group_id AND require_two_step AND type = 'company') THEN RETURN true; END IF;
 v_key := 'waves.two_step_' || replace(p_group_id::text, '-', '');
 v_stamp := statement_timestamp()::text || '|' || coalesce(current_setting('request.jwt.claims', true), '');
 v_hit := current_setting(v_key, true);
 IF v_hit IS NOT NULL AND length(v_hit) > 1 AND substr(v_hit, 2) = v_stamp THEN RETURN left(v_hit, 1) = 't'; END IF;
 v_me := public.waves_current_profile_id();
 IF v_me IS NULL THEN
  v_ok := true;
 ELSE
  v_client := public.waves_agent_client_id();
  v_token := public.waves_api_token_id();
  IF v_client IS NOT NULL THEN
   v_ok := EXISTS (SELECT 1 FROM business.company_agent_links l WHERE l.profile_id = v_me AND l.client_id = v_client
    AND l.group_id = p_group_id AND l.revoked_at IS NULL AND l.two_step_verified_at IS NOT NULL);
  ELSIF v_token IS NOT NULL THEN
   v_ok := EXISTS (SELECT 1 FROM public.api_tokens t WHERE t.id = v_token AND t.profile_id = v_me
    AND t.revoked_at IS NULL AND t.two_step_verified_at IS NOT NULL);
  ELSE
   v_ok := public.waves_two_step_session_ok();
  END IF;
 END IF;
 PERFORM set_config(v_key, CASE WHEN v_ok THEN 't' ELSE 'f' END || v_stamp, true);
 RETURN v_ok;
END $$;

ALTER FUNCTION business.waves_two_step_ok(p_group_id uuid) OWNER TO postgres;

CREATE FUNCTION business.waves_two_step_request_device(p_profile uuid, p_session uuid, p_device text, p_platform text) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
DECLARE v_id uuid; v_new boolean := false; r record;
BEGIN
 SELECT id INTO v_id FROM public.two_step_device_requests WHERE profile_id = p_profile AND device_id = p_device
  AND status IN ('pending','approved') FOR UPDATE;
 IF v_id IS NULL THEN
  INSERT INTO public.two_step_device_requests(profile_id, session_id, device_id, platform)
  VALUES (p_profile, p_session, p_device, left(p_platform, 20)) RETURNING id INTO v_id;
  v_new := true;
 ELSE
  -- A fresh sign-in on the same phone re-asks; an approval only counts for the session it was given to.
  UPDATE public.two_step_device_requests SET session_id = p_session, status = 'pending', decided_by = NULL, decided_at = NULL
   WHERE id = v_id AND session_id <> p_session;
 END IF;
 IF v_new THEN
  FOR r IN SELECT DISTINCT o.profile_id FROM business.group_members me JOIN business.groups g ON g.id = me.group_id
     JOIN business.group_members o ON o.group_id = g.id AND o.left_at IS NULL AND o.removed_at IS NULL
      AND (o.role::text = 'admin' OR (o.role::text = 'manager' AND me.role::text <> 'admin'))
    WHERE me.profile_id = p_profile AND me.left_at IS NULL AND me.removed_at IS NULL AND g.require_two_step AND g.deleted_at IS NULL
      AND o.profile_id IS NOT NULL AND o.profile_id <> p_profile LOOP
   PERFORM business.waves_two_step_notify(r.profile_id, 'two_step_device_request', 'A member asks to approve a new phone',
    coalesce((SELECT display_name FROM public.profiles WHERE id = p_profile), 'Someone') || ' is signing in on a new phone.',
    'two_step_request:' || v_id || ':' || r.profile_id);
  END LOOP;
 END IF;
 RETURN v_id;
END $$;

ALTER FUNCTION business.waves_two_step_request_device(p_profile uuid, p_session uuid, p_device text, p_platform text) OWNER TO postgres;

CREATE FUNCTION business.waves_two_step_reset(p_group_id uuid, p_member_id uuid) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
DECLARE v_me business.group_members; v_target business.group_members; v_name text; v_who text; r record;
BEGIN
 v_me := business.waves_two_step_manager_guard(p_group_id);
 SELECT * INTO v_target FROM business.group_members WHERE id = p_member_id AND group_id = p_group_id AND profile_id IS NOT NULL
  AND left_at IS NULL AND removed_at IS NULL AND merged_into_member_id IS NULL;
 IF NOT FOUND OR NOT business.waves_two_step_may_act_for(p_group_id, v_target.profile_id) THEN
  RAISE EXCEPTION 'NOT_ALLOWED' USING ERRCODE = 'insufficient_privilege';
 END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('two_step:' || v_target.profile_id::text, 0));
 DELETE FROM public.two_step_secrets WHERE profile_id = v_target.profile_id;
 DELETE FROM public.two_step_sessions WHERE profile_id = v_target.profile_id;
 UPDATE public.two_step_device_requests SET status = 'declined', decided_at = now(), decided_by = v_me.profile_id
  WHERE profile_id = v_target.profile_id AND status IN ('pending','approved');
 DELETE FROM public.two_step_lockouts WHERE profile_id = v_target.profile_id;
 -- Credentials minted from the old verified session must not outlive the reset.
 UPDATE public.api_tokens SET two_step_verified_at = NULL WHERE profile_id = v_target.profile_id AND two_step_verified_at IS NOT NULL;
 UPDATE public.api_authorization_codes SET two_step_verified_at = NULL WHERE profile_id = v_target.profile_id AND two_step_verified_at IS NOT NULL;
 UPDATE business.company_agent_links SET two_step_verified_at = NULL WHERE profile_id = v_target.profile_id AND two_step_verified_at IS NOT NULL;
 INSERT INTO business.activity_log (group_id, actor_member_id, verb, object_type, object_id, payload)
 VALUES (p_group_id, v_me.id, 'two_step_reset', 'member', v_target.id, '{}'::jsonb);
 SELECT name INTO v_name FROM business.groups WHERE id = p_group_id;
 SELECT display_name INTO v_who FROM public.profiles WHERE id = v_target.profile_id;
 PERFORM business.waves_two_step_notify(v_target.profile_id, 'two_step_reset', 'Your two-step login was reset',
  'An owner or manager of ' || v_name || ' reset it. Open Waves Business on your phone to set it up again.',
  'two_step_reset:' || v_target.profile_id || ':' || extract(epoch FROM now())::bigint);
 FOR r IN SELECT DISTINCT m.profile_id FROM business.group_members m WHERE m.group_id = p_group_id AND m.role::text = 'admin'
   AND m.profile_id IS NOT NULL AND m.left_at IS NULL AND m.removed_at IS NULL AND m.profile_id <> v_target.profile_id LOOP
  PERFORM business.waves_two_step_notify(r.profile_id, 'two_step_reset', coalesce(v_who, 'Someone') || '''s two-step login was reset',
   'In ' || v_name || '.', 'two_step_reset:' || v_target.profile_id || ':' || r.profile_id || ':' || extract(epoch FROM now())::bigint);
 END LOOP;
END $$;

ALTER FUNCTION business.waves_two_step_reset(p_group_id uuid, p_member_id uuid) OWNER TO postgres;

CREATE FUNCTION business.waves_two_step_role(p_group_id uuid) RETURNS business.group_members
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
 SELECT m.* FROM business.group_members m JOIN business.groups g ON g.id = m.group_id
  WHERE m.group_id = p_group_id AND g.type = 'company' AND g.deleted_at IS NULL
    AND m.profile_id = public.waves_current_profile_id() AND m.left_at IS NULL AND m.removed_at IS NULL
    AND m.merged_into_member_id IS NULL AND m.role::text IN ('admin','manager')
  LIMIT 1
$$;

ALTER FUNCTION business.waves_two_step_role(p_group_id uuid) OWNER TO postgres;

CREATE FUNCTION business.waves_two_step_status() RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
DECLARE v_me uuid := public.waves_current_profile_id();
BEGIN
 IF v_me IS NULL THEN RAISE EXCEPTION 'NOT_SIGNED_IN' USING ERRCODE = 'insufficient_privilege'; END IF;
 RETURN jsonb_build_object(
  'sessionVerified', public.waves_two_step_session_ok(),
  'hasPhone', EXISTS (SELECT 1 FROM public.two_step_secrets WHERE profile_id = v_me AND kind = 'phone' AND active),
  'hasAuthenticator', EXISTS (SELECT 1 FROM public.two_step_secrets WHERE profile_id = v_me AND kind = 'authenticator' AND active),
  'pendingDevice', EXISTS (SELECT 1 FROM public.two_step_device_requests WHERE profile_id = v_me
     AND session_id = public.waves_jwt_session_id() AND status = 'pending'),
  'requiring', coalesce((SELECT jsonb_agg(jsonb_build_object('groupId', g.id, 'name', g.name) ORDER BY g.name)
     FROM business.group_members m JOIN business.groups g ON g.id = m.group_id
    WHERE m.profile_id = v_me AND m.left_at IS NULL AND m.removed_at IS NULL AND m.merged_into_member_id IS NULL
      AND g.type = 'company' AND g.require_two_step AND g.deleted_at IS NULL), '[]'::jsonb));
END $$;

ALTER FUNCTION business.waves_two_step_status() OWNER TO postgres;

CREATE FUNCTION business.waves_two_step_trust_phone(p_profile uuid, p_session uuid, p_device text, p_secret_enc text, p_mode text, p_secret_id uuid DEFAULT NULL::uuid, p_step bigint DEFAULT NULL::bigint) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
DECLARE v_req uuid; v_new_phone boolean; r record; v_attempt jsonb;
BEGIN
 IF p_profile IS NULL OR p_session IS NULL OR p_device IS NULL OR p_secret_enc IS NULL
    OR p_mode NOT IN ('first','code','approved') THEN
  RAISE EXCEPTION 'INVALID_DATA' USING ERRCODE = 'check_violation';
 END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('two_step:' || p_profile::text, 0));
 IF p_mode = 'first' AND EXISTS (SELECT 1 FROM public.two_step_secrets WHERE profile_id = p_profile AND active) THEN
  RETURN jsonb_build_object('ok', false, 'reason', 'HAS_FACTOR');
 END IF;
 IF p_mode = 'code' THEN
  v_attempt := public.waves_two_step_attempt(p_profile, p_secret_id, p_step, p_session, 'phone', p_device);
  IF NOT (v_attempt ->> 'ok')::boolean THEN RETURN v_attempt; END IF;
 END IF;
 IF p_mode = 'approved' THEN
  UPDATE public.two_step_device_requests SET status = 'used' WHERE profile_id = p_profile AND session_id = p_session
   AND device_id = p_device AND status = 'approved' AND decided_at > now() - interval '1 day' RETURNING id INTO v_req;
  IF v_req IS NULL THEN RETURN jsonb_build_object('ok', false, 'reason', 'NOT_APPROVED'); END IF;
 END IF;
 v_new_phone := EXISTS (SELECT 1 FROM public.two_step_secrets WHERE profile_id = p_profile AND active);
 DELETE FROM public.two_step_secrets WHERE profile_id = p_profile AND kind = 'phone';
 INSERT INTO public.two_step_secrets(profile_id, kind, device_id, secret_enc, active, activated_at)
 VALUES (p_profile, 'phone', p_device, p_secret_enc, true, now());
 UPDATE public.two_step_device_requests SET status = 'used' WHERE profile_id = p_profile AND device_id = p_device AND status = 'pending';
 INSERT INTO public.two_step_sessions(session_id, profile_id, kind, device_id) VALUES (p_session, p_profile, 'phone', p_device)
 ON CONFLICT (session_id, profile_id) DO UPDATE SET verified_at = now(), kind = 'phone', device_id = EXCLUDED.device_id;
 IF v_new_phone THEN
  -- To the person: every device they have, the old phone included, gets this push.
  PERFORM business.waves_two_step_notify(p_profile, 'two_step_new_phone', 'A new phone now shows your two-step code',
   'If this was not you, ask your company owner to reset your two-step login.', 'two_step_phone:' || p_profile || ':' || p_device);
  FOR r IN SELECT DISTINCT o.profile_id FROM business.group_members me JOIN business.groups g ON g.id = me.group_id
     JOIN business.group_members o ON o.group_id = g.id AND o.role::text = 'admin' AND o.left_at IS NULL AND o.removed_at IS NULL
    WHERE me.profile_id = p_profile AND me.left_at IS NULL AND me.removed_at IS NULL AND g.require_two_step AND g.deleted_at IS NULL
      AND o.profile_id IS NOT NULL AND o.profile_id <> p_profile LOOP
   PERFORM business.waves_two_step_notify(r.profile_id, 'two_step_new_phone', 'A member set up two-step on a new phone',
    coalesce((SELECT display_name FROM public.profiles WHERE id = p_profile), 'Someone') || ' moved their code to a new phone.',
    'two_step_phone:' || p_profile || ':' || p_device || ':' || r.profile_id);
  END LOOP;
 END IF;
 RETURN jsonb_build_object('ok', true);
END $$;

ALTER FUNCTION business.waves_two_step_trust_phone(p_profile uuid, p_session uuid, p_device text, p_secret_enc text, p_mode text, p_secret_id uuid, p_step bigint) OWNER TO postgres;

CREATE FUNCTION business.waves_two_step_write_guard() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
DECLARE v_group uuid; v_old uuid;
BEGIN
 IF pg_trigger_depth() > 1 OR public.waves_current_profile_id() IS NULL THEN RETURN NEW; END IF;
 IF TG_TABLE_NAME = 'groups' THEN v_group := NEW.id; ELSE v_group := (to_jsonb(NEW) ->> 'group_id')::uuid; END IF;
 IF TG_OP = 'UPDATE' THEN
  IF TG_TABLE_NAME <> 'groups' THEN v_old := (to_jsonb(OLD) ->> 'group_id')::uuid; END IF;
  -- Erasing your own account anonymises your member rows; that is leaving, not reading.
  IF TG_TABLE_NAME = 'group_members' AND (to_jsonb(OLD) ->> 'profile_id')::uuid = public.waves_current_profile_id()
     AND to_jsonb(NEW) ->> 'profile_id' IS NULL THEN RETURN NEW; END IF;
 END IF;
 IF (v_group IS NOT NULL AND NOT business.waves_two_step_ok(v_group))
    OR (v_old IS NOT NULL AND v_old IS DISTINCT FROM v_group AND NOT business.waves_two_step_ok(v_old)) THEN
  RAISE EXCEPTION 'TWO_STEP_REQUIRED: verify two-step to keep working in this company' USING ERRCODE = 'insufficient_privilege';
 END IF;
 RETURN NEW;
END $$;

ALTER FUNCTION business.waves_two_step_write_guard() OWNER TO postgres;

CREATE FUNCTION business.waves_withdraw_member_claim(p_claim_id uuid) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
DECLARE
  v_profile uuid := public.waves_current_profile_id();
  v_rows    integer;
BEGIN
  IF v_profile IS NULL THEN
    RAISE EXCEPTION 'NOT_SIGNED_IN';
  END IF;

  UPDATE business.member_claims
     SET status = 'withdrawn', decided_at = now()
   WHERE id = p_claim_id
     AND requester_id = v_profile
     AND status = 'pending';

  GET DIAGNOSTICS v_rows = ROW_COUNT;
  RETURN jsonb_build_object('ok', v_rows = 1);
END
$$;

ALTER FUNCTION business.waves_withdraw_member_claim(p_claim_id uuid) OWNER TO postgres;

ALTER TABLE ONLY business.activity_log
    ADD CONSTRAINT activity_log_pkey PRIMARY KEY (id);

ALTER TABLE ONLY business.agent_writes
    ADD CONSTRAINT agent_writes_pkey PRIMARY KEY (id);

ALTER TABLE ONLY business.company_agent_links
    ADD CONSTRAINT company_agent_links_pkey PRIMARY KEY (id);

ALTER TABLE ONLY business.company_agent_links
    ADD CONSTRAINT company_agent_links_profile_id_client_id_key UNIQUE (profile_id, client_id);

ALTER TABLE ONLY business.company_attendance
    ADD CONSTRAINT company_attendance_group_id_member_id_day_key UNIQUE (group_id, member_id, day);

ALTER TABLE ONLY business.company_attendance
    ADD CONSTRAINT company_attendance_pkey PRIMARY KEY (id);

ALTER TABLE ONLY business.company_client_assignees
    ADD CONSTRAINT company_client_assignees_client_id_member_id_key UNIQUE (client_id, member_id);

ALTER TABLE ONLY business.company_client_assignees
    ADD CONSTRAINT company_client_assignees_pkey PRIMARY KEY (id);

ALTER TABLE ONLY business.company_client_notes
    ADD CONSTRAINT company_client_notes_pkey PRIMARY KEY (id);

ALTER TABLE ONLY business.company_clients
    ADD CONSTRAINT company_clients_id_group_id_key UNIQUE (id, group_id);

ALTER TABLE ONLY business.company_clients
    ADD CONSTRAINT company_clients_pkey PRIMARY KEY (id);

ALTER TABLE ONLY business.company_complaints
    ADD CONSTRAINT company_complaints_pkey PRIMARY KEY (id);

ALTER TABLE ONLY business.company_details
    ADD CONSTRAINT company_details_pkey PRIMARY KEY (group_id);

ALTER TABLE ONLY business.company_details_secure
    ADD CONSTRAINT company_details_secure_pkey PRIMARY KEY (group_id);

ALTER TABLE ONLY business.company_documents
    ADD CONSTRAINT company_documents_group_id_doc_type_number_key UNIQUE (group_id, doc_type, number);

ALTER TABLE ONLY business.company_documents
    ADD CONSTRAINT company_documents_pkey PRIMARY KEY (id);

ALTER TABLE ONLY business.company_entries
    ADD CONSTRAINT company_entries_id_group_unique UNIQUE (id, group_id);

ALTER TABLE ONLY business.company_entries
    ADD CONSTRAINT company_entries_pkey PRIMARY KEY (id);

ALTER TABLE ONLY business.company_entry_attachments
    ADD CONSTRAINT company_entry_attachments_pkey PRIMARY KEY (id);

ALTER TABLE ONLY business.company_entry_attachments
    ADD CONSTRAINT company_entry_attachments_storage_path_key UNIQUE (storage_path);

ALTER TABLE ONLY business.company_events
    ADD CONSTRAINT company_events_pkey PRIMARY KEY (id);

ALTER TABLE ONLY business.company_file_folders
    ADD CONSTRAINT company_file_folders_id_group_id_key UNIQUE (id, group_id);

ALTER TABLE ONLY business.company_file_folders
    ADD CONSTRAINT company_file_folders_pkey PRIMARY KEY (id);

ALTER TABLE ONLY business.company_files
    ADD CONSTRAINT company_files_pkey PRIMARY KEY (id);

ALTER TABLE ONLY business.company_files
    ADD CONSTRAINT company_files_r2_key_key UNIQUE (r2_key);

ALTER TABLE ONLY business.company_holidays
    ADD CONSTRAINT company_holidays_pkey PRIMARY KEY (id);

ALTER TABLE ONLY business.company_image_keys
    ADD CONSTRAINT company_image_keys_pkey PRIMARY KEY (path);

ALTER TABLE ONLY business.company_inquiries
    ADD CONSTRAINT company_inquiries_group_id_number_key UNIQUE (group_id, number);

ALTER TABLE ONLY business.company_inquiries
    ADD CONSTRAINT company_inquiries_id_group_id_key UNIQUE (id, group_id);

ALTER TABLE ONLY business.company_inquiries
    ADD CONSTRAINT company_inquiries_pkey PRIMARY KEY (id);

ALTER TABLE ONLY business.company_leave
    ADD CONSTRAINT company_leave_pkey PRIMARY KEY (id);

ALTER TABLE ONLY business.company_leave_types
    ADD CONSTRAINT company_leave_types_id_group_id_key UNIQUE (id, group_id);

ALTER TABLE ONLY business.company_leave_types
    ADD CONSTRAINT company_leave_types_pkey PRIMARY KEY (id);

ALTER TABLE ONLY business.company_market_links
    ADD CONSTRAINT company_market_links_pkey PRIMARY KEY (group_id);

ALTER TABLE ONLY business.company_member_dates
    ADD CONSTRAINT company_member_dates_group_id_member_id_key UNIQUE (group_id, member_id);

ALTER TABLE ONLY business.company_member_dates
    ADD CONSTRAINT company_member_dates_pkey PRIMARY KEY (id);

ALTER TABLE ONLY business.group_members
    ADD CONSTRAINT company_members_id_group_unique UNIQUE (id, group_id);

ALTER TABLE ONLY business.company_moderation_log
    ADD CONSTRAINT company_moderation_log_pkey PRIMARY KEY (id);

ALTER TABLE ONLY business.company_plans
    ADD CONSTRAINT company_plans_pkey PRIMARY KEY (group_id);

ALTER TABLE ONLY business.company_project_budgets
    ADD CONSTRAINT company_project_budgets_pkey PRIMARY KEY (project_id);

ALTER TABLE ONLY business.company_project_members
    ADD CONSTRAINT company_project_members_pkey PRIMARY KEY (id);

ALTER TABLE ONLY business.company_project_members
    ADD CONSTRAINT company_project_members_project_id_member_id_key UNIQUE (project_id, member_id);

ALTER TABLE ONLY business.company_projects
    ADD CONSTRAINT company_projects_id_group_id_key UNIQUE (id, group_id);

ALTER TABLE ONLY business.company_projects
    ADD CONSTRAINT company_projects_pkey PRIMARY KEY (id);

ALTER TABLE ONLY business.company_slots
    ADD CONSTRAINT company_slots_pkey PRIMARY KEY (store_txn_id);

ALTER TABLE ONLY business.company_ticket_events
    ADD CONSTRAINT company_ticket_events_pkey PRIMARY KEY (id);

ALTER TABLE ONLY business.company_tickets
    ADD CONSTRAINT company_tickets_group_id_number_key UNIQUE (group_id, number);

ALTER TABLE ONLY business.company_tickets
    ADD CONSTRAINT company_tickets_id_group_id_key UNIQUE (id, group_id);

ALTER TABLE ONLY business.company_tickets
    ADD CONSTRAINT company_tickets_pkey PRIMARY KEY (id);

ALTER TABLE ONLY business.company_vendor_details
    ADD CONSTRAINT company_vendor_details_pkey PRIMARY KEY (vendor_id);

ALTER TABLE ONLY business.company_vendor_entries
    ADD CONSTRAINT company_vendor_entries_group_receipt_key UNIQUE (group_id, receipt_no);

ALTER TABLE ONLY business.company_vendor_entries
    ADD CONSTRAINT company_vendor_entries_id_group_key UNIQUE (id, group_id);

ALTER TABLE ONLY business.company_vendor_entries
    ADD CONSTRAINT company_vendor_entries_pkey PRIMARY KEY (id);

ALTER TABLE ONLY business.company_vendor_entry_attachments
    ADD CONSTRAINT company_vendor_entry_attachments_pkey PRIMARY KEY (id);

ALTER TABLE ONLY business.company_vendor_entry_attachments
    ADD CONSTRAINT company_vendor_entry_attachments_storage_path_key UNIQUE (storage_path);

ALTER TABLE ONLY business.company_vendor_order_events
    ADD CONSTRAINT company_vendor_order_events_pkey PRIMARY KEY (id);

ALTER TABLE ONLY business.company_vendor_order_items
    ADD CONSTRAINT company_vendor_order_items_pkey PRIMARY KEY (id);

ALTER TABLE ONLY business.company_vendor_orders
    ADD CONSTRAINT company_vendor_orders_group_id_order_no_key UNIQUE (group_id, order_no);

ALTER TABLE ONLY business.company_vendor_orders
    ADD CONSTRAINT company_vendor_orders_id_group_id_key UNIQUE (id, group_id);

ALTER TABLE ONLY business.company_vendor_orders
    ADD CONSTRAINT company_vendor_orders_pkey PRIMARY KEY (id);

ALTER TABLE ONLY business.company_vendors
    ADD CONSTRAINT company_vendors_id_group_id_key UNIQUE (id, group_id);

ALTER TABLE ONLY business.company_vendors
    ADD CONSTRAINT company_vendors_member_id_key UNIQUE (member_id);

ALTER TABLE ONLY business.company_vendors
    ADD CONSTRAINT company_vendors_pkey PRIMARY KEY (id);

ALTER TABLE ONLY business.company_wage_runs
    ADD CONSTRAINT company_wage_runs_id_group_id_key UNIQUE (id, group_id);

ALTER TABLE ONLY business.company_wage_runs
    ADD CONSTRAINT company_wage_runs_pkey PRIMARY KEY (id);

ALTER TABLE ONLY business.company_wage_splits
    ADD CONSTRAINT company_wage_splits_entry_id_project_id_key UNIQUE (entry_id, project_id);

ALTER TABLE ONLY business.company_wage_splits
    ADD CONSTRAINT company_wage_splits_pkey PRIMARY KEY (id);

ALTER TABLE ONLY business.company_work_task_attachments
    ADD CONSTRAINT company_work_task_attachments_pkey PRIMARY KEY (id);

ALTER TABLE ONLY business.company_work_task_attachments
    ADD CONSTRAINT company_work_task_attachments_storage_path_key UNIQUE (storage_path);

ALTER TABLE ONLY business.company_work_tasks
    ADD CONSTRAINT company_work_tasks_group_seq_key UNIQUE (group_id, seq);

ALTER TABLE ONLY business.company_work_tasks
    ADD CONSTRAINT company_work_tasks_id_group_id_key UNIQUE (id, group_id);

ALTER TABLE ONLY business.company_work_tasks
    ADD CONSTRAINT company_work_tasks_pkey PRIMARY KEY (id);

ALTER TABLE ONLY business.group_members
    ADD CONSTRAINT group_members_pkey PRIMARY KEY (id);

ALTER TABLE ONLY business.groups
    ADD CONSTRAINT groups_pkey PRIMARY KEY (id);

ALTER TABLE ONLY business.invites
    ADD CONSTRAINT invites_pkey PRIMARY KEY (id);

ALTER TABLE ONLY business.member_claims
    ADD CONSTRAINT member_claims_pkey PRIMARY KEY (id);

ALTER TABLE ONLY business.member_link_requests
    ADD CONSTRAINT member_link_requests_pkey PRIMARY KEY (id);

ALTER TABLE ONLY business.notifications
    ADD CONSTRAINT notifications_pkey PRIMARY KEY (id);

ALTER TABLE ONLY business.storage_objects
    ADD CONSTRAINT storage_objects_pkey PRIMARY KEY (logical_bucket, path);

CREATE INDEX activity_log_actor_member_id_idx ON business.activity_log USING btree (actor_member_id);

CREATE INDEX activity_log_group_id_created_at_idx ON business.activity_log USING btree (group_id, created_at);

CREATE INDEX activity_log_group_id_updated_seq_idx ON business.activity_log USING btree (group_id, updated_seq);

CREATE UNIQUE INDEX activity_log_import_batch_uniq ON business.activity_log USING btree (object_id) WHERE ((object_type = 'import_batch'::text) AND (verb = 'imported'::text));

CREATE INDEX agent_writes_group_created_idx ON business.agent_writes USING btree (group_id, created_at DESC);

CREATE INDEX agent_writes_profile_created_idx ON business.agent_writes USING btree (profile_id, created_at DESC);

CREATE INDEX company_agent_links_group_idx ON business.company_agent_links USING btree (group_id);

CREATE INDEX company_attendance_sync_idx ON business.company_attendance USING btree (group_id, updated_seq);

CREATE INDEX company_client_assignees_member_idx ON business.company_client_assignees USING btree (member_id) WHERE (deleted_at IS NULL);

CREATE INDEX company_client_assignees_sync_idx ON business.company_client_assignees USING btree (group_id, updated_seq);

CREATE INDEX company_client_notes_client_idx ON business.company_client_notes USING btree (client_id, created_at);

CREATE INDEX company_client_notes_sync_idx ON business.company_client_notes USING btree (group_id, updated_seq);

CREATE INDEX company_clients_owner_idx ON business.company_clients USING btree (group_id, owner_member_id);

CREATE INDEX company_clients_sync_idx ON business.company_clients USING btree (group_id, updated_seq);

CREATE INDEX company_complaints_group_idx ON business.company_complaints USING btree (group_id, created_at DESC);

CREATE INDEX company_details_secure_sync_idx ON business.company_details_secure USING btree (group_id, updated_seq);

CREATE INDEX company_details_sync_idx ON business.company_details USING btree (group_id, updated_seq);

CREATE INDEX company_documents_client_idx ON business.company_documents USING btree (client_id) WHERE (client_id IS NOT NULL);

CREATE INDEX company_documents_creator_idx ON business.company_documents USING btree (group_id, created_by);

CREATE INDEX company_documents_inquiry_idx ON business.company_documents USING btree (inquiry_id) WHERE (inquiry_id IS NOT NULL);

CREATE INDEX company_documents_sync_idx ON business.company_documents USING btree (group_id, updated_seq);

CREATE INDEX company_entries_funding_idx ON business.company_entries USING btree (group_id, funding_manager_id, updated_seq);

CREATE INDEX company_entries_group_id_member_id_occurred_on_id_idx ON business.company_entries USING btree (group_id, member_id, occurred_on, id);

CREATE INDEX company_entries_group_id_updated_seq_idx ON business.company_entries USING btree (group_id, updated_seq);

CREATE INDEX company_entries_member_id_idx ON business.company_entries USING btree (member_id);

CREATE INDEX company_entries_paid_idx ON business.company_entries USING btree (group_id, created_by, updated_seq) WHERE paid_by_company;

CREATE INDEX company_entries_paid_month_idx ON business.company_entries USING btree (group_id, occurred_on, id) WHERE (paid_by_company AND (deleted_at IS NULL));

CREATE INDEX company_entries_project_idx ON business.company_entries USING btree (group_id, project_id, occurred_on);

CREATE INDEX company_entries_unlinked_period_idx ON business.company_entries USING btree (group_id, member_id, occurred_on) WHERE ((deleted_at IS NULL) AND (reimbursement_id IS NULL));

CREATE INDEX company_entries_wage_run_idx ON business.company_entries USING btree (wage_run_id);

CREATE INDEX company_entry_attachments_entry_deleted_idx ON business.company_entry_attachments USING btree (entry_id, deleted_at);

CREATE INDEX company_entry_attachments_group_seq_idx ON business.company_entry_attachments USING btree (group_id, updated_seq);

CREATE INDEX company_events_sync_idx ON business.company_events USING btree (group_id, updated_seq);

CREATE INDEX company_file_folders_sync_idx ON business.company_file_folders USING btree (group_id, updated_seq);

CREATE INDEX company_files_folder_idx ON business.company_files USING btree (folder_id);

CREATE INDEX company_files_sync_idx ON business.company_files USING btree (group_id, updated_seq);

CREATE INDEX company_holidays_sync_idx ON business.company_holidays USING btree (group_id, updated_seq);

CREATE INDEX company_inquiries_client_idx ON business.company_inquiries USING btree (client_id);

CREATE INDEX company_inquiries_sync_idx ON business.company_inquiries USING btree (group_id, updated_seq);

CREATE INDEX company_leave_member_idx ON business.company_leave USING btree (group_id, member_id, start_day);

CREATE INDEX company_leave_sync_idx ON business.company_leave USING btree (group_id, updated_seq);

CREATE UNIQUE INDEX company_leave_types_name_idx ON business.company_leave_types USING btree (group_id, lower(name)) WHERE (deleted_at IS NULL);

CREATE INDEX company_leave_types_sync_idx ON business.company_leave_types USING btree (group_id, updated_seq);

CREATE INDEX company_member_dates_sync_idx ON business.company_member_dates USING btree (group_id, updated_seq);

CREATE UNIQUE INDEX company_member_employee_id_uniq ON business.group_members USING btree (group_id, lower(employee_id)) WHERE ((employee_id IS NOT NULL) AND (left_at IS NULL) AND (removed_at IS NULL) AND (merged_into_member_id IS NULL));

CREATE INDEX company_members_manager_idx ON business.group_members USING btree (group_id, manager_id);

CREATE INDEX company_moderation_log_group_idx ON business.company_moderation_log USING btree (group_id, created_at DESC);

CREATE UNIQUE INDEX company_plans_pack_txn_key ON business.company_plans USING btree (pack_txn) WHERE (pack_txn IS NOT NULL);

CREATE INDEX company_project_budgets_sync_idx ON business.company_project_budgets USING btree (group_id, updated_seq);

CREATE INDEX company_project_members_member_idx ON business.company_project_members USING btree (member_id, project_id);

CREATE INDEX company_project_members_sync_idx ON business.company_project_members USING btree (group_id, updated_seq);

CREATE INDEX company_projects_sync_idx ON business.company_projects USING btree (group_id, updated_seq);

CREATE INDEX company_slots_group_idx ON business.company_slots USING btree (group_id) WHERE (group_id IS NOT NULL);

CREATE INDEX company_slots_profile_idx ON business.company_slots USING btree (profile_id);

CREATE INDEX company_ticket_events_sync_idx ON business.company_ticket_events USING btree (group_id, updated_seq);

CREATE INDEX company_ticket_events_ticket_idx ON business.company_ticket_events USING btree (ticket_id, created_at);

CREATE INDEX company_tickets_assignee_idx ON business.company_tickets USING btree (group_id, assignee_member_id);

CREATE INDEX company_tickets_client_idx ON business.company_tickets USING btree (client_id) WHERE (client_id IS NOT NULL);

CREATE INDEX company_tickets_sync_idx ON business.company_tickets USING btree (group_id, updated_seq);

CREATE INDEX company_vendor_details_sync_idx ON business.company_vendor_details USING btree (group_id, updated_seq);

CREATE INDEX company_vendor_entries_fund_idx ON business.company_vendor_entries USING btree (funding_manager_id) WHERE (funding_manager_id IS NOT NULL);

CREATE INDEX company_vendor_entries_sync_idx ON business.company_vendor_entries USING btree (group_id, updated_seq);

CREATE INDEX company_vendor_entries_vendor_idx ON business.company_vendor_entries USING btree (vendor_id, occurred_on);

CREATE INDEX company_vendor_entry_attachments_entry_idx ON business.company_vendor_entry_attachments USING btree (entry_id, deleted_at);

CREATE INDEX company_vendor_entry_attachments_group_seq_idx ON business.company_vendor_entry_attachments USING btree (group_id, updated_seq);

CREATE INDEX company_vendor_order_events_order_idx ON business.company_vendor_order_events USING btree (order_id);

CREATE INDEX company_vendor_order_events_sync_idx ON business.company_vendor_order_events USING btree (group_id, updated_seq);

CREATE INDEX company_vendor_order_items_order_idx ON business.company_vendor_order_items USING btree (order_id);

CREATE INDEX company_vendor_order_items_sync_idx ON business.company_vendor_order_items USING btree (group_id, updated_seq);

CREATE INDEX company_vendor_orders_sync_idx ON business.company_vendor_orders USING btree (group_id, updated_seq);

CREATE INDEX company_vendor_orders_vendor_idx ON business.company_vendor_orders USING btree (vendor_id);

CREATE INDEX company_vendors_sync_idx ON business.company_vendors USING btree (group_id, updated_seq);

CREATE INDEX company_wage_runs_sync_idx ON business.company_wage_runs USING btree (group_id, updated_seq);

CREATE INDEX company_wage_splits_project_idx ON business.company_wage_splits USING btree (project_id);

CREATE INDEX company_wage_splits_sync_idx ON business.company_wage_splits USING btree (group_id, updated_seq);

CREATE INDEX company_work_task_attachments_entry_idx ON business.company_work_task_attachments USING btree (entry_id, deleted_at);

CREATE INDEX company_work_task_attachments_group_seq_idx ON business.company_work_task_attachments USING btree (group_id, updated_seq);

CREATE INDEX company_work_tasks_client_idx ON business.company_work_tasks USING btree (client_id) WHERE (client_id IS NOT NULL);

CREATE INDEX company_work_tasks_day_idx ON business.company_work_tasks USING btree (group_id, day, member_id);

CREATE INDEX company_work_tasks_sync_idx ON business.company_work_tasks USING btree (group_id, updated_seq);

CREATE INDEX group_members_group_id_idx ON business.group_members USING btree (group_id);

CREATE UNIQUE INDEX group_members_group_id_profile_id_key ON business.group_members USING btree (group_id, profile_id);

CREATE INDEX group_members_group_id_updated_seq_idx ON business.group_members USING btree (group_id, updated_seq);

CREATE INDEX group_members_import_batch_id_idx ON business.group_members USING btree (import_batch_id) WHERE (import_batch_id IS NOT NULL);

CREATE INDEX group_members_merged_into_member_id_idx ON business.group_members USING btree (merged_into_member_id);

CREATE INDEX group_members_profile_id_idx ON business.group_members USING btree (profile_id);

CREATE INDEX group_members_removed_by_idx ON business.group_members USING btree (removed_by);

CREATE INDEX groups_archived_at_idx ON business.groups USING btree (archived_at);

CREATE INDEX groups_deleted_at_idx ON business.groups USING btree (deleted_at);

CREATE INDEX groups_reminder_window_idx ON business.groups USING btree (start_date, end_date);

CREATE INDEX invites_created_by_idx ON business.invites USING btree (created_by);

CREATE INDEX invites_group_id_idx ON business.invites USING btree (group_id);

CREATE UNIQUE INDEX invites_token_hash_key ON business.invites USING btree (token_hash);

CREATE INDEX member_claims_decided_by_idx ON business.member_claims USING btree (decided_by);

CREATE INDEX member_claims_group_id_status_created_at_idx ON business.member_claims USING btree (group_id, status, created_at);

CREATE INDEX member_claims_member_id_idx ON business.member_claims USING btree (member_id);

CREATE INDEX member_claims_requester_id_created_at_idx ON business.member_claims USING btree (requester_id, created_at);

CREATE INDEX member_link_requests_group_id_status_idx ON business.member_link_requests USING btree (group_id, status);

CREATE INDEX member_link_requests_member_id_status_idx ON business.member_link_requests USING btree (member_id, status);

CREATE INDEX member_link_requests_requested_by_created_at_idx ON business.member_link_requests USING btree (requested_by, created_at);

CREATE INDEX member_link_requests_requested_by_kind_created_at_idx ON business.member_link_requests USING btree (requested_by, kind, created_at);

CREATE INDEX member_link_requests_target_profile_id_status_idx ON business.member_link_requests USING btree (target_profile_id, status);

CREATE UNIQUE INDEX notifications_dedupe_key_key ON business.notifications USING btree (dedupe_key);

CREATE INDEX notifications_group_id_idx ON business.notifications USING btree (group_id);

CREATE INDEX notifications_profile_id_read_at_idx ON business.notifications USING btree (profile_id, read_at);

CREATE INDEX storage_objects_company_idx ON business.storage_objects USING btree (company_group_id);

CREATE INDEX storage_objects_group_id_idx ON business.storage_objects USING btree (group_id);

CREATE INDEX storage_objects_owner_counted_idx ON business.storage_objects USING btree (owner_profile_id, counted);

CREATE TRIGGER a_two_step_copy BEFORE INSERT OR UPDATE ON business.group_members FOR EACH ROW EXECUTE FUNCTION business.waves_member_two_step_copy();

CREATE TRIGGER aa_company_agent_guard BEFORE INSERT OR DELETE OR UPDATE ON business.company_attendance FOR EACH ROW EXECUTE FUNCTION business.waves_company_agent_write_guard();

CREATE TRIGGER aa_company_agent_guard BEFORE INSERT OR DELETE OR UPDATE ON business.company_client_assignees FOR EACH ROW EXECUTE FUNCTION business.waves_company_agent_write_guard();

CREATE TRIGGER aa_company_agent_guard BEFORE INSERT OR DELETE OR UPDATE ON business.company_client_notes FOR EACH ROW EXECUTE FUNCTION business.waves_company_agent_write_guard();

CREATE TRIGGER aa_company_agent_guard BEFORE INSERT OR DELETE OR UPDATE ON business.company_clients FOR EACH ROW EXECUTE FUNCTION business.waves_company_agent_write_guard();

CREATE TRIGGER aa_company_agent_guard BEFORE INSERT OR DELETE OR UPDATE ON business.company_complaints FOR EACH ROW EXECUTE FUNCTION business.waves_company_agent_write_guard();

CREATE TRIGGER aa_company_agent_guard BEFORE INSERT OR DELETE OR UPDATE ON business.company_details FOR EACH ROW EXECUTE FUNCTION business.waves_company_agent_write_guard();

CREATE TRIGGER aa_company_agent_guard BEFORE INSERT OR DELETE OR UPDATE ON business.company_details_secure FOR EACH ROW EXECUTE FUNCTION business.waves_company_agent_write_guard();

CREATE TRIGGER aa_company_agent_guard BEFORE INSERT OR DELETE OR UPDATE ON business.company_documents FOR EACH ROW EXECUTE FUNCTION business.waves_company_agent_write_guard();

CREATE TRIGGER aa_company_agent_guard BEFORE INSERT OR DELETE OR UPDATE ON business.company_entries FOR EACH ROW EXECUTE FUNCTION business.waves_company_agent_write_guard();

CREATE TRIGGER aa_company_agent_guard BEFORE INSERT OR DELETE OR UPDATE ON business.company_entry_attachments FOR EACH ROW EXECUTE FUNCTION business.waves_company_agent_write_guard();

CREATE TRIGGER aa_company_agent_guard BEFORE INSERT OR DELETE OR UPDATE ON business.company_events FOR EACH ROW EXECUTE FUNCTION business.waves_company_agent_write_guard();

CREATE TRIGGER aa_company_agent_guard BEFORE INSERT OR DELETE OR UPDATE ON business.company_file_folders FOR EACH ROW EXECUTE FUNCTION business.waves_company_agent_write_guard();

CREATE TRIGGER aa_company_agent_guard BEFORE INSERT OR DELETE OR UPDATE ON business.company_files FOR EACH ROW EXECUTE FUNCTION business.waves_company_agent_write_guard();

CREATE TRIGGER aa_company_agent_guard BEFORE INSERT OR DELETE OR UPDATE ON business.company_holidays FOR EACH ROW EXECUTE FUNCTION business.waves_company_agent_write_guard();

CREATE TRIGGER aa_company_agent_guard BEFORE INSERT OR DELETE OR UPDATE ON business.company_image_keys FOR EACH ROW EXECUTE FUNCTION business.waves_company_agent_write_guard();

CREATE TRIGGER aa_company_agent_guard BEFORE INSERT OR DELETE OR UPDATE ON business.company_inquiries FOR EACH ROW EXECUTE FUNCTION business.waves_company_agent_write_guard();

CREATE TRIGGER aa_company_agent_guard BEFORE INSERT OR DELETE OR UPDATE ON business.company_leave FOR EACH ROW EXECUTE FUNCTION business.waves_company_agent_write_guard();

CREATE TRIGGER aa_company_agent_guard BEFORE INSERT OR DELETE OR UPDATE ON business.company_leave_types FOR EACH ROW EXECUTE FUNCTION business.waves_company_agent_write_guard();

CREATE TRIGGER aa_company_agent_guard BEFORE INSERT OR DELETE OR UPDATE ON business.company_market_links FOR EACH ROW EXECUTE FUNCTION business.waves_company_agent_write_guard();

CREATE TRIGGER aa_company_agent_guard BEFORE INSERT OR DELETE OR UPDATE ON business.company_member_dates FOR EACH ROW EXECUTE FUNCTION business.waves_company_agent_write_guard();

CREATE TRIGGER aa_company_agent_guard BEFORE INSERT OR DELETE OR UPDATE ON business.company_moderation_log FOR EACH ROW EXECUTE FUNCTION business.waves_company_agent_write_guard();

CREATE TRIGGER aa_company_agent_guard BEFORE INSERT OR DELETE OR UPDATE ON business.company_plans FOR EACH ROW EXECUTE FUNCTION business.waves_company_agent_write_guard();

CREATE TRIGGER aa_company_agent_guard BEFORE INSERT OR DELETE OR UPDATE ON business.company_project_budgets FOR EACH ROW EXECUTE FUNCTION business.waves_company_agent_write_guard();

CREATE TRIGGER aa_company_agent_guard BEFORE INSERT OR DELETE OR UPDATE ON business.company_project_members FOR EACH ROW EXECUTE FUNCTION business.waves_company_agent_write_guard();

CREATE TRIGGER aa_company_agent_guard BEFORE INSERT OR DELETE OR UPDATE ON business.company_projects FOR EACH ROW EXECUTE FUNCTION business.waves_company_agent_write_guard();

CREATE TRIGGER aa_company_agent_guard BEFORE INSERT OR DELETE OR UPDATE ON business.company_slots FOR EACH ROW EXECUTE FUNCTION business.waves_company_agent_write_guard();

CREATE TRIGGER aa_company_agent_guard BEFORE INSERT OR DELETE OR UPDATE ON business.company_ticket_events FOR EACH ROW EXECUTE FUNCTION business.waves_company_agent_write_guard();

CREATE TRIGGER aa_company_agent_guard BEFORE INSERT OR DELETE OR UPDATE ON business.company_tickets FOR EACH ROW EXECUTE FUNCTION business.waves_company_agent_write_guard();

CREATE TRIGGER aa_company_agent_guard BEFORE INSERT OR DELETE OR UPDATE ON business.company_vendor_details FOR EACH ROW EXECUTE FUNCTION business.waves_company_agent_write_guard();

CREATE TRIGGER aa_company_agent_guard BEFORE INSERT OR DELETE OR UPDATE ON business.company_vendor_entries FOR EACH ROW EXECUTE FUNCTION business.waves_company_agent_write_guard();

CREATE TRIGGER aa_company_agent_guard BEFORE INSERT OR DELETE OR UPDATE ON business.company_vendor_entry_attachments FOR EACH ROW EXECUTE FUNCTION business.waves_company_agent_write_guard();

CREATE TRIGGER aa_company_agent_guard BEFORE INSERT OR DELETE OR UPDATE ON business.company_vendor_order_events FOR EACH ROW EXECUTE FUNCTION business.waves_company_agent_write_guard();

CREATE TRIGGER aa_company_agent_guard BEFORE INSERT OR DELETE OR UPDATE ON business.company_vendor_order_items FOR EACH ROW EXECUTE FUNCTION business.waves_company_agent_write_guard();

CREATE TRIGGER aa_company_agent_guard BEFORE INSERT OR DELETE OR UPDATE ON business.company_vendor_orders FOR EACH ROW EXECUTE FUNCTION business.waves_company_agent_write_guard();

CREATE TRIGGER aa_company_agent_guard BEFORE INSERT OR DELETE OR UPDATE ON business.company_vendors FOR EACH ROW EXECUTE FUNCTION business.waves_company_agent_write_guard();

CREATE TRIGGER aa_company_agent_guard BEFORE INSERT OR DELETE OR UPDATE ON business.company_wage_runs FOR EACH ROW EXECUTE FUNCTION business.waves_company_agent_write_guard();

CREATE TRIGGER aa_company_agent_guard BEFORE INSERT OR DELETE OR UPDATE ON business.company_wage_splits FOR EACH ROW EXECUTE FUNCTION business.waves_company_agent_write_guard();

CREATE TRIGGER aa_company_agent_guard BEFORE INSERT OR DELETE OR UPDATE ON business.company_work_task_attachments FOR EACH ROW EXECUTE FUNCTION business.waves_company_agent_write_guard();

CREATE TRIGGER aa_company_agent_guard BEFORE INSERT OR DELETE OR UPDATE ON business.company_work_tasks FOR EACH ROW EXECUTE FUNCTION business.waves_company_agent_write_guard();

CREATE TRIGGER aa_company_agent_guard BEFORE INSERT OR DELETE OR UPDATE ON business.group_members FOR EACH ROW EXECUTE FUNCTION business.waves_company_agent_write_guard();

CREATE TRIGGER aa_company_agent_guard BEFORE INSERT OR DELETE OR UPDATE ON business.groups FOR EACH ROW EXECUTE FUNCTION business.waves_company_agent_group_guard();

CREATE TRIGGER aa_company_agent_guard BEFORE INSERT OR DELETE OR UPDATE ON business.invites FOR EACH ROW EXECUTE FUNCTION business.waves_company_agent_write_guard();

CREATE TRIGGER aa_company_agent_no_review BEFORE INSERT OR UPDATE ON business.company_entries FOR EACH ROW EXECUTE FUNCTION business.waves_company_agent_no_review();

CREATE TRIGGER aa_company_block_guard BEFORE INSERT OR DELETE OR UPDATE ON business.company_attendance FOR EACH ROW EXECUTE FUNCTION business.waves_company_block_guard();

CREATE TRIGGER aa_company_block_guard BEFORE INSERT OR DELETE OR UPDATE ON business.company_client_assignees FOR EACH ROW EXECUTE FUNCTION business.waves_company_block_guard();

CREATE TRIGGER aa_company_block_guard BEFORE INSERT OR DELETE OR UPDATE ON business.company_client_notes FOR EACH ROW EXECUTE FUNCTION business.waves_company_block_guard();

CREATE TRIGGER aa_company_block_guard BEFORE INSERT OR DELETE OR UPDATE ON business.company_clients FOR EACH ROW EXECUTE FUNCTION business.waves_company_block_guard();

CREATE TRIGGER aa_company_block_guard BEFORE INSERT OR DELETE OR UPDATE ON business.company_details FOR EACH ROW EXECUTE FUNCTION business.waves_company_block_guard();

CREATE TRIGGER aa_company_block_guard BEFORE INSERT OR DELETE OR UPDATE ON business.company_details_secure FOR EACH ROW EXECUTE FUNCTION business.waves_company_block_guard();

CREATE TRIGGER aa_company_block_guard BEFORE INSERT OR DELETE OR UPDATE ON business.company_documents FOR EACH ROW EXECUTE FUNCTION business.waves_company_block_guard();

CREATE TRIGGER aa_company_block_guard BEFORE INSERT OR DELETE OR UPDATE ON business.company_entries FOR EACH ROW EXECUTE FUNCTION business.waves_company_block_guard();

CREATE TRIGGER aa_company_block_guard BEFORE INSERT OR DELETE OR UPDATE ON business.company_entry_attachments FOR EACH ROW EXECUTE FUNCTION business.waves_company_block_guard();

CREATE TRIGGER aa_company_block_guard BEFORE INSERT OR DELETE OR UPDATE ON business.company_events FOR EACH ROW EXECUTE FUNCTION business.waves_company_block_guard();

CREATE TRIGGER aa_company_block_guard BEFORE INSERT OR DELETE OR UPDATE ON business.company_file_folders FOR EACH ROW EXECUTE FUNCTION business.waves_company_block_guard();

CREATE TRIGGER aa_company_block_guard BEFORE INSERT OR DELETE OR UPDATE ON business.company_files FOR EACH ROW EXECUTE FUNCTION business.waves_company_block_guard();

CREATE TRIGGER aa_company_block_guard BEFORE INSERT OR DELETE OR UPDATE ON business.company_holidays FOR EACH ROW EXECUTE FUNCTION business.waves_company_block_guard();

CREATE TRIGGER aa_company_block_guard BEFORE INSERT ON business.company_image_keys FOR EACH ROW EXECUTE FUNCTION business.waves_company_block_guard('hard');

CREATE TRIGGER aa_company_block_guard BEFORE INSERT OR DELETE OR UPDATE ON business.company_inquiries FOR EACH ROW EXECUTE FUNCTION business.waves_company_block_guard();

CREATE TRIGGER aa_company_block_guard BEFORE INSERT OR DELETE OR UPDATE ON business.company_leave FOR EACH ROW EXECUTE FUNCTION business.waves_company_block_guard();

CREATE TRIGGER aa_company_block_guard BEFORE INSERT OR DELETE OR UPDATE ON business.company_leave_types FOR EACH ROW EXECUTE FUNCTION business.waves_company_block_guard();

CREATE TRIGGER aa_company_block_guard BEFORE INSERT OR DELETE OR UPDATE ON business.company_member_dates FOR EACH ROW EXECUTE FUNCTION business.waves_company_block_guard();

CREATE TRIGGER aa_company_block_guard BEFORE INSERT OR DELETE OR UPDATE ON business.company_project_budgets FOR EACH ROW EXECUTE FUNCTION business.waves_company_block_guard();

CREATE TRIGGER aa_company_block_guard BEFORE INSERT OR DELETE OR UPDATE ON business.company_project_members FOR EACH ROW EXECUTE FUNCTION business.waves_company_block_guard();

CREATE TRIGGER aa_company_block_guard BEFORE INSERT OR DELETE OR UPDATE ON business.company_projects FOR EACH ROW EXECUTE FUNCTION business.waves_company_block_guard();

CREATE TRIGGER aa_company_block_guard BEFORE INSERT OR DELETE OR UPDATE ON business.company_ticket_events FOR EACH ROW EXECUTE FUNCTION business.waves_company_block_guard();

CREATE TRIGGER aa_company_block_guard BEFORE INSERT OR DELETE OR UPDATE ON business.company_tickets FOR EACH ROW EXECUTE FUNCTION business.waves_company_block_guard();

CREATE TRIGGER aa_company_block_guard BEFORE INSERT OR DELETE OR UPDATE ON business.company_vendor_details FOR EACH ROW EXECUTE FUNCTION business.waves_company_block_guard();

CREATE TRIGGER aa_company_block_guard BEFORE INSERT OR DELETE OR UPDATE ON business.company_vendor_entries FOR EACH ROW EXECUTE FUNCTION business.waves_company_block_guard();

CREATE TRIGGER aa_company_block_guard BEFORE INSERT OR DELETE OR UPDATE ON business.company_vendor_entry_attachments FOR EACH ROW EXECUTE FUNCTION business.waves_company_block_guard();

CREATE TRIGGER aa_company_block_guard BEFORE INSERT OR DELETE OR UPDATE ON business.company_vendor_order_events FOR EACH ROW EXECUTE FUNCTION business.waves_company_block_guard();

CREATE TRIGGER aa_company_block_guard BEFORE INSERT OR DELETE OR UPDATE ON business.company_vendor_order_items FOR EACH ROW EXECUTE FUNCTION business.waves_company_block_guard();

CREATE TRIGGER aa_company_block_guard BEFORE INSERT OR DELETE OR UPDATE ON business.company_vendor_orders FOR EACH ROW EXECUTE FUNCTION business.waves_company_block_guard();

CREATE TRIGGER aa_company_block_guard BEFORE INSERT OR DELETE OR UPDATE ON business.company_vendors FOR EACH ROW EXECUTE FUNCTION business.waves_company_block_guard();

CREATE TRIGGER aa_company_block_guard BEFORE INSERT OR DELETE OR UPDATE ON business.company_wage_runs FOR EACH ROW EXECUTE FUNCTION business.waves_company_block_guard();

CREATE TRIGGER aa_company_block_guard BEFORE INSERT OR DELETE OR UPDATE ON business.company_wage_splits FOR EACH ROW EXECUTE FUNCTION business.waves_company_block_guard();

CREATE TRIGGER aa_company_block_guard BEFORE INSERT OR DELETE OR UPDATE ON business.company_work_task_attachments FOR EACH ROW EXECUTE FUNCTION business.waves_company_block_guard();

CREATE TRIGGER aa_company_block_guard BEFORE INSERT OR DELETE OR UPDATE ON business.company_work_tasks FOR EACH ROW EXECUTE FUNCTION business.waves_company_block_guard();

CREATE TRIGGER aa_company_block_guard BEFORE INSERT OR UPDATE ON business.group_members FOR EACH ROW EXECUTE FUNCTION business.waves_company_block_member_guard();

CREATE TRIGGER aa_company_block_guard BEFORE UPDATE ON business.groups FOR EACH ROW EXECUTE FUNCTION business.waves_company_block_group_guard();

CREATE TRIGGER aa_company_block_guard BEFORE INSERT OR UPDATE ON business.invites FOR EACH ROW EXECUTE FUNCTION business.waves_company_block_guard('hard');

-- Stored files of a business wait for deletion in their own queue: the personal sweeper would look for them under a
-- personal key, and two sweepers must never share one queue.
CREATE TABLE business.storage_orphans (
  logical_bucket text NOT NULL,
  path text NOT NULL,
  enqueued_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (logical_bucket, path)
);
-- What the business sync has already applied (a replay gets the first answer back) and what it refused.
CREATE TABLE business.sync_mutations (
  client_mutation_id uuid PRIMARY KEY,
  profile_id uuid NOT NULL REFERENCES public.profiles(id) ON UPDATE CASCADE ON DELETE CASCADE,
  group_id uuid REFERENCES business.groups(id) ON UPDATE CASCADE ON DELETE CASCADE,
  kind text NOT NULL,
  result jsonb NOT NULL DEFAULT '{}'::jsonb,
  applied_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX sync_mutations_profile_idx ON business.sync_mutations (profile_id, applied_at DESC);
CREATE INDEX sync_mutations_group_id_idx ON business.sync_mutations (group_id);
CREATE TABLE business.sync_refusals (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  profile_id uuid NOT NULL REFERENCES public.profiles(id) ON UPDATE CASCADE ON DELETE CASCADE,
  group_id uuid,
  kind text NOT NULL,
  code text NOT NULL,
  sqlstate text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX sync_refusals_created_idx ON business.sync_refusals (created_at DESC);
CREATE INDEX sync_refusals_profile_idx ON business.sync_refusals (profile_id, created_at DESC);
ALTER TABLE business.storage_orphans ENABLE ROW LEVEL SECURITY;
ALTER TABLE business.sync_mutations ENABLE ROW LEVEL SECURITY;
ALTER TABLE business.sync_refusals ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON business.storage_orphans, business.sync_mutations, business.sync_refusals FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON business.storage_orphans, business.sync_mutations TO service_role;
GRANT SELECT, INSERT, DELETE ON business.sync_refusals TO service_role;

-- The phones that have the Business app. A token names one install of one app, so the personal app's list
-- (public.push_tokens) is never read or written here, and the personal sender never sees this one. Rules, checks and
-- limits are the personal ones; the rows go with the account.
CREATE TABLE business.push_tokens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_id uuid NOT NULL REFERENCES public.profiles(id) ON UPDATE CASCADE ON DELETE CASCADE,
  expo_push_token text NOT NULL,
  platform public."DevicePlatform" NOT NULL,
  device_name text,
  last_seen_at timestamp(6) with time zone NOT NULL DEFAULT CURRENT_TIMESTAMP,
  revoked_at timestamp(6) with time zone,
  created_at timestamp(6) with time zone NOT NULL DEFAULT CURRENT_TIMESTAMP,
  install_secret_hash text,
  last_ticket_id text,
  last_ticket_at timestamptz,
  receipt_lease_until timestamptz,
  invalidated_at timestamptz
);
CREATE UNIQUE INDEX push_tokens_expo_push_token_key ON business.push_tokens (expo_push_token);
CREATE INDEX push_tokens_pending_receipt_idx ON business.push_tokens (last_ticket_at) WHERE last_ticket_id IS NOT NULL;
CREATE INDEX push_tokens_profile_id_idx ON business.push_tokens (profile_id);
ALTER TABLE business.push_tokens ENABLE ROW LEVEL SECURITY;
CREATE POLICY push_tokens_own ON business.push_tokens TO authenticated
  USING (profile_id = public.waves_current_profile_id())
  WITH CHECK (profile_id = public.waves_current_profile_id());
REVOKE ALL ON business.push_tokens FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON business.push_tokens TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON business.push_tokens TO service_role;

CREATE FUNCTION business.waves_register_push_token(p_token text, p_platform text, p_device_name text DEFAULT NULL::text, p_install_secret text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'business', 'public', 'pg_temp'
AS $$
DECLARE
  v_profile uuid := public.waves_current_profile_id();
  v_hash    text;
  v_written int;
BEGIN
  IF v_profile IS NULL THEN
    RAISE EXCEPTION 'NOT_SIGNED_IN: a push token needs somebody to belong to'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  -- Only an Expo token is ever sent anywhere; anything else is not one.
  IF p_token IS NULL OR p_token !~ '^Expo(nent)?PushToken\[.+\]$' THEN
    RAISE EXCEPTION 'INVALID_TOKEN: not an Expo push token'
      USING ERRCODE = 'check_violation';
  END IF;
  IF p_platform NOT IN ('ios', 'android') THEN
    RAISE EXCEPTION 'INVALID_PLATFORM: %', p_platform
      USING ERRCODE = 'check_violation';
  END IF;

  -- Too short to be the app's secret is no secret at all.
  IF p_install_secret IS NOT NULL AND length(p_install_secret) >= 32 THEN
    v_hash := encode(sha256(convert_to(p_install_secret, 'UTF8')), 'hex');
  END IF;

  INSERT INTO business.push_tokens
    (profile_id, expo_push_token, platform, device_name, last_seen_at, revoked_at,
     install_secret_hash)
  VALUES
    (v_profile, p_token, p_platform::public."DevicePlatform", left(p_device_name, 120), now(), NULL,
     v_hash)
  ON CONFLICT (expo_push_token) DO UPDATE
    SET profile_id          = EXCLUDED.profile_id,
        platform            = EXCLUDED.platform,
        device_name         = EXCLUDED.device_name,
        last_seen_at        = now(),
        -- A token that comes back is the device returning, whoever it was
        -- revoked by.
        revoked_at          = NULL,
        install_secret_hash = COALESCE(EXCLUDED.install_secret_hash,
                                       push_tokens.install_secret_hash)
    -- The row is already the caller's; or it predates the secret and this
    -- binds it; or the caller holds the same install. Anything else is a
    -- takeover without the device, and writes nothing.
    WHERE push_tokens.profile_id = EXCLUDED.profile_id
       OR push_tokens.install_secret_hash IS NULL
       OR push_tokens.install_secret_hash = EXCLUDED.install_secret_hash;

  GET DIAGNOSTICS v_written = ROW_COUNT;
  IF v_written = 0 THEN
    RAISE EXCEPTION 'DEVICE_MISMATCH: that push token belongs to another install'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
END
$$;

CREATE FUNCTION business.waves_record_push_tickets(p_tickets jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'business', 'public', 'pg_temp'
AS $$
BEGIN
  UPDATE business.push_tokens t
     SET last_ticket_id = r.ticket_id,
         last_ticket_at = now(),
         receipt_lease_until = NULL
    FROM jsonb_to_recordset(COALESCE(p_tickets, '[]'::jsonb)) AS r(token text, ticket_id text)
   WHERE t.expo_push_token = r.token
     AND r.ticket_id IS NOT NULL;
END
$$;

CREATE FUNCTION business.waves_clear_push_receipts(p_ticket_ids text[])
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'business', 'public', 'pg_temp'
AS $$
BEGIN
  UPDATE business.push_tokens
     SET last_ticket_id = NULL,
         last_ticket_at = NULL,
         receipt_lease_until = NULL
   WHERE last_ticket_id = ANY(COALESCE(p_ticket_ids, '{}'::text[]));
END
$$;

CREATE FUNCTION business.waves_claim_push_receipts(p_limit integer DEFAULT 1000)
 RETURNS TABLE(token text, ticket_id text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'business', 'public', 'pg_temp'
AS $$
BEGIN
  UPDATE business.push_tokens p
     SET last_ticket_id = NULL,
         last_ticket_at = NULL,
         receipt_lease_until = NULL
   WHERE p.last_ticket_id IS NOT NULL
     AND (p.revoked_at IS NOT NULL OR p.last_ticket_at <= now() - interval '24 hours');

  RETURN QUERY
  WITH due AS (
    SELECT p.id
      FROM business.push_tokens p
     WHERE p.last_ticket_id IS NOT NULL
       AND p.revoked_at IS NULL
       AND p.last_ticket_at < now() - interval '15 minutes'
       AND p.last_ticket_at > now() - interval '24 hours'
       AND (p.receipt_lease_until IS NULL OR p.receipt_lease_until < now())
     ORDER BY p.last_ticket_at
     LIMIT GREATEST(p_limit, 0)
       FOR UPDATE SKIP LOCKED
  ), leased AS (
    UPDATE business.push_tokens t
       SET receipt_lease_until = now() + interval '5 minutes'
      FROM due
     WHERE t.id = due.id
    RETURNING t.expo_push_token, t.last_ticket_id
  )
  SELECT l.expo_push_token, l.last_ticket_id FROM leased l;
END
$$;

REVOKE ALL ON FUNCTION business.waves_register_push_token(text, text, text, text),
  business.waves_record_push_tickets(jsonb), business.waves_claim_push_receipts(integer),
  business.waves_clear_push_receipts(text[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION business.waves_register_push_token(text, text, text, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION business.waves_record_push_tickets(jsonb), business.waves_claim_push_receipts(integer),
  business.waves_clear_push_receipts(text[]) TO service_role;

-- One person's mute on one business: no push about it. Kept apart from the personal mutes so that muting a business
-- writes nothing personal, including the counter on public.profiles that orders the personal ones.
CREATE TABLE business.group_mutes (
  id uuid PRIMARY KEY,
  owner_user_id uuid NOT NULL REFERENCES public.profiles(id) ON UPDATE CASCADE ON DELETE CASCADE,
  group_id uuid NOT NULL,
  updated_seq bigint NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz
);
CREATE UNIQUE INDEX group_mutes_owner_group_idx ON business.group_mutes (owner_user_id, group_id) WHERE deleted_at IS NULL;
CREATE INDEX group_mutes_owner_user_id_updated_seq_idx ON business.group_mutes (owner_user_id, updated_seq);
ALTER TABLE business.group_mutes ENABLE ROW LEVEL SECURITY;
CREATE POLICY group_mutes_own ON business.group_mutes TO authenticated
  USING (owner_user_id = public.waves_current_profile_id())
  WITH CHECK (owner_user_id = public.waves_current_profile_id());
REVOKE ALL ON business.group_mutes FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON business.group_mutes TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON business.group_mutes TO service_role;

-- The next number in the owner's own list. The lock makes two writers take turns until commit, so a phone that has
-- pulled up to one number can never miss a smaller one that commits later. Rows are cleared, not deleted, so the
-- highest number never goes back.
CREATE FUNCTION business.waves_stamp_group_mute_seq() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended('business.group_mutes:' || NEW.owner_user_id, 0));
  SELECT COALESCE(max(m.updated_seq), 0) + 1 INTO NEW.updated_seq
    FROM business.group_mutes m WHERE m.owner_user_id = NEW.owner_user_id;
  RETURN NEW;
END
$$;
REVOKE ALL ON FUNCTION business.waves_stamp_group_mute_seq() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION business.waves_stamp_group_mute_seq() TO service_role;
CREATE TRIGGER group_mutes_stamp_seq BEFORE INSERT OR UPDATE ON business.group_mutes FOR EACH ROW EXECUTE FUNCTION business.waves_stamp_group_mute_seq();

CREATE FUNCTION business.waves_storage_enqueue_orphan() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
BEGIN
  INSERT INTO business.storage_orphans (logical_bucket, path)
  VALUES (OLD.logical_bucket, OLD.path)
  ON CONFLICT (logical_bucket, path) DO NOTHING;
  RETURN OLD;
END
$$;

-- Keep deletions queued beyond the 60 second upload lifetime (including late uploads).
CREATE TRIGGER company_orphan_delay BEFORE INSERT OR UPDATE ON business.storage_orphans FOR EACH ROW EXECUTE FUNCTION business.waves_company_orphan_delay();

CREATE FUNCTION business.waves_storage_orphans(p_limit integer DEFAULT 100) RETURNS TABLE(logical_bucket text, path text)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
  SELECT logical_bucket, path FROM business.storage_orphans WHERE enqueued_at<=now()
   ORDER BY enqueued_at LIMIT greatest(1,least(coalesce(p_limit,100),1000));
$$;

CREATE FUNCTION business.waves_storage_orphan_clear(p_logical_bucket text, p_path text) RETURNS void
    LANGUAGE sql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
  DELETE FROM business.storage_orphans WHERE logical_bucket = p_logical_bucket AND path = p_path;
$$;

-- Same as the personal trigger, but it wakes the sender that reads business.notifications.
CREATE FUNCTION business.waves_notify_fanout_trigger() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
DECLARE
  v_key text;
  v_url text;
BEGIN
  -- Never let a delivery hiccup roll back the write that created the notification: the cron still reaches it.
  BEGIN
    SELECT decrypted_secret INTO v_key FROM vault.decrypted_secrets WHERE name = 'service_role_key';
    SELECT decrypted_secret INTO v_url FROM vault.decrypted_secrets WHERE name = 'functions_base_url';
    -- Plain HTTP would send the server key in clear text, so it counts as not configured.
    IF v_key IS NOT NULL AND v_url IS NOT NULL AND v_url LIKE 'https://%' THEN
      PERFORM net.http_post(
        url     := rtrim(v_url, '/') || '/business-notify-fanout',
        headers := jsonb_build_object('apikey', v_key, 'Authorization', 'Bearer ' || v_key, 'Content-Type', 'application/json'),
        body    := '{}'::jsonb
      );
    END IF;
  EXCEPTION WHEN OTHERS THEN
    NULL;
  END;
  RETURN NULL;
END
$$;
REVOKE ALL ON FUNCTION business.waves_storage_enqueue_orphan(),
  business.waves_storage_orphans(integer), business.waves_storage_orphan_clear(text, text),
  business.waves_notify_fanout_trigger() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION business.waves_storage_enqueue_orphan(),
  business.waves_storage_orphans(integer), business.waves_storage_orphan_clear(text, text),
  business.waves_notify_fanout_trigger() TO service_role;

CREATE TRIGGER activity_log_append_only BEFORE DELETE OR UPDATE ON business.activity_log FOR EACH ROW EXECUTE FUNCTION public.waves_activity_log_guard();

CREATE TRIGGER activity_log_stamp_seq BEFORE INSERT OR UPDATE ON business.activity_log FOR EACH ROW EXECUTE FUNCTION business.waves_stamp_seq();

CREATE TRIGGER company_agent_money_guard BEFORE INSERT OR UPDATE ON business.company_documents FOR EACH ROW EXECUTE FUNCTION business.waves_company_agent_money_guard();

CREATE TRIGGER company_agent_money_guard BEFORE INSERT OR UPDATE ON business.company_entries FOR EACH ROW EXECUTE FUNCTION business.waves_company_agent_money_guard();

CREATE TRIGGER company_attendance_stamp BEFORE INSERT OR UPDATE ON business.company_attendance FOR EACH ROW EXECUTE FUNCTION business.waves_stamp_seq();

CREATE TRIGGER company_client_assignees_stamp BEFORE INSERT OR UPDATE ON business.company_client_assignees FOR EACH ROW EXECUTE FUNCTION business.waves_stamp_seq();

CREATE TRIGGER company_client_notes_stamp BEFORE INSERT OR UPDATE ON business.company_client_notes FOR EACH ROW EXECUTE FUNCTION business.waves_stamp_seq();

CREATE TRIGGER company_clients_owner_assignee AFTER INSERT OR UPDATE OF owner_member_id ON business.company_clients FOR EACH ROW EXECUTE FUNCTION business.waves_company_client_owner_assignee();

CREATE TRIGGER company_clients_stamp BEFORE INSERT OR UPDATE ON business.company_clients FOR EACH ROW EXECUTE FUNCTION business.waves_stamp_seq();

CREATE TRIGGER company_currency_guard BEFORE UPDATE ON business.groups FOR EACH ROW EXECUTE FUNCTION business.waves_company_currency_guard();

CREATE TRIGGER company_default_distance_unit BEFORE INSERT ON business.groups FOR EACH ROW EXECUTE FUNCTION business.waves_company_default_distance_unit();

CREATE TRIGGER company_departments_guard BEFORE INSERT OR UPDATE ON business.groups FOR EACH ROW EXECUTE FUNCTION business.waves_company_departments_guard();

CREATE TRIGGER company_details_secure_stamp BEFORE INSERT OR UPDATE ON business.company_details_secure FOR EACH ROW EXECUTE FUNCTION business.waves_stamp_seq();

CREATE TRIGGER company_details_stamp BEFORE INSERT OR UPDATE ON business.company_details FOR EACH ROW EXECUTE FUNCTION business.waves_stamp_seq();

CREATE TRIGGER company_documents_stamp BEFORE INSERT OR UPDATE ON business.company_documents FOR EACH ROW EXECUTE FUNCTION business.waves_stamp_seq();

CREATE TRIGGER company_employment_guard BEFORE UPDATE ON business.group_members FOR EACH ROW EXECUTE FUNCTION business.waves_company_employment_guard();

CREATE TRIGGER company_entries_stamp_seq BEFORE INSERT OR UPDATE ON business.company_entries FOR EACH ROW EXECUTE FUNCTION business.waves_stamp_seq();

CREATE TRIGGER company_entry_attachments_stamp BEFORE INSERT OR UPDATE ON business.company_entry_attachments FOR EACH ROW EXECUTE FUNCTION business.waves_stamp_seq();

CREATE TRIGGER company_entry_image_cleanup AFTER DELETE OR UPDATE OF deleted_at ON business.company_entries FOR EACH ROW EXECUTE FUNCTION business.waves_company_entry_image_cleanup();

CREATE TRIGGER company_entry_scope_guard BEFORE INSERT OR UPDATE ON business.company_entries FOR EACH ROW EXECUTE FUNCTION business.waves_company_entry_scope_guard();

CREATE TRIGGER company_events_stamp BEFORE INSERT OR UPDATE ON business.company_events FOR EACH ROW EXECUTE FUNCTION business.waves_stamp_seq();

CREATE TRIGGER company_file_folders_stamp BEFORE INSERT OR UPDATE ON business.company_file_folders FOR EACH ROW EXECUTE FUNCTION business.waves_stamp_seq();

CREATE TRIGGER company_files_stamp BEFORE INSERT OR UPDATE ON business.company_files FOR EACH ROW EXECUTE FUNCTION business.waves_stamp_seq();

CREATE TRIGGER company_group_lifecycle AFTER INSERT OR UPDATE OF deleted_at ON business.groups FOR EACH ROW EXECUTE FUNCTION business.waves_company_group_lifecycle();

CREATE TRIGGER company_holidays_stamp BEFORE INSERT OR UPDATE ON business.company_holidays FOR EACH ROW EXECUTE FUNCTION business.waves_stamp_seq();

CREATE TRIGGER company_inquiries_stamp BEFORE INSERT OR UPDATE ON business.company_inquiries FOR EACH ROW EXECUTE FUNCTION business.waves_stamp_seq();

CREATE TRIGGER company_leave_stamp BEFORE INSERT OR UPDATE ON business.company_leave FOR EACH ROW EXECUTE FUNCTION business.waves_stamp_seq();

CREATE TRIGGER company_leave_types_stamp BEFORE INSERT OR UPDATE ON business.company_leave_types FOR EACH ROW EXECUTE FUNCTION business.waves_stamp_seq();

CREATE TRIGGER company_lifecycle_guard BEFORE UPDATE ON business.group_members FOR EACH ROW EXECUTE FUNCTION business.waves_company_lifecycle_guard();

CREATE TRIGGER company_member_dates_stamp BEFORE INSERT OR UPDATE ON business.company_member_dates FOR EACH ROW EXECUTE FUNCTION business.waves_stamp_seq();

CREATE TRIGGER company_membership_insert_guard BEFORE INSERT ON business.group_members FOR EACH ROW EXECUTE FUNCTION business.waves_company_membership_insert_guard();

CREATE TRIGGER company_moderation_log_no_change BEFORE DELETE OR UPDATE ON business.company_moderation_log FOR EACH ROW EXECUTE FUNCTION business.waves_company_log_append_only();

CREATE TRIGGER company_moderation_log_no_truncate BEFORE TRUNCATE ON business.company_moderation_log FOR EACH STATEMENT EXECUTE FUNCTION business.waves_company_log_append_only();

CREATE TRIGGER company_no_fold BEFORE UPDATE ON business.group_members FOR EACH ROW EXECUTE FUNCTION business.waves_company_no_fold();

CREATE TRIGGER company_no_vendor_entries BEFORE INSERT ON business.company_entries FOR EACH ROW EXECUTE FUNCTION business.waves_company_no_vendor_entries();

CREATE TRIGGER company_paid_guard BEFORE UPDATE ON business.company_entries FOR EACH ROW EXECUTE FUNCTION business.waves_company_paid_guard();

CREATE TRIGGER company_pay_columns_guard BEFORE INSERT OR UPDATE ON business.group_members FOR EACH ROW EXECUTE FUNCTION business.waves_company_pay_columns_guard();

CREATE TRIGGER company_phase3_member_guard BEFORE INSERT OR UPDATE ON business.group_members FOR EACH ROW EXECUTE FUNCTION business.waves_company_phase3_settings_guard();

CREATE TRIGGER company_phase3_photo_guard BEFORE INSERT OR DELETE OR UPDATE ON business.company_entry_attachments FOR EACH ROW EXECUTE FUNCTION business.waves_company_phase3_photo_guard();

CREATE TRIGGER company_phase3_settings_guard BEFORE INSERT OR UPDATE ON business.groups FOR EACH ROW EXECUTE FUNCTION business.waves_company_phase3_settings_guard();

CREATE TRIGGER company_phase4_entry_guard BEFORE INSERT OR DELETE OR UPDATE ON business.company_entries FOR EACH ROW EXECUTE FUNCTION business.waves_company_phase4_entry_guard();

CREATE TRIGGER company_phase4_member_guard BEFORE INSERT OR UPDATE ON business.group_members FOR EACH ROW EXECUTE FUNCTION business.waves_company_phase4_member_guard();

CREATE TRIGGER company_phase4_photo_guard BEFORE INSERT OR DELETE OR UPDATE ON business.company_entry_attachments FOR EACH ROW EXECUTE FUNCTION business.waves_company_phase4_photo_guard();

CREATE TRIGGER company_project_budgets_stamp BEFORE INSERT OR UPDATE ON business.company_project_budgets FOR EACH ROW EXECUTE FUNCTION business.waves_stamp_seq();

CREATE TRIGGER company_project_members_stamp BEFORE INSERT OR UPDATE ON business.company_project_members FOR EACH ROW EXECUTE FUNCTION business.waves_stamp_seq();

CREATE TRIGGER company_projects_stamp BEFORE INSERT OR UPDATE ON business.company_projects FOR EACH ROW EXECUTE FUNCTION business.waves_stamp_seq();

CREATE TRIGGER company_review_guard BEFORE INSERT OR UPDATE ON business.company_entries FOR EACH ROW EXECUTE FUNCTION business.waves_company_review_guard();

CREATE TRIGGER company_slot_guard BEFORE INSERT OR UPDATE OF type, deleted_at ON business.groups FOR EACH ROW EXECUTE FUNCTION business.waves_company_slot_guard();

CREATE TRIGGER company_tags_guard BEFORE INSERT OR UPDATE ON business.groups FOR EACH ROW EXECUTE FUNCTION business.waves_company_tags_guard();

CREATE TRIGGER company_task_id_guard BEFORE INSERT ON business.company_work_tasks FOR EACH ROW EXECUTE FUNCTION business.waves_company_task_id_guard();

CREATE TRIGGER company_task_image_cleanup AFTER UPDATE OF deleted_at ON business.company_work_tasks FOR EACH ROW EXECUTE FUNCTION business.waves_company_task_image_cleanup();

CREATE TRIGGER company_task_photo_restamp_assignee AFTER UPDATE OF member_id ON business.company_work_tasks FOR EACH ROW WHEN ((old.member_id IS DISTINCT FROM new.member_id)) EXECUTE FUNCTION business.waves_company_task_photo_restamp();

CREATE TRIGGER company_task_photo_restamp_manager AFTER UPDATE OF manager_id ON business.group_members FOR EACH ROW WHEN ((old.manager_id IS DISTINCT FROM new.manager_id)) EXECUTE FUNCTION business.waves_company_task_photo_restamp();

CREATE TRIGGER company_ticket_events_stamp BEFORE INSERT OR UPDATE ON business.company_ticket_events FOR EACH ROW EXECUTE FUNCTION business.waves_stamp_seq();

CREATE TRIGGER company_ticket_restamp AFTER UPDATE OF manager_id ON business.group_members FOR EACH ROW WHEN ((old.manager_id IS DISTINCT FROM new.manager_id)) EXECUTE FUNCTION business.waves_company_ticket_restamp();

CREATE TRIGGER company_tickets_stamp BEFORE INSERT OR UPDATE ON business.company_tickets FOR EACH ROW EXECUTE FUNCTION business.waves_stamp_seq();

CREATE TRIGGER company_type_guard BEFORE UPDATE ON business.groups FOR EACH ROW EXECUTE FUNCTION business.waves_company_type_guard();

CREATE TRIGGER company_vendor_details_stamp BEFORE INSERT OR UPDATE ON business.company_vendor_details FOR EACH ROW EXECUTE FUNCTION business.waves_stamp_seq();

CREATE TRIGGER company_vendor_entries_a_receipt BEFORE INSERT OR UPDATE ON business.company_vendor_entries FOR EACH ROW EXECUTE FUNCTION business.waves_company_vendor_receipt_no();

CREATE TRIGGER company_vendor_entries_stamp BEFORE INSERT OR UPDATE ON business.company_vendor_entries FOR EACH ROW EXECUTE FUNCTION business.waves_stamp_seq();

CREATE TRIGGER company_vendor_entry_attachments_stamp BEFORE INSERT OR UPDATE ON business.company_vendor_entry_attachments FOR EACH ROW EXECUTE FUNCTION business.waves_stamp_seq();

CREATE TRIGGER company_vendor_entry_bounds BEFORE INSERT ON business.company_vendor_entries FOR EACH ROW EXECUTE FUNCTION business.waves_company_vendor_entry_bounds_guard();

CREATE TRIGGER company_vendor_entry_id_guard BEFORE INSERT ON business.company_vendor_entries FOR EACH ROW EXECUTE FUNCTION business.waves_company_vendor_entry_id_guard();

CREATE TRIGGER company_vendor_entry_image_cleanup AFTER UPDATE OF deleted_at ON business.company_vendor_entries FOR EACH ROW EXECUTE FUNCTION business.waves_company_vendor_entry_image_cleanup();

CREATE TRIGGER company_vendor_login_erased AFTER UPDATE OF profile_id ON business.group_members FOR EACH ROW WHEN (((old.profile_id IS NOT NULL) AND (new.profile_id IS NULL))) EXECUTE FUNCTION business.waves_company_vendor_login_erased();

CREATE TRIGGER company_vendor_login_left AFTER UPDATE OF left_at, removed_at ON business.group_members FOR EACH ROW WHEN (((old.left_at IS NULL) AND (old.removed_at IS NULL) AND ((new.left_at IS NOT NULL) OR (new.removed_at IS NOT NULL)))) EXECUTE FUNCTION business.waves_company_vendor_login_left();

CREATE TRIGGER company_vendor_order_events_stamp BEFORE INSERT OR UPDATE ON business.company_vendor_order_events FOR EACH ROW EXECUTE FUNCTION business.waves_stamp_seq();

CREATE TRIGGER company_vendor_order_items_stamp BEFORE INSERT OR UPDATE ON business.company_vendor_order_items FOR EACH ROW EXECUTE FUNCTION business.waves_stamp_seq();

CREATE TRIGGER company_vendor_orders_a_no BEFORE INSERT OR UPDATE ON business.company_vendor_orders FOR EACH ROW EXECUTE FUNCTION business.waves_company_vendor_order_no();

CREATE TRIGGER company_vendor_orders_stamp BEFORE INSERT OR UPDATE ON business.company_vendor_orders FOR EACH ROW EXECUTE FUNCTION business.waves_stamp_seq();

CREATE TRIGGER company_vendors_categories_sync BEFORE INSERT OR UPDATE ON business.company_vendors FOR EACH ROW EXECUTE FUNCTION business.waves_company_vendor_categories_sync();

CREATE TRIGGER company_vendors_stamp BEFORE INSERT OR UPDATE ON business.company_vendors FOR EACH ROW EXECUTE FUNCTION business.waves_stamp_seq();

CREATE TRIGGER company_wage_runs_stamp BEFORE INSERT OR UPDATE ON business.company_wage_runs FOR EACH ROW EXECUTE FUNCTION business.waves_stamp_seq();

CREATE TRIGGER company_wage_splits_stamp BEFORE INSERT OR UPDATE ON business.company_wage_splits FOR EACH ROW EXECUTE FUNCTION business.waves_stamp_seq();

CREATE TRIGGER company_work_task_attachments_stamp BEFORE INSERT OR UPDATE ON business.company_work_task_attachments FOR EACH ROW EXECUTE FUNCTION business.waves_stamp_seq();

CREATE TRIGGER company_work_tasks_helpers_clean BEFORE INSERT OR UPDATE ON business.company_work_tasks FOR EACH ROW EXECUTE FUNCTION business.waves_company_task_helpers_clean();

CREATE TRIGGER company_work_tasks_seq BEFORE INSERT OR UPDATE ON business.company_work_tasks FOR EACH ROW EXECUTE FUNCTION business.waves_company_task_seq();

CREATE TRIGGER company_work_tasks_stamp BEFORE INSERT OR UPDATE ON business.company_work_tasks FOR EACH ROW EXECUTE FUNCTION business.waves_stamp_seq();

CREATE TRIGGER company_zz_phase3_entry_guard BEFORE INSERT OR DELETE OR UPDATE ON business.company_entries FOR EACH ROW EXECUTE FUNCTION business.waves_company_phase3_entry_guard();

CREATE TRIGGER group_members_company_owner_erase_guard BEFORE UPDATE OF profile_id ON business.group_members FOR EACH ROW WHEN (((old.profile_id IS NOT NULL) AND (new.profile_id IS NULL) AND ((old.role)::text = 'admin'::text) AND (old.left_at IS NULL) AND (old.removed_at IS NULL))) EXECUTE FUNCTION business.waves_company_owner_erase_guard();

CREATE TRIGGER group_members_guard_columns BEFORE UPDATE ON business.group_members FOR EACH ROW EXECUTE FUNCTION business.waves_guard_membership_columns();

CREATE TRIGGER group_members_guard_department BEFORE INSERT OR UPDATE ON business.group_members FOR EACH ROW EXECUTE FUNCTION public.waves_guard_member_department();

CREATE TRIGGER group_members_guard_employee_id BEFORE UPDATE ON business.group_members FOR EACH ROW EXECUTE FUNCTION public.waves_guard_employee_id();

CREATE TRIGGER group_members_guard_employee_id_ins BEFORE INSERT ON business.group_members FOR EACH ROW EXECUTE FUNCTION public.waves_guard_employee_id_ins();

CREATE TRIGGER group_members_guard_employment_type BEFORE INSERT OR UPDATE ON business.group_members FOR EACH ROW EXECUTE FUNCTION business.waves_guard_member_employment_type();

CREATE TRIGGER group_members_guard_insert BEFORE INSERT ON business.group_members FOR EACH ROW EXECUTE FUNCTION public.waves_guard_membership_insert();

CREATE TRIGGER group_members_join_needs_account BEFORE INSERT OR UPDATE OF profile_id, joined_via ON business.group_members FOR EACH ROW EXECUTE FUNCTION public.waves_guard_join_needs_account();

CREATE TRIGGER group_members_log_changes AFTER INSERT OR UPDATE ON business.group_members FOR EACH ROW EXECUTE FUNCTION business.waves_log_member_changes();

CREATE TRIGGER group_members_promote_on_admin_exit AFTER UPDATE OF left_at, profile_id ON business.group_members FOR EACH ROW WHEN (((old.role = 'admin'::public."MemberRole") AND (old.profile_id IS NOT NULL) AND (((old.left_at IS NULL) AND (new.left_at IS NOT NULL)) OR (new.profile_id IS NULL)))) EXECUTE FUNCTION business.waves_promote_on_last_admin_exit();

CREATE TRIGGER group_members_restamp_attendance_work AFTER UPDATE OF manager_id ON business.group_members FOR EACH ROW WHEN ((old.manager_id IS DISTINCT FROM new.manager_id)) EXECUTE FUNCTION business.waves_company_restamp_on_assign();

CREATE TRIGGER group_members_restamp_calendar AFTER UPDATE OF manager_id ON business.group_members FOR EACH ROW WHEN ((old.manager_id IS DISTINCT FROM new.manager_id)) EXECUTE FUNCTION business.waves_company_calendar_restamp_on_assign();

CREATE TRIGGER group_members_stamp_seq BEFORE INSERT OR UPDATE ON business.group_members FOR EACH ROW EXECUTE FUNCTION business.waves_stamp_seq();

CREATE TRIGGER groups_guard_columns BEFORE UPDATE ON business.groups FOR EACH ROW EXECUTE FUNCTION business.waves_guard_group_columns();

CREATE TRIGGER groups_log_changes AFTER UPDATE ON business.groups FOR EACH ROW EXECUTE FUNCTION business.waves_log_group_changes();

CREATE TRIGGER groups_seed_leave_types AFTER INSERT OR UPDATE OF type ON business.groups FOR EACH ROW WHEN (((new.type)::text = 'company'::text)) EXECUTE FUNCTION business.waves_company_leave_types_seed_trg();

CREATE TRIGGER groups_stamp_seq BEFORE UPDATE ON business.groups FOR EACH ROW EXECUTE FUNCTION public.waves_stamp_group_seq();

CREATE TRIGGER invites_guard_insert BEFORE INSERT ON business.invites FOR EACH ROW EXECUTE FUNCTION business.waves_guard_invite_insert();

CREATE TRIGGER invites_vendor_guard BEFORE INSERT OR UPDATE ON business.invites FOR EACH ROW EXECUTE FUNCTION public.waves_invite_vendor_guard();

CREATE TRIGGER storage_objects_enqueue_orphan BEFORE DELETE ON business.storage_objects FOR EACH ROW EXECUTE FUNCTION business.waves_storage_enqueue_orphan();

CREATE TRIGGER two_step_fanout AFTER UPDATE OF require_two_step ON business.groups FOR EACH ROW WHEN ((new.require_two_step IS DISTINCT FROM old.require_two_step)) EXECUTE FUNCTION business.waves_group_two_step_fanout();

CREATE TRIGGER waves_audit_agent_group_create AFTER INSERT ON business.groups FOR EACH ROW EXECUTE FUNCTION business.waves_audit_agent_group_create();

CREATE TRIGGER waves_audit_agent_invite_create AFTER INSERT ON business.invites FOR EACH ROW EXECUTE FUNCTION business.waves_audit_agent_invite_create();

CREATE TRIGGER waves_audit_agent_member_add AFTER INSERT ON business.group_members FOR EACH ROW WHEN ((new.profile_id IS NULL)) EXECUTE FUNCTION business.waves_audit_agent_member_add();

CREATE TRIGGER waves_company_logo_admin_only BEFORE UPDATE OF photo_path ON business.groups FOR EACH ROW WHEN ((old.photo_path IS DISTINCT FROM new.photo_path)) EXECUTE FUNCTION business.waves_company_logo_admin_only();

CREATE TRIGGER waves_guard_demo_invites BEFORE INSERT ON business.invites FOR EACH ROW EXECUTE FUNCTION business.waves_guard_demo_invites();

CREATE TRIGGER waves_guard_demo_members BEFORE INSERT OR UPDATE OF profile_id ON business.group_members FOR EACH ROW EXECUTE FUNCTION business.waves_guard_demo_members();

CREATE TRIGGER waves_notify_fanout_on_insert AFTER INSERT ON business.notifications FOR EACH STATEMENT EXECUTE FUNCTION business.waves_notify_fanout_trigger();

CREATE TRIGGER zz_agent_protected_guard BEFORE INSERT OR DELETE OR UPDATE OR TRUNCATE ON business.agent_writes FOR EACH STATEMENT EXECUTE FUNCTION public.waves_agent_protected_guard();

CREATE TRIGGER zz_agent_read_only_guard BEFORE INSERT OR DELETE OR UPDATE OR TRUNCATE ON business.activity_log FOR EACH STATEMENT EXECUTE FUNCTION public.waves_agent_read_only_guard();

CREATE TRIGGER zz_agent_read_only_guard BEFORE INSERT OR DELETE OR UPDATE OR TRUNCATE ON business.company_agent_links FOR EACH STATEMENT EXECUTE FUNCTION public.waves_agent_read_only_guard();

CREATE TRIGGER zz_agent_read_only_guard BEFORE INSERT OR DELETE OR UPDATE OR TRUNCATE ON business.company_attendance FOR EACH STATEMENT EXECUTE FUNCTION public.waves_agent_read_only_guard();

CREATE TRIGGER zz_agent_read_only_guard BEFORE INSERT OR DELETE OR UPDATE OR TRUNCATE ON business.company_client_assignees FOR EACH STATEMENT EXECUTE FUNCTION public.waves_agent_read_only_guard();

CREATE TRIGGER zz_agent_read_only_guard BEFORE INSERT OR DELETE OR UPDATE OR TRUNCATE ON business.company_client_notes FOR EACH STATEMENT EXECUTE FUNCTION public.waves_agent_read_only_guard();

CREATE TRIGGER zz_agent_read_only_guard BEFORE INSERT OR DELETE OR UPDATE OR TRUNCATE ON business.company_clients FOR EACH STATEMENT EXECUTE FUNCTION public.waves_agent_read_only_guard();

CREATE TRIGGER zz_agent_read_only_guard BEFORE INSERT OR DELETE OR UPDATE OR TRUNCATE ON business.company_complaints FOR EACH STATEMENT EXECUTE FUNCTION public.waves_agent_read_only_guard();

CREATE TRIGGER zz_agent_read_only_guard BEFORE INSERT OR DELETE OR UPDATE OR TRUNCATE ON business.company_details FOR EACH STATEMENT EXECUTE FUNCTION public.waves_agent_read_only_guard();

CREATE TRIGGER zz_agent_read_only_guard BEFORE INSERT OR DELETE OR UPDATE OR TRUNCATE ON business.company_details_secure FOR EACH STATEMENT EXECUTE FUNCTION public.waves_agent_read_only_guard();

CREATE TRIGGER zz_agent_read_only_guard BEFORE INSERT OR DELETE OR UPDATE OR TRUNCATE ON business.company_documents FOR EACH STATEMENT EXECUTE FUNCTION public.waves_agent_read_only_guard();

CREATE TRIGGER zz_agent_read_only_guard BEFORE INSERT OR DELETE OR UPDATE OR TRUNCATE ON business.company_entries FOR EACH STATEMENT EXECUTE FUNCTION public.waves_agent_read_only_guard();

CREATE TRIGGER zz_agent_read_only_guard BEFORE INSERT OR DELETE OR UPDATE OR TRUNCATE ON business.company_entry_attachments FOR EACH STATEMENT EXECUTE FUNCTION public.waves_agent_read_only_guard();

CREATE TRIGGER zz_agent_read_only_guard BEFORE INSERT OR DELETE OR UPDATE OR TRUNCATE ON business.company_events FOR EACH STATEMENT EXECUTE FUNCTION public.waves_agent_read_only_guard();

CREATE TRIGGER zz_agent_read_only_guard BEFORE INSERT OR DELETE OR UPDATE OR TRUNCATE ON business.company_file_folders FOR EACH STATEMENT EXECUTE FUNCTION public.waves_agent_read_only_guard();

CREATE TRIGGER zz_agent_read_only_guard BEFORE INSERT OR DELETE OR UPDATE OR TRUNCATE ON business.company_files FOR EACH STATEMENT EXECUTE FUNCTION public.waves_agent_read_only_guard();

CREATE TRIGGER zz_agent_read_only_guard BEFORE INSERT OR DELETE OR UPDATE OR TRUNCATE ON business.company_holidays FOR EACH STATEMENT EXECUTE FUNCTION public.waves_agent_read_only_guard();

CREATE TRIGGER zz_agent_read_only_guard BEFORE INSERT OR DELETE OR UPDATE OR TRUNCATE ON business.company_image_keys FOR EACH STATEMENT EXECUTE FUNCTION public.waves_agent_read_only_guard();

CREATE TRIGGER zz_agent_read_only_guard BEFORE INSERT OR DELETE OR UPDATE OR TRUNCATE ON business.company_inquiries FOR EACH STATEMENT EXECUTE FUNCTION public.waves_agent_read_only_guard();

CREATE TRIGGER zz_agent_read_only_guard BEFORE INSERT OR DELETE OR UPDATE OR TRUNCATE ON business.company_leave FOR EACH STATEMENT EXECUTE FUNCTION public.waves_agent_read_only_guard();

CREATE TRIGGER zz_agent_read_only_guard BEFORE INSERT OR DELETE OR UPDATE OR TRUNCATE ON business.company_leave_types FOR EACH STATEMENT EXECUTE FUNCTION public.waves_agent_read_only_guard();

CREATE TRIGGER zz_agent_read_only_guard BEFORE INSERT OR DELETE OR UPDATE OR TRUNCATE ON business.company_market_links FOR EACH STATEMENT EXECUTE FUNCTION public.waves_agent_read_only_guard();

CREATE TRIGGER zz_agent_read_only_guard BEFORE INSERT OR DELETE OR UPDATE OR TRUNCATE ON business.company_member_dates FOR EACH STATEMENT EXECUTE FUNCTION public.waves_agent_read_only_guard();

CREATE TRIGGER zz_agent_read_only_guard BEFORE INSERT OR DELETE OR UPDATE OR TRUNCATE ON business.company_moderation_log FOR EACH STATEMENT EXECUTE FUNCTION public.waves_agent_read_only_guard();

CREATE TRIGGER zz_agent_read_only_guard BEFORE INSERT OR DELETE OR UPDATE OR TRUNCATE ON business.company_plans FOR EACH STATEMENT EXECUTE FUNCTION public.waves_agent_read_only_guard();

CREATE TRIGGER zz_agent_read_only_guard BEFORE INSERT OR DELETE OR UPDATE OR TRUNCATE ON business.company_project_budgets FOR EACH STATEMENT EXECUTE FUNCTION public.waves_agent_read_only_guard();

CREATE TRIGGER zz_agent_read_only_guard BEFORE INSERT OR DELETE OR UPDATE OR TRUNCATE ON business.company_project_members FOR EACH STATEMENT EXECUTE FUNCTION public.waves_agent_read_only_guard();

CREATE TRIGGER zz_agent_read_only_guard BEFORE INSERT OR DELETE OR UPDATE OR TRUNCATE ON business.company_projects FOR EACH STATEMENT EXECUTE FUNCTION public.waves_agent_read_only_guard();

CREATE TRIGGER zz_agent_read_only_guard BEFORE INSERT OR DELETE OR UPDATE OR TRUNCATE ON business.company_slots FOR EACH STATEMENT EXECUTE FUNCTION public.waves_agent_read_only_guard();

CREATE TRIGGER zz_agent_read_only_guard BEFORE INSERT OR DELETE OR UPDATE OR TRUNCATE ON business.company_ticket_events FOR EACH STATEMENT EXECUTE FUNCTION public.waves_agent_read_only_guard();

CREATE TRIGGER zz_agent_read_only_guard BEFORE INSERT OR DELETE OR UPDATE OR TRUNCATE ON business.company_tickets FOR EACH STATEMENT EXECUTE FUNCTION public.waves_agent_read_only_guard();

CREATE TRIGGER zz_agent_read_only_guard BEFORE INSERT OR DELETE OR UPDATE OR TRUNCATE ON business.company_vendor_details FOR EACH STATEMENT EXECUTE FUNCTION public.waves_agent_read_only_guard();

CREATE TRIGGER zz_agent_read_only_guard BEFORE INSERT OR DELETE OR UPDATE OR TRUNCATE ON business.company_vendor_entries FOR EACH STATEMENT EXECUTE FUNCTION public.waves_agent_read_only_guard();

CREATE TRIGGER zz_agent_read_only_guard BEFORE INSERT OR DELETE OR UPDATE OR TRUNCATE ON business.company_vendor_entry_attachments FOR EACH STATEMENT EXECUTE FUNCTION public.waves_agent_read_only_guard();

CREATE TRIGGER zz_agent_read_only_guard BEFORE INSERT OR DELETE OR UPDATE OR TRUNCATE ON business.company_vendor_order_events FOR EACH STATEMENT EXECUTE FUNCTION public.waves_agent_read_only_guard();

CREATE TRIGGER zz_agent_read_only_guard BEFORE INSERT OR DELETE OR UPDATE OR TRUNCATE ON business.company_vendor_order_items FOR EACH STATEMENT EXECUTE FUNCTION public.waves_agent_read_only_guard();

CREATE TRIGGER zz_agent_read_only_guard BEFORE INSERT OR DELETE OR UPDATE OR TRUNCATE ON business.company_vendor_orders FOR EACH STATEMENT EXECUTE FUNCTION public.waves_agent_read_only_guard();

CREATE TRIGGER zz_agent_read_only_guard BEFORE INSERT OR DELETE OR UPDATE OR TRUNCATE ON business.company_vendors FOR EACH STATEMENT EXECUTE FUNCTION public.waves_agent_read_only_guard();

CREATE TRIGGER zz_agent_read_only_guard BEFORE INSERT OR DELETE OR UPDATE OR TRUNCATE ON business.company_wage_runs FOR EACH STATEMENT EXECUTE FUNCTION public.waves_agent_read_only_guard();

CREATE TRIGGER zz_agent_read_only_guard BEFORE INSERT OR DELETE OR UPDATE OR TRUNCATE ON business.company_wage_splits FOR EACH STATEMENT EXECUTE FUNCTION public.waves_agent_read_only_guard();

CREATE TRIGGER zz_agent_read_only_guard BEFORE INSERT OR DELETE OR UPDATE OR TRUNCATE ON business.company_work_task_attachments FOR EACH STATEMENT EXECUTE FUNCTION public.waves_agent_read_only_guard();

CREATE TRIGGER zz_agent_read_only_guard BEFORE INSERT OR DELETE OR UPDATE OR TRUNCATE ON business.company_work_tasks FOR EACH STATEMENT EXECUTE FUNCTION public.waves_agent_read_only_guard();

CREATE TRIGGER zz_agent_read_only_guard BEFORE INSERT OR DELETE OR UPDATE OR TRUNCATE ON business.group_members FOR EACH STATEMENT EXECUTE FUNCTION public.waves_agent_read_only_guard();

CREATE TRIGGER zz_agent_read_only_guard BEFORE INSERT OR DELETE OR UPDATE OR TRUNCATE ON business.group_mutes FOR EACH STATEMENT EXECUTE FUNCTION public.waves_agent_read_only_guard();

CREATE TRIGGER zz_agent_read_only_guard BEFORE INSERT OR DELETE OR UPDATE OR TRUNCATE ON business.groups FOR EACH STATEMENT EXECUTE FUNCTION public.waves_agent_read_only_guard();

CREATE TRIGGER zz_agent_read_only_guard BEFORE INSERT OR DELETE OR UPDATE OR TRUNCATE ON business.push_tokens FOR EACH STATEMENT EXECUTE FUNCTION public.waves_agent_read_only_guard();

CREATE TRIGGER zz_agent_read_only_guard BEFORE INSERT OR DELETE OR UPDATE OR TRUNCATE ON business.invites FOR EACH STATEMENT EXECUTE FUNCTION public.waves_agent_read_only_guard();

CREATE TRIGGER zz_agent_read_only_guard BEFORE INSERT OR DELETE OR UPDATE OR TRUNCATE ON business.member_claims FOR EACH STATEMENT EXECUTE FUNCTION public.waves_agent_read_only_guard();

CREATE TRIGGER zz_agent_read_only_guard BEFORE INSERT OR DELETE OR UPDATE OR TRUNCATE ON business.member_link_requests FOR EACH STATEMENT EXECUTE FUNCTION public.waves_agent_read_only_guard();

CREATE TRIGGER zz_agent_read_only_guard BEFORE INSERT OR DELETE OR UPDATE OR TRUNCATE ON business.notifications FOR EACH STATEMENT EXECUTE FUNCTION public.waves_agent_read_only_guard();

CREATE TRIGGER zz_agent_read_only_guard BEFORE INSERT OR DELETE OR UPDATE OR TRUNCATE ON business.storage_objects FOR EACH STATEMENT EXECUTE FUNCTION public.waves_agent_read_only_guard();

CREATE TRIGGER zz_company_documents_notify_upd AFTER UPDATE ON business.company_documents FOR EACH ROW WHEN (((new.deleted_at IS NULL) AND (old.status IS DISTINCT FROM new.status) AND (((new.doc_type = 'estimate'::text) AND (new.status = ANY (ARRAY['accepted'::text, 'declined'::text]))) OR ((new.doc_type = 'bill'::text) AND (new.status = 'paid'::text))))) EXECUTE FUNCTION business.waves_company_notify_trigger();

CREATE TRIGGER zz_company_entries_notify_ins AFTER INSERT ON business.company_entries FOR EACH ROW WHEN ((new.deleted_at IS NULL)) EXECUTE FUNCTION business.waves_company_notify_trigger();

CREATE TRIGGER zz_company_entries_notify_upd AFTER UPDATE ON business.company_entries FOR EACH ROW WHEN (((new.deleted_at IS NULL) AND (old.status IS DISTINCT FROM new.status))) EXECUTE FUNCTION business.waves_company_notify_trigger();

CREATE TRIGGER zz_company_events_notify_ins AFTER INSERT ON business.company_events FOR EACH ROW WHEN (((new.deleted_at IS NULL) AND (cardinality(new.people) > 0))) EXECUTE FUNCTION business.waves_company_notify_trigger();

CREATE TRIGGER zz_company_events_notify_upd AFTER UPDATE ON business.company_events FOR EACH ROW WHEN (((new.deleted_at IS NULL) AND (cardinality(new.people) > 0) AND ((old.title IS DISTINCT FROM new.title) OR (old.day IS DISTINCT FROM new.day) OR (old.at_time IS DISTINCT FROM new.at_time) OR (old.people IS DISTINCT FROM new.people)))) EXECUTE FUNCTION business.waves_company_notify_trigger();

CREATE TRIGGER zz_company_leave_notify_ins AFTER INSERT ON business.company_leave FOR EACH ROW WHEN ((new.deleted_at IS NULL)) EXECUTE FUNCTION business.waves_company_notify_trigger();

CREATE TRIGGER zz_company_leave_notify_upd AFTER UPDATE ON business.company_leave FOR EACH ROW WHEN (((new.deleted_at IS NULL) AND (old.status = 'pending'::text) AND (new.status = ANY (ARRAY['approved'::text, 'rejected'::text])))) EXECUTE FUNCTION business.waves_company_notify_trigger();

CREATE TRIGGER zz_company_tickets_notify_ins AFTER INSERT ON business.company_tickets FOR EACH ROW WHEN ((new.deleted_at IS NULL)) EXECUTE FUNCTION business.waves_company_notify_trigger();

CREATE TRIGGER zz_company_tickets_notify_upd AFTER UPDATE ON business.company_tickets FOR EACH ROW WHEN (((new.deleted_at IS NULL) AND ((old.assignee_member_id IS DISTINCT FROM new.assignee_member_id) OR (old.status IS DISTINCT FROM new.status)))) EXECUTE FUNCTION business.waves_company_notify_trigger();

CREATE TRIGGER zz_company_vendor_entries_notify_ins AFTER INSERT ON business.company_vendor_entries FOR EACH ROW WHEN (((new.deleted_at IS NULL) AND (((new.kind = ANY (ARRAY['advance'::text, 'payment'::text])) AND (new.status = 'approved'::text)) OR ((new.kind = 'bill'::text) AND (new.status = 'pending'::text))))) EXECUTE FUNCTION business.waves_company_notify_trigger();

CREATE TRIGGER zz_company_vendor_entries_notify_upd AFTER UPDATE ON business.company_vendor_entries FOR EACH ROW WHEN ((((new.deleted_at IS NULL) AND ((old.status IS DISTINCT FROM new.status) OR (old.received_at IS DISTINCT FROM new.received_at) OR (old.disputed_at IS DISTINCT FROM new.disputed_at) OR (old.replied_at IS DISTINCT FROM new.replied_at) OR (old.last_reminded_at IS DISTINCT FROM new.last_reminded_at))) OR ((new.deleted_at IS NOT NULL) AND (old.deleted_at IS NULL) AND (new.kind <> 'bill'::text)))) EXECUTE FUNCTION business.waves_company_notify_trigger();

CREATE TRIGGER zz_company_vendor_orders_notify_ins AFTER INSERT ON business.company_vendor_orders FOR EACH ROW WHEN (((new.deleted_at IS NULL) AND (new.status = 'sent'::text))) EXECUTE FUNCTION business.waves_company_notify_trigger();

CREATE TRIGGER zz_company_vendor_orders_notify_upd AFTER UPDATE ON business.company_vendor_orders FOR EACH ROW WHEN (((new.deleted_at IS NULL) AND (old.status IS DISTINCT FROM new.status) AND (new.status = ANY (ARRAY['accepted'::text, 'rejected'::text, 'delivered'::text])))) EXECUTE FUNCTION business.waves_company_notify_trigger();

CREATE TRIGGER zz_company_work_tasks_notify_ins AFTER INSERT ON business.company_work_tasks FOR EACH ROW WHEN ((new.deleted_at IS NULL)) EXECUTE FUNCTION business.waves_company_notify_trigger();

CREATE TRIGGER zz_company_work_tasks_notify_upd AFTER UPDATE ON business.company_work_tasks FOR EACH ROW WHEN (((new.deleted_at IS NULL) AND ((old.status IS DISTINCT FROM new.status) OR (old.member_id IS DISTINCT FROM new.member_id) OR (old.helper_ids IS DISTINCT FROM new.helper_ids)))) EXECUTE FUNCTION business.waves_company_notify_trigger();

CREATE TRIGGER zz_group_members_guard_joined_via BEFORE INSERT OR UPDATE ON business.group_members FOR EACH ROW EXECUTE FUNCTION public.waves_guard_joined_via();

CREATE TRIGGER zz_two_step_write_guard BEFORE INSERT OR UPDATE ON business.activity_log FOR EACH ROW EXECUTE FUNCTION business.waves_two_step_write_guard();

CREATE TRIGGER zz_two_step_write_guard BEFORE INSERT OR UPDATE ON business.company_agent_links FOR EACH ROW EXECUTE FUNCTION business.waves_two_step_write_guard();

CREATE TRIGGER zz_two_step_write_guard BEFORE INSERT OR UPDATE ON business.company_attendance FOR EACH ROW EXECUTE FUNCTION business.waves_two_step_write_guard();

CREATE TRIGGER zz_two_step_write_guard BEFORE INSERT OR UPDATE ON business.company_client_assignees FOR EACH ROW EXECUTE FUNCTION business.waves_two_step_write_guard();

CREATE TRIGGER zz_two_step_write_guard BEFORE INSERT OR UPDATE ON business.company_client_notes FOR EACH ROW EXECUTE FUNCTION business.waves_two_step_write_guard();

CREATE TRIGGER zz_two_step_write_guard BEFORE INSERT OR UPDATE ON business.company_clients FOR EACH ROW EXECUTE FUNCTION business.waves_two_step_write_guard();

CREATE TRIGGER zz_two_step_write_guard BEFORE INSERT OR UPDATE ON business.company_complaints FOR EACH ROW EXECUTE FUNCTION business.waves_two_step_write_guard();

CREATE TRIGGER zz_two_step_write_guard BEFORE INSERT OR UPDATE ON business.company_details FOR EACH ROW EXECUTE FUNCTION business.waves_two_step_write_guard();

CREATE TRIGGER zz_two_step_write_guard BEFORE INSERT OR UPDATE ON business.company_details_secure FOR EACH ROW EXECUTE FUNCTION business.waves_two_step_write_guard();

CREATE TRIGGER zz_two_step_write_guard BEFORE INSERT OR UPDATE ON business.company_documents FOR EACH ROW EXECUTE FUNCTION business.waves_two_step_write_guard();

CREATE TRIGGER zz_two_step_write_guard BEFORE INSERT OR UPDATE ON business.company_entries FOR EACH ROW EXECUTE FUNCTION business.waves_two_step_write_guard();

CREATE TRIGGER zz_two_step_write_guard BEFORE INSERT OR UPDATE ON business.company_entry_attachments FOR EACH ROW EXECUTE FUNCTION business.waves_two_step_write_guard();

CREATE TRIGGER zz_two_step_write_guard BEFORE INSERT OR UPDATE ON business.company_events FOR EACH ROW EXECUTE FUNCTION business.waves_two_step_write_guard();

CREATE TRIGGER zz_two_step_write_guard BEFORE INSERT OR UPDATE ON business.company_file_folders FOR EACH ROW EXECUTE FUNCTION business.waves_two_step_write_guard();

CREATE TRIGGER zz_two_step_write_guard BEFORE INSERT OR UPDATE ON business.company_files FOR EACH ROW EXECUTE FUNCTION business.waves_two_step_write_guard();

CREATE TRIGGER zz_two_step_write_guard BEFORE INSERT OR UPDATE ON business.company_holidays FOR EACH ROW EXECUTE FUNCTION business.waves_two_step_write_guard();

CREATE TRIGGER zz_two_step_write_guard BEFORE INSERT OR UPDATE ON business.company_image_keys FOR EACH ROW EXECUTE FUNCTION business.waves_two_step_write_guard();

CREATE TRIGGER zz_two_step_write_guard BEFORE INSERT OR UPDATE ON business.company_inquiries FOR EACH ROW EXECUTE FUNCTION business.waves_two_step_write_guard();

CREATE TRIGGER zz_two_step_write_guard BEFORE INSERT OR UPDATE ON business.company_leave FOR EACH ROW EXECUTE FUNCTION business.waves_two_step_write_guard();

CREATE TRIGGER zz_two_step_write_guard BEFORE INSERT OR UPDATE ON business.company_member_dates FOR EACH ROW EXECUTE FUNCTION business.waves_two_step_write_guard();

CREATE TRIGGER zz_two_step_write_guard BEFORE INSERT OR UPDATE ON business.company_moderation_log FOR EACH ROW EXECUTE FUNCTION business.waves_two_step_write_guard();

CREATE TRIGGER zz_two_step_write_guard BEFORE INSERT OR UPDATE ON business.company_plans FOR EACH ROW EXECUTE FUNCTION business.waves_two_step_write_guard();

CREATE TRIGGER zz_two_step_write_guard BEFORE INSERT OR UPDATE ON business.company_project_budgets FOR EACH ROW EXECUTE FUNCTION business.waves_two_step_write_guard();

CREATE TRIGGER zz_two_step_write_guard BEFORE INSERT OR UPDATE ON business.company_project_members FOR EACH ROW EXECUTE FUNCTION business.waves_two_step_write_guard();

CREATE TRIGGER zz_two_step_write_guard BEFORE INSERT OR UPDATE ON business.company_projects FOR EACH ROW EXECUTE FUNCTION business.waves_two_step_write_guard();

CREATE TRIGGER zz_two_step_write_guard BEFORE INSERT OR UPDATE ON business.company_slots FOR EACH ROW EXECUTE FUNCTION business.waves_two_step_write_guard();

CREATE TRIGGER zz_two_step_write_guard BEFORE INSERT OR UPDATE ON business.company_ticket_events FOR EACH ROW EXECUTE FUNCTION business.waves_two_step_write_guard();

CREATE TRIGGER zz_two_step_write_guard BEFORE INSERT OR UPDATE ON business.company_tickets FOR EACH ROW EXECUTE FUNCTION business.waves_two_step_write_guard();

CREATE TRIGGER zz_two_step_write_guard BEFORE INSERT OR UPDATE ON business.company_vendor_details FOR EACH ROW EXECUTE FUNCTION business.waves_two_step_write_guard();

CREATE TRIGGER zz_two_step_write_guard BEFORE INSERT OR UPDATE ON business.company_vendor_entries FOR EACH ROW EXECUTE FUNCTION business.waves_two_step_write_guard();

CREATE TRIGGER zz_two_step_write_guard BEFORE INSERT OR UPDATE ON business.company_vendor_entry_attachments FOR EACH ROW EXECUTE FUNCTION business.waves_two_step_write_guard();

CREATE TRIGGER zz_two_step_write_guard BEFORE INSERT OR UPDATE ON business.company_vendor_order_events FOR EACH ROW EXECUTE FUNCTION business.waves_two_step_write_guard();

CREATE TRIGGER zz_two_step_write_guard BEFORE INSERT OR UPDATE ON business.company_vendor_order_items FOR EACH ROW EXECUTE FUNCTION business.waves_two_step_write_guard();

CREATE TRIGGER zz_two_step_write_guard BEFORE INSERT OR UPDATE ON business.company_vendor_orders FOR EACH ROW EXECUTE FUNCTION business.waves_two_step_write_guard();

CREATE TRIGGER zz_two_step_write_guard BEFORE INSERT OR UPDATE ON business.company_vendors FOR EACH ROW EXECUTE FUNCTION business.waves_two_step_write_guard();

CREATE TRIGGER zz_two_step_write_guard BEFORE INSERT OR UPDATE ON business.company_wage_runs FOR EACH ROW EXECUTE FUNCTION business.waves_two_step_write_guard();

CREATE TRIGGER zz_two_step_write_guard BEFORE INSERT OR UPDATE ON business.company_wage_splits FOR EACH ROW EXECUTE FUNCTION business.waves_two_step_write_guard();

CREATE TRIGGER zz_two_step_write_guard BEFORE INSERT OR UPDATE ON business.company_work_task_attachments FOR EACH ROW EXECUTE FUNCTION business.waves_two_step_write_guard();

CREATE TRIGGER zz_two_step_write_guard BEFORE INSERT OR UPDATE ON business.company_work_tasks FOR EACH ROW EXECUTE FUNCTION business.waves_two_step_write_guard();

CREATE TRIGGER zz_two_step_write_guard BEFORE INSERT OR UPDATE ON business.group_members FOR EACH ROW EXECUTE FUNCTION business.waves_two_step_write_guard();

CREATE TRIGGER zz_two_step_write_guard BEFORE INSERT OR UPDATE ON business.groups FOR EACH ROW EXECUTE FUNCTION business.waves_two_step_write_guard();

CREATE TRIGGER zz_two_step_write_guard BEFORE INSERT OR UPDATE ON business.invites FOR EACH ROW EXECUTE FUNCTION business.waves_two_step_write_guard();

CREATE TRIGGER zz_two_step_write_guard BEFORE INSERT OR UPDATE ON business.member_claims FOR EACH ROW EXECUTE FUNCTION business.waves_two_step_write_guard();

CREATE TRIGGER zz_two_step_write_guard BEFORE INSERT OR UPDATE ON business.member_link_requests FOR EACH ROW EXECUTE FUNCTION business.waves_two_step_write_guard();

CREATE TRIGGER zz_two_step_write_guard BEFORE INSERT OR UPDATE ON business.storage_objects FOR EACH ROW EXECUTE FUNCTION business.waves_two_step_write_guard();

CREATE TRIGGER zzz_company_group_details_owner_only BEFORE UPDATE ON business.groups FOR EACH ROW EXECUTE FUNCTION business.waves_company_group_details_owner_only();

ALTER TABLE ONLY business.activity_log
    ADD CONSTRAINT activity_log_actor_member_id_fkey FOREIGN KEY (actor_member_id) REFERENCES business.group_members(id) ON UPDATE CASCADE ON DELETE SET NULL;

ALTER TABLE ONLY business.activity_log
    ADD CONSTRAINT activity_log_group_id_fkey FOREIGN KEY (group_id) REFERENCES business.groups(id) ON UPDATE CASCADE ON DELETE CASCADE;

ALTER TABLE ONLY business.agent_writes
    ADD CONSTRAINT agent_writes_profile_id_fkey FOREIGN KEY (profile_id) REFERENCES public.profiles(id) ON UPDATE CASCADE ON DELETE CASCADE;

ALTER TABLE ONLY business.company_agent_links
    ADD CONSTRAINT company_agent_links_group_id_fkey FOREIGN KEY (group_id) REFERENCES business.groups(id) ON DELETE CASCADE;

ALTER TABLE ONLY business.company_agent_links
    ADD CONSTRAINT company_agent_links_profile_id_fkey FOREIGN KEY (profile_id) REFERENCES public.profiles(id) ON UPDATE CASCADE ON DELETE CASCADE;

ALTER TABLE ONLY business.company_attendance
    ADD CONSTRAINT company_attendance_group_id_fkey FOREIGN KEY (group_id) REFERENCES business.groups(id) ON DELETE CASCADE;

ALTER TABLE ONLY business.company_attendance
    ADD CONSTRAINT company_attendance_marked_by_fkey FOREIGN KEY (marked_by) REFERENCES business.group_members(id) DEFERRABLE;

ALTER TABLE ONLY business.company_attendance
    ADD CONSTRAINT company_attendance_member_id_fkey FOREIGN KEY (member_id) REFERENCES business.group_members(id) ON DELETE CASCADE;

ALTER TABLE ONLY business.company_client_assignees
    ADD CONSTRAINT company_client_assignees_client_id_group_id_fkey FOREIGN KEY (client_id, group_id) REFERENCES business.company_clients(id, group_id) ON DELETE CASCADE;

ALTER TABLE ONLY business.company_client_assignees
    ADD CONSTRAINT company_client_assignees_member_id_group_id_fkey FOREIGN KEY (member_id, group_id) REFERENCES business.group_members(id, group_id) DEFERRABLE;

ALTER TABLE ONLY business.company_client_notes
    ADD CONSTRAINT company_client_notes_client_id_group_id_fkey FOREIGN KEY (client_id, group_id) REFERENCES business.company_clients(id, group_id) ON DELETE CASCADE;

ALTER TABLE ONLY business.company_client_notes
    ADD CONSTRAINT company_client_notes_created_by_group_id_fkey FOREIGN KEY (created_by, group_id) REFERENCES business.group_members(id, group_id) DEFERRABLE;

ALTER TABLE ONLY business.company_clients
    ADD CONSTRAINT company_clients_created_by_group_id_fkey FOREIGN KEY (created_by, group_id) REFERENCES business.group_members(id, group_id) DEFERRABLE;

ALTER TABLE ONLY business.company_clients
    ADD CONSTRAINT company_clients_group_id_fkey FOREIGN KEY (group_id) REFERENCES business.groups(id) ON DELETE CASCADE;

ALTER TABLE ONLY business.company_clients
    ADD CONSTRAINT company_clients_owner_member_id_group_id_fkey FOREIGN KEY (owner_member_id, group_id) REFERENCES business.group_members(id, group_id) DEFERRABLE;

ALTER TABLE ONLY business.company_details
    ADD CONSTRAINT company_details_group_id_fkey FOREIGN KEY (group_id) REFERENCES business.groups(id) ON DELETE CASCADE;

ALTER TABLE ONLY business.company_details_secure
    ADD CONSTRAINT company_details_secure_group_id_fkey FOREIGN KEY (group_id) REFERENCES business.groups(id) ON DELETE CASCADE;

ALTER TABLE ONLY business.company_documents
    ADD CONSTRAINT company_documents_client_id_group_id_fkey FOREIGN KEY (client_id, group_id) REFERENCES business.company_clients(id, group_id) DEFERRABLE;

ALTER TABLE ONLY business.company_documents
    ADD CONSTRAINT company_documents_created_by_fkey FOREIGN KEY (created_by) REFERENCES business.group_members(id) DEFERRABLE;

ALTER TABLE ONLY business.company_documents
    ADD CONSTRAINT company_documents_group_id_fkey FOREIGN KEY (group_id) REFERENCES business.groups(id) ON UPDATE CASCADE ON DELETE CASCADE;

ALTER TABLE ONLY business.company_documents
    ADD CONSTRAINT company_documents_inquiry_id_group_id_fkey FOREIGN KEY (inquiry_id, group_id) REFERENCES business.company_inquiries(id, group_id) DEFERRABLE;

ALTER TABLE ONLY business.company_entries
    ADD CONSTRAINT company_entries_group_id_fkey FOREIGN KEY (group_id) REFERENCES business.groups(id) ON UPDATE CASCADE ON DELETE CASCADE;

ALTER TABLE ONLY business.company_entries
    ADD CONSTRAINT company_entries_member_id_fkey FOREIGN KEY (member_id) REFERENCES business.group_members(id) ON UPDATE CASCADE DEFERRABLE;

ALTER TABLE ONLY business.company_entries
    ADD CONSTRAINT company_entries_reimbursement_id_fkey FOREIGN KEY (reimbursement_id) REFERENCES business.company_entries(id) DEFERRABLE;

ALTER TABLE ONLY business.company_entries
    ADD CONSTRAINT company_entries_reviewed_by_fkey FOREIGN KEY (reviewed_by) REFERENCES business.group_members(id) DEFERRABLE;

ALTER TABLE ONLY business.company_entry_attachments
    ADD CONSTRAINT company_entry_attachments_entry_id_group_id_fkey FOREIGN KEY (entry_id, group_id) REFERENCES business.company_entries(id, group_id) ON DELETE CASCADE;

ALTER TABLE ONLY business.company_entry_attachments
    ADD CONSTRAINT company_entry_attachments_uploader_member_id_group_id_fkey FOREIGN KEY (uploader_member_id, group_id) REFERENCES business.group_members(id, group_id) DEFERRABLE;

ALTER TABLE ONLY business.company_entries
    ADD CONSTRAINT company_entry_funding_fk FOREIGN KEY (funding_manager_id, group_id) REFERENCES business.group_members(id, group_id) DEFERRABLE;

ALTER TABLE ONLY business.company_entries
    ADD CONSTRAINT company_entry_project_fk FOREIGN KEY (project_id, group_id) REFERENCES business.company_projects(id, group_id) DEFERRABLE;

ALTER TABLE ONLY business.company_entries
    ADD CONSTRAINT company_entry_run_fk FOREIGN KEY (wage_run_id, group_id) REFERENCES business.company_wage_runs(id, group_id) DEFERRABLE;

ALTER TABLE ONLY business.company_events
    ADD CONSTRAINT company_events_created_by_fkey FOREIGN KEY (created_by) REFERENCES business.group_members(id) DEFERRABLE;

ALTER TABLE ONLY business.company_events
    ADD CONSTRAINT company_events_group_id_fkey FOREIGN KEY (group_id) REFERENCES business.groups(id) ON DELETE CASCADE;

ALTER TABLE ONLY business.company_events
    ADD CONSTRAINT company_events_project_id_group_id_fkey FOREIGN KEY (project_id, group_id) REFERENCES business.company_projects(id, group_id) DEFERRABLE;

ALTER TABLE ONLY business.company_file_folders
    ADD CONSTRAINT company_file_folders_created_by_group_id_fkey FOREIGN KEY (created_by, group_id) REFERENCES business.group_members(id, group_id) DEFERRABLE;

ALTER TABLE ONLY business.company_file_folders
    ADD CONSTRAINT company_file_folders_group_id_fkey FOREIGN KEY (group_id) REFERENCES business.groups(id) ON DELETE CASCADE;

ALTER TABLE ONLY business.company_files
    ADD CONSTRAINT company_files_created_by_group_id_fkey FOREIGN KEY (created_by, group_id) REFERENCES business.group_members(id, group_id) DEFERRABLE;

ALTER TABLE ONLY business.company_files
    ADD CONSTRAINT company_files_folder_id_group_id_fkey FOREIGN KEY (folder_id, group_id) REFERENCES business.company_file_folders(id, group_id) DEFERRABLE;

ALTER TABLE ONLY business.company_files
    ADD CONSTRAINT company_files_group_id_fkey FOREIGN KEY (group_id) REFERENCES business.groups(id) ON DELETE CASCADE;

ALTER TABLE ONLY business.company_holidays
    ADD CONSTRAINT company_holidays_created_by_fkey FOREIGN KEY (created_by) REFERENCES business.group_members(id) DEFERRABLE;

ALTER TABLE ONLY business.company_holidays
    ADD CONSTRAINT company_holidays_group_id_fkey FOREIGN KEY (group_id) REFERENCES business.groups(id) ON DELETE CASCADE;

ALTER TABLE ONLY business.company_image_keys
    ADD CONSTRAINT company_image_keys_group_id_fkey FOREIGN KEY (group_id) REFERENCES business.groups(id) ON DELETE SET NULL;

ALTER TABLE ONLY business.company_inquiries
    ADD CONSTRAINT company_inquiries_client_id_group_id_fkey FOREIGN KEY (client_id, group_id) REFERENCES business.company_clients(id, group_id) ON DELETE CASCADE;

ALTER TABLE ONLY business.company_inquiries
    ADD CONSTRAINT company_inquiries_created_by_group_id_fkey FOREIGN KEY (created_by, group_id) REFERENCES business.group_members(id, group_id) DEFERRABLE;

ALTER TABLE ONLY business.company_inquiries
    ADD CONSTRAINT company_inquiries_group_id_fkey FOREIGN KEY (group_id) REFERENCES business.groups(id) ON DELETE CASCADE;

ALTER TABLE ONLY business.company_inquiries
    ADD CONSTRAINT company_inquiries_updated_by_group_id_fkey FOREIGN KEY (updated_by, group_id) REFERENCES business.group_members(id, group_id) DEFERRABLE;

ALTER TABLE ONLY business.invites
    ADD CONSTRAINT company_invite_manager_fk FOREIGN KEY (company_manager_id, group_id) REFERENCES business.group_members(id, group_id) DEFERRABLE;

ALTER TABLE ONLY business.company_leave
    ADD CONSTRAINT company_leave_created_by_fkey FOREIGN KEY (created_by) REFERENCES business.group_members(id) DEFERRABLE;

ALTER TABLE ONLY business.company_leave
    ADD CONSTRAINT company_leave_decided_by_fkey FOREIGN KEY (decided_by) REFERENCES business.group_members(id) DEFERRABLE;

ALTER TABLE ONLY business.company_leave
    ADD CONSTRAINT company_leave_group_id_fkey FOREIGN KEY (group_id) REFERENCES business.groups(id) ON DELETE CASCADE;

ALTER TABLE ONLY business.company_leave
    ADD CONSTRAINT company_leave_member_id_fkey FOREIGN KEY (member_id) REFERENCES business.group_members(id) ON DELETE CASCADE;

ALTER TABLE ONLY business.company_leave
    ADD CONSTRAINT company_leave_type_fk FOREIGN KEY (leave_type_id, group_id) REFERENCES business.company_leave_types(id, group_id) DEFERRABLE;

ALTER TABLE ONLY business.company_leave_types
    ADD CONSTRAINT company_leave_types_group_id_fkey FOREIGN KEY (group_id) REFERENCES business.groups(id) ON DELETE CASCADE;

ALTER TABLE ONLY business.company_market_links
    ADD CONSTRAINT company_market_links_group_id_fkey FOREIGN KEY (group_id) REFERENCES business.groups(id) ON DELETE CASCADE;

ALTER TABLE ONLY business.company_member_dates
    ADD CONSTRAINT company_member_dates_group_id_fkey FOREIGN KEY (group_id) REFERENCES business.groups(id) ON DELETE CASCADE;

ALTER TABLE ONLY business.company_member_dates
    ADD CONSTRAINT company_member_dates_member_id_fkey FOREIGN KEY (member_id) REFERENCES business.group_members(id) ON DELETE CASCADE;

ALTER TABLE ONLY business.group_members
    ADD CONSTRAINT company_member_manager_fk FOREIGN KEY (manager_id, group_id) REFERENCES business.group_members(id, group_id) DEFERRABLE;

ALTER TABLE ONLY business.company_plans
    ADD CONSTRAINT company_plans_group_id_fkey FOREIGN KEY (group_id) REFERENCES business.groups(id) ON DELETE CASCADE;

ALTER TABLE ONLY business.company_plans
    ADD CONSTRAINT company_plans_owner_profile_id_fkey FOREIGN KEY (owner_profile_id) REFERENCES public.profiles(id) ON DELETE SET NULL;

ALTER TABLE ONLY business.company_project_budgets
    ADD CONSTRAINT company_project_budgets_project_id_group_id_fkey FOREIGN KEY (project_id, group_id) REFERENCES business.company_projects(id, group_id) ON DELETE CASCADE;

ALTER TABLE ONLY business.company_project_members
    ADD CONSTRAINT company_project_members_member_id_group_id_fkey FOREIGN KEY (member_id, group_id) REFERENCES business.group_members(id, group_id) ON DELETE CASCADE;

ALTER TABLE ONLY business.company_project_members
    ADD CONSTRAINT company_project_members_project_id_group_id_fkey FOREIGN KEY (project_id, group_id) REFERENCES business.company_projects(id, group_id) ON DELETE CASCADE;

ALTER TABLE ONLY business.company_projects
    ADD CONSTRAINT company_projects_group_id_fkey FOREIGN KEY (group_id) REFERENCES business.groups(id) ON DELETE CASCADE;

ALTER TABLE ONLY business.company_slots
    ADD CONSTRAINT company_slots_profile_id_fkey FOREIGN KEY (profile_id) REFERENCES public.profiles(id) ON DELETE CASCADE;

ALTER TABLE ONLY business.company_ticket_events
    ADD CONSTRAINT company_ticket_events_created_by_group_id_fkey FOREIGN KEY (created_by, group_id) REFERENCES business.group_members(id, group_id) DEFERRABLE;

ALTER TABLE ONLY business.company_ticket_events
    ADD CONSTRAINT company_ticket_events_ticket_id_group_id_fkey FOREIGN KEY (ticket_id, group_id) REFERENCES business.company_tickets(id, group_id) ON DELETE CASCADE;

ALTER TABLE ONLY business.company_tickets
    ADD CONSTRAINT company_tickets_assignee_member_id_group_id_fkey FOREIGN KEY (assignee_member_id, group_id) REFERENCES business.group_members(id, group_id) DEFERRABLE;

ALTER TABLE ONLY business.company_tickets
    ADD CONSTRAINT company_tickets_client_id_group_id_fkey FOREIGN KEY (client_id, group_id) REFERENCES business.company_clients(id, group_id) DEFERRABLE;

ALTER TABLE ONLY business.company_tickets
    ADD CONSTRAINT company_tickets_created_by_group_id_fkey FOREIGN KEY (created_by, group_id) REFERENCES business.group_members(id, group_id) DEFERRABLE;

ALTER TABLE ONLY business.company_tickets
    ADD CONSTRAINT company_tickets_group_id_fkey FOREIGN KEY (group_id) REFERENCES business.groups(id) ON DELETE CASCADE;

ALTER TABLE ONLY business.company_tickets
    ADD CONSTRAINT company_tickets_updated_by_group_id_fkey FOREIGN KEY (updated_by, group_id) REFERENCES business.group_members(id, group_id) DEFERRABLE;

ALTER TABLE ONLY business.company_vendor_details
    ADD CONSTRAINT company_vendor_details_vendor_id_group_id_fkey FOREIGN KEY (vendor_id, group_id) REFERENCES business.company_vendors(id, group_id) ON DELETE CASCADE;

ALTER TABLE ONLY business.company_vendor_entries
    ADD CONSTRAINT company_vendor_entries_created_by_group_id_fkey FOREIGN KEY (created_by, group_id) REFERENCES business.group_members(id, group_id) DEFERRABLE;

ALTER TABLE ONLY business.company_vendor_entries
    ADD CONSTRAINT company_vendor_entries_funding_manager_id_group_id_fkey FOREIGN KEY (funding_manager_id, group_id) REFERENCES business.group_members(id, group_id) DEFERRABLE;

ALTER TABLE ONLY business.company_vendor_entries
    ADD CONSTRAINT company_vendor_entries_project_id_group_id_fkey FOREIGN KEY (project_id, group_id) REFERENCES business.company_projects(id, group_id) DEFERRABLE;

ALTER TABLE ONLY business.company_vendor_entries
    ADD CONSTRAINT company_vendor_entries_vendor_id_group_id_fkey FOREIGN KEY (vendor_id, group_id) REFERENCES business.company_vendors(id, group_id) ON DELETE CASCADE;

ALTER TABLE ONLY business.company_vendor_entry_attachments
    ADD CONSTRAINT company_vendor_entry_attachmen_uploader_member_id_group_id_fkey FOREIGN KEY (uploader_member_id, group_id) REFERENCES business.group_members(id, group_id) DEFERRABLE;

ALTER TABLE ONLY business.company_vendor_entry_attachments
    ADD CONSTRAINT company_vendor_entry_attachments_entry_id_group_id_fkey FOREIGN KEY (entry_id, group_id) REFERENCES business.company_vendor_entries(id, group_id) ON DELETE CASCADE;

ALTER TABLE ONLY business.company_vendor_order_events
    ADD CONSTRAINT company_vendor_order_events_order_id_group_id_fkey FOREIGN KEY (order_id, group_id) REFERENCES business.company_vendor_orders(id, group_id) ON DELETE CASCADE;

ALTER TABLE ONLY business.company_vendor_order_items
    ADD CONSTRAINT company_vendor_order_items_order_id_group_id_fkey FOREIGN KEY (order_id, group_id) REFERENCES business.company_vendor_orders(id, group_id) ON DELETE CASCADE;

ALTER TABLE ONLY business.company_vendor_orders
    ADD CONSTRAINT company_vendor_orders_created_by_group_id_fkey FOREIGN KEY (created_by, group_id) REFERENCES business.group_members(id, group_id) DEFERRABLE;

ALTER TABLE ONLY business.company_vendor_orders
    ADD CONSTRAINT company_vendor_orders_vendor_id_group_id_fkey FOREIGN KEY (vendor_id, group_id) REFERENCES business.company_vendors(id, group_id) ON DELETE CASCADE;

ALTER TABLE ONLY business.company_vendors
    ADD CONSTRAINT company_vendors_added_by_group_id_fkey FOREIGN KEY (added_by, group_id) REFERENCES business.group_members(id, group_id) DEFERRABLE;

ALTER TABLE ONLY business.company_vendors
    ADD CONSTRAINT company_vendors_group_id_fkey FOREIGN KEY (group_id) REFERENCES business.groups(id) ON DELETE CASCADE;

ALTER TABLE ONLY business.company_vendors
    ADD CONSTRAINT company_vendors_member_id_group_id_fkey FOREIGN KEY (member_id, group_id) REFERENCES business.group_members(id, group_id) DEFERRABLE;

ALTER TABLE ONLY business.company_wage_runs
    ADD CONSTRAINT company_wage_runs_created_by_group_id_fkey FOREIGN KEY (created_by, group_id) REFERENCES business.group_members(id, group_id) DEFERRABLE;

ALTER TABLE ONLY business.company_wage_runs
    ADD CONSTRAINT company_wage_runs_group_id_fkey FOREIGN KEY (group_id) REFERENCES business.groups(id) ON DELETE CASCADE;

ALTER TABLE ONLY business.company_wage_splits
    ADD CONSTRAINT company_wage_splits_entry_id_group_id_fkey FOREIGN KEY (entry_id, group_id) REFERENCES business.company_entries(id, group_id) ON DELETE CASCADE;

ALTER TABLE ONLY business.company_wage_splits
    ADD CONSTRAINT company_wage_splits_project_id_group_id_fkey FOREIGN KEY (project_id, group_id) REFERENCES business.company_projects(id, group_id) DEFERRABLE;

ALTER TABLE ONLY business.company_work_task_attachments
    ADD CONSTRAINT company_work_task_attachments_entry_id_group_id_fkey FOREIGN KEY (entry_id, group_id) REFERENCES business.company_work_tasks(id, group_id) ON DELETE CASCADE;

ALTER TABLE ONLY business.company_work_task_attachments
    ADD CONSTRAINT company_work_task_attachments_uploader_member_id_group_id_fkey FOREIGN KEY (uploader_member_id, group_id) REFERENCES business.group_members(id, group_id) DEFERRABLE;

ALTER TABLE ONLY business.company_work_tasks
    ADD CONSTRAINT company_work_tasks_client_id_group_id_fkey FOREIGN KEY (client_id, group_id) REFERENCES business.company_clients(id, group_id) DEFERRABLE;

ALTER TABLE ONLY business.company_work_tasks
    ADD CONSTRAINT company_work_tasks_created_by_fkey FOREIGN KEY (created_by) REFERENCES business.group_members(id) DEFERRABLE;

ALTER TABLE ONLY business.company_work_tasks
    ADD CONSTRAINT company_work_tasks_group_id_fkey FOREIGN KEY (group_id) REFERENCES business.groups(id) ON DELETE CASCADE;

ALTER TABLE ONLY business.company_work_tasks
    ADD CONSTRAINT company_work_tasks_member_id_fkey FOREIGN KEY (member_id) REFERENCES business.group_members(id) ON DELETE CASCADE;

ALTER TABLE ONLY business.company_work_tasks
    ADD CONSTRAINT company_work_tasks_project_id_group_id_fkey FOREIGN KEY (project_id, group_id) REFERENCES business.company_projects(id, group_id) DEFERRABLE;

ALTER TABLE ONLY business.group_members
    ADD CONSTRAINT group_members_group_id_fkey FOREIGN KEY (group_id) REFERENCES business.groups(id) ON UPDATE CASCADE ON DELETE CASCADE;

ALTER TABLE ONLY business.group_members
    ADD CONSTRAINT group_members_merged_into_member_id_fkey FOREIGN KEY (merged_into_member_id) REFERENCES business.group_members(id);

ALTER TABLE ONLY business.group_members
    ADD CONSTRAINT group_members_profile_id_fkey FOREIGN KEY (profile_id) REFERENCES public.profiles(id) ON UPDATE CASCADE ON DELETE SET NULL;

ALTER TABLE ONLY business.group_members
    ADD CONSTRAINT group_members_removed_by_fkey FOREIGN KEY (removed_by) REFERENCES public.profiles(id) ON UPDATE CASCADE ON DELETE SET NULL;

ALTER TABLE ONLY business.invites
    ADD CONSTRAINT invites_company_vendor_id_fkey FOREIGN KEY (company_vendor_id) REFERENCES business.company_vendors(id) ON DELETE CASCADE;

ALTER TABLE ONLY business.invites
    ADD CONSTRAINT invites_created_by_fkey FOREIGN KEY (created_by) REFERENCES public.profiles(id) ON UPDATE CASCADE ON DELETE SET NULL;

ALTER TABLE ONLY business.invites
    ADD CONSTRAINT invites_group_id_fkey FOREIGN KEY (group_id) REFERENCES business.groups(id) ON UPDATE CASCADE ON DELETE CASCADE;

ALTER TABLE ONLY business.member_claims
    ADD CONSTRAINT member_claims_decided_by_fkey FOREIGN KEY (decided_by) REFERENCES business.group_members(id) ON UPDATE CASCADE ON DELETE SET NULL;

ALTER TABLE ONLY business.member_claims
    ADD CONSTRAINT member_claims_group_id_fkey FOREIGN KEY (group_id) REFERENCES business.groups(id) ON UPDATE CASCADE ON DELETE CASCADE;

ALTER TABLE ONLY business.member_claims
    ADD CONSTRAINT member_claims_member_id_fkey FOREIGN KEY (member_id) REFERENCES business.group_members(id) ON UPDATE CASCADE ON DELETE CASCADE;

ALTER TABLE ONLY business.member_claims
    ADD CONSTRAINT member_claims_requester_id_fkey FOREIGN KEY (requester_id) REFERENCES public.profiles(id) ON UPDATE CASCADE ON DELETE CASCADE;

ALTER TABLE ONLY business.member_link_requests
    ADD CONSTRAINT member_link_requests_group_id_fkey FOREIGN KEY (group_id) REFERENCES business.groups(id) ON UPDATE CASCADE ON DELETE CASCADE;

ALTER TABLE ONLY business.member_link_requests
    ADD CONSTRAINT member_link_requests_member_id_fkey FOREIGN KEY (member_id) REFERENCES business.group_members(id) ON UPDATE CASCADE ON DELETE CASCADE;

ALTER TABLE ONLY business.member_link_requests
    ADD CONSTRAINT member_link_requests_requested_by_fkey FOREIGN KEY (requested_by) REFERENCES public.profiles(id) ON UPDATE CASCADE ON DELETE CASCADE;

ALTER TABLE ONLY business.member_link_requests
    ADD CONSTRAINT member_link_requests_target_profile_id_fkey FOREIGN KEY (target_profile_id) REFERENCES public.profiles(id) ON UPDATE CASCADE ON DELETE CASCADE;

ALTER TABLE ONLY business.notifications
    ADD CONSTRAINT notifications_group_id_fkey FOREIGN KEY (group_id) REFERENCES business.groups(id) ON UPDATE CASCADE ON DELETE CASCADE;

ALTER TABLE ONLY business.notifications
    ADD CONSTRAINT notifications_profile_id_fkey FOREIGN KEY (profile_id) REFERENCES public.profiles(id) ON UPDATE CASCADE ON DELETE CASCADE;

ALTER TABLE ONLY business.storage_objects
    ADD CONSTRAINT storage_objects_company_group_id_fkey FOREIGN KEY (company_group_id) REFERENCES business.groups(id) ON DELETE CASCADE;

ALTER TABLE ONLY business.storage_objects
    ADD CONSTRAINT storage_objects_group_id_fkey FOREIGN KEY (group_id) REFERENCES business.groups(id) ON DELETE CASCADE;

ALTER TABLE ONLY business.storage_objects
    ADD CONSTRAINT storage_objects_owner_profile_id_fkey FOREIGN KEY (owner_profile_id) REFERENCES public.profiles(id) ON DELETE SET NULL;

ALTER TABLE business.activity_log ENABLE ROW LEVEL SECURITY;

ALTER TABLE business.agent_writes ENABLE ROW LEVEL SECURITY;

ALTER TABLE business.company_agent_links ENABLE ROW LEVEL SECURITY;

ALTER TABLE business.company_attendance ENABLE ROW LEVEL SECURITY;

ALTER TABLE business.company_client_assignees ENABLE ROW LEVEL SECURITY;

ALTER TABLE business.company_client_notes ENABLE ROW LEVEL SECURITY;

ALTER TABLE business.company_clients ENABLE ROW LEVEL SECURITY;

ALTER TABLE business.company_complaints ENABLE ROW LEVEL SECURITY;

ALTER TABLE business.company_details ENABLE ROW LEVEL SECURITY;

ALTER TABLE business.company_details_secure ENABLE ROW LEVEL SECURITY;

ALTER TABLE business.company_documents ENABLE ROW LEVEL SECURITY;

ALTER TABLE business.company_entries ENABLE ROW LEVEL SECURITY;

ALTER TABLE business.company_entry_attachments ENABLE ROW LEVEL SECURITY;

ALTER TABLE business.company_events ENABLE ROW LEVEL SECURITY;

ALTER TABLE business.company_file_folders ENABLE ROW LEVEL SECURITY;

ALTER TABLE business.company_files ENABLE ROW LEVEL SECURITY;

ALTER TABLE business.company_holidays ENABLE ROW LEVEL SECURITY;

ALTER TABLE business.company_image_keys ENABLE ROW LEVEL SECURITY;

ALTER TABLE business.company_inquiries ENABLE ROW LEVEL SECURITY;

ALTER TABLE business.company_leave ENABLE ROW LEVEL SECURITY;

ALTER TABLE business.company_leave_types ENABLE ROW LEVEL SECURITY;

ALTER TABLE business.company_market_links ENABLE ROW LEVEL SECURITY;

ALTER TABLE business.company_member_dates ENABLE ROW LEVEL SECURITY;

ALTER TABLE business.company_moderation_log ENABLE ROW LEVEL SECURITY;

ALTER TABLE business.company_plans ENABLE ROW LEVEL SECURITY;

ALTER TABLE business.company_project_budgets ENABLE ROW LEVEL SECURITY;

ALTER TABLE business.company_project_members ENABLE ROW LEVEL SECURITY;

ALTER TABLE business.company_projects ENABLE ROW LEVEL SECURITY;

ALTER TABLE business.company_slots ENABLE ROW LEVEL SECURITY;

ALTER TABLE business.company_ticket_events ENABLE ROW LEVEL SECURITY;

ALTER TABLE business.company_tickets ENABLE ROW LEVEL SECURITY;

ALTER TABLE business.company_vendor_details ENABLE ROW LEVEL SECURITY;

ALTER TABLE business.company_vendor_entries ENABLE ROW LEVEL SECURITY;

ALTER TABLE business.company_vendor_entry_attachments ENABLE ROW LEVEL SECURITY;

ALTER TABLE business.company_vendor_order_events ENABLE ROW LEVEL SECURITY;

ALTER TABLE business.company_vendor_order_items ENABLE ROW LEVEL SECURITY;

ALTER TABLE business.company_vendor_orders ENABLE ROW LEVEL SECURITY;

ALTER TABLE business.company_vendors ENABLE ROW LEVEL SECURITY;

ALTER TABLE business.company_wage_runs ENABLE ROW LEVEL SECURITY;

ALTER TABLE business.company_wage_splits ENABLE ROW LEVEL SECURITY;

ALTER TABLE business.company_work_task_attachments ENABLE ROW LEVEL SECURITY;

ALTER TABLE business.company_work_tasks ENABLE ROW LEVEL SECURITY;

ALTER TABLE business.group_members ENABLE ROW LEVEL SECURITY;

ALTER TABLE business.groups ENABLE ROW LEVEL SECURITY;

ALTER TABLE business.invites ENABLE ROW LEVEL SECURITY;

ALTER TABLE business.member_claims ENABLE ROW LEVEL SECURITY;

ALTER TABLE business.member_link_requests ENABLE ROW LEVEL SECURITY;

ALTER TABLE business.notifications ENABLE ROW LEVEL SECURITY;

ALTER TABLE business.storage_objects ENABLE ROW LEVEL SECURITY;

CREATE POLICY activity_log_company_admin ON business.activity_log AS RESTRICTIVE FOR SELECT TO anon, authenticated USING (((NOT business.waves_is_company(group_id)) OR business.is_group_admin(group_id)));

CREATE POLICY activity_log_select ON business.activity_log FOR SELECT TO anon, authenticated USING (business.is_group_member(group_id));

CREATE POLICY agent_writes_own_read ON business.agent_writes FOR SELECT TO authenticated USING ((profile_id = public.waves_current_profile_id()));

CREATE POLICY company_agent_gate ON business.activity_log AS RESTRICTIVE TO authenticated USING (((public.waves_agent_client_id() IS NULL) OR business.waves_company_agent_allowed(group_id)));

CREATE POLICY company_agent_gate ON business.company_attendance AS RESTRICTIVE TO authenticated USING (((public.waves_agent_client_id() IS NULL) OR business.waves_company_agent_allowed(group_id)));

CREATE POLICY company_agent_gate ON business.company_client_assignees AS RESTRICTIVE TO authenticated USING (((public.waves_agent_client_id() IS NULL) OR business.waves_company_agent_allowed(group_id)));

CREATE POLICY company_agent_gate ON business.company_client_notes AS RESTRICTIVE TO authenticated USING (((public.waves_agent_client_id() IS NULL) OR business.waves_company_agent_allowed(group_id)));

CREATE POLICY company_agent_gate ON business.company_clients AS RESTRICTIVE TO authenticated USING (((public.waves_agent_client_id() IS NULL) OR business.waves_company_agent_allowed(group_id)));

CREATE POLICY company_agent_gate ON business.company_complaints AS RESTRICTIVE TO authenticated USING (((public.waves_agent_client_id() IS NULL) OR business.waves_company_agent_allowed(group_id)));

CREATE POLICY company_agent_gate ON business.company_details AS RESTRICTIVE TO authenticated USING (((public.waves_agent_client_id() IS NULL) OR business.waves_company_agent_allowed(group_id)));

CREATE POLICY company_agent_gate ON business.company_details_secure AS RESTRICTIVE TO authenticated USING (((public.waves_agent_client_id() IS NULL) OR business.waves_company_agent_allowed(group_id)));

CREATE POLICY company_agent_gate ON business.company_documents AS RESTRICTIVE TO authenticated USING (((public.waves_agent_client_id() IS NULL) OR business.waves_company_agent_allowed(group_id)));

CREATE POLICY company_agent_gate ON business.company_entries AS RESTRICTIVE TO authenticated USING (((public.waves_agent_client_id() IS NULL) OR business.waves_company_agent_allowed(group_id)));

CREATE POLICY company_agent_gate ON business.company_entry_attachments AS RESTRICTIVE TO authenticated USING (((public.waves_agent_client_id() IS NULL) OR business.waves_company_agent_allowed(group_id)));

CREATE POLICY company_agent_gate ON business.company_events AS RESTRICTIVE TO authenticated USING (((public.waves_agent_client_id() IS NULL) OR business.waves_company_agent_allowed(group_id)));

CREATE POLICY company_agent_gate ON business.company_file_folders AS RESTRICTIVE TO authenticated USING (((public.waves_agent_client_id() IS NULL) OR business.waves_company_agent_allowed(group_id)));

CREATE POLICY company_agent_gate ON business.company_files AS RESTRICTIVE TO authenticated USING (((public.waves_agent_client_id() IS NULL) OR business.waves_company_agent_allowed(group_id)));

CREATE POLICY company_agent_gate ON business.company_holidays AS RESTRICTIVE TO authenticated USING (((public.waves_agent_client_id() IS NULL) OR business.waves_company_agent_allowed(group_id)));

CREATE POLICY company_agent_gate ON business.company_image_keys AS RESTRICTIVE TO authenticated USING (((public.waves_agent_client_id() IS NULL) OR business.waves_company_agent_allowed(group_id)));

CREATE POLICY company_agent_gate ON business.company_inquiries AS RESTRICTIVE TO authenticated USING (((public.waves_agent_client_id() IS NULL) OR business.waves_company_agent_allowed(group_id)));

CREATE POLICY company_agent_gate ON business.company_leave AS RESTRICTIVE TO authenticated USING (((public.waves_agent_client_id() IS NULL) OR business.waves_company_agent_allowed(group_id)));

CREATE POLICY company_agent_gate ON business.company_leave_types AS RESTRICTIVE TO authenticated USING (((public.waves_agent_client_id() IS NULL) OR business.waves_company_agent_allowed(group_id)));

CREATE POLICY company_agent_gate ON business.company_market_links AS RESTRICTIVE TO authenticated USING (((public.waves_agent_client_id() IS NULL) OR business.waves_company_agent_allowed(group_id)));

CREATE POLICY company_agent_gate ON business.company_member_dates AS RESTRICTIVE TO authenticated USING (((public.waves_agent_client_id() IS NULL) OR business.waves_company_agent_allowed(group_id)));

CREATE POLICY company_agent_gate ON business.company_moderation_log AS RESTRICTIVE TO authenticated USING (((public.waves_agent_client_id() IS NULL) OR business.waves_company_agent_allowed(group_id)));

CREATE POLICY company_agent_gate ON business.company_plans AS RESTRICTIVE TO authenticated USING (((public.waves_agent_client_id() IS NULL) OR business.waves_company_agent_allowed(group_id)));

CREATE POLICY company_agent_gate ON business.company_project_budgets AS RESTRICTIVE TO authenticated USING (((public.waves_agent_client_id() IS NULL) OR business.waves_company_agent_allowed(group_id)));

CREATE POLICY company_agent_gate ON business.company_project_members AS RESTRICTIVE TO authenticated USING (((public.waves_agent_client_id() IS NULL) OR business.waves_company_agent_allowed(group_id)));

CREATE POLICY company_agent_gate ON business.company_projects AS RESTRICTIVE TO authenticated USING (((public.waves_agent_client_id() IS NULL) OR business.waves_company_agent_allowed(group_id)));

CREATE POLICY company_agent_gate ON business.company_slots AS RESTRICTIVE TO authenticated USING (((public.waves_agent_client_id() IS NULL) OR business.waves_company_agent_allowed(group_id)));

CREATE POLICY company_agent_gate ON business.company_ticket_events AS RESTRICTIVE TO authenticated USING (((public.waves_agent_client_id() IS NULL) OR business.waves_company_agent_allowed(group_id)));

CREATE POLICY company_agent_gate ON business.company_tickets AS RESTRICTIVE TO authenticated USING (((public.waves_agent_client_id() IS NULL) OR business.waves_company_agent_allowed(group_id)));

CREATE POLICY company_agent_gate ON business.company_vendor_details AS RESTRICTIVE TO authenticated USING (((public.waves_agent_client_id() IS NULL) OR business.waves_company_agent_allowed(group_id)));

CREATE POLICY company_agent_gate ON business.company_vendor_entries AS RESTRICTIVE TO authenticated USING (((public.waves_agent_client_id() IS NULL) OR business.waves_company_agent_allowed(group_id)));

CREATE POLICY company_agent_gate ON business.company_vendor_entry_attachments AS RESTRICTIVE TO authenticated USING (((public.waves_agent_client_id() IS NULL) OR business.waves_company_agent_allowed(group_id)));

CREATE POLICY company_agent_gate ON business.company_vendor_order_events AS RESTRICTIVE TO authenticated USING (((public.waves_agent_client_id() IS NULL) OR business.waves_company_agent_allowed(group_id)));

CREATE POLICY company_agent_gate ON business.company_vendor_order_items AS RESTRICTIVE TO authenticated USING (((public.waves_agent_client_id() IS NULL) OR business.waves_company_agent_allowed(group_id)));

CREATE POLICY company_agent_gate ON business.company_vendor_orders AS RESTRICTIVE TO authenticated USING (((public.waves_agent_client_id() IS NULL) OR business.waves_company_agent_allowed(group_id)));

CREATE POLICY company_agent_gate ON business.company_vendors AS RESTRICTIVE TO authenticated USING (((public.waves_agent_client_id() IS NULL) OR business.waves_company_agent_allowed(group_id)));

CREATE POLICY company_agent_gate ON business.company_wage_runs AS RESTRICTIVE TO authenticated USING (((public.waves_agent_client_id() IS NULL) OR business.waves_company_agent_allowed(group_id)));

CREATE POLICY company_agent_gate ON business.company_wage_splits AS RESTRICTIVE TO authenticated USING (((public.waves_agent_client_id() IS NULL) OR business.waves_company_agent_allowed(group_id)));

CREATE POLICY company_agent_gate ON business.company_work_task_attachments AS RESTRICTIVE TO authenticated USING (((public.waves_agent_client_id() IS NULL) OR business.waves_company_agent_allowed(group_id)));

CREATE POLICY company_agent_gate ON business.company_work_tasks AS RESTRICTIVE TO authenticated USING (((public.waves_agent_client_id() IS NULL) OR business.waves_company_agent_allowed(group_id)));

CREATE POLICY company_agent_gate ON business.group_members AS RESTRICTIVE TO authenticated USING (((public.waves_agent_client_id() IS NULL) OR business.waves_company_agent_allowed(group_id)));

CREATE POLICY company_agent_gate ON business.groups AS RESTRICTIVE TO authenticated USING (((public.waves_agent_client_id() IS NULL) OR business.waves_company_agent_allowed(id)));

CREATE POLICY company_agent_links_own_read ON business.company_agent_links FOR SELECT TO authenticated USING (((profile_id = public.waves_current_profile_id()) AND business.waves_two_step_ok(group_id)));

CREATE POLICY company_attendance_select ON business.company_attendance FOR SELECT TO authenticated USING (business.waves_company_detail(group_id, member_id));

CREATE POLICY company_client_assignees_select ON business.company_client_assignees FOR SELECT TO authenticated USING (business.waves_company_client_visible(group_id, client_id));

CREATE POLICY company_client_notes_select ON business.company_client_notes FOR SELECT TO authenticated USING (business.waves_company_client_visible(group_id, client_id));

CREATE POLICY company_clients_select ON business.company_clients FOR SELECT TO authenticated USING (business.waves_company_client_visible(group_id, id));

CREATE POLICY company_details_secure_select ON business.company_details_secure FOR SELECT TO authenticated USING ((business.waves_company_card_role(group_id) = ANY (ARRAY['admin'::text, 'manager'::text, 'vendor'::text])));

CREATE POLICY company_details_select ON business.company_details FOR SELECT TO authenticated USING ((business.waves_company_card_role(group_id) IS NOT NULL));

CREATE POLICY company_documents_select ON business.company_documents FOR SELECT TO authenticated USING (business.waves_company_paid_visible(group_id, created_by));

CREATE POLICY company_entries_select ON business.company_entries FOR SELECT TO authenticated USING (
CASE
    WHEN paid_by_company THEN business.waves_company_paid_visible(group_id, created_by)
    ELSE business.waves_company_detail(group_id, member_id)
END);

CREATE POLICY company_entry_attachments_select ON business.company_entry_attachments FOR SELECT TO authenticated USING (business.waves_can_read_company_entry(entry_id));

CREATE POLICY company_events_select ON business.company_events FOR SELECT TO authenticated USING (business.waves_company_event_visible(group_id, people, created_by));

CREATE POLICY company_file_folders_select ON business.company_file_folders FOR SELECT TO authenticated USING (business.waves_company_file_can_see(group_id, visibility));

CREATE POLICY company_files_select ON business.company_files FOR SELECT TO authenticated USING ((business.waves_company_file_can_see(group_id, visibility) AND ((folder_id IS NULL) OR (EXISTS ( SELECT 1
   FROM business.company_file_folders f
  WHERE ((f.id = company_files.folder_id) AND (f.group_id = company_files.group_id)))))));

CREATE POLICY company_holidays_select ON business.company_holidays FOR SELECT TO authenticated USING (business.waves_company_member_ok(group_id));

CREATE POLICY company_inquiries_select ON business.company_inquiries FOR SELECT TO authenticated USING (business.waves_company_client_visible(group_id, client_id));

CREATE POLICY company_invites_privacy ON business.invites AS RESTRICTIVE FOR SELECT TO authenticated USING (((NOT business.waves_is_company(group_id)) OR business.is_group_admin(group_id) OR (company_manager_id = business.waves_my_member_id(group_id))));

CREATE POLICY company_leave_select ON business.company_leave FOR SELECT TO authenticated USING (business.waves_company_detail(group_id, member_id));

CREATE POLICY company_leave_types_select ON business.company_leave_types FOR SELECT TO authenticated USING (business.waves_company_member_ok(group_id));

CREATE POLICY company_member_dates_select ON business.company_member_dates FOR SELECT TO authenticated USING (business.waves_company_dates_visible(group_id, member_id, (show_birthday AND (birth_month IS NOT NULL))));

CREATE POLICY company_members_privacy ON business.group_members AS RESTRICTIVE FOR SELECT TO authenticated USING (((NOT business.waves_is_company(group_id)) OR business.waves_company_detail(group_id, id)));

CREATE POLICY company_members_privacy_del ON business.group_members AS RESTRICTIVE FOR DELETE TO authenticated USING (((NOT business.waves_is_company(group_id)) OR business.waves_company_detail(group_id, id)));

CREATE POLICY company_members_privacy_upd ON business.group_members AS RESTRICTIVE FOR UPDATE TO authenticated USING (((NOT business.waves_is_company(group_id)) OR business.waves_company_detail(group_id, id)));

CREATE POLICY company_project_budgets_select ON business.company_project_budgets FOR SELECT TO authenticated USING ((business.waves_company_detail(group_id, business.waves_my_member_id(group_id)) AND business.is_group_admin(group_id)));

CREATE POLICY company_project_members_select ON business.company_project_members FOR SELECT TO authenticated USING (business.waves_company_detail(group_id, member_id));

CREATE POLICY company_projects_select ON business.company_projects FOR SELECT TO authenticated USING (business.waves_company_project_visible(group_id, id));

CREATE POLICY company_ticket_events_select ON business.company_ticket_events FOR SELECT TO authenticated USING (business.waves_company_ticket_visible(group_id, ticket_id));

CREATE POLICY company_tickets_select ON business.company_tickets FOR SELECT TO authenticated USING (business.waves_company_ticket_can(group_id, assignee_member_id, created_by));

CREATE POLICY company_vendor_details_select ON business.company_vendor_details FOR SELECT TO authenticated USING (business.waves_company_vendor_visible(group_id, vendor_id));

CREATE POLICY company_vendor_entries_select ON business.company_vendor_entries FOR SELECT TO authenticated USING (business.waves_company_vendor_visible(group_id, vendor_id));

CREATE POLICY company_vendor_entry_attachments_select ON business.company_vendor_entry_attachments FOR SELECT TO authenticated USING (business.waves_can_read_company_vendor_entry(entry_id));

CREATE POLICY company_vendor_order_events_select ON business.company_vendor_order_events FOR SELECT TO authenticated USING ((EXISTS ( SELECT 1
   FROM business.company_vendor_orders o
  WHERE ((o.id = company_vendor_order_events.order_id) AND business.waves_company_vendor_visible(o.group_id, o.vendor_id)))));

CREATE POLICY company_vendor_order_items_select ON business.company_vendor_order_items FOR SELECT TO authenticated USING ((EXISTS ( SELECT 1
   FROM business.company_vendor_orders o
  WHERE ((o.id = company_vendor_order_items.order_id) AND business.waves_company_vendor_visible(o.group_id, o.vendor_id)))));

CREATE POLICY company_vendor_orders_select ON business.company_vendor_orders FOR SELECT TO authenticated USING (business.waves_company_vendor_visible(group_id, vendor_id));

CREATE POLICY company_vendors_select ON business.company_vendors FOR SELECT TO authenticated USING (business.waves_company_vendor_visible(group_id, id));

CREATE POLICY company_wage_runs_select ON business.company_wage_runs FOR SELECT TO authenticated USING ((business.is_group_admin(group_id) AND business.is_group_member(group_id)));

CREATE POLICY company_wage_splits_select ON business.company_wage_splits FOR SELECT TO authenticated USING (business.waves_can_read_company_entry(entry_id));

CREATE POLICY company_work_task_attachments_select ON business.company_work_task_attachments FOR SELECT TO authenticated USING (business.waves_can_read_company_work_task(entry_id));

CREATE POLICY company_work_tasks_select ON business.company_work_tasks FOR SELECT TO authenticated USING ((business.waves_company_detail(group_id, member_id) OR business.waves_company_is_helper(group_id, helper_ids)));

CREATE POLICY group_members_insert_ghost ON business.group_members FOR INSERT TO anon, authenticated WITH CHECK ((business.is_group_member(group_id) AND (profile_id IS NULL) AND ((NOT business.waves_is_company(group_id)) OR business.is_group_admin(group_id))));

CREATE POLICY group_members_select ON business.group_members FOR SELECT TO anon, authenticated USING (business.is_group_member(group_id));

CREATE POLICY group_members_update ON business.group_members FOR UPDATE TO authenticated USING (((business.is_group_member(group_id) AND (profile_id IS NULL)) OR (profile_id = public.waves_current_profile_id()))) WITH CHECK (((business.is_group_member(group_id) AND (profile_id IS NULL)) OR (profile_id = public.waves_current_profile_id())));

CREATE POLICY groups_insert ON business.groups FOR INSERT TO authenticated WITH CHECK ((created_by = public.waves_current_profile_id()));

CREATE POLICY groups_select ON business.groups FOR SELECT TO anon, authenticated USING (business.is_group_member(id));

CREATE POLICY groups_update ON business.groups FOR UPDATE TO anon, authenticated USING (business.is_group_member(id)) WITH CHECK (business.is_group_member(id));

CREATE POLICY invites_insert ON business.invites FOR INSERT TO authenticated WITH CHECK ((business.is_group_member(group_id) AND ((NOT business.waves_is_company(group_id)) OR business.is_group_admin(group_id) OR (EXISTS ( SELECT 1
   FROM business.group_members
  WHERE ((group_members.group_id = invites.group_id) AND (group_members.id = business.waves_my_member_id(invites.group_id)) AND ((group_members.role)::text = 'manager'::text) AND (group_members.left_at IS NULL) AND (group_members.removed_at IS NULL)))))));

CREATE POLICY invites_revoke ON business.invites FOR UPDATE TO authenticated USING (business.is_group_admin(group_id)) WITH CHECK (business.is_group_admin(group_id));

CREATE POLICY member_claims_visible ON business.member_claims FOR SELECT TO authenticated USING (((requester_id = public.waves_current_profile_id()) OR (EXISTS ( SELECT 1
   FROM business.group_members gm
  WHERE ((gm.group_id = member_claims.group_id) AND (gm.profile_id = public.waves_current_profile_id()) AND (gm.role = 'admin'::public."MemberRole") AND (gm.left_at IS NULL) AND business.waves_two_step_ok(gm.group_id))))));

CREATE POLICY member_link_requests_visible ON business.member_link_requests FOR SELECT TO authenticated USING (((target_profile_id = public.waves_current_profile_id()) OR (requested_by = public.waves_current_profile_id()) OR (EXISTS ( SELECT 1
   FROM business.group_members gm
  WHERE ((gm.group_id = member_link_requests.group_id) AND (gm.profile_id = public.waves_current_profile_id()) AND (gm.role = 'admin'::public."MemberRole") AND (gm.left_at IS NULL) AND business.waves_two_step_ok(gm.group_id))))));

CREATE POLICY notifications_select_own ON business.notifications FOR SELECT TO authenticated USING (((profile_id = public.waves_current_profile_id()) AND ((group_id IS NULL) OR business.waves_two_step_ok(group_id))));

CREATE POLICY notifications_update_own ON business.notifications FOR UPDATE TO authenticated USING ((profile_id = public.waves_current_profile_id())) WITH CHECK ((profile_id = public.waves_current_profile_id()));

REVOKE ALL ON FUNCTION business.is_group_admin(p_group_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION business.is_group_admin(p_group_id uuid) TO service_role;
GRANT ALL ON FUNCTION business.is_group_admin(p_group_id uuid) TO authenticated;

GRANT ALL ON FUNCTION business.is_group_member(p_group_id uuid) TO anon;
GRANT ALL ON FUNCTION business.is_group_member(p_group_id uuid) TO authenticated;

REVOKE ALL ON FUNCTION business.waves_add_ghost_member(p_group_id uuid, p_name text, p_member_id uuid, p_email text, p_phone text, p_profile_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_add_ghost_member(p_group_id uuid, p_name text, p_member_id uuid, p_email text, p_phone text, p_profile_id uuid) TO service_role;
GRANT ALL ON FUNCTION business.waves_add_ghost_member(p_group_id uuid, p_name text, p_member_id uuid, p_email text, p_phone text, p_profile_id uuid) TO authenticated;

REVOKE ALL ON FUNCTION business.waves_admin_company_block(p_group_id uuid, p_category text, p_reason text) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_admin_company_block(p_group_id uuid, p_category text, p_reason text) TO service_role;

REVOKE ALL ON FUNCTION business.waves_admin_company_complaint_set(p_id uuid, p_status text, p_note text) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_admin_company_complaint_set(p_id uuid, p_status text, p_note text) TO service_role;

REVOKE ALL ON FUNCTION business.waves_admin_company_detail(p_group_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_admin_company_detail(p_group_id uuid) TO service_role;

REVOKE ALL ON FUNCTION business.waves_admin_company_entries_json(p_group_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_admin_company_entries_json(p_group_id uuid) TO service_role;

REVOKE ALL ON FUNCTION business.waves_admin_company_export(p_group_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_admin_company_export(p_group_id uuid) TO service_role;

REVOKE ALL ON FUNCTION business.waves_admin_company_facts(p_group_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_admin_company_facts(p_group_id uuid) TO service_role;

REVOKE ALL ON FUNCTION business.waves_admin_company_open_records(p_group_id uuid, p_reason text) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_admin_company_open_records(p_group_id uuid, p_reason text) TO service_role;

REVOKE ALL ON FUNCTION business.waves_admin_company_records(p_group_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_admin_company_records(p_group_id uuid) TO service_role;

REVOKE ALL ON FUNCTION business.waves_admin_company_storage(p_group_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_admin_company_storage(p_group_id uuid) TO service_role;

REVOKE ALL ON FUNCTION business.waves_admin_company_storage_set(p_group_id uuid, p_bytes bigint) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_admin_company_storage_set(p_group_id uuid, p_bytes bigint) TO service_role;

REVOKE ALL ON FUNCTION business.waves_admin_company_unblock(p_group_id uuid, p_reason text) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_admin_company_unblock(p_group_id uuid, p_reason text) TO service_role;

REVOKE ALL ON FUNCTION business.waves_agent_finish_write(p_profile_id uuid, p_id uuid, p_action text, p_object_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_agent_finish_write(p_profile_id uuid, p_id uuid, p_action text, p_object_id uuid) TO service_role;

REVOKE ALL ON FUNCTION business.waves_agent_reserve_write(p_action text, p_group_id uuid, p_object_id uuid, p_amount_minor bigint, p_currency text) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_agent_reserve_write(p_action text, p_group_id uuid, p_object_id uuid, p_amount_minor bigint, p_currency text) TO service_role;
GRANT ALL ON FUNCTION business.waves_agent_reserve_write(p_action text, p_group_id uuid, p_object_id uuid, p_amount_minor bigint, p_currency text) TO authenticated;

REVOKE ALL ON FUNCTION business.waves_assert_agent_cap(p_amount_minor bigint) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_assert_agent_cap(p_amount_minor bigint) TO service_role;
GRANT ALL ON FUNCTION business.waves_assert_agent_cap(p_amount_minor bigint) TO authenticated;

REVOKE ALL ON FUNCTION business.waves_assert_agent_cap(p_amount_minor bigint, p_currency text) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_assert_agent_cap(p_amount_minor bigint, p_currency text) TO service_role;
GRANT ALL ON FUNCTION business.waves_assert_agent_cap(p_amount_minor bigint, p_currency text) TO authenticated;

REVOKE ALL ON FUNCTION business.waves_attach_company_entry_image(p_entry_id uuid, p_storage_path text, p_attachment_id uuid, p_preview text) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_attach_company_entry_image(p_entry_id uuid, p_storage_path text, p_attachment_id uuid, p_preview text) TO service_role;
GRANT ALL ON FUNCTION business.waves_attach_company_entry_image(p_entry_id uuid, p_storage_path text, p_attachment_id uuid, p_preview text) TO authenticated;

REVOKE ALL ON FUNCTION business.waves_attach_company_task_image(p_task_id uuid, p_storage_path text, p_attachment_id uuid, p_preview text) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_attach_company_task_image(p_task_id uuid, p_storage_path text, p_attachment_id uuid, p_preview text) TO service_role;
GRANT ALL ON FUNCTION business.waves_attach_company_task_image(p_task_id uuid, p_storage_path text, p_attachment_id uuid, p_preview text) TO authenticated;

REVOKE ALL ON FUNCTION business.waves_attach_company_vendor_entry_image(p_entry_id uuid, p_storage_path text, p_attachment_id uuid, p_preview text) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_attach_company_vendor_entry_image(p_entry_id uuid, p_storage_path text, p_attachment_id uuid, p_preview text) TO service_role;
GRANT ALL ON FUNCTION business.waves_attach_company_vendor_entry_image(p_entry_id uuid, p_storage_path text, p_attachment_id uuid, p_preview text) TO authenticated;

REVOKE ALL ON FUNCTION business.waves_audit_agent_group_create() FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_audit_agent_group_create() TO service_role;

REVOKE ALL ON FUNCTION business.waves_audit_agent_invite_create() FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_audit_agent_invite_create() TO service_role;

REVOKE ALL ON FUNCTION business.waves_audit_agent_member_add() FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_audit_agent_member_add() TO service_role;

REVOKE ALL ON FUNCTION business.waves_can_read_company_entry(p_entry_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_can_read_company_entry(p_entry_id uuid) TO service_role;
GRANT ALL ON FUNCTION business.waves_can_read_company_entry(p_entry_id uuid) TO authenticated;

REVOKE ALL ON FUNCTION business.waves_can_read_company_file(p_file_id uuid, p_path text) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_can_read_company_file(p_file_id uuid, p_path text) TO service_role;
GRANT ALL ON FUNCTION business.waves_can_read_company_file(p_file_id uuid, p_path text) TO authenticated;

REVOKE ALL ON FUNCTION business.waves_can_read_company_vendor_entry(p_entry_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_can_read_company_vendor_entry(p_entry_id uuid) TO service_role;
GRANT ALL ON FUNCTION business.waves_can_read_company_vendor_entry(p_entry_id uuid) TO authenticated;

REVOKE ALL ON FUNCTION business.waves_can_read_company_work_task(p_task_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_can_read_company_work_task(p_task_id uuid) TO service_role;
GRANT ALL ON FUNCTION business.waves_can_read_company_work_task(p_task_id uuid) TO authenticated;

REVOKE ALL ON FUNCTION business.waves_can_upload_group_photo(p_group_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_can_upload_group_photo(p_group_id uuid) TO service_role;
GRANT ALL ON FUNCTION business.waves_can_upload_group_photo(p_group_id uuid) TO authenticated;

REVOKE ALL ON FUNCTION business.waves_cancel_member_link(p_request_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_cancel_member_link(p_request_id uuid) TO service_role;
GRANT ALL ON FUNCTION business.waves_cancel_member_link(p_request_id uuid) TO authenticated;

REVOKE ALL ON FUNCTION business.waves_check_group_units(p_group_id uuid, p_units jsonb) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_check_group_units(p_group_id uuid, p_units jsonb) TO service_role;
GRANT ALL ON FUNCTION business.waves_check_group_units(p_group_id uuid, p_units jsonb) TO authenticated;

REVOKE ALL ON FUNCTION business.waves_claim_email_notifications(p_limit integer) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_claim_email_notifications(p_limit integer) TO service_role;

REVOKE ALL ON FUNCTION business.waves_claim_member_as_me(p_member_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_claim_member_as_me(p_member_id uuid) TO service_role;
GRANT ALL ON FUNCTION business.waves_claim_member_as_me(p_member_id uuid) TO authenticated;

REVOKE ALL ON FUNCTION business.waves_claim_push_notifications(p_limit integer) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_claim_push_notifications(p_limit integer) TO service_role;

REVOKE ALL ON FUNCTION business.waves_company_active_today(p_group_id uuid, p_tz_offset_minutes integer) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_active_today(p_group_id uuid, p_tz_offset_minutes integer) TO service_role;
GRANT ALL ON FUNCTION business.waves_company_active_today(p_group_id uuid, p_tz_offset_minutes integer) TO authenticated;

REVOKE ALL ON FUNCTION business.waves_company_actor(p_group_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_actor(p_group_id uuid) TO service_role;
GRANT ALL ON FUNCTION business.waves_company_actor(p_group_id uuid) TO authenticated;

REVOKE ALL ON FUNCTION business.waves_company_add_past_people(p_target_group uuid, p_source_member_ids uuid[]) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_add_past_people(p_target_group uuid, p_source_member_ids uuid[]) TO service_role;
GRANT ALL ON FUNCTION business.waves_company_add_past_people(p_target_group uuid, p_source_member_ids uuid[]) TO authenticated;

REVOKE ALL ON FUNCTION business.waves_company_advance_owed(p_group_id uuid, p_member_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_advance_owed(p_group_id uuid, p_member_id uuid) TO service_role;

REVOKE ALL ON FUNCTION business.waves_company_advance_writeoff(p_group_id uuid, p_entry_id uuid, p_member_id uuid, p_amount bigint, p_reason text, p_local_day date) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_advance_writeoff(p_group_id uuid, p_entry_id uuid, p_member_id uuid, p_amount bigint, p_reason text, p_local_day date) TO service_role;
GRANT ALL ON FUNCTION business.waves_company_advance_writeoff(p_group_id uuid, p_entry_id uuid, p_member_id uuid, p_amount bigint, p_reason text, p_local_day date) TO authenticated;

REVOKE ALL ON FUNCTION business.waves_company_agent_allowed(p_group_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_agent_allowed(p_group_id uuid) TO service_role;
GRANT ALL ON FUNCTION business.waves_company_agent_allowed(p_group_id uuid) TO authenticated;

REVOKE ALL ON FUNCTION business.waves_company_agent_entry_add(p_group_id uuid, p_entry_id uuid, p_member_id uuid, p_data jsonb) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_agent_entry_add(p_group_id uuid, p_entry_id uuid, p_member_id uuid, p_data jsonb) TO service_role;
GRANT ALL ON FUNCTION business.waves_company_agent_entry_add(p_group_id uuid, p_entry_id uuid, p_member_id uuid, p_data jsonb) TO authenticated;

REVOKE ALL ON FUNCTION business.waves_company_agent_estimate_save(p_group_id uuid, p_doc_id uuid, p_data jsonb) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_agent_estimate_save(p_group_id uuid, p_doc_id uuid, p_data jsonb) TO service_role;
GRANT ALL ON FUNCTION business.waves_company_agent_estimate_save(p_group_id uuid, p_doc_id uuid, p_data jsonb) TO authenticated;

REVOKE ALL ON FUNCTION business.waves_company_agent_gate(p_group_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_agent_gate(p_group_id uuid) TO service_role;
GRANT ALL ON FUNCTION business.waves_company_agent_gate(p_group_id uuid) TO authenticated;

REVOKE ALL ON FUNCTION business.waves_company_agent_group_guard() FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_agent_group_guard() TO service_role;

REVOKE ALL ON FUNCTION business.waves_company_agent_link(p_group_id uuid, p_client_id text) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_agent_link(p_group_id uuid, p_client_id text) TO service_role;
GRANT ALL ON FUNCTION business.waves_company_agent_link(p_group_id uuid, p_client_id text) TO authenticated;

REVOKE ALL ON FUNCTION business.waves_company_agent_link_revoke(p_link_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_agent_link_revoke(p_link_id uuid) TO service_role;
GRANT ALL ON FUNCTION business.waves_company_agent_link_revoke(p_link_id uuid) TO authenticated;

REVOKE ALL ON FUNCTION business.waves_company_agent_links_list(p_group_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_agent_links_list(p_group_id uuid) TO service_role;
GRANT ALL ON FUNCTION business.waves_company_agent_links_list(p_group_id uuid) TO authenticated;

REVOKE ALL ON FUNCTION business.waves_company_agent_money_guard() FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_agent_money_guard() TO service_role;

REVOKE ALL ON FUNCTION business.waves_company_agent_no_review() FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_agent_no_review() TO service_role;

REVOKE ALL ON FUNCTION business.waves_company_agent_settings_set(p_group_id uuid, p_enabled boolean, p_approval boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_agent_settings_set(p_group_id uuid, p_enabled boolean, p_approval boolean) TO service_role;
GRANT ALL ON FUNCTION business.waves_company_agent_settings_set(p_group_id uuid, p_enabled boolean, p_approval boolean) TO authenticated;

REVOKE ALL ON FUNCTION business.waves_company_agent_write_guard() FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_agent_write_guard() TO service_role;

REVOKE ALL ON FUNCTION business.waves_company_agent_writes(p_group_id uuid, p_limit integer) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_agent_writes(p_group_id uuid, p_limit integer) TO service_role;
GRANT ALL ON FUNCTION business.waves_company_agent_writes(p_group_id uuid, p_limit integer) TO authenticated;

REVOKE ALL ON FUNCTION business.waves_company_approvers(p_group_id uuid, p_member_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_approvers(p_group_id uuid, p_member_id uuid) TO service_role;

REVOKE ALL ON FUNCTION business.waves_company_attendance_set(p_group_id uuid, p_member_id uuid, p_day date, p_status text, p_note text, p_hours numeric, p_ot_hours numeric) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_attendance_set(p_group_id uuid, p_member_id uuid, p_day date, p_status text, p_note text, p_hours numeric, p_ot_hours numeric) TO service_role;
GRANT ALL ON FUNCTION business.waves_company_attendance_set(p_group_id uuid, p_member_id uuid, p_day date, p_status text, p_note text, p_hours numeric, p_ot_hours numeric) TO authenticated;

REVOKE ALL ON FUNCTION business.waves_company_block_group_guard() FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_block_group_guard() TO service_role;

REVOKE ALL ON FUNCTION business.waves_company_block_guard() FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_block_guard() TO service_role;

REVOKE ALL ON FUNCTION business.waves_company_block_member_guard() FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_block_member_guard() TO service_role;

REVOKE ALL ON FUNCTION business.waves_company_gstin_valid(p_gstin text) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_gstin_valid(p_gstin text) TO service_role;

GRANT ALL ON TABLE business.company_entries TO service_role;
GRANT SELECT ON TABLE business.company_entries TO authenticated;

REVOKE ALL ON FUNCTION business.waves_company_bookkeeping_update(o business.company_entries, n business.company_entries) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_bookkeeping_update(o business.company_entries, n business.company_entries) TO service_role;
GRANT ALL ON FUNCTION business.waves_company_bookkeeping_update(o business.company_entries, n business.company_entries) TO authenticated;

REVOKE ALL ON FUNCTION business.waves_company_calendar_restamp_on_assign() FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_calendar_restamp_on_assign() TO service_role;

REVOKE ALL ON FUNCTION business.waves_company_calendar_settings_set(p_group_id uuid, p_paid_holidays boolean, p_paid_leave boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_calendar_settings_set(p_group_id uuid, p_paid_holidays boolean, p_paid_leave boolean) TO service_role;
GRANT ALL ON FUNCTION business.waves_company_calendar_settings_set(p_group_id uuid, p_paid_holidays boolean, p_paid_leave boolean) TO authenticated;

REVOKE ALL ON FUNCTION business.waves_company_cancel_upload(p_entry_id uuid, p_path text, p_profile_id uuid, p_pending_only boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_cancel_upload(p_entry_id uuid, p_path text, p_profile_id uuid, p_pending_only boolean) TO service_role;

REVOKE ALL ON FUNCTION business.waves_company_cancel_upload_entry(p_entry_id uuid, p_path text, p_profile_id uuid, p_pending_only boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_cancel_upload_entry(p_entry_id uuid, p_path text, p_profile_id uuid, p_pending_only boolean) TO service_role;

REVOKE ALL ON FUNCTION business.waves_company_day(p_local_day date, p_now timestamp with time zone) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_day(p_local_day date, p_now timestamp with time zone) TO service_role;

REVOKE ALL ON FUNCTION business.waves_company_day_at(p_group_id uuid, p_at timestamp with time zone) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_day_at(p_group_id uuid, p_at timestamp with time zone) TO service_role;

REVOKE ALL ON FUNCTION business.waves_company_phone(p_phone text, p_saved text) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_phone(p_phone text, p_saved text) TO service_role;

REVOKE ALL ON FUNCTION business.waves_company_card_clean(p_data jsonb) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_card_clean(p_data jsonb) TO service_role;

REVOKE ALL ON FUNCTION business.waves_company_card_name(p_member_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_card_name(p_member_id uuid) TO service_role;

REVOKE ALL ON FUNCTION business.waves_company_card_role(p_group_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_card_role(p_group_id uuid) TO service_role;
GRANT ALL ON FUNCTION business.waves_company_card_role(p_group_id uuid) TO authenticated;

REVOKE ALL ON FUNCTION business.waves_company_claim_template_set(p_group_id uuid, p_template text) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_claim_template_set(p_group_id uuid, p_template text) TO service_role;
GRANT ALL ON FUNCTION business.waves_company_claim_template_set(p_group_id uuid, p_template text) TO authenticated;

REVOKE ALL ON FUNCTION business.waves_company_client_assign(p_group_id uuid, p_client_id uuid, p_member_ids uuid[]) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_client_assign(p_group_id uuid, p_client_id uuid, p_member_ids uuid[]) TO service_role;
GRANT ALL ON FUNCTION business.waves_company_client_assign(p_group_id uuid, p_client_id uuid, p_member_ids uuid[]) TO authenticated;

REVOKE ALL ON FUNCTION business.waves_company_client_note_add(p_group_id uuid, p_note_id uuid, p_client_id uuid, p_body text) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_client_note_add(p_group_id uuid, p_note_id uuid, p_client_id uuid, p_body text) TO service_role;
GRANT ALL ON FUNCTION business.waves_company_client_note_add(p_group_id uuid, p_note_id uuid, p_client_id uuid, p_body text) TO authenticated;

REVOKE ALL ON FUNCTION business.waves_company_client_owner_assignee() FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_client_owner_assignee() TO service_role;

REVOKE ALL ON FUNCTION business.waves_company_client_remove(p_client_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_client_remove(p_client_id uuid) TO service_role;
GRANT ALL ON FUNCTION business.waves_company_client_remove(p_client_id uuid) TO authenticated;

REVOKE ALL ON FUNCTION business.waves_company_client_set(p_group_id uuid, p_client_id uuid, p_data jsonb) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_client_set(p_group_id uuid, p_client_id uuid, p_data jsonb) TO service_role;
GRANT ALL ON FUNCTION business.waves_company_client_set(p_group_id uuid, p_client_id uuid, p_data jsonb) TO authenticated;

REVOKE ALL ON FUNCTION business.waves_company_client_visible(p_group_id uuid, p_client_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_client_visible(p_group_id uuid, p_client_id uuid) TO service_role;
GRANT ALL ON FUNCTION business.waves_company_client_visible(p_group_id uuid, p_client_id uuid) TO authenticated;

REVOKE ALL ON FUNCTION business.waves_company_currency_guard() FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_currency_guard() TO service_role;

REVOKE ALL ON FUNCTION business.waves_company_daily_reminders(p_now timestamp with time zone) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_daily_reminders(p_now timestamp with time zone) TO service_role;

REVOKE ALL ON FUNCTION business.waves_company_dates_set(p_group_id uuid, p_member_id uuid, p_birth_day integer, p_birth_month integer, p_joined_on date, p_show boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_dates_set(p_group_id uuid, p_member_id uuid, p_birth_day integer, p_birth_month integer, p_joined_on date, p_show boolean) TO service_role;
GRANT ALL ON FUNCTION business.waves_company_dates_set(p_group_id uuid, p_member_id uuid, p_birth_day integer, p_birth_month integer, p_joined_on date, p_show boolean) TO authenticated;

REVOKE ALL ON FUNCTION business.waves_company_dates_visible(p_group_id uuid, p_member_id uuid, p_show boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_dates_visible(p_group_id uuid, p_member_id uuid, p_show boolean) TO service_role;
GRANT ALL ON FUNCTION business.waves_company_dates_visible(p_group_id uuid, p_member_id uuid, p_show boolean) TO authenticated;

REVOKE ALL ON FUNCTION business.waves_company_default_distance_unit() FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_default_distance_unit() TO service_role;

REVOKE ALL ON FUNCTION business.waves_company_department_set(p_group_id uuid, p_member_id uuid, p_department_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_department_set(p_group_id uuid, p_member_id uuid, p_department_id uuid) TO service_role;
GRANT ALL ON FUNCTION business.waves_company_department_set(p_group_id uuid, p_member_id uuid, p_department_id uuid) TO authenticated;

REVOKE ALL ON FUNCTION business.waves_company_departments_guard() FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_departments_guard() TO service_role;

REVOKE ALL ON FUNCTION business.waves_company_departments_set(p_group_id uuid, p_departments jsonb) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_departments_set(p_group_id uuid, p_departments jsonb) TO service_role;
GRANT ALL ON FUNCTION business.waves_company_departments_set(p_group_id uuid, p_departments jsonb) TO authenticated;

REVOKE ALL ON FUNCTION business.waves_company_departments_valid(p_list jsonb) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_departments_valid(p_list jsonb) TO service_role;
GRANT ALL ON FUNCTION business.waves_company_departments_valid(p_list jsonb) TO authenticated;

REVOKE ALL ON FUNCTION business.waves_company_detail(p_group_id uuid, p_member_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_detail(p_group_id uuid, p_member_id uuid) TO service_role;
GRANT ALL ON FUNCTION business.waves_company_detail(p_group_id uuid, p_member_id uuid) TO authenticated;

REVOKE ALL ON FUNCTION business.waves_company_details_set(p_group_id uuid, p_data jsonb) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_details_set(p_group_id uuid, p_data jsonb) TO service_role;
GRANT ALL ON FUNCTION business.waves_company_details_set(p_group_id uuid, p_data jsonb) TO authenticated;

REVOKE ALL ON FUNCTION business.waves_company_distance_unit_set(p_group_id uuid, p_unit text) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_distance_unit_set(p_group_id uuid, p_unit text) TO service_role;
GRANT ALL ON FUNCTION business.waves_company_distance_unit_set(p_group_id uuid, p_unit text) TO authenticated;

REVOKE ALL ON FUNCTION business.waves_company_doc_convert(p_doc_id uuid, p_bill_id uuid, p_local_day date) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_doc_convert(p_doc_id uuid, p_bill_id uuid, p_local_day date) TO service_role;
GRANT ALL ON FUNCTION business.waves_company_doc_convert(p_doc_id uuid, p_bill_id uuid, p_local_day date) TO authenticated;

REVOKE ALL ON FUNCTION business.waves_company_doc_items(p_items jsonb) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_doc_items(p_items jsonb) TO service_role;

REVOKE ALL ON FUNCTION business.waves_company_doc_payment(p_doc_id uuid, p_payment_id uuid, p_amount bigint, p_paid_on date) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_doc_payment(p_doc_id uuid, p_payment_id uuid, p_amount bigint, p_paid_on date) TO service_role;
GRANT ALL ON FUNCTION business.waves_company_doc_payment(p_doc_id uuid, p_payment_id uuid, p_amount bigint, p_paid_on date) TO authenticated;

REVOKE ALL ON FUNCTION business.waves_company_doc_payment_void(p_doc_id uuid, p_payment_id uuid, p_reason text) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_doc_payment_void(p_doc_id uuid, p_payment_id uuid, p_reason text) TO service_role;
GRANT ALL ON FUNCTION business.waves_company_doc_payment_void(p_doc_id uuid, p_payment_id uuid, p_reason text) TO authenticated;

REVOKE ALL ON FUNCTION business.waves_company_doc_save(p_group_id uuid, p_doc_id uuid, p_data jsonb) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_doc_save(p_group_id uuid, p_doc_id uuid, p_data jsonb) TO service_role;
GRANT ALL ON FUNCTION business.waves_company_doc_save(p_group_id uuid, p_doc_id uuid, p_data jsonb) TO authenticated;

REVOKE ALL ON FUNCTION business.waves_company_doc_status(p_doc_id uuid, p_status text) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_doc_status(p_doc_id uuid, p_status text) TO service_role;
GRANT ALL ON FUNCTION business.waves_company_doc_status(p_doc_id uuid, p_status text) TO authenticated;

REVOKE ALL ON FUNCTION business.waves_company_doc_tax(p_net bigint, p_bp integer) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_doc_tax(p_net bigint, p_bp integer) TO service_role;

REVOKE ALL ON FUNCTION business.waves_company_doc_void(p_doc_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_doc_void(p_doc_id uuid) TO service_role;
GRANT ALL ON FUNCTION business.waves_company_doc_void(p_doc_id uuid) TO authenticated;

REVOKE ALL ON FUNCTION business.waves_company_employee_id_set(p_group_id uuid, p_member_id uuid, p_employee_id text) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_employee_id_set(p_group_id uuid, p_member_id uuid, p_employee_id text) TO service_role;
GRANT ALL ON FUNCTION business.waves_company_employee_id_set(p_group_id uuid, p_member_id uuid, p_employee_id text) TO authenticated;

REVOKE ALL ON FUNCTION business.waves_company_employee_id_taken(p_group_id uuid, p_employee_id text, p_except_member uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_employee_id_taken(p_group_id uuid, p_employee_id text, p_except_member uuid) TO service_role;
GRANT ALL ON FUNCTION business.waves_company_employee_id_taken(p_group_id uuid, p_employee_id text, p_except_member uuid) TO authenticated;

REVOKE ALL ON FUNCTION business.waves_company_employment_guard() FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_employment_guard() TO service_role;

REVOKE ALL ON FUNCTION business.waves_company_employment_set(p_group_id uuid, p_member_id uuid, p_employed boolean, p_ended_on date, p_note text, p_clear_employee_id boolean, p_new_employee_id text, p_reason text, p_local_day date) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_employment_set(p_group_id uuid, p_member_id uuid, p_employed boolean, p_ended_on date, p_note text, p_clear_employee_id boolean, p_new_employee_id text, p_reason text, p_local_day date) TO service_role;
GRANT ALL ON FUNCTION business.waves_company_employment_set(p_group_id uuid, p_member_id uuid, p_employed boolean, p_ended_on date, p_note text, p_clear_employee_id boolean, p_new_employee_id text, p_reason text, p_local_day date) TO authenticated;

REVOKE ALL ON FUNCTION business.waves_company_employment_type_set(p_group_id uuid, p_member_id uuid, p_type text) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_employment_type_set(p_group_id uuid, p_member_id uuid, p_type text) TO service_role;
GRANT ALL ON FUNCTION business.waves_company_employment_type_set(p_group_id uuid, p_member_id uuid, p_type text) TO authenticated;

REVOKE ALL ON FUNCTION business.waves_company_entry_bounds(p_amount numeric, p_day date, p_strict boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_entry_bounds(p_amount numeric, p_day date, p_strict boolean) TO service_role;

REVOKE ALL ON FUNCTION business.waves_company_entry_create(p_group_id uuid, p_entry_id uuid, p_member_id uuid, p_entry_kind text, p_data jsonb) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_entry_create(p_group_id uuid, p_entry_id uuid, p_member_id uuid, p_entry_kind text, p_data jsonb) TO service_role;
GRANT ALL ON FUNCTION business.waves_company_entry_create(p_group_id uuid, p_entry_id uuid, p_member_id uuid, p_entry_kind text, p_data jsonb) TO authenticated;

REVOKE ALL ON FUNCTION business.waves_company_entry_image_cleanup() FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_entry_image_cleanup() TO service_role;

REVOKE ALL ON FUNCTION business.waves_company_entry_lock(p_entry_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_entry_lock(p_entry_id uuid) TO service_role;

REVOKE ALL ON FUNCTION business.waves_company_entry_scope_guard() FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_entry_scope_guard() TO service_role;

REVOKE ALL ON FUNCTION business.waves_company_entry_transition(p_entry_id uuid, p_to text, p_note text, p_expected_version integer) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_entry_transition(p_entry_id uuid, p_to text, p_note text, p_expected_version integer) TO service_role;
GRANT ALL ON FUNCTION business.waves_company_entry_transition(p_entry_id uuid, p_to text, p_note text, p_expected_version integer) TO authenticated;

REVOKE ALL ON FUNCTION business.waves_company_entry_update(p_entry_id uuid, p_patch jsonb) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_entry_update(p_entry_id uuid, p_patch jsonb) TO service_role;
GRANT ALL ON FUNCTION business.waves_company_entry_update(p_entry_id uuid, p_patch jsonb) TO authenticated;

REVOKE ALL ON FUNCTION business.waves_company_entry_values(p_kind text, p_member uuid, p_data jsonb) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_entry_values(p_kind text, p_member uuid, p_data jsonb) TO service_role;

REVOKE ALL ON FUNCTION business.waves_company_entry_values_v3(p_kind text, p_member uuid, p_data jsonb) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_entry_values_v3(p_kind text, p_member uuid, p_data jsonb) TO service_role;

REVOKE ALL ON FUNCTION business.waves_company_entry_void(p_entry_id uuid, p_reason text) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_entry_void(p_entry_id uuid, p_reason text) TO service_role;
GRANT ALL ON FUNCTION business.waves_company_entry_void(p_entry_id uuid, p_reason text) TO authenticated;

REVOKE ALL ON FUNCTION business.waves_company_event_remove(p_group_id uuid, p_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_event_remove(p_group_id uuid, p_id uuid) TO service_role;
GRANT ALL ON FUNCTION business.waves_company_event_remove(p_group_id uuid, p_id uuid) TO authenticated;

REVOKE ALL ON FUNCTION business.waves_company_event_set(p_group_id uuid, p_id uuid, p_title text, p_day date, p_time text, p_project_id uuid, p_people uuid[]) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_event_set(p_group_id uuid, p_id uuid, p_title text, p_day date, p_time text, p_project_id uuid, p_people uuid[]) TO service_role;
GRANT ALL ON FUNCTION business.waves_company_event_set(p_group_id uuid, p_id uuid, p_title text, p_day date, p_time text, p_project_id uuid, p_people uuid[]) TO authenticated;

REVOKE ALL ON FUNCTION business.waves_company_event_visible(p_group_id uuid, p_people uuid[], p_created_by uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_event_visible(p_group_id uuid, p_people uuid[], p_created_by uuid) TO service_role;
GRANT ALL ON FUNCTION business.waves_company_event_visible(p_group_id uuid, p_people uuid[], p_created_by uuid) TO authenticated;

REVOKE ALL ON FUNCTION business.waves_company_evidence_changed(p_entry_id uuid, p_actor uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_evidence_changed(p_entry_id uuid, p_actor uuid) TO service_role;

REVOKE ALL ON FUNCTION business.waves_company_expire_unattached() FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_expire_unattached() TO service_role;

REVOKE ALL ON FUNCTION business.waves_company_file_actor(p_group_id uuid, p_created_by uuid, p_visibility text) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_file_actor(p_group_id uuid, p_created_by uuid, p_visibility text) TO service_role;

REVOKE ALL ON FUNCTION business.waves_company_file_can_see(p_group_id uuid, p_visibility text) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_file_can_see(p_group_id uuid, p_visibility text) TO service_role;
GRANT ALL ON FUNCTION business.waves_company_file_can_see(p_group_id uuid, p_visibility text) TO authenticated;

REVOKE ALL ON FUNCTION business.waves_company_file_cancel_upload(p_file_id uuid, p_path text, p_profile_id uuid, p_pending_only boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_file_cancel_upload(p_file_id uuid, p_path text, p_profile_id uuid, p_pending_only boolean) TO service_role;

REVOKE ALL ON FUNCTION business.waves_company_file_create(p_group_id uuid, p_id uuid, p_folder_id uuid, p_kind text, p_name text, p_visibility text, p_url text) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_file_create(p_group_id uuid, p_id uuid, p_folder_id uuid, p_kind text, p_name text, p_visibility text, p_url text) TO service_role;
GRANT ALL ON FUNCTION business.waves_company_file_create(p_group_id uuid, p_id uuid, p_folder_id uuid, p_kind text, p_name text, p_visibility text, p_url text) TO authenticated;

REVOKE ALL ON FUNCTION business.waves_company_file_delete(p_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_file_delete(p_id uuid) TO service_role;
GRANT ALL ON FUNCTION business.waves_company_file_delete(p_id uuid) TO authenticated;

REVOKE ALL ON FUNCTION business.waves_company_file_expire_unattached() FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_file_expire_unattached() TO service_role;

REVOKE ALL ON FUNCTION business.waves_company_file_folder_delete(p_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_file_folder_delete(p_id uuid) TO service_role;
GRANT ALL ON FUNCTION business.waves_company_file_folder_delete(p_id uuid) TO authenticated;

REVOKE ALL ON FUNCTION business.waves_company_file_folder_set(p_group_id uuid, p_id uuid, p_name text, p_visibility text) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_file_folder_set(p_group_id uuid, p_id uuid, p_name text, p_visibility text) TO service_role;
GRANT ALL ON FUNCTION business.waves_company_file_folder_set(p_group_id uuid, p_id uuid, p_name text, p_visibility text) TO authenticated;

REVOKE ALL ON FUNCTION business.waves_company_file_rank(p_group_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_file_rank(p_group_id uuid) TO service_role;
GRANT ALL ON FUNCTION business.waves_company_file_rank(p_group_id uuid) TO authenticated;

REVOKE ALL ON FUNCTION business.waves_company_file_row_visible(p_group_id uuid, p_visibility text, p_folder_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_file_row_visible(p_group_id uuid, p_visibility text, p_folder_id uuid) TO service_role;

REVOKE ALL ON FUNCTION business.waves_company_file_storage_write(p_profile_id uuid, p_group_id uuid, p_path text, p_bytes bigint, p_content_type text, p_commit boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_file_storage_write(p_profile_id uuid, p_group_id uuid, p_path text, p_bytes bigint, p_content_type text, p_commit boolean) TO service_role;

REVOKE ALL ON FUNCTION business.waves_company_file_update(p_id uuid, p_folder_id uuid, p_name text, p_visibility text, p_url text) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_file_update(p_id uuid, p_folder_id uuid, p_name text, p_visibility text, p_url text) TO service_role;
GRANT ALL ON FUNCTION business.waves_company_file_update(p_id uuid, p_folder_id uuid, p_name text, p_visibility text, p_url text) TO authenticated;

REVOKE ALL ON FUNCTION business.waves_company_free_storage_bytes() FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_free_storage_bytes() TO service_role;

REVOKE ALL ON FUNCTION business.waves_company_group_details_owner_only() FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_group_details_owner_only() TO service_role;

REVOKE ALL ON FUNCTION business.waves_company_group_lifecycle() FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_group_lifecycle() TO service_role;

REVOKE ALL ON FUNCTION business.waves_company_holiday_remove(p_group_id uuid, p_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_holiday_remove(p_group_id uuid, p_id uuid) TO service_role;
GRANT ALL ON FUNCTION business.waves_company_holiday_remove(p_group_id uuid, p_id uuid) TO authenticated;

REVOKE ALL ON FUNCTION business.waves_company_holiday_set(p_group_id uuid, p_id uuid, p_start date, p_end date, p_name text) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_holiday_set(p_group_id uuid, p_id uuid, p_start date, p_end date, p_name text) TO service_role;
GRANT ALL ON FUNCTION business.waves_company_holiday_set(p_group_id uuid, p_id uuid, p_start date, p_end date, p_name text) TO authenticated;

REVOKE ALL ON FUNCTION business.waves_company_inquiry_reject(p_inquiry_id uuid, p_rejected boolean, p_reason text) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_inquiry_reject(p_inquiry_id uuid, p_rejected boolean, p_reason text) TO service_role;
GRANT ALL ON FUNCTION business.waves_company_inquiry_reject(p_inquiry_id uuid, p_rejected boolean, p_reason text) TO authenticated;

REVOKE ALL ON FUNCTION business.waves_company_inquiry_remove(p_inquiry_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_inquiry_remove(p_inquiry_id uuid) TO service_role;
GRANT ALL ON FUNCTION business.waves_company_inquiry_remove(p_inquiry_id uuid) TO authenticated;

REVOKE ALL ON FUNCTION business.waves_company_inquiry_set(p_group_id uuid, p_inquiry_id uuid, p_client_id uuid, p_data jsonb) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_inquiry_set(p_group_id uuid, p_inquiry_id uuid, p_client_id uuid, p_data jsonb) TO service_role;
GRANT ALL ON FUNCTION business.waves_company_inquiry_set(p_group_id uuid, p_inquiry_id uuid, p_client_id uuid, p_data jsonb) TO authenticated;

REVOKE ALL ON FUNCTION business.waves_company_is_blocked(p_group_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_is_blocked(p_group_id uuid) TO service_role;
GRANT ALL ON FUNCTION business.waves_company_is_blocked(p_group_id uuid) TO authenticated;

REVOKE ALL ON FUNCTION business.waves_company_is_helper(p_group_id uuid, p_helper_ids uuid[]) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_is_helper(p_group_id uuid, p_helper_ids uuid[]) TO service_role;
GRANT ALL ON FUNCTION business.waves_company_is_helper(p_group_id uuid, p_helper_ids uuid[]) TO authenticated;

REVOKE ALL ON FUNCTION business.waves_company_leave_balance(p_group_id uuid, p_member_id uuid, p_type_id uuid, p_as_of date, p_exclude uuid, p_extra_start date, p_extra_days numeric) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_leave_balance(p_group_id uuid, p_member_id uuid, p_type_id uuid, p_as_of date, p_exclude uuid, p_extra_start date, p_extra_days numeric) TO service_role;

REVOKE ALL ON FUNCTION business.waves_company_leave_check(p_group_id uuid, p_member_id uuid, p_type_id uuid, p_start date, p_end date, p_half boolean, p_exclude uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_leave_check(p_group_id uuid, p_member_id uuid, p_type_id uuid, p_start date, p_end date, p_half boolean, p_exclude uuid) TO service_role;

REVOKE ALL ON FUNCTION business.waves_company_leave_decide(p_group_id uuid, p_id uuid, p_approve boolean, p_note text) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_leave_decide(p_group_id uuid, p_id uuid, p_approve boolean, p_note text) TO service_role;
GRANT ALL ON FUNCTION business.waves_company_leave_decide(p_group_id uuid, p_id uuid, p_approve boolean, p_note text) TO authenticated;

REVOKE ALL ON FUNCTION business.waves_company_leave_remove(p_group_id uuid, p_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_leave_remove(p_group_id uuid, p_id uuid) TO service_role;
GRANT ALL ON FUNCTION business.waves_company_leave_remove(p_group_id uuid, p_id uuid) TO authenticated;

REVOKE ALL ON FUNCTION business.waves_company_leave_set(p_group_id uuid, p_id uuid, p_member_id uuid, p_start date, p_end date, p_half boolean, p_kind text, p_reason text, p_leave_type_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_leave_set(p_group_id uuid, p_id uuid, p_member_id uuid, p_start date, p_end date, p_half boolean, p_kind text, p_reason text, p_leave_type_id uuid) TO service_role;
GRANT ALL ON FUNCTION business.waves_company_leave_set(p_group_id uuid, p_id uuid, p_member_id uuid, p_start date, p_end date, p_half boolean, p_kind text, p_reason text, p_leave_type_id uuid) TO authenticated;

REVOKE ALL ON FUNCTION business.waves_company_leave_type_remove(p_group_id uuid, p_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_leave_type_remove(p_group_id uuid, p_id uuid) TO service_role;
GRANT ALL ON FUNCTION business.waves_company_leave_type_remove(p_group_id uuid, p_id uuid) TO authenticated;

REVOKE ALL ON FUNCTION business.waves_company_leave_type_set(p_group_id uuid, p_id uuid, p_name text, p_accrual numeric, p_carry boolean, p_carry_cap numeric, p_annual_cap numeric, p_paid boolean, p_allow_overdraw boolean, p_active boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_leave_type_set(p_group_id uuid, p_id uuid, p_name text, p_accrual numeric, p_carry boolean, p_carry_cap numeric, p_annual_cap numeric, p_paid boolean, p_allow_overdraw boolean, p_active boolean) TO service_role;
GRANT ALL ON FUNCTION business.waves_company_leave_type_set(p_group_id uuid, p_id uuid, p_name text, p_accrual numeric, p_carry boolean, p_carry_cap numeric, p_annual_cap numeric, p_paid boolean, p_allow_overdraw boolean, p_active boolean) TO authenticated;

REVOKE ALL ON FUNCTION business.waves_company_leave_types_seed(p_group_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_leave_types_seed(p_group_id uuid) TO service_role;

REVOKE ALL ON FUNCTION business.waves_company_leave_types_seed_trg() FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_leave_types_seed_trg() TO service_role;

REVOKE ALL ON FUNCTION business.waves_company_legacy_write_guard() FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_legacy_write_guard() TO service_role;

REVOKE ALL ON FUNCTION business.waves_company_lifecycle_guard() FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_lifecycle_guard() TO service_role;

REVOKE ALL ON FUNCTION business.waves_company_log_append_only() FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_log_append_only() TO service_role;

REVOKE ALL ON FUNCTION business.waves_company_logo_admin_only() FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_logo_admin_only() TO service_role;

REVOKE ALL ON FUNCTION business.waves_company_manager_ok(p_group_id uuid, p_member_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_manager_ok(p_group_id uuid, p_member_id uuid) TO service_role;
GRANT ALL ON FUNCTION business.waves_company_manager_ok(p_group_id uuid, p_member_id uuid) TO authenticated;

REVOKE ALL ON FUNCTION business.waves_company_market_owner(p_group_id uuid, p_write boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_market_owner(p_group_id uuid, p_write boolean) TO service_role;
GRANT ALL ON FUNCTION business.waves_company_market_owner(p_group_id uuid, p_write boolean) TO authenticated;

REVOKE ALL ON FUNCTION business.waves_company_member_add(p_group_id uuid, p_member_id uuid, p_data jsonb) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_member_add(p_group_id uuid, p_member_id uuid, p_data jsonb) TO service_role;
GRANT ALL ON FUNCTION business.waves_company_member_add(p_group_id uuid, p_member_id uuid, p_data jsonb) TO authenticated;

REVOKE ALL ON FUNCTION business.waves_company_member_assign(p_member_id uuid, p_manager_id uuid, p_reason text) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_member_assign(p_member_id uuid, p_manager_id uuid, p_reason text) TO service_role;
GRANT ALL ON FUNCTION business.waves_company_member_assign(p_member_id uuid, p_manager_id uuid, p_reason text) TO authenticated;

REVOKE ALL ON FUNCTION business.waves_company_member_name(p_member_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_member_name(p_member_id uuid) TO service_role;

REVOKE ALL ON FUNCTION business.waves_company_member_ok(p_group_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_member_ok(p_group_id uuid) TO service_role;
GRANT ALL ON FUNCTION business.waves_company_member_ok(p_group_id uuid) TO authenticated;

REVOKE ALL ON FUNCTION business.waves_company_member_projects_set(p_member_id uuid, p_project_ids uuid[]) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_member_projects_set(p_member_id uuid, p_project_ids uuid[]) TO service_role;
GRANT ALL ON FUNCTION business.waves_company_member_projects_set(p_member_id uuid, p_project_ids uuid[]) TO authenticated;

REVOKE ALL ON FUNCTION business.waves_company_member_rate_set(p_group_id uuid, p_member_id uuid, p_daily_rate_minor bigint, p_pay_type text, p_pay_amount_minor bigint, p_hourly_rate_minor bigint, p_ot_rate_minor bigint) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_member_rate_set(p_group_id uuid, p_member_id uuid, p_daily_rate_minor bigint, p_pay_type text, p_pay_amount_minor bigint, p_hourly_rate_minor bigint, p_ot_rate_minor bigint) TO service_role;
GRANT ALL ON FUNCTION business.waves_company_member_rate_set(p_group_id uuid, p_member_id uuid, p_daily_rate_minor bigint, p_pay_type text, p_pay_amount_minor bigint, p_hourly_rate_minor bigint, p_ot_rate_minor bigint) TO authenticated;

REVOKE ALL ON FUNCTION business.waves_company_membership_insert_guard() FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_membership_insert_guard() TO service_role;

REVOKE ALL ON FUNCTION business.waves_company_mileage_rate_set(p_group_id uuid, p_member_id uuid, p_rate_minor bigint) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_mileage_rate_set(p_group_id uuid, p_member_id uuid, p_rate_minor bigint) TO service_role;
GRANT ALL ON FUNCTION business.waves_company_mileage_rate_set(p_group_id uuid, p_member_id uuid, p_rate_minor bigint) TO authenticated;

REVOKE ALL ON FUNCTION business.waves_company_no_fold() FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_no_fold() TO service_role;

REVOKE ALL ON FUNCTION business.waves_company_no_vendor_entries() FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_no_vendor_entries() TO service_role;

REVOKE ALL ON FUNCTION business.waves_company_notify(p_group_id uuid, p_members uuid[], p_actor_member uuid, p_kind text, p_title text, p_body text, p_facts jsonb, p_key text, p_url text) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_notify(p_group_id uuid, p_members uuid[], p_actor_member uuid, p_kind text, p_title text, p_body text, p_facts jsonb, p_key text, p_url text) TO service_role;

REVOKE ALL ON FUNCTION business.waves_company_notify_trigger() FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_notify_trigger() TO service_role;

REVOKE ALL ON FUNCTION business.waves_company_orphan_delay() FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_orphan_delay() TO service_role;

REVOKE ALL ON FUNCTION business.waves_company_owner_erase_guard() FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_owner_erase_guard() TO service_role;

REVOKE ALL ON FUNCTION business.waves_company_owners(p_group_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_owners(p_group_id uuid) TO service_role;

REVOKE ALL ON FUNCTION business.waves_company_paid_guard() FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_paid_guard() TO service_role;

REVOKE ALL ON FUNCTION business.waves_company_paid_visible(p_group_id uuid, p_created_by uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_paid_visible(p_group_id uuid, p_created_by uuid) TO service_role;
GRANT ALL ON FUNCTION business.waves_company_paid_visible(p_group_id uuid, p_created_by uuid) TO authenticated;

REVOKE ALL ON FUNCTION business.waves_company_past_people(p_target_group uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_past_people(p_target_group uuid) TO service_role;
GRANT ALL ON FUNCTION business.waves_company_past_people(p_target_group uuid) TO authenticated;

REVOKE ALL ON FUNCTION business.waves_company_pay_columns_guard() FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_pay_columns_guard() TO service_role;

REVOKE ALL ON FUNCTION business.waves_company_people(p_group_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_people(p_group_id uuid) TO service_role;
GRANT ALL ON FUNCTION business.waves_company_people(p_group_id uuid) TO authenticated;

REVOKE ALL ON FUNCTION business.waves_company_phase3_entry_guard() FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_phase3_entry_guard() TO service_role;

REVOKE ALL ON FUNCTION business.waves_company_phase3_photo_guard() FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_phase3_photo_guard() TO service_role;

REVOKE ALL ON FUNCTION business.waves_company_phase3_settings_guard() FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_phase3_settings_guard() TO service_role;

REVOKE ALL ON FUNCTION business.waves_company_phase4_entry_guard() FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_phase4_entry_guard() TO service_role;

REVOKE ALL ON FUNCTION business.waves_company_phase4_member_guard() FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_phase4_member_guard() TO service_role;

REVOKE ALL ON FUNCTION business.waves_company_phase4_photo_guard() FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_phase4_photo_guard() TO service_role;

REVOKE ALL ON FUNCTION business.waves_company_plan(p_group_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_plan(p_group_id uuid) TO service_role;
GRANT ALL ON FUNCTION business.waves_company_plan(p_group_id uuid) TO authenticated;

REVOKE ALL ON FUNCTION business.waves_company_policies_set(p_group_id uuid, p_policies jsonb, p_expected_revision integer) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_policies_set(p_group_id uuid, p_policies jsonb, p_expected_revision integer) TO service_role;
GRANT ALL ON FUNCTION business.waves_company_policies_set(p_group_id uuid, p_policies jsonb, p_expected_revision integer) TO authenticated;

REVOKE ALL ON FUNCTION business.waves_company_pool_balance(p_group_id uuid, p_manager_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_pool_balance(p_group_id uuid, p_manager_id uuid) TO service_role;
GRANT ALL ON FUNCTION business.waves_company_pool_balance(p_group_id uuid, p_manager_id uuid) TO authenticated;

REVOKE ALL ON FUNCTION business.waves_company_pool_post(p_group_id uuid, p_entry_id uuid, p_manager_id uuid, p_kind text, p_amount_minor bigint, p_project_id uuid, p_occurred_on date, p_reason text) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_pool_post(p_group_id uuid, p_entry_id uuid, p_manager_id uuid, p_kind text, p_amount_minor bigint, p_project_id uuid, p_occurred_on date, p_reason text) TO service_role;
GRANT ALL ON FUNCTION business.waves_company_pool_post(p_group_id uuid, p_entry_id uuid, p_manager_id uuid, p_kind text, p_amount_minor bigint, p_project_id uuid, p_occurred_on date, p_reason text) TO authenticated;

REVOKE ALL ON FUNCTION business.waves_company_project_report(p_group_id uuid, p_from date, p_to date) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_project_report(p_group_id uuid, p_from date, p_to date) TO service_role;
GRANT ALL ON FUNCTION business.waves_company_project_report(p_group_id uuid, p_from date, p_to date) TO authenticated;

REVOKE ALL ON FUNCTION business.waves_company_project_set(p_group_id uuid, p_project_id uuid, p_data jsonb) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_project_set(p_group_id uuid, p_project_id uuid, p_data jsonb) TO service_role;
GRANT ALL ON FUNCTION business.waves_company_project_set(p_group_id uuid, p_project_id uuid, p_data jsonb) TO authenticated;

REVOKE ALL ON FUNCTION business.waves_company_project_visible(p_group_id uuid, p_project_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_project_visible(p_group_id uuid, p_project_id uuid) TO service_role;
GRANT ALL ON FUNCTION business.waves_company_project_visible(p_group_id uuid, p_project_id uuid) TO authenticated;

REVOKE ALL ON FUNCTION business.waves_company_rate_trusted(p_member uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_rate_trusted(p_member uuid) TO service_role;

REVOKE ALL ON FUNCTION business.waves_company_reimburse(p_group_id uuid, p_reimbursement_id uuid, p_member_id uuid, p_claims jsonb, p_adjustments jsonb, p_cutoff date, p_paid_on date, p_expected_amount_minor bigint, p_note text) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_reimburse(p_group_id uuid, p_reimbursement_id uuid, p_member_id uuid, p_claims jsonb, p_adjustments jsonb, p_cutoff date, p_paid_on date, p_expected_amount_minor bigint, p_note text) TO service_role;
GRANT ALL ON FUNCTION business.waves_company_reimburse(p_group_id uuid, p_reimbursement_id uuid, p_member_id uuid, p_claims jsonb, p_adjustments jsonb, p_cutoff date, p_paid_on date, p_expected_amount_minor bigint, p_note text) TO authenticated;

REVOKE ALL ON FUNCTION business.waves_company_reimburse_undo(p_reimbursement_id uuid, p_reason text) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_reimburse_undo(p_reimbursement_id uuid, p_reason text) TO service_role;
GRANT ALL ON FUNCTION business.waves_company_reimburse_undo(p_reimbursement_id uuid, p_reason text) TO authenticated;

REVOKE ALL ON FUNCTION business.waves_company_report(p_group_id uuid, p_category text, p_text text) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_report(p_group_id uuid, p_category text, p_text text) TO service_role;
GRANT ALL ON FUNCTION business.waves_company_report(p_group_id uuid, p_category text, p_text text) TO authenticated;

REVOKE ALL ON FUNCTION business.waves_company_restamp_on_assign() FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_restamp_on_assign() TO service_role;

REVOKE ALL ON FUNCTION business.waves_company_review_guard() FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_review_guard() TO service_role;

REVOKE ALL ON FUNCTION business.waves_company_second_approval_set(p_group_id uuid, p_enabled boolean, p_threshold_minor bigint) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_second_approval_set(p_group_id uuid, p_enabled boolean, p_threshold_minor bigint) TO service_role;
GRANT ALL ON FUNCTION business.waves_company_second_approval_set(p_group_id uuid, p_enabled boolean, p_threshold_minor bigint) TO authenticated;

REVOKE ALL ON FUNCTION business.waves_company_second_owner_required(r business.company_entries) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_second_owner_required(r business.company_entries) TO service_role;

REVOKE ALL ON FUNCTION business.waves_company_set_two_step(p_group_id uuid, p_on boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_set_two_step(p_group_id uuid, p_on boolean) TO service_role;
GRANT ALL ON FUNCTION business.waves_company_set_two_step(p_group_id uuid, p_on boolean) TO authenticated;

REVOKE ALL ON FUNCTION business.waves_company_settings_set(p_group_id uuid, p_default_daily_rate_minor bigint, p_approvals_enabled boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_settings_set(p_group_id uuid, p_default_daily_rate_minor bigint, p_approvals_enabled boolean) TO service_role;
GRANT ALL ON FUNCTION business.waves_company_settings_set(p_group_id uuid, p_default_daily_rate_minor bigint, p_approvals_enabled boolean) TO authenticated;

REVOKE ALL ON FUNCTION business.waves_company_slot_apply(p_event_id text, p_type text, p_app_user_id text, p_event_at timestamp with time zone, p_action jsonb) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_slot_apply(p_event_id text, p_type text, p_app_user_id text, p_event_at timestamp with time zone, p_action jsonb) TO service_role;

REVOKE ALL ON FUNCTION business.waves_company_slot_claim(p_profile_id uuid, p_group_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_slot_claim(p_profile_id uuid, p_group_id uuid) TO service_role;

REVOKE ALL ON FUNCTION business.waves_company_slot_guard() FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_slot_guard() TO service_role;

REVOKE ALL ON FUNCTION business.waves_company_slot_lapse_sync(p_group_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_slot_lapse_sync(p_group_id uuid) TO service_role;

REVOKE ALL ON FUNCTION business.waves_company_slot_renew(p_group_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_slot_renew(p_group_id uuid) TO service_role;
GRANT ALL ON FUNCTION business.waves_company_slot_renew(p_group_id uuid) TO authenticated;

REVOKE ALL ON FUNCTION business.waves_company_slot_status() FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_slot_status() TO service_role;
GRANT ALL ON FUNCTION business.waves_company_slot_status() TO authenticated;

REVOKE ALL ON FUNCTION business.waves_company_storage_pack_apply(p_event_id text, p_type text, p_app_user_id text, p_event_at timestamp with time zone, p_action jsonb) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_storage_pack_apply(p_event_id text, p_type text, p_app_user_id text, p_event_at timestamp with time zone, p_action jsonb) TO service_role;

REVOKE ALL ON FUNCTION business.waves_company_storage_profile_cleanup() FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_storage_profile_cleanup() TO service_role;

REVOKE ALL ON FUNCTION business.waves_company_storage_quota(p_group_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_storage_quota(p_group_id uuid) TO service_role;

REVOKE ALL ON FUNCTION business.waves_company_storage_usage(p_group_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_storage_usage(p_group_id uuid) TO service_role;
GRANT ALL ON FUNCTION business.waves_company_storage_usage(p_group_id uuid) TO authenticated;

REVOKE ALL ON FUNCTION business.waves_company_storage_write(p_profile_id uuid, p_group_id uuid, p_path text, p_bytes bigint, p_content_type text, p_commit boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_storage_write(p_profile_id uuid, p_group_id uuid, p_path text, p_bytes bigint, p_content_type text, p_commit boolean) TO service_role;

REVOKE ALL ON FUNCTION business.waves_company_storage_write_entry(p_profile_id uuid, p_group_id uuid, p_path text, p_bytes bigint, p_content_type text, p_commit boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_storage_write_entry(p_profile_id uuid, p_group_id uuid, p_path text, p_bytes bigint, p_content_type text, p_commit boolean) TO service_role;

REVOKE ALL ON FUNCTION business.waves_company_tag_add(p_group_id uuid, p_key text, p_label text, p_unit text) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_tag_add(p_group_id uuid, p_key text, p_label text, p_unit text) TO service_role;
GRANT ALL ON FUNCTION business.waves_company_tag_add(p_group_id uuid, p_key text, p_label text, p_unit text) TO authenticated;

REVOKE ALL ON FUNCTION business.waves_company_tags_guard() FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_tags_guard() TO service_role;

REVOKE ALL ON FUNCTION business.waves_company_tags_set(p_group_id uuid, p_tags jsonb, p_industry text) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_tags_set(p_group_id uuid, p_tags jsonb, p_industry text) TO service_role;
GRANT ALL ON FUNCTION business.waves_company_tags_set(p_group_id uuid, p_tags jsonb, p_industry text) TO authenticated;

REVOKE ALL ON FUNCTION business.waves_company_tags_valid(p_tags jsonb) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_tags_valid(p_tags jsonb) TO service_role;
GRANT ALL ON FUNCTION business.waves_company_tags_valid(p_tags jsonb) TO authenticated;

REVOKE ALL ON FUNCTION business.waves_company_task_cancel_upload(p_task_id uuid, p_path text, p_profile_id uuid, p_pending_only boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_task_cancel_upload(p_task_id uuid, p_path text, p_profile_id uuid, p_pending_only boolean) TO service_role;

REVOKE ALL ON FUNCTION business.waves_company_task_helpers_clean() FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_task_helpers_clean() TO service_role;

REVOKE ALL ON FUNCTION business.waves_company_task_id_guard() FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_task_id_guard() TO service_role;

REVOKE ALL ON FUNCTION business.waves_company_task_image_cleanup() FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_task_image_cleanup() TO service_role;

REVOKE ALL ON FUNCTION business.waves_company_task_photo_actor(p_task_id uuid, p_profile_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_task_photo_actor(p_task_id uuid, p_profile_id uuid) TO service_role;

REVOKE ALL ON FUNCTION business.waves_company_task_photo_restamp() FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_task_photo_restamp() TO service_role;

REVOKE ALL ON FUNCTION business.waves_company_task_seq() FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_task_seq() TO service_role;

REVOKE ALL ON FUNCTION business.waves_company_task_storage_write(p_profile_id uuid, p_group_id uuid, p_path text, p_bytes bigint, p_content_type text, p_commit boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_task_storage_write(p_profile_id uuid, p_group_id uuid, p_path text, p_bytes bigint, p_content_type text, p_commit boolean) TO service_role;

REVOKE ALL ON FUNCTION business.waves_company_team(p_group_id uuid, p_member_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_team(p_group_id uuid, p_member_id uuid) TO service_role;
GRANT ALL ON FUNCTION business.waves_company_team(p_group_id uuid, p_member_id uuid) TO authenticated;

REVOKE ALL ON FUNCTION business.waves_company_ticket_can(p_group_id uuid, p_assignee uuid, p_created_by uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_ticket_can(p_group_id uuid, p_assignee uuid, p_created_by uuid) TO service_role;
GRANT ALL ON FUNCTION business.waves_company_ticket_can(p_group_id uuid, p_assignee uuid, p_created_by uuid) TO authenticated;

REVOKE ALL ON FUNCTION business.waves_company_ticket_comment_add(p_group_id uuid, p_event_id uuid, p_ticket_id uuid, p_body text) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_ticket_comment_add(p_group_id uuid, p_event_id uuid, p_ticket_id uuid, p_body text) TO service_role;
GRANT ALL ON FUNCTION business.waves_company_ticket_comment_add(p_group_id uuid, p_event_id uuid, p_ticket_id uuid, p_body text) TO authenticated;

REVOKE ALL ON FUNCTION business.waves_company_ticket_remove(p_ticket_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_ticket_remove(p_ticket_id uuid) TO service_role;
GRANT ALL ON FUNCTION business.waves_company_ticket_remove(p_ticket_id uuid) TO authenticated;

REVOKE ALL ON FUNCTION business.waves_company_ticket_restamp() FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_ticket_restamp() TO service_role;

REVOKE ALL ON FUNCTION business.waves_company_ticket_set(p_group_id uuid, p_ticket_id uuid, p_data jsonb) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_ticket_set(p_group_id uuid, p_ticket_id uuid, p_data jsonb) TO service_role;
GRANT ALL ON FUNCTION business.waves_company_ticket_set(p_group_id uuid, p_ticket_id uuid, p_data jsonb) TO authenticated;

REVOKE ALL ON FUNCTION business.waves_company_ticket_status(p_ticket_id uuid, p_status text, p_note text) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_ticket_status(p_ticket_id uuid, p_status text, p_note text) TO service_role;
GRANT ALL ON FUNCTION business.waves_company_ticket_status(p_ticket_id uuid, p_status text, p_note text) TO authenticated;

REVOKE ALL ON FUNCTION business.waves_company_ticket_visible(p_group_id uuid, p_ticket_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_ticket_visible(p_group_id uuid, p_ticket_id uuid) TO service_role;
GRANT ALL ON FUNCTION business.waves_company_ticket_visible(p_group_id uuid, p_ticket_id uuid) TO authenticated;

REVOKE ALL ON FUNCTION business.waves_company_two_step_overview(p_group_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_two_step_overview(p_group_id uuid) TO service_role;
GRANT ALL ON FUNCTION business.waves_company_two_step_overview(p_group_id uuid) TO authenticated;

REVOKE ALL ON FUNCTION business.waves_company_type_guard() FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_type_guard() TO service_role;

REVOKE ALL ON FUNCTION business.waves_company_undo_allowed(p_group_id uuid, p_member_id uuid, p_created_by uuid, p_created_at timestamp with time zone, p_actor uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_undo_allowed(p_group_id uuid, p_member_id uuid, p_created_by uuid, p_created_at timestamp with time zone, p_actor uuid) TO service_role;

REVOKE ALL ON FUNCTION business.waves_company_vendor_bill_fields(p_group_id uuid, p_data jsonb, OUT v_invoice text, OUT v_project uuid, OUT v_due date) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_vendor_bill_fields(p_group_id uuid, p_data jsonb, OUT v_invoice text, OUT v_project uuid, OUT v_due date) TO service_role;

REVOKE ALL ON FUNCTION business.waves_company_vendor_cancel_upload(p_entry_id uuid, p_path text, p_profile_id uuid, p_pending_only boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_vendor_cancel_upload(p_entry_id uuid, p_path text, p_profile_id uuid, p_pending_only boolean) TO service_role;

REVOKE ALL ON FUNCTION business.waves_company_vendor_categories_sync() FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_vendor_categories_sync() TO service_role;

REVOKE ALL ON FUNCTION business.waves_company_vendor_details_set(p_group_id uuid, p_vendor_id uuid, p_data jsonb) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_vendor_details_set(p_group_id uuid, p_vendor_id uuid, p_data jsonb) TO service_role;
GRANT ALL ON FUNCTION business.waves_company_vendor_details_set(p_group_id uuid, p_vendor_id uuid, p_data jsonb) TO authenticated;

REVOKE ALL ON FUNCTION business.waves_company_vendor_entry_bounds_guard() FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_vendor_entry_bounds_guard() TO service_role;

REVOKE ALL ON FUNCTION business.waves_company_vendor_entry_create(p_group_id uuid, p_entry_id uuid, p_vendor_id uuid, p_kind text, p_data jsonb) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_vendor_entry_create(p_group_id uuid, p_entry_id uuid, p_vendor_id uuid, p_kind text, p_data jsonb) TO service_role;
GRANT ALL ON FUNCTION business.waves_company_vendor_entry_create(p_group_id uuid, p_entry_id uuid, p_vendor_id uuid, p_kind text, p_data jsonb) TO authenticated;

REVOKE ALL ON FUNCTION business.waves_company_vendor_entry_dispute(p_entry_id uuid, p_note text) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_vendor_entry_dispute(p_entry_id uuid, p_note text) TO service_role;
GRANT ALL ON FUNCTION business.waves_company_vendor_entry_dispute(p_entry_id uuid, p_note text) TO authenticated;

REVOKE ALL ON FUNCTION business.waves_company_vendor_entry_id_guard() FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_vendor_entry_id_guard() TO service_role;

REVOKE ALL ON FUNCTION business.waves_company_vendor_entry_image_cleanup() FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_vendor_entry_image_cleanup() TO service_role;

REVOKE ALL ON FUNCTION business.waves_company_vendor_entry_received(p_entry_id uuid, p_received boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_vendor_entry_received(p_entry_id uuid, p_received boolean) TO service_role;
GRANT ALL ON FUNCTION business.waves_company_vendor_entry_received(p_entry_id uuid, p_received boolean) TO authenticated;

REVOKE ALL ON FUNCTION business.waves_company_vendor_entry_remind(p_entry_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_vendor_entry_remind(p_entry_id uuid) TO service_role;
GRANT ALL ON FUNCTION business.waves_company_vendor_entry_remind(p_entry_id uuid) TO authenticated;

REVOKE ALL ON FUNCTION business.waves_company_vendor_entry_reply(p_entry_id uuid, p_note text) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_vendor_entry_reply(p_entry_id uuid, p_note text) TO service_role;
GRANT ALL ON FUNCTION business.waves_company_vendor_entry_reply(p_entry_id uuid, p_note text) TO authenticated;

REVOKE ALL ON FUNCTION business.waves_company_vendor_entry_review(p_entry_id uuid, p_to text, p_note text, p_version integer) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_vendor_entry_review(p_entry_id uuid, p_to text, p_note text, p_version integer) TO service_role;
GRANT ALL ON FUNCTION business.waves_company_vendor_entry_review(p_entry_id uuid, p_to text, p_note text, p_version integer) TO authenticated;

REVOKE ALL ON FUNCTION business.waves_company_vendor_entry_update(p_entry_id uuid, p_data jsonb, p_version integer) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_vendor_entry_update(p_entry_id uuid, p_data jsonb, p_version integer) TO service_role;
GRANT ALL ON FUNCTION business.waves_company_vendor_entry_update(p_entry_id uuid, p_data jsonb, p_version integer) TO authenticated;

REVOKE ALL ON FUNCTION business.waves_company_vendor_entry_void(p_entry_id uuid, p_reason text) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_vendor_entry_void(p_entry_id uuid, p_reason text) TO service_role;
GRANT ALL ON FUNCTION business.waves_company_vendor_entry_void(p_entry_id uuid, p_reason text) TO authenticated;

REVOKE ALL ON FUNCTION business.waves_company_vendor_invite(p_vendor_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_vendor_invite(p_vendor_id uuid) TO service_role;
GRANT ALL ON FUNCTION business.waves_company_vendor_invite(p_vendor_id uuid) TO authenticated;

REVOKE ALL ON FUNCTION business.waves_company_vendor_login_erased() FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_vendor_login_erased() TO service_role;

REVOKE ALL ON FUNCTION business.waves_company_vendor_login_left() FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_vendor_login_left() TO service_role;

REVOKE ALL ON FUNCTION business.waves_company_vendor_open_bills(p_group_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_vendor_open_bills(p_group_id uuid) TO service_role;

REVOKE ALL ON FUNCTION business.waves_company_vendor_order_no() FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_vendor_order_no() TO service_role;

REVOKE ALL ON FUNCTION business.waves_company_vendor_order_set(p_group_id uuid, p_order_id uuid, p_vendor_id uuid, p_data jsonb) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_vendor_order_set(p_group_id uuid, p_order_id uuid, p_vendor_id uuid, p_data jsonb) TO service_role;
GRANT ALL ON FUNCTION business.waves_company_vendor_order_set(p_group_id uuid, p_order_id uuid, p_vendor_id uuid, p_data jsonb) TO authenticated;

REVOKE ALL ON FUNCTION business.waves_company_vendor_order_status(p_order_id uuid, p_to text) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_vendor_order_status(p_order_id uuid, p_to text) TO service_role;
GRANT ALL ON FUNCTION business.waves_company_vendor_order_status(p_order_id uuid, p_to text) TO authenticated;

REVOKE ALL ON FUNCTION business.waves_company_vendor_photo_actor(p_entry_id uuid, p_profile_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_vendor_photo_actor(p_entry_id uuid, p_profile_id uuid) TO service_role;

REVOKE ALL ON FUNCTION business.waves_company_vendor_receipt_no() FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_vendor_receipt_no() TO service_role;

REVOKE ALL ON FUNCTION business.waves_company_vendor_reminder_rows(p_group_id uuid, p_day date) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_vendor_reminder_rows(p_group_id uuid, p_day date) TO service_role;

REVOKE ALL ON FUNCTION business.waves_company_vendor_remove(p_vendor_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_vendor_remove(p_vendor_id uuid) TO service_role;
GRANT ALL ON FUNCTION business.waves_company_vendor_remove(p_vendor_id uuid) TO authenticated;

REVOKE ALL ON FUNCTION business.waves_company_vendor_role(p_group_id uuid, OUT v_me uuid, OUT v_role text) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_vendor_role(p_group_id uuid, OUT v_me uuid, OUT v_role text) TO service_role;

REVOKE ALL ON FUNCTION business.waves_company_vendor_set(p_group_id uuid, p_vendor_id uuid, p_data jsonb) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_vendor_set(p_group_id uuid, p_vendor_id uuid, p_data jsonb) TO service_role;
GRANT ALL ON FUNCTION business.waves_company_vendor_set(p_group_id uuid, p_vendor_id uuid, p_data jsonb) TO authenticated;

REVOKE ALL ON FUNCTION business.waves_company_vendor_storage_write(p_profile_id uuid, p_group_id uuid, p_path text, p_bytes bigint, p_content_type text, p_commit boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_vendor_storage_write(p_profile_id uuid, p_group_id uuid, p_path text, p_bytes bigint, p_content_type text, p_commit boolean) TO service_role;

REVOKE ALL ON FUNCTION business.waves_company_vendor_visible(p_group_id uuid, p_vendor_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_vendor_visible(p_group_id uuid, p_vendor_id uuid) TO service_role;
GRANT ALL ON FUNCTION business.waves_company_vendor_visible(p_group_id uuid, p_vendor_id uuid) TO authenticated;

REVOKE ALL ON FUNCTION business.waves_company_wage_due_pay(p_group_id uuid, p_entry_id uuid, p_member_id uuid, p_amount bigint, p_paid_on date, p_note text) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_wage_due_pay(p_group_id uuid, p_entry_id uuid, p_member_id uuid, p_amount bigint, p_paid_on date, p_note text) TO service_role;
GRANT ALL ON FUNCTION business.waves_company_wage_due_pay(p_group_id uuid, p_entry_id uuid, p_member_id uuid, p_amount bigint, p_paid_on date, p_note text) TO authenticated;

REVOKE ALL ON FUNCTION business.waves_company_wage_pay(p_group_id uuid, p_run_id uuid, p_period_start date, p_period_end date, p_paid_on date, p_lines jsonb) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_wage_pay(p_group_id uuid, p_run_id uuid, p_period_start date, p_period_end date, p_paid_on date, p_lines jsonb) TO service_role;
GRANT ALL ON FUNCTION business.waves_company_wage_pay(p_group_id uuid, p_run_id uuid, p_period_start date, p_period_end date, p_paid_on date, p_lines jsonb) TO authenticated;

REVOKE ALL ON FUNCTION business.waves_company_wage_undo(p_run_id uuid, p_member_id uuid, p_reason text) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_wage_undo(p_run_id uuid, p_member_id uuid, p_reason text) TO service_role;
GRANT ALL ON FUNCTION business.waves_company_wage_undo(p_run_id uuid, p_member_id uuid, p_reason text) TO authenticated;

REVOKE ALL ON FUNCTION business.waves_company_work_helpers_set(p_group_id uuid, p_task_id uuid, p_helper_ids uuid[]) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_work_helpers_set(p_group_id uuid, p_task_id uuid, p_helper_ids uuid[]) TO service_role;
GRANT ALL ON FUNCTION business.waves_company_work_helpers_set(p_group_id uuid, p_task_id uuid, p_helper_ids uuid[]) TO authenticated;

REVOKE ALL ON FUNCTION business.waves_company_work_priority_set(p_group_id uuid, p_task_id uuid, p_priority text) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_work_priority_set(p_group_id uuid, p_task_id uuid, p_priority text) TO service_role;
GRANT ALL ON FUNCTION business.waves_company_work_priority_set(p_group_id uuid, p_task_id uuid, p_priority text) TO authenticated;

REVOKE ALL ON FUNCTION business.waves_company_work_remove(p_group_id uuid, p_task_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_work_remove(p_group_id uuid, p_task_id uuid) TO service_role;
GRANT ALL ON FUNCTION business.waves_company_work_remove(p_group_id uuid, p_task_id uuid) TO authenticated;

REVOKE ALL ON FUNCTION business.waves_company_work_set(p_group_id uuid, p_task_id uuid, p_member_id uuid, p_day date, p_title text, p_project_id uuid, p_status text, p_blocked_reason text, p_note text) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_work_set(p_group_id uuid, p_task_id uuid, p_member_id uuid, p_day date, p_title text, p_project_id uuid, p_status text, p_blocked_reason text, p_note text) TO service_role;
GRANT ALL ON FUNCTION business.waves_company_work_set(p_group_id uuid, p_task_id uuid, p_member_id uuid, p_day date, p_title text, p_project_id uuid, p_status text, p_blocked_reason text, p_note text) TO authenticated;

REVOKE ALL ON FUNCTION business.waves_company_work_set(p_group_id uuid, p_task_id uuid, p_member_id uuid, p_day date, p_title text, p_project_id uuid, p_status text, p_blocked_reason text, p_note text, p_due_time time without time zone) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_work_set(p_group_id uuid, p_task_id uuid, p_member_id uuid, p_day date, p_title text, p_project_id uuid, p_status text, p_blocked_reason text, p_note text, p_due_time time without time zone) TO service_role;
GRANT ALL ON FUNCTION business.waves_company_work_set(p_group_id uuid, p_task_id uuid, p_member_id uuid, p_day date, p_title text, p_project_id uuid, p_status text, p_blocked_reason text, p_note text, p_due_time time without time zone) TO authenticated;

REVOKE ALL ON FUNCTION business.waves_company_work_set(p_group_id uuid, p_task_id uuid, p_member_id uuid, p_day date, p_title text, p_project_id uuid, p_status text, p_blocked_reason text, p_note text, p_due_time time without time zone, p_client_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_company_work_set(p_group_id uuid, p_task_id uuid, p_member_id uuid, p_day date, p_title text, p_project_id uuid, p_status text, p_blocked_reason text, p_note text, p_due_time time without time zone, p_client_id uuid) TO service_role;
GRANT ALL ON FUNCTION business.waves_company_work_set(p_group_id uuid, p_task_id uuid, p_member_id uuid, p_day date, p_title text, p_project_id uuid, p_status text, p_blocked_reason text, p_note text, p_due_time time without time zone, p_client_id uuid) TO authenticated;

REVOKE ALL ON FUNCTION business.waves_consume_invite(p_invite_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_consume_invite(p_invite_id uuid) TO service_role;

REVOKE ALL ON FUNCTION business.waves_create_group(p_name text, p_type text, p_currency character, p_emoji text, p_simplify boolean, p_group_id uuid, p_photo_path text, p_country character, p_creator_member_id uuid, p_company_default_daily_rate_minor bigint) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_create_group(p_name text, p_type text, p_currency character, p_emoji text, p_simplify boolean, p_group_id uuid, p_photo_path text, p_country character, p_creator_member_id uuid, p_company_default_daily_rate_minor bigint) TO service_role;
GRANT ALL ON FUNCTION business.waves_create_group(p_name text, p_type text, p_currency character, p_emoji text, p_simplify boolean, p_group_id uuid, p_photo_path text, p_country character, p_creator_member_id uuid, p_company_default_daily_rate_minor bigint) TO authenticated;

REVOKE ALL ON FUNCTION business.waves_decide_member_claim(p_claim_id uuid, p_approve boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_decide_member_claim(p_claim_id uuid, p_approve boolean) TO service_role;
GRANT ALL ON FUNCTION business.waves_decide_member_claim(p_claim_id uuid, p_approve boolean) TO authenticated;

REVOKE ALL ON FUNCTION business.waves_decide_member_link(p_request_id uuid, p_accept boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_decide_member_link(p_request_id uuid, p_accept boolean) TO service_role;
GRANT ALL ON FUNCTION business.waves_decide_member_link(p_request_id uuid, p_accept boolean) TO authenticated;

REVOKE ALL ON FUNCTION business.waves_delete_group(p_group_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_delete_group(p_group_id uuid) TO service_role;
GRANT ALL ON FUNCTION business.waves_delete_group(p_group_id uuid) TO authenticated;

REVOKE ALL ON FUNCTION business.waves_ensure_group_join_token(p_group_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_ensure_group_join_token(p_group_id uuid) TO service_role;
GRANT ALL ON FUNCTION business.waves_ensure_group_join_token(p_group_id uuid) TO authenticated;

REVOKE ALL ON FUNCTION business.waves_finish_email(p_results jsonb) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_finish_email(p_results jsonb) TO service_role;

REVOKE ALL ON FUNCTION business.waves_finish_push(p_delivered uuid[], p_failed uuid[], p_revoke text[]) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_finish_push(p_delivered uuid[], p_failed uuid[], p_revoke text[]) TO service_role;

REVOKE ALL ON FUNCTION business.waves_fold_member_into(p_from_member_id uuid, p_into_member_id uuid, p_actor_member_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_fold_member_into(p_from_member_id uuid, p_into_member_id uuid, p_actor_member_id uuid) TO service_role;

REVOKE ALL ON FUNCTION business.waves_group_invites(p_group_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_group_invites(p_group_id uuid) TO service_role;
GRANT ALL ON FUNCTION business.waves_group_invites(p_group_id uuid) TO authenticated;

REVOKE ALL ON FUNCTION business.waves_group_is_paid(p_group_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_group_is_paid(p_group_id uuid) TO service_role;

REVOKE ALL ON FUNCTION business.waves_group_member_claims(p_group_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_group_member_claims(p_group_id uuid) TO service_role;
GRANT ALL ON FUNCTION business.waves_group_member_claims(p_group_id uuid) TO authenticated;

REVOKE ALL ON FUNCTION business.waves_group_member_links(p_group_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_group_member_links(p_group_id uuid) TO service_role;
GRANT ALL ON FUNCTION business.waves_group_member_links(p_group_id uuid) TO authenticated;

REVOKE ALL ON FUNCTION business.waves_group_two_step_fanout() FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_group_two_step_fanout() TO service_role;

REVOKE ALL ON FUNCTION business.waves_guard_demo_invites() FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_guard_demo_invites() TO service_role;

REVOKE ALL ON FUNCTION business.waves_guard_demo_members() FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_guard_demo_members() TO service_role;

REVOKE ALL ON FUNCTION business.waves_guard_group_columns() FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_guard_group_columns() TO service_role;

REVOKE ALL ON FUNCTION business.waves_guard_invite_insert() FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_guard_invite_insert() TO service_role;

REVOKE ALL ON FUNCTION business.waves_guard_member_employment_type() FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_guard_member_employment_type() TO service_role;

REVOKE ALL ON FUNCTION business.waves_guard_membership_columns() FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_guard_membership_columns() TO service_role;

REVOKE ALL ON FUNCTION business.waves_is_company(p_group_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_is_company(p_group_id uuid) TO service_role;
GRANT ALL ON FUNCTION business.waves_is_company(p_group_id uuid) TO authenticated;

REVOKE ALL ON FUNCTION business.waves_invite_attempt(p_subject text, p_token_hash text, p_limit integer, p_miss_limit integer, p_window_seconds integer) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_invite_attempt(p_subject text, p_token_hash text, p_limit integer, p_miss_limit integer, p_window_seconds integer) TO service_role;

REVOKE ALL ON FUNCTION business.waves_join_via_invite(p_invite_id uuid, p_profile_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_join_via_invite(p_invite_id uuid, p_profile_id uuid) TO service_role;

REVOKE ALL ON FUNCTION business.waves_join_via_invite_base(p_invite_id uuid, p_profile_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_join_via_invite_base(p_invite_id uuid, p_profile_id uuid) TO service_role;

REVOKE ALL ON FUNCTION business.waves_log_group_changes() FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_log_group_changes() TO service_role;

REVOKE ALL ON FUNCTION business.waves_log_member_changes() FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_log_member_changes() TO service_role;

GRANT ALL ON FUNCTION business.waves_mark_notifications_read(p_ids uuid[]) TO authenticated;

REVOKE ALL ON FUNCTION business.waves_member_has_history(p_member_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_member_has_history(p_member_id uuid) TO service_role;

REVOKE ALL ON FUNCTION business.waves_member_link_candidates(p_group_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_member_link_candidates(p_group_id uuid) TO service_role;
GRANT ALL ON FUNCTION business.waves_member_link_candidates(p_group_id uuid) TO authenticated;

REVOKE ALL ON FUNCTION business.waves_member_two_step_copy() FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_member_two_step_copy() TO service_role;

REVOKE ALL ON FUNCTION business.waves_merge_member_into(p_member_id uuid, p_into_member_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_merge_member_into(p_member_id uuid, p_into_member_id uuid) TO service_role;
GRANT ALL ON FUNCTION business.waves_merge_member_into(p_member_id uuid, p_into_member_id uuid) TO authenticated;

REVOKE ALL ON FUNCTION business.waves_my_agent_writes(p_limit integer) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_my_agent_writes(p_limit integer) TO service_role;
GRANT ALL ON FUNCTION business.waves_my_agent_writes(p_limit integer) TO authenticated;

REVOKE ALL ON FUNCTION business.waves_my_member_claims() FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_my_member_claims() TO service_role;
GRANT ALL ON FUNCTION business.waves_my_member_claims() TO authenticated;

GRANT ALL ON FUNCTION business.waves_my_member_id(p_group_id uuid) TO anon;
GRANT ALL ON FUNCTION business.waves_my_member_id(p_group_id uuid) TO authenticated;

REVOKE ALL ON FUNCTION business.waves_my_member_id_for(p_group_id uuid, p_profile_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_my_member_id_for(p_group_id uuid, p_profile_id uuid) TO service_role;
GRANT ALL ON FUNCTION business.waves_my_member_id_for(p_group_id uuid, p_profile_id uuid) TO authenticated;

REVOKE ALL ON FUNCTION business.waves_my_member_links() FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_my_member_links() TO service_role;
GRANT ALL ON FUNCTION business.waves_my_member_links() TO authenticated;

REVOKE ALL ON FUNCTION business.waves_my_pack_company() FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_my_pack_company() TO service_role;
GRANT ALL ON FUNCTION business.waves_my_pack_company() TO authenticated;

REVOKE ALL ON FUNCTION business.waves_my_storage_usage() FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_my_storage_usage() TO service_role;
GRANT ALL ON FUNCTION business.waves_my_storage_usage() TO authenticated;

REVOKE ALL ON FUNCTION business.waves_new_group_join_token(p_group_id uuid, p_revoke_existing boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_new_group_join_token(p_group_id uuid, p_revoke_existing boolean) TO service_role;

REVOKE ALL ON FUNCTION business.waves_next_group_seq(p_group_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_next_group_seq(p_group_id uuid) TO service_role;

REVOKE ALL ON FUNCTION business.waves_notify(p_profile_id uuid, p_group_id uuid, p_kind text, p_title text, p_body text, p_deep_link text, p_payload jsonb, p_dedupe_key text) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_notify(p_profile_id uuid, p_group_id uuid, p_kind text, p_title text, p_body text, p_deep_link text, p_payload jsonb, p_dedupe_key text) TO service_role;

REVOKE ALL ON FUNCTION business.waves_notify_member_joined(p_group_id uuid, p_member_id uuid, p_profile_id uuid, p_claimed boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_notify_member_joined(p_group_id uuid, p_member_id uuid, p_profile_id uuid, p_claimed boolean) TO service_role;

REVOKE ALL ON FUNCTION business.waves_placeholder_is_contact_of(p_member_id uuid, p_profile_id uuid, p_invite_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_placeholder_is_contact_of(p_member_id uuid, p_profile_id uuid, p_invite_id uuid) TO service_role;

REVOKE ALL ON FUNCTION business.waves_profile_touch_memberships() FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_profile_touch_memberships() TO service_role;

REVOKE ALL ON FUNCTION business.waves_profiles_share_group(p_a uuid, p_b uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_profiles_share_group(p_a uuid, p_b uuid) TO service_role;

REVOKE ALL ON FUNCTION business.waves_promote_on_last_admin_exit() FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_promote_on_last_admin_exit() TO service_role;

REVOKE ALL ON FUNCTION business.waves_purge_deleted_groups(p_limit integer) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_purge_deleted_groups(p_limit integer) TO service_role;

REVOKE ALL ON FUNCTION business.waves_record_agent_write(p_action text, p_group_id uuid, p_object_id uuid, p_amount_minor bigint, p_currency character) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_record_agent_write(p_action text, p_group_id uuid, p_object_id uuid, p_amount_minor bigint, p_currency character) TO service_role;
GRANT ALL ON FUNCTION business.waves_record_agent_write(p_action text, p_group_id uuid, p_object_id uuid, p_amount_minor bigint, p_currency character) TO authenticated;

REVOKE ALL ON FUNCTION business.waves_record_email_event(p_resend_email_id text, p_event text, p_address text, p_payload jsonb) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_record_email_event(p_resend_email_id text, p_event text, p_address text, p_payload jsonb) TO service_role;

REVOKE ALL ON FUNCTION business.waves_referral_try_qualify(p_referee uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_referral_try_qualify(p_referee uuid) TO service_role;

REVOKE ALL ON FUNCTION business.waves_remove_company_entry_image(p_attachment_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_remove_company_entry_image(p_attachment_id uuid) TO service_role;
GRANT ALL ON FUNCTION business.waves_remove_company_entry_image(p_attachment_id uuid) TO authenticated;

REVOKE ALL ON FUNCTION business.waves_remove_company_task_image(p_attachment_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_remove_company_task_image(p_attachment_id uuid) TO service_role;
GRANT ALL ON FUNCTION business.waves_remove_company_task_image(p_attachment_id uuid) TO authenticated;

REVOKE ALL ON FUNCTION business.waves_remove_company_vendor_entry_image(p_attachment_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_remove_company_vendor_entry_image(p_attachment_id uuid) TO service_role;
GRANT ALL ON FUNCTION business.waves_remove_company_vendor_entry_image(p_attachment_id uuid) TO authenticated;

REVOKE ALL ON FUNCTION business.waves_remove_member(p_member_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_remove_member(p_member_id uuid) TO service_role;
GRANT ALL ON FUNCTION business.waves_remove_member(p_member_id uuid) TO authenticated;

REVOKE ALL ON FUNCTION business.waves_request_member_claim(p_group_id uuid, p_member_id uuid, p_profile_id uuid, p_name text, p_invite_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_request_member_claim(p_group_id uuid, p_member_id uuid, p_profile_id uuid, p_name text, p_invite_id uuid) TO service_role;

REVOKE ALL ON FUNCTION business.waves_request_member_link(p_member_id uuid, p_target_profile_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_request_member_link(p_member_id uuid, p_target_profile_id uuid) TO service_role;
GRANT ALL ON FUNCTION business.waves_request_member_link(p_member_id uuid, p_target_profile_id uuid) TO authenticated;

REVOKE ALL ON FUNCTION business.waves_require_committed_object(p_logical_bucket text, p_path text) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_require_committed_object(p_logical_bucket text, p_path text) TO service_role;

REVOKE ALL ON FUNCTION business.waves_reset_group_join_token(p_group_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_reset_group_join_token(p_group_id uuid) TO service_role;
GRANT ALL ON FUNCTION business.waves_reset_group_join_token(p_group_id uuid) TO authenticated;

REVOKE ALL ON FUNCTION business.waves_set_member_role(p_member_id uuid, p_role text) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_set_member_role(p_member_id uuid, p_role text) TO service_role;
GRANT ALL ON FUNCTION business.waves_set_member_role(p_member_id uuid, p_role text) TO authenticated;

REVOKE ALL ON FUNCTION business.waves_shares_a_group_with(p_profile_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_shares_a_group_with(p_profile_id uuid) TO service_role;
GRANT ALL ON FUNCTION business.waves_shares_a_group_with(p_profile_id uuid) TO authenticated;

REVOKE ALL ON FUNCTION business.waves_stamp_seq() FROM PUBLIC;

REVOKE ALL ON FUNCTION business.waves_storage_counts(p_profile_id uuid, p_group_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_storage_counts(p_profile_id uuid, p_group_id uuid) TO service_role;

REVOKE ALL ON FUNCTION business.waves_storage_expire_pending(p_age interval) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_storage_expire_pending(p_age interval) TO service_role;

REVOKE ALL ON FUNCTION business.waves_storage_record(p_profile_id uuid, p_group_id uuid, p_logical_bucket text, p_path text, p_bytes bigint, p_content_type text) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_storage_record(p_profile_id uuid, p_group_id uuid, p_logical_bucket text, p_path text, p_bytes bigint, p_content_type text) TO service_role;

REVOKE ALL ON FUNCTION business.waves_storage_recount(p_logical_bucket text, p_path text, p_bytes bigint, p_content_type text) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_storage_recount(p_logical_bucket text, p_path text, p_bytes bigint, p_content_type text) TO service_role;

REVOKE ALL ON FUNCTION business.waves_storage_release(p_logical_bucket text, p_path text) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_storage_release(p_logical_bucket text, p_path text) TO service_role;

REVOKE ALL ON FUNCTION business.waves_storage_release_reservation(p_logical_bucket text, p_path text) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_storage_release_reservation(p_logical_bucket text, p_path text) TO service_role;

REVOKE ALL ON FUNCTION business.waves_storage_reserve(p_profile_id uuid, p_group_id uuid, p_logical_bucket text, p_path text, p_bytes bigint, p_content_type text) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_storage_reserve(p_profile_id uuid, p_group_id uuid, p_logical_bucket text, p_path text, p_bytes bigint, p_content_type text) TO service_role;

REVOKE ALL ON FUNCTION business.waves_storage_total_owned(p_profile_id uuid, p_logical_bucket text, p_path text) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_storage_total_owned(p_profile_id uuid, p_logical_bucket text, p_path text) TO service_role;

REVOKE ALL ON FUNCTION business.waves_take_own_placeholder(p_member_id uuid, p_profile_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_take_own_placeholder(p_member_id uuid, p_profile_id uuid) TO service_role;

REVOKE ALL ON FUNCTION business.waves_two_step_assert(p_group_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_two_step_assert(p_group_id uuid) TO service_role;
GRANT ALL ON FUNCTION business.waves_two_step_assert(p_group_id uuid) TO authenticated;

REVOKE ALL ON FUNCTION business.waves_two_step_decide_device(p_request_id uuid, p_group_id uuid, p_approve boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_two_step_decide_device(p_request_id uuid, p_group_id uuid, p_approve boolean) TO service_role;
GRANT ALL ON FUNCTION business.waves_two_step_decide_device(p_request_id uuid, p_group_id uuid, p_approve boolean) TO authenticated;

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE business.group_members TO service_role;
GRANT SELECT,INSERT,UPDATE ON TABLE business.group_members TO authenticated;

REVOKE ALL ON FUNCTION business.waves_two_step_manager_guard(p_group_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_two_step_manager_guard(p_group_id uuid) TO service_role;

REVOKE ALL ON FUNCTION business.waves_two_step_may_act_for(p_group_id uuid, p_target uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_two_step_may_act_for(p_group_id uuid, p_target uuid) TO service_role;

REVOKE ALL ON FUNCTION business.waves_two_step_notify(p_profile uuid, p_kind text, p_title text, p_body text, p_dedupe text) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_two_step_notify(p_profile uuid, p_kind text, p_title text, p_body text, p_dedupe text) TO service_role;

REVOKE ALL ON FUNCTION business.waves_two_step_ok(p_group_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_two_step_ok(p_group_id uuid) TO service_role;
GRANT ALL ON FUNCTION business.waves_two_step_ok(p_group_id uuid) TO authenticated;

REVOKE ALL ON FUNCTION business.waves_two_step_request_device(p_profile uuid, p_session uuid, p_device text, p_platform text) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_two_step_request_device(p_profile uuid, p_session uuid, p_device text, p_platform text) TO service_role;

REVOKE ALL ON FUNCTION business.waves_two_step_reset(p_group_id uuid, p_member_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_two_step_reset(p_group_id uuid, p_member_id uuid) TO service_role;
GRANT ALL ON FUNCTION business.waves_two_step_reset(p_group_id uuid, p_member_id uuid) TO authenticated;

REVOKE ALL ON FUNCTION business.waves_two_step_role(p_group_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_two_step_role(p_group_id uuid) TO service_role;

REVOKE ALL ON FUNCTION business.waves_two_step_status() FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_two_step_status() TO service_role;
GRANT ALL ON FUNCTION business.waves_two_step_status() TO authenticated;

REVOKE ALL ON FUNCTION business.waves_two_step_trust_phone(p_profile uuid, p_session uuid, p_device text, p_secret_enc text, p_mode text, p_secret_id uuid, p_step bigint) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_two_step_trust_phone(p_profile uuid, p_session uuid, p_device text, p_secret_enc text, p_mode text, p_secret_id uuid, p_step bigint) TO service_role;

REVOKE ALL ON FUNCTION business.waves_two_step_write_guard() FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_two_step_write_guard() TO service_role;

REVOKE ALL ON FUNCTION business.waves_withdraw_member_claim(p_claim_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION business.waves_withdraw_member_claim(p_claim_id uuid) TO service_role;
GRANT ALL ON FUNCTION business.waves_withdraw_member_claim(p_claim_id uuid) TO authenticated;

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE business.activity_log TO service_role;
GRANT SELECT ON TABLE business.activity_log TO authenticated;

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE business.agent_writes TO authenticated;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE business.agent_writes TO service_role;

GRANT ALL ON TABLE business.company_agent_links TO service_role;
GRANT SELECT ON TABLE business.company_agent_links TO authenticated;

GRANT ALL ON TABLE business.company_attendance TO service_role;
GRANT SELECT ON TABLE business.company_attendance TO authenticated;

GRANT ALL ON TABLE business.company_client_assignees TO service_role;
GRANT SELECT ON TABLE business.company_client_assignees TO authenticated;

GRANT ALL ON TABLE business.company_client_notes TO service_role;
GRANT SELECT ON TABLE business.company_client_notes TO authenticated;

GRANT ALL ON TABLE business.company_clients TO service_role;
GRANT SELECT ON TABLE business.company_clients TO authenticated;

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE business.company_complaints TO service_role;

GRANT ALL ON TABLE business.company_details TO service_role;
GRANT SELECT ON TABLE business.company_details TO authenticated;

GRANT ALL ON TABLE business.company_details_secure TO service_role;
GRANT SELECT ON TABLE business.company_details_secure TO authenticated;

GRANT ALL ON TABLE business.company_documents TO service_role;
GRANT SELECT ON TABLE business.company_documents TO authenticated;

GRANT ALL ON TABLE business.company_entry_attachments TO service_role;
GRANT SELECT ON TABLE business.company_entry_attachments TO authenticated;

GRANT ALL ON TABLE business.company_events TO service_role;
GRANT SELECT ON TABLE business.company_events TO authenticated;

GRANT ALL ON TABLE business.company_file_folders TO service_role;
GRANT SELECT ON TABLE business.company_file_folders TO authenticated;

GRANT ALL ON TABLE business.company_files TO service_role;
GRANT SELECT ON TABLE business.company_files TO authenticated;

GRANT ALL ON TABLE business.company_holidays TO service_role;
GRANT SELECT ON TABLE business.company_holidays TO authenticated;

GRANT ALL ON TABLE business.company_image_keys TO service_role;

GRANT ALL ON TABLE business.company_inquiries TO service_role;
GRANT SELECT ON TABLE business.company_inquiries TO authenticated;

GRANT ALL ON TABLE business.company_leave TO service_role;
GRANT SELECT ON TABLE business.company_leave TO authenticated;

GRANT ALL ON TABLE business.company_leave_types TO service_role;
GRANT SELECT ON TABLE business.company_leave_types TO authenticated;

GRANT ALL ON TABLE business.company_market_links TO service_role;

GRANT ALL ON TABLE business.company_member_dates TO service_role;
GRANT SELECT ON TABLE business.company_member_dates TO authenticated;

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE business.company_moderation_log TO service_role;

GRANT ALL ON TABLE business.company_plans TO service_role;

GRANT ALL ON TABLE business.company_project_budgets TO service_role;
GRANT SELECT ON TABLE business.company_project_budgets TO authenticated;

GRANT ALL ON TABLE business.company_project_members TO service_role;
GRANT SELECT ON TABLE business.company_project_members TO authenticated;

GRANT ALL ON TABLE business.company_projects TO service_role;
GRANT SELECT ON TABLE business.company_projects TO authenticated;

GRANT ALL ON TABLE business.company_slots TO service_role;

GRANT ALL ON TABLE business.company_ticket_events TO service_role;
GRANT SELECT ON TABLE business.company_ticket_events TO authenticated;

GRANT ALL ON TABLE business.company_tickets TO service_role;
GRANT SELECT ON TABLE business.company_tickets TO authenticated;

GRANT ALL ON TABLE business.company_vendor_details TO service_role;
GRANT SELECT ON TABLE business.company_vendor_details TO authenticated;

GRANT ALL ON TABLE business.company_vendor_entries TO service_role;
GRANT SELECT ON TABLE business.company_vendor_entries TO authenticated;

GRANT ALL ON TABLE business.company_vendor_entry_attachments TO service_role;
GRANT SELECT ON TABLE business.company_vendor_entry_attachments TO authenticated;

GRANT ALL ON TABLE business.company_vendor_order_events TO service_role;
GRANT SELECT ON TABLE business.company_vendor_order_events TO authenticated;

GRANT ALL ON TABLE business.company_vendor_order_items TO service_role;
GRANT SELECT ON TABLE business.company_vendor_order_items TO authenticated;

GRANT ALL ON TABLE business.company_vendor_orders TO service_role;
GRANT SELECT ON TABLE business.company_vendor_orders TO authenticated;

GRANT ALL ON TABLE business.company_vendors TO service_role;
GRANT SELECT ON TABLE business.company_vendors TO authenticated;

GRANT ALL ON TABLE business.company_wage_runs TO service_role;
GRANT SELECT ON TABLE business.company_wage_runs TO authenticated;

GRANT ALL ON TABLE business.company_wage_splits TO service_role;
GRANT SELECT ON TABLE business.company_wage_splits TO authenticated;

GRANT ALL ON TABLE business.company_work_task_attachments TO service_role;
GRANT SELECT ON TABLE business.company_work_task_attachments TO authenticated;

GRANT ALL ON TABLE business.company_work_tasks TO service_role;
GRANT SELECT ON TABLE business.company_work_tasks TO authenticated;

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE business.groups TO service_role;
GRANT SELECT,INSERT,UPDATE ON TABLE business.groups TO authenticated;

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE business.invites TO service_role;
GRANT SELECT,INSERT,UPDATE ON TABLE business.invites TO authenticated;

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE business.member_claims TO service_role;
GRANT SELECT ON TABLE business.member_claims TO authenticated;

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE business.member_link_requests TO authenticated;
GRANT ALL ON TABLE business.member_link_requests TO service_role;

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE business.notifications TO service_role;
GRANT SELECT,INSERT,UPDATE ON TABLE business.notifications TO authenticated;

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE business.storage_objects TO service_role;

COMMENT ON COLUMN business.company_entries.distance_unit IS 'Unit of distance_km (the column name is historical): the value is in this unit.';

COMMENT ON COLUMN business.group_members.invite_email IS 'Where to send this person''s invite. Lowercased. Visible to the group.';

COMMENT ON COLUMN business.group_members.invite_phone IS 'E.164 only, e.g. +919876543210. Visible to the group.';

COMMENT ON COLUMN business.group_members.merged_into_member_id IS 'Set when this placeholder was folded into another member of the same group (link_placeholder_member). The row is retired (left_at) and kept for the history that names it.';

COMMENT ON COLUMN business.group_members.relationship IS 'Family groups: who this person is to the family (wife, son, mother_in_law ...). A label only; written by waves_set_member_relationship.';

COMMENT ON COLUMN business.groups.time_zone IS 'IANA zone the reminders are scheduled in. A trip has a place; breakfast means breakfast there.';

COMMENT ON COLUMN business.groups.event_template IS 'Which event template this group was started from (event-organizer.md): wedding_in | wedding_west | birthday | other | NULL. Drives the fixed sub-event list @waves/core offers for tagging an expense; the list is client data, not stored per-group.';

COMMENT ON COLUMN business.groups.custom_tag IS 'Optional member-typed short tag (max 24 chars, trimmed, non-empty) shown instead of the automatic type tag. NULL when unset.';

COMMENT ON COLUMN business.groups.convert_to_group_currency IS 'When true, a foreign-currency bill with a stored rate counts toward balances in default_currency at that rate (ADR-003 amendment). Set only through waves_set_group_convert; new groups start true.';

COMMENT ON COLUMN business.groups.cover_color IS 'Palette key (lowercase letters) for the tile behind the group icon; NULL is the app default. Member-writable like cover_emoji.';

COMMENT ON COLUMN business.groups.trip_stops IS 'The itinerary: [{country (ISO-3166 alpha-2), start, end (YYYY-MM-DD, inclusive)}], sorted by start, no overlaps, at most 15. NULL is no itinerary. Admin-set via waves_set_trip_stops; a stop''s currency comes from the country.';

COMMENT ON COLUMN business.groups.units IS 'Families inside the group: { "<unitId>": { name, members: [member_id…], head? } }. NULL is none. Admin-written via group.update; validated in /sync.';

COMMENT ON COLUMN business.groups.distance_unit IS 'Unit new mileage entries default to (km or mi). Changing it only affects new entries.';

COMMENT ON COLUMN business.groups.company_claim_template IS 'Default claim PDF layout for every claim made in this company (null = the app default). Set by an owner or manager.';

COMMENT ON TABLE business.member_claims IS 'Somebody asking to take over a ghost member. Decided by a group admin (ADR-006).';

COMMENT ON TABLE business.member_link_requests IS 'An admin saying a placeholder member is a particular Waves user. Only that user can accept (link_placeholder_member).';

COMMENT ON COLUMN business.member_link_requests.kind IS '''link'': an admin says a placeholder is this person. ''invite'': somebody added this person to the group and they must accept.';

COMMENT ON COLUMN business.notifications.dedupe_key IS 'Idempotency for fanout: one row per (recipient, event). Retrying a send is a no-op.';

-- The only two additions to a shared table: account changes and account deletion reach the business side.
CREATE TRIGGER business_company_storage_profile_cleanup BEFORE DELETE ON public.profiles FOR EACH ROW EXECUTE FUNCTION business.waves_company_storage_profile_cleanup();
CREATE TRIGGER business_profiles_touch_memberships AFTER UPDATE OF display_name, avatar_url, default_vpa, payment_rail, payment_handle ON public.profiles FOR EACH ROW WHEN (((old.display_name IS DISTINCT FROM new.display_name) OR (old.avatar_url IS DISTINCT FROM new.avatar_url) OR (old.default_vpa IS DISTINCT FROM new.default_vpa) OR (old.payment_rail IS DISTINCT FROM new.payment_rail) OR (old.payment_handle IS DISTINCT FROM new.payment_handle))) EXECUTE FUNCTION business.waves_profile_touch_memberships();

-- Colleagues' names. The rule on public.profiles is not changed; this view answers for businesses.
-- Columns are listed so private ones (address, preferences) can never appear here. The server role sees every
-- name: it has no signed-in person, and the business functions read staff names with it.
CREATE VIEW business.profiles WITH (security_barrier = true) AS
  SELECT p.avatar_url, p.captures_seq, p.category_tags_seq, p.contact_visibility, p.country_code, p.created_at, p.default_currency, p.default_vpa, p.discoverable_by_email, p.discoverable_by_phone, p.display_name, p.ghost_merges_seq, p.group_mutes_seq, p.group_pins_seq, p.id, p.locale, p.pack_installs_seq, p.payment_handle, p.payment_rail, p.personal_seq, p.updated_at
    FROM public.profiles p
   WHERE p.id = public.waves_current_profile_id()
      OR current_user = 'service_role'
      OR EXISTS (SELECT 1 FROM business.group_members mine
                   JOIN business.group_members theirs ON theirs.group_id = mine.group_id
                  WHERE mine.profile_id = public.waves_current_profile_id() AND mine.left_at IS NULL
                    AND theirs.profile_id = p.id
                    AND business.waves_company_detail(theirs.group_id, theirs.id)
                    AND (public.waves_agent_client_id() IS NULL OR business.waves_company_agent_allowed(theirs.group_id))
                    AND business.waves_two_step_ok(mine.group_id));
REVOKE ALL ON business.profiles FROM PUBLIC, anon, authenticated;
GRANT SELECT ON business.profiles TO authenticated;
GRANT SELECT ON business.profiles TO service_role;

-- The company-wide default daily wage is for the people it applies to: owners and managers, and an employee with no
-- rate of their own. A vendor login, or an employee paid their own rate, gets NULL. A row rule cannot hide one column,
-- so the column is not readable on business.groups; the apps read the company row through business.groups_for_me.
-- A new column on business.groups has to be added to both lists below.
CREATE FUNCTION business.waves_company_default_rate_for_me(p_group_id uuid) RETURNS bigint
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
 SELECT g.company_default_daily_rate_minor FROM business.groups g JOIN business.group_members m ON m.group_id=g.id
  WHERE g.id=p_group_id AND m.profile_id=public.waves_current_profile_id()
    AND m.left_at IS NULL AND m.removed_at IS NULL AND m.merged_into_member_id IS NULL
    AND (m.role::text IN ('admin','manager') OR (m.role::text='member' AND m.daily_rate_minor IS NULL))
    AND (public.waves_agent_client_id() IS NULL OR business.waves_company_agent_allowed(p_group_id))
    AND business.waves_two_step_ok(p_group_id)
  LIMIT 1;
$$;
REVOKE ALL ON FUNCTION business.waves_company_default_rate_for_me(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION business.waves_company_default_rate_for_me(uuid) TO authenticated, service_role;

REVOKE SELECT ON business.groups FROM authenticated;
GRANT SELECT (
  id, name, type, default_currency, simplify_debts, cover_emoji, archived_at, created_by, updated_seq, created_at,
  updated_at, photo_path, start_date, end_date, time_zone, remind_daily, remind_morning_at, remind_evening_at,
  country_code, budget_minor, budget_currency, category_budgets, join_token, deleted_at, fx_rates, description,
  event_template, custom_tag, convert_to_group_currency, cover_color, trip_stops, units, company_approvals_enabled,
  company_policies, company_policy_revision, company_default_mileage_rate_minor, company_tags, company_industry,
  company_second_approval, company_second_approval_threshold_minor, suspended_at, company_departments,
  company_paid_holidays, company_paid_leave, slot_lapsed_at, company_agents_enabled, company_agent_approval,
  require_two_step, ledger_mode, distance_unit, company_claim_template
) ON business.groups TO authenticated;

-- security_invoker: the row rules of business.groups decide which companies appear.
CREATE VIEW business.groups_for_me WITH (security_invoker = true) AS
  SELECT
    id, name, type, default_currency, simplify_debts, cover_emoji, archived_at, created_by, updated_seq,
    created_at, updated_at, photo_path, start_date, end_date, time_zone, remind_daily, remind_morning_at,
    remind_evening_at, country_code, budget_minor, budget_currency, category_budgets, join_token, deleted_at,
    fx_rates, description, event_template, custom_tag, convert_to_group_currency, cover_color, trip_stops, units,
    business.waves_company_default_rate_for_me(id) AS company_default_daily_rate_minor, company_approvals_enabled,
    company_policies, company_policy_revision, company_default_mileage_rate_minor, company_tags, company_industry,
    company_second_approval, company_second_approval_threshold_minor, suspended_at, company_departments,
    company_paid_holidays, company_paid_leave, slot_lapsed_at, company_agents_enabled, company_agent_approval,
    require_two_step, ledger_mode, distance_unit, company_claim_template
    FROM business.groups;
REVOKE ALL ON business.groups_for_me FROM PUBLIC, anon, authenticated;
GRANT SELECT ON business.groups_for_me TO authenticated;

-- Finding somebody by phone or email is an account matter with one daily limit, but "already with you" must mean in
-- one of your businesses, not in a personal group.
CREATE FUNCTION business.waves_find_person(p_channel text, p_value text)
RETURNS TABLE(
  profile_id     uuid,
  display_name   text,
  avatar_url     text,
  already_shared boolean
)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path TO 'business', 'public', 'pg_temp'
AS $fn$
DECLARE
  v_me         uuid := public.waves_current_profile_id();
  v_channel    text := lower(btrim(coalesce(p_channel, '')));
  v_email      text;
  v_phone_bare text;
  v_cap        integer;
  v_used       integer;
  v_hit        uuid;
BEGIN
  IF v_me IS NULL THEN
    RAISE EXCEPTION 'NOT_SIGNED_IN: sign in to look somebody up'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF v_channel NOT IN ('email', 'phone') THEN
    RAISE EXCEPTION 'UNKNOWN_CHANNEL: look up by email or phone'
      USING ERRCODE = 'invalid_parameter_value';
  END IF;

  IF v_channel = 'email' THEN
    v_email := nullif(btrim(lower(coalesce(p_value, ''))), '');
    -- Not validation, just a floor: an empty or obviously non-address string
    -- should not spend one of the caller's daily lookups.
    IF v_email IS NULL OR position('@' IN v_email) < 2 THEN
      RETURN;
    END IF;
  ELSE
    v_phone_bare := nullif(regexp_replace(coalesce(p_value, ''), '[^0-9]', '', 'g'), '');
    IF v_phone_bare IS NULL OR length(v_phone_bare) < 6 THEN
      RETURN;
    END IF;
  END IF;

  -- Spend one lookup. Counted before the search runs, so an error or a miss
  -- costs the same as a hit.
  v_cap := coalesce((SELECT value FROM public.app_config WHERE key = 'person_lookup_daily_cap'), 40);
  v_used := public.waves_spend_person_lookup();

  IF v_used > v_cap THEN
    RAISE EXCEPTION 'LOOKUP_RATE_LIMIT: too many lookups today'
      USING ERRCODE = 'too_many_connections';
  END IF;

  IF NOT public.waves_auth_contact_readable() THEN
    RETURN;
  END IF;

  SELECT u.id INTO v_hit
    FROM auth.users u
    JOIN public.profiles p ON p.id = u.id
   WHERE u.deleted_at IS NULL
     AND u.id <> v_me
     AND (
       (v_channel = 'email'
        AND p.discoverable_by_email
        AND lower(u.email) = v_email)
       OR
       (v_channel = 'phone'
        AND p.discoverable_by_phone
        AND regexp_replace(coalesce(u.phone, ''), '[^0-9]', '', 'g') = v_phone_bare)
     )
   LIMIT 1;

  IF v_hit IS NULL THEN
    RETURN;
  END IF;

  RETURN QUERY
  SELECT p.id,
         p.display_name,
         p.avatar_url,
         EXISTS (
           SELECT 1
             FROM business.group_members mine
             JOIN business.group_members theirs
               ON theirs.group_id = mine.group_id
              AND theirs.left_at IS NULL
              AND theirs.profile_id = p.id
            WHERE mine.profile_id = v_me
              AND mine.left_at IS NULL
         )
    FROM public.profiles p
   WHERE p.id = v_hit;
END
$fn$;

-- What deleting the account means for the person's businesses. must_hand_over lists the ones that would refuse it:
-- their only owner, with other people still in (waves_company_owner_erase_guard).
CREATE FUNCTION business.waves_my_erasure_preview() RETURNS TABLE(businesses_count bigint, owned_count bigint, must_hand_over uuid[])
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'business', 'public', 'pg_temp'
    AS $$
  WITH me AS (
    SELECT gm.id, gm.group_id, gm.role::text = 'admin' AS owner
      FROM business.group_members gm
      JOIN business.groups g ON g.id = gm.group_id AND g.deleted_at IS NULL
     WHERE gm.profile_id = public.waves_current_profile_id() AND gm.left_at IS NULL AND gm.removed_at IS NULL
  ), others AS (
    SELECT o.group_id, bool_or(o.role::text = 'admin') AS has_owner
      FROM business.group_members o JOIN me ON me.group_id = o.group_id AND me.id <> o.id
     WHERE o.profile_id IS NOT NULL AND o.left_at IS NULL AND o.removed_at IS NULL
     GROUP BY o.group_id
  )
  SELECT count(*), count(*) FILTER (WHERE me.owner),
         coalesce(array_agg(me.group_id ORDER BY me.group_id) FILTER (WHERE me.owner AND NOT others.has_owner), ARRAY[]::uuid[])
    FROM me LEFT JOIN others ON others.group_id = me.group_id;
$$;
REVOKE ALL ON FUNCTION business.waves_find_person(text, text), business.waves_my_erasure_preview() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION business.waves_find_person(text, text), business.waves_my_erasure_preview() TO authenticated, service_role;

-- This area holds businesses only.
ALTER TABLE business.groups ALTER COLUMN type SET DEFAULT 'company'::public."GroupType";
ALTER TABLE business.groups ADD CONSTRAINT groups_business_only CHECK (type = 'company');
