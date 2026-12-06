# Shell and motion: feature gap, December 2026

Scope: the whole-app shell and cross-cutting UX of the mobile app (`apps/mobile`, shared kit in `packages/ui`): first run, sign-in, Home, tab bar and navigation, space switcher, prompts, settings, profile, plans, invites, empty and loading states, sync status, errors, accessibility, i18n/RTL, dark mode and the motion system.

Method: static read of the code at `e324442dd` (main, 6 Dec 2026), plus web research. Nothing was run on a device, so every "feels" claim below is a reading of the code and needs a feel check on a phone. Counts are from `grep` over `apps/mobile/src` (`.ts`/`.tsx`) and are approximate.

How to read the ratings: impact H/M/L, effort S (under a day) / M (a few days) / L (a week or more). "OTA" means JavaScript only against runtime `native-5`; "native" means it needs a store build.

## 1. The short version

The shell is in better shape than most apps this size. Navigation, the prompt queue, the soft notification ask, the sync banner, the splash handoff and the guard tests are all deliberate and well reasoned. The gap is not missing features. It is that the motion and feedback kit exists but is used in a handful of screens:

| Building block                                           | Where it lives                             | How widely it is used                                                                                                                           |
| -------------------------------------------------------- | ------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| Haptics (`hapticSelect`, `hapticSuccess`, `hapticLight`) | `src/lib/assistantHaptics.ts`              | 7 files, all voice/assistant plus one company grid. No haptic on save, settle, delete, toggle, swipe or refresh.                                |
| Press dip (`PressableScale`)                             | `src/lib/anim.tsx`                         | 9 files. Against that, 323 `opacity: pressed ? …` in 169 files, with three different dim values (0.6, 0.7, 0.85). No `android_ripple` anywhere. |
| List entrance (`Stagger`)                                | `src/lib/anim.tsx`                         | 2 screens (vehicles, investments).                                                                                                              |
| Row presence (`ListPresence`)                            | `src/components/standard/ListPresence.tsx` | Exported; no screen imports it. The design standard says every list whose rows appear or leave uses it.                                         |
| Figure change (`ValueTick`)                              | `src/components/standard/ValueTick.tsx`    | 6 files (Home balance cards, Personal today, SummaryCard).                                                                                      |
| Skeleton to content crossfade (`useCrossfade`)           | `src/lib/anim.tsx`                         | 2 files.                                                                                                                                        |
| Detail arrival (`DetailEnter`)                           | `src/lib/anim.tsx`                         | 1 screen (rental detail).                                                                                                                       |

So the highest-value work is to push five existing behaviours into the shared primitives (`ListItem`, `ListRow`, `Button`, `Chip`, `Sheet`, `Toast`) so every screen gets them for free, instead of writing new animations per screen.

One push-back on the brief. "Fluid animations everywhere" is the wrong target. The app's own audit (`docs/animation-plans/AUDIT.md`) sets a frequency rule: things tapped tens of times a day get near-invisible motion, and bounce is saved for money arriving. That rule is right, and one piece of evidence found in the research backs it: a Monzo community thread asks to remove the balance roll animation because it plays too much on every open. The recommendations below add feedback (haptics, press, presence), not decoration.

## 2. Inventory: what Waves has today

### Launch, first run, sign-in

| Feature                                                                                       | File                                                                                                                 |
| --------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| Animated splash: flat brand field, mark draws on, lifts away; 2 s cap                         | `src/components/AnimatedSplash.tsx`                                                                                  |
| Signed-out door: headline, one primary provider button, tiles, Skip for guest, language globe | `src/app/welcome.tsx`                                                                                                |
| Login and sign-up (shared flow), phone, email verify, OTP input                               | `src/app/sign-in.tsx`, `sign-up.tsx`, `phone.tsx`, `verify-email.tsx`, `src/components/AuthFlow.tsx`, `OtpInput.tsx` |
| First run for a new account: two steps on one screen (name, say an expense), then Home        | `src/app/start.tsx`, `src/lib/firstRunFlow.ts`, `src/lib/firstRun.ts`                                                |
| "What Waves does" intro cards, now opened on request from settings                            | `src/app/intro.tsx`, `src/components/Onboarding.tsx`, `TourPager.tsx`                                                |
| Coach-mark tour on Home (scrim with a lit hole, measured card)                                | `src/components/TourOverlay.tsx`, `src/lib/tour.tsx`                                                                 |
| Invite join, referral link landing                                                            | `src/app/join.tsx`, `src/app/r/[code].tsx`                                                                           |
| Language and country pickers, language restart prompt                                         | `src/app/language.tsx`, `country.tsx`, `src/components/LanguageRestartPrompt.tsx`                                    |

### Navigation and shell

| Feature                                                                                                                         | File                                                                                                    |
| ------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| Root stack: one iOS-style push for every forward screen (320 ms, RTL aware), `none` for tab-like swaps, `Stack.Protected` doors | `src/app/_layout.tsx`                                                                                   |
| Four tabs, all mounted up front, frozen when blurred, hard cut between them                                                     | `src/app/(tabs)/_layout.tsx`                                                                            |
| One bottom bar over the whole stack, raised mic with tap and hold-to-talk, mode swap (personal/company)                         | `src/components/AppTabBar.tsx`, `packages/ui/src/components/PillTabBar.tsx`                             |
| Home: scenic hero, balance card, spaces, groups, quick actions, prompts, ad slot, pull to refresh                               | `src/app/(tabs)/index.tsx`, `src/components/home/*`, `src/components/hero/ScenicScreen.tsx`             |
| Friends, Review (captures inbox), Me (personal) tabs                                                                            | `src/app/(tabs)/friends.tsx`, `captures.tsx`, `me.tsx`                                                  |
| Collapsing scenic hero on the UI thread                                                                                         | `src/components/standard/CollapsingHero.tsx`                                                            |
| Space switcher: pill and "Switch space" sheet (Personal, family, companies)                                                     | `src/components/SpaceSwitcher.tsx`, `src/components/standard/TopSwitcherSheet.tsx`, `src/lib/spaces.ts` |
| Home screen quick actions (app icon shortcuts), deep links                                                                      | `src/components/QuickShortcuts.tsx`, `src/app/+native-intent.ts`                                        |
| Double-tap guard on every navigating control                                                                                    | `packages/ui/src/press.ts`, `useSingleAction.ts`                                                        |

### Overlays, prompts, messages

| Feature                                                                                         | File                                                                                                                      |
| ----------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| Bottom Sheet and centred Popup (spring in, 200 ms out, header drag to close)                    | `packages/ui/src/components/Overlay.tsx`                                                                                  |
| Anchored overflow menu (the one ⋮ pattern)                                                      | `src/components/OverflowMenu.tsx`                                                                                         |
| App dialog (confirm, choose)                                                                    | `src/components/AppDialog.tsx`, `src/lib/dialog.tsx`                                                                      |
| Toast: one at a time, tone, optional action, clears the bar                                     | `packages/ui/src/components/Toast.tsx`, `src/lib/toast.tsx`                                                               |
| Prompt queue: one prompt at a time, one per launch, 1 a day and 3 a week, waits for first value | `src/lib/promptQueue.tsx`                                                                                                 |
| Soft push ask before the system dialog, with back-off                                           | `src/components/NotificationPrompt.tsx`                                                                                   |
| Campaign pop-up, backup reminder, restore prompt, phone link prompt, tip sheet                  | `src/components/CampaignPopup.tsx`, `BackupReminder.tsx`, `RestorePrompt.tsx`, `PhoneLinkPrompt.tsx`, `home/TipSheet.tsx` |
| Permission host, AI and voice consent sheets                                                    | `src/components/PermissionHost.tsx`, `AiConsentSheet.tsx`, `VoiceConsentSheet.tsx`                                        |

### Status, loading, empty, error

| Feature                                                                     | File                                                                                                                        |
| --------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| Sync banner: unsent changes and refused changes, said plainly               | `src/components/SyncBanner.tsx`                                                                                             |
| Force-update wall and the status card (maintenance, incident, announcement) | `src/components/AppStatus.tsx`                                                                                              |
| Update bar above the navigation (Play in-app update, App Store)             | `src/components/UpdateBar.tsx`                                                                                              |
| Upload/download progress line across the top (flagged)                      | `src/components/TransferProgressBar.tsx`                                                                                    |
| Pending mark on unsynced rows, unread dot                                   | `src/components/PendingMark.tsx`, `UnreadDot.tsx`                                                                           |
| Screen-shaped skeletons; pulse (not shimmer, so RTL safe)                   | `src/components/Skeletons.tsx`, `packages/ui/src/components/Skeleton.tsx`                                                   |
| Empty states: three components                                              | `packages/ui` `EmptyState` (40 files), `src/components/standard/EmptyCard.tsx` (18), `src/components/EmptyStateCta.tsx` (2) |
| Error boundary with a "back to safety" action; friendly error text          | `src/components/ErrorBoundary.tsx`, `src/lib/errors.ts`                                                                     |
| Not-found screen, group not found                                           | `src/app/+not-found.tsx`, `src/components/GroupNotFound.tsx`                                                                |

### Settings, profile, plans, sharing

| Feature                                                                                                                                                                   | File                                                                                                                  |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| Profile and settings hub                                                                                                                                                  | `src/app/profile.tsx`, `src/components/SettingsSection.tsx`                                                           |
| 39 settings screens (account, lock, two-step, devices, backup, sync, storage, theme, scene, language, categories, export/import, privacy, feedback, delete account, more) | `src/app/settings/*`                                                                                                  |
| Plans: Free and Pro cards, purchase, restore, manage (the old `/paywall` redirects here)                                                                                  | `src/app/settings/upgrade.tsx`, `src/app/paywall.tsx`                                                                 |
| Credits, redeem, purchases, rewarded ad sheet, ad gates                                                                                                                   | `src/app/settings/credits.tsx`, `redeem.tsx`, `purchases.tsx`, `src/components/RewardedAdSheet.tsx`, `AdGateHost.tsx` |
| Referral: personal link, share sheet, "N of 10 joined"                                                                                                                    | `src/app/settings/invite.tsx`                                                                                         |
| Group invite, QR scan, contact picker                                                                                                                                     | `src/app/group/[id]/invite.tsx`, `src/app/scan.tsx`, `src/components/ContactPicker.tsx`                               |
| Theme: follow phone, light, dark                                                                                                                                          | `src/app/settings/theme.tsx`, `src/lib/theme.tsx`, `packages/ui/src/themes.ts`                                        |

### Accessibility, i18n, guards

| Feature                                                                                      | File                                                                                     |
| -------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| Reduced motion provider (starts "reduced" until the OS answers)                              | `packages/ui/src/reducedMotion.tsx`, `src/lib/reducedMotion.tsx`                         |
| Accessibility audit and guard (contrast pairs, 44 dp targets, no `allowFontScaling={false}`) | `docs/a11y/audit-2026-11-30.md`, `test/a11yGuard.test.ts`                                |
| Four languages (en, ta, hi, ar), RTL push direction, mirrored icons, logical swipe maths     | `src/i18n/index.ts`, `packages/ui/src/direction.ts`, `src/components/SwipeRow.tsx`       |
| Design standard and its guard (no hand-drawn rows, cards, headers in `src/app`)              | `docs/design-standard.md`, `test/uiStandardGuard.test.ts`, `test/standardDesign.test.ts` |
| Performance guard (no inline list components, memoised root providers)                       | `test/perfGuard.test.ts`                                                                 |

### Motion system

| Piece         | File                                                                       | Spec                                                                                                                                                                               |
| ------------- | -------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Tokens        | `src/lib/anim.tsx`                                                         | `EASE_OUT` bezier(0.23, 1, 0.32, 1); `EASE_IN_OUT` bezier(0.77, 0, 0.175, 1); `SPRING_SETTLE` 350 ms, damping ratio 1; `SPRING_POP` 400 ms, damping ratio 0.7; `TRANSITION_MS` 260 |
| Press         | `anim.tsx` `PressableScale`                                                | scale 0.96, spring damping 18, stiffness 280, mass 0.5                                                                                                                             |
| List entrance | `anim.tsx` `Stagger`                                                       | fade up, 260 ms, 55 ms step, capped at 8 rows                                                                                                                                      |
| Entrances     | `anim.tsx` `DetailEnter`, `popEntering`, `houseEntering`, `settleEntering` | scale 0.97 to 1; pop from 0.6; rise 12 or 8 dp                                                                                                                                     |
| Figure change | `ValueTick`                                                                | fade in, rise 4 dp, 180 ms                                                                                                                                                         |
| Row presence  | `ListPresence`                                                             | in 200 ms, out 180 ms, glide 220 ms                                                                                                                                                |
| Sliding pill  | `src/lib/SlidingHighlight.tsx`                                             | 1 use                                                                                                                                                                              |
| Swipe row     | `src/components/SwipeRow.tsx`                                              | gesture handler and Reanimated, used by Review only                                                                                                                                |
| Sheets        | `packages/ui` `Overlay.tsx`                                                | core `Animated`; open spring tension 70, friction 12; close 200 ms                                                                                                                 |
| Tab bar       | `AppTabBar.tsx`, `PillTabBar.tsx`                                          | focus 160 ms; mode swap 280 ms linear with per-icon stagger; press spring as above                                                                                                 |
| Navigation    | `_layout.tsx`                                                              | `ios_from_right` (or left in RTL), 320 ms; off under reduced motion                                                                                                                |
| Haptics       | `src/lib/assistantHaptics.ts`; `buzz()` in `AppTabBar.tsx`                 | three calls; the mic uses `Vibration` on Android only                                                                                                                              |
| Earlier plans | `docs/animation-plans/01` to `08`                                          | All eight built, for Rentals and Personal only                                                                                                                                     |

## 3. What the best apps do

What was confirmed by a source this session, and what is general product knowledge that was not verified, are kept apart.

Confirmed this session:

- Apple HIG, Playing haptics: success marks a finished task, warning marks a warning, selection is for a value changing; match the haptic to the animation it accompanies; do not overuse.
- Apple HIG, Motion: do not make people wait for an animation before they can act, most of all one they see repeatedly. Standard bars and sheets pick up Liquid Glass on iOS 26 on their own; custom glass should be sparing.
- Monzo treats a few "magic moments" as signature (confetti when paid early, frost when a card is frozen) and ships small Lottie pieces straight from designers. Monzo adopted Liquid Glass on day one. Monzo users have also asked to remove the balance roll because it plays too much.
- Duolingo moved sign-up to after the first lesson and reported about 20% more daily users from that test (secondhand, via Taplytics quoting a First Round interview).
- Things 3: the Magic Plus button is tapped for a menu or dragged to the exact place the new item should land; reviewers single out the nuance of its motion.
- Splitwise in 2025 to 2026: reviews complain of a 3-a-day cap, a 10 second wait before adding an expense, ads with no skip, and slow sync. Feel and speed are where it is weakest.
- Expo Router (SDK 55 and later, so in this app's SDK 57): `Link.AppleZoom` gives the iOS 18 zoom transition from a tapped element into its screen. It is alpha and iOS only; older iOS falls back to a normal push.
- Reanimated: shared element transitions came back in 4.2 behind the `ENABLE_SHARED_ELEMENT_TRANSITIONS` flag (experimental) and are on by default from 4.8. The app is on 4.5.3, so the note in `anim.tsx` that "Reanimated 4 dropped the shared-element transition tag" is out of date.
- Android predictive back: Expo's experimental stack supports it, and needs `android.predictiveBackGestureEnabled: true`. The app sets it to `false` (`apps/mobile/app.json:57`).
- Material 3 Expressive splits springs into spatial (position, size) and effects (opacity, colour), each fast, default and slow. The only numbers found were from community packages (spatial default about stiffness 380 at damping ratio 0.8; effects are critically damped), not from Google's own page, so treat them as indicative.

General knowledge, not verified this session (searches returned nothing specific): Revolut and Copilot Money roll individual digits on balance changes and draw charts on; Cash App plays a drawn check with a success haptic after a payment; WhatsApp keeps every tab mounted and uses swipe actions on chat rows; Arc Search uses pull gestures with haptic detents. These are used below only as pattern names, never as the reason for a rating.

Patterns worth standardising, and where Waves stands:

| Pattern                   | Best-in-class behaviour                                                                                  | Waves today                                           |
| ------------------------- | -------------------------------------------------------------------------------------------------------- | ----------------------------------------------------- |
| Haptics                   | A small fixed vocabulary tied to meaning, paired with the visual                                         | Only in voice                                         |
| Press feedback            | Every touchable answers under the finger; rows highlight, cards dip                                      | Opacity dim in most places, three strengths           |
| Sheets                    | Follow the finger on the UI thread, keep velocity on release, drag from the content when scrolled to top | Header-only drag on the JS thread, fixed 200 ms close |
| Zoom or shared element    | A card opens into its screen                                                                             | None                                                  |
| Figure change             | The number visibly changes, once                                                                         | `ValueTick`, in 6 files                               |
| List add and remove       | Rows fade and neighbours glide                                                                           | Built, unused                                         |
| Skeleton to content       | Dissolve in place, never a blank frame                                                                   | Skeleton in 38 files, spinner in 82                   |
| Swipe actions             | On the rows people act on most, with a haptic at the commit point                                        | Review tab only                                       |
| Pull to refresh           | On every screen that shows server data, with a haptic                                                    | 14 files                                              |
| Celebration               | One or two rare moments                                                                                  | Rent received only                                    |
| Predictive back (Android) | The previous screen peeks during the back swipe                                                          | Switched off                                          |

## 4. Ranked improvements

Ranked by impact for effort. Every item is OTA unless marked.

### 1. One haptic vocabulary, used everywhere (H / S, OTA)

Problem. `expo-haptics` has been in the native build since PR #1329, yet it is called from 7 files, all voice or assistant. Settling a debt, saving an expense, deleting, toggling, a swipe committing and a refresh firing are all silent. The tab bar mic uses `Vibration.vibrate(15)` on Android only; the comment at `AppTabBar.tsx:122-131` says iOS "waits for a build", which is no longer true, so hold-to-talk gives no touch feedback on iPhone.

Reference. Apple HIG Playing haptics; Material haptics constants.

Change. Rename `lib/assistantHaptics.ts` to `lib/haptics.ts` (keep the safe loader and the test seam) and add two calls. Then wire it in the shared pieces, not per screen:

| Call                     | When                                                                                    | iOS                          | Android                                    |
| ------------------------ | --------------------------------------------------------------------------------------- | ---------------------------- | ------------------------------------------ |
| `hapticSelect()`         | Segmented pill, chip, picker row, stepper, tab-like switch                              | `selectionAsync`             | `performAndroidHapticsAsync(Segment_Tick)` |
| `hapticLight()`          | Press-in on the mic, FAB, Undo, sheet reaching a detent, swipe passing the commit point | `impactAsync(Light)`         | `Context_Click`                            |
| `hapticSuccess()`        | Expense saved, payment recorded, purchase done, invite accepted                         | `notificationAsync(Success)` | `Confirm`                                  |
| `hapticWarning()` (new)  | Destructive confirm shown, validation refusal, limit reached                            | `notificationAsync(Warning)` | `Reject`                                   |
| `hapticToggle(on)` (new) | `Toggle`                                                                                | `impactAsync(Light)`         | `Toggle_On` / `Toggle_Off`                 |

Rules: never on scroll, never on plain navigation, never more than one per gesture, fire at the same moment as the visual. Wire points: `Toast` host (tone positive plays success, tone negative plays warning, so about 80 files of `toast.show` get it at once), `Toggle`, `SegmentedPills`, `SwipeRow` at `COMMIT_FRACTION`, `RefreshControl` trigger, the mic in `AppTabBar` (replacing `buzz`). Reduced motion does not switch haptics off (they are separate OS settings; the system mutes them itself).

`performAndroidHapticsAsync` and the `AndroidHaptics` enum are present in the installed `expo-haptics` (`node_modules/expo-haptics/build/Haptics.d.ts`), so this needs no native change. Check the enum member names against that file when building.

### 2. Press feedback in the primitives (H / M, OTA)

Problem. The standard row dims to 0.6 (`standard/ListItem.tsx:64, 278, 320`), `ListRow` to 0.7, `Chip` to 0.85, `Button` only changes colour, and there is no Android ripple. A dim reads as "disabled" for a moment and is the single most repeated interaction in the app. The audit already listed this as L3, "plan 09, needs its own decision".

Reference. iOS list rows fill with a grey highlight; Material rows ripple; cards in Revolut and Monzo dip.

Change. Three behaviours, set once:

- Rows (`ListItem`, `ListRow`, `RowTile`): no opacity change. Background goes to `surfaceMuted` at press-in with no delay and fades back over 150 ms `EASE_OUT`. No scale (rows are tapped tens of times a day). Reduced motion: same, it is not travel.
- Buttons and chips (`Button` and `Chip` in `packages/ui`; `ListPill` and `PillButton` in `components/standard`): scale to 0.97 with the existing press spring (damping 18, stiffness 280, mass 0.5), on core `Animated` with the native driver, exactly as `PillTabBar.tsx:453-470` already does. Reduced motion: colour change only, as today.
- Cards and tiles: `PressableScale` at 0.98 for large cards and 0.96 for tiles, as plan 01 set.

Then delete the per-file `opacity: pressed ?` as files are touched, and add a guard to `uiStandardGuard.test.ts` so new ones cannot appear in `src/app`.

### 3. A "done" moment for the money actions (H / M, OTA)

Problem. Confirming a payment in settle-up shows a toast and nothing else (`components/settle/SettleBody.tsx:393`). The audit called "money arrived" the product's best moment and built it for rent only (plan 04). Settling a debt between friends, a group reaching zero, the first expense and a Pro purchase get the same weight as any other save.

Reference. Monzo's "magic moments": few, signature, rare.

Change. Reuse plan 04's recipe as one shared `DoneMoment` sequence, with no new library:

1. The acted-on row or card exits: `FadeOut` 160 ms; neighbours glide with `ListPresence` (220 ms `EASE_OUT`).
2. The balance figure changes through `ValueTick` (180 ms).
3. A check pops in beside it: `popEntering()` (scale 0.6 to 1, `SPRING_POP`: 400 ms, damping ratio 0.7), 80 ms after step 2.
4. `hapticSuccess()` on the same frame as the pop.
5. Toast as today.

Apply to four places only: payment recorded, group fully settled (hero shows "All settled" with the check), first expense ever saved, Pro purchase completed. Reduced motion: steps 1 to 3 become instant swaps; the haptic and toast stay. No confetti: it does not fit the calm system and needs a new dependency.

### 4. Sheets that follow the finger (H / M to L, OTA)

Problem. `Sheet` is used in 117 files. Its drag is a `PanResponder` calling `drag.setValue` on the JS thread (`Overlay.tsx:424-455`), it starts only from the header, and a release past the threshold starts the fixed 200 ms close with no velocity carried over. When the JS thread is busy (a list rendering under it), the sheet lags the finger. `TopSwitcherSheet` re-implements the same sheet by hand with its own `Modal`, drag and spring, and 22 files use a raw `Modal`.

Reference. Apple sheets and Apple's fluid-interface guidance: track the finger directly, hand the velocity to the spring, stay interruptible.

Change, in two steps:

- Step A (S): on release, close with a spring that takes the gesture velocity (`Animated.spring(progress, { toValue: 0, velocity: -gesture.vy, damping: 28, stiffness: 300, overshootClamping: true })`) instead of the timing. Make `TopSwitcherSheet` use `Sheet`.
- Step B (M to L): move the drag to `react-native-gesture-handler` and Reanimated, which the app already ships. This breaks the "no animation dependency in `packages/ui`" rule, so either lift that rule for `Overlay` or put the gesture in the app and inject it. Spec: translate 1:1 downward, rubber band at 0.25 upward; dismiss when travel is over 120 dp or velocity over 800 dp/s; settle with `SPRING_SETTLE`; allow drag from the content when its scroll offset is 0; `hapticLight()` once when the dismiss threshold is crossed. Reduced motion: keep the fade, drop the travel (as today).

Step A alone removes the visible "snap then leave". Do B only if the lag is seen on a mid-range Android.

### 5. Skeletons instead of spinners, and never a blank frame (M / M, OTA)

Problem. `ActivityIndicator` appears 111 times in 82 files; skeletons in 38. Two full-screen spinners sit at the root (`_layout.tsx` near lines 880 and 1125: auth restore, and a cover over Home while the first-run decision settles), and Home returns an empty screen while `coldStartHold` is true (`(tabs)/index.tsx:604`). Where skeletons exist, content replaces them in one frame; `useCrossfade` (built for exactly this) is used twice.

Reference. Skeleton-first loading is standard in Revolut, Monzo and WhatsApp (general knowledge).

Change. Rule for the design standard: spinner only inside a button or a row that is doing something; a screen or card that waits shows its skeleton; the swap is a 180 ms crossfade (`useCrossfade`) with both mounted so nothing jumps. Replace the two root spinners by holding the splash (the splash already waits for "ready"; widen that condition) and give `coldStartHold` the Home skeleton. Reduced motion: hard cut, and the skeleton stays still (fixing a11y audit row 7).

### 6. Card opens into its screen on iOS (M / S, OTA, iOS 18 and later)

Problem. Opening a group, a person or a property is the same sideways push as opening a settings page. Nothing connects the card to its screen. `DetailEnter` fakes it on one screen.

Reference. iOS 18 zoom transition (Photos, App Store); Expo Router `Link.AppleZoom`.

Change. Wrap the group card on Home (`components/home/GroupRow.tsx`, `GroupCard.tsx`) and the person row in `Link.AppleZoom`, with `Link.AppleZoomTarget` on the destination hero. The system owns duration, spring and the interactive pinch-back, so there is nothing to tune, and reduced motion is handled by iOS. Android and older iOS keep the push. The API is alpha: try it on the group card alone first, on a real iPhone, behind a flag. Also correct the stale comment in `anim.tsx` about shared elements. Do not turn on Reanimated's shared element flag on 4.5.3: it is experimental there and changes layout animation behaviour.

### 7. Use the list kit that is already built (M / M, OTA)

Problem. `ListPresence` has no callers, `Stagger` has two, and FlashList screens (16 of them, including the group feed, activity and transactions) have no add or remove motion at all, so a saved expense simply is there and a deleted one simply is gone.

Change.

- Short lists in a `ScrollView` (Home groups, friends balances, upcoming, members, settings lists that change): wrap rows in `ListPresence` inside `LayoutAnimationConfig skipEntering`, as the standard already says.
- FlashList screens: no layout transitions (they fight recycling). Animate only a row whose id was not in the previous render: `FadeIn` 200 ms `EASE_OUT` plus a 600 ms background wash from `brandSoft` to transparent so the eye finds the new expense. Deleted rows: no animation; the toast with Undo carries it.
- `Stagger` once per mount on tab roots that open onto cards (Me, company home). Not on any list seen daily that is longer than a screen.

Reduced motion: nothing moves; the new row still gets the wash as a 600 ms colour fade (colour is not motion).

### 8. Reduced motion from one place, and stop skipping the first entrance (M / S, OTA)

Problem. Three sources: the `@waves/ui` context (used through `lib/reducedMotion`), a private copy inside `Overlay.tsx:98-120`, and Reanimated's own `useReducedMotion` in `AppTabBar.tsx` and `AuthFlow.tsx`. The context starts as "reduced" until the OS answers, so anything mounted in the first frames (Home on a cold start) skips its entrance for everybody. The a11y audit (row 9) lists a dozen components that never consult it.

Change. Read the OS value synchronously at start (Reanimated's hook does; or seed the provider from it) so the default is the real answer. Point `AppTabBar`, `AuthFlow` and `Overlay` at the one context. Extend `uiReducedMotionGuard.test.ts` to fail on a direct import of Reanimated's hook.

### 9. Android predictive back (M / M, native)

Problem. `predictiveBackGestureEnabled` is `false`, so on Android 14 and later the back swipe gives no peek of the previous screen, and Android users get an iOS-style 320 ms slide. Most of the India market is on Android.

Change. In the next native build, set it to `true` and test every custom `BackHandler` (the tab bar, the tour, sheets and the lock screen register their own; a community thread reports React Native not receiving back events when the system owns the gesture). This cannot ride an OTA. If testing shows broken handlers, leave it off and revisit when Expo's experimental stack is stable.

### 10. Figures that change always tick (M / S, OTA)

Problem. The standard says a changing figure is wrapped in `ValueTick`. Six files do it. Group balance, person balance, settle amounts and company dashboard figures swap in one frame.

Change. Put `ValueTick` inside the shared money display (`MoneyText` consumers in `StatCard`, `StakePill`, group and person heroes) rather than at each call site. Keep the 180 ms fade and rise. Do not add a per-digit roll: the audit rejected counting money, and the Monzo thread shows the cost. If the owner wants one hero flourish later, roll digits on the Home balance only, 400 ms, once per change.

### 11. Swipe actions where people act most (M / M, OTA)

Problem. `SwipeRow` is well built (RTL aware, accessible actions, flick to commit) and used only in Review.

Reference. WhatsApp and Mail row swipes; Splitwise has none.

Change. Add it to two more places only: expense rows in a group (leading: edit; trailing: delete, with Undo toast) and Upcoming (trailing: mark paid). Keep the ⋮ menu as the other way in. Add `hapticLight()` when the drag crosses `COMMIT_FRACTION` (0.42). Check that it works inside FlashList without fighting vertical scroll before committing to the group feed.

### 12. One empty state (M / M, OTA)

Problem. Three components: `EmptyState` from `@waves/ui` in 40 files, `EmptyCard` in 18, `EmptyStateCta` in 2. The standard names only the last two. Only Rentals animates its empty state.

Change. Fold `EmptyState` into `EmptyCard` (same props: icon, title, helper, action). Give the one component the first-run entrance already written: `houseEntering` (rise 12 dp, fade 200 ms, `SPRING_SETTLE`), once per mount. Add the legacy `EmptyState` imports to the guard's shrinking list.

### 13. First run ends with an arrival, not a cut (M / S, OTA)

Problem. `start` is registered with `animation: 'none'`, and Home is covered by a full-screen spinner while the decision settles. The best first-run idea in the app (say an expense and watch it be understood, before any form) ends by blinking to Home.

Reference. Duolingo: value before sign-up, and a small celebration at the end of the first task.

Change. Leave Home mounted underneath as now, and fade the `start` screen out over it: opacity 1 to 0 in 260 ms `EASE_OUT`, while Home's cards run `Stagger`. Play `hapticSuccess()` when the heard expense is shown. Reduced motion: cut. The guest Skip on `welcome` already matches the delayed sign-up pattern; no change there.

### 14. Motion tokens in one file (M / S, OTA)

Problem. Timing lives in at least seven places: `anim.tsx`, `packages/ui/src/tokens.ts` (`duration.fast 140`, `normal 220`), `Overlay.tsx` (spring, 200 ms), `OverflowMenu.tsx` (180 in, 130 out), `Toast.tsx` (180), `TopSwitcherSheet.tsx`, `AppTabBar.tsx` (160, 120, 300, 280), `ValueTick` (180), `ListPresence` (200, 180, 220). The press spring is written out twice. Across the two packages the literals 150 and 160 appear 26 times.

Change. Put plain numbers (no library import, so `packages/ui` stays dependency free) in `packages/ui/src/tokens.ts` and re-export from `anim.tsx`. See section 7 for the set. No behaviour change; it stops drift.

### 15. Smaller items

| #   | Problem                                                                                                                                              | Change                                                                                                                                                                                                                       | Impact / effort |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------- |
| 15a | Toast only fades (180 ms).                                                                                                                           | Rise 8 dp with `SPRING_SETTLE` while fading; swipe down to dismiss; haptic by tone (item 1). Reduced motion: fade only.                                                                                                      | L / S           |
| 15b | Pull to refresh on 14 files; tint not set everywhere; no haptic.                                                                                     | Offline-first means it is "sync now": keep it to tab roots and server-fed lists (add Me and company home if missing), brand tint, `hapticLight()` when it triggers, and a "Synced just now" line where the sync banner sits. | M / S           |
| 15c | Font scaling capped only on welcome, start, phone and the tab label (a11y audit row 10, still open).                                                 | Set `maxFontSizeMultiplier` 1.6 on hero amounts and fixed-height bars in the shared components; test at font scale 1.3 and 2.0 on a 360 dp phone.                                                                            | M / M           |
| 15d | `Alert.alert` for delete in `app/personal/recurring.tsx:144`, the last native alert in a user flow.                                                  | Use `useDialog`.                                                                                                                                                                                                             | L / S           |
| 15e | One-second `setInterval` state at screen level in `phone.tsx`, `verify-email.tsx`, `settings/two-step.tsx` re-renders the whole screen every second. | Move the countdown into its own small component.                                                                                                                                                                             | L / S           |
| 15f | `UndoRing.tsx:25` and `ProgressBar.tsx:63` animate on the JS thread (`useNativeDriver: false`).                                                      | Drive with `scaleX` (transform origin at the leading edge) on the native driver.                                                                                                                                             | L / S           |
| 15g | Space switch is a route replace with no motion; unverified on device.                                                                                | If it reads as a blink, crossfade the body 180 ms and keep the header still.                                                                                                                                                 | L / S           |
| 15h | Plans screen is a settings page; a gate just pushes it.                                                                                              | When a gate fires, name the gated feature at the top of the same screen and return to the feature after purchase with the done moment (item 3).                                                                              | M / M           |
| 15i | Theme switch repaints in one frame.                                                                                                                  | Leave it. A crossfade of the whole tree costs more than it gives.                                                                                                                                                            | none            |

## 5. Inconsistencies against the design standard

The guard (`test/uiStandardGuard.test.ts`) holds the line in `src/app`; these are what it does not catch, plus its own legacy lists.

| Rule in `docs/design-standard.md`                                | What the code does                                                                                                                                                                                                                                                                                                                                                            |
| ---------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| "List rows that appear or leave: `ListPresence`"                 | No screen uses `ListPresence`. `rentals/[id].tsx`, `RentalExtras.tsx`, `personal/upcoming.tsx` hand-roll `FadeOut` plus `LinearTransition`, and `upcoming.tsx:172` uses a different curve (spring, damping 24, stiffness 220) from the standard's 220 ms ease-out.                                                                                                            |
| "A figure that changes: `ValueTick`"                             | 6 files. Group, person, settle and company figures are not wrapped.                                                                                                                                                                                                                                                                                                           |
| "Empty list: `EmptyCard` / `EmptyStateCta`"                      | `EmptyState` from `@waves/ui` is still in 40 files.                                                                                                                                                                                                                                                                                                                           |
| "A list of items: `ListCard` + `ListItem`; not a `Card` per row" | `ListRow` (the older row, regular-weight title, own divider) is in 63 files, 25 of them screens, beside `ListItem` in 53. The standard lists both, so two row styles are officially allowed. The owner's "one list style" rule needs the standard to name one and say when the other is permitted. `Card` from `@waves/ui` is still in 83 files beside `StandardCard` in 117. |
| "Switch place: `TopSwitcherSheet` … not another switcher sheet"  | It is the one switcher, but it is also a second sheet implementation (own `Modal`, drag and spring) beside `Sheet`.                                                                                                                                                                                                                                                           |
| "⋮ menu: `OverflowMenu`"                                         | Followed (42 files, own guard). `SortMenu.tsx` and `home/NewGroupMenu.tsx` are separate anchored menus on raw `Modal`; check they match its motion (180 in, 130 out, scale from 0.9).                                                                                                                                                                                         |
| "One `HeaderBar`"                                                | Followed: `PlainHeader` in 114 files, `ScenicHeader` in 19. Seven screens are listed as own-header on purpose (captures tab, person settle, add expense, new group, personal setup, start, welcome).                                                                                                                                                                          |
| Cards and rows drawn by hand                                     | 10 per-row-card exceptions, 2 partly migrated divider files (`group/[id]/index.tsx`, `settings/import.tsx`), 12 hand-drawn card exceptions (including `settings/invite.tsx`, `personal/loans.tsx`, `group/[id]/members.tsx`). These are the visible spacing drift the owner dislikes; the list should only shrink.                                                            |
| "Colour: theme tokens only"                                      | 354 hex literals in 84 files. Some are legitimate (splash, intro card inks, scenic overlays over photos, brand marks). Not triaged here; the ones on calm screens are dark-mode risks.                                                                                                                                                                                        |
| Press feedback                                                   | The standard says nothing, which is why there are three dim strengths. Item 2 should add the rule.                                                                                                                                                                                                                                                                            |
| Haptics, loading, pull to refresh                                | The standard says nothing. Items 1, 5 and 15b should add one line each.                                                                                                                                                                                                                                                                                                       |
| Motion timing                                                    | The standard gives numbers only for `ListPresence`, `ValueTick` and `CollapsingHero`. Section 7 below is the missing table.                                                                                                                                                                                                                                                   |

## 6. Janky or blocking patterns found in code

| #   | Where                                                                                   | What                                                                                                               | Risk                                                                                     | Fix                                                                                                                         |
| --- | --------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| J1  | `packages/ui/src/components/Overlay.tsx:424-455`                                        | Sheet drag runs on the JS thread through `PanResponder` and `setValue`; close ignores release velocity. 117 files. | Sheet lags the finger when JS is busy.                                                   | Item 4.                                                                                                                     |
| J2  | `src/app/_layout.tsx` (auth restore; first-run cover) and `(tabs)/index.tsx:604`        | Full-screen spinner or blank screen after the splash has lifted.                                                   | A flash of nothing on first run and on slow cold starts.                                 | Item 5.                                                                                                                     |
| J3  | `packages/ui/src/reducedMotion.tsx:21`                                                  | Preference starts as "reduced".                                                                                    | First-frame entrances never play; three sources can disagree.                            | Item 8.                                                                                                                     |
| J4  | `src/i18n/index.ts`                                                                     | One 2.7 MB module (47,000 lines) holding all four languages, loaded at start.                                      | Start-up parse and memory, on low-end Android most of all. Not measured.                 | Measure with the existing `startupMark`s; if it shows, split per language and `require` only the active one. M effort, OTA. |
| J5  | `src/components/voice/UndoRing.tsx:25`, `packages/ui/src/components/ProgressBar.tsx:63` | `useNativeDriver: false`.                                                                                          | Drops frames while JS works (the undo ring runs right after a save, when JS is busiest). | Item 15f.                                                                                                                   |
| J6  | `src/app/phone.tsx:134`, `verify-email.tsx:61`, `settings/two-step.tsx:66`              | Whole-screen re-render each second for a countdown.                                                                | Typing in the OTP field can stutter on slow phones.                                      | Item 15e.                                                                                                                   |
| J7  | `src/app/personal/upcoming.tsx:170`                                                     | Spring `LinearTransition` on every row of a list that can grow long.                                               | Layout animation cost scales with rows; fine at 10, not at 100.                          | Cap by wrapping only the visible section, or switch to the standard 220 ms timing through `ListPresence`.                   |
| J8  | `src/components/company/bar/SectionShell.tsx:116`                                       | `setState` from `onScroll` at 32 ms throttle.                                                                      | Low: it only re-renders when the boolean flips.                                          | Leave; note only.                                                                                                           |
| J9  | `src/components/AppTabBar.tsx:122-137`                                                  | `Vibration` on Android only; stale comment.                                                                        | iPhone hold-to-talk has no touch feedback.                                               | Item 1.                                                                                                                     |
| J10 | `src/app/(tabs)/_layout.tsx`                                                            | All four tabs mounted before the splash lifts (`lazy: false`).                                                     | Deliberate and right for tab speed; it does add to cold start.                           | Keep. If J4 or cold start is measured as slow, mount Friends and Review after first paint with `InteractionManager`.        |

Checked and found sound: the Home and scenic collapsing headers run on the UI thread (`Animated.event` with the native driver in `ScenicScreen.tsx`, `useAnimatedScrollHandler` in `CollapsingHero.tsx`); long feeds use FlashList; the perf guard blocks inline list components; `LayoutAnimation` from core React Native is not used; the stack background is painted so there is no white flash mid-push; navigating controls are debounced.

## 7. The motion standard to adopt

One table for `docs/design-standard.md`. All values already exist in the code except where marked new.

| Token           | Value                                                                                             | Use                                                      |
| --------------- | ------------------------------------------------------------------------------------------------- | -------------------------------------------------------- |
| `ease.out`      | bezier(0.23, 1, 0.32, 1)                                                                          | Anything entering or answering a touch                   |
| `ease.inOut`    | bezier(0.77, 0, 0.175, 1)                                                                         | Things moving across the screen (progress, sliding pill) |
| `spring.press`  | damping 18, stiffness 280, mass 0.5                                                               | Press dip and release                                    |
| `spring.settle` | 350 ms, damping ratio 1                                                                           | Anything the finger moves; sheets settling               |
| `spring.pop`    | 400 ms, damping ratio 0.7                                                                         | The done moment only                                     |
| `dur.instant`   | 120 ms                                                                                            | Colour and highlight fades, press release                |
| `dur.fast`      | 180 ms                                                                                            | Figure tick, crossfade, toast, menu open                 |
| `dur.base`      | 220 ms                                                                                            | Row presence, step change                                |
| `dur.enter`     | 260 ms                                                                                            | Screen content entrance, stagger rows                    |
| `dur.nav`       | 320 ms                                                                                            | Stack push (iOS-style)                                   |
| `stagger`       | 55 ms step, 8 rows at most                                                                        | First mount of a card screen                             |
| Exit rule       | Exits run at about 70% of the matching entrance and never delay the next screen                   |                                                          |
| Frequency rule  | Tens of times a day: highlight and tick only. Weekly: one entrance. Rare and about money: the pop | From `docs/animation-plans/AUDIT.md`                     |
| Reduced motion  | No travel and no scale; fades of 180 ms or less and colour changes stay; haptics stay             |                                                          |

Five patterns to standardise app-wide:

1. Press: rows highlight, buttons and chips dip to 0.97, cards to 0.98 (item 2).
2. Haptics: the five-call vocabulary, fired from the shared components (item 1).
3. Presence: rows fade and glide through `ListPresence`; a new row in a virtualised list gets a 600 ms wash (item 7).
4. Value change: every money figure ticks through `ValueTick`; skeletons dissolve through `useCrossfade` (items 5 and 10).
5. The done moment: row exits, figure ticks, check pops, success haptic, toast, in four places only (item 3).

## 8. What is already best-in-class (leave alone)

- The prompt queue's caps and "first value" rule. Most apps nag far more.
- The soft push ask with back-off, timed to joining a group or the first shared expense.
- Offline as a normal state: writes land locally, the sync banner explains instead of alarming, the force-update wall never strands unsynced work.
- Tabs mounted once and frozen when away; the hard cut between them.
- The splash handoff with no logo seam.
- One navigation motion that follows the writing direction.
- A pulse skeleton instead of a directional shimmer, which is correct for Arabic.
- Guest entry before sign-up, and a first run that shows the app understanding a spoken expense.
- Guard tests for the standard, accessibility, reduced motion and list performance.

## 9. Not checked

- Nothing was run on a device: no frame rates, no TalkBack or VoiceOver pass, no font scale 2.0, no real reduced-motion pass. The a11y audit's own "not verified" list still stands.
- Start-up cost of the i18n module and of mounting four tabs was reasoned, not measured.
- Which of the 354 hex literals break in dark mode was not triaged.
- Which `ScrollView` screens (205 files) hold lists long enough to need FlashList was not audited.
- `Link.AppleZoom` was confirmed in Expo's documentation for SDK 57, not tried in this repo.
- Group, expense, personal and company screens were read only where they touch the shell; see the sibling reports in this folder.
- Competitor specifics for Revolut, Cash App, Copilot Money, WhatsApp and Arc are from general knowledge; the searches run for this report returned no first-hand source.

## 10. Sources

- Apple HIG, Playing haptics: https://developer.apple.com/design/human-interface-guidelines/playing-haptics
- Apple HIG, Motion: https://developer.apple.com/design/human-interface-guidelines/motion
- Apple, Adopting Liquid Glass: https://developer.apple.com/documentation/technologyoverviews/adopting-liquid-glass
- Apple, "Why Monzo adopted Liquid Glass on day one": https://developer.apple.com/news/?id=1q3azf1j
- Monzo, How we design magic moments: https://monzo.com/blog/2022/11/04/how-we-design-magic-moments-at-monzo
- Monzo community, Remove balance update animation: https://community.monzo.com/t/remove-balance-update-animation/149825
- Lottielab, How Monzo uses Lottielab: https://www.lottielab.com/case-studies/monzo
- Taplytics, How Duolingo A/B tested delayed sign-ups: https://taplytics.com/blog/duolingo-ab-test-onboarding
- MacStories, Things 3 review: https://www.macstories.net/reviews/things-3-beauty-and-delight-in-a-task-manager/
- Trustpilot, Splitwise reviews: https://au.trustpilot.com/review/splitwise.com
- Yellow Slice, Splitwise UX review: https://www.yellowslice.in/blog/splitwise-app-review-ux-ui-improvements
- Expo Router, Zoom transition: https://docs.expo.dev/router/advanced/zoom-transition/
- Expo Router, Experimental stack (predictive back): https://docs.expo.dev/versions/v57.0.0/sdk/router/experimental-stack
- react-native-screens, predictive back discussion: https://github.com/software-mansion/react-native-screens/discussions/2540
- Reanimated, Shared element transitions: https://docs.swmansion.com/react-native-reanimated/docs/shared-element-transitions/overview
- Software Mansion, Reanimated 4.2.0: https://swmansion.com/blog/introducing-reanimated-4-2-0
- Material 3 Expressive spring tokens (community package, not Google's page): https://pub.dev/documentation/material_expressive/0.8.0/
- Coinbase design system, RollingNumber (the per-digit roll pattern): https://cds.coinbase.com/components/numbers/RollingNumber/
