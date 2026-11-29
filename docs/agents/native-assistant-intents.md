# Native assistant intents (Siri, Shortcuts, Gemini)

Researched 2026-11-29. Companion to `docs/research/ai-assistant-distribution-2026-11-27.md` (sections 3.4, 3.5). Branch `feat/assistant-intents` waits for the next store build. No money moves from any of this.

## iPhone: App Intents and App Shortcuts (built)

- Sources: [App Shortcuts](https://developer.apple.com/documentation/appintents/app-shortcuts) (the page says the provider can live in an app, app extension, Swift package or library; read via search summary 2026-11-29, the page itself did not render). Apple DTS forum answers say the provider and its intents must share one target and have hit "should be in the same target" errors with packages ([forum 764792](https://developer.apple.com/forums/thread/764792), [759160](https://developer.apple.com/forums/thread/759160)). Siri AI tools and the iOS 27.3 beta, per the 2026-11-27 research note: press only, rollout spring 2027. Apple's schema domains have no finance domain.
- Built: `apps/mobile/targets/assistant` (expo-apple-targets `app-intent` type, ExtensionKit). Three intents (add expense, show what I owe, settle up) plus an `AppShortcutsProvider`. Each uses `OpenURLIntent` on a universal link the app already routes (`/capture`, `/friends`, `/settle-up`), the same pattern as the existing `OpenScanIntent`. No App Group, no session, no server call.
- Web side: `/friends` and `/settle-up` added to the AASA (`apps/web/.../apple-app-site-association`), because `OpenURLIntent` takes https only. This is a web deploy and must ship before the build.
- Strings: `en/hi/ta/ar.lproj` with `Localizable.strings` (titles) and `AppShortcuts.strings` (phrases, `${applicationName}` token). Hindi, Tamil and Arabic are first drafts; get a native read.
- Unverified (no Xcode build run here): that Siri picks up a provider housed in the extension. If Shortcuts shows nothing, fall back to adding `index.swift` to the main app target too (forum advice). Test on a device.
- Reading real balances aloud needs the signed-in session in an App Group/keychain plus a server call. Deferred; "Siri tools" (40 per app, spring 2027) is the place to do it.
- Owner action: new bundle id `app.wavs.mobile.assistant` needs a provisioning profile at the next EAS iOS build.

## Android: AppFunctions for Gemini (not built) and static shortcuts (built)

- Sources: [AppFunctions](https://developer.android.com/ai/appfunctions) (fetched 2026-11-29): "experimental preview", Android 16+, Jetpack `androidx.appfunctions` with an annotation processor (`@AppFunctionDeclaration`, an `AppFunctionService`); Gemini only reaches it for apps registered in Google Connected Console (testers only, on the submitted bundle). [Static shortcuts](https://developer.android.com/develop/ui/views/launch/shortcuts/creating-shortcuts) (fetched 2026-11-29).
- Not built: AppFunctions needs Kotlin code plus the annotation processor, compileSdk 36, and the Connected Apps preview approval to test with Gemini. A function that returns balances also needs ledger data native code cannot read (it lives in JS). Plan: when approved, add a `withAppFunctions` plugin with read-only `getBalances` and an `openSettleUp` that launches the deep link.
- Built: `plugins/withAssistantShortcuts.js` emits `res/xml/waves_assistant_shortcuts.xml` (static shortcuts "What I owe" and "Settle up", `waves:///friends`, `waves:///settle-up`), registers it on the main activity, and writes en/hi/ta/ar strings. Add-expense already exists as a dynamic quick action. No App Actions capability bindings (not re-verified as current).
- Owner action: apply at https://connected.google.com/console/help/?apply (also needed for the MCP route). Reuses the add-expense icon for both shortcuts; a distinct icon is a nice-to-have.

## Ship rule

Native changes (new iOS target, Android manifest and res) cannot go by OTA. Merge with the next store build only. The AASA change is safe to deploy earlier.
