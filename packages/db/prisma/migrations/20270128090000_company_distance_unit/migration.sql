-- Company mileage in kilometres or miles. Additive: every existing row and every old app keeps meaning km.
-- distance_km keeps its name for compatibility; its VALUE is in the entry's own distance_unit. Rates
-- (rate_minor, mileage_rate_minor, company_default_mileage_rate_minor) are per one unit of the entry, so
-- amount = distance x rate needs no change. Never add km to miles: sum per unit.
ALTER TABLE public.groups ADD COLUMN distance_unit text NOT NULL DEFAULT 'km' CHECK (distance_unit IN ('km','mi'));
ALTER TABLE public.company_entries ADD COLUMN distance_unit text NOT NULL DEFAULT 'km' CHECK (distance_unit IN ('km','mi'));
COMMENT ON COLUMN public.groups.distance_unit IS 'Unit new mileage entries default to (km or mi). Changing it only affects new entries.';
COMMENT ON COLUMN public.company_entries.distance_unit IS 'Unit of distance_km (the column name is historical): the value is in this unit.';

-- New US and GB companies start in miles. Insert-only, so an owner who switches back to km keeps km.
CREATE FUNCTION public.waves_company_default_distance_unit() RETURNS trigger
 LANGUAGE plpgsql SET search_path TO 'public','pg_temp' AS $$
BEGIN
 IF NEW.type::text='company' AND NEW.distance_unit='km' AND upper(coalesce(NEW.country_code,'')) IN ('US','GB') THEN NEW.distance_unit:='mi'; END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.waves_company_default_distance_unit() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER company_default_distance_unit BEFORE INSERT ON public.groups FOR EACH ROW EXECUTE FUNCTION public.waves_company_default_distance_unit();

-- Owner switches the company unit (new entries only).
CREATE FUNCTION public.waves_company_distance_unit_set(p_group_id uuid,p_unit text) RETURNS void
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','pg_temp' AS $$
BEGIN
 PERFORM public.waves_company_actor(p_group_id);
 IF NOT public.is_group_admin(p_group_id) THEN RAISE EXCEPTION 'ADMIN_ONLY' USING ERRCODE='insufficient_privilege'; END IF;
 IF p_unit IS NULL OR p_unit NOT IN ('km','mi') THEN RAISE EXCEPTION 'INVALID_UNIT: use km or mi' USING ERRCODE='check_violation'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.groups WHERE id=p_group_id AND deleted_at IS NULL) THEN RAISE EXCEPTION 'GROUP_DELETED' USING ERRCODE='check_violation'; END IF;
 UPDATE public.groups SET distance_unit=p_unit,updated_at=now() WHERE id=p_group_id;
END $$;
REVOKE ALL ON FUNCTION public.waves_company_distance_unit_set(uuid,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.waves_company_distance_unit_set(uuid,text) TO authenticated,service_role;

-- Entry functions are patched from their LIVE definitions; each patch asserts it matched. A write without
-- distanceUnit (an old app) stores 'km'.
DO $$ DECLARE f regprocedure; d text; o text; BEGIN
 f := 'public.waves_company_entry_values_v3(text,uuid,jsonb)'::regprocedure;
 o := pg_get_functiondef(f);
 d := replace(o, '''gstAmountMinor'',''distanceKm'',''fromText'',''toText'') THEN RAISE', '''gstAmountMinor'',''distanceKm'',''distanceUnit'',''fromText'',''toText'') THEN RAISE');
 IF d = o THEN RAISE EXCEPTION 'could not patch % (keys)', f; END IF;
 o := d;
 d := replace(o, '''distanceKm'',''fromText'',''toText''];', '''distanceKm'',''distanceUnit'',''fromText'',''toText''];');
 IF d = o THEN RAISE EXCEPTION 'could not patch % (base)', f; END IF;
 o := d;
 d := replace(o, ' mode:=coalesce(', E' IF p_data ? ''distanceUnit'' AND (jsonb_typeof(p_data->''distanceUnit'') NOT IN (''string'',''null'') OR p_data->>''distanceUnit'' NOT IN (''km'',''mi'')) THEN RAISE EXCEPTION ''INVALID_UNIT: use km or mi'' USING ERRCODE=''check_violation''; END IF;\n mode:=coalesce(');
 IF d = o THEN RAISE EXCEPTION 'could not patch % (check)', f; END IF;
 o := d;
 d := replace(o, 'ELSIF p_data->>''distanceKm'' IS NOT NULL OR', 'ELSIF p_data->>''distanceKm'' IS NOT NULL OR p_data->>''distanceUnit'' IS NOT NULL OR');
 IF d = o THEN RAISE EXCEPTION 'could not patch % (route)', f; END IF;
 o := d;
 d := replace(o, '''distanceKm'',CASE WHEN mode=''distance_rate'' THEN distance END,', '''distanceKm'',CASE WHEN mode=''distance_rate'' THEN distance END,''distanceUnit'',CASE WHEN mode=''distance_rate'' THEN coalesce(p_data->>''distanceUnit'',''km'') END,');
 IF d = o THEN RAISE EXCEPTION 'could not patch % (return)', f; END IF;
 EXECUTE d;

 f := 'public.waves_company_entry_create(uuid,uuid,uuid,text,jsonb)'::regprocedure;
 o := pg_get_functiondef(f);
 d := replace(o, 'distance_km,from_text,to_text,project_id', 'distance_km,distance_unit,from_text,to_text,project_id');
 IF d = o THEN RAISE EXCEPTION 'could not patch % (columns)', f; END IF;
 o := d;
 d := replace(o, '(d->>''distanceKm'')::numeric,d->>''fromText''', '(d->>''distanceKm'')::numeric,coalesce(d->>''distanceUnit'',''km''),d->>''fromText''');
 IF d = o THEN RAISE EXCEPTION 'could not patch % (values)', f; END IF;
 EXECUTE d;

 f := 'public.waves_company_entry_update(uuid,jsonb)'::regprocedure;
 o := pg_get_functiondef(f);
 d := replace(o, '''distanceKm'',r.distance_km::text,', '''distanceKm'',r.distance_km::text,''distanceUnit'',CASE WHEN r.calc_mode=''distance_rate'' THEN r.distance_unit END,');
 IF d = o THEN RAISE EXCEPTION 'could not patch % (merge)', f; END IF;
 o := d;
 d := replace(o, 'distance_km=(d->>''distanceKm'')::numeric,', 'distance_km=(d->>''distanceKm'')::numeric,distance_unit=coalesce(d->>''distanceUnit'',distance_unit),');
 IF d = o THEN RAISE EXCEPTION 'could not patch % (set)', f; END IF;
 EXECUTE d;
END $$;
