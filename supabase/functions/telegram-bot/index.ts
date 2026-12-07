/**
 * telegram-bot -- see handler.ts and docs/telegram-bot.md. Wires the real dependencies.
 *
 * Secrets (function env, never in the app): TELEGRAM_BOT_TOKEN, TELEGRAM_WEBHOOK_SECRET.
 * Optional: TELEGRAM_BOT_USERNAME (ignore "/cmd@OtherBot").
 * Optional: TELEGRAM_MAX_NEW_CHATS_PER_DAY (default 200).
 *
 * Telegram calls this with no Waves JWT, so the function is deployed with
 * verify_jwt = false (supabase/config.toml); the secret-token header is the gate.
 */

import { asService } from '../_shared/auth.ts';
import { handleTelegram } from './handler.ts';
import { realStore } from './store.ts';

Deno.serve(async (request) => {
  try {
    return await handleTelegram(request, {
      env: (name) => Deno.env.get(name),
      store: realStore(asService()),
      fetch,
      now: () => new Date(),
      newId: () => crypto.randomUUID(),
    });
  } catch {
    // Never leak internals to the open internet; 200 so Telegram does not hammer a broken deploy.
    return new Response('ok');
  }
});
