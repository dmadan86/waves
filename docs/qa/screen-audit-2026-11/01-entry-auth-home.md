# Screen audit 01: entry, auth and Home

Date: 2026-11-30. Branch `release/1.3.4`. Read-only audit of code; nothing was run on a device.
Paths are relative to `apps/mobile/src` unless they start with `packages/` or `docs/`.
Items marked **(verify)** are read from code and need one check on a phone.
Note: the theme is forced to light (`lib/theme.tsx:43`, `THEME_HIDDEN = true`), so dark-mode findings are latent.

---

### `_layout.tsx` — root providers, gates (update, lock, auth, first run) and the one navigation stack

- **Good:** `Stack.Protected` erases signed-out history on sign-in and the reverse (`app/_layout.tsx:923-949`), so Android back never returns to the login. Deep links and notification taps are queued until there is a session (`:477-490`, `:513-514`). One prompt per launch through `lib/promptQueue.tsx`. Push direction follows RTL and reduced motion (`:706-710`).
- **Bad:**
  - `settings/network-activity` is registered as a public screen (`app/_layout.tsx:1112`) and the public Privacy screen links to it (`app/settings/privacy.tsx:309`), but `lib/routeAccess.ts:45` only opens `privacy` and `licenses`. A signed-out tap is redirected to `/welcome`.
  - First run is entered with `router.replace('/start')` (`app/_layout.tsx:838`) and left with `router.replace('/new-group?...')` (`app/start.tsx:162`), so the stack holds only Create group; its back is a bare `router.back()` (`app/new-group.tsx:1805`). **(verify)**
  - About 50 routes (including `needs` and `timeline` from this slice) are not listed inside the signed-in `Stack.Protected` (`:949-1100`); they are auto-registered outside it, so their history is not erased on sign-out and they get the default animation.
  - `MisconfiguredBuild` has English literals and hex colours (`:233-252`). Acceptable above the providers, but it is the one screen with no translation.
- **Users will like / dislike:** Like: the app opens where they left it, back behaves like other apps. Dislike: nothing visible here unless a link bounces.
- **Improve / add / remove:** Add `network-activity` to `OPEN_SETTINGS`. Finish first run with `router.replace('/')` then `router.push('/new-group?...')`. Add a guard test that every file under `app/` is listed in one of the stack groups.
- **Priority fixes:**
  - P0 `lib/routeAccess.ts:45`: add `'network-activity'` to `OPEN_SETTINGS` so the signed-out Privacy row stops bouncing to Welcome.
  - P1 `app/start.tsx:162` + `app/_layout.tsx:838`: put Home under Create group at the end of first run so back has a target. **(verify)**
  - P2 `app/_layout.tsx:949-1100`: register `needs`, `timeline` and the other unlisted routes inside the signed-in group.
  - P2 `app/_layout.tsx:233-252`: move the two strings to i18n fallbacks or accept and note it in the guard list.

### `(tabs)/_layout.tsx` — the four tab scenes (Home, Friends, Review, Me) behind the root tab bar

- **Good:** Instant tab switch (`animation: 'none'`, `:41`), tabs pre-mounted and frozen off-screen (`:50`, `:58`). Reasons are written down.
- **Bad:** `lazy: false` (`:50`) builds all four heavy tabs at cold start. Home alone runs about 25 data hooks (`app/(tabs)/index.tsx:135-504`). No measurement is recorded in the file.
- **Users will like / dislike:** Like: WhatsApp-fast tab taps. Dislike: a slower first open on cheap Android phones, if it shows.
- **Improve / add / remove:** Measure cold start on a low-end Android with `lazy` on and off; keep Home eager and consider lazy for Review and Me if the gap is over about 300 ms.
- **Priority fixes:**
  - P2 `app/(tabs)/_layout.tsx:50`: measure cold start on a low-end phone and record the number beside the comment.

### `(tabs)/index.tsx` — Home: balance hero, quick actions, personal money, needs, groups

- **Good:** Stored first frame so Home paints before sync (`:222-225`, `:545-570`). Taps made on the skeleton run once data is live (`:581-593`). Collect / Pay tiles open the matching list (`components/home/CollectPayTiles.tsx:58`). Guests can use the app and are nudged once a day (`:942-1016`). ⋮ uses `OverflowMenu` (`:824-833`).
- **Bad:**
  - Order for an existing user is hero, quick actions, banners, Spending card, My money tiles, Needs you, then groups (`components/home/HomeSpaces.tsx:249-350`). In a split app the group list is the last thing on Home.
  - Collect shows a green up arrow and Pay a red down arrow (`components/home/CollectPayTiles.tsx:64`); the design standard's `SummaryCard` uses green down for money in and red up for money out.
  - The profile ring says "profile N% complete" but opens the Settings list (`:617-619`); the account form is `/settings/account`, which only the menu header opens (`:831`).
  - Daily tip is a modal sheet on the first Home open each day (`:865`, `components/home/TipSheet.tsx:84`). With one prompt per launch and nine competing prompts (tour, tip, campaign, notifications, lock, phone link, restore, backup, guest), most launches start with a pop-up. Calm rule 7 says a nudge row, not a pop-up.
  - ⋮ menu has up to 7 rows; Language, Background and Theme repeat Settings rows (`:370-383`).
  - ⋮ button's label is "Settings" (`:700`), though it opens a menu.
  - Guest text is not pluralised: "1 days left" (`:968`, `i18n/index.ts:13949`).
  - A brand-new user sees "See all" over an empty list (`components/home/HomeSpaces.tsx:322`); the standard bans inert "See all".
  - The free-plan credits tile in the main action row opens a rewarded ad (`components/home/HomeQuickActions.tsx:138-150`). Add expense is the last tile (`:153-160`).
  - Money tiles open forms, not the thing named: Savings opens setup, Cash opens the add-expense form (`components/home/HomeSpaces.tsx:271`, `:290-292`).
- **Users will like / dislike:** Like: one screen shows what to collect and pay; hide-balance; fast paint. Dislike: Splitwise and Tricount open on the groups; here they scroll past personal-finance cards. Daily pop-ups feel like an ad-supported app nagging.
- **Improve / add / remove:** Move the groups section directly under quick actions (or collapse My money to one line). REMOVE the tip sheet as a modal; show it as one dismissible row. REMOVE Language / Background / Theme from ⋮. Flip the two arrows.
- **Priority fixes:**
  - P1 `components/home/HomeSpaces.tsx:249-350`: render the groups sections before Spending and My money.
  - P1 `components/home/CollectPayTiles.tsx:64`: use arrow-down for Collect and arrow-up for Pay to match `SummaryCard`.
  - P1 `app/(tabs)/index.tsx:619`: when the profile is incomplete, send the ring tap to `/settings/account`.
  - P1 `app/(tabs)/index.tsx:865`: replace the daily `TipSheet` modal with an inline nudge row, or show it weekly.
  - P2 `app/(tabs)/index.tsx:370-383`: drop the three rows that duplicate Settings.
  - P2 `app/(tabs)/index.tsx:700`: label the ⋮ button "More".
  - P2 `app/(tabs)/index.tsx:968`: use `plural()` for days left.
  - P2 `components/home/HomeSpaces.tsx:322`: pass no action when there are no groups.
  - P2 `components/home/HomeQuickActions.tsx:138-160`: put Add expense first and move the credits tile out of the main row.
  - P2 `components/home/HomeSpaces.tsx:271`, `:290-292`: make Savings and Cash open their lists, not a form.

### `start.tsx` — first run: name, what brings you here, try voice

- **Good:** Three steps on one route, one progress bar, nothing jumps (`:236-246`). Intent tiles are real checkboxes (`:542-544`). The voice demo saves nothing and says so (`:315-317`). The sample amount follows the currency (`lib/firstRunFlow.ts:179-183`).
- **Bad:**
  - No way back: no back control on any step and the swipe is off (`app/_layout.tsx:962`). A typo in the name or a wrong tile cannot be fixed.
  - Email sign-up already asked the name (`components/AuthFlow.tsx:346-357`); step 1 asks again (`:509`).
  - Without the speech module, step 3 draws the title and sample but no control (`:375-404`); the only exit is the small "I'll type" pill.
  - The top-right pill changes meaning each step: inert "Step 1 of 3", then "Skip", then "I'll type" (`:284`, `:440-443`). It also repeats the progress bar.
  - Hold-to-speak uses press in / press out (`:377-378`), which a screen reader cannot hold.
  - `heard.amount * 100` assumes two decimals (`:312`); wrong for JPY, KWD.
  - A failed name save is swallowed and the flow moves on (`:170-175`).
- **Users will like / dislike:** Like: a 20-second start that ends inside the right kind of group. Dislike: being asked their name twice; a mic demo before they have added anything (Splitwise and Tricount go straight to "create a group").
- **Improve / add / remove:** Skip step 1 when a real name exists. Add a back chevron on steps 2 and 3. Skip step 3 when `Recorder` is null. REMOVE the "Step 1 of 3" pill; keep one Skip in the same place on every step.
- **Priority fixes:**
  - P1 `app/start.tsx:138`: start at step 2 when `nameForField(profile.display_name)` is not empty.
  - P1 `app/start.tsx:223-272`: add a back control for steps 2 and 3 that calls `setStep(step - 1)`.
  - P1 `app/start.tsx:182`: call `finish(intents)` instead of `setStep(3)` when `Recorder` is null.
  - P2 `app/start.tsx:440-443`: one "Skip" label on every step; drop the inert pill.
  - P2 `app/start.tsx:377-378`: add a tap-to-start, tap-to-stop path for screen readers.
  - P2 `app/start.tsx:312`: build the amount with the currency's own minor units.
  - P2 `app/start.tsx:170`: keep the typed name locally and retry later instead of dropping it.

### `welcome.tsx` — signed-out front door: providers, phone, email, guest

- **Good:** Platform's own provider first (`:174-179`). Chip amounts use the device currency (`:86-96`). Phone tile hidden when the build cannot send codes (`:525`). Scrolls instead of clipping on small screens (`:220-225`). Language in the header. Session-lost message is shown (`:431-433`).
- **Bad:**
  - Eight controls: language, Skip, two providers, Phone, Email, Sign in, legal. "Skip" is the guest door but reads as "skip this page".
  - On Android the second full-width button is Apple (`:178-179`, `:468-509`), above Phone and Email, which matter more there.
  - While signing in, the buttons only dim (`:442`, `:481`); no spinner.
  - The Email tile opens sign-up (`:541`); a returning email user must find the small "Sign in" link.
  - White `#FFFFFF` tiles with `theme.color.text` (`:478`/`:499`, `:715`/`:726`) will be white-on-white if dark mode returns.
- **Users will like / dislike:** Like: one tap with Google or Apple, and a way in without an account (Tricount's main hook). Dislike: too many choices for a first screen.
- **Improve / add / remove:** Rename Skip to "Try without an account". On Android put Phone second and Apple in the small row. Show a spinner in the pressed provider.
- **Priority fixes:**
  - P1 `app/welcome.tsx:266-296`: label the guest door "Try without an account".
  - P2 `app/welcome.tsx:174-179`: on Android make Phone the second button and move Apple to the tile row.
  - P2 `app/welcome.tsx:435-466`: show an `ActivityIndicator` in the pressed provider button while `busy`.
  - P2 `app/welcome.tsx:541`: send the Email tile to `/sign-in` when the device has signed in before, else keep sign-up.
  - P2 `app/welcome.tsx:478`, `:715`: use `theme.color.surface` for the tiles.

### `guest-welcome.tsx` — one page explaining the guest door before entering

- **Good:** Honest copy ("set up your account later and nothing you added is lost", `i18n/index.ts:13834`). Busy and error states on the button (`:56-67`, `:177-183`). Legal line present.
- **Bad:**
  - It is an extra page and tap between Skip and the app (`app/welcome.tsx:272`).
  - A third look: a near-black field `#050F07` (`:38`), neither scenic nor calm.
  - No `ScrollView` and no font cap (`:103-187`); a 32sp title plus art can clip on a small phone with large text.
  - Back falls back to `/sign-up` (`:47`) though the page is reached from Welcome.
- **Users will like / dislike:** Like: no form. Dislike: a second "Continue" after they already chose to skip.
- **Improve / add / remove:** REMOVE this screen: put its one sentence under the Welcome guest button and sign in as a guest on that tap. If it stays, use the Welcome photo and sheet.
- **Priority fixes:**
  - P1 `app/welcome.tsx:272`: call `continueAsGuest()` directly and drop the interstitial.
  - P2 `app/guest-welcome.tsx:103-187`: wrap the body in a `ScrollView` if the screen is kept.
  - P2 `app/guest-welcome.tsx:47`: fall back to `/welcome`.

### `sign-in.tsx` — returning user login (renders `components/AuthFlow.tsx`, `flow="login"`)

- **Good:** One shared card for both doors. A phone number typed in the field is carried to the phone screen (`components/AuthFlow.tsx:242-244`). Code auto-submits at six digits (`:268-277`). Resend countdown (`:175-189`). Language globe in the header (`:588-591`). "Already used" identities are resolved, not just refused (`:198-199`).
- **Bad:**
  - "Forgot password" and "Email me a code" call the same `sendCode` (`:423`, `:437`). Two links, one action, and neither lets the person set a new password here.
  - Submit stays grey until the password has 8 characters (`:452`) with no hint why.
  - Email keyboard on a field that also takes phone numbers (`:372`).
  - Own palette of six hex colours (`:77-82`) and own back, pill and link components (`:801-937`).
- **Users will like / dislike:** Like: a code instead of a password. Dislike: tapping "Forgot password" and getting a login code with no reset.
- **Improve / add / remove:** REMOVE "Forgot password"; keep one link "Sign in with a code instead". Show "At least 8 characters" under the field while it is short.
- **Priority fixes:**
  - P1 `components/AuthFlow.tsx:420-436`: remove the duplicate link and rename the remaining one.
  - P1 `components/AuthFlow.tsx:452`: add a one-line hint when the password is shorter than 8.
  - P2 `components/AuthFlow.tsx:77-82`: take colours from the theme.

### `sign-up.tsx` — new account (renders `components/AuthFlow.tsx`, `flow="signup"`)

- **Good:** Name asked at sign-up so nobody is called "Guest" (`components/AuthFlow.tsx:123`, `:346-357`). Guest link hidden when the person came from an invite (`:734`). Guests upgrading see that their data comes with them (`:747-750`).
- **Bad:**
  - The field says "Email or phone number" on sign-up too (`:374-375`, `i18n/index.ts:13889`), but the phone tile and the code link are login-only (`:106`, `:726`). A phone number here goes to `signUp({ phone, password })` (`lib/auth.tsx:704-705`) while phone codes belong to Firebase. **(verify this is not a dead end)**
  - Password sign-up leaves for `/verify-email` (`:259`); the code path verifies inside the card (`:238`). Two different code screens for one job, and a route jump mid-flow.
  - Three fields plus three providers plus a guest link on one card.
- **Users will like / dislike:** Like: Google / Apple in one tap. Dislike: a password to invent; Tricount and Splid need nothing.
- **Improve / add / remove:** On sign-up label the field "Email". Make email + code the default and tuck the password behind "Use a password instead". Verify inside the card for both paths.
- **Priority fixes:**
  - P1 `components/AuthFlow.tsx:374-375`: on sign-up use an email-only label, or route a phone number to `/phone`. **(verify)**
  - P2 `components/AuthFlow.tsx:259`: verify the sign-up code in the card's own code stage and retire the separate screen.

### `verify-email.tsx` — six-digit code after password sign-up

- **Good:** Auto-submits (`:98-108`). Resend countdown and a cap of three (`:35-36`, `:210-237`). Shows the address the code went to (`:194-196`). Keyboard handled on both platforms (`:133`).
- **Bad:**
  - Looks unlike the card it came from: own back row (`:144-164`), `OtpInput` boxes here and a single spaced field in `AuthFlow` (`components/AuthFlow.tsx:468-484`).
  - No "wrong address? change it"; only back.
  - With no `email` param the Resend link is drawn but can never fire (`:110`, `:215-232`).
  - A second spinner appears under the button while busy and shifts the layout (`:256`).
  - After three resends the page is a dead end with one line of text (`:233-237`).
- **Users will like / dislike:** Like: code fills from the keyboard suggestion. Dislike: stuck if the email was mistyped.
- **Improve / add / remove:** Merge into the `AuthFlow` code stage. Add "Change email". After the resend cap, offer "Use Google / phone instead".
- **Priority fixes:**
  - P1 `app/verify-email.tsx:193-197`: add a "Change email" link that goes back to the form with the address kept.
  - P2 `app/verify-email.tsx:215-232`: hide Resend when there is no email.
  - P2 `app/verify-email.tsx:256`: show the spinner inside the button.
  - P2 `app/verify-email.tsx:233-237`: add another way in after the cap.

### `phone.tsx` — phone number, then SMS code, on one screen

- **Good:** Number and code are two stages of one screen; back steps a stage (`:195-203`). Android auto-verify (`:188-190`). Specific error messages (`:146-155`). Country guessed from the device (`:93-97`). Uses theme colours.
- **Bad:**
  - Unknown country falls back to India: `'IN'` (`:96`) and `'+91'` (`:98`). The design standard says an unknown country never defaults to India.
  - Disabled button is near-white text on `brandSoft` (`:561`, `:594`): hard to read.
  - Only check is "6 or more digits" (`:455`); a wrong-length number costs an SMS round trip before the error.
  - A third hand-drawn primary button (`:540-598`) and back button (`:251-269`).
- **Users will like / dislike:** Like: the familiar WhatsApp sign-in. Dislike: a US or UAE user on an odd locale seeing +91.
- **Improve / add / remove:** With no usable device country, open the country picker instead of assuming one.
- **Priority fixes:**
  - P1 `app/phone.tsx:96-98`: replace the `IN` / `+91` fallback with "no country chosen" and ask.
  - P2 `app/phone.tsx:594`: use muted ink on the disabled button.
  - P2 `app/phone.tsx:540-598`: use the shared `Button`.

### `country.tsx` — pick the country a group settles in

- **Good:** Each row shows the local ways to pay (`:113-116`). "Not set" is first, a neutral default (`:101-107`). Rows are radios (`:143-144`).
- **Bad:**
  - Own header (`:71-83`) instead of `PlainHeader`.
  - Country names come from `packages/core/src/money/region.ts:182` in English only (`:112`), so the list is English in Hindi, Tamil and Arabic.
  - One rounded card per row (`:145-150`) instead of `ListCard` + `ListItem`; tick is a text "✓" (`:162`).
  - About 35 countries, no search.
- **Users will like / dislike:** Like: seeing "UPI" or "Venmo, Zelle" beside the country. Dislike: scrolling for their country.
- **Improve / add / remove:** Use the standard header and list. Put the device country first. Localise names with `Intl.DisplayNames`.
- **Priority fixes:**
  - P2 `app/country.tsx:71-83`: use `PlainHeader`.
  - P2 `app/country.tsx:108-120`: render with `ListCard` + `ListItem` and pin the device country to the top.
  - P2 `app/country.tsx:112`: localise the name through `Intl.DisplayNames(locale, { type: 'region' })`.

### `language.tsx` — language picker before sign-in

- **Good:** Standard `PlainHeader`, shared `LanguageChoiceList`, public route, back falls back to Welcome (`:32-36`). The cleanest screen in the slice.
- **Bad:** Four languages only (`components/LanguageChoiceList.tsx:30-35`); Splitwise has 12 and Settle Up 16 (`docs/competitors/research.md`). Picking a language does not return; the person must tap back.
- **Users will like / dislike:** Like: their own script on the first screen. Dislike: none for the five target markets today.
- **Improve / add / remove:** Go back automatically after a pick that needs no restart.
- **Priority fixes:**
  - P2 `app/language.tsx:48`: return to the previous screen after a choice when no restart is needed.

### `join.tsx` — open an invite link or QR, preview the group, join

- **Good:** Preview before joining, with member count (`:433-441`). "Is one of these you?" claim (`:480-522`). The invite is remembered across sign-up and finishes by itself (`:207-211`, `:216-231`). Separate states for bad link, declined claim, waiting for approval (`:245-341`). Specific messages for removed, left, account needed (`:192-199`).
- **Bad:**
  - Network failure shows only "Go to Waves" (`:266-279`); no Retry, so the person must reopen the link.
  - Joining needs an account; no guest path (`:568-604`). Tricount and Settle Up let people view without one.
  - After Join the button spins for up to 6 seconds with no text (`:177`).
  - Hand-drawn join button (`:528-566`) and `Card`s rather than the standard ones.
  - English literal `COMPANIES_SOON_MESSAGE` (`lib/companiesEnabled.ts:5`, used at `:291`); dead while companies are on.
- **Users will like / dislike:** Like: seeing the group and their own name before committing. Dislike: an invite that ends in a sign-up form.
- **Improve / add / remove:** Add Retry. Show "Getting the group ready" while syncing. Consider guest join under the existing guest limits.
- **Priority fixes:**
  - P1 `app/join.tsx:266-279`: add a Retry button that re-runs `previewInvite` when `failure === 'network'`.
  - P2 `app/join.tsx:177`: show a line of text under the spinner during the wait.
  - P2 `app/join.tsx:528-566`: use the shared `Button`.
  - P2 `lib/companiesEnabled.ts:5`: move the string to i18n or delete the dead branch.

### `r/[code].tsx` — a friend's referral link

- **Good:** Remembers the code and moves on; bad codes are ignored (`:19-25`).
- **Bad:** Renders nothing (`:31`), so there is a blank frame, and the person is never told the link worked.
- **Users will like / dislike:** Dislike: tapped a friend's link and landed on a plain Welcome with no sign of the reward.
- **Improve / add / remove:** Show a toast or a line on Welcome: "Invited by a friend".
- **Priority fixes:**
  - P2 `app/r/[code].tsx:23-24`: raise a toast after the code is remembered.

### `+not-found.tsx` — unknown link

- **Good:** Friendly page in the app's language with one button home (`:28-35`).
- **Bad:** No "Go back" when there is a screen to go back to.
- **Users will like / dislike:** Like: not a developer error page.
- **Improve / add / remove:** None needed.
- **Priority fixes:**
  - P2 `app/+not-found.tsx:35`: use `router.back()` when `canGoBack()`, else home.

### `paywall.tsx` — redirect to `/settings/upgrade`

- **Good:** One upgrade screen; old links keep working (`:13-18`).
- **Bad:**
  - The route is guarded by the `paywall` flag (`app/_layout.tsx:969-971`, `lib/routeAccess.ts` `isFlaggedRoute`). With the flag off or purchases unavailable, `decideAuthRedirect` answers `home` and every caller that pushes `/paywall` is thrown to Home: `app/captures/statement.tsx:773`, `app/personal/ask.tsx:263`, `app/rentals/add.tsx:75`, `app/rentals/[id].tsx:313`. Settings links straight to `/settings/upgrade` (`app/profile.tsx:317`), which is not guarded. **(verify the callers are hidden when the flag is off)**
  - A push to a screen that renders `null`, then a replace: one blank frame.
- **Users will like / dislike:** Dislike: tapping "Unlock" and landing on Home.
- **Improve / add / remove:** Point callers at `/settings/upgrade` and REMOVE this route when no store deep link uses it.
- **Priority fixes:**
  - P1 `app/paywall.tsx:13-18`: make callers push `/settings/upgrade` directly, or guard both routes the same way.

### `profile.tsx` — Settings

- **Good:** Standard `PlainHeader` and `SettingsSection`. Rows carry live state (language, lock, sync, notifications; `:180-212`, `:418`). Skeleton and a retry state (`:95-111`). Sign-out sheet names unsent work (`:587-594`). Delete account is easy to find (`:557-561`).
- **Bad:**
  - With `?space=personal`, Lock appears twice (`:252-255` and `:453-456`) and Categories twice (`:246-249` and `:470-472`).
  - The skeleton and error states have no header or back button (`:95-111`).
  - Categories sits under "Data & backup" (`:466-472`, `i18n/index.ts:10886`).
  - About 25 rows in one scroll, with no search. "What $ means" (`:410-413`) and the watch row (`:433-436`) are shown to everyone.
  - An ad banner sits between Account and Preferences (`:368-372`).
  - Contact us fails silently when there is no mail app (`:521`).
- **Users will like / dislike:** Like: every row says its current state. Dislike: a long admin-console list for a "dead simple" app.
- **Improve / add / remove:** REMOVE the duplicate rows. Move Categories to Preferences. Show "What $ means" only when the person's currencies include more than one dollar. Show the watch row only when a watch is paired.
- **Priority fixes:**
  - P1 `app/profile.tsx:246-255`: drop Lock and Categories from the personal section, or hide the later copies when `personal`.
  - P1 `app/profile.tsx:95-111`: render `PlainHeader` above the skeleton and the error state.
  - P2 `app/profile.tsx:470-472`: move Categories to Preferences.
  - P2 `app/profile.tsx:410-413`, `:433-436`: hide the two niche rows when they do not apply.
  - P2 `app/profile.tsx:521`: on failure copy the address and show a toast.

### `needs.tsx` — full list behind Home's "Needs you" and the Collect / Pay tiles

- **Good:** 57 lines; reuses `NeedsYouCard` and `PlainHeader`. Title follows the filter (`:32-38`). Inline actions come with the card.
- **Bad:** Not wrapped in `Screen` like its siblings (`:30`). Not registered in the root stack (see `_layout`). A calm sub-screen opened from the scenic hero, which is correct by the standard but a visible change of look.
- **Users will like / dislike:** Like: one list of who to pay and who to remind. Splitwise has no equal single list.
- **Improve / add / remove:** Wrap in `Screen edges={[]}`.
- **Priority fixes:**
  - P2 `app/needs.tsx:30`: use `Screen` for the same background and insets as other sub-screens.

### `actions.tsx` — "All actions": searchable grid of every feature

- **Good:** One catalogue in `lib/allActions.ts`. Search plus space chips. Tiles have labels and are about 76dp wide at 360dp (`:102`). Sections use `SectionHeader`.
- **Bad:**
  - Chips are hand-drawn capsules in a horizontal scroller (`:148-177`); the standard asks for `SegmentedPills` and no scrolling chip rows.
  - No-match state is a bare line of text (`:179-183`); no clear button in the search field (`:138-146`).
  - Tile labels are a hand-set 11.5sp (`:274`) over the `micro` variant, not a type token.
  - It is the first tile on Home (`components/home/HomeQuickActions.tsx:94-99`): a sitemap as the lead action.
- **Users will like / dislike:** Like: power users find everything. Dislike: a first-time user sees dozens of tiles, the opposite of "dead simple".
- **Improve / add / remove:** Keep the page, but move its Home tile to the end of the row. Use the standard empty card with "Clear search".
- **Priority fixes:**
  - P2 `app/actions.tsx:148-177`: use `SegmentedPills`, or shorten labels so five chips fit 360dp.
  - P2 `app/actions.tsx:179-183`: use `EmptyCard` with a clear action.
  - P2 `app/actions.tsx:274`: drop the override and use the `micro` variant as it is.

### `activity.tsx` — cross-group feed (bell on Home), or one group's feed

- **Good:** Skeleton, sync-error with Retry, filter-empty with Clear, and a true empty with the right next step (`:726-786`). Day headings, `FlashList`, memoised rows (`:250`, `:835`). Date filter shown as a chip with a clear (`:680-717`). Marks seen on focus (`:403-408`). Rows are `ListItem` with full labels (`:277`).
- **Bad:**
  - A row flagged "unavailable" (group gone) is still tappable (`:278`, `:216-217`); the standard says rows get `onPress` only when they go somewhere.
  - Own fixed photo band and round buttons (`:546-660`) with hex colours (`:545`, `:604`, `:655`); the standard lists a fixed photo band under "Not".
  - `onViewableItemsChanged` runs `listData.findIndex` for each visible item on every scroll tick (`:848-857`).
  - Only a date filter; no "only mine" or by person.
  - Native ads sit inside the feed plus a footer banner (`:838-846`, `:882-890`).
  - `router.back()` with no fallback (`:603`).
- **Users will like / dislike:** Like: clear "who did what, when", same as Splitwise's Activity. Dislike: ads between their friends' expenses.
- **Improve / add / remove:** Drop `onPress` on unavailable rows. Use `CollapsingHero` or `ScenicHeader`. Compute the ad index once.
- **Priority fixes:**
  - P1 `app/activity.tsx:278`: pass no `onPress` when `view.unavailable`.
  - P2 `app/activity.tsx:546-660`: replace the hand-drawn band with the standard header.
  - P2 `app/activity.tsx:848-857`: memoise the first ad index outside the callback.
  - P2 `app/activity.tsx:603`: use `useGoBack('/')`.

### `timeline.tsx` — every expense by day or on a map

- **Good:** Opens focused on the expense it came from (`:26-27`, `:50`). List and map share filters. Works offline.
- **Bad:** Own header row (`:31-48`) instead of `PlainHeader`. `router.back()` with no fallback (`:38`). Reachable only from an expense detail (`app/group/[id]/expense/[expenseId].tsx:756`, `:1167`); not in All actions.
- **Users will like / dislike:** Like: "where did we spend" on a map; `docs/competitors/research.md` lists it for no competitor. Dislike: they will never find it.
- **Improve / add / remove:** Use `PlainHeader`. Add a Timeline tile to `lib/allActions.ts`.
- **Priority fixes:**
  - P2 `app/timeline.tsx:31-48`: use `PlainHeader`.
  - P2 `lib/allActions.ts:135`: add a Timeline tile beside Groups.

### `companies.tsx` — list of companies when the person has more than one

- **Good:** Standard `ScenicHeader`, `ListCard`, `ListItem`, `EmptyCard`. Marks the current company; switching shows a toast (`:67-74`).
- **Bad:**
  - Empty state shows two create buttons: header (`:103-120`) and empty card (`:129-132`). The standard says the empty-state button is the only one.
  - No loading state: while groups load, the list is empty and the empty card flashes (`:84-85`, `:124`).
  - Subtitle prints zero counts, e.g. "0 employees · 0 managers · 1 owner" (`:62-66`).
  - Header button is a hand-drawn `Pressable` (`:103-120`).
  - Overlaps the space switcher sheet, which already lists companies; this screen is reached only from `lib/spaces.ts:41`.
- **Users will like / dislike:** Like: logos and head counts. Dislike: a second place to switch company.
- **Improve / add / remove:** Hide the header button when empty. Skip zero counts. Consider REMOVING the screen in favour of `TopSwitcherSheet`.
- **Priority fixes:**
  - P1 `app/companies.tsx:103-120`: hide the header create button when `companies.length === 0`.
  - P2 `app/companies.tsx:124`: show a skeleton while `useGroups().isLoading`.
  - P2 `app/companies.tsx:62-66`: leave out roles with a zero count.

### `groups.tsx` — "All groups" (See all from Home)

- **Good:** Search, Family section, archived link, pull to refresh, skeleton and empty card (`:164-171`). Suggests archiving a quiet group (`:308-320`). Rows reuse Home's `GroupSpaceRow`.
- **Bad:**
  - Counts use a hard-coded `'INR'` fallback (`:97-98`); Home uses `fallbackCurrency()` (`app/(tabs)/index.tsx:476-481`). A group with no currency is counted differently on the two screens, and as rupees for everyone.
  - Back icon is `arrow-back` (`:201`): not mirrored in Arabic and not the chevron every other screen uses (`app/activity.tsx:604`).
  - Archive in the suggestion card is one tap, no confirm, no undo toast (`:140-141`, `:313`).
  - The screen repeats Home: same balance card and quick actions (`:240-266`). Join appears twice, as the header QR (`:226-228`) and as a tile (`:263`). Four header buttons.
  - Friends and Join tiles share one icon (`components/home/HomeQuickActions.tsx:91`, `:111`).
  - Section label is letter-spaced micro text (`:421-429`), not `SectionHeader`; no-match is bare text (`:327`); each row is wrapped in its own card view (`:376-390`).
- **Users will like / dislike:** Like: search and an archive hint. Dislike: tapping "See all" and seeing Home again before the list.
- **Improve / add / remove:** REMOVE the balance card and quick actions here: header, search, list. Keep one Join (the header QR). Add Undo to archive.
- **Priority fixes:**
  - P1 `app/groups.tsx:97-98`: use `fallbackCurrency()` (or `headlineGroupCounts`) instead of `'INR'`.
  - P1 `app/groups.tsx:201`: use `directionalIcon('chevron-back')`.
  - P1 `app/groups.tsx:313`: show a toast with Undo after archiving.
  - P2 `app/groups.tsx:237-270`: remove the hero card and quick actions from this screen.
  - P2 `app/groups.tsx:421-429`, `:327`: use `SectionHeader` and `EmptyCard`.

---

## Top 10 across this slice

1. **P0** Signed-out "Network activity" row bounces to Welcome: `lib/routeAccess.ts:45` vs `app/_layout.tsx:1112`, `app/settings/privacy.tsx:309`.
2. **P1** Home buries the groups under Spending, My money and Needs you: `components/home/HomeSpaces.tsx:249-350`.
3. **P1** First run has no back, asks the name twice, and can show a voice step with no control: `app/start.tsx:138`, `:223-272`, `:375-404`.
4. **P1** All groups counts assume INR: `app/groups.tsx:97-98`. Phone sign-in falls back to India: `app/phone.tsx:96-98`.
5. **P1** "Forgot password" and "Email me a code" are the same action, and the submit button greys out with no reason: `components/AuthFlow.tsx:423`, `:437`, `:452`.
6. **P1** Guest door costs an extra page and is labelled "Skip": `app/welcome.tsx:266-296`, `app/guest-welcome.tsx`.
7. **P1** Settings shows Lock and Categories twice in the Personal space, and its loading / error states have no back: `app/profile.tsx:246-255`, `:453-456`, `:470-472`, `:95-111`.
8. **P1** Daily tip modal on Home, on top of eight other queued prompts: `app/(tabs)/index.tsx:865`, `components/home/TipSheet.tsx:84`.
9. **P1** Invite link with a network error has no Retry: `app/join.tsx:266-279`.
10. **P1** `/paywall` callers land on Home when the paywall flag is off; first run may leave Create group with no back target (both need a device check): `app/paywall.tsx:13-18`, `app/start.tsx:162`.

## Cross-screen patterns

- **Five hand-drawn primary buttons and six hand-drawn back buttons in the entry flow.** `welcome.tsx:736-744` and `:755-782`, `AuthFlow.tsx:801-903`, `phone.tsx:251-269` and `:540-598`, `guest-welcome.tsx:86-100` and `:155-185`, `verify-email.tsx:145-163`, `join.tsx:528-566`. One `AuthButton` and one `AuthBack` would remove about 300 lines and the drift between them.
- **Four different looks before Home.** Photo and white sheet (Welcome, AuthFlow), dark field (guest-welcome), wave art on the page colour (phone), plain page (verify-email). Pick the Welcome look for all.
- **Three code-entry screens.** `AuthFlow` code stage (single field), `verify-email.tsx` (`OtpInput`), `phone.tsx` (`OtpInput` in a card), each with its own resend rules (`AuthFlow.tsx:73`, `verify-email.tsx:35-36`, `phone.tsx:51-54`).
- **Own headers on sub-screens** against the "no screen draws its own header" rule: `country.tsx:71-83`, `timeline.tsx:31-48`, `activity.tsx:546-660`, `groups.tsx:199-235`.
- **`router.back()` with no fallback**, so a deep link or notification into the screen leaves a dead back: `country.tsx:72`, `timeline.tsx:38`, `activity.tsx:603`, `groups.tsx:201`, and the shared `components/standard/HeaderBar.tsx:67`. `useGoBack(fallback)` already exists in `lib/navigation.ts:146`.
- **India-first leftovers.** `groups.tsx:98` (`'INR'`), `phone.tsx:96-98` (`IN`, `+91`), the `98765 43210` phone hint in English (`i18n/index.ts:13780`, shown by `components/PhoneLinkPrompt.tsx:340`), and `SUPPORT_EMAIL` on a `.co.in` domain (`profile.tsx:79`).
- **Hex literals in screens** against "theme tokens only": `welcome.tsx:349`, `:459`, `:478`, `:715`; `AuthFlow.tsx:77-82`, `:619-628`; `guest-welcome.tsx:38`; `phone.tsx:384`, `:410`, `:438`; `activity.tsx:545`, `:604`, `:655`; `start.tsx:94-97`.
- **Bare-text empty results** where the standard asks for `EmptyCard`: `actions.tsx:179-183`, `groups.tsx:327`.
- **The same thing offered twice on one screen.** Join on All groups (`groups.tsx:226-228`, `:263`), create on Companies (`companies.tsx:103-120`, `:129-132`), Lock and Categories in Settings, two code links on login, Language / Background / Theme in Home's ⋮ and in Settings.
- **Pop-ups.** Nine prompts share the one-per-launch queue (`lib/promptQueue.tsx`); the daily tip and campaign pop-ups (both priority 60) mean most days start with a modal. Calm rule 7 prefers a nudge row.
- **Ads near money.** Native ads in the group list (`groups.tsx:365-372`), in the activity feed (`activity.tsx:882-890`), a banner in Settings (`profile.tsx:368-372`) and a rewarded-ad tile in Home's main action row (`HomeQuickActions.tsx:138-150`). None is inside an add or settle flow, but all sit next to balances; worth an owner decision on which stay.
- **No "server refused" wording found** in this slice; errors go through `friendlyError` with screen-specific fallbacks.

## Status (1 Dec 2026, re-checked)

19 of 24 P1s fixed, 1 owner decision, 4 still open.

- apps/mobile/src/app/start.tsx:174 (and app/_layout.tsx:838): first run still replaces Create group with no Home under it, so back has no target
- apps/mobile/src/components/home/CollectPayTiles.tsx:64: Collect still green arrow-up, Pay red arrow-down (opposite of the standard)
- apps/mobile/src/app/paywall.tsx:17: callers (voice.tsx:3132, captures/statement.tsx) still push /paywall, which is unreachable when the paywall flag is off
- apps/mobile/src/app/profile.tsx:95: skeleton and load-error states still render without PlainHeader, so no back control
