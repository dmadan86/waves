# Telegram expense bot

Add the Waves bot to a Telegram group, type "I paid 300 for Airbnb", and it
records the expense in a Waves group and splits it. Friends need no app. Code:
`supabase/functions/telegram-bot/`. Help-center article for users:
`apps/docs/docs/using-waves/telegram-bot.md`.

## Model

- **Chat -> group.** `telegram_chats(chat_id -> group_id)`. The first command or
  expense in a chat creates an ordinary Waves group (type `friends`, named from the
  chat title, currency from the first expense, else USD) with `created_by = NULL`.
- **Sender -> member.** `telegram_links(chat_id, tg_user_id -> member_id)`. Each
  person who types `/join`, an expense or a command becomes a **ghost member**
  named from their Telegram display name. Ghosts are the whole of v1.
- **Expense.** The line is read by `parseVoiceIntent` (`packages/core/src/voice`,
  the same text parser the voice flow uses; no new parser, no LLM). Payer defaults
  to the sender, the split is equal among the chat's members unless the text names
  people ("split with Sam and Priya"), currency comes from the text or the group.
  Shares come from `computeShares`; the write is `waves_apply_expense` with args
  from `buildApplyExpenseArgs`, the same RPC and builder `expense-write` and
  `/sync` use. Σpayers = Σshares = amount is enforced by the database trigger.
- **Who writes.** A service-role writer, scoped by construction: the group id
  only ever comes from `telegram_chats`, never from message text, and the author
  is the sender's own mapped member. The alternative (acting as a linked user)
  needs a real account per sender, which is the thing this feature avoids.
  `waves_delete_expense` needs `auth.uid()`, so `/undo` does the same soft delete
  (+ `activity_log` row) directly.
- **Idempotency.** `client_mutation_id` is a UUID derived from `(chat_id,
update_id)`, so Telegram retrying a webhook cannot record twice.
- **Claim link (bound to the Telegram identity).** The group message never
  carries a link that can take a name. "Recorded" and `/balances` end with
  "Open this in Waves: https://t.me/<bot>?start=claim_<chatId>" (needs
  `TELEGRAM_BOT_USERNAME`). That opens a private chat with the bot, where Telegram
  tells us the real user id; if `telegram_links(chat, user)` maps to a member that
  is still a ghost, the bot replies privately with
  `<WAVES_WEB_URL>/join#<group join token>~<claim token>`. The claim token is
  `memberId.chatId.expiresMs.hmac` (HMAC-SHA256 with `CLAIM_TOKEN_SECRET`, 30
  minutes), stateless, no table. `invite-accept` auto-takes a name
  (`waves_take_own_placeholder`) only for a valid token whose member matches
  `claimMemberId` and whose chat id is this group's `telegram_chats` row; the join
  page then lists only that one ghost. Single use: taking the ghost makes it a
  non-ghost, so a replay finds nothing. Without a valid token the old pending claim
  (admin approval) applies, which in a bot-made group has no admin to approve, so
  those people should join as new. The group join token itself is only ever sent
  privately, the same durable `groups.join_token` the invite screen shows, minted
  once (`waves_new_group_join_token`) when a group has none.
- **What it does not do (v1).** Non-equal splits (it says so), recording a
  settlement (only shows who should pay whom), editing an expense (only `/undo`
  of your last one).

## Settling with app-less friends

`/settle` prints the transfers (`simplifyKeepingGhostsDirect`: ghosts are never
middlemen, so each ghost's transfer is a direct debt). Each payee shows how to be
paid if they have set it: `/payme <rail> <handle>` stores a rail + handle (UPI id,
Cash App tag, Venmo...) on their member row. Web rails (Cash App, ...) get a
tappable https link from `buildPaymentUri` with the amount filled; app rails
(UPI) show the id to copy, since Telegram does not open `upi://`. Account-number
rails (bank, wire, Wise account) are refused. The bot never moves money.

## Privacy and security

- Ordinary chatter is read in memory and dropped: no storage, no logging. Only
  expense lines and commands addressed to the bot cause writes.
- Stored: Telegram chat id + title, Telegram user id, display name (as the ghost
  name), expenses. No message text is kept beyond the parsed description.
- No bank data: `/payme` takes a payment id only; account numbers are refused.
- Webhook is open to the internet (`verify_jwt = false`): the
  `X-Telegram-Bot-Api-Secret-Token` header is compared (constant time) with
  `TELEGRAM_WEBHOOK_SECRET` before the body is read; no secret configured = 401.
- Tables are service-role only (RLS on, no policies, grants revoked).
- Limits: amount <= 10,000,000; 50 members per chat; 20 expenses/min/chat; one
  amount per message; messages over 300 chars ignored.

## Abuse surface (honest list)

- **Anyone can add the bot to any group.** It writes nothing until someone sends
  a command or expense, but then it creates a group + ghosts. New chats are
  capped globally per rolling 24 hours (`TELEGRAM_MAX_NEW_CHATS_PER_DAY`, default
  200, counted from `telegram_chats.created_at`); above it the bot replies "Waves
  is busy, please try again tomorrow" and creates nothing.
- **Impersonation inside a chat.** Anyone in the chat can name someone else as
  payer ("Sam paid 500") or split with them. Telegram has no consent step; any
  member can `/undo` only their _own_ last expense, but cannot remove others'.
  Sam sees it in chat and can say so; there is no dispute flow in Telegram.
- **Non-consenting members.** "Everyone" means those who have joined (typed
  `/join`, an expense or a command). A quiet member is never charged unless
  named, and names must match an existing member.
- **Display-name spoofing.** The ghost name is the Telegram name; two people can
  choose look-alike names. Identity is the Telegram user id, not the name.
- **Rate limit** is per chat via the DB, not per Telegram user.
- **Known gaps:** a member who leaves the chat stays in future "everyone" splits until the claim/roster work lands; a group upgraded to a supergroup gets a new chat id and so a new Waves group; concurrent first messages from one person can briefly create two ghosts (the loser is deleted when unreferenced); the per-chat caps are checked before the write, so a burst can slightly exceed them.
- **Ghosts are invisible in the app** until someone opens the claim link.

## Owner setup

1. In Telegram, message **@BotFather** -> `/newbot` -> pick a name and username.
   Copy the **token**.
2. `/setprivacy` -> choose the bot. **Pending owner decision**: privacy mode on
   (the bot sees only commands and replies to it) or off (it also reads plain
   expense lines like "I paid 300 for Airbnb"). Plain-line recording needs it
   off; decide before the first public link. Re-add the bot to existing groups
   after changing it. Optionally `/setjoingroups` -> Enable, and `/setcommands`:
   `join, balances, settle, undo, payme, help`.
   Also `/setprivacypolicy` -> choose the bot -> `https://wavs.co.in/en/privacy`
   (Telegram's developer terms need a policy users can reach). `/help` shows the
   same link and the handler source, so "we drop chatter" can be checked.
3. Set the secrets (do not commit them):
   `supabase secrets set TELEGRAM_BOT_TOKEN=<token> TELEGRAM_WEBHOOK_SECRET=<random 32+ chars, A-Z a-z 0-9 _ ->`
   Required for the claim link, set on BOTH `telegram-bot` and `invite-accept` (secrets are project-wide): `CLAIM_TOKEN_SECRET=<random 32+ chars>`.
   Optional: `TELEGRAM_MAX_NEW_CHATS_PER_DAY` (default 200) and `WAVES_WEB_URL`
   (default `https://app.wavs.co.in`, the host of the claim link).
   Also `TELEGRAM_BOT_USERNAME=<username without @>`: commands written `/cmd@Name` (what Telegram's command menu inserts in groups) are only obeyed when `Name` is this bot.
4. Apply the migration `20270309100000_telegram_bot`, then
   `pnpm edge:deploy` (the function is in the deploy list; `verify_jwt = false` is
   in `supabase/config.toml`).
5. Point Telegram at it:
   ```
   curl "https://api.telegram.org/bot<TOKEN>/setWebhook" \
     --data-urlencode "url=https://<project-ref>.supabase.co/functions/v1/telegram-bot" \
     --data-urlencode "secret_token=<TELEGRAM_WEBHOOK_SECRET>" \
     --data-urlencode 'allowed_updates=["message","my_chat_member"]'
   ```
6. Test in a throwaway group: add the bot, `/join`, "I paid 300 for Airbnb",
   `/balances`.

## "Add to Telegram group" links (marketing)

`https://t.me/<bot_username>?startgroup=<source>` opens Telegram's group picker
for the bot. `<source>` is 1-64 characters of `A-Z a-z 0-9 _ -` naming where the
link was placed (`web`, `ig_bio`, `invite_screen`, `reddit_launch`). After the
bot is added, Telegram sends it `/start <source>` in the group; the bot answers
the usual hello. `?start=<source>` is the same for a private chat.

## Events

The bot (service role) inserts rows straight into `app_events`: `bot_chat_created`,
`bot_member_joined` (props `via` = `join` or `message`), `bot_expense_recorded`
(`members`), `bot_claim_opened` (a claim link was issued) and `bot_claim_completed`
(written by `invite-accept` when a claim token is redeemed). Each carries `source`
when the chat has one. They are in the `app_events_name_known` CHECK but not in
`waves_track_event`'s allow-list, so no client can send them.

`telegram_chats.source` is the sanitized `startgroup` payload (`[A-Za-z0-9_-]{1,64}`,
else none). Telegram sends `/start <payload>` into the group when the bot is added,
so a valid payload creates the chat right then (same daily cap) and records
`bot_chat_created`; a bare `/start` still writes nothing. A failing event insert is
logged (code only) and never changes the reply.
