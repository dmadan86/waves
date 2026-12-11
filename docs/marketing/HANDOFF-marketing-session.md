# Marketing session handoff (written 7 Dec 2026)

> `{SITE}` is the public site address and `{BRAND_HANDLE}` the new brand handle. Both are kept out of git on purpose; the owner has them.


Read this first when continuing the Waves marketing/sales session on another computer. Claude's saved notes ("memory") live only on the original Mac, so the rules that matter are copied here.

## What this session is for

- Marketing and sales only: plans, content, posting, directory and partner submissions, outreach drafts.
- No app code, builds, emulators or dev PRs here. Development requests go to the development session (on 7 Dec that was `baaki-a9`, which also accepted backend and website work with the owner's OK). If no dev session is open, ask the owner to open one.
- "Bots" means automated posting of our own content through official APIs or connected accounts. Never engagement bots, mass follow/like/DM, vote rings, or the same text in many places.

## House rules (copied from memory)

- **Approval:** nothing posts without the owner's OK. Queue rows stay `draft` until approved; the posting job only takes `todo` rows.
- **Tone on X (@waves_app_hq):** calm problem → what Waves does → one concrete detail. No meme lists (the owner deleted the "Goa plan status" post on 7 Dec for not looking professional).
- **Focus:** X first, organic only, no paid boosts until the owner says so. Instagram next. Audience is worldwide: about 2 global posts to 1 India post. Each post carries a short video where one fits.
- **Never name competitors** in public copy ("other split apps"). Founder story: lead with the problem (typing every expense, a daily cap, families paying as one unit), not "solo developer from India".
- **Reddit:** from u/waves_app (brand account, confirmed 7 Dec; was u/Royal-Ad6443), always say "I built Waves", max 3 promotional items a day, never the same text twice, check each sub's rules, skip subs that ban promotion. Reddit pages can't be fetched by tools; use a signed-in browser.
- **Accounts:** brand is "Waves". Address moved to **{SITE}** on 11 Dec 2026 (wavs.co.in still works). Gmail wavesapp.hq@gmail.com; Medium @{BRAND_HANDLE} (renamed from @wavesapp.hq on 11 Dec); X and Instagram @waves_app_hq (rename to @{BRAND_HANDLE} pending owner sign-in); YouTube @waves_app; Reddit brand u/waves_app (new u/{BRAND_HANDLE} pending owner sign-up). Post only from brand accounts, never the owner's personal ones. The owner signs in; Claude never handles passwords.
- **Browser privacy:** never save browser snapshots to files while personal accounts are open. Read pages with scoped scripts. On 7 Dec a separate Chrome profile with its own control port (9333) was used so personal tabs stayed out of it.
- **Paid listings:** the owner has declined paid priority slots so far (MCP Market $29/$69, mcp.so $39, AlternativeTo $15).

## Pages to open (claude.ai artifacts, private to the owner)

- Sales plan (3 engines, 2-day sprints, ready-to-send WhatsApp messages): https://claude.ai/artifact/MkoxCEwNMtSJ7pKg9QNs6w
- Chat-bot distribution research (Telegram, WhatsApp, Instagram, competitors, 90-day roadmap): https://claude.ai/artifact/V4ULbR2cMGeUC8vJy9Rn6c (source: `docs/research/chat-bots-distribution-2026-12.md`)
- Watch Quick add design variations: https://claude.ai/artifact/FEt4vHZj1ujgUEVGTU9bCJ

## Files in this folder

- `launch-log-2026-12.md`: everything posted or submitted, newest notes at the top of each day.
- `x-queue-dec-6-9.md`: live X queue (another session's scheduled job posts `todo` rows).
- `x-queue-dec-10-13.md`: next X queue built from the owner's 30-format swipe file, all rows `draft`, awaiting approval.
- `where-to-post-2026-12.md`: ranked places to post, plus the 6 Dec additions (StartupFeed, Indian Startup News, Apptisan, BestStartup).
- `muse-connector-submission.md`, `ai-directories-submission.md`, `claude-directory-submission.md`: AI directory packs.
- `growth-90-days-2026-12.md`, `sales-playbook.md`, `x-agent-playbook.md`, `channels-playbook.md`, `week-plans/`: plans.

## Status on 7 Dec 2026

Done:

- Product Hunt 4 Dec: 1 point, rank 401 (finerd split was #2 with 363). Lesson: launch sites reward an existing audience.
- AI directories: Claude (submitted 4 Dec), Meta Muse (submitted 5 Dec, id 02737e70-f710-4ee0-a3b6-4d00c5abe2d9), Google Connected Apps for Gemini + Search (waitlist, applied via Play Console 5 Dec), mcp.so (free issue https://github.com/chatmcp/mcpso/issues/8908), MCP Registry, Glama, mcpservers.org, mcptry, awesome-list PRs. PulseMCP paused (pulls from the MCP Registry). ChatGPT blocked by OpenAI business verification.
- Website: Lighthouse mobile went from 80 to 99 (accessibility 97 to 100), page weight 4.5 MB to 2.3 MB. Vercel Web Analytics is live (cookieless). The plan is Hobby, so custom click events need Pro; advice: use store campaign links instead.
- Owner decisions on Telegram: privacy mode off (bot reads the group, drops chatter), bot is a funnel into the app (no Stars), WhatsApp later via the official one-to-one Cloud API only.
- Wear app Play rejection ("Login Credentials"): sign-in instructions updated, 1.3.8 resubmitted (in review).

Waiting on the owner:

- Telegram bot go-live: BotFather token and @username (given to the dev session, never to chat), and OK for the events migration. Then launch posts plus Telegram bot directories.
- Approve rows in `x-queue-dec-10-13.md`; decide whether to replace the meme-style `todo` rows in `x-queue-dec-6-9.md` (#1, #3, #11, #12, #15).
- Sign in to X as @waves_app_hq and Reddit as u/waves_app so the drafted replies can go out: the "15 free apps" X post (https://x.com/Apoorvajosh/status/2127369890860610038) and the r/AppIdeas trip-budget thread (https://www.reddit.com/r/AppIdeas/comments/1yawbf8/; r/AppIdeas bans self-promotion, so reply without the app name or link, or skip). Drafts are in the session transcript; rewrite fresh if lost.
- Composio connections for Instagram and YouTube posting (links expire; regenerate with Composio MANAGE_CONNECTIONS). X needs the owner's own X developer app.
- Pitch emails to StartupFeed, Indian Startup News, Apptisan, BestStartup.in (drafts not yet written).
- Muse: if Meta emails for test access, draft the reply with the reviewer steps from `claude-directory-submission.md`; the owner adds the password.
- Backlog idea from r/AppIdeas: trip kitty and an "overspending" alert. Not sent to dev yet; owner to say yes or no.

## Sales plan in one paragraph

Three engines, run in 2-day sprints with a number each: (1) group invites: message 10 trip organisers or flatmates a day, each brings 3 to 6 people; (2) company pilots: founder-led WhatsApp outreach to owners of 5 to 25 person teams (contractors, travel agencies), 15-minute demo on their phone, close on "which supervisor sends the first real claim, by when"; (3) show it working: one 15-second video a day and listings that reach searching users. Week target to 11 Dec: 30 asks → 10 groups with 2+ people; 20 owner messages → 5 demos → 2 pilots; 5 videos.
