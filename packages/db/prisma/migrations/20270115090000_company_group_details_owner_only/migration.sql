-- Any member of a group can UPDATE its row (groups_update is is_group_member), and the column guard
-- only restricts which columns. In a company that let an employee or a vendor login rename the
-- company, archive it, or change its country and time zone. Details of a company are the owner's.
CREATE OR REPLACE FUNCTION public.waves_company_group_details_owner_only()
RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
DECLARE k text;
BEGIN
  -- Server-side writers (service role, migrations, SECURITY DEFINER RPCs) are not the caller.
  IF current_user NOT IN ('anon','authenticated') OR OLD.type::text <> 'company' THEN RETURN NEW; END IF;
  FOREACH k IN ARRAY ARRAY['name','description','cover_emoji','cover_color','country_code','archived_at',
    'start_date','end_date','time_zone','remind_daily','remind_morning_at','remind_evening_at',
    'event_template','custom_tag','simplify_debts'] LOOP
    IF to_jsonb(NEW) -> k IS DISTINCT FROM to_jsonb(OLD) -> k AND NOT public.is_group_admin(OLD.id) THEN
      RAISE EXCEPTION 'NOT_AN_ADMIN: only the owner changes the company details' USING ERRCODE = 'insufficient_privilege';
    END IF;
  END LOOP;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.waves_company_group_details_owner_only() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS company_group_details_owner_only ON public.groups;
CREATE TRIGGER company_group_details_owner_only BEFORE UPDATE ON public.groups
  FOR EACH ROW EXECUTE FUNCTION public.waves_company_group_details_owner_only();
