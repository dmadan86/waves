# Group invite, join and merge QA - 2026-11-29

Scope: invite a person to a group (link, QR, WhatsApp, SMS, email), they join, and a placeholder
("Sam", added before he joined) becomes the real person, by claim or by an admin merge.

How it was tested:

- **Local DB** (brew Postgres :54330, own database `waves_invite`, all 209 migrations): the
  existing invite, claim and merge suites (13 files, 151 tests) plus a new end-to-end file
  `packages/db/test/join-takes-matching-placeholder.test.ts`. Full suite after the fix: 2416/2416.
- **Live** (owner's project, `+wavestest2` as admin, `+wavestest3` as joiner, real sign-in codes):
  one test group `QA invite merge 1129` driven through the real `invite-accept` edge function and
  RPCs, then deleted. Both sessions signed out. No real users touched, nothing sent to anyone.
- **Code read**: mobile `join.tsx`, `group/[id]/invite.tsx`, member page and `LinkMemberSheet`,
  `+native-intent.ts`, `lib/push.ts`, web `JoinFlow`, `invite-accept` / `invite-mint`.
- **Not run**: phone or emulator taps (owner's phone and emulator-5554 are off limits), real
  WhatsApp/SMS/mail sends, store install, iOS.

## Results

| #    | Scenario / step                                               | Result           | Evidence                                                                                                                 |
| ---- | ------------------------------------------------------------- | ---------------- | ------------------------------------------------------------------------------------------------------------------------ |
| 1.1  | Share text has group name + link, en/ta/hi/ar                 | PASS             | `t.people.shareMessage` has `{group}` and `{link}` in all 4                                                              |
| 1.2  | WhatsApp / SMS / email / share sheet / copy / QR              | PASS (code)      | `invite.tsx`: `whatsapp://` then `wa.me` fallback, `sms:` (iOS `&`, Android `?`), `mailto:`, `Share.share`, QR card      |
| 1.3  | Link format + app links                                       | PASS             | `https://app.wavs.co.in/join#<token>`; live AASA and assetlinks list `/join`, `/join/*`, `/g/*`; web `/join` returns 200 |
| 1.4  | Signed-out preview shows group + placeholders                 | PASS             | live: name, `memberCount 3`, `claimable [Sam, Priya]`                                                                    |
| 1.5  | Regenerate link: old dead, new works                          | PASS             | live: reset by admin, old token `INVITE_INVALID`, new one joins                                                          |
| 1.6  | Only an admin can regenerate                                  | PASS             | live: member gets `ADMIN_ONLY`                                                                                           |
| 1.7  | Deleted group: link dead                                      | PASS             | live: `INVITE_INVALID` after delete                                                                                      |
| 1.8  | Bogus token                                                   | PASS             | live: `INVITE_INVALID`, same message as every other failure                                                              |
| 1.9  | Invite to a view-only group                                   | N/A              | groups have no viewer role (admin / member / manager / vendor)                                                           |
| 2.1  | App installed: link opens join screen                         | PASS (code)      | `+native-intent` maps https and `waves://` links to `/join?token=`                                                       |
| 2.2  | No app: web join works (sign up, then joins by itself)        | PASS (code)      | `JoinFlow` + `queueJoinAfterSignIn`, `shouldAutoJoin`                                                                    |
| 2.3  | No app: store, then lands in the group (deferred link)        | NOT SUPPORTED    | install referrer only carries referral codes; iOS has none. The web page has no "Get the app" button (F3)                |
| 2.4  | New account: sign up, then join without losing the invite     | PASS (code)      | `pendingInvite.remember` + `resume=1`, DB `join-requires-account` tests                                                  |
| 2.5  | Already a member opens the link                               | PASS             | live: `alreadyMember: true`, no use spent                                                                                |
| 2.6  | Link opened twice / claim tapped twice                        | PASS             | live: second claim `alreadyPending: true`, same claim id                                                                 |
| 2.7  | Removed member, old link                                      | PASS             | live: `REMOVED_FROM_GROUP` with "ask an admin" text                                                                      |
| 2.8  | Removed member, new link                                      | PASS             | live: rejoins on their old row                                                                                           |
| 2.9  | Forwarded to a stranger                                       | PASS (by design) | a stranger can join as themselves; claiming a placeholder only asks an admin                                             |
| 3.1  | "Are you Sam?" on the join screen                             | PASS             | live: picking Sam makes a pending claim; admin sees it; the joiner cannot read claims                                    |
| 3.2  | Admin approves after the joiner joined as someone new         | PASS             | live: empty own row retired, joiner becomes Sam's row (`self_claim`)                                                     |
| 3.3  | Admin merges a placeholder into a member                      | PASS             | live: `ok, bills 0`; DB tests: balances sum to 0, truth = projection, one new version per bill, self-payments cancelled  |
| 3.4  | Merge two real people                                         | PASS (refused)   | live: `NOT_A_PLACEHOLDER`                                                                                                |
| 3.5  | Non-admin merges                                              | PASS (refused)   | live: `NOT_ALLOWED`                                                                                                      |
| 3.6  | Merge twice                                                   | PASS (refused)   | live: `NOT_A_PLACEHOLDER`                                                                                                |
| 3.7  | History notes the merge / claim                               | PASS             | live activity: `joined`, `claimed`, `merged` (with `from_name`)                                                          |
| 3.8  | Undo a merge                                                  | NOT SUPPORTED    | no unmerge (D2)                                                                                                          |
| 3.9  | Same person in several groups                                 | PASS             | merge is per group; DB test keeps other groups untouched                                                                 |
| 3.10 | Contact-matched: Sam added with his email/number joins        | **FAIL, FIXED**  | B1                                                                                                                       |
| 4.1  | Group told when someone joins                                 | **FAIL, FIXED**  | B2                                                                                                                       |
| 4.2  | Admin's "Someone wants to join" push opens the approve screen | **FAIL, FIXED**  | B3                                                                                                                       |
| 4.3  | No "server refused" text on join errors                       | PASS             | every refusal has its own sentence (removed, left, account needed, link dead)                                            |
| 4.4  | Offline join                                                  | PASS (code)      | network failure shows "check your connection", not "link no longer works"                                                |

## Bugs

| ID  | Sev | Bug                                                                                                                                                                                                               | Repro                                                                                          | Fix                                                                                                                                                                                                                        |
| --- | --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| B1  | P1  | Sam, added with his email or number, signs up with that address and joins. He arrives as a second person next to "Sam". If he taps "Sam" he waits for an admin who already vouched for him by typing his address. | Add placeholder with an email, join with an account on that email: a new row; `claimed: false` | Join takes that placeholder when exactly one matches the joiner's verified, findable address. Picking it on the join screen takes it at once. Company groups untouched. #2086                                              |
| B2  | P2  | Nobody is ever told that somebody joined. `group_invite_accepted` has copy in 4 languages and a push setting but nothing creates it.                                                                              | Live: admin's notifications after the join have only `ghost_claim_requested`                   | Every other member is told "{name} joined {group}". If the group has one placeholder that looks like the newcomer (Sam / Samuel), the admin's tap opens "Who is Sam?" on it, newcomer listed first: merge in 2 taps. #2086 |
| B3  | P1  | Tapping "Someone wants to join" does nothing. Its link `/group/<id>/members` (and `/group/<id>/member/<id>` from a declined link) is not on the push allowlist, so the admin cannot get from the push to Approve. | `routeForNotification({url:'/group/g/members'})` returns null                                  | Allow both paths, plus `?link=1`. #2087                                                                                                                                                                                    |
| B4  | P3  | A claim approved after the joiner had joined as themselves is logged `via: this_is_me`.                                                                                                                           | Live activity, step 7                                                                          | Not fixed (wording only)                                                                                                                                                                                                   |
| B5  | P3  | "Not confirmed" (claim declined) links to `/join` with no token. Push drops it, so "you can still join as yourself" has no door.                                                                                  | Read `waves_decide_member_claim`                                                               | Not fixed; route to `/` or drop the link                                                                                                                                                                                   |
| B6  | P3  | `/settings/two-step` push link is not on the allowlist either                                                                                                                                                     | Company two-step notice                                                                        | Not fixed (belongs to the company two-step work)                                                                                                                                                                           |

## Friction and a simpler flow

1. **Claiming waits on an admin.** This is now fixed where the admin typed Sam's address (B1). When
   there is no address, the wait stays, because a forwarded link must not hand Sam's money to a
   stranger. A simpler option (D1): "Invite Sam" on Sam's page makes a one-person link that
   becomes Sam when used. The admin chose who gets it, so there is no approval step.
2. **The admin never learned that Samuel joined**, so "merge later" depended on them noticing.
   Fixed by B2/B3. One push, one tap, then "Who is Sam?" opens with Samuel at the top.
3. **Web join page has no "Get the app"** (F3). After joining on the web, show one line: "Open in
   the app" / store badge. No deferred deep link is needed, because the person is already a
   member once they sign in on the phone.
4. Join screen stays a single screen: preview, "Is one of these you?", one button. No route jumps.
   Good as is.

## Owner decisions (2026-11-30)

- **D1: no change.** An "Invite Sam" link keeps needing admin approval, for security.
- **D2: not done, and not through the sync queue.** Merging is the direct `waves_merge_ghosts` RPC, not a queued mutation. The merge is per viewer and the ledger is untouched, and an owner can delete their own `ghost_merges` rows (`ghost_merges_delete_own` policy and DELETE grant), so a client-side undo is possible in principle. It must delete the rows of every member in the merged set: removing only some leaves the rest on the canonical identity and splits the fold. A merge may also have written the kept phone and email onto each membership, and a client cannot restore the old values. Left for the owner to schedule; the toast has no Undo.
- **D3: needs the server.** The "{name} joined {group}" notice is created server-side, so the app cannot filter its audience. Not done; to send it to admins only, change where it is created.

## Decisions for the owner

- **D1**: Per-person invite links from a placeholder's page that claim without approval. Yes or no?
- **D2**: Undo for a merge (within, say, 24 hours, admin only)? The ledger keeps the old bill
  versions, so it can be built. Today a wrong merge can only be fixed by editing each bill.
- **D3**: The join notice goes to every member, which is noisy for big groups. Should it go to
  admins only? Today it is every member, under the "involves me" push setting.

## PRs

- #2086 `qa/invite-contact-claim`: migration `20270125090000_join_takes_matching_placeholder`
  (**needs applying**) + `invite-accept` change (**needs deploying**, together with the migration)
  - DB and handler tests.
- #2087 `qa/invite-push-routes`: mobile push allowlist + test (ships with the next OTA).
- This report.
