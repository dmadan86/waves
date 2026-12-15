# Ops: crash reporting, push and email

## Crash reporting

Sentry, on all three surfaces — the app, the web client and the edge
functions. TDR §11 asks for crash-free sessions above 99.5%, and a 500 from an
edge function is otherwise a line in a log nobody reads.

Everything reported goes through `scrub` in
`packages/core/src/observability/scrub.ts` first. One policy, shared by all
three, because a crash report from an expense splitter would otherwise carry
who ate with whom, the number they were invited on, and the handle they pay
from. What survives is the diagnosis: amounts, ids, stack frames, and the
platform it happened on.

It has a limit and the limit is written down: the scrubber catches shapes
(emails, numbers, UPI handles, tokens) and known fields. A bare name under a key
nobody anticipated matches nothing. So the rule for anything that reports an
error is **attach ids, never rows**.

Nothing is reported unless a DSN is set, so a clone with no Sentry account
builds and runs unchanged:

| Variable                        | Where                 | What it does                                     |
| ------------------------------- | --------------------- | ------------------------------------------------ |
| `EXPO_PUBLIC_SENTRY_DSN`        | `apps/mobile/.env`    | turns reporting on in the app                    |
| `NEXT_PUBLIC_SENTRY_DSN`        | `apps/web/.env.local` | same, for the web client                         |
| `SENTRY_DSN`                    | edge function env     | same, for the functions                          |
| `SENTRY_ORG` / `SENTRY_PROJECT` | build env             | adds source-map upload; without them, minified   |
| `SENTRY_AUTH_TOKEN`             | build env only        | write token — never in a bundle, never committed |

A DSN is public by design: it can only write events, which is why it ships in
the binary. `SENTRY_AUTH_TOKEN` is the one that reads, and it stays in CI.


## Turning on push

Everything between the inbox row and the phone is built and tested — the claim,
the fan-out, the language, the dead-device revocation. The one part that is not
in this repository is the credential that lets a phone have a push token at all,
because it is issued by a console and belongs to whoever owns the app.

The path is Waves → Expo → **FCM** (Android) or **APNs** (iOS) → the phone. Expo
is a relay; the credentials at the far end are still yours to supply.

**Android, once:**

1. Create a Firebase project and add an Android app to it with the package name
   `app.waves.mobile`. It must match, exactly — a mismatch is the error
   `MismatchSenderId` on every notification, months later.
2. Download `google-services.json` and put it at `apps/mobile/google-services.json`.
   It is gitignored: this repository is public, and the file names the Firebase
   project builds get pointed at.
3. Give the same file to EAS, so cloud builds have it too:

   ```bash
   # from apps/mobile. `env:create` still works but is deprecated.
   eas env:set --name GOOGLE_SERVICES_JSON --type file \
     --value ./google-services.json --scope project --visibility secret \
     --environment production --environment preview --environment development
   ```

   Every environment, because a preview build that cannot register for push is
   a preview build that cannot be used to test push.

4. In the Firebase console, under **Project settings → Service accounts**,
   generate a new private key, then hand it to Expo — this is what lets Expo's
   servers send on your behalf:

   ```bash
   eas credentials   # Android → production → Google Service Account → Push Notifications
   ```

   That command is an interactive menu with no flags behind it, so it cannot be
   scripted. The same upload is available on expo.dev under the project's
   credentials, and both end up in the same place: the key is stored on Expo's
   servers, not compiled into anything, and takes effect the moment it lands.

5. Rebuild — for `google-services.json`, which **is** compiled in. An existing
   build has no idea the Firebase project exists, and no service account key
   changes that.

`apps/mobile/app.config.ts` finds the file from the EAS secret or the local copy,
and **leaves the key off entirely when there is neither** — so a checkout without
a Firebase account still builds and runs. What does not work then is registering
for push, and the notifications screen says so in those words rather than sending
somebody to their phone settings over a problem that is ours.

**iOS push does not go through Firebase.** Expo talks to APNs directly. What it
needs is an APNs key: a Key with the Apple Push Notifications service enabled,
from the Apple Developer portal, uploaded with `eas credentials` → iOS → Push
Notifications. The `.p8` is downloadable exactly once.

That needs a paid Apple Developer membership. It does **not** need a Mac — EAS
builds in the cloud and the key comes from a web portal; a Mac is only required
for local builds and the simulator. Not done either way.

**iOS still needs a Firebase file, for a different reason.** Phone-number
sign-in is Firebase Auth (`apps/mobile/src/lib/firebaseModule.ts`), and
`@react-native-firebase/app`'s iOS config plugin _throws_ when
`ios.googleServicesFile` is unset — "Path to GoogleService-Info.plist is not
defined" — which fails the prebuild before anything is compiled. So iOS does get
an app in the Firebase project, with the bundle id `app.wavs.mobile` (the iOS
spelling, not Android's `app.waves.mobile` — see "The two app identifiers").
Download `GoogleService-Info.plist`, put it at
`apps/mobile/GoogleService-Info.plist`, which is gitignored like its Android
twin, and give the same file to EAS:

```bash
# from apps/mobile
eas env:set --name GOOGLE_SERVICES_INFO_PLIST --type file \
  --value ./GoogleService-Info.plist --scope project --visibility secret \
  --environment production --environment preview --environment development
```

Every environment, for the same reason as the Android file. `app.config.ts`
resolves it the same way — the EAS secret, then a local copy, then nothing — but
"nothing" is not survivable on iOS the way it is on Android: a missing
`google-services.json` only costs push, while a missing plist costs the build
itself, and a build made without it has no phone sign-in.

**When it is set up and still silent**, read the fanout's reply before suspecting
the phones. It reports `problems` by Expo's error code, and `misconfigured: true`
when those codes are `MismatchSenderId` or `InvalidCredentials` — the two that
mean the credentials are wrong rather than the devices. Without that, a wrong key
looks exactly like a country with its phones switched off: rows go out, failures
climb, and nothing anywhere names the cause.

The service account key can also be tested on its own, with no phone and no
build: sign a JWT with it, exchange that for an OAuth token against
`https://oauth2.googleapis.com/token`, and POST to
`https://fcm.googleapis.com/v1/projects/<project>/messages:send` with
`validate_only: true` and any nonsense string as the device token. A `400
INVALID_ARGUMENT` complaining about the registration token is the answer you
want — it means the key is live, the Firebase Cloud Messaging API is enabled and
the account is allowed to send, and the only thing wrong was the token you made
up. `403 SERVICE_DISABLED` and `403 PERMISSION_DENIED` name a real problem
instead, and name it now rather than after a build and a device.

## Turning on email

Same shape as push: everything between the inbox row and the mailbox is built and
tested, and the part that is not in this repository is the part a console issues.

The pipeline is `notify-fanout` → Resend → `email-events`. Nothing is sent
without a verified sending domain, and nothing is sent at all while
`RESEND_API_KEY` or `EMAIL_UNSUBSCRIBE_SECRET` is unset — the fanout checks for
both before it claims a row, so a half-configured deployment strands nothing.

**In the Resend dashboard, once:**

1. Add the domain **`wavs.co.in`** and publish the SPF, DKIM and DMARC
   records it gives you. Until it says verified, every send is refused outright —
   this is not a deliverability problem that shows up as spam, it is a 4xx.
2. Add a webhook pointing at
   `https://ywojpnfyxxltvihqmcni.supabase.co/functions/v1/email-events`,
   subscribed to `email.delivered`, `email.bounced`, `email.complained` and
   `email.opened`. Copy its signing secret — it starts `whsec_`.

**Then, once:**

```bash
supabase secrets set RESEND_WEBHOOK_SECRET=whsec_...
supabase secrets set RESEND_API_KEY=re_...
supabase secrets set EMAIL_FROM='Waves <hello@wavs.co.in>'        # optional; this is the default
supabase secrets set EMAIL_WEB_URL=https://app.wavs.co.in         # optional; this is the default
pnpm edge:deploy
```

That covers **product** mail — the notifications the app sends itself. **Auth**
mail (the sign-in code, the sign-up confirmation, an address change) is sent by
GoTrue, which `secrets set` does not reach. It needs the same key written into
`supabase/.env` and then pushed:

```bash
echo "RESEND_SMTP_PASSWORD=re_..." >> supabase/.env    # gitignored
supabase config push
```

`config push` uploads `[auth.email.smtp]` **and** the five templates in
`supabase/templates/`. Push it before the key is in `.env` and you get SMTP
enabled with an empty password, which sends nothing at all — read the note above
that block in `config.toml`.

`EMAIL_UNSUBSCRIBE_SECRET` is what signs the one-click unsubscribe URL. Changing
it invalidates every unsubscribe link already sitting in somebody's mailbox, so
it is set once and left alone.

`EMAIL_WEB_URL` is where the button in an email points — defaults to the web
app, `https://app.wavs.co.in`, because the button lands on a group page that
only that deployment serves. A fork or a self-host pointing at a
different domain (or nothing at all, deliberately) should set this explicitly;
with it unset the button falls back to the `waves://` deep link,
which works on a phone and does nothing in desktop webmail. That fallback is
deliberate: an `https://` URL that 404s looks like it should have worked.

**What can be seen without sending anything:** `email_status` on `notifications`
tells you what happened to each one — `suppressed` means we chose not to mail it
(no confirmed address, email turned off, or the address is on the suppression
list), `failed` means Resend refused it, and NULL after a run means it will be
retried. `email_events` is the trail, one row per send plus one per report.

