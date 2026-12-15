# OWASP MASVS v2 pre-check, December 2026

Read-only pre-check ahead of a Google Play MASA (App Defense Alliance) lab review. Android phone app `app.waves.mobile` 1.4.1 (versionCode 33, production AAB from the `android-release` workflow). Nothing here changes behaviour.

**How it was produced.** `.github/workflows/masvs-scan.yml` (manual) runs mobsfscan 1.2.0 on `apps/mobile` and a MobSF 4.7.1 static scan of the latest production AAB. Reports are workflow artifacts only (`mobsfscan-report`, `mobsf-report`, 14 days). The verdicts below combine those results with a read of the code. Not covered: a dynamic run, the iOS app, the backend (Supabase edge functions, RLS), the Wear app.

Evidence uses `path:line`. "AAB" means the MobSF result on the production bundle (MobSF security score 33/100, which is driven mostly by third-party SDK noise, see the false-positive list at the end).

## Counts

| Group | Pass | Gap | N/A |
|---|---|---|---|
| STORAGE | 5 | 3 | 0 |
| CRYPTO | 3 | 2 | 0 |
| AUTH | 3 | 2 | 0 |
| NETWORK | 2 | 2 | 0 |
| PLATFORM | 4 | 3 | 0 |
| CODE | 4 | 3 | 0 |
| RESILIENCE | 3 | 4 | 0 |
| PRIVACY | 3 | 2 | 0 |
| **Total** | **27** | **21** | **0** |

## STORAGE

| Control | Verdict | Evidence |
|---|---|---|
| Session and tokens at rest | Pass | Supabase session uses a SecureStore adapter, chunked, `AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY`: `src/lib/supabase.ts:60`, `src/lib/secureStorage.ts:25`. Legacy AsyncStorage copy is migrated and deleted: `secureStorage.ts:42-57`. |
| E2EE device keys, 2-step secret in keystore | Pass | `src/e2ee/deviceKey.ts:90-109`, `src/lib/twoStep.ts:30` (`WHEN_UNLOCKED_THIS_DEVICE_ONLY`). |
| SQLite at rest | Pass (app layer) | Every `json` column is sealed with XChaCha20-Poly1305, key in the keystore: `src/sync/rowCipher.ts:1-32`; DB opened in `src/sync/driver.ts:220`. The file itself is not SQLCipher, so schema, ids and timestamps are readable on a rooted device. MobSF flags it (`js_unencrypted_database`). Explained, not fixed. |
| Secondary SQLite stores (SMS drafts and messages, forecast) | Gap | `src/lib/smsDraftStore.ts:69`, `src/lib/smsMessageStore.ts:146`, `src/lib/forecast/storeDb.ts:24` open plain databases. Confirm they route values through `rowCipher`; if not, SMS text is stored in clear. |
| allowBackup | Pass | `app.json:43` `allowBackup: false`. The three local modules' manifests do not set it (mobsfscan warning); the merged manifest is not flagged by MobSF. |
| Logs | Gap (minor) | `console.warn` of an error message in `src/lib/push.ts:286`; Kotlin `Log` calls in `modules/waves-backup/.../BackupService.kt:23,24,52,92`. No secret is logged in what was read, but nothing strips console output in release (no `transform-remove-console`). Sentry breadcrumbs for console are dropped and events scrubbed: `src/lib/observability.ts:66-85`. |
| Clipboard, screenshots, temp files | Gap | 2-step secret is copied to the clipboard: `src/app/settings/two-step.tsx:260`. Screen capture is blocked only on secret screens: `src/lib/secretScreen.ts:42`; the recents thumbnail of money screens is not hidden (mobsfscan `android_prevent_screenshot`). MobSF also flags a temp file and external-storage permissions (`READ/WRITE_EXTERNAL_STORAGE` from libraries). |
| Session-replay flag in AsyncStorage | Pass | Only a boolean consent value: `src/lib/sessionReplay.ts:41`. mobsfscan `js_insecure_async_storage` is a false positive. |

## CRYPTO

| Control | Verdict | Evidence |
|---|---|---|
| Modern primitives | Pass | XChaCha20-Poly1305 (`@noble/ciphers`) in `src/sync/rowCipher.ts`, `src/lib/backup/recoveryKey.ts`; sealed boxes in `src/e2ee/mailbox.ts:681`. |
| Randomness for keys and nonces | Pass | `Crypto.getRandomBytes` for keys and nonces: `src/e2ee/deviceKey.ts:261`, `src/sync/rowCipher.ts:167,195`, `recoveryKey.ts:156-161`. |
| Backup key derivation | Pass | Random 256-bit key, no password KDF to get wrong: `src/lib/backup/recoveryKey.ts:12-34`. |
| `Math.random` in code paths | Gap (low) | `src/app/captures/statement.tsx:154` builds an id from `Math.random` (not a secret; swap for `Crypto.getRandomBytes`). `src/lib/cloud/googleDrive.ts:180` multipart boundary (harmless). MobSF reports "insecure RNG" from these and from SDKs. |
| Weak or legacy algorithms | Gap | AAB: CBC/PKCS5 padding (`cbc_padding_oracle`) in `defpackage/i8j.java`, `n1h.java`, `yie.java`; MD5 and SHA-1 uses. These sit in R8-renamed library code (Firebase, AdMob, Play services); verify none is our own, then document as third-party. |

## AUTH

| Control | Verdict | Evidence |
|---|---|---|
| Session handling | Pass | Supabase auth, `persistSession`, refresh in secure storage: `src/lib/supabase.ts:60-62`. |
| 2-step (TOTP) | Pass | Secret in keystore `src/lib/twoStep.ts:30-46`; enrolment UI `src/app/settings/two-step.tsx`. Server enforcement is outside this scan. |
| App lock | Pass | `src/lib/lock.tsx:160-175` relocks after a grace period. |
| Biometric not crypto-bound | Gap | `LocalAuthentication.authenticateAsync` returns only success or failure: `src/lib/lock.tsx:171,249`. Hookable with Frida on a rooted phone. Acceptable for an app lock (data is also sealed with a key); a MASA L2 review may still note it. |
| Client-side entitlement checks | Gap (low) | 20 `isPro`/`isAdmin` style checks (mobsfscan `js_client_side_auth_gate`, e.g. `src/app/group/[id]/settings.tsx:913`). Fine only if the server enforces the same rule via RLS and edge functions; confirm per feature. |

## NETWORK

| Control | Verdict | Evidence |
|---|---|---|
| Cleartext traffic | Pass | targetSdk 36 (default no cleartext), no network security config, MobSF `network_findings` empty. mobsfscan cleartext hits are tests (`test/logoLink.test.ts`, `test/netLogCore.test.ts`). |
| TLS verification | Pass | No custom trust managers or hostname verifiers found by mobsfscan or MobSF. |
| Certificate pinning | Gap | None (mobsfscan `android_ssl_pinning`, `android_certificate_transparency`). Backend is Supabase and Vercel behind rotating public certs; pinning is a deliberate non-goal today. MASVS-NETWORK-2 (L2) expects it or a documented decision. |
| Network security config | Gap | No `network_security_config.xml`. Adding one with `cleartextTrafficPermitted="false"` and `base-config` trust anchors set to system only is cheap and makes the Pass above explicit. |

## PLATFORM

| Control | Verdict | Evidence |
|---|---|---|
| Exported components | Pass (reviewed) | 11 exported (2 activities, 4 services, 5 receivers). Ours: `WavesWatchListenerService` guarded by `BIND_LISTENER` (`modules/waves-watch/.../AndroidManifest.xml:10-11`), `ScanTileService` guarded by `BIND_QUICK_SETTINGS_TILE`. Rest are SDK components (Firebase auth, WorkManager, Amazon IAP). |
| Unprotected exported receiver | Gap | `app.waves.mobile.widget.WavesVoiceWidget` is exported without permission (AAB). Normal for an app-widget provider, but confirm it acts on nothing but system broadcasts. |
| Deep and app links | Pass | Verified https links on one host with explicit paths: `app.json:58-86`; custom scheme `waves` (`app.json:8`). Link intents are routed through `src/lib/deepLink.ts`. |
| Dynamic `Linking.openURL` | Gap | 29 call sites open a computed URL (mobsfscan `js_deeplink_open_url`, e.g. `src/app/group/[id]/invite.tsx:238`). Add one `openExternalUrl` helper that allows only `https`, `mailto`, `tel`, `waves`. |
| WebView | Pass | One hidden WebView for PDF import, no file access, no DOM storage, incognito, navigation allow-list: `src/lib/statementImport/usePdfReader.tsx:122-134`, guard at `:118`. mobsfscan flags `javaScriptEnabled`, `originWhitelist=['*']` and `onMessage` as warnings; the allow-list makes `*` safe. Keep `handle` validating the message shape. |
| Custom FileProvider | Pass | `exported=false` with URI grants: `modules/waves-share/.../AndroidManifest.xml`. |
| Permissions | Gap | Dangerous: location, camera, contacts, audio, read/write external storage, notifications. `app.json:46-50` blocks three. Review `READ/WRITE_EXTERNAL_STORAGE` (library-added) and add `maxSdkVersion` removals via `tools:node="remove"`. |

## CODE

| Control | Verdict | Evidence |
|---|---|---|
| Debuggable | Pass | Not flagged by MobSF for the release AAB. |
| minSdk | Gap | `minSdk=24` (Android 7.0). MobSF rates it High. Expo SDK 58 default. Raising to 26 or higher is a product decision; MASA does not fail on it alone but notes it. |
| targetSdk | Pass | 36 (current Play requirement). |
| Dependency advisories | Gap | Trivy (PR "CI: Trivy filesystem scan") lists 49 HIGH/CRITICAL advisories in `pnpm-lock.yaml`, mostly dev tooling (`serialize-javascript`, `follow-redirects`, `launch-editor`, `js-yaml`, `@faker-js/faker`). CI already runs `pnpm audit --prod --audit-level=critical` (`.github/workflows/ci.yml:239`). Map each advisory to prod vs dev and bump the prod ones. |
| SQL injection | Pass | mobsfscan ERROR `js_sqlite_injection` (`src/sync/driver.ts:258,302,514`) is a false positive: the first is a numeric constant in `PRAGMA user_version` (a literal is required), the others interpolate column names from a static table list and use `?` for values. |
| Dynamic code, HTML sinks | Pass | MobSF `eval`/`innerHTML` hits come from the bundled pdf.js and the JS runtime, inside the sandboxed WebView above. |
| Third-party SDK hygiene | Gap (low) | MobSF "malicious domain" `admob-gmats.uc.r.appspot.com` is an AdMob measurement host (false positive); a hardcoded-secrets hit is the public Firebase and Supabase publishable keys. Keep a written note for the lab. |

## RESILIENCE

| Control | Verdict | Evidence |
|---|---|---|
| Obfuscation and shrinking | Pass | R8 minify and resource shrink on: `app.json:128-129`; MobSF detects R8. |
| Hermes bytecode | Pass | `libhermesvm.so` in the AAB; JS is bytecode, not plain text. |
| Root or jailbreak detection | Gap | None (mobsfscan `android_root_detection`). |
| Device attestation | Gap | Play Integrity is used for App Check (`src/lib/appCheck.ts:98`) but enforcement is a console switch and is off until the verified share is high (header comment in the same file). Not used for the app's own backend. |
| Anti-debug, tamper, emulator checks | Gap | Only library-provided (`Debug.isDebuggerConnected` in SDK dex). No app-level check. |
| Tapjacking | Gap | No `filterTouchesWhenObscured` (mobsfscan `android_tapjacking`) on the payment, 2-step and lock screens. |
| Signing | Pass | AAB signed with the Play upload key, checked in `android-release.yml` (`Verify AAB signatures`). MobSF's "Missing Code Signing certificate" is an AAB parsing limitation. |

## PRIVACY

| Control | Verdict | Evidence |
|---|---|---|
| Ads consent | Pass | Google UMP via `AdsConsent.requestInfoUpdate`, ads only when `canRequestAds`: `src/lib/adsSdk.ts:70-78`, `src/lib/adGateRunner.ts:24,85`; privacy options form reachable. Rating PG, not child-directed: `src/lib/rewardedAdsPure.ts:62`. |
| Session replay consent | Pass | Off until opted in; consent written before capture resumes: `src/lib/sessionReplay.ts:30-50`, `src/lib/clarity.ts:98`. |
| Crash reporting PII | Pass | `sendDefaultPii: false`, scrubber on events and breadcrumbs: `src/lib/observability.ts:66-85`. |
| Trackers disclosed | Gap | MobSF finds AdMob and Sentry trackers. Make sure the Data safety form and privacy policy list ad ID, crash logs and diagnostics, and Clarity. |
| Permission minimisation and data deletion | Gap | Contacts, location, SMS reader and audio need a plain reason shown before the system prompt and a matching Data safety entry. Account and data deletion path must be in the app and on the web. Verify, not evidenced in this scan. |

## Gaps ranked: likely to fail a MASA lab, then effort

| # | Gap | Fail risk | Effort | Fix plan |
|---|---|---|---|---|
| 1 | Dependency advisories (prod) | High | S to M | Triage the Trivy list, bump prod packages, add `pnpm audit --prod --audit-level=high` gating once clean. |
| 2 | Plain SQLite side stores (SMS, forecast) | High | S | Confirm or route values through `rowCipher`; add a test that raw rows are sealed. |
| 3 | No certificate pinning or network security config | Medium to High (L2) | S for config, M for pinning | Add `network_security_config.xml` (cleartext off, system trust). For pinning, pin Supabase and API hosts with a backup pin and a kill switch, or record the decision in the lab pack. |
| 4 | No root or tamper checks, attestation not enforced | Medium (L2 only) | M | Use Play Integrity verdicts on sensitive edge functions; enforce App Check after the verified share is high. Skip local root checks (easily bypassed). |
| 5 | Dynamic `openURL` | Medium | S | One allow-listed `openExternalUrl` helper, replace 29 call sites. |
| 6 | Biometric not crypto-bound, clipboard of 2-step secret | Low to Medium | S | Clear the clipboard after 60 s; keep lock as UI gate and document. |
| 7 | minSdk 24 | Low | S (product call) | Raise to 26 via `expo-build-properties` when install share allows. |
| 8 | Logs, `Math.random` id, recents thumbnail, tapjacking | Low | S | Strip `console.*` in release, `getRandomBytes`, `FLAG_SECURE` on money screens, `filterTouchesWhenObscured` on lock and 2-step. |
| 9 | Data safety and consent evidence | Medium (policy) | S | Reconcile the form with the tracker list; keep a one-page SDK inventory. |

## Known false positives for the lab pack

mobsfscan `js_sqlite_injection` (constants and placeholders); `js_insecure_async_storage` (consent flag); cleartext HTTP in tests only; MobSF "Missing Code Signing certificate" (AAB); "malicious domain" `admob-gmats...appspot.com` (AdMob); CBC, MD5, SHA-1, eval and innerHTML hits inside Google libraries and pdf.js; unprotected receivers that belong to SDKs.
