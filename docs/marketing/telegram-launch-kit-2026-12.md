# Telegram bot launch kit (drafted 7 Dec 2026): AWAITING OWNER APPROVAL

Nothing here is live, posted or submitted. The bot is not public yet: it waits on the BotFather token, the @username and the events migration (see `HANDOFF-marketing-session.md`). Every copy below uses the literal placeholder `<bot_username>`; replace it everywhere once the username exists (without the `@` in links, with it in prose).

Facts used, and where they come from (only claim these):

- Add the bot to a group, write "I paid 300 for Airbnb", it records and splits equally among everyone who has joined, or among the people named ("split with Sam and Priya"). Source: `docs/telegram-bot.md`, `supabase/functions/telegram-bot/logic.ts`.
- Anyone who types `/join`, an expense or a command is added. Someone who only chats is never charged.
- Currency from the text (`$ € £ ₹`, `rs`, `inr`, `usd`, `eur`, `gbp`, `aed`, `aud`, `cad`, rupees, dollars, pounds, euros, dirhams) or the group's currency (the first expense's).
- "$10 each" is read as a per-person amount and multiplied by the people sharing it.
- It asks instead of guessing: more than one amount in a message, an uneven split, or a name it does not know.
- `/balances`, `/settle` (fewest payments), `/undo` (your own last expense only), `/payme upi name@bank` or `/payme cashapp $name`. Web rails get a pay link with the amount filled in; UPI shows the id to copy. Account numbers are refused. It never moves money and does not record payments.
- Ordinary chat is read in memory and dropped. `/help` links the privacy policy and the handler's source code on GitHub.
- Friends need no app. "Recorded" and `/balances` replies carry "Open this in Waves", which opens a private chat with the bot and gives that person a link to take their name in the app.
- Not supported in chat (do not imply it): uneven splits, recording a settlement, editing an expense (only `/undo`), receipts or voice in Telegram.

Owner decisions already made: privacy mode off (the bot reads the group and drops chatter), bot is a funnel into the app, no Telegram Stars, nothing sold in Telegram.

---

## 1. BotFather texts

Character counts checked with a script on 7 Dec (Telegram limits: name 64, description 512, about 120).

### Bot name (`/setname`)

```
Waves
```

Fallback if the owner wants the purpose visible in search results (27 chars):

```
Waves: split group expenses
```

### `/setdescription` (shown in an empty chat under "What can this bot do?"; 459 chars)

```
I keep track of shared costs in your Telegram group.

Add me to a group, then write what you paid the way you would tell a friend: "I paid 300 for Airbnb" or "dinner 1200 split with Sam and Priya". I split it equally, show the balances, and /settle lists who pays whom.

Friends do not need an app. I never move money and never ask for bank details. Ordinary chat is read in memory and dropped.

Privacy: https://wavs.co.in/en/privacy
More: https://wavs.co.in
```

### `/setabouttext` (shown on the bot's profile; 102 chars)

```
Split group expenses in your chat: type "I paid 300 for Airbnb". Never moves money. https://wavs.co.in
```

### `/setcommands`

Paste as one message after choosing the bot:

```
join - Add yourself so you are included in splits
balances - Who is owed and who owes
settle - Who should pay whom, with pay links
undo - Remove the last expense you added
payme - Share how to be paid, e.g. /payme upi name@bank
help - What I can do, privacy and source code
```

### Other BotFather settings (from `docs/telegram-bot.md`)

- `/setprivacy` -> Disable (owner decision). Re-add the bot to any test group afterwards.
- `/setjoingroups` -> Enable.
- `/setprivacypolicy` -> `https://wavs.co.in/en/privacy`.
- `/setuserpic` -> `website/public/brand/waves-mark.png` (512 x 512, used for Peerlist).

---

## 2. "Add to group" links (`startgroup`)

Each opens Telegram's group picker; when the bot is added, the payload is stored as the chat's `source` (`telegram_chats.source`) and on the `bot_*` events. Every source below matches `[A-Za-z0-9_-]{1,64}` (checked).

| Where it goes                           | Source          | Link                                                   |
| --------------------------------------- | --------------- | ------------------------------------------------------ |
| Website button (wavs.co.in)             | `web`           | `https://t.me/<bot_username>?startgroup=web`           |
| Instagram bio                           | `ig_bio`        | `https://t.me/<bot_username>?startgroup=ig_bio`        |
| X bio (@waves_app_hq)                   | `x_bio`         | `https://t.me/<bot_username>?startgroup=x_bio`         |
| App invite screen                       | `invite_screen` | `https://t.me/<bot_username>?startgroup=invite_screen` |
| Reddit launch posts (section 5)         | `reddit_launch` | `https://t.me/<bot_username>?startgroup=reddit_launch` |
| X launch link replies (section 3)       | `x_launch`      | `https://t.me/<bot_username>?startgroup=x_launch`      |
| YouTube video descriptions (@waves_app) | `yt_desc`       | `https://t.me/<bot_username>?startgroup=yt_desc`       |
| Optional extra: Instagram TELEGRAM DM   | `ig_dm`         | `https://t.me/<bot_username>?startgroup=ig_dm`         |
| Optional extra: bot directory listings  | `directory`     | `https://t.me/<bot_username>?startgroup=directory`     |

The two "optional extra" rows are suggestions, not in the original list: `ig_dm` separates the comment-to-DM funnel from the bio link (the research plan measures them separately), and `directory` shows whether the catalogs in section 6 send anyone. A directory usually asks for the plain bot link (`https://t.me/<bot_username>`); give the `startgroup` one only where the form accepts any URL.

---

## 3. X launch queue (@waves_app_hq)

All rows `draft`. Dated relative to launch day (the day the bot is live and tested in a throwaway group). Times in IST follow the playbook windows: global posts in UK lunch or US East morning, India posts 09:00 to 14:00. Ratio: 4 global, 2 India. `[L]` rows are the link reply about 15 minutes after the post. No competitor names, no meme lists.

Media: no Telegram clip exists yet in `infra/art/videos/`. Record one 15-second screen capture of a real test group (see section 4 beats) and save it as `infra/art/videos/x/telegram-demo.mp4`; a second cut showing `/settle` as `telegram-settle.mp4`.

Text: " / " means a line break.

| #    | When (IST)       | Group · format                        | Text                                                                                                                                                                                                                                                                                                                                      | Media                                  | Status |
| ---- | ---------------- | ------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------- | ------ |
| TG1  | Launch day 18:45 | Timely · Launch (global)              | Most trip money gets sorted out in the group chat anyway, with someone scrolling back to find who paid for what. / Waves now works inside Telegram. Add the bot to your group and write "I paid 40 for fuel". It splits it equally between everyone who has joined and shows the balances. / Nobody in the group needs to install an app. | infra/art/videos/x/telegram-demo.mp4   | draft  |
| TG1L | Launch day 19:00 | (link)                                | (reply to #TG1) Add it to a group in one tap: https://t.me/<bot_username>?startgroup=x_launch / It's free. Type /help in the chat for the commands.                                                                                                                                                                                       | –                                      | draft  |
| TG2  | Launch day 22:00 | Teach · How-to list (global)          | Splitting costs in a Telegram group, start to finish: / 1. Everyone who shares costs types /join once. / 2. Write expenses as you'd say them: "dinner 120 split with Sam and Priya". / 3. Type /settle at the end. It lists the fewest payments, with a pay link where the payment app has one. / The bot never moves the money itself.   | infra/art/videos/x/telegram-settle.mp4 | draft  |
| TG3  | Launch +1 11:30  | Conversation · Answer the FAQ (India) | Does everyone in the group need the app? / No. Add the Waves bot to your Telegram group and write "I paid ₹1200 for the villa". It splits it, keeps the hisaab and shows who owes whom. / When it's time to settle, /payme upi name@bank lets the bot show your UPI id to whoever owes you.                                               | infra/art/videos/x/telegram-demo.mp4   | draft  |
| TG3L | Launch +1 11:45  | (link)                                | (reply to #TG3) Add it to your trip group: https://t.me/<bot_username>?startgroup=x_launch                                                                                                                                                                                                                                                | –                                      | draft  |
| TG4  | Launch +1 18:30  | Opinion · Principle (global)          | A bot that reads your group chat should be able to show what it does with the rest of the conversation. / The Waves bot reads messages in memory and drops anything that isn't an expense or a command. Nothing else is stored. / The handler is open source, and /help links to the exact file, so anyone can check.                     | –                                      | draft  |
| TG4L | Launch +1 18:45  | (link)                                | (reply to #TG4) The code: https://github.com/dmadan86/waves/blob/main/supabase/functions/telegram-bot/handler.ts / Privacy policy: https://wavs.co.in/en/privacy                                                                                                                                                                          | –                                      | draft  |
| TG5  | Launch +2 19:00  | Story · Behind the scenes (global)    | The hardest part of a chat bot for money is knowing when to stay quiet. / "See you at 5" and "I have 3 dogs" contain numbers, so the Waves bot only looks at a line with a money word or symbol in it. / Two amounts in one message, an uneven split, or a name it doesn't know: it asks you, and records nothing until you resend.       | –                                      | draft  |
| TG6  | Launch +3 10:30  | Teach · Example (India)               | Flatmates on Telegram: one message per bill is enough. / "I paid ₹2400 for electricity" is split between everyone who joined. "Wifi 900 split with Ravi" only between the two of you. / /balances shows the running total any time, and /undo removes your last entry if you typed it wrong.                                              | infra/art/videos/x/telegram-demo.mp4   | draft  |
| TG7  | Launch +4 21:30  | Conversation · Ask (global)           | Question for people who plan group trips: / Is your group chat on Telegram, WhatsApp, or something else? / The Waves bot works in Telegram groups today, and we're deciding where to go next. Hearing what your group actually uses helps.                                                                                                | –                                      | draft  |

Notes:

- TG4 and TG5 describe behaviour in `logic.ts` (`MONEY_CUE`, `planExpense`) and the "Privacy and security" section of `docs/telegram-bot.md`. If the handler changes, re-check before posting.
- TG7 does not promise WhatsApp. The research plan gates WhatsApp on data; keep it that way in public.
- A line with no currency uses the group's currency, which is the first expense's, else USD. So India copy always shows ₹ or "rupees" on the example (TG3, TG6), and the Lisbon Reel uses €. TG1 and TG2 are currency-neutral on purpose.
- Add the `x_bio` link to the @waves_app_hq bio on launch day (owner signs in).

---

## 4. Instagram Reel (15 s demo)

Record a real throwaway Telegram group on a phone (three test accounts). Screen capture, no voice needed; captions carry it. Vertical 9:16.

### On-screen text beats

| Time        | Screen                                                                | On-screen text                           |
| ----------- | --------------------------------------------------------------------- | ---------------------------------------- |
| 0.0–2.0 s   | Group chat "Lisbon trip", a few normal messages                       | Trip money, sorted in the group chat     |
| 2.0–4.5 s   | Tap group name, Add members, pick the Waves bot; bot says hello       | Add the Waves bot                        |
| 4.5–7.0 s   | Two friends type /join; bot replies "Added ..."                       | Everyone types /join once                |
| 7.0–10.0 s  | Type "I paid €90 for dinner"; bot replies with the split and balances | Write it like you'd say it               |
| 10.0–12.5 s | Type /settle; bot lists who pays whom                                 | /settle: who pays whom                   |
| 12.5–15.0 s | Hold on the reply; Waves logo                                         | Nobody needs the app. Never moves money. |

Keep the chat text in the clip real: messages actually sent to the bot, replies actually returned. If a reply's wording differs from the beats above, change the on-screen text, not the clip.

### Caption (link-in-bio version)

```
Trip costs end up in the group chat anyway. Now the group chat can keep the count.

Add the Waves bot to your Telegram group and write what you paid: "I paid €90 for dinner". It splits it equally between everyone who joined and shows who owes whom. Type /settle at the end for the fewest payments.

Nobody needs to install anything. The bot never moves money and never asks for bank details.

Add it from the link in our bio.

#groupTrip #travelWithFriends #splitTheBill #telegram #roommates
```

### Caption ("comment TELEGRAM" version, for the ManyChat keyword trigger)

```
Your trip group is on Telegram? Comment TELEGRAM and we'll send you the link to add the Waves bot.

Write "I paid €90 for dinner" in the chat and it splits it equally between everyone who joined. /balances shows who owes whom, /settle lists the fewest payments. Your friends don't need the app.

It never moves money and never asks for bank details.

#groupTrip #travelWithFriends #splitTheBill #telegram
```

Last on-screen beat for this version: `Comment TELEGRAM for the link`. Pin a comment: "Comment TELEGRAM and we'll DM you the link."

DM sent by the trigger (one message, as Meta allows before a reply; "auto-reply" disclosed in the first line):

```
Auto-reply from Waves. Here's the bot: https://t.me/<bot_username>?startgroup=ig_dm
Pick your group, then write what you paid, like "I paid €90 for dinner". Is your group mostly friends on a trip, or flatmates?
```

The question at the end invites a reply, which opens the 24-hour window for a human follow-up (research section 6.1).

---

## 5. Reddit (from u/Royal-Ad6443, each says "I built Waves")

House rules: max 3 promotional items a day, never the same text twice, read each sub's rules in a signed-in browser before posting, skip if promotion is banned. Reddit could not be fetched by tools on 7 Dec (mirrors also failed), so every rule below is **to check in the browser** unless marked [V]. Post on different days.

### 5.1 r/TelegramBots

- **Rules:** to check in browser. Search snippets of the feed show posts with a "Bot Submission" flair, which suggests bot posts are expected there (inferred, not read). Use that flair if it exists; read the sidebar and the wiki (`/r/TelegramBots/wiki/index`).
- **Angle:** builders and Telegram users; how it behaves, what it refuses.

Title: `I built a bot that splits group expenses from plain chat messages ("I paid 300 for Airbnb")`

```
I built Waves, an expense-splitting app, and this week added a Telegram bot so a group can use it without anyone installing anything.

How it works in a group:
- Everyone who shares costs types /join once (or just writes an expense).
- Write expenses as normal messages: "I paid 300 for Airbnb", "dinner 1200 split with Sam and Priya", "Sam paid 50 pounds for taxi".
- It splits equally between everyone who joined, or only the people you name, and replies with the balances.
- /settle lists the fewest payments. /payme lets each person add a payment id (UPI, Cash App and similar), and the bot shows a pay link where the app has one. It never moves money.

Things I chose on purpose:
- It runs with privacy mode off so plain lines work, so I made the rest verifiable: ordinary chat is read in memory and dropped, and /help links to the handler's source on GitHub.
- When it isn't sure (two amounts in one message, an uneven split, a name it doesn't know) it asks and records nothing.
- Only equal splits in chat. Uneven ones are in the app.

Add it to a group: https://t.me/<bot_username>?startgroup=reddit_launch

I'd like feedback from people who run bots: anything about the replies that would annoy your group?
```

### 5.2 r/SideProject

- **Rules:** to check in browser. Secondary sources describe it as launch-friendly; one moderator of a different sub says r/SideProject has few written rules. Not verified.
- **Angle:** the build decision (meet groups where the conversation already is), with one honest limitation.

Title: `I built a Telegram bot for my expense app so friends don't have to install anything`

```
I built Waves, a free app for shared money: trips, flats, families. The hardest part was never the maths. It was getting five people to install an app for one weekend.

So I added a Telegram bot. You add it to the group you already have, and people write what they paid as a normal message: "I paid 40 for fuel". The bot splits it equally between everyone who has typed /join, shows the balances, and /settle gives the fewest payments to square up.

Anyone who wants the full ledger later gets a private link from the bot that opens the same group in the app, with their name already in it.

What it doesn't do yet: uneven splits in chat, editing (only /undo of your own last expense), or recording that someone paid. I'd rather it ask than guess.

Try it in a group: https://t.me/<bot_username>?startgroup=reddit_launch
App and website: https://wavs.co.in

Question for anyone who has built a chat bot: did people actually read the bot's first message, or did you have to put the instructions somewhere else?
```

### 5.3 r/buildinpublic

- **Rules [V, read 4 to 6 Dec, see `where-to-post-2026-12.md`]:** "avoid posting solely for self-promotion. Instead, focus on sharing progress, lessons learned". Re-check in browser on the day.
- **Angle:** a lesson with real numbers from the launch, so post this only after launch +7 with first-week figures from `app_events` (`bot_chat_created`, `bot_expense_recorded`, `bot_claim_completed`). The bracketed numbers must be filled from real data or the sentences removed.

Title: `Week one of putting my app inside a group chat: what I measured`

```
I built Waves, an app for splitting shared costs. Last week I shipped a Telegram bot for it, with one question in mind: does a group use the bot without anyone installing the app?

What I set up before launch, so I couldn't move the goalposts:
- An "activated" chat means 2+ members and 3+ expenses.
- Every "add to group" link carries a source (website, Instagram, X, Reddit), so I can see which ones bring groups that actually use it.
- Pass or park at day 40: 50 activated chats, median 3+ members, 25% still adding expenses in week 2.

Week one: [N] groups added the bot, [N] reached "activated", [N] people opened the link to the full app. [One sentence on what surprised you.]

One design lesson so far: [fill from real feedback, e.g. which question the bot asked most often].

If you want to look: https://t.me/<bot_username>?startgroup=reddit_launch

What threshold would you use to decide a channel isn't working?
```

Subs considered and not used: r/Telegram (rules not read; large general sub, likely strict on bot ads; check in browser before ever posting), r/opensource (already used for the 7 Dec post; a second promotional post this soon is close to the under-10% guide), r/StartUpIndia (Saturday slot used 5 Dec; fine again later with a different text), r/travel, r/solotravel, r/backpacking (ban app promotion [V]).

---

## 6. Telegram bot directories and catalogs

Checked from this machine on 7 Dec 2026. Free listings only; paid extras are flagged and not recommended (the owner has declined paid slots so far). Submit only after the bot is live and the username is final. Each uses different wording (house rule: never the same text twice).

| #   | Catalog             | URL                                            | How to submit                                                                                                                                                                                                                                                       | Cost                                                                                  | Status of check                                                                                                     |
| --- | ------------------- | ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| 1   | TopTelegramBots     | https://toptelegrambots.com                    | "List Your Bot" (`/list-telegram-bot`): bot URL, optional website, logo (200 x 200), English description up to 750 chars, category, optional usage instructions up to 750 chars; then "Verify Listing" opens a Telegram bot to confirm ownership. Listed instantly. | Free listing. **Paid:** featured listing and sitewide sponsor "from $15/week" (skip). | [V] Active: reviews dated 4 and 6 Dec 2026 on the home page.                                                        |
| 2   | BotsArchive         | https://botsarchive.com (channel @BotsArchive) | Send the bot to **@BotsArchiveBot** in Telegram ("add a new one").                                                                                                                                                                                                  | No cost mentioned.                                                                    | [V] submission route from its About page. Current activity **unverified** (only date shown is the 2019 launch).     |
| 3   | Botostore           | https://botostore.com                          | "Add to Botostore" button on the home page.                                                                                                                                                                                                                         | Not stated.                                                                           | [V] Active: "131.7k bots added", listings dated 7 Dec 2026. Submission steps and cost **unverified** (button only). |
| 4   | TeleHunt            | https://telehunt.org                           | Founder's DEV post says submission is free.                                                                                                                                                                                                                         | Free (per founder).                                                                   | **Unverified:** site returned HTTP 522 on 7 Dec. Launched on Product Hunt 26 Jan 2026.                              |
| 5   | AllBots Store       | https://allbots.store                          | Product Hunt listing says "submit your bot for free".                                                                                                                                                                                                               | Free (per PH).                                                                        | **Unverified:** SSL handshake failed from here.                                                                     |
| 6   | Storebot.me         | https://storebot.me/add-bot                    | Form: name, email, title, image, bot direct link, languages, Telegram URL, status; optional website, X, description, info, commands.                                                                                                                                | No fee shown.                                                                         | Form [V]; footer says © 2020 and uploads are from 2020, so it **may be abandoned**. Low priority.                   |
| 7   | tdirectory.me       | https://tdirectory.me                          | "Submit a Channel/Group/Bot" form exists, but its link did not resolve.                                                                                                                                                                                             | Not stated.                                                                           | **Unverified.** Some listings are marked "[SCAM]"; low quality. Low priority.                                       |
| 8   | TGStat              | https://tgstat.com                             | Catalogs channels and chats; whether it lists bots is **unverified** (HTTP 403 from here).                                                                                                                                                                          | Free for channels (from memory, unverified).                                          | Check in browser.                                                                                                   |
| 9   | telegramchannels.me | https://telegramchannels.me/bots               | Has a bots section per its URL; submit route **unverified** (HTTP 403).                                                                                                                                                                                             | Unknown.                                                                              | Check in browser.                                                                                                   |

Skip:

- **telega.io**: an ad-monetisation marketplace, not a directory; needs 1,000 active users.
- **awesome-telegram-bots** (github.com/telegram-bot-sdk): only accepts bots built with the PHP Telegram Bot SDK. Waves' bot is a Supabase Edge Function, so it is not eligible.
- **Telegram's own "Apps" tab in Search**: editorial, aimed at Mini Apps, and asks for Telegram Stars payments. The owner decided no Stars, so not now.
- Telegram's own bot search works by username without any submission; a clear name ("Waves") and about text are what matter there.

### Submission blurbs (one per catalog; vary as needed)

**TopTelegramBots** (description, 486 chars; category: Utility or Finance if offered)

```
Waves splits shared costs inside your Telegram group. Add it to a trip, flat or family group and write expenses as normal messages: "I paid 300 for Airbnb" or "dinner 1200 split with Sam and Priya". It splits equally between everyone who typed /join (or only the people you name), shows balances with /balances, and lists the fewest payments with /settle. Nobody needs to install an app. It never moves money and never asks for bank details; ordinary chat is read in memory and dropped.
```

Usage instructions field:

```
1. Add the bot to your group. 2. Everyone who shares costs types /join. 3. Write an expense, e.g. "I paid 40 for fuel". 4. /balances any time, /settle at the end. /undo removes your own last expense. /payme upi name@bank (or cashapp $name) shares how you want to be paid.
```

**BotsArchive** (short; sent to @BotsArchiveBot)

```
@<bot_username> - Group expense splitter. Write "I paid 300 for Airbnb" in your group; it splits equally among members who joined and shows who owes whom. /settle for the fewest payments. Never moves money. Free.
```

**Botostore**

```
Waves keeps track of who paid what in a Telegram group. People type /join, then write expenses in plain words ("Sam paid 50 pounds for taxi"). The bot splits them equally, replies with balances, and /settle shows who pays whom, with pay links for web payment apps. Free, no app needed for friends, no bank details.
```

**TeleHunt / AllBots Store** (if the sites are up)

```
A bot for splitting trip, flat and family costs in a Telegram group. Write what you paid as a normal message and it records it, splits it equally and shows the balances. Commands: /join, /balances, /settle, /undo, /payme, /help. It never moves money; the code is open source. Made by Waves (https://wavs.co.in).
```

**Storebot.me** (fields)

- Title: `Waves`
- Languages: English (the bot's replies are English only; do not list other languages)
- Status: Online
- Website: `https://wavs.co.in`; X: `https://x.com/waves_app_hq`
- Description: `Split group expenses in your Telegram chat. Write "I paid 300 for Airbnb"; the bot splits it equally among members who joined and shows balances. /settle lists the fewest payments. Free, never moves money.`
- Commands: paste the `/setcommands` list from section 1.
- Email: wavesapp.hq@gmail.com

---

## Not verified (summary)

- The bot's username, live status and exact reply wording in production (placeholders used throughout).
- All Reddit rules except r/buildinpublic's (read 4 to 6 Dec; re-check). r/TelegramBots "Bot Submission" flair is inferred from search snippets.
- BotsArchive current activity; Botostore submission steps and cost; TeleHunt (down), AllBots Store (SSL error), tdirectory.me submit link, TGStat bot listing, telegramchannels.me (403); Storebot.me may be abandoned.
- The help-center article URL (`help.wavs.co.in`, path not checked), so no copy links to it.
- No Telegram demo video exists yet; X and Instagram rows need one recorded.
