# X growth plan and first 14 days of posts (Wed 2 Dec to Tue 15 Dec 2026)

Status: draft for owner review. Nothing here has been posted. Written 2026-12-01.
Builds on `x-instagram-week-1.md` (week 1, 1 post a day) and `social-plan-2027.md` (voice, pillars, UTM rules).

Rules carried over:

- No invented numbers, user counts, ratings or testimonials. Only the Rs 1,665 / 3 people / Rs 555 style worked examples, which are arithmetic, not claims.
- Facts used in posts come from the repo: scans 20 Free / 300 Pro (`FREE_MONTHLY_SCANS`, `PRO_MONTHLY_SCANS` in `packages/core/src/billing/plans.ts`); advanced voice commands 10 Free / 100 Pro (`VOICE_AGENT_*` in `packages/core/src/voice/agentProtocol.ts`); Pro Rs 79/month, Rs 699/year; ads never in a money flow; MCP page copy in `website/src/i18n/dictionaries/en.json`. **Re-check these limits on the day you post.**
- Placeholders in square brackets, like **[FILL]**, must be replaced with real data or the post dropped.
- `social-plan-2027.md` held Pro calls to action until 28 Dec. This plan overrides that for X only, and only with informational Pro posts (what it adds, who should skip it), 6 of 56 posts. Delete them if you disagree.
- No competitor is named. No post attacks anyone.
- 0 hashtags in every draft; allow at most 1 on a post that joins a live trend.
- Do not post the D5 build-in-public post until the red-percentage budget ring is in the build users actually have (`cbb841bb0` is on `release/1.3.4`, which is still in store review).

---

## 1. Strategy

### 1.1 What the research says (and how much to trust it)

Most sources are marketing blogs and anecdotes, not X's own documentation. Treat every weight as a direction, not a number.

- Replies and conversation are the strongest signals; bookmarks (reference value) and watch time on native video also help; posts with external links are suppressed or get less reach. Sources: [SocialPilot](https://socialpilot.co/blog/twitter-algorithm), [Buffer](https://buffer.com/library/twitter-timeline-algorithm/), [Metricool](https://metricool.com/how-the-x-algorithm-works/), [Social Media Today on the open-sourced ranking factors](https://www.socialmediatoday.com/news/x-formerly-twitter-open-source-algorithm-ranking-factors), [PiunikaWeb](https://piunikaweb.com/2026/01/20/x-algorithm-open-source-tips-grow-reach-2026/). Specific multipliers (replies worth ~13x a like) are unofficial and unverified.
- One report says non-Premium accounts that post links get near-zero engagement since March 2026. Unconfirmed. Our rule is the safe one anyway: **no links in the main post, link goes in the first reply.** Consider X Premium only if link clicks stay near zero after two weeks (test it, do not assume).
- Best times: no consensus. SocialPilot's India windows (weekdays around 8-9 am and 6 pm IST, Thu 11 am and 6 pm) and RecurPost (9-11 am and 1-3 pm IST) point to the same morning and early-evening bands. Buffer says Tuesday 9 am and Wednesday strongest, Sprout says Tue-Thu midday to 6 pm and Saturday weakest (both local time, not IST). For UAE, one tool says 3-5 pm Gulf time (editorial baseline, low confidence). For UK, one anecdote says 8 pm UK. Every source says to check your own analytics. Sources: [SocialPilot best times](https://www.socialpilot.co/blog/best-time-to-post-on-twitter), [Buffer 8.7M posts](https://buffer.com/library/best-time-to-tweet-research/), [Sprout](https://sproutsocial.com/insights/best-times-to-post-on-Twitter/), [RecurPost](https://recurpost.com/blog/best-time-to-post-on-twitter), [TimeToPost UAE](https://timetopost.co/best-time-to-post/twitter/uae/), [Brandwatch](https://www.brandwatch.com/blog/best-time-to-post-x/).
- Build in public: for a new account, replies to slightly larger accounts drive early growth more than standalone posts (a common 70/30 reply-to-post effort split); 1-2 original posts a day plus a reply block is the usual solo-founder rhythm; X restricts repeated unsolicited or automated replies; your build-in-public audience is not necessarily your market. Sources: [Indie Hackers: 560k impressions in 10 days](https://www.indiehackers.com/post/how-i-got-560k-impressions-on-x-in-10-days-with-zero-followers-and-zero-ad-spend-33c1e4d720), [Indie Hackers: 30 to 1,000 followers in 14 days](https://www.indiehackers.com/post/how-i-went-from-30-to-1-000-followers-on-x-in-14-days-94fcd933e1), [DEV: solo founder X playbook](https://dev.to/jackbuilds/the-solo-founders-xtwitter-playbook-how-i-grow-an-audience-without-burning-out-55gg), [Alex Cloudstar: build in public playbook](https://alexcloudstar.com/md/blog/the-build-in-public-playbook-growing-your-personal-brand-on-x/), [Postory](https://postory.io/blog/build-in-public-x-playbook). These are anecdotes; do not expect the same results.

### 1.2 Audience segments

| Segment                       | Who                                                     | Where they are on X                              | What gets them                                                                            |
| ----------------------------- | ------------------------------------------------------- | ------------------------------------------------ | ----------------------------------------------------------------------------------------- |
| A. Friends and trips          | 18-35, Indian cities, flatmates, couples, trip planners | Humour, memes, travel and "relatable" threads    | Funny group-money moments, then a 10-second settle-up demo                                |
| B. Self-trackers              | Salaried 22-40, students                                | Personal finance India chatter                   | Short tips, voice demo, honest Pro limits                                                 |
| C. Small business owners      | Shops, workshops, clinics, agencies with 3-50 staff     | Small-business and GST chatter, less active on X | Wages, advances, bata, bills, "employees see only their own entries"                      |
| D. Tech and AI builders       | Devs using Claude, ChatGPT, Cursor, VS Code             | Indie hackers, open-source, MCP circles          | MCP server, AGPL, build-in-public. They will not all be customers; they share and amplify |
| E. Diaspora (UAE, UK, US, AU) | Indian friend groups and flatmates abroad               | Same humour, different hours                     | Rent, brunch and trip splits; UAE National Day, Christmas parties                         |

### 1.3 Five content pillars (56 posts)

| Pillar                                   | Posts | Share | What it is                                                                            |
| ---------------------------------------- | ----- | ----- | ------------------------------------------------------------------------------------- |
| P1 Money with friends (humour, seasonal) | 16    | 29%   | Relatable group-money jokes, polls, Goa, weddings, year-end parties, UAE National Day |
| P2 Quick money tips                      | 11    | 20%   | One-idea tips, how-to threads, polls on habits. Education, not advice                 |
| P3 Build in public                       | 9     | 16%   | What we ship, decisions, asks, open source. Real commits only                         |
| P4 Product demos and Pro value           | 11    | 20%   | 10-second screen recordings, company mode, honest Pro posts (6 of the 11)             |
| P5 AI and MCP for builders               | 9     | 16%   | Claude and other assistants adding expenses, setup tips, dev polls                    |

Pro posts are 6 of 56 (about 1 in 9), under the 1 in 8 cap.

### 1.4 Cadence: 4 a day or 1 a day?

**Recommendation: run all 4 slots for these 14 days as a test, but treat only slots 1 and 3 (09:00 and 18:30) as mandatory.** Slots 2 and 4 are short, low-effort (a demo clip, a poll or one-liner). Drop to 2 a day if you cannot also do the reply block. Reasons:

- The sources agree that replies, not post count, drive early growth for a zero-follower account. 4 posts with no replies loses to 1 post plus 20 good replies.
- Four slots give us four tests a day of format and time against the Buffer, Sprout and SocialPilot windows, which disagree. After 14 days we have our own data.
- Risk of 4 a day: dilution and burnout. The slots are spaced across waking hours, not every 6 hours, because 03:00 IST posts reach almost nobody we serve.
- Decision rule on day 15 (section 4): keep slots 2 and 4 only if their median replies and profile visits are at least about half of slots 1 and 3. Otherwise 2 a day.
- Floor if life gets busy: 1 post a day in slot 3 (18:30) plus 10 replies. Never skip the reply block to keep the posting streak.

### 1.5 Daily reply targets (the actual growth engine)

Aim for 20 replies a day, about 30-40 minutes, split into two blocks: after the 09:00 post (10 replies) and after the 18:30 post (10 replies). Quality over count: each reply adds a fact, a joke or a useful answer, never "check out my app".

| Topic                                 | Who to reply to                                                                                                                                 | Reply with                                                                                            |
| ------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| Group money humour (8/day)            | Indian meme, comedy and "relatable" accounts; people complaining about trip or flatmate splits; posts with "who owes who", "I'll send it later" | A short joke or your own version of the situation. No link                                            |
| Personal finance India (4/day)        | Money educators and fintech commentators with a larger but reachable audience; people asking "how do I track expenses"                          | One useful tip. If someone asks for an app, answer, mention Waves once, say it's free and open source |
| Travel and Goa/New Year (3/day)       | Travel creators and people posting trip plans                                                                                                   | Trip tips, "set the group before you go"                                                              |
| Indie hackers and open source (3/day) | Build-in-public founders, MCP and Claude/Cursor builders                                                                                        | Genuine feedback, a question, or a comparable lesson from our build. Follow people who reply to you   |
| UAE and UK diaspora (2/day)           | Expat and flatmate chatter in the Gulf and UK                                                                                                   | Local, warm, not salesy; use their currency in examples                                               |

Rules: reply within the first hour of the other person's post when possible; never reply with a link unless asked; never mass-reply or use automation (X restricts it); no replies on tragedies or political fights; if someone asks about another app, answer kindly and do not run it down. Keep a list of 30 accounts in X Lists ("Reply list") and refresh weekly. Do not invent handles: build the list yourself by searching the topics above.

### 1.6 Turning followers into Pro subscribers (honestly)

1. **Fix the profile first.** Bio: `Free, open-source app to split with friends, settle on UPI and track your money. iPhone and Android: wavs.co.in`. Link in bio: `https://wavs.co.in/?utm_source=x&utm_medium=bio&utm_campaign=2026-12_x-growth`.
2. **Pinned post:** D1 slot 1 (intro, build in public). Replace the pin on day 8 with the best-performing demo clip (decision in the weekly review).
3. **Free first, Pro second.** Most posts show something free (splitting, settle-up, offline). Pro appears in 6 posts and only says what it adds, what it costs, and who should not buy it.
4. **Say "skip it if you don't need it".** Honest limit posts (20 vs 300 scans, 10 vs 100 voice commands) build trust and convert the people who do hit limits.
5. **Link in first reply**, tagged `utm_content=dNN_sN` (for example `d05_s2`), so the review can tie installs and Pro starts to specific posts. The Play referrer and RevenueCat will show it **[real data needed]**.
6. **Reply to every reply** on a Pro post in the first two hours, answering price and limit questions plainly. Store prices outside India: "see the app for your price".
7. Never post a countdown, discount or "last chance" unless a real offer exists.

---

## 2. Posting schedule (IST)

| Slot | IST   | UAE (GST) | UK (GMT) | Why                                                                                          | Pillars in this slot                            |
| ---- | ----- | --------- | -------- | -------------------------------------------------------------------------------------------- | ----------------------------------------------- |
| S1   | 09:00 | 07:30     | 03:30    | India morning commute, matches the 8-11 am windows; saved tips and build-in-public read well | P2 tips (7), P3 build in public (4), P5 MCP (3) |
| S2   | 13:00 | 11:30     | 07:30    | India lunch break, 1-3 pm window; best for 10-second demos                                   | P4 demos and Pro (11), P5 (3)                   |
| S3   | 18:30 | 17:00     | 13:00    | India evening peak, UAE afternoon, UK lunch: widest overlap                                  | P1 humour (10), P3 (3), P5 (1)                  |
| S4   | 21:30 | 20:00     | 16:00    | India night scroll; UK afternoon; best for polls that invite replies                         | P1 (6), P2 (4), P3 (2), P5 (2)                  |

Reply blocks: 09:15-09:45 and 18:45-19:15 IST (right after S1 and S3).
Greetings (D1 UAE National Day) go out as normal; keep Christmas and 31 Dec posts warm, not salesy.

---

## 3. The 56 drafts

Format per post: **Text** (every line starting with `>` is one post, at most 280 characters; threads are numbered), **Visual**, **Link reply** (posted by the account as the first reply; `UTM` means `?utm_source=x&utm_medium=organic&utm_campaign=2026-12_x-growth&utm_content=<dNN_sN>` is added). `App` = https://wavs.co.in (iPhone and Android), `Repo` = https://github.com/dmadan86/waves, `MCP` = https://wavs.co.in/mcp.
Existing films: `infra/art/videos/personal-voice.mp4`, `home-offline-sync.mp4`, `personal-hero.mp4`, `personal-spending.mp4`, `personal-budgets.mp4`. "Record" means a new 10-second screen recording on a test account.

### Day 1, Wed 2 Dec

**D1 S1 09:00, P3 Build in public (pin this)**

> We're building Waves in public. It's a free, open-source app to split expenses with friends and settle on UPI. It also tracks your own money. I'll share what we ship, what breaks and what we get wrong. Tell us what annoys you about splitting bills.

Visual: none (or the app icon). Link reply: `Code: github.com/dmadan86/waves. App: wavs.co.in` + UTM.

**D1 S2 13:00, P4 Demo**

> Typing expenses is why most people quit tracking. So say it: "Paid 450 for lunch, split with Priya and Arun." Waves fills the amount, people and split, then shows you before it saves. English, Hindi, Tamil, Arabic.

Visual: `personal-voice.mp4` trimmed to 10 seconds. Link reply: `Try it, free to start: wavs.co.in` + UTM.

**D1 S3 18:30, P1 Humour**

> Every group trip has one person who says "I'll sort the money out later." Later is a place that does not appear on any map.

Visual: none. Link reply: `Settle it before "later" arrives. Group splitting is free: wavs.co.in` + UTM.

**D1 S4 21:30, P1 UAE moment**

> Happy UAE National Day to everyone in the Emirates. Rent, brunch, weekend drives: hope the only thing you're splitting today is dessert.

Visual: none (plain text, no flag emoji wall). Link reply: `Splitting with flatmates abroad? wavs.co.in` + UTM.

### Day 2, Thu 3 Dec

**D2 S1 09:00, P2 Tip thread (5)**

> 1/ How to split a trip without the awkward bit. Five steps.
> 2/ 1. One group per trip. Name it with the place and the month. Everyone joins before the first bill.
> 3/ 2. Log it the same day. Nobody remembers who paid for the second round.
> 4/ 3. Pick the split before the bill: equal, shares or exact amounts. If someone slept on the sofa, agree their discount up front.
> 5/ 4. Settle once, in the fewest payments. Waves works that out and opens UPI with the amount filled. Group splitting is free. Save this for your next trip.

Visual: none (or one screenshot of a trip group on tweet 5). Link reply: `App: wavs.co.in` + UTM.

**D2 S2 13:00, P5 MCP**

> You can now tell Claude "Add Rs 1,665 dinner, split 3 ways" and it lands in Waves. The MCP server works with Claude, ChatGPT, Cursor and VS Code. You approve access once, and the assistant only sees your own groups.

Visual: Record Claude adding an expense to a test group (10 seconds). Link reply: `Setup steps: wavs.co.in/mcp` + UTM.

**D2 S3 18:30, P1 Humour (Goa)**

> Goa villa maths. Rs 8,400 for the night, 6 people, Rs 1,400 each. Two left early. One "slept on the sofa." Nobody has ever settled this quickly.

Visual: none. Link reply: `Split by nights, shares or exact amounts: wavs.co.in` + UTM.

**D2 S4 21:30, P2 Poll**

> How do you track your own money right now?

Poll options: Notes app | Spreadsheet | A money app | Memory and hope. Visual: none. Link reply: `Reply with your setup. If you want something that fills itself from SMS and voice, we're at wavs.co.in` + UTM.

### Day 3, Fri 4 Dec

**D3 S1 09:00, P5 Open source**

> AGPL in plain words, not legal advice: you can read, run and change Waves. If you run a modified version as a service for other people, you share your changes too. For an app that holds your money notes, we like that anyone can check the code.

Visual: none. Link reply: `Repo: github.com/dmadan86/waves` + UTM.

**D3 S2 13:00, P4 Pro value (soft)**

> Waves is free to use. Group splitting is free: every split type, balances, settle-up. Pro (Rs 79/month or Rs 699/year in India) is for people who scan and speak a lot: more scans, more voice, no ads. If you don't need those, stay free.

Visual: none. Link reply: `Everything free and Pro, side by side in the app: wavs.co.in` + UTM.

**D3 S3 18:30, P3 Poll**

> Next on our list is up to you. Which would help you most?

Poll options: Trip summaries | Easier group setup | Personal money views | Company mode. Visual: none. Link reply: `Tell us why in the replies. App: wavs.co.in` + UTM.

**D3 S4 21:30, P1 Poll**

> A friend says "will send it later." How long before you ask?

Poll options: Same day | After a week | I wait for them | I never ask. Visual: none. Link reply: `If "I never ask" won, this is for you: wavs.co.in` + UTM.

### Day 4, Sat 5 Dec

**D4 S1 09:00, P2 Tip**

> Log it the same day. The expense you add at the table takes seconds. The one you reconstruct a week later takes an argument. Small habit, fewer awkward chats.

Visual: none. Link reply: `Add it by voice in seconds: wavs.co.in` + UTM.

**D4 S2 13:00, P4 Demo**

> Settling up should be one tap. Waves works out who pays whom in the fewest payments, then opens your UPI app with the amount already filled in.

Visual: Record the settle-up screen into the UPI hand-off (10 seconds, test account, no real bank details visible). Link reply: `Free for groups: wavs.co.in` + UTM.

**D4 S3 18:30, P1 Humour**

> Group chat after the trip. "Guys, who's collecting the money?" Long silence. Then a thumbs up from someone who didn't pay.

Visual: none. Link reply: `Keep the tab in one place: wavs.co.in` + UTM.

**D4 S4 21:30, P5 Poll**

> Would you let an AI assistant add expenses for you?

Poll options: Yes | Only if I confirm | No | What is MCP? Visual: none. Link reply: `If you picked "What is MCP?", here is the short version: wavs.co.in/mcp` + UTM.

### Day 5, Sun 6 Dec

**D5 S1 09:00, P3 Build in public (post only once live in the store build)**

> Shipped: the budget ring on Home now turns its percentage red once you go over budget. A small thing, but you shouldn't have to squint to know.

Visual: Screenshot of the ring over budget on a test account. Link reply: `App: wavs.co.in` + UTM.

**D5 S2 13:00, P4 Pro value (soft)**

> Receipt scans: 20 a month on Free, 300 a month on Pro. If 20 is plenty, stay free. If you scan every bill for a shop, a trip or a household, that's what Pro is for. We'd rather you know before you pay.

Visual: none. Link reply: `Plans in the app, store prices outside India: wavs.co.in` + UTM.

**D5 S3 18:30, P1 Wedding season**

> Wedding season in India: shagun, travel, outfits, gifts, a hotel block for the whole family. Someone is always keeping the tally in their head. Put it in one place instead.

Visual: none. Link reply: `Make a group for the wedding trip: wavs.co.in` + UTM.

**D5 S4 21:30, P1 Humour**

> The most dangerous sentence in any group: "I'll put it in the sheet later."

Visual: none. Link reply: `No sheet needed: wavs.co.in` + UTM.

### Day 6, Mon 7 Dec

**D6 S1 09:00, P2 Tip**

> Equal, shares or exact? Equal for a dinner where everyone ate about the same. Shares for a flat where one room is bigger. Exact when the bill has "my item" and "your item". Pick before the bill arrives, not after.

Visual: none (or a screenshot of the split types). Link reply: `All three in Waves, free: wavs.co.in` + UTM.

**D6 S2 13:00, P5 MCP**

> For devs: Waves has an MCP server. Add the address in your client, approve in the browser (normal OAuth sign-in), and your assistant can read your groups and add expenses as you. It works with Claude Code, Cursor and VS Code.

Visual: Screenshot of the setup page. Link reply: `Setup steps: wavs.co.in/mcp` + UTM.

**D6 S3 18:30, P1 Humour**

> Trip budget: Rs 20,000. Actual trip: Rs 20,000 plus "just this one thing", many times.

Visual: none. Link reply: `See the running total as you go: wavs.co.in` + UTM.

**D6 S4 21:30, P2 Poll**

> When do you actually check your money?

Poll options: Daily | Weekly | Salary day | When an SMS scares me. Visual: none. Link reply: `If it's the SMS: Waves can read them for you: wavs.co.in` + UTM.

### Day 7, Tue 8 Dec

**D7 S1 09:00, P5 Claude Code tip**

> Claude Code users: add Waves as an MCP server, run /mcp, choose Waves, sign in. Then ask "who owes me in the Goa group?" Asking questions first is a good, safe way to start.

Visual: Record the terminal steps (10 seconds). Link reply: `Server address and steps: wavs.co.in/mcp` + UTM.

**D7 S2 13:00, P4 Demo (company mode)**

> Wages, advances, daily allowance and bills for a small team, on one phone. Employees see only their own entries. Built for shops and workshops that run on WhatsApp and a notebook.

Visual: Record Companies mode adding an advance on a test company. Link reply: `Companies mode: wavs.co.in` + UTM.

**D7 S3 18:30, P3 Build in public (week one note, needs real data)**

> Week one on X. What got the most replies: [FILL]. What didn't land: [FILL]. What we're changing next week: [FILL].

Visual: none. Link reply: `Follow along, and tell us what to build: wavs.co.in` + UTM. Drop the post if you have nothing real to say.

**D7 S4 21:30, P1 Humour (flatmates)**

> Flatmate accounting: electricity splits by room, wifi by heads, and the milk by guilt.

Visual: none. Link reply: `Rent, bills and the milk: wavs.co.in` + UTM.

### Day 8, Wed 9 Dec

**D8 S1 09:00, P2 Tip (wedding season)**

> Wedding season tip: note the cash gift the same evening. By next week you won't remember who gave what, and you'll want to when it's your turn to give.

Visual: none. Link reply: `Keep a private note in Waves, offline too: wavs.co.in` + UTM.

**D8 S2 13:00, P4 Pro value (soft)**

> Free Waves shows ads. Never inside a money flow: not when you add an expense, split or settle. Pro (Rs 79/month, Rs 699/year in India) removes the ads and raises the scan and voice limits. Free stays free.

Visual: none. Link reply: `Details in the app: wavs.co.in` + UTM.

**D8 S3 18:30, P1 Humour (office party)**

> Office year-end party. "Let's just split it equally," said the person who ordered the most.

Visual: none. Link reply: `Split by what each person had: wavs.co.in` + UTM.

**D8 S4 21:30, P3 Ask builders**

> Builders: what would you want to read in the code of a money app before you trusted it? Honest question. Our repo is public.

Visual: none. Link reply: `Repo: github.com/dmadan86/waves` + UTM.

### Day 9, Thu 10 Dec

**D9 S1 09:00, P3 Decision log**

> Decision: group splitting stays free. Groups, every split type, balances and settle-up. We charge for convenience, like scans and voice, not for the thing you need to settle up with a friend.

Visual: none. Link reply: `App: wavs.co.in` + UTM.

**D9 S2 13:00, P4 Demo (receipt scan)**

> Scan the receipt, check what Waves read, save. For the trip bill that runs to three pages.

Visual: Record a scan on a test receipt (10 seconds, nothing personal). Link reply: `Free scans every month, more on Pro: wavs.co.in` + UTM.

**D9 S3 18:30, P5 Humour (AI)**

> Telling an AI "add the taxi, split 4 ways" and getting on with your evening is the future I was promised.

Visual: none. Link reply: `Works with Claude, ChatGPT, Cursor and VS Code: wavs.co.in/mcp` + UTM.

**D9 S4 21:30, P1 Humour**

> "Let's keep it simple and split everything equally." Said by the person who only ordered water.

Visual: none. Link reply: `Or split by what you ate: wavs.co.in` + UTM.

### Day 10, Fri 11 Dec

**D10 S1 09:00, P2 Tip**

> Month-end check in three lines: bills due, EMIs, card statement. If you know those three, nothing sneaks up on you. Repeats in Waves handle the first two.

Visual: none (or screenshot of repeats). Link reply: `Set them once: wavs.co.in` + UTM.

**D10 S2 13:00, P4 Pro value (soft)**

> Advanced voice commands: 10 a month on Free, 100 on Pro. Say "Paid 450 for lunch, split with Priya and Arun" in English, Hindi, Tamil or Arabic. If 10 is enough for you, stay free.

Visual: `personal-voice.mp4`, 10 seconds. Link reply: `Limits are shown in the app: wavs.co.in` + UTM.

**D10 S3 18:30, P1 Humour**

> Friday, 6 pm: "Just a quick dinner." Saturday, 10 am: a nine-item split and a group argument about the bread.

Visual: none. Link reply: `Quick dinner, quick settle: wavs.co.in` + UTM.

**D10 S4 21:30, P2 Poll**

> Why did you quit tracking money the last time?

Poll options: Too much typing | I forgot | It felt bad | I never quit. Visual: none. Link reply: `If it was typing, try voice: wavs.co.in` + UTM.

### Day 11, Sat 12 Dec

**D11 S1 09:00, P2 Tip (loans)**

> Lending money to a friend? Write it down the same day, with the amount and a date you both agreed. It's not distrust. It means neither of you has to remember. Loans live in Waves too.

Visual: none. Link reply: `Track loans, free to start: wavs.co.in` + UTM.

**D11 S2 13:00, P5 MCP explainer**

> What your AI assistant can do in Waves: read your groups, check balances, add expenses. Same permissions as your app, your data only, and it stays off until you connect it.

Visual: Screenshot of the MCP page "what is this" card. Link reply: `Setup for Claude, ChatGPT, Cursor, VS Code: wavs.co.in/mcp` + UTM.

**D11 S3 18:30, P3 Ask**

> Honest question: what's the one thing in Waves you'd remove? Apps get better by losing things. Reply and we'll read every answer.

Visual: none. Link reply: `App: wavs.co.in` + UTM.

**D11 S4 21:30, P5 Poll**

> Which AI assistant would you connect to your expenses first?

Poll options: Claude | ChatGPT | Cursor or VS Code | None. Visual: none. Link reply: `All of them work through MCP: wavs.co.in/mcp` + UTM.

### Day 12, Sun 13 Dec

**D12 S1 09:00, P2 Tip (Goa)**

> Going to Goa this month? Before you leave: make the group, add everyone, pick the currency. Two minutes now saves a hundred messages after. Waves works offline when the signal doesn't.

Visual: `home-offline-sync.mp4`, 10 seconds. Link reply: `App: wavs.co.in` + UTM.

**D12 S2 13:00, P4 Pro value (soft)**

> How we think about Pro: the free app does the job. Pro (Rs 79/month, Rs 699/year in India, store prices elsewhere) is convenience: more scans, more voice, no ads. Don't pay if you don't hit the limits. You can cancel any time in the store.

Visual: none. Link reply: `See your price in the app: wavs.co.in` + UTM.

**D12 S3 18:30, P1 Humour (Goa)**

> Goa group chat, day 3. "Who had the second round?" "Which second round?" "The one at Anjuna." "That was the third."

Visual: none. Link reply: `Log each round as it happens: wavs.co.in` + UTM.

**D12 S4 21:30, P1 Poll (New Year)**

> New Year plans?

Poll options: Goa | Hills | Home with family | Sleeping. Visual: none. Link reply: `Whichever you picked, make the group first: wavs.co.in` + UTM.

### Day 13, Mon 14 Dec

**D13 S1 09:00, P3 Ask**

> Honest ask: what's the most annoying thing about splitting expenses with friends? We read every reply and build from the answers, even when it isn't about our app.

Visual: none. Link reply: `App: wavs.co.in` + UTM.

**D13 S2 13:00, P4 Demo (loans)**

> Lent Rs 1,000 to Ravi? Add it as a loan with a due date. Waves tracks it and shows what's still pending. No spreadsheet and no "did I ask for it back?"

Visual: Record adding a loan on a test account (10 seconds). Link reply: `Free to start: wavs.co.in` + UTM.

**D13 S3 18:30, P1 Humour (roommates)**

> Roommate rule one: whoever pays the landlord becomes everyone's bank. Treat them well.

Visual: none. Link reply: `Split rent without the chasing: wavs.co.in` + UTM.

**D13 S4 21:30, P3 Build in public**

> Building in public isn't posting wins. It's showing the bugs too. Ask us anything about how Waves works: sync, offline, splits, voice. We'll answer here, and open an issue for what's missing.

Visual: none. Link reply: `Issues and code: github.com/dmadan86/waves` + UTM.

### Day 14, Tue 15 Dec

**D14 S1 09:00, P5 Builders ask**

> Devs: what would you ask an MCP-connected expense app to do? "Summarise my trip spend"? "Who still owes me?" Reply with your prompt and we'll tell you what works today.

Visual: none. Link reply: `Connect yours: wavs.co.in/mcp` + UTM.

**D14 S2 13:00, P4 Pro value (soft)**

> Planning to track money properly in January? Start free in December. Pro adds more scans and voice and removes ads, so upgrade only if you hit the limits.

Visual: none. Link reply: `App: wavs.co.in` + UTM.

**D14 S3 18:30, P1 Humour (UK/year-end)**

> Christmas party budget: "It's only 700 each." Ten items later: 1,900. Log as you go. (Pick your currency: rupees, dirhams or pounds, it hurts the same.)

Visual: none. Link reply: `Groups can use your currency: wavs.co.in` + UTM. **[confirm multi-currency groups in the current build before posting]**

**D14 S4 21:30, P2 Poll**

> Your 2027 money plan?

Poll options: Track everything | Just a budget | Clear loans | Survive. Visual: none. Link reply: `Start in December: wavs.co.in` + UTM.

---

## 4. Weekly review checklist

Do it Monday 10:00 IST, 30 minutes, from X Analytics (Content tab) plus the UTM log. Day 7 and day 14 are the first two reviews. Record real numbers only.

**Measure**

1. Per post: impressions, replies, bookmarks, reposts, likes, profile visits, link clicks (first reply). Rank by replies plus bookmarks per impression, not likes.
2. Per slot (S1 to S4): median replies and profile visits. This answers the 4-a-day question.
3. Per pillar: which pillar earned the most replies and the most profile visits.
4. Per format: demo video vs text vs poll vs thread.
5. Followers gained, and who: customers (segments A, B, C, E) or builders (D). Check 10 new followers by hand.
6. Reply block: replies posted, replies that got a reply back, follows from replies.
7. Funnel: link clicks, Play installs from the x referrer, groups created, Pro starts per `utm_content` **[real data needed]**.
8. Quality: any complaint, support question or sentiment worth acting on.

**Change the cadence when**

- Slots 2 and 4 have median replies and profile visits under about half of slots 1 and 3 for two weeks: drop to 2 a day (S1, S3) and spend the saved time on replies.
- Replies per post are low but impressions are fine: more questions and polls, fewer statements.
- Replies you post earn more follows than your own posts (likely early on): cut posting to 2 a day and raise reply targets to 30.
- A time slot repeatedly wins: move the weaker slot's time 1-2 hours toward it for a week and compare.
- Link clicks stay near zero while impressions are healthy: test X Premium for two weeks, or put the link in the bio-only for demo posts.
- Burnout or quality drops: 1 a day (S3) plus 10 replies is the floor; never post filler.
- A post clearly beats the rest: pin it (replace the intro pin), repeat the format twice the next week, and write the follow-up.

**Keep/kill**

- Kill any pillar with the lowest replies and visits for two weeks, unless it is the Pro pillar (keep it at 1 in 9 or fewer).
- Keep Pro posts only if they get replies from people asking real questions; if they get silence, fold the facts into demo posts.
- Do not read a single post as a trend. Decide on two weeks of data.
