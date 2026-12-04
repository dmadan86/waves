# r/ClaudeAI showcase post

Status: draft for owner review. Nothing has been posted. The owner has agreed to say publicly that Claude helped build Waves.

## Queued for: Sun 6 Dec 2026

Reason: the Reddit cap is about 3 promotional items a day. 4 Dec is over it. 5 Dec has r/opensource and r/StartUpIndia queued (plus the two thread replies in the schedule), so it is full. 6 Dec has only the r/Bolehland reply and one r/budget reply, which leaves one slot. Post in the evening IST so the US morning sees it.

## Rules read on 4 Dec 2026 (r/ClaudeAI, 1.33M members; `about/rules.json`)

- Showcase rule: "Promoting your project or paid service is encouraged if it fit the following criteria": clearly built with Claude or Claude Code (or specifically for Claude) by you; a clear description of what was built, how Claude helped in detail, and what it does; **free to try and say so (paid tiers OK)**; minimal promotional language; **no referral links** (a link to the project is fine); no job requests.
- **"Posts on the feed now require OP karma > 100."** Check the posting account's karma before posting. If it is below 100 the post will be removed; then do not repost, ask a mod.
- Be relevant to Claude and Claude Code; use the relevant flair.
- Flairs available: Built with Claude, MCP, Promotion, Claude Code, Productivity, and others. **Use "Built with Claude"** (fits the showcase rule). "MCP" is the second choice. Do not use "Promotion" for a showcase.
- No vote manipulation (permanent ban). Do not ask friends to upvote.
- Disclose that you built it. Do not name other apps.

## Title

`I built a shared-expense app with Claude Code, and it has an MCP connector so Claude can add expenses and answer "who owes me?"`

## Body

> I'm Madan. I built Waves, an expense app for money you share with other people: trips, flatmates, couples, families, small teams. It is free to try, and I built it with Claude, so this seems the right place to show it.
>
> **What it is**
> You add an expense by typing or by speaking ("Dinner 1,200 split with Ravi and Priya"), it works out who owes whom, and settling opens your own payment app with the amount filled in. It never holds money. It works offline and syncs later. Android, iPhone and web. The code is open source (AGPL-3.0): https://github.com/dmadan86/waves
>
> **How Claude helped**
>
> - Claude Code wrote a large share of the code across the phone app, the web app and the database migrations, with me reviewing and steering.
> - I used it to write and review the Postgres migrations and their tests, which mattered most for a money app where the sums must add up.
> - It helped write the MCP server itself, including the checks that stop a tool from doing something unsafe.
> - Where it got things wrong: [owner: add one real example, e.g. a migration or a test Claude got wrong and how you caught it. Delete this line if there is none.]
>
> **The Claude connector**
> Waves has an MCP server at `https://app.wavs.co.in/api/mcp`. Add it as a custom connector in Claude, approve the sign-in in your browser, and you can say things like "who owes me in the Goa trip group?" or "add Rs 2,400 for the cab to Goa trip, split equally". You approve each connection, it only sees your own groups, and it can never move money: for settling it records a payment and gives you a link to pay in your own app. Setup steps: https://wavs.co.in/mcp
>
> **What is free**
> Free to try with no card: unlimited people, expenses and currencies, no daily limit on new expenses (the free plan shows some ads). A paid Pro tier adds more AI voice and receipt scans.
>
> I would like to know what a money connector should refuse to do, and anything that confused you in the first five minutes. I will answer every comment.

Check before posting:

- Owner: confirm the three "How Claude helped" bullets match how it really went, and edit them. They are written from the project's history, not from a log of Claude sessions. Say only what is true.
- No referral link anywhere. The links above are the project, the repo and the setup page only.
- The owner fills in the "where it got things wrong" line with something true, or deletes it.
- Do not paste the demo login here; the demo account is for the Show HN thread.
- Add a launch-log line after posting: `YYYY-MM-DD HH:MM IST · Reddit r/ClaudeAI showcase · <post URL>`.

## First comment to add yourself (optional)

> A few details people ask about: voice entry understands English, Hindi, Tamil and Arabic; the MCP server uses OAuth sign-in per connection; and I can answer questions about how the sync works if that is of interest.
