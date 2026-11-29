# Company E2E night run - 2026-11-28/29

Company "QA Night Co" (id f66a7c09-...). Boss U1 (+wavestest1, Android 5556 UI). Managers U2 (Android 5558 UI) and U3 (+wavestest3). Employee U4 (+wavestest4). U5/U6 blocked (email OTP 429 rate limit after ~5 sends/hour). Because the join screen crashes (BUG 1), members were joined by calling invite-accept (join mode) directly with each user's session; employee/manager actions were driven through the same Postgres RPCs the app's sync uses (waves_company_*) with that user's JWT, and results cross-checked in the boss/manager UI. iOS sims and web not used (time and host load; the emulators run very slowly, taps often need retries).

## Bugs found

1. P0 JOIN CRASH: every company invite link shows "Something went wrong" (app) / "This page couldn't load" (web). invite-accept preview returns only {group} for company groups, JoinScreen/JoinFlow read preview.claimable.length. Fixed in PR #1988 (client default in previewInvite + server returns memberCount 0, claimable []). Server fix needs the invite-accept edge function deployed. Until then no one can join a company by link on shipped builds.
2. Join error screen says "This link has expired" for any failure (missing code / network). Misleading heading. Not fixed.
3. Invite sheet for a company says "Add friends and split the expense together", "Scan this QR code to join the group", shows avatar "Y" instead of initials. Copy for company context. Not fixed (copy).
4. Member with no profile name shows as "Guest" in the company People list. Not fixed.
5. Back-dated leave (before the company existed in Waves) can be applied but never approved: leave types start accruing on the creation day (starts_on), balance 0, approval refused INSUFFICIENT_BALANCE unless owner enables overdraw; the leave policy sheet has no start-date field. Not fixed (needs product decision).
6. Server accepts an expense dated 2031 (5 years ahead). Not fixed.
7. Raw DB check-violation text for amount 0 and note over limit when called directly (app validates first; low).

## UI for the layout agent

None observed.

## Round 3: join retest after invite-accept deploy (01:05 IST)

- curl preview now returns memberCount 0 and claimable []: PASS.
- Android 5556 (boss) and 5558 (manager U2), real https link: join screen loads, no crash: PASS (k-join-*.png). Tapping Join as an existing member lands on Company "Add entry" with the privacy line; for the boss (admin) that landing is odd (P3).
- Web, signed out: invite page loads ("You're invited to QA Night Co", Sign up / Log in): PASS (crash gone).
- iOS 16 sim: custom-scheme link drops the #code ("missing invite code", old build still says "expired"); universal https link not tried. Build there is old, so join error copy is not retested.
- Web employee, vendor portal, new-member join: BLOCKED. Saved U2 web session expired; code for new alias U5 never arrives (HTTP 200, no mail) so no fresh account.
- New finding: the join page itself still says "N people are splitting expenses here" / "Join this group" / "Split together" with travel art for a company (web: "splitting costs here"). Needs company wording like the invite sheet (#1999).
- Retest of the new join error message and invite wording waits for the OTA that contains #1997/#1999.
