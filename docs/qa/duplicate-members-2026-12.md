# Duplicate members QA - 2026-12-07

Scope: the "testing 1" case. Voice made a group with the placeholders "Joseph" and "Vivian Anthony".
"Vivin Antony" joined and was matched to his placeholder (by the address the admin had typed for him,
`waves_join_via_invite` contact match, not by name). "Salath Joseph" joined as a new fourth person, so
Joseph showed twice. Follows the format of `group-invite-merge-2026-11-29.md` (deleted; last at `e5633ae3e`).

Rules that did not change: a claim only asks (`invite-accept` `claimMemberId` -> `waves_request_member_claim`
-> an admin decides); the Telegram claim token is the only way to take a placeholder without an admin;
merging is admin only and cannot be undone. Name matching is the voice matcher (`@waves/core`
`people/nameMatch.ts`), used to pre-select and to suggest, never to take.

How each case is covered: **U** mobile unit (`apps/mobile/test/duplicateMembers.test.ts`), **C** core
(`packages/core/test/nameMatch.test.ts`), **S** stub (`supabase/functions/_shared/voiceStub.test.ts`),
**H** invite-accept handler test, **D** local Postgres (`packages/db/test/duplicate-member-join.test.ts`),
**W** web Playwright (`apps/web/e2e/duplicate-members.spec.ts`), **M** Maestro (`e2e/duplicate-member-*.yaml`,
run by `e2e/run-maestro.sh`, label `e2e` or dispatch with the flow names).

| #   | Scenario / step                                                         | Expected                                                                                        | Covered by                    |
| --- | ----------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- | ----------------------------- |
| 1.1 | Voice: "Create a group called testing 1 with Joseph and Vivian Anthony" | `create_group` with placeholders Joseph, Vivian Anthony                                         | S, M create-group             |
| 1.2 | "Vivin Antony" opens the invite                                         | "Are you one of these?" with Vivian Anthony pre-selected                                        | U, W, D                       |
| 1.3 | He asks to join as Vivian Anthony; admin confirms                       | Still a placeholder until confirmed; then 3 members                                             | D, H                          |
| 1.4 | "Salath Joseph" opens the invite                                        | Joseph pre-selected; button reads "Ask to join as Joseph"                                       | U, W, M voice-join-b          |
| 1.5 | He asks; admin confirms on Members                                      | 3 members, no second Joseph; Joseph's balance stays on the row                                  | D, M voice-join               |
| 2.1 | Salath picks "I'm new" (web: "None of these")                           | Plain join, no claim sent; a fourth member                                                      | H, D, W, M merge-card-b       |
| 2.2 | Admin opens Members                                                     | One card: "Is Salath Joseph the same person as Joseph?" [Merge] [Not the same]                  | U, M merge-card               |
| 2.3 | Merge, confirm the irreversible dialog                                  | 3 members; Joseph's expenses and balance are Salath's                                           | D, M merge-card               |
| 2.4 | "Not the same"                                                          | Card hides for that pair only, remembered per group; another pair still shows                   | U                             |
| 3.1 | Placeholder rows on Members                                             | "Not on Waves yet - tap to link" (en, ta, hi, ar); tap opens the member page at the link action | manual (strings in 4 locales) |
| 4.1 | "Josephine" joins a group with placeholder Joseph                       | Joseph is NOT pre-selected                                                                      | C, U, W                       |
| 4.2 | A non-admin opens Members                                               | No merge card                                                                                   | U, D (merge refused)          |
| 4.3 | A placeholder already claimed                                           | Not in the join list; claiming it is refused (`NOT_CLAIMABLE` / `ALREADY_CLAIMED`)              | H, D, U                       |
| 4.4 | Claim tapped twice while pending                                        | One claim (`already_pending`), one invite use                                                   | D                             |
| 4.5 | A joiner who is not an admin tries to decide a claim or merge           | Refused, nothing moves                                                                          | D                             |
| 4.6 | Names in Tamil or Devanagari                                            | Matcher does not throw; identical names match                                                   | C                             |

## Real emulator run (qa33, preview APK built from this branch, QA accounts famb-father as A and famb-son1 as B)

| Flow                                                                                                                                                            | Result                                                                                                                                                                                                                            |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `duplicate-member-voice-join-b` (B opens the invite, sees "Are you one of these?", Joseph pre-selected, taps "Ask to join as Joseph", sees "Asked")             | PASS                                                                                                                                                                                                                              |
| `duplicate-member-voice-join` (A sees "Waiting to join", Confirm; Members has Salath Joseph and Vivian Anthony, no second Joseph; the API read shows 3 members) | PASS                                                                                                                                                                                                                              |
| `duplicate-member-create-group` (voice)                                                                                                                         | NOT PASSED: the typed sentence reaches the agent, but a third group in this account hits the ad gate ("Watch a short ad") and no group was saved afterwards; the group was seeded through the API instead (same two placeholders) |
| `duplicate-member-merge-card-b` / `duplicate-member-merge-card`                                                                                                 | NOT RUN to the end: the shared emulator was taken by another session mid-run                                                                                                                                                      |

Setup notes: B's profile name was set to "Salath Joseph" for the run and put back. The app build needs `.env` loaded
(a stale Metro cache left `EXPO_PUBLIC_SUPABASE_*` undefined until a source file changed) and OTA blocked
(`ota.wavs.co.in` -> 127.0.0.1), or the preview app replaces the bundle. `invite-mint` allows 5 live links per
group, so run the chain with one invite per group.

## Not run

- The web Playwright spec runs in CI (`web-e2e`). Maestro in CI needs staging with `VOICE_AGENT_STUB=1` and runs on label/dispatch, not on every PR.
- The Members merge card and the row tap-to-link were not seen on a device.
- Row 3.1 scroll-to-link depends on layout and was not checked by a test.
