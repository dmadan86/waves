-- Telegram group-expense bot (supabase/functions/telegram-bot).
--
-- A Telegram chat maps to ONE ordinary Waves group, and each Telegram sender to
-- ONE member of it (a ghost, named from their Telegram display name, until they
-- claim it). The bot is a service-level writer scoped to the group a chat is
-- mapped to, so these tables are service-role only: no policy exists for
-- anon/authenticated, so RLS denies them everything. Additive only.

CREATE TABLE public.telegram_chats (
  chat_id    bigint PRIMARY KEY,
  group_id   uuid NOT NULL UNIQUE REFERENCES public.groups(id) ON UPDATE CASCADE ON DELETE CASCADE,
  title      text CHECK (title IS NULL OR length(title) <= 200),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.telegram_links (
  chat_id    bigint NOT NULL REFERENCES public.telegram_chats(chat_id) ON UPDATE CASCADE ON DELETE CASCADE,
  tg_user_id bigint NOT NULL,
  member_id  uuid NOT NULL UNIQUE REFERENCES public.group_members(id) ON UPDATE CASCADE ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (chat_id, tg_user_id)
);

ALTER TABLE public.telegram_chats ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.telegram_links ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.telegram_chats, public.telegram_links FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.telegram_chats, public.telegram_links TO service_role;

-- Every public table carries the view-only-assistant guard (see 20270118090000).
CREATE TRIGGER zz_agent_read_only_guard BEFORE INSERT OR UPDATE OR DELETE OR TRUNCATE ON public.telegram_chats
  FOR EACH STATEMENT EXECUTE FUNCTION public.waves_agent_read_only_guard();
CREATE TRIGGER zz_agent_read_only_guard BEFORE INSERT OR UPDATE OR DELETE OR TRUNCATE ON public.telegram_links
  FOR EACH STATEMENT EXECUTE FUNCTION public.waves_agent_read_only_guard();
