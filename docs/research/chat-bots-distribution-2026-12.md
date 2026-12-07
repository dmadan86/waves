# Should Waves distribute through chat bots? Research and plan

Date: 6 December 2026. Author: research agent, for the founder.
Scope: Telegram, WhatsApp, Instagram, iMessage, Discord, Slack, Google Chat, Messenger, LINE/Viber; competitor comparison; 90-day roadmap; Instagram plan.

## How to read this

- Every factual claim carries a source key such as [T1]. The list is in section 12.
- **F** = first-party page I read on 6 Dec 2026. **S** = secondary (press, vendor blog, aggregator). **Repo** = this repository.
- "Unverified" means I could not confirm it from a first-party page. "Assumption" means a number I chose to make a cost model work; it is not data.
- core.telegram.org and telegram.org are blocked on this machine, so I read them through a public reader proxy (r.jina.ai). The text matched the page structure, but treat exact wording as one step removed.
- Reddit and x.com were not read. No one was contacted, nothing was signed up for, nothing touched production.
- Section 11 lists everything I could not verify. Read it before acting on a number.

---

## 1. Executive summary

**Answer: yes, but narrowly.** Ship one bot (Telegram, already built), run one acquisition funnel (Instagram comment-to-DM), and start the paperwork for one India channel (WhatsApp one-to-one on the official Cloud API). Do not build the rest in the next 90 days.

The four findings that drive this:

1. **An official WhatsApp bot cannot be added to an existing friends' group in December 2026.** Meta's Groups API lets a business _create_ groups of at most 8 participants that people join by invite link; it is limited to Official Business Accounts, and "you cannot manually add participants" [W1][W2]. Nothing in the docs lets a user add a Cloud API number to their own group. So the "organiser adds the bot, whole group is exposed" loop does not exist on official WhatsApp.
2. **finerd split gets into WhatsApp groups by having users add an ordinary phone number as a participant** [C3]. Its help page says a separate "group number" (a +380 number) is saved as a contact and added to the group, and that its private-chat number "can't be added to groups" [C3]. My inference, not verified: the group number is a normal WhatsApp account driven by automation, not the Groups API, because the Groups API cannot do what the page describes. WhatsApp's Terms forbid "auto-messaging" and unauthorised automated use and allow account suspension [W7]. That is a risk finerd has chosen to take with $1M behind it [C1]. Waves has to decide whether to copy it (decision 1 in section 9).
3. **Telegram is the only major messenger where the full loop is official, free and already built.** Bots join any group, message cost is zero, limits are generous (20 messages a minute per group) [T1], and Telegram is actively courting AI agents with Guest Mode, ephemeral replies and a Mini App Store [T2]. But I could not verify how much Indian friend-group chat happens on Telegram, and the built bot has no way to turn a "ghost" into a Waves account (Repo: `docs/telegram-bot.md`). Without that, the bot produces usage but no growth.
4. **Instagram is an acquisition channel, not a place for a group bot.** Meta officially supports "comment a keyword, get a DM": one private reply per comment within 7 days, then a 24-hour window if the person answers [I1][I2]. ManyChat's free tier covers 25 contacts a month; $14 to $39 a month covers 250 to 2,500 [I3].

### Recommended order

| #   | Channel                                 | What                                                                                       | When                                                    | Why this position                                                            |
| --- | --------------------------------------- | ------------------------------------------------------------------------------------------ | ------------------------------------------------------- | ---------------------------------------------------------------------------- |
| 1   | Telegram group bot                      | Deploy the built bot with four small fixes, chiefly a claim link                           | Week 1                                                  | Built, free to run, official, only real viral loop available                 |
| 2   | Instagram comment-to-DM                 | Keyword CTA on every Reel, DM with link                                                    | Week 1, in parallel                                     | Costs $0 to $39 a month, no engineering, feeds every other channel           |
| 3   | WhatsApp one-to-one bot (Cloud API)     | "Message Waves on WhatsApp" to add an expense; share the result back to the group yourself | Paperwork week 1; build weeks 5 to 9 only if gates pass | The India channel. Official, but no in-group presence and it costs per reply |
| 4   | Telegram Mini App / inline / Guest Mode | Deepen Telegram if it works                                                                | Weeks 9 to 13, gated                                    | Only worth it if #1 shows activation                                         |
| 5   | Slack or Google Chat for company space  | Staff submit claims in the work chat                                                       | After 90 days                                           | B2B is still a learning motion (Repo: `docs/marketing/sales-playbook.md`)    |
| 6   | Discord                                 | Port of the Telegram bot                                                                   | After 90 days                                           | Wrong audience for India-first; cheap later                                  |
| -   | iMessage, Messenger, LINE, Viber        | Skip                                                                                       | -                                                       | Closed, US-only, or irrelevant to the five markets                           |

### What I would push back on

- **"We need to be in every chat app."** Waves has about 185 accounts. The constraint is that few people have heard of it, and a bot does not fix that: someone still has to find the bot. Six bots multiply support and abuse surface by six and reach by roughly nothing. One bot plus one funnel is the right size.
- **"finerd won Product Hunt because it is a chat bot."** Not established. finerd launched with five listed makers, $1M raised and a pre-existing product [C1]. The format helped the pitch; I cannot attribute the gap (1 point against 378 [C1]) to it. Treat "chat-native" as a hypothesis to test cheaply on Telegram, not as a proven cause.
- **"The bot is done."** The code is done. The growth loop is not: ghosts cannot become accounts, so today the bot would create ledgers that Waves cannot count as users, cannot notify and cannot monetise.

---

## 2. What Waves already has (repo reading)

Sources: `docs/telegram-bot.md`, `supabase/functions/telegram-bot/{handler,logic,store}.ts`, migration `packages/db/prisma/migrations/20270309100000_telegram_bot`, `docs/group-join-link.md`, `supabase/functions/invite-accept/`.

**What the bot does**

- One Telegram chat maps to one ordinary Waves group (`telegram_chats.chat_id -> group_id`), created on the first command or expense, with `created_by = NULL`.
- Each sender maps to one ghost member (`telegram_links (chat_id, tg_user_id) -> member_id`), named from their Telegram display name.
- A plain sentence ("I paid 300 for Airbnb", "dinner 1200 split with Sam and Priya") is parsed by `parseVoiceIntent`, the same parser the voice flow uses. No LLM call, so no per-message AI cost.
- The write goes through `waves_apply_expense`, the same RPC the app uses, with an idempotency key derived from `(chat_id, update_id)`.
- Commands: `/join`, `/balances`, `/settle`, `/undo`, `/payme`, `/help`. `/settle` prints who pays whom and a pay link or UPI id; the bot never moves money.
- Limits: 50 members per chat, 20 expenses a minute per chat, amount up to 10,000,000, messages over 300 characters ignored.

**Privacy posture as built**

- Requires Telegram privacy mode to be **disabled**, so Telegram delivers every group message to the webhook. Chatter is read in memory and dropped; only expense lines and commands cause writes; errors log codes only.
- Stored: chat id and title, Telegram user id, display name, expenses. No message text beyond the parsed description.

**Gaps that matter for distribution** (all from the repo's own notes, plus two I found reading the handler)

| Gap                                                                         | Why it matters                                                                                                                                                                                                                                            | Effort                                                                                                                                                              |
| --------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| No claim flow: ghosts are "invisible in the app"                            | The bot cannot produce Waves accounts. This is the whole growth loop.                                                                                                                                                                                     | S to M: the durable join link and `invite-accept` already support claiming a ghost (`claimMemberId`); the bot only needs to mint the group's join link and print it |
| No global cap on new chats                                                  | A spammer can create many empty groups                                                                                                                                                                                                                    | S                                                                                                                                                                   |
| Database is queried before the cheap "does this look like money" check      | In `route()`, `store.chat()`, `store.members()` and `store.linkedMember()` run for every ordinary chat line before `planExpense` applies the `MONEY_CUE` regex. At scale that is up to three queries per chat message, for messages that are then ignored | S: test the regex first                                                                                                                                             |
| Replies are English only (`HELP_TEXT`, `START_TEXT` in `logic.ts`)          | Waves sells five languages                                                                                                                                                                                                                                | S to M                                                                                                                                                              |
| Supergroup upgrade creates a second Waves group; leavers stay in "everyone" | Wrong balances in long-lived groups                                                                                                                                                                                                                       | M                                                                                                                                                                   |
| No privacy policy registered for the bot                                    | Telegram's developer terms require one that users can reach [T5]                                                                                                                                                                                          | S                                                                                                                                                                   |
| Equal splits only; no settlement recording                                  | finerd does item splits and marks payments [C3][C4]                                                                                                                                                                                                       | M, not needed for a first test                                                                                                                                      |

**What transfers to other channels.** `planExpense`, `equalShares`, the `Store` interface and the balances and settle text are transport-free. Only `handleTelegram`/`route` (webhook auth, update shape, `sendMessage`) are Telegram-specific. A second transport is mostly a new webhook handler. I would not extract a shared "transport" layer until a second bot actually exists.

---

## 3. Channel comparison

| Channel                                             | Bot in an existing friends' group?                         | Official?                          | Viral loop                              | Fit with Waves code         | Build effort | Message cost                              | Policy / ban risk                               | Privacy exposure                                 | Expected impact                                     | Verdict                          |
| --------------------------------------------------- | ---------------------------------------------------------- | ---------------------------------- | --------------------------------------- | --------------------------- | ------------ | ----------------------------------------- | ----------------------------------------------- | ------------------------------------------------ | --------------------------------------------------- | -------------------------------- |
| Telegram group bot                                  | Yes [T1][T2]                                               | Yes                                | Strong: one add exposes the group       | Built                       | S (fixes)    | Free [T1]                                 | Low                                             | High if privacy mode off; Telegram shows it [T2] | Medium; unknown in India                            | **Do first**                     |
| Telegram inline / Guest Mode                        | Works without adding the bot [T2]                          | Yes                                | Medium                                  | Reuses parser               | M            | Free                                      | Low                                             | Low: no history access [T2]                      | Low to medium                                       | Gated, phase 3                   |
| Telegram Mini App                                   | n/a (opens in chat) [T3]                                   | Yes                                | Medium; store listing is editorial [T2] | `apps/web` could be wrapped | M to L       | Free                                      | Low; digital sales must use Stars [T4]          | Low                                              | Low to medium                                       | Gated, phase 3                   |
| WhatsApp Cloud API, one-to-one                      | No                                                         | Yes                                | Weak: user forwards a summary           | New webhook, reuse parser   | M            | Per reply after 1,000 free a month [W4]   | Medium: policy, quality rating                  | Low: only messages sent to the bot               | Medium to high in India                             | **Do third, gated**              |
| WhatsApp Groups API                                 | Only groups the business creates, max 8, OBA only [W1][W2] | Yes                                | Weak                                    | New                         | L            | Per delivered recipient [W3]              | Medium                                          | Medium                                           | Low                                                 | Not now                          |
| WhatsApp ordinary number in groups (finerd's route) | Yes [C3]                                                   | **No** (my inference)              | Strong                                  | New, outside our stack      | M to L       | No Meta fee; infra only                   | **High**: Terms violation, number bans [W7]     | High                                             | High if it survives                                 | Owner decision; I advise against |
| Instagram comment-to-DM                             | No (DMs are one-to-one)                                    | Yes [I1]                           | None in product; it is top-of-funnel    | No code with ManyChat       | S            | $0 to $39 a month [I3]                    | Low if on the official API                      | Low                                              | Medium, capped by reach                             | **Do second**                    |
| iMessage via third-party line                       | Yes, by adding a phone number [C3]                         | Grey; not Apple's business channel | Strong in the US only                   | New                         | M            | About $29 to $195 a line a month (S) [A2] | Medium to high                                  | High                                             | Low for India-first                                 | Skip                             |
| Apple Messages for Business                         | Not found                                                  | Yes, via approved providers        | None                                    | New                         | L            | Provider fees                             | Gatekept: one AI agent approved so far (S) [A1] | Low                                              | Low                                                 | Skip                             |
| Discord bot                                         | Yes                                                        | Yes                                | Strong inside servers                   | Port of Telegram handler    | S to M       | Free                                      | Low; review at 10,000 users [D1]                | Low with slash commands                          | Low                                                 | Later                            |
| Slack app                                           | Yes (channels)                                             | Yes                                | Per workspace                           | New; maps to company space  | M            | Free                                      | Low; 5 installs before Marketplace (S) [S1]     | Medium                                           | Low until B2B has pull                              | Later                            |
| Google Chat app                                     | Yes (spaces)                                               | Yes                                | Per Workspace domain                    | New                         | M            | Free                                      | Low; Marketplace review [G1]                    | Medium                                           | Low                                                 | Later                            |
| Messenger                                           | Not confirmed for consumer groups                          | -                                  | -                                       | -                           | -            | -                                         | -                                               | -                                                | Low                                                 | Skip                             |
| LINE / Viber                                        | LINE yes [L1]                                              | Yes                                | -                                       | -                           | -            | -                                         | -                                               | -                                                | Not relevant to the five markets (unverified share) | Skip                             |

Effort scale: S = days, M = one to three weeks, L = more than a month, for one developer working with the current codebase.

---

## 4. Telegram

### 4.1 What the platform allows (first-party)

**What a bot sees in a group** [T1]

- With privacy mode **enabled** (the default): commands meant for it, messages sent via the bot (inline), and replies to its own messages.
- With privacy mode **disabled**, or if the bot is an admin: every message except those from other bots.
- Telegram says to disable it only when "absolutely necessary", and that "users can always see a bot's current privacy setting in the list of group members" [T2]. So a Waves bot with privacy mode off is visibly labelled as having access to messages. Changing the setting only takes effect when the bot is re-added to a group [T2].

**Rate limits** [T1]

- One message a second in a single chat (short bursts tolerated).
- "In a group, bots are not be able to send more than 20 messages per minute."
- About 30 messages a second for bulk notifications. Paid broadcasts raise this to 1,000 a second at 0.1 Stars per message over the free rate, and need 100,000 Stars and 100,000 monthly active users to enable.
- The Waves cap of 20 expenses a minute per chat sits exactly at the group limit, so a burst can already hit a 429. Low priority.

**Adding the bot: deep links** [T2]

- `https://t.me/<bot>?startgroup=<param>` prompts the user to pick a group and add the bot; the bot then receives `/start@bot <param>`. This is the one-tap "add Waves to my group" button for the website, the app's invite screen and every Instagram DM.
- `https://t.me/<bot>?start=<param>` opens a private chat with a parameter of up to 64 characters. Usable for attribution (`start=ig_split`).

**Inline mode** [T2]

- A user types `@bot something` in any chat, picks a result, and it is posted to that chat "via" the bot. A privacy-enabled bot receives messages sent via itself [T1].
- Use for Waves: `@wavesbot dinner 1200` could record an expense in a group where the bot is a member **with privacy mode on**. That gives natural-language entry without reading the whole chat, at the cost of typing the bot's name.

**Guest Mode (new)** [T2]

- A bot with Guest Mode enabled can be mentioned in any group or private chat **without being a member**. It gets a dedicated update with the summoning message and can send one reply.
- It "does not grant access to a chat's message history or participant list". Up to three guest bots per message.
- Telegram positions this for "AI assistants" and "temporary utility ... without cluttering the participant list, exposing messages or granting any permissions".
- Unverified: whether the guest update carries a stable chat identifier that would let Waves keep one ledger per chat. This decides whether Guest Mode can be a zero-install trial of the bot. Needs a one-hour spike.

**Ephemeral messages (new)** [T2]

- A bot can reply inside a group so that only one user sees it, and users can send ephemeral commands invisible to the rest of the group.
- Use for Waves: `/payme upi name@bank` and personal balance answers without showing the group. Removes an awkward moment from the current design.

**Mini Apps** [T2][T3]

- A bot can set a "Main Mini App" with a Launch button, screenshots and video on its profile, opened by `https://t.me/<bot>?startapp=<param>` [T3]. Telegram lists seven ways to launch one [T3].
- Opened from a direct link in a group, a Mini App receives `chat_instance`, "supporting shared usage by multiple chat members" [T2]. That is the hook for a shared ledger view inside the chat.
- **Mini App Store**: Telegram says more than 500 million of its users interact with Mini Apps monthly, and that successful apps "have the chance to be highlighted" in the 'Apps' tab of Search. Featuring is editorial; to raise the odds you "must" enable the Main Mini App, upload media demos and "accept payments in Telegram Stars" [T2]. There is no submission form described.
- Third-party catalogues ("Telegram Apps Center" and similar): I did not verify any of them. Unverified.

**Stars and money** [T4][T5]

- "All payments via bots and mini apps for digital goods and services inside Telegram apps must exclusively use Telegram Stars", to comply with Apple and Google rules; otherwise Telegram may hide the bot from mobile users [T4].
- Consequence: **Waves cannot sell Pro inside Telegram through RevenueCat or a web checkout link.** Either sell a Telegram-only Pro in Stars (new SKU, `/paysupport` command required [T4]) or sell nothing in Telegram and treat the bot as acquisition only. I recommend the second for now.
- Settling debts between friends is not a sale by the bot; the bot only prints a UPI id or a third-party pay link. I see no conflict with the Stars rule, but Telegram's terms give it sole discretion [T5]. Keep "I never move money" in every settle reply.
- Developers get 50% of revenue from Telegram Ads shown in the chat with their bot [T2]. Eligibility thresholds unverified.

**Developer terms that bind the bot** [T5]

- A privacy policy must be "easily accessible"; Telegram's standard policy applies by default, but a bot whose data handling it does not describe "must provide" its own, set in BotFather.
- Section 4.3: no collecting data "beyond what is essential", and never for datasets, machine-learning models or AI products. Waves' drop-in-memory design fits. Never log or train on group text.
- No unsolicited messages. Reminders to people who have not joined a split would be a violation.

### 4.2 Discovery and adoption

- **Loop:** organiser taps a `startgroup` link, picks the trip group, bot says hello, first expense is typed, the bot's reply shows balances to everyone. Every member sees Waves working without installing anything.
- **Where the organiser finds the link:** Waves website and app invite screen, Instagram DM auto-reply, Reddit and X replies already planned (Repo: `docs/marketing/growth-90-days-2026-12.md`), and Telegram's own bot search.
- **Conversion to accounts:** only through a claim link in the bot's replies ("See this in the Waves app: <join link>"). Without it the loop ends in Telegram.
- **Market fit caveat:** Telegram reported 1 billion monthly users in March 2025 (S) [T6]. I found no reliable figure for India, the US, UK, UAE or Australia, and no evidence about how many _friend and trip groups_ in India live on Telegram as opposed to WhatsApp. My expectation, unverified: a minority. The Telegram test measures whether the chat format converts, not the size of the Indian opportunity.

### 4.3 Existing Telegram expense bots

Telegram is not empty. Splitty launched in 2017 (84 Product Hunt points) [C18]; Lightsplit runs on Telegram and LINE with a Mini App (S) [C18]; Tab offers a Telegram group mode plus an app (S) [C18]; SplitMate, SplitKit and SplitFast exist (S) [C7][C18]; finerd uses `@finerds_bot` [C3]. None publishes user numbers I could verify. Read this as: the idea is easy to build and nobody has visibly won with it.

Waves' honest advantages over them: the same ledger opens in a full app on phone, watch and web; UPI hand-off; five languages in the app; open-source code that can back the privacy claim.

### 4.4 Privacy

- With privacy mode off, Telegram delivers all group text to Waves' server. The design drops it, but users must take that on trust, and Telegram labels the bot as having message access [T2].
- finerd makes the same claim: it reads mentions, replies, commands and messages "from party members saying they paid for something", and "everything else in the chat is left alone" [C3]. That behaviour also requires receiving all messages.
- Waves has one thing finerd does not: the handler is open source. Link the exact file from the bot's `/help` and privacy policy. That is a verifiable claim rather than a promise.
- Mention-only mode (privacy mode on, plus inline) is the safer alternative and loses the "just type it" magic. This is decision 2 in section 9.

### 4.5 Cost

Telegram charges nothing for bot messages at these volumes [T1]. Cost is Supabase: Pro includes 2 million Edge Function invocations a month, then $2 per million [SB].

Assumption: with privacy mode off, an active group sends 300 messages a month to the webhook, of which 15 are expenses or commands. With privacy mode on, only those 15 arrive.

| Monthly active groups | Invocations, privacy off | Marginal function cost | Invocations, privacy on | Marginal function cost |
| --------------------- | ------------------------ | ---------------------- | ----------------------- | ---------------------- |
| 1,000                 | 0.3M                     | $0 (inside 2M)         | 15,000                  | $0                     |
| 10,000                | 3M                       | about $2               | 150,000                 | $0                     |
| 100,000               | 30M                      | about $56              | 1.5M                    | $0                     |

Database load is the real cost, not invocations. Today each ignored chat line can cost up to three queries (section 2). At 100,000 groups that is up to 90 million queries a month, about 35 a second on average with peaks well above. Moving the regex check ahead of the first query removes most of it. Compute upgrade cost at that scale: not estimated.

### 4.6 Risks

- Low ban risk if the bot never messages people who did not interact with it [T5].
- Abuse: anyone can add the bot anywhere; impersonation inside a chat ("Sam paid 500") has no consent step (Repo: `docs/telegram-bot.md`). Acceptable for a test with a global cap on new chats per day.
- Reputational: one screenshot of "this bot can read all your messages" on X. Mitigate with the open-source link and a plain first message.

---

## 5. WhatsApp

This is the channel that matters most in India, so this section is the most careful. India WhatsApp user counts in circulation range from about 535 million to 854 million depending on the aggregator (S, conflicting) [W15]; I did not find a current Meta figure.

### 5.1 Can a bot be added to a group? (Groups API, December 2026)

What Meta's documentation says:

- "The Groups API is now open to all businesses with an Official Business Account (OBA)" [W1]. No date on the page; a search summary dates the opening to a June 2026 update (S).
- "Max group participants: 8." "Max groups you can create: 10,000 per business number." "Max Cloud API businesses per group: 1." [W1]
- "Groups are an invite-only experience where participants join using a group invite link you send them." [W1]
- "Since you cannot manually add participants to the group", you send people the invite link; join requests can require approval [W2].
- Not available to WhatsApp Business app numbers [W1].
- Unsupported in groups: interactive messages, commerce and authentication messages, disappearing and view-once messages, editing and deleting messages, calling [W1].
- "The business phone number used to create the group is always added to the group as the creator and admin." [W2]

What that means for Waves:

- **No**: a user cannot add a Cloud API bot to their existing "Goa trip" group. The docs describe only business-created groups, and a third-party guide (checked August to November 2026) says the same: no add-participant endpoint, existing groups cannot be adopted (S) [W12]. Meta's page does not state the negative in so many words; I mark "cannot be added to a user-created group" as strongly implied, not quoted.
- The inverse flow is possible in principle: Waves creates a new WhatsApp group per trip and sends the organiser an invite link to forward. But friends would have to join a _second_ group owned by a business, capped at 7 people plus the bot, with no buttons. That is a worse product than the Waves app's own join link.
- **OBA is the gate.** Meta's criteria: comply with the messaging policy; "registered on the WhatsApp Business Platform for at least 30 days"; business portfolio "verified through Business Verification"; two-step verification on; display name approved [W5]. The page I read lists no notability test; vendor guides say notability evidence (press coverage) is required (S, conflicting). Assume a new, unknown app may be refused; a refusal means a 30-day wait before reapplying [W5].

### 5.2 Group pricing

- Billed per delivered recipient: "you are charged each time a billable message is delivered to someone in the group" [W3].
- A customer service window "is opened between you and the entire group" when any member messages [W3].
- From 1 October 2026, utility messages inside the window are charged, and non-template replies are free only inside the number's monthly free tier of 1,000, with "each group send" consuming "one unit per delivered recipient" [W3].
- So a bot reply in a 6-person group costs 5 or 6 service messages, not one.

### 5.3 One-to-one bot flows (the realistic official route)

**How it works**

- A user messages the Waves number (from a `wa.me` link, a QR code or a click-to-WhatsApp ad). That opens a 24-hour customer service window in which Waves can reply freely with non-template messages; outside it, only approved templates may be sent [W6].
- The user types "dinner 1200 with Sam and Priya"; Waves replies with a confirm card and balances.
- WhatsApp gives Waves the sender's verified phone number, so the sender can be matched to a real Waves account (the repo already has `phone-verify` and `otp-send` functions) instead of a ghost.
- To reach the group, the bot replies with a ready-to-forward summary containing the group's durable join link. The user forwards it to the real WhatsApp group themselves. That is the only official way a Waves message lands in an existing group.

**Viral loop:** weaker than Telegram. Group members see a forwarded message with a link, not a live bot. It is closer to "the app's existing share-to-WhatsApp button, with a chat front end for the organiser".

**WhatsApp Flows.** Flows are Meta's structured forms inside a chat, for collecting details, presenting options and generating quotes, configured in Flow JSON [W8]. A Flow could replace a typed sentence with an "amount, paid by, split with" form. The overview I read does not state requirements, limits or pricing, and interactive messages are not supported in groups [W1], so Flows are a one-to-one feature. Optional polish, not needed for a first version.

### 5.4 Pricing

First-party structure [W4]:

- Per delivered message, by category (marketing, utility, authentication, service) and recipient country. Messages from users to the business are free.
- "Each business phone number has one free tier of 1,000 delivered service messages per month." No rollover.
- From 1 October 2026 Meta "resumed charging" for service messages beyond the free tier and for utility messages inside an open window.
- The free tier beyond 1,000 remains only for eligible government and non-profit organisations, to 31 December 2027.
- A click-to-WhatsApp ad opens a free entry point window of up to 7 days.
- Meta Business Agent (Meta's own AI) is charged at $2.00 per million tokens, about 4 to 5 cents a message by Meta's estimate. Waves does not need it: the parser is deterministic.
- New rate cards take effect 1 January 2027; INR rates for India are unchanged, USD rates to India decrease.

Rates. Meta publishes them as downloadable files I could not open from this machine, so the numbers below are **secondary** and must be checked against Meta's rate card before budgeting:

| Recipient market           | Marketing | Utility / authentication / service | Source                                          |
| -------------------------- | --------- | ---------------------------------- | ----------------------------------------------- |
| India                      | ₹0.8631   | ₹0.115                             | Press reports of the 1 Oct 2026 change (S) [W9] |
| North America (US, Canada) | $0.0250   | $0.0034                            | Vendor tables (S) [W10]                         |
| United Kingdom             | $0.0635   | $0.0220                            | Vendor tables (S) [W10]                         |
| United Arab Emirates       | $0.0576   | $0.0157                            | Vendor tables (S) [W10]                         |
| Australia                  | $0.0842   | $0.0113                            | One vendor table only (S) [W10]                 |

Meta's changelog confirms marketing-rate increases for the UAE (1 October 2026), the UK (1 July 2026) and India (1 January 2026) without giving figures on the page I read [W4].

**Cost model, one-to-one bot.** Assumption: each active group's organiser triggers 30 bot replies a month, all inside the service window; one phone number; 1,000 free.

| Monthly active groups | Billable replies | India (₹0.115) | North America ($0.0034) | UK ($0.0220) | UAE ($0.0157) | Australia ($0.0113) |
| --------------------- | ---------------- | -------------- | ----------------------- | ------------ | ------------- | ------------------- |
| 1,000                 | 29,000           | ₹3,335         | $99                     | $638         | $455          | $328                |
| 10,000                | 299,000          | ₹34,385        | $1,017                  | $6,578       | $4,694        | $3,379              |
| 100,000               | 2,999,000        | ₹344,885       | $10,197                 | $65,978      | $47,084       | $33,889             |

Not included: any proactive message outside the 24-hour window (a "you still owe ₹400" reminder is a utility or marketing template, charged per send, and needs opt-in [W6]); taxes; a Business Solution Provider's markup if one is used.

**Cost model, Groups API (hypothetical).** Same 30 replies, delivered to 5 other participants each, India rate: 1,000 groups ₹17,135; 10,000 groups ₹172,385; 100,000 groups ₹1,724,885 a month, and 100,000 groups needs at least ten numbers because of the 10,000-group cap [W1].

**Read-across.** In India the one-to-one bot is cheap relative to any plausible revenue per group only if most replies stay inside the free tier or the group shows ads in the app. In the UK, UAE or Australia each reply costs roughly an order of magnitude more than in India (the exact multiple depends on the exchange rate, which I have not fixed); a WhatsApp bot there needs a reason to exist beyond "nice to have". Against Pro at ₹699 a year and a Free tier funded by ads the bot cannot show, WhatsApp replies are a pure acquisition cost.

### 5.5 Policy for a finance-adjacent bot

From the WhatsApp Business Messaging Policy [W6]:

- Contact only with opt-in; honour opt-outs.
- Do not ask people to share "full length individual payment card numbers", financial account numbers or personal ID numbers in chat. Waves' `/payme` design already refuses account numbers (Repo). A UPI id is a payment address, not an account number; I believe it is acceptable but the policy text does not name UPI. Unverified. Safest: collect pay handles in the app, not in WhatsApp.
- Prohibited regardless of licence: "Payday loans, paycheck advances, peer-to-peer lending, debt collection, and bail bonds", and "real, virtual, or fake currency".
  - Expense splitting is none of these. But wording matters. A bot that sends "you owe Sam ₹400, pay now" to a non-user reads like debt collection. Reminders must go only to people who opted in, and should be phrased as the group's ledger, not a demand.
  - The company space's "advances" feature (salary advances tracked by an employer) must not be marketed in WhatsApp as a "paycheck advance" product. It is bookkeeping, not lending; keep that distinction explicit.
- Automation is allowed inside the 24-hour window, but there must be "prompt, clear, and direct escalation paths" to a human (email or web support counts).

AI rule: since 15 January 2026 Meta bars general-purpose AI assistants from the Business Platform; bots that serve a specific business function remain allowed (S) [W11]. A Waves bot that only records expenses and shows balances is a specific function. It must not answer open questions.

Verification steps and lead time: Meta Business Verification of the portfolio, a dedicated phone number, display-name approval, a payment method; OBA only if groups are wanted, at least 30 days after registration [W5]. None of this needs code, and all of it can start now.

### 5.6 The unofficial route (what finerd appears to do)

- finerd's help page: message its private number, receive a contact card for a second "group number", save it, add it to your group like a person. "Only the group number works in groups" [C3].
- That is exactly what the official API cannot do (5.1). Inference: the group number is an ordinary WhatsApp account automated through a linked-device client or similar. Not verified; finerd does not say.
- WhatsApp's Terms: users must not, "through automated or other means", reverse engineer the services, gain unauthorised access, or engage in "bulk messaging, auto-messaging, auto-dialing, and the like"; WhatsApp may disable or suspend accounts [W7].
- Open-source libraries for this (Baileys, whatsapp-web.js) carry their own warnings that use may violate the Terms and that bans are the user's risk (S) [W14]. Ban behaviour is reported as unpredictable (S) [W14].
- What a ban would mean for Waves: every group that added the number loses the bot at once, mid-trip, with balances stranded unless a claim link already moved people to the app. For a product whose promise is "your shared money record is safe", that failure is worse than not having the feature.
- There is also a data-protection angle: an unofficial client receives every message in every group it sits in, decrypted on Waves' server, with no platform-level privacy mode at all.

My advice: do not build this. If the owner wants WhatsApp-in-group badly enough to accept the risk, the minimum safeguards are a separate legal entity or brand for the number, a claim link in the first message, and a written plan for the day the number dies. Decision 1 in section 9.

### 5.7 Summary for WhatsApp

| Route                                   | In existing group | Official       | Cost at 10,000 groups (India)  | Risk                        | Verdict           |
| --------------------------------------- | ----------------- | -------------- | ------------------------------ | --------------------------- | ----------------- |
| Cloud API one-to-one + forward-to-group | No                | Yes            | about ₹34,000 a month (model)  | Policy and quality rating   | Build after gates |
| Groups API (business-created, max 8)    | No                | Yes, OBA only  | about ₹172,000 a month (model) | OBA refusal                 | Not now           |
| Ordinary number in groups               | Yes               | No (inference) | Infra only                     | Bans, Terms breach, privacy | Advise against    |

---

## 6. Instagram

### 6.1 What is allowed

Instagram has no bot-in-group mechanism for businesses. What it has is one-to-one messaging between a professional account and a person, through Meta's API, and that supports the acquisition pattern the owner asked about.

**Private replies to comments (the "comment SPLIT" pattern)** [I1]

- When someone comments on your post or Reel, your app may send one DM to the commenter: "Only one message can be sent to the commenter."
- "The message must be sent within 7 days" of the comment. For Live, only during the broadcast.
- "Follow-up messages can only be sent if the recipient responds, and must be sent within 24 hours of the response."
- Needs comment webhooks and permissions `instagram_business_basic` and `instagram_business_manage_comments` (Instagram Login) [I1].

**Messaging windows and content** [I2]

- Standard window: 24 hours after the person's last message. "Messages sent within the standard messaging window may contain promotional content."
- Sponsored messages and news messaging are not available on Instagram, so there is no paid way to message outside the window.
- Automation must disclose itself "when required by applicable law"; Meta recommends disclosing anyway.

**Limits reported by vendors, not confirmed in Meta's page:** a cap of 750 private replies an hour per account, and the comment trigger firing only on a person's first comment under a post (S) [I5][I6].

**Not allowed / not possible**

- Cold DMs to people who have not commented or messaged: the API offers no way to start a conversation, by design [I1][I2].
- Follow/unfollow bots, auto-likes, auto-comments, scraping, bought followers, and any tool that logs in as you instead of using Meta's API. I could not retrieve Instagram's Terms of Use text on this machine, so I am not quoting it; the direction is uncontroversial and ManyChat states that automation is allowed only "using Meta-approved tools" following Meta's messaging policies (S) [I9]. Unverified wording.

### 6.2 Tools and price

ManyChat pricing page, read 6 December 2026 [I3]:

| Plan      | Monthly | Annual (per month) | Active contacts a month | Notes                                                             |
| --------- | ------- | ------------------ | ----------------------- | ----------------------------------------------------------------- |
| Free      | $0      | $0                 | 25                      | 2 channels, up to 4 live triggers, templates to reply to comments |
| Essential | $17     | $14                | 250                     | 2 channels                                                        |
| Pro       | $39     | $29                | 2,500                   | 3 channels including WhatsApp                                     |
| Business  | $99     | $69                | 7,500                   | All channels                                                      |
| Advanced  | $199    | $139               | 25,000                  | All channels                                                      |

- A person who triggers a comment-to-DM automation counts as an active contact (S) [I4]. So Free is used up by 25 commenters in a month.
- ManyChat changed its model on 2 March 2026; older accounts may see legacy plans (S) [I4]. Check the price shown at sign-up.
- Alternatives named in search results: Chatfuel, Wati, respond.io [I5][I6]. Not compared in depth; ManyChat is the default because it is the cheapest route to a test.
- Build-it-yourself: the Instagram API itself shows no per-message fee in the pages I read [I1][I2]. Whether an app that only serves Waves' own account needs App Review is unverified. Not worth building until volume passes 2,500 contacts a month ($39).

### 6.3 Why it matters for India

DataReportal reports about 515 million Instagram ad-reach users in India in October 2026, with the caveat that ad reach is not monthly active users (S) [I8]. Instagram is where Indian trip and flatmate content is watched; Waves' existing social plan already commits to three Reels a week (Repo: `docs/marketing/social-plan-2027.md`). The DM layer turns those views into a link in someone's inbox instead of "link in bio".

### 6.4 Broadcast channels

- One-to-many announcements to followers who join. The invite link "can't be turned off" but can be reset [I7].
- Eligibility is reported inconsistently: creator account only (Buffer, 2024); creator or business with about 10,000 followers (ContentStudio, 2026) (S, conflicting) [I7]. Check inside the Instagram app on the Waves account.
- Use: weekly changelog and polls for existing followers. It retains; it does not acquire. The existing plan starts it in month 2; I agree, and it is low priority until there are a few hundred followers.

The full Instagram plan is section 10.1.

---

## 7. Other channels

### 7.1 iMessage

- **Apple Messages for Business** is Apple's official channel, reached only through Apple-approved messaging providers. In June 2026 Poke was reported as the first and so far only third-party AI agent approved, with conditions including live human support and clear AI labelling (S) [A1]. I found nothing saying Messages for Business supports group threads. Unverified. It is a customer-service channel, not a group-bot platform.
- **iMessage app extensions** (an app drawer inside Messages) ship with the iOS app. A Waves extension could insert a "split this" card into any conversation. It reaches only people who already installed Waves, so it is a retention feature. Not researched further.
- **Third-party phone-number lines.** finerd's iMessage agent is a +1 phone number you add to a group; it cannot tell when it is added, works only if everyone uses Messages on Apple devices, and "never replies inside a thread" [C3]. Vendors sell such lines at roughly $29 to $195 a month each with per-line limits (S, vendor claims) [A2]. This is not Apple's business channel; Apple's tolerance of it is unverified.
- **Verdict: skip.** It serves the US, Waves' second-priority market, at a per-line cost, on an unofficial footing, and cannot serve mixed Android/iPhone groups at all.

### 7.2 Discord

- Bots join servers officially and for free. Since 11 June 2026 privileged-intent review is triggered at 10,000 users reachable across servers, not at 100 servers, with annual re-application [D1]. Discord recommends slash commands over reading message content [D1].
- Fit: the Telegram handler ports almost directly, with slash commands (`/spent 300 airbnb`) replacing free text, which also removes the privacy question.
- Audience: gaming, student and hobby communities; strong in the US and UK, not where Indian family and trip money is discussed (unverified).
- **Verdict: later.** A cheap port if Telegram proves the format.

### 7.3 Slack

- Fit is the company space: an employee posts a claim in a channel or DM, the owner approves with a button.
- Apps are free to build; a Marketplace listing needs a review and, per Slack's 2026 guidance, at least 5 active workspace installs before submission (S) [S1]. Apps can be installed without being listed [S1].
- Reality check from the repo's own sales playbook: the B2B target is owner-managed contractors with 5 to 25 field workers, who coordinate on WhatsApp, not Slack. Slack fits agencies and startups, a different customer.
- **Verdict: later**, and only if a company prospect asks for it.

### 7.4 Google Chat

- Chat apps are published through the Google Workspace Marketplace SDK; public apps need Marketplace review, and the public/private choice cannot be changed after publishing [G1].
- Same fit and same caveat as Slack, with a smaller ecosystem. **Verdict: later.**

### 7.5 Facebook Messenger

- The Messenger Platform uses the same 24-hour window rules as Instagram [I2]. Group bots were announced in 2017 (S) [M1]; I found no current first-party documentation that consumer Messenger group bots are available. Unverified.
- ManyChat covers Messenger in the same plan as Instagram [I3], so the comment-to-DM funnel can run on a Facebook Page at no extra work if the Reels are cross-posted. **Verdict: no separate effort.**

### 7.6 LINE and Viber

- LINE officially allows one Official Account per group chat [L1]. LINE's markets are Japan, Taiwan and Thailand; Viber's are Eastern Europe and parts of South-East Asia. I did not find usage data for the five Waves markets and believe both are marginal there (unverified). **Verdict: skip.**

---

## 8. Market comparison

Verified means I read a first-party or Product Hunt page; traction columns say what could be confirmed.

### 8.1 Chat-native splitters

| Product                | Channel                                  | How it works                                                                                                                                                                                                                        | Price                                                                                | Traction I could verify                                                                                                                                               | Weaknesses                                                                                                                                                                                                                                                                                        |
| ---------------------- | ---------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **finerd split**       | WhatsApp, Telegram, iMessage groups; web | Add a phone number (WhatsApp, iMessage) or `@finerds_bot` (Telegram) to the group; write "finerd, taxi 30" or "I paid 90 for pizza"; receipt photos split by item; settle in a private chat with Wise, Venmo or PayPal [C2][C3][C4] | Split is "free, with no limits"; finerd Pro $14.99 a month for personal finance [C2] | Product Hunt 4 Dec 2026: 378 points, daily rank 2; $1M raised (round dated Oct 2025, investor listed as FRACTAL); 5 makers; 0 reviews [C1]. No user numbers published | Every member needs a finerd account, created from the chat [C3]; WhatsApp group presence appears to rest on an ordinary number (inference); iMessage only for all-Apple groups [C3]; settlement rails are Western (no UPI seen) [C2]; page says nothing about how group messages are handled [C2] |
| **SplitChat**          | WhatsApp one-to-one (appears)            | "Send Hi, add your friends, enter the total" [C10]                                                                                                                                                                                  | Not stated                                                                           | Product Hunt listing, 0 reviews, solo maker, site on GitHub Pages [C10]                                                                                               | Looks like a side project; status unknown                                                                                                                                                                                                                                                         |
| **Pango**              | WhatsApp chatbot                         | Shared account per trip, add expenses by message, auto-split, balances [C11]                                                                                                                                                        | Not stated                                                                           | Product Hunt listing, 0 reviews, solo maker [C11]                                                                                                                     | Status unknown; group vs one-to-one not stated                                                                                                                                                                                                                                                    |
| **WhatsYourShare**     | App plus WhatsApp logging                | Groups with events; "log expenses via WhatsApp"; AI receipt scan; Venmo and PayPal [C12]                                                                                                                                            | "Free to start. No ads" [C12]                                                        | Product Hunt listing, 0 reviews, solo maker [C12]. Site returned 403                                                                                                  | WhatsApp mechanism not verified                                                                                                                                                                                                                                                                   |
| **SplitBot**           | WhatsApp                                 | Auto-registers group members by WhatsApp ID; equal or custom rupee splits (S) [C19]                                                                                                                                                 | Unknown                                                                              | Peerlist project page only (S)                                                                                                                                        | Unverified; if it sits in groups it has the same unofficial-route question                                                                                                                                                                                                                        |
| **SplitMate**          | Web/PWA plus Telegram bot                | AI split from receipt or plain English; bot in group chats [C7]                                                                                                                                                                     | Bot "free to use" [C7]                                                               | Claims "thousands of users", no number; page invites people to "join the beta" [C7]                                                                                   | Looks pre-launch; generic template sections on the site                                                                                                                                                                                                                                           |
| **Lightsplit**         | Telegram and LINE, with Mini App         | Multi-currency, minimal-payment settlement (S) [C18]                                                                                                                                                                                | Unknown                                                                              | Product Hunt listing (S)                                                                                                                                              | Unverified                                                                                                                                                                                                                                                                                        |
| **Tab**                | App plus Telegram group mode             | Type, speak or photograph a receipt (S) [C18]                                                                                                                                                                                       | Unknown                                                                              | Google Play listing (S)                                                                                                                                               | Unverified                                                                                                                                                                                                                                                                                        |
| **Splitty**            | Telegram bot                             | Shared expenses in chat                                                                                                                                                                                                             | Free                                                                                 | 84 Product Hunt points in January 2017 [C18]                                                                                                                          | Nine years old; status unknown                                                                                                                                                                                                                                                                    |
| **CapyTab**            | XMTP chat (Base app)                     | Agent tracks expenses and prepares on-chain settlement transactions users approve in their wallet (S) [C8]                                                                                                                          | Unknown                                                                              | A GitHub repo configured for a test network (S) [C8]                                                                                                                  | Crypto-only audience; looks like a hackathon or testnet build. I could not confirm its own URL                                                                                                                                                                                                    |
| **GenTeam (Genspark)** | Genspark's own group chat                | Message an agent "Coffee 5.75 and parking 12" (S) [C21]                                                                                                                                                                             | Unknown                                                                              | Vendor page (S)                                                                                                                                                       | Lives inside another product                                                                                                                                                                                                                                                                      |

### 8.2 "Chat-style" apps that are not bots

| Product              | What it is                                                                                                   | Price                                       | Traction                                                 | Note                                                                                                                                   |
| -------------------- | ------------------------------------------------------------------------------------------------------------ | ------------------------------------------- | -------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| **SaySplit**         | Android app; "just text what you paid", receipt photo, group chat inside the app [C5]                        | Free options; $49 lifetime launch deal [C5] | 7 Product Hunt points, 0 reviews; iOS on a waitlist [C5] | Same pitch as Waves voice, far less product                                                                                            |
| **HippoSplit**       | Web app with a chat-style input; maker says "not a chatbot"; guest link without account [C6]                 | Free [C6]                                   | 15 points, 0 reviews [C6]                                | Native apps "on the way"                                                                                                               |
| **Splitzy / Splitz** | I found "Splitz" (splitz.co.in), an iOS and Android app, 77 points in June 2023 [C9]                         | Free [C9]                                   | As stated                                                | I found no evidence it is a chat bot. Unverified                                                                                       |
| **Splitkaro**        | Indian app with in-app group chat and UPI; its Product Hunt name is "Splitkaro - Whatsapp for finance" [C13] | Free [C13]                                  | 65 points in 2019, bootstrapped [C13]                    | Already uses the phrase Waves treats as its internal motto. Another reason the sales playbook is right to keep it out of external copy |

### 8.3 Incumbents

| Product              | Chat integrations                                                                                                                                   | Price                                                                                                                                          | Traction                                                                                                                        | Weakness Waves can use                                         |
| -------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| **Splitwise**        | No official chat bot found. Third-party automations via Zapier, IFTTT and Make; community Telegram bots, one archived in 2023 (S) [C14]             | Pro about $4.99 a month or $39.99 a year on the App Store; free plan caps new expenses per day, reported as 3 to 5 (S, sources disagree) [C14] | $30.2M raised, latest $20M Series A in April 2021, 11 to 50 staff [C14]                                                         | The daily cap; no voice; no UPI                                |
| **Tricount** (bunq)  | None found                                                                                                                                          | Free                                                                                                                                           | 5.4M users at acquisition in 2022 (S); Play listing copy claims over 17M (S); bunq says users split £20.2 billion in 2025 [C15] | Europe-centred; bank-owned                                     |
| **Settle Up**        | None found                                                                                                                                          | Free with in-app purchases                                                                                                                     | App Store listing claims over 2.5M users (developer claim) [C16]                                                                | Dated                                                          |
| **Google Pay India** | Not a bot: inside a GPay group chat, "Split an expense" divides a bill and requests money; an Expenses tab shows who owes and sends reminders [C17] | Free                                                                                                                                           | Launched late 2021 (S) [C17]. Current usage unverified                                                                          | One bill at a time; no running ledger across a trip; GPay-only |
| **PhonePe**          | Not checked                                                                                                                                         | -                                                                                                                                              | -                                                                                                                               | Not researched. Unverified                                     |

### 8.4 What the comparison says

1. **Only one chat-native splitter has visible momentum, and it is four days old.** finerd's 378 points are launch-day attention, not retention. There are no reviews and no user counts [C1].
2. **The graveyard is large.** Splitty (2017), SplitChat, Pango, SplitBot, SplitMate: each shows the bot is easy to build and hard to distribute. None I checked has reviews.
3. **Nobody chat-native serves India properly.** finerd settles through Wise, Venmo and PayPal [C2]. The WhatsApp side projects from Indian makers show no traction. GPay's split is a single-bill request. A chat front end that ends in a UPI hand-off and a real app is an open position.
4. **finerd requires an account for every member** [C3]. Waves' ghost model is lighter at the start; finerd's is better for growth, because every participant becomes a user. Waves needs the claim link to get the same effect without the upfront friction.
5. **finerd splits free, forever, as a loss-leader for a $14.99 personal-finance subscription** [C2]. Waves cannot win on "more free". It can win on India rails, languages, the watch, and being a complete app.

---

## 9. Recommendation

### 9.1 The three decisions only the owner can make

**Decision 1. WhatsApp in groups: official only, or copy finerd?**

- Option A (recommended): official Cloud API one-to-one only. No in-group presence. Slower loop, no ban risk.
- Option B: ordinary number in groups. Strong loop, breach of WhatsApp's Terms [W7], risk of losing every group in one ban.
- Option C: wait for the Groups API to loosen. Apply for OBA once eligible and revisit. Costs nothing.
- A and C are compatible. I recommend A plus C.

**Decision 2. Telegram privacy posture.**

- Option A (recommended for the test): privacy mode off, natural language, as built. Publish the handler source link and a one-line promise in the hello message.
- Option B: privacy mode on; expenses via `/spent`, replies, inline `@wavesbot`, or Guest Mode. Nothing to defend, less magic.
- The setting can be changed later, but bots must be re-added to groups for it to take effect [T2], so switching after launch breaks existing groups. Decide before launch.

**Decision 3. Is the bot a product or a funnel?**

- If a funnel (recommended): every reply carries a claim link, success is measured in accounts, nothing is sold in Telegram, and the bot's feature set stays small.
- If a product: it needs Stars pricing [T4], item splits, settlement recording and localisation, and it competes head-on with a funded team giving the same thing away.
- A fourth, practical decision sits under this: deploying the bot is a production change (migration plus edge function). Per the standing rule, that waits for the owner's explicit go.

### 9.2 Why this order

- Telegram first because the marginal cost is days, the platform is friendly, and it answers the only question worth $0: do groups that start in chat keep using it, and do their members become users?
- Instagram alongside because it needs no engineering and every other channel needs traffic.
- WhatsApp third because it costs real build time and per-message money, and the official version lacks the viral loop. It earns its place only because it is where India is.
- Everything else waits because none of it addresses the actual constraint, which is reach.

---

## 10. 90-day roadmap (7 December 2026 to 6 March 2027)

All thresholds below are proposed hypotheses, set before the data exists so they cannot be moved afterwards. Adjust them now if they look wrong; do not adjust them later.

### Phase 0: ship the Telegram bot (days 1 to 10)

| Task                           | Effort | Detail                                                                                                                                                                                                                                                         |
| ------------------------------ | ------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Claim link                     | S to M | Bot mints the group's durable join link (service role) and adds one line to the "Recorded" reply and to `/balances`: "Open this in Waves: <link>". `invite-accept` already claims a ghost by `claimMemberId`; the join page needs to offer "I am <ghost name>" |
| Regex before database          | S      | In `route()`, run the `MONEY_CUE` test before `store.chat()`                                                                                                                                                                                                   |
| Global cap                     | S      | Maximum new chats per day; reply "busy, try tomorrow" beyond it                                                                                                                                                                                                |
| Privacy policy and source link | S      | Set in BotFather [T5]; `/help` links to the handler file in the public repo                                                                                                                                                                                    |
| `startgroup` link              | S      | "Add to Telegram group" button on the website, in the app's invite screen and in the Instagram DM [T2]                                                                                                                                                         |
| Events                         | S      | `bot_chat_created`, `bot_member_joined`, `bot_expense_recorded`, `bot_claim_opened`, `bot_claim_completed`, with `start` parameter as source                                                                                                                   |
| Decide privacy mode            | -      | Decision 2, before the first public link                                                                                                                                                                                                                       |

Not in phase 0: Mini App, Stars, item splits, localisation, Guest Mode. Each is a "later, if".

### Phase 1: prove or kill Telegram (days 10 to 40)

Distribution: Instagram keyword TELEGRAM; replies in the Reddit and X threads already inventoried (Repo: growth plan); a short "split in your group chat" demo Reel; the Peerlist and Show HN posts already drafted, with the bot as a second headline.

| Metric           | Definition                                          | Pass by day 40 | Kill / park                                            |
| ---------------- | --------------------------------------------------- | -------------- | ------------------------------------------------------ |
| Activated chats  | Chats with 2 or more members and 3 or more expenses | 50             | Under 15 despite 1,000 or more `startgroup` link opens |
| Group depth      | Median members joined per activated chat            | 3 or more      | Under 2 (people use it solo; no loop)                  |
| Week-2 retention | Activated chats with an expense in days 8 to 14     | 25%            | Under 10%                                              |
| Claim rate       | Ghosts who complete a claim into a Waves account    | 5%             | Under 1% after the link has been live 3 weeks          |
| Abuse            | Chats created that never record an expense          | Under 50%      | Over 80%, or any spam wave                             |

If it parks: leave the bot running (it costs nothing), stop promoting it, and stop building for Telegram.

### Phase 2: Instagram funnel (days 1 to 90, continuous)

See the Instagram plan in section 10.1. Gate at day 45.

### Phase 3: WhatsApp one-to-one (paperwork day 1; build days 35 to 65, gated)

- **Day 1, no code:** start Meta Business Verification, reserve a dedicated number, submit the display name. These have lead times and cost nothing. Check Meta's INR rate card by hand and replace the secondary figures in section 5.4.
- **Gate to build (day 35):** either Telegram passed "group depth" and "claim rate" (the format works), or at least 10 organisers in user conversations asked for WhatsApp by name. If neither, do not build; revisit at day 90.
- **Build (M):** new edge function with Meta webhook verification; reuse `planExpense` and `Store`; identify the sender by WhatsApp phone number and link to a Waves account through the existing phone verification; "which group?" picker; reply with a confirm card and a forwardable summary carrying the join link; a human escalation path (support email) in the help reply [W6]. Expense, balances and settle only: no open-ended answers [W11].
- **Launch in India only.** Per-reply cost in the UK, UAE and Australia is roughly an order of magnitude higher (section 5.4).

| Metric                                             | Pass by day 90       | Kill                          |
| -------------------------------------------------- | -------------------- | ----------------------------- |
| Organisers who log 3 or more expenses by WhatsApp  | 100                  | Under 20                      |
| Forwarded summaries that produce a join            | 20% of summaries     | Under 5%                      |
| Billable replies per activated organiser per month | Under 60             | Over 150 with no claim uplift |
| Quality rating / blocks                            | No warning from Meta | Any restriction               |

### Phase 4: one optional deepening (days 65 to 90)

Pick at most one, by data:

- Telegram passed strongly: Guest Mode spike and ephemeral `/payme`, then a Mini App wrapping the web ledger.
- A company prospect asked: Slack claim-submission app.
- Neither: nothing. Put the time into the app's own invite and join flow, which every channel lands on.

### 10.1 Instagram plan

This complements the content calendar in `docs/marketing/social-plan-2027.md` (three Reels and a carousel a week); it does not replace it. It adds the conversion layer.

**Goal.** Turn Reel viewers into people holding a Waves link in their DMs, and measure it. Instagram is acquisition only; nothing about the ledger happens there.

**Setup, week 1 (S, no code)**

1. Confirm the Waves Instagram account is a professional account (needed for the messaging API [I1]).
2. Connect ManyChat on the Free plan (25 contacts a month, 4 triggers) [I3]. Move to Essential ($14 to $17) the first month 25 is exceeded; to Pro ($29 to $39) past 250.
3. Create four keyword triggers (the Free limit), each a comment-to-DM flow:

| Keyword  | Used on                  | DM (one message, since only one is allowed until they reply [I1])                                                                                                         | Link                                                                      |
| -------- | ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| SPLIT    | General and meme Reels   | "Waves auto-reply here. Free app to split trips, flats and family costs. No daily limit. Tap to start: <link>. Reply TRIP, FLAT or FAMILY and I'll send the right setup." | Store-smart link, `utm_source=instagram&utm_medium=dm&utm_campaign=split` |
| TRIP     | Trip skits               | "Auto-reply from Waves. Start your trip group and share one link with everyone: <link>. Reply TELEGRAM if your group chat is on Telegram."                                | `utm_campaign=trip`                                                       |
| HISAB    | Hindi and Hinglish Reels | Same in Hinglish                                                                                                                                                          | `utm_campaign=hisab`                                                      |
| TELEGRAM | Bot demo Reel            | "Auto-reply from Waves. Add the bot to your group, then type what you paid: <startgroup link>"                                                                            | `t.me/<bot>?startgroup=ig` [T2]                                           |

4. Say "auto-reply" in the first line of every DM. Meta requires disclosure where the law does and recommends it elsewhere [I2].
5. Ask one question in the first DM. A reply opens the 24-hour window [I1], which is the only way to send a second message (the tailored link, or the Telegram button).

**Running it, weekly**

- Every Reel ends with a spoken and on-screen CTA: "Comment SPLIT and I'll DM you the link." One keyword per Reel.
- Pin a comment repeating the keyword. Reply publicly to the first few comments so the thread looks alive.
- Stories: a weekly link sticker plus "DM us TRIP" (story replies and DMs are user-initiated, so they open the window).
- Bio link: same UTM scheme, `utm_medium=bio`, so DM and bio traffic can be told apart.
- Reply by hand to anyone who writes a real question. Human replies inside the window are allowed and convert better than a bot loop.

**Do not**

- Use any tool that follows, likes, comments or DMs on its own, or that asks for the Instagram password rather than connecting through Meta's login.
- DM people who did not comment or message first. The API cannot, and manual mass DMs get accounts restricted.
- Run "comment to enter" giveaways that require tagging friends until the rules are checked; not researched here.
- Collect UPI ids, phone numbers or any payment detail in DMs.

**The real constraint: reach.** Comment-to-DM converts the audience a Reel already has. With a new account, 25 free contacts may last the whole month. So:

- Budget the effort toward Reels that travel (the "who owes who" scenarios and split-math memes already planned), not toward more automations.
- Creator collaborations: when a creator posts the Reel, the comments land on their post. Whether Waves' automation can reply to comments on a Collab post is unverified. Simplest working arrangement: the creator says "comment SPLIT", and the creator's own tool sends the Waves link, or the caption carries the link in bio.
- Paid: click-to-Instagram-Direct ads open a messaging window for up to 7 days [I2]. Not recommended until the organic DM-to-activation rate is known.

**Metrics** (first-party events plus ManyChat counts)

| Step                   | Measure                                         | Target by day 45 (hypothesis)                   |
| ---------------------- | ----------------------------------------------- | ----------------------------------------------- |
| Comment rate           | Keyword comments per 1,000 Reel views           | 3                                               |
| DM delivered           | Private replies sent / keyword comments         | Over 90% (lower means the automation is broken) |
| Link tap               | Taps / DMs delivered                            | 40%                                             |
| Install or web sign-up | UTM-attributed accounts / taps                  | 25%                                             |
| Activated              | Accounts that create a group and add an expense | 40% of sign-ups                                 |
| Cost                   | Tool cost per activated user                    | Under ₹50                                       |

**Gate at day 45.** Continue if at least 30 activated users came through DM links, or the DM path converts at twice the bio-link rate. Otherwise keep the automations (they cost little) but stop designing content around them.

**Broadcast channel.** Check eligibility in the app [I7]. If available, open it in month 2 as planned, post the weekly changelog and one poll. Do not spend creative time on it before 500 followers.

**Month-by-month**

| Month         | Focus                                                                                                         | Automation cost |
| ------------- | ------------------------------------------------------------------------------------------------------------- | --------------- |
| December 2026 | Four triggers live; CTA on every Reel; baseline numbers                                                       | $0              |
| January 2027  | Add TELEGRAM demo Reel if bot is live; two creator tests; upgrade plan only when the cap is hit               | $0 to $17       |
| February 2027 | Keep the two best keywords; drop the rest; decide on paid click-to-Direct test from January's conversion data | $17 to $39      |

---

## 11. Risks and what I could not verify

### Risks

| Risk                                                                   | Likelihood        | Effect                                              | Mitigation                                                                           |
| ---------------------------------------------------------------------- | ----------------- | --------------------------------------------------- | ------------------------------------------------------------------------------------ |
| Telegram is not where Indian friend groups talk                        | High (unverified) | Bot test under-reads India demand                   | Treat Telegram as a format test; decide WhatsApp on its own gate                     |
| No top-of-funnel: nobody finds the bot                                 | High              | Dead bot, wasted week                               | Instagram funnel and existing Reddit/X plan carry the link; kill criteria in phase 1 |
| Privacy backlash to "reads all messages"                               | Medium            | Reputation damage out of proportion to size         | Open-source link, plain hello message, or privacy mode on (decision 2)               |
| Bot creates usage but no accounts                                      | Certain today     | No growth, no revenue                               | Claim link is phase 0's main task                                                    |
| WhatsApp cost grows faster than value                                  | Medium            | Acquisition cost per user with no revenue behind it | India only; cap replies; forward-to-group instead of proactive templates             |
| Meta policy reading: reminders look like debt collection               | Low to medium     | Number restricted                                   | Opt-in only, ledger wording, no reminders to non-users                               |
| Unofficial WhatsApp number banned (if option B is chosen)              | High over months  | Every group loses the bot at once                   | Do not choose B; if chosen, claim link first and a continuity plan                   |
| Abuse and impersonation in chats                                       | Medium            | Bad ledgers, support load                           | Caps, own-expense undo only, global new-chat limit                                   |
| finerd out-ships on features, free                                     | High              | Waves' bot looks thin                               | Do not compete on bot features; compete on India rails and the app behind the bot    |
| Founder bandwidth                                                      | High              | Half-built channels everywhere                      | One bot, one funnel, gates                                                           |
| Platform rule change (Stars-only, Groups API, pricing in January 2027) | Medium            | Rework                                              | Keep the bot acquisition-only; re-read Meta's rate card each quarter                 |

### Not verified

- Whether finerd's WhatsApp group number is an unofficial client. Inference from its help page and Meta's Groups API limits.
- WhatsApp per-message rates for every market in section 5.4. All secondary. Meta's rate-card files were not readable here.
- Whether OBA requires notability. Meta's page lists none; vendors say it does.
- The June 2026 date for the Groups API opening to all OBAs (search summary only).
- Whether a UPI id may be requested in a WhatsApp business chat under the messaging policy.
- Telegram user numbers for India and the other four markets; the share of friend-group chat on Telegram.
- Telegram Guest Mode update contents (stable chat id or not); Telegram Ads revenue-share eligibility; any third-party "Apps Center" directory.
- Instagram's Terms of Use wording on automation (page did not load); the 750-an-hour private-reply cap and first-comment-only rule (vendor reports); App Review requirements for a self-built integration; whether automations work on Collab posts; broadcast channel eligibility.
- Conversion benchmarks for comment-to-DM funnels. I found only vendor claims and no app-install data, so the targets in 10.1 are guesses.
- Apple Messages for Business and group threads; Apple's stance on third-party iMessage phone-number lines; the vendor prices in 7.1.
- Consumer Messenger group bots in 2026.
- LINE and Viber usage in the five markets.
- PhonePe's split feature (not researched). Current usage of Google Pay India's split feature.
- User numbers, status or pricing for SplitChat, Pango, SplitBot, SplitMate, Lightsplit, Tab, CapyTab and WhatsYourShare.
- Splitwise's exact free daily cap and current price (third-party sources disagree).
- Why finerd out-polled Waves on Product Hunt.
- `parseVoiceIntent` coverage of Hindi, Tamil, Arabic and Hinglish in typed chat. Not tested.
- Database compute cost for the bot at 100,000 groups.

---

## 12. Sources

F = first-party, read 6 Dec 2026. S = secondary. Telegram pages were read through a reader proxy because the domain is blocked on this machine.

### Telegram

- [T1] F. Bots FAQ: what messages a bot gets; rate limits; paid broadcasts. https://core.telegram.org/bots/faq
- [T2] F. Bot features: privacy mode, deep linking, inline, Guest Bots, AI agents, ephemeral messages, monetisation, Mini App Store. https://core.telegram.org/bots/features
- [T3] F. Mini Apps: main Mini App, direct links, launch methods. https://core.telegram.org/bots/webapps
- [T4] F. Bot Payments API for digital goods (Stars). https://core.telegram.org/bots/payments-stars
- [T5] F. Bot Platform Developer Terms of Service. https://telegram.org/tos/bot-developers
- [T6] S. Telegram reaches 1 billion users (March 2025). https://www.yahoo.com/news/telegram-hits-1-billion-active-011848089.html

### WhatsApp

- [W1] F. Groups API overview. https://developers.facebook.com/documentation/business-messaging/whatsapp/groups/
- [W2] F. Groups API reference (group management). https://developers.facebook.com/documentation/business-messaging/whatsapp/groups/reference/
- [W3] F. Groups API pricing. https://developers.facebook.com/documentation/business-messaging/whatsapp/groups/pricing
- [W4] F. Pricing on the WhatsApp Business Platform. https://developers.facebook.com/documentation/business-messaging/whatsapp/pricing
- [W5] F. Official Business Accounts. https://developers.facebook.com/documentation/business-messaging/whatsapp/official-business-accounts/
- [W6] F. WhatsApp Business Messaging Policy. https://whatsappbusiness.com/policy/
- [W7] F. WhatsApp Terms of Service. https://www.whatsapp.com/legal/terms-of-service
- [W8] F. WhatsApp Flows overview. https://developers.facebook.com/docs/whatsapp/flows
- [W9] S. India rates from 1 Oct 2026. https://www.freepressjournal.in/tech/how-much-does-india-have-to-pay-for-whatsapp-messages-from-october-1 and https://www.newsbytesapp.com/news/science/whatsapp-business-messages-get-costlier-in-india-from-today/story
- [W10] S. Vendor rate tables, October 2026. https://blog.getmanifest.ai/whatsapp-business-api-pricing-2026/ , https://whautomate.com/whatsapp-business-api-pricing , https://aistrikeforce.com/whatsapp-api-pricing
- [W11] S. TechCrunch, 18 Oct 2025, general-purpose chatbot ban. https://techcrunch.com/2025/10/18/whatssapp-changes-its-terms-to-bar-general-purpose-chatbots-from-its-platform/ . See also Meta's AI Providers pricing page cited as [ME2] in `docs/research/ai-assistant-distribution-2026-11-27.md`.
- [W12] S. Unipile, WhatsApp Group API limits (vendor selling an alternative; checked Aug to Nov 2026). https://www.unipile.com/whatsapp-group-api/
- [W14] S. Unofficial library disclaimers and ban reports. https://dev.to/muhammad_yasin_2347c75f3c/phrolova-baileys-9fn and https://whatsapp.checkleaked.cc/blog/avoid-whatsapp-ban
- [W15] S. India user counts (conflicting). https://techcrunch.com/2025/12/14/whatsapps-biggest-market-is-becoming-its-toughest-test and https://www.demandsage.com/whatsapp-statistics/

### Instagram and Messenger

- [I1] F. Instagram private replies. https://developers.facebook.com/docs/instagram-platform/private-replies
- [I2] F. Messenger Platform and IG Messaging API policy. https://developers.facebook.com/documentation/business-messaging/messenger-platform/policy
- [I3] F. ManyChat pricing. https://manychat.com/pricing
- [I4] S. ManyChat pricing explained (active contacts, March 2026 model, overages). https://manychat.com/blog/manychat-pricing-explained/ and https://www.activepieces.com/blog/manychat-pricing-2026-plans-and-contact-tier-costs
- [I5] S. Wati, comment automation limits. https://www.wati.io/blog/instagram-comment-automation
- [I6] S. respond.io, Instagram auto private replies. https://respond.io/help/instagram/instagram-auto-private-replies
- [I7] F/S. Broadcast channels. https://help.instagram.com/iphone-app/783859809732797 , https://buffer.com/resources/instagram-broadcast-channels/ , https://contentstudio.io/blog/instagram-broadcast-channels
- [I8] S. Instagram audience in India. https://datareportal.com/essential-instagram-stats and https://napoleoncat.com/stats/instagram-users-in-india/
- [I9] S. ManyChat, Instagram DM automation rules. https://manychat.com/blog/instagram-dm-automation-rules/
- [M1] S. Messenger group bots, 2017. https://venturebeat.com/ai/facebook-messenger-bots-work-in-groups-now-just-dont-expect-them-to-chat

### Apple, Discord, Slack, Google, LINE, hosting

- [A1] S. Poke approved on Messages for Business, June 2026. https://appleinsider.com/articles/26/06/04/first-ai-agent-for-messages-business-chat-approved-by-apple and https://9to5mac.com/2026/06/04/apples-messages-app-on-iphone-now-has-a-third-party-ai-agent/
- [A2] S. iMessage API vendors and prices. https://www.sendblue.com/blog/imessage-api-pricing-comparison , https://blooio.com/blog/best-imessage-api-2026 , https://www.usecarly.com/blog/messages-dev/
- [D1] F. Discord, note to app developers (11 June 2026). https://support-dev.discord.com/hc/articles/40281523410967 . See also https://docs.discord.com/developers/gateway/you-might-not-need-a-privileged-intent
- [S1] F/S. Slack Marketplace guidelines. https://docs.slack.dev/slack-marketplace/slack-marketplace-app-guidelines-and-requirements/ and https://docs.slack.dev/slack-marketplace/is-your-slack-app-ready-for-the-slack-marketplace (read via search summary)
- [G1] F. Publish Google Chat apps (read via search summary). https://developers.google.com/workspace/chat/apps-publish
- [L1] F. LINE group chats (read via search summary). https://developers.line.biz/en/docs/messaging-api/group-chats/
- [SB] F. Supabase pricing. https://supabase.com/pricing

### Competitors

- [C1] F. Product Hunt, finerd split (profile and launch data via Product Hunt, 6 Dec 2026). https://www.producthunt.com/products/finerd-split and https://www.producthunt.com/posts/finerd-split-2
- [C2] F. finerd split site. https://finerd.ai/split
- [C3] F. finerd help. https://help.finerd.ai/debts/split-expenses-in-whatsapp , https://help.finerd.ai/debts/split-expenses-in-telegram , https://help.finerd.ai/debts/split-expenses-in-imessage
- [C4] S. Third-party summary of finerd's docs. https://chatgate.ai/post/finerd-split
- [C5] F. Product Hunt, SaySplit. https://www.producthunt.com/products/saysplit
- [C6] F. Product Hunt, HippoSplit. https://www.producthunt.com/products/hipposplit
- [C7] F. SplitMate. https://splitmate.pages.dev
- [C8] S. CapyTab, found only through a search summary of a GitHub repo; Base app chat agents. https://docs.base.org/base-app/agents/chat-agents
- [C9] F. Product Hunt, Splitz. https://www.producthunt.com/products/splitz
- [C10] F. Product Hunt, SplitChat. https://www.producthunt.com/products/splitchat
- [C11] F. Product Hunt, Pango. https://www.producthunt.com/products/pango
- [C12] F. Product Hunt, WhatsYourShare. https://www.producthunt.com/products/whatsyourshare
- [C13] F. Product Hunt, Splitkaro. https://www.producthunt.com/products/splitkaro
- [C14] F/S. Splitwise: Product Hunt profile https://www.producthunt.com/products/splitwise ; pricing and limits https://getfinny.app/blog/splitwise-pricing-2026 and https://www.moneycrashers.com/splitwise-review/ ; third-party automations https://zapier.com/apps/splitwise/integrations/telegram and https://ifttt.com/connect/splitwise/telegram
- [C15] S. Tricount. https://techcrunch.com/2022/05/03/bunq-to-acquire-group-expenses-app-tricount/ , https://press.bunq.com/260369-shared-expenses-in-the-uk-hit-1-16-billion-as-social-spending-dominates , https://www.similarweb.com/app/google/com.tribab.tricount.android
- [C16] F. Settle Up, App Store listing. https://apps.apple.com/app/id737534985
- [C17] F/S. Google Pay India, split an expense. https://support.google.com/pay/india/answer/11420982 ; launch coverage https://www.xda-developers.com/google-pay-india-split-bill/
- [C18] F/S. Telegram bots: Splitty https://www.producthunt.com/products/watcher-joaquim ; Lightsplit https://www.producthunt.com/products/lightsplit ; Tab https://play.google.com/store/apps/details?id=com.watak.tab ; SplitKit https://alternativeto.net/software/splitkit/about/
- [C19] S. SplitBot. https://peerlist.io/sebabratakundu/project/splitbot
- [C21] S. GenTeam by Genspark. https://www.genspark.ai/tools/ai-expense-tracker

### Repository

- `docs/telegram-bot.md`, `supabase/functions/telegram-bot/handler.ts`, `logic.ts`, `store.ts`
- `packages/db/prisma/migrations/20270309100000_telegram_bot/migration.sql`
- `docs/group-join-link.md`, `supabase/functions/invite-accept/`
- `docs/research/ai-assistant-distribution-2026-11-27.md`
- `docs/marketing/sales-playbook.md`, `docs/marketing/social-plan-2027.md`, `docs/marketing/growth-90-days-2026-12.md`
