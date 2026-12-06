-- First-party events for the Telegram bot, and where each chat came from.
--
-- The bot (service role) writes five events straight into `app_events`; they
-- are not added to `waves_track_event`'s allow-list, so no client can send them.
-- `telegram_chats.source` keeps the sanitized `startgroup` deep-link payload.
-- No SECURITY DEFINER function is touched.

ALTER TABLE public.app_events DROP CONSTRAINT app_events_name_known;
ALTER TABLE public.app_events ADD CONSTRAINT app_events_name_known CHECK (name = ANY (ARRAY[
  'app_installed'::text, 'signup_started'::text, 'onboarding_completed'::text, 'premium_viewed'::text,
  'assistant_opened'::text, 'assistant_command'::text, 'assistant_followup_shown'::text,
  'assistant_followup_answered'::text, 'assistant_followup_skipped'::text,
  'assistant_followup_muted'::text, 'assistant_correction'::text, 'assistant_undo'::text,
  'assistant_question_answered'::text, 'assistant_teaser_viewed'::text,
  'voice_clip'::text, 'voice_fix'::text,
  'bot_chat_created'::text, 'bot_member_joined'::text, 'bot_expense_recorded'::text,
  'bot_claim_opened'::text, 'bot_claim_completed'::text
]));

ALTER TABLE public.telegram_chats
  ADD COLUMN source text CHECK (source IS NULL OR length(source) <= 64);
