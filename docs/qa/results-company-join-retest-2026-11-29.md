# Company E2E (night run) - 2026-11-28 - PARTIAL

The full multi-user device run was NOT completed. Android emulator-5556 loads the preview app
signed in as U1 (+wavestest1) but U1 has no company yet; creating accounts, devices and email
codes was not reached. No scenario below was verified on a device.

Scenarios 1-6 and 8: NOT RUN. Scenario 7: code audit only.

## Code audit: employee deep link to manager-only screens

- Gated: company-leave-policy, company-import, company-vendor-order, company-vendor-payment, TeamScreen, company-wages.
- company-vendor-add was NOT gated (employee got a working save the server refuses). FIXED here (test: apps/mobile/test/vendorAddAdminGuard.test.ts).

## Not covered

All device flows; the vendor web portal (apps/web/src/app/c/[groupId]/vendors/*).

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
