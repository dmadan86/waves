# Show HN reply drafts (Tue 8 Dec 2026)

Status: drafts for owner approval. Nothing posted. Post each one yourself, edited to the actual comment. Rules: answer the question asked, no hype, no upvote asks, never name another app in our own text, admit limits plainly. Facts below were checked against the code on 8 Dec 2026; anything still marked **[unverified: ...]** could not be checked in the repo.

## Open source / licence

**"Why AGPL and not MIT?"**

> Waves is a network service, so with MIT someone could host a closed fork of it. AGPL means anyone who runs a modified version for other people has to publish their changes. For an app that holds people's money records, I'd rather the hosted versions stay inspectable. If you just want to read or run it yourself, AGPL changes nothing for you.

**"Can I self-host it?"**

> The code is all there (Expo app, Next.js web, Postgres migrations, Deno edge functions), but there's no self-host guide yet, and I won't pretend it's a one-command install today. It runs on Supabase, with notes on what it would take to run without it in the repo. If people want this, a proper self-host doc is the next thing I'd write. Tell me what you'd run it on.

**"Is the hosted version the same code as the repo?"**

> Yes. The web app is deployed from the main branch of that repo (a manual deploy workflow, so production can trail main by a little), and the phone apps and server functions are built from the same repo. There's no closed core.

## Privacy and security

**"Why isn't it end-to-end encrypted?"**

> Honest answer: group data isn't E2EE. Several phones have to agree on one shared ledger, and the server checks and does the balance sums, so it needs to read the numbers. What is protected: the copy on your phone is encrypted at rest (XChaCha20-Poly1305, key in the phone's keystore), row-level security keeps every group to its members, and we never touch money. E2EE for groups would mean clients doing all the maths and trusting each other's arithmetic. It's possible, but not what I built first. (A couple space does sync some side records, like rentals and vehicles, end to end encrypted between the two phones; the shared expense ledger itself is not.)

**"What data do you collect / do you sell it?"**

> We store what you enter: expenses, groups, members, and receipt images if you attach them. We don't sell data. The free plan shows ads from Google AdMob, non-personalised only, and we never share expenses, groups or balances with advertisers. Crash reports go to Sentry. Session replay (Microsoft Clarity) is off unless you switch it on in Settings. The web pages use cookieless Vercel Web Analytics. Every provider is listed in the policy: https://wavs.co.in/privacy

**"Is the shared demo login safe? Can I mess with it?"**

> It's a public sandbox that's rebuilt every night. Anything that would reach a real person is switched off for that account at the database level: invite links, adding real members, changing the email or password, deleting the account. You can add and edit expenses freely, and they're gone by morning.

## Sync and offline

**"How does offline sync work? What happens with conflicts?"**

> Every change is written to the phone first as a queued mutation with a client-made id, then sent to the server in order. Because the id comes from the client, a retry after a flaky connection can't create a duplicate. If the server refuses a change (say you were removed from the group while offline), it stays on screen marked failed, with Try again or Discard. It never silently disappears. When two phones edit the same shared expense offline, the edit the server receives last wins for the whole expense, not field by field. Nothing is thrown away: the ledger is append-only, so the losing edit stays in the expense's history and the group's activity gets a "superseded" entry, so the person whose edit lost can see it and restore it with one more edit. Your private Personal records merge field by field instead. This is the part I'd most like feedback on.

**"Why not CRDTs?"**

> Money totals need one agreed answer, and the server is the place that checks a split adds up before it's accepted. An ordered mutation queue with server validation was simpler to reason about than merging ledger edits. CRDTs are tempting for notes and comments, less so for "who owes whom". Where only one person's data is involved (your private Personal records) or two phones share a couple space, records do merge field by field with a last-writer-wins rule.

## Voice

**"Does voice go to the cloud / an LLM?"**

> It depends on the plan, and it's asked first. On Free, the phone's own speech recognition writes down what you say (on-device where the phone has that language downloaded; on some phones that is the phone maker's speech service), and a parser on the phone turns "dinner 84 split four ways" into amount, description and split. If the phone parser isn't sure and you've agreed to AI voice in the app, the text (not the audio) goes to a language model, 10 times a month on Free. On Pro and the 15-day trial for new accounts, the audio streams to Deepgram for transcription and then a language model (Gemini or Claude, normally through OpenRouter with no-storage routing); 100 commands a month. Recordings aren't stored. You can switch AI voice off in Settings and everything stays on the phone. You see what it understood either way: a card to check, or, when nothing looked doubtful, the expense is added with an Undo button.

**"Why Hindi, Tamil and Arabic?"**

> Our first users are in India and the Gulf **[unverified: owner to confirm]**, where people mix languages mid-sentence ("petrol ke liye 500, split between us three"). English-only voice entry is useless there.

## MCP server

**"Why does an expense app have an MCP server?"**

> Because "who still owes me from Goa?" is a question people would rather ask an assistant than open an app for. The MCP server signs in per connection with OAuth, and its tools can read balances, add, edit or delete expenses, and record settlements. It deliberately can't move money: settling records a payment and hands you a link to your own payment app.

**"What stops an agent from adding junk or deleting things?"**

> Every write an assistant makes is logged with which assistant made it, and the list_agent_writes tool shows that log. There's no one-tap undo for agent writes: an expense an assistant added is an ordinary expense you can edit or delete in the app, edits keep earlier versions in history, and a deleted expense can be restored for 30 days. confirm_expense shows a card and writes nothing until you confirm, if the assistant uses it. How much an assistant may write is capped in the database, per connection. You can disconnect an assistant under Settings, Connected apps, which ends its access at once. In a company space the owner can also require approval for agent changes. It acts only as the signed-in user, with that user's permissions. There's no admin path.

## Business and comparison

**"How do you make money?"**

> The free plan has ads, and Pro (Rs 79 a month in India) removes them and adds more AI voice (100 commands a month against 10) and receipt scans (300 against 20), plus bank statement and screenshot import and more devices. The core (unlimited people, expenses and currencies, no daily cap) stays free. To be plain about the ads on Free: small ad cards in some lists, an occasional full-screen ad after saving a group expense (at most every few saves, never on settle-up), and a short ad before an export or before creating a group beyond your first two. I'd rather charge for the expensive AI parts than limit how many expenses you can add.

**"How is this different from [another app]?"**

> Answer only on facts about Waves, without criticising the other app: free with no daily expense limit, split by family as one share, voice entry in four languages, offline first, open source, an MCP server. If they have a specific feature you lack, say so: "We don't do X yet."

**"Who's behind it?"**

> Just me, building it in India. **[owner: edit to taste]**

## Bugs and feedback

**Someone reports a bug**

> Thanks, that's a real bug. Can you tell me the browser or phone you're on? I'll fix it and reply here when it's out. (Then log it as a GitHub issue and link it.)

**"The landing page is too long / confusing"**

> Fair. That's come up before. What would you cut first?

## Do not

- Don't argue with downvoted or hostile comments. Answer once, factually, or leave it.
- Don't post the demo login anywhere except the first comment.
- Don't link Product Hunt or ask anyone to vote.
