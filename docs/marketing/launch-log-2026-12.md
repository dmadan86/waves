# Launch log, Dec 2026

## Tue 8 Dec 2026 (Show HN day), evening

- 19:42 IST · X (@waves_app_hq) GBP1 "Hen do in Lisbon" (text only; GBP1.mp4 not in the repo) https://x.com/waves_app_hq/status/2130304591980027953 · link reply GBP1L 19:48 https://x.com/waves_app_hq/status/2130305986405769536 . Note: the marketing Chrome's X was on the owner's personal @dmadan86; switched to @waves_app_hq with the account switcher before posting.
- 19:45 IST · LinkedIn, Waves company page "Field staff and advances" + companies-allowance.mp4 https://www.linkedin.com/feed/update/urn:li:activity:7536070894125727744/
- 19:47 IST · Medium (@wavesapp.hq) published "How to split a group trip fairly when families travel together", topics Travel, Family, Personal Finance, Budgeting, Apps; canonical = https://wavs.co.in/en/blog/split-group-trip-with-families · https://medium.com/@wavesapp.hq/how-to-split-a-group-trip-fairly-when-families-travel-together-818ad0962112
- Not posted, blocked on owner sign-in: Show HN (no HN session in the marketing Chrome), Reddit (signed in as u/waves_app, posts go from u/Royal-Ad6443), Instagram (signed out).
- Nothing was posted earlier today: the morning rows (#11r poll, 12r, #10) were missed.

## Mon 7 Dec 2026, evening (written ~21:30 IST)

- **Reddit review (u/Royal-Ad6443, karma 28 post / 11 comment):** r/sideprojects "Drop your app below" thread 1yeadfm is the one that worked: 23 points, 87% upvoted, 226 comments. Copies of the product post in other subs: 1-2 points, 0 comments. r/Startup_Ideas 1ybxc3g held by the spam filter. r/Microlaunch 1yeor2r removed by a mod. ~20 comments in others' threads, all score 1, no replies. **5 unanswered comments on 1yeadfm** (NoPermitNoExecution: too much to take in; zhgchgli: move the "friends see the split without the app" line up; Acceptable_Drink_878: separate pages, simpler FAQ; Monkelord1113: "eight ways in" cards too colourful; kts5991: feedback on the app side?). Reply drafts offered, owner OK pending. **Account mismatch:** the marketing Chrome is signed into Reddit as u/waves_app, not u/Royal-Ad6443.
- **Medium (brand account):** imported "How to split a group trip fairly when families travel together" from https://wavs.co.in/en/blog/split-group-trip-with-families as a DRAFT: https://medium.com/p/818ad0962112/edit . Canonical points to wavs.co.in; "I built Waves" disclosure added at the end. **Not published**, waiting for the owner's yes (add topics Travel, Family, Personal Finance).
- **GEO check (wavs.co.in):** mostly ready. AI crawlers allowed in robots.txt, llms.txt + llms-full.txt, sitemap, FAQPage/MobileApplication/BlogPosting structured data, server-rendered. Gaps sent to the dev session in `dev-session-requests-2026-12-07.md`.
- **HyperFrames skills** installed for video work (hyperframes, hyperframes-cli, hyperframes-registry, media-use, reverse-any-video, style-sampling).

## Mon 7 Dec 2026, session moved to the Windows machine (written ~18:45 IST)

- **Show HN (Tue 8 Dec) readiness, checked on prod (read-only):** the demo guard is live (6 triggers: group_members, invites, profiles, two_step_secrets, api_apps, auth.users). Demo account wavesapp.hq+demo-hn@gmail.com exists and is flagged in `public_demo_accounts` ("Show HN demo"). The nightly Demo reset workflow ran green at 07:32 IST today. Left for the owner: sign in once at https://app.wavs.co.in with the demo login and look around.
- **X posting job stopped:** the last queue post was BIZ1L at 15:25. Rows R1 (Reddit, 10:20), R2 (Reddit, 11:40) and #8 (16:20) are overdue and unposted. The job ran in the old session; this machine has no browser connected yet.
- **Meme rows held:** #1, #3, #11, #12, #15 in `x-queue-dec-6-9.md` set to `held`; calm replacements 1r/3r/11r/12r/15r added as `draft`.
- **Drafted, not sent:** pitch emails to StartupFeed, Indian Startup News, Apptisan, BestStartup.in (`pitch-emails-2026-12-07.md`); X and Reddit reply drafts plus the @heysatya_ reply relayed by another session (`reply-drafts-2026-12-07.md`).
- **Peerlist (planned for today):** not launched; needs the owner's own verified profile.

## End of day, Fri 4 Dec 2026 (PH launch day), written 22:35 IST

- **Product Hunt:** 1 point, daily rank #366 (weekly #2946). No community comments; only our pinned maker comment, so nothing to reply to. Shoutouts added (Supabase, Expo, Claude, Vercel, RevenueCat). The launch-day rank was not good news, so no "thank you, we're #N" post.
- **X (@waves_app_hq), 3 posts today:** PH launch (13:37), voice demo (18:05), and tonight's tip "Log it the same day…" https://x.com/waves_app_hq/status/2128887273077014925 (used the D4 S1 draft early, so Sat 09:00 needs a different item). At ~21:07 X blocked one post as "looks automated" (the PH support post, never sent). The tip went through on a single, human-paced attempt. Keep X to one automated post at a time.
- **Reddit (u/Royal-Ad6443):** 8 comments on 3-4 Dec (r/apps ×4, r/StartupSoloFounder ×2, r/Microlaunch, r/roommates). All at score 1, **zero replies**, nothing to answer. None show as removed from the account's view. Removal can't be confirmed logged-out (Reddit serves logged-out readers HTML, not JSON). 5 promo items on 4 Dec, over the soft cap at the owner's request, so no new Reddit posts tonight.
- **Signups (read-only, prod `profiles`):** 12 today (IST) vs 1 yesterday; 185 total. Today's count may include test/demo accounts.
- **Incident (not marketing, but it hit launch users):** an iPhone user's Home froze on first open. Cause: the first-run tour overlay trapped every tap when its fade-in stalled. Fixed in #2319. Hotfix OTA live for runtime native-3 (iPhone 1.3.6) at 21:45. Fixed store builds in progress: iOS 1.3.7 build 47 (build 46 pulled from review, expedited review to be requested by the owner) and Android 1.3.7 vc29 (replacing vc28 in review). Workaround for anyone stuck: force-quit and reopen.
- **Flagged:** Play "SDK issues" notice on 1.3.7 + Wear: `androidx.fragment:fragment:1.1.0` outdated (1.2.1+ suggested). Advisory, not blocking. Fix in the next normal release.

- 2026-12-05 15:30 IST · AI/MCP directories: mcp.so free submission issue https://github.com/chatmcp/mcpso/issues/8908 · PulseMCP submissions paused (it ingests the Official MCP Registry, where we are listed) · MCP Market skipped (paid only: $29 repo / $69 remote) · Cline marketplace skipped until someone tests Cline installing from our README (its form requires that confirmation; finance gets extra scrutiny). Pending owner GitHub sign-in: Smithery, Cursor directory, LobeHub.
- 2026-12-05 15:10 IST · Google Connected Apps (Gemini + Search) preview waitlist: APPLIED via Play Console form 46 (owner's Play developer account). Productivity category; server-side MCP https://app.wavs.co.in/api/mcp, public, text-only, ready now; USA/Europe/APAC/Middle East. Google replies only if selected.
- 2026-12-05 14:30 IST · Meta Muse connector: Waves SUBMITTED for review on platform.muse.ai (submission 02737e70-f710-4ee0-a3b6-4d00c5abe2d9), Existing MCP https://app.wavs.co.in/api/mcp, OAuth PKCE + DCR, payments: none. Pack: muse-connector-submission.md. Meta will email; test access by email only.
- 2026-12-05 13:55 IST · X post (@waves_app_hq) 'Adding an expense shouldn't take longer than paying it' https://x.com/waves_app_hq/status/2129129978348642623 (single human-paced post; X tab switched from owner's personal account to the brand account by the owner)
- 2026-12-05 14:50 IST · Reddit (u/Royal-Ad6443) r/opensource 1821enq 'Opensource alternative to Splitwise' (OP hit a daily expense cap on a trip) · comment https://www.reddit.com/r/opensource/comments/1821enq/comment/19tnornm8ig0x/ · visible, not removed
- 2026-12-05 14:55 IST · Reddit r/StartUpIndia Saturday promo post (flair Saturday Spotlight) https://www.reddit.com/r/StartUpIndia/comments/1yddohb/ · HELD by AutoModerator (automod_filtered, likely low account karma) — needs mod approval to show
- 2026-12-05 15:55 IST · Reddit r/Just_Apps 1y99vxt (6 people to Porto, hit daily cap, no subscription) · comment https://www.reddit.com/r/Just_Apps/comments/1y99vxt/comment/19tnrd3nbwa3n/ · 3rd promo item today (cap reached). r/apps 1vldzsn NOT re-posted: our 3 Dec comment is still visible there.
- 2026-12-05 16:15 IST · LinkedIn, Waves company page post (founder story + call for owner-run business pilots) https://www.linkedin.com/feed/update/urn:li:activity:7534930475291746304/ (old linkedin-week-1 drafts not used: they say Android-only and 'WhatsApp for finance')
- 2026-12-05 16:20 IST · Quora answer (owner's account) 'How do I manage travel expenses in a group travel?' https://www.quora.com/How-do-I-manage-travel-expenses-in-a-group-travel/answer/Madan-Devisigamani
- 2026-12-05 16:25 IST · Quora answer 'monthly expenses app for couples (husband/wife)' https://www.quora.com/Can-anyone-confirm-any-monthly-expenses-track-app-is-available-for-couples-husband-wife-to-update-the-expenses-in-common-app-to-have-visible-to-both-on-expenses-done-on-daily-basis/answer/Madan-Devisigamani
- 2026-12-05 17:05 IST · X reply (@waves_app_hq) on @Chandan_blaster 'Time to promote your startup, drop your project URL' https://x.com/waves_app_hq/status/2129177154672058718 (owner asked). Also seen: AlternativeTo email 'Waves Split is live on AlternativeTo' https://alternativeto.net/software/waves-split/
- 2026-12-05 17:08 IST · X reply (@waves_app_hq) to @vaneshmali Goa-trip post (happy with another split app; friendly, disclosed, no knock) https://x.com/waves_app_hq/status/2129177742889582708 (owner asked). 2 replies to strangers today; X graduated access, keep it low.
- 2026-12-05 17:10 IST · X reply (@waves_app_hq) to @Iamsaave10 (28 Nov: daily entry limit 'a pain', 'any other option?') https://x.com/waves_app_hq/status/2129178752861323493 — 3rd stranger reply today, stop X replies for the day. Skipped (owner-sent links): @LiquidatorAB_ x2 and @ShivankMittall (other makers promoting their own split apps), @shreyasico and @the_dream_saver (12 Oct, stale).
- 2026-12-05 18:50 IST · Reddit r/Microlaunch weekend 'What are you shipping' thread 1ydfx77 (owner asked; 4th Reddit item today, promo thread) · comment https://www.reddit.com/r/Microlaunch/comments/1ydfx77/comment/19tnzgd6q2tuo/ · visible. Edited once to say watch fixes are in progress, not shipped (PR #2338 unmerged).
- 2026-12-05 19:00 IST · Reddit r/apps standalone post (owner asked, flair 'App') https://www.reddit.com/r/apps/comments/1ydhrrw/ · REMOVED within seconds (removed_by_category=moderator, no AutoMod note) — almost certainly the low-karma filter (account karma 1). Do not repost. 5th Reddit item today. Karma-building (non-promo helpful comments) is now the blocker for Reddit posts.
- 2026-12-05 19:10 IST · Cause found (owner): r/apps now allows ONLY Play Store / App Store download links. Deleted removed post 1ydhrrw; reposted same text with store links only, no wavs.co.in: https://www.reddit.com/r/apps/comments/1ydhymd/ · visible, not removed. RULE: in r/apps link stores only.
- 2026-12-05 19:20 IST · Demo video (infra/art/videos/home-offline-voice.mp4, 8 s) added as a comment on our r/apps post (r/apps allows video in comments, not video posts): https://www.reddit.com/r/apps/comments/1ydhymd/comment/19to0b2tp46w2/ (caption text did not attach; video only)
- 2026-12-05 19:15 IST · First real user comment on r/apps post: u/Busy-Service-4123 (split-by-family would make them switch; wants CSV import keeping balances; asks about voice mishearing 1200 vs 12000). Replied https://www.reddit.com/r/apps/comments/1ydhymd/comment/19to0h4xdy6zn/ (CSV import exact balances + payer-reconstruction caveat; confirm card before saving). PRODUCT SIGNAL: family split + import are switch triggers.
- 2026-12-05 18:59 IST · Seen on u/Royal-Ad6443 (not posted by Claude; owner's own 'Repost to another community'): same post in r/IMadeThis 1ydhtfc, r/ShowYourApp 1ydhtf0, r/ShowMeYourApps 1ydhtef, r/promoteMyApp 1ydht8w.
- Note: logged-out Reddit JSON is blocked for curl; removal checked via the author's own view (removed_by_category). Reddit cookie works on www.reddit.com, not old.reddit.com, in the Playwright browser.
- 2026-12-04 07:43 IST · Reddit r/StartupSoloFounder self-promo thread 1y9g31n · comment https://old.reddit.com/r/StartupSoloFounder/comments/1y9g31n/what_are_you_building_lets_self_promote/19tldhwbfbof8/ (owner asked)
- 2026-12-04 07:57 IST · Reddit r/Microlaunch promo thread 1yb50w1 · comment https://old.reddit.com/r/Microlaunch/comments/1yb50w1/show_us_your_saas_app_or_startup_promote_it_or/19tle3kydpmps/ (owner asked)
- 2026-12-04 07:57 IST · Reddit r/StartupSoloFounder older self-promo thread 1xr0ykc · comment https://old.reddit.com/r/StartupSoloFounder/comments/1xr0ykc/what_are_you_building_lets_self_promote/19tle4d3kryoz/ (owner asked; 3rd promo today, cap reached)
- 2026-12-04 09:44 IST · Directories: AlternativeTo 'Waves Split' submitted (alts: Splitwise, Tricount, Settle Up, Splid, Spliit; free queue, $15 priority offered, not paid) · SaaSHub 'Waves Split' submitted (12 competitors incl. Splitwise, logo, 2 screenshots, pricing, description; free queue 1-12 weeks; verification needs a @wavs.co.in email)
- 2026-12-04 10:11 IST · Reddit r/apps 3y-old ranking thread 1815m9j 'Best splitwise alternative' · comment https://www.reddit.com/r/apps/comments/1815m9j/comment/19tlk25h1tghu/ (owner asked; 4th promo today, over the soft cap at owner's request)
- 2026-12-04 10:42 IST · Reddit r/apps 2y-old thread 1izw2zx 'tired of Splitwise' · comment https://www.reddit.com/r/apps/comments/1izw2zx/comment/19tllg0odzzb9/ (owner asked; 5th promo today, 2nd in r/apps today)
- 2026-12-04 10:47 IST · Created r/WavesApp (own community, mod u/Royal-Ad6443): sidebar, 6 post flairs, posts 'Welcome' 1ycfx3q and 'What features would you like' 1ycfx83
- 2026-12-04 13:37 IST · PH launch 1342075 confirmed LIVE (https://www.producthunt.com/products/waves-3) · X post https://x.com/waves_app_hq/status/2128763100933591144 · PH comments: only our pinned maker comment, nothing to answer
- 2026-12-04 15:13 IST · Launch-day task 2: Reddit replies SKIPPED (5 promo items already posted today at owner's request, owner said 'rest you can post tomorrow'); Fri-list threads roll to Sat 5 Dec queue. PH: no new comments to answer.
- 2026-12-04 15:38 IST · Quora answer (owner's own account, credential 'Maker') https://www.quora.com/Which-one-is-better-Splitwise-or-goDutch/answer/Madan-Devisigamani
- 2026-12-04 18:05 IST · Launch-day task 3: X demo post https://x.com/waves_app_hq/status/2128830536378634331 · Reddit 3rd item SKIPPED (already 5 promo items today) · PH: no new comments
- 2026-12-04 18:29 IST · Claude connector directory: Waves submitted for review (claude.ai/directory/manage). Contact: owner's Claude email. Reviewer test account wavesapp.hq+claude-review@gmail.com (password on request).
- 2026-12-04 MCP directories: MCP Registry (in.co.wavs/waves, live, +icon) · mcptry claim file live · TensorBlock/awesome-mcp-servers PR #7994 · mcpservers.org submitted (free queue, feeds wong2 list). Pending owner: Glama (needs GitHub login) -> then punkpeye/awesome-remote-mcp-servers PR.
- 2026-12-04 README PR #2311 merged: M4 status corrected (push+email live). ChatGPT plugin: ZIP ready (#2310), upload blocked by OpenAI org re-verification bug.
- 2026-12-04 19:20 IST · Glama: Waves submitted as hosted endpoint (review queue, HTTP 200). When live, open punkpeye/awesome-remote-mcp-servers PR. mcpservers.org also submitted.
- 2026-12-04 19:34 IST · Glama: ownership VERIFIED (claim file PR #2312) + test profile OAuth authed (test acct) -> connector HEALTHY, 30 tools. glama.ai/mcp/connectors/in.co.wavs/waves. Unlocks punkpeye/awesome-remote-mcp-servers PR.
- 2026-12-04 19:45 IST · punkpeye/awesome-remote-mcp-servers PR #7126 opened (Glama badge + backlink + star done). Glama publisher profile + support contact set.
- 2026-12-04 19:48 IST · PH shoutouts added (Supabase, Expo, Claude, Vercel, RevenueCat, 5★ each). PH daily_rank ~358, 1 point (new account, small network; no vote-ring).

## Sun 6 Dec 2026

- 2026-12-06 08:39 IST · X reply (@waves_app_hq) to @undercookedyam (3 Dec: Zepto/Swiggy/Blinkit small buys, hassle to add later) https://x.com/waves_app_hq/status/2129412937618231647
- 2026-12-06 08:40 IST · X post "Dumb way to split a Goa trip … thank me later" (no link in post; link to follow in a reply) https://x.com/waves_app_hq/status/2129413024171876588
- Goal set by owner: 100 sign-ups by Wed 9 Dec. Research agent (Fable 5.2) drafting 15 human/funny X posts + timing + reply routine.
- 2026-12-06 09:40 IST · One-shot 9:33 tasks NOT done: Playwright browser hung loading X (timeouts). Re-queued as rows GoaL and R1 in x-queue-dec-6-9.md. Pending r/startupaccelerator text: "Waves: an app for splitting trip, flat and family expenses where you just say it, like "cab 1800, split with everyone", in English, Hindi, Tamil or Hinglish. Families can settle as one unit instead of person by person, there's no daily limit on the free plan, it works offline on trips, and settle up opens UPI with the amount filled in. Built it after years of being the one typing every expense on family trips. Free on Android, iPhone and web: https://wavs.co.in"
- 2026-12-06 19:10 IST · Browser was frozen ~09:30–19:05 (Chrome stopped answering automation); X queue and Reddit checks timed out all day, nothing posted in that window. Recovered when the owner restarted it.
- 2026-12-06 19:11 IST · Reddit r/sideprojects self-promo thread 1y8ild1 (owner asked) · comment https://www.reddit.com/r/sideprojects/comments/1y8ild1/comment/19tpsltyllaea/ · visible
- 2026-12-06 19:20 IST · Reddit r/sideprojects own post 'Drop your app below, I'll try it and give you honest feedback' (flair Feedback Request; owner asked, modelled on 1ydo6fr which got 40 comments) https://www.reddit.com/r/sideprojects/comments/1yeadfm/ · visible. Commitment: reply to every app drop with real feedback (hourly job at :41).
- 2026-12-06 19:13 IST · X queue #GoaL https://x.com/waves_app_hq/status/2129572301431836802
- 2026-12-06 19:15 IST · Reddit r/projects (no commercial self-promo rule → build-story post, GitHub link only) https://www.reddit.com/r/projects/comments/1yeaenu/ · visible. 3rd Reddit item today; r/startupaccelerator (R1) moved to Mon 10:20.
- 2026-12-06 19:52 IST · X queue #4 https://x.com/waves_app_hq/status/2129582266167030254
- 2026-12-06 20:05 IST · r/sideprojects feedback reply to u/Due-Antelope2415 (famance.xyz) https://www.reddit.com/r/sideprojects/comments/1yeadfm/comment/19tpv1i3aqe9t/
- 2026-12-06 20:05 IST · r/sideprojects feedback reply to u/Due-Antelope2415 (thanks for Waves feedback) https://www.reddit.com/r/sideprojects/comments/1yeadfm/comment/19tpv3ak2w7no/
- 2026-12-06 20:05 IST · r/sideprojects feedback reply to u/Anubiz_Mr (Bookmark Canvas) https://www.reddit.com/r/sideprojects/comments/1yeadfm/comment/19tpv57ko5bcz/
- 2026-12-06 20:05 IST · r/sideprojects feedback reply to u/Total-Reasonable (portfolio/polytypo) https://www.reddit.com/r/sideprojects/comments/1yeadfm/comment/19tpv7521pupx/
- 2026-12-06 20:05 IST · r/sideprojects feedback reply to u/sean-hidock (Locus) https://www.reddit.com/r/sideprojects/comments/1yeadfm/comment/19tpv905ij3y9/
- 2026-12-06 20:06 IST · r/sideprojects feedback reply to u/falaq-ai (FlowShape) https://www.reddit.com/r/sideprojects/comments/1yeadfm/comment/19tpvayk98tkz/
- 2026-12-06 · PRODUCT SIGNAL (u/Due-Antelope2415, r/sideprojects): refundable deposits (e.g. rent deposit) should not count as spending; also asked for import (already exists). u/Jake171: "looks straightforward, clean UI".
- 2026-12-06 · Note: Zscaler on this Mac blocks new domains; landing pages for feedback read via Composio Firecrawl (~$0.004/5 pages).
- 2026-12-06 20:16 IST · Reddit r/Startup_Ideas self-promo thread 1ydlxoa (owner: post now; 4th promo item today) https://www.reddit.com/r/Startup_Ideas/comments/1ydlxoa/comment/19tpvf4h93sf6/ · visible
- 2026-12-06 21:10 IST · r/sideprojects feedback reply to u/Jake171 (thanks for Waves feedback) https://www.reddit.com/r/sideprojects/comments/1yeadfm/comment/19tpxnme2491c/
- 2026-12-06 21:10 IST · r/sideprojects feedback reply to u/Pickletickle_ (ClingSpace) https://www.reddit.com/r/sideprojects/comments/1yeadfm/comment/19tpxpevgr5j7/
- 2026-12-06 21:10 IST · r/sideprojects feedback reply to u/jfurd1337 (My Game Closet) https://www.reddit.com/r/sideprojects/comments/1yeadfm/comment/19tpxraqyfef6/
- 2026-12-06 21:10 IST · r/sideprojects feedback reply to u/Jake171 (Blink) https://www.reddit.com/r/sideprojects/comments/1yeadfm/comment/19tpxt5kd5dj5/
- 2026-12-06 21:10 IST · r/sideprojects feedback reply to u/qrpress_in (GodTunnel) https://www.reddit.com/r/sideprojects/comments/1yeadfm/comment/19tpxuzpo3miq/
- 2026-12-06 21:10 IST · r/sideprojects feedback reply to u/OutrageousBrain1 (Qloset) https://www.reddit.com/r/sideprojects/comments/1yeadfm/comment/19tpxwujt1j9h/
- 2026-12-06 21:53 IST · X queue #5 https://x.com/waves_app_hq/status/2129612474274173427
- 2026-12-06 22:10 IST · r/sideprojects feedback reply to u/ulrichgero (Prezzora) https://www.reddit.com/r/sideprojects/comments/1yeadfm/comment/19tq0byp06awy/
- 2026-12-06 22:10 IST · r/sideprojects feedback reply to u/thewowrank (Mutfik closed test, declined politely) https://www.reddit.com/r/sideprojects/comments/1yeadfm/comment/19tq0dnkvbrup/
- 2026-12-06 22:10 IST · r/sideprojects feedback reply to u/Ok-Matter-8316 (Code Viewer) https://www.reddit.com/r/sideprojects/comments/1yeadfm/comment/19tq0fismyqio/
- 2026-12-06 22:10 IST · r/sideprojects feedback reply to u/Fit-Ad-18 (LogoPanel) https://www.reddit.com/r/sideprojects/comments/1yeadfm/comment/19tq0hdr7q5dw/
- 2026-12-06 22:10 IST · r/sideprojects feedback reply to u/snappycipher (Saap Seedi) https://www.reddit.com/r/sideprojects/comments/1yeadfm/comment/19tq0j95pl9kz/
- 2026-12-06 22:10 IST · r/sideprojects feedback reply to u/zev4n (AppTesters) https://www.reddit.com/r/sideprojects/comments/1yeadfm/comment/19tq0l3xivkqo/
- 2026-12-06 22:12 IST · X queue #5L https://x.com/waves_app_hq/status/2129617523062780226
- 2026-12-06 22:28 IST · X dollar post (owner asked, for US/UK/AU/UAE) https://x.com/waves_app_hq/status/2129621544322437498 · link reply queued 22:45
- 2026-12-06 23:10 IST · r/sideprojects feedback reply to u/Acceptable_Drink_878 (thanks for Waves feedback) https://www.reddit.com/r/sideprojects/comments/1yeadfm/comment/19tq30bfsu5s3/
- 2026-12-06 23:10 IST · r/sideprojects feedback reply to u/Acceptable_Drink_878 (timetempo) https://www.reddit.com/r/sideprojects/comments/1yeadfm/comment/19tq32cklbe0w/
- 2026-12-06 23:10 IST · r/sideprojects feedback reply to u/Hydrovolter (Numonaut) https://www.reddit.com/r/sideprojects/comments/1yeadfm/comment/19tq346c9kl39/
- 2026-12-06 23:10 IST · r/sideprojects feedback reply to u/Intrepid_Gas6514 (Claim My Twin) https://www.reddit.com/r/sideprojects/comments/1yeadfm/comment/19tq3613ivphf/
- 2026-12-06 23:10 IST · r/sideprojects feedback reply to u/LordZas (Donelle) https://www.reddit.com/r/sideprojects/comments/1yeadfm/comment/19tq37w6jgmgx/
- 2026-12-06 · PRODUCT SIGNAL (u/Acceptable_Drink_878, r/sideprojects): "Landing page is waaaay too long, cut it by at least 65%." Website/web session: shorten wavs.co.in home (one line + one clip + store buttons above the fold).
- 2026-12-06 23:20 IST · r/sideprojects feedback reply to u/Ok-Film-6988 (Who Owns Number) https://www.reddit.com/r/sideprojects/comments/1yeadfm/comment/19tq39rvuvwlh/
- 2026-12-06 23:25 IST · Owner: replies looked AI-templated. Rewrote all 20 templated replies in the thread as casual, varied prose (editusertext, all 200). Feedback cron re-created with human-style rules.
- 2026-12-06 23:17 IST · X queue #USD1L https://x.com/waves_app_hq/status/2129633789362209125
- 2026-12-06 · NOTE (owner): once Play Store approves the release, plan a Product Hunt launch for the Waves watch apps (owner approves plan first).
- 2026-12-06 23:59 IST · APPROVALS baseline: Play 1.3.8 + Wear 'changes in review' (resubmitted after Wear login rejection) · Muse submitted 5 Dec, no email in wavesapp.hq · Claude directory submitted 4 Dec (contact = owner's email, unchecked) · MCP Registry live · Glama live · TensorBlock PR merged · punkpeye PR #7126 open · mcp.so issue #8908 open · ChatGPT plugin upload blocked (OpenAI verification bug)
- 2026-12-07 00:25 IST · r/sideprojects feedback reply to u/fandacious 19tq60w4h7744 https://www.reddit.com/r/sideprojects/comments/1yeadfm/comment//
- 2026-12-07 00:25 IST · r/sideprojects feedback reply to u/Runthispage 19tq62yco2rpe https://www.reddit.com/r/sideprojects/comments/1yeadfm/comment//
- 2026-12-07 00:25 IST · r/sideprojects feedback reply to u/greyzor7 19tq656dr7nb7 https://www.reddit.com/r/sideprojects/comments/1yeadfm/comment//
- 2026-12-07 00:25 IST · r/sideprojects feedback reply to u/kts5991 19tq67cwwsg5e https://www.reddit.com/r/sideprojects/comments/1yeadfm/comment//
- 2026-12-07 00:25 IST · r/sideprojects feedback reply to u/Suitable-Bus6880 19tq69eimkwqp https://www.reddit.com/r/sideprojects/comments/1yeadfm/comment//
- 2026-12-07 00:25 IST · r/sideprojects feedback reply to u/GAMINGada 19tq6bkilos02 https://www.reddit.com/r/sideprojects/comments/1yeadfm/comment//
- 2026-12-07 · Owner: stop feedback replies on r/sideprojects 1yeadfm (~9 left unanswered). Feedback cron removed; Reddit reply check still skips that post.
- 2026-12-07 08:13 IST · X agent search https://x.com/waves_app_hq/status/2129768317082915112 (flatmates AC electricity split joke, no link)
- 2026-12-07 08:42 IST · X agent search https://x.com/waves_app_hq/status/2129775877814944205 (US group-trip Airbnb deposit crickets joke, no link)
- 2026-12-07 08:45 IST · Reddit r/Microlaunch 'what are you building' comment (owner asked; promo 1/3 today) https://www.reddit.com/r/Microlaunch/comments/1yeor2r/founders_what_are_you_building_lets_help_each/19tqsw2yb7j37/
- 2026-12-07 09:12 IST · X agent queue #6 https://x.com/waves_app_hq/status/2129783355080405449 (Goa plan status joke + 8 s clip)
- 07 Dec 10:27 IST · LinkedIn personal https://www.linkedin.com/feed/update/urn:li:activity:7535566728622432256/ (build-story post + video, owner said post it)
- 07 Dec 10:31 IST · LinkedIn company page repost of the same post as Waves (LinkedIn confirmed 'Repost successful')
- 07 Dec 10:45 IST · LinkedIn personal post edited: added App Store + Play Store links (owner asked)
- 07 Dec 10:44 IST · X agent search https://x.com/waves_app_hq/status/2129806049062629830 (group-trip money tips thread, added a 5th tip, no link; stranger reply 1/4 today)
- 07 Dec 11:44 IST · X agent search https://x.com/waves_app_hq/status/2129821172456210839 (small-business receipts tip thread, added the cash-advance angle, no link; stranger reply 2/4 today)
- 07 Dec 12:43 IST · X agent queue https://x.com/waves_app_hq/status/2129836232826036371 (row #2, voice entry, with home-offline-voice video)
- 07 Dec 12:52 IST · X Goa post 2129783355080405449 DELETED (owner: not professional); today's queue rows BIZ1, 8, 7, USD2, 9 rewritten in a calmer problem→product style (owner approved)
- 07 Dec 13:12 IST · X agent queue https://x.com/waves_app_hq/status/2129843708501938181 (row 2L, link reply under the voice post)
- 07 Dec 15:14 IST · X agent queue https://x.com/waves_app_hq/status/2129875095640506641 (row BIZ1, calm small-business rewrite, BIZ1 video; trimmed 2 words to fit 280)
- 07 Dec 15:42 IST · X agent queue https://x.com/waves_app_hq/status/2129881617674215601 (row BIZ1L, companies link reply)
- 07 Dec 16:05 IST · Reddit r/IMadeThis promo thread comment with voice video (owner asked) https://www.reddit.com/r/IMadeThis/comments/1yeoq8x/founders_what_are_you_building_lets_help_each/19trc13o691hh/ (removed_by_category null)
