# The rename, and what it needs from the consoles

The app was called `baaki` before it was called Waves, and the old name is now
gone from the source, the database, the local stack and these docs. What is left
lives in somebody's console rather than in this repository:

1. **The OAuth redirect.** The app asks for `waves://auth` and registers only
   the `waves` scheme. Add `waves://auth` to the hosted project's **Auth →
   URL Configuration → Redirect URLs**, and to the redirect URIs of the Google
   OAuth client (and Apple's Services ID, if that ever comes back). Until it is
   listed, Google sign-in completes at the provider and lands nowhere.
2. **The three hosts.** The marketing site keeps the apex, `wavs.co.in`; the
   product moved to `app.wavs.co.in` and the console to `admin.wavs.co.in`.
   Point both subdomains at their Vercel projects, and put the console's host in
   `ADMIN_ALLOWED_ORIGIN` — its CSRF check compares against exactly that name.
   The app's invite links and the button in every email now resolve against
   `app.wavs.co.in`, so a join link is dead until that host answers.
3. **The edge functions.** They call `waves_*` now. A deployed function still
   calling the old names answers "function does not exist" on every write, so
   they redeploy with this.
4. **The two app identifiers, which are not the same string.** iOS is
   `app.wavs.mobile` and Android is `app.waves.mobile` — note the spelling.
   `app.waves.mobile` was already registered under somebody else's Apple
   developer account, and Apple bundle ids are globally unique, so the iOS half
   took the product domain's own spelling. Android was left alone: its package
   is what `google-services.json`, the Play listing and every `appId:` in
   `e2e/` key off, and none of them can see the iOS id. Nothing reads across
   the two, so the divergence is harmless — but it is the sort of thing a
   later reader "corrects". Both are right.

The database was **rebuilt, not migrated**. The whole migration history is one
file — `20260904000000_waves_baseline` — that builds the schema already named
`waves_*`, and the hosted database was dropped and recreated from it on
2026-09-04. There is no upgrade path from a database built by the old files and
no compatibility aliases, by choice. Everything the hosted database held went
with it — 152 accounts, 100 groups, 806 expenses, all of it development data —
and a dump was taken first. The three rows in `storage.objects` survived: the
Storage API refuses a direct delete, so those bytes are orphaned until they are
removed through it.

The only thing that keeps its old name is the Firebase project
(`baaki-43455`), because that id was issued by a console and the app is
still registered under it.

An installed app still carries its own device state across the rename. The
device keys and the mirror's SQLite file move on the first launch after the
update (`lib/legacyKeys.ts`, `sync/legacyDatabase.ts`), which keeps the
language, theme, app lock and device identity rather than resetting them. The
mirror itself is of a database that no longer holds those rows, so the first
sync after this is a fresh one either way.

