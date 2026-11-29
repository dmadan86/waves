-- Security audit 2026-11-29, findings H1 + M1.
--
-- A token Supabase's OAuth server mints for a connected assistant carries
-- `client_id`. These account-level RPCs never looked at it, so a write-mode
-- assistant's token could:
--   * mint a personal developer-API token, register or edit an API app, or
--     approve its own consent. Those credentials carry no `client_id`, so the
--     agent caps, the audit trail and view-only stopped applying, and they
--     outlived the assistant's own revocation;
--   * erase the whole account, delete a group with its whole ledger, or sign out
--     (and remote-wipe) the person's other phones.
-- None of these is something an assistant does for someone, so each now refuses
-- an assistant token. The one exception: an assistant may still delete an EMPTY
-- group, because the MCP one-to-one flow (tools.ts findPair) cleans up a group it
-- has just made when adding the other person fails. The app's own session has no
-- `client_id` and is unaffected.
--
-- The guard goes right after each function's outer BEGIN, so the eight long
-- bodies are not copied here. The check at the end fails the migration if any
-- function is missing it.
DO $$
DECLARE
  f regprocedure;
  def text;
  guarded text;
  deny constant text := E'\nBEGIN\n  IF public.waves_agent_client_id() IS NOT NULL THEN\n    RAISE EXCEPTION ''NOT_ALLOWED: an assistant cannot do this'' USING ERRCODE = ''insufficient_privilege'';\n  END IF;\n';
  deny_unless_empty constant text := E'\nBEGIN\n  IF public.waves_agent_client_id() IS NOT NULL AND (\n       EXISTS (SELECT 1 FROM public.expenses WHERE group_id = p_group_id)\n    OR EXISTS (SELECT 1 FROM public.settlements WHERE group_id = p_group_id)\n    OR EXISTS (SELECT 1 FROM public.company_entries WHERE group_id = p_group_id)) THEN\n    RAISE EXCEPTION ''NOT_ALLOWED: an assistant cannot do this'' USING ERRCODE = ''insufficient_privilege'';\n  END IF;\n';
  fns constant regprocedure[] := ARRAY[
    'public.waves_api_create_token(uuid,text,text,text,text[],integer)',
    'public.waves_api_register_app(uuid,text,text,text,text[],text[],text,text)',
    'public.waves_api_update_app(uuid,text,text,text,text[],text[],text,boolean)',
    'public.waves_api_delete_app(uuid)',
    'public.waves_api_issue_code(uuid,text,text,text,text[],text,integer)',
    'public.waves_delete_my_account(text)',
    'public.waves_sign_out_other_devices(text,boolean)',
    'public.waves_delete_group(uuid)'
  ]::regprocedure[];
BEGIN
  FOREACH f IN ARRAY fns LOOP
    def := pg_get_functiondef(f);
    -- The first column-0 BEGIN is the outer block; nested blocks are indented.
    guarded := regexp_replace(
      def, E'\nBEGIN\n',
      CASE WHEN f = 'public.waves_delete_group(uuid)'::regprocedure THEN deny_unless_empty ELSE deny END
    );
    IF guarded = def THEN
      RAISE EXCEPTION 'no outer BEGIN found in %', f;
    END IF;
    EXECUTE guarded;
  END LOOP;

  IF EXISTS (
    SELECT 1 FROM pg_proc p
     WHERE p.oid = ANY (fns::oid[])
       AND position('waves_agent_client_id() IS NOT NULL' IN p.prosrc) = 0
  ) THEN
    RAISE EXCEPTION 'agent guard missing after rewrite';
  END IF;
END $$;
