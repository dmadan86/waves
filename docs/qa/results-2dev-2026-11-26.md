# 2-device session scope fix (2026-11-26)

Root cause confirmed: mobile `endSession` and api-client `signOut` called `auth.signOut()` with no scope. supabase-js defaults to 'global', which revokes every session of the user on every device, so phone A was left with a dead session.

Fixes (branch fix/session-scope):

- Mobile and api-client (used by web) sign out with `{ scope: 'local' }`. The offline fallback and deliberate-sign-out bookkeeping are unchanged. Web devices page still uses 'others'. Mobile devices screen already uses signOutOthers.
- New apps/mobile/src/lib/sessionLost.ts: on a 401 / invalid JWT / session_not_found from the sync function (and the NOT_SIGNED_IN/JWT branch of friendlyError), refresh once; if the server rejects the refresh, end the local session without the deliberate mark (retention.ts keeps the queue), and the welcome screen shows "You were signed out. Sign in again to keep syncing."
- Sign-out sheet line now "{n} change hasn't synced" (en, ta, hi, ar).
- Check 4: "you lent" = payer paid minus own stored share (packages/core/src/balances/stake.ts), so it always equals the sum of others' shares for that stored split. 66.66 vs 66.67 only reflects which member got the extra cent in the split. Consistent, no change.

Tests that fail on old code: auth.test.ts (local scope), syncEngine.test.ts (dead session ended), packages/api-client/test/signOut.test.ts.
