-- The company and vendor details card checked a GSTIN's shape only (15 letters or digits),
-- so a mistyped number with a wrong state code or check character was saved and printed
-- on bills. Expense claims already run the full check (waves_company_gstin_valid); the
-- card now runs the same one. Values already stored are left alone; the next save of
-- that card asks for a valid number.
CREATE OR REPLACE FUNCTION public.waves_company_card_clean(p_data jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 IMMUTABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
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
   IF (k='bankName' AND length(v)>120) OR (k='bankAccount' AND v !~ '^[0-9A-Za-z]{4,34}$')
    OR (k='ifsc' AND v !~ '^[A-Z]{4}0[A-Z0-9]{6}$') OR (k='upi' AND v !~ '^[^@[:space:]]{1,100}@[^@[:space:]]{1,100}$')
    OR (k='pan' AND v !~ '^[A-Z]{5}[0-9]{4}[A-Z]$') OR (k='address' AND length(v)>300) OR (k='phone' AND (length(v)>32 OR v !~ '^[+0-9().[:space:]-]{3,}$'))
    OR (k='email' AND (length(v)>120 OR v !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$')) OR (k='gstin' AND (v !~ '^[0-9A-Z]{15}$' OR NOT public.waves_company_gstin_valid(v)))
    OR (k='note' AND length(v)>500) THEN RAISE EXCEPTION 'INVALID_DATA' USING ERRCODE='check_violation'; END IF;
  END IF;
  o:=o||jsonb_build_object(k,v);
 END LOOP;
 RETURN o;
END $function$;
