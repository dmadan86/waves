-- The company and vendor details cards check a GSTIN the way expenses do.
--
-- waves_company_card_clean took any 15 letters/digits as a GSTIN, so a typo
-- (one wrong character, a made-up state code) went onto the card that vendors
-- and the company copy from. Expenses already use waves_company_gstin_valid:
-- shape, state code and checksum. The card now uses the same function and
-- raises INVALID_GSTIN, so the app can say what is wrong.
--
-- The tables get the same rule as NOT VALID constraints: every new or edited
-- row is checked, and a card saved before this keeps working until it is next
-- edited (when the app asks for a correct GSTIN).
--
-- Latest body: 20261114150000_company_details_card (only the gstin test changed).
CREATE OR REPLACE FUNCTION public.waves_company_card_clean(p_data jsonb) RETURNS jsonb
 LANGUAGE plpgsql IMMUTABLE SET search_path TO 'public','pg_temp' AS $$
DECLARE k text; v text; o jsonb:='{}'::jsonb;
BEGIN
 IF jsonb_typeof(p_data) IS DISTINCT FROM 'object'
  OR EXISTS(SELECT 1 FROM jsonb_object_keys(p_data) x WHERE x NOT IN ('bankName','bankAccount','ifsc','upi','pan','address','phone','email','gstin','note')) THEN
  RAISE EXCEPTION 'INVALID_DATA' USING ERRCODE='check_violation'; END IF;
 FOREACH k IN ARRAY ARRAY['bankName','bankAccount','ifsc','upi','pan','address','phone','email','gstin','note'] LOOP
  IF jsonb_typeof(p_data->k) NOT IN ('string','null') AND p_data ? k THEN RAISE EXCEPTION 'INVALID_DATA' USING ERRCODE='check_violation'; END IF;
  v:=nullif(btrim(coalesce(p_data->>k,'')),'');
  IF v IS NOT NULL THEN
   IF k IN ('ifsc','gstin','pan') THEN v:=upper(v); END IF;
   IF k='gstin' AND NOT public.waves_company_gstin_valid(v) THEN
    RAISE EXCEPTION 'INVALID_GSTIN: invalid format, state code or checksum' USING ERRCODE='check_violation';
   END IF;
   IF (k='bankName' AND length(v)>120) OR (k='bankAccount' AND v !~ '^[0-9A-Za-z]{4,34}$')
    OR (k='ifsc' AND v !~ '^[A-Z]{4}0[A-Z0-9]{6}$') OR (k='upi' AND v !~ '^[^@[:space:]]{1,100}@[^@[:space:]]{1,100}$')
    OR (k='pan' AND v !~ '^[A-Z]{5}[0-9]{4}[A-Z]$') OR (k='address' AND length(v)>300) OR (k='phone' AND (length(v)>32 OR v !~ '^[+0-9().[:space:]-]{3,}$'))
    OR (k='email' AND (length(v)>120 OR v !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'))
    OR (k='note' AND length(v)>500) THEN RAISE EXCEPTION 'INVALID_DATA' USING ERRCODE='check_violation'; END IF;
  END IF;
  o:=o||jsonb_build_object(k,v);
 END LOOP;
 RETURN o;
END $$;
REVOKE ALL ON FUNCTION public.waves_company_card_clean(jsonb) FROM PUBLIC,anon,authenticated;

ALTER TABLE public.company_details
 ADD CONSTRAINT company_details_gstin_valid CHECK (public.waves_company_gstin_valid(gstin)) NOT VALID;
ALTER TABLE public.company_vendor_details
 ADD CONSTRAINT company_vendor_details_gstin_valid CHECK (public.waves_company_gstin_valid(gstin)) NOT VALID;
