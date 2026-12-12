# Design standard

One design for every screen. The Spending screen is the reference. Every new or
touched screen uses these components (`apps/mobile/src/components/standard`, exported from its `index.ts`);
do not draw your own header, card, pill or row.

## Principles

Waves should read like a mature finance app, not a generated dashboard.

- Usability before decoration. Every element earns its space; if it can be removed or merged, it goes.
- Compact and calm: tight rows, clear alignment, hairline dividers, one accent colour. Calm is not empty: keep the information people need.
- Two looks, by screen. The personal social screens (Home, Friends, group screens of trips and friends, person pages, plus the scene picker) keep the scenic look: time-of-day photo heroes, the glass balance card, soft shadows, pills. They opt in with `withScenic` / `withScenicGroup` (`components/ScenicScope.tsx`), which serves the old tokens through `ScenicTheme`. Company screens, the Personal money tab, settings and the web use the calm system below. So do Family, Couple, Home and Share-it groups: a household wears the calm Personal look (owner decision 2026-11-30, "Personal and family should be the same"): Personal's own tab header bar (`TabHeaderBar` via `HouseholdTabHeader`), Personal's own Home (`PersonalToday` fed a `PeriodScope`) and the same cards, sections and spacing. `withScenicGroup` serves no scenic theme to a household, and no household screen draws `GroupHero`/`GroupSlimBar`.
- In the calm system: no gradients, no soft shadows on cards, no capsule-shaped buttons, no decorative illustrations or photo headers. Shadows only on things that float (menus, sheets, toasts).
- Not everything is a white card. Use the page itself, typography, spacing and dividers; a card groups rows that belong together.
- Familiar patterns (back chevron, segmented control, list rows, ⋮ menu) so a first-time user needs no instructions.
- ⋮ menu order: people (invite, members) · views of the money (spending, recurring, plan) · voice · data in/out (import, export) · settings · destructive (red) last. Set `section` on every item so `OverflowMenu` draws a divider between groups.
- Personal ⋮ menu is data in `lib/personalMenu.ts` in four divider groups (own, plan, tools, settings); `test/personalMenu.test.ts` fails if a row is dropped. Add rows freely, never remove one.
- Setup is offered, never forced: no wizard opens on its own; the empty first-run screen has a Set up button, and it shows only after the first sync (`hasSynced`).
- Splash leaves when the app is ready (Home tables hydrated; heavy tables load after), with a 2 s cap (`MAX_WAIT_MS`). Never hold it for deferred data.
- Mobile first, down to small Androids (360dp wide): no fixed photo bands, nothing that only fits a large phone.
- Identity comes from the electric indigo accent, the money colours, tabular figures and consistent rhythm, not from effects.

Before building or changing a screen, answer: what must the user understand at a glance; what is the one main action; what can be removed or merged; can it take fewer taps; would a first-time user get it unaided?

## Components

| Component               | Use it for                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| ----------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ScenicHeader`          | The top of a sub-screen: a compact bar on the page colour with a back chevron, the 20sp title set against it, one optional action at the far end, an optional subtitle and an optional row of controls under it. No photo. (Historical name.)                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `PlainHeader`           | A header for a screen that opens straight onto cards: `title`, optional `subtitle` / `subtitleIcon`, `onBack`, `hideBack` (tab roots), and `trailing` for the one control at the far end (the Add + on sub-screens). Renders the same `HeaderBar` as `ScenicHeader`.                                                                                                                                                                                                                                                                                                                                                                                                  |
| `EmptyCard`             | An empty card on a home or tab root: tinted icon, one title, one muted `helper` line, optional `action` `{ label, onPress }`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `ScenicBody`            | The content under the header: 16dp side gutters, 16dp between sections.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `SegmentedPills`        | Choose one of a few (Group / Just me, group tabs, employee screen): equal-width segments on ONE track, the selected one a surface pill with brand text. Fit rules: drop icons, then shrink labels to 0.85, then wrap (`segmentFit.ts`). Never a second frame around it.                                                                                                                                                                                                                                                                                                                                                                                               |
| `PillButton`            | A small outlined 8pt-corner button that opens a picker (month, currency).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `SectionHeader`         | A 17sp bold section title. Optional `action` ("See all ›") or `trailing`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `StandardCard`          | Rows that belong together: flat surface, 12pt corners, hairline border, no shadow, 14dp padding.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `StatCard`              | The screen's headline number, set on the page (no card): muted caption label, 30sp amount with grey minor units, change as plain text ("↑ 12%"), optional sparkline.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `ListCard` + `ListItem` | Every list of items (the Home dashboard list): rows in one white 12pt-radius card, hairline dividers, no per-row borders or shadows. Row = 44dp avatar or icon tile, 16sp semibold title, 13sp muted sub-line, then ONE of: amount with a small caption, a `ListPill`, a control (⋮), or a chevron. Row padding 8dp, gap 12dp. In a FlashList pass `position` instead of wrapping in `ListCard`.                                                                                                                                                                                                                                                                      |
| `SummaryCard`           | The one month/period summary card (Transactions, Recurring, Budgets, Loans): the standard hero look (white surface card, divider between headline and figures), a title (tappable month with a caret when it picks one), Money in (green down-arrow disc), Money out (red up-arrow disc) and a third figure in a green/red pill. Every figure is optional; optional `headline` (big amount under the title, Loans) and `progress` (bar under the figures, Budgets). Never draw another. Optional `subtitle`, `headlineLabel` and `onHeadlinePress` (a standard chevron beside the headline; the headline row opens the list it sums) serve the company Payments hero. |
| `ListItem` props        | `accessibilityLabel`, `accessibilityRole`, `accessibilityState` and `testID` pass through; give a row that goes somewhere a label that names the destination.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `ListRow`               | A line in a list: optional leading glyph, regular-weight title, muted subtitle, semibold amount on the right, optional % or chevron. Separate rows with `divider`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |

## Tokens

- Spacing: `theme.spacing` (4px scale); gutters 16, sections 16, rows 12.
- Radius: 8 for controls and chips, 10 for buttons, 12 for cards, 16 for sheets. `pill` only for circles (avatars, round icon buttons).
- Type: screen titles 20sp/700, section titles 17sp/700, body 15sp regular, amounts semibold and tabular, hints `caption`/`micro` muted.
- Colour: theme tokens only. Canvas is a near-neutral grey, surfaces white, one electric indigo accent (`brand`) for actions and links; the money colours mean money only.
- Shadow: none on cards and buttons; `shadow.lifted` only for floating layers.
- Money: never convert between currencies and never re-divide an expense; use the `@waves/core` helpers.

## Use this, not that

| Need                                                                | Use                                                                                                                                                                                                                                                                 | Not                                                                 |
| ------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| Sub-screen top                                                      | `ScenicHeader` / `PlainHeader` (one `HeaderBar`)                                                                                                                                                                                                                    | own back button + title row                                         |
| Scenic screen with a scrolling body (Home, Friends, groups, people) | `CollapsingHero`: overlay with a constant hero height that slides (`translateY`, UI thread) to a slim bar as the list scrolls; sticky tabs/search ride the same shift; a scroll that ends part-way snaps to full or slim at 50% (no animation under reduced motion) | a fixed photo band, a second sticky header                          |
| Choose one of 2-4 (Day/Week/Month, People/Attendance)               | `SegmentedPills` (equal-width, one track, selected = surface pill with brand text); `SegmentedTabs` only for counts or scrolling tabs                                                                                                                               | hand-drawn chips or underline tabs                                  |
| A list of items                                                     | `ListCard` + `ListItem` (`position` in FlashList)                                                                                                                                                                                                                   | a `Card` per row, per-row borders                                   |
| List rows that appear or leave                                      | `ListPresence` (fade in 200ms, out 180ms, rows glide 220ms); not in virtualised lists                                                                                                                                                                               | LayoutAnimation or a hand-rolled fade                               |
| A figure that changes (total after save, settle, period switch)     | `ValueTick` around the figure's Text, keyed by the formatted string                                                                                                                                                                                                 | a blink, a custom counter animation                                 |
| Card / section title                                                | `StandardCard` / `SectionHeader` (17sp bold, sentence case, no uppercase labels)                                                                                                                                                                                    | a View with radius + padding, `textTransform: 'uppercase'` captions |
| ⋮ menu                                                              | `OverflowMenu` with `section` on each item; row-level menus pass `anchor` from `useOverflowAnchor` / `useRowAnchors`                                                                                                                                                | a bottom `Sheet` of rows                                            |
| Switch place (Personal / company)                                   | `TopSwitcherSheet`; rows are compact `TopSwitcherRow` (round icon, name, Active badge, count, gear)                                                                                                                                                                 | another switcher sheet, tall rows                                   |
| All actions page                                                    | one coloured tile per action (`ActionColor` in `lib/allActions.ts`, theme tints), grouped; the catalogue lives in the lib                                                                                                                                           | per-screen shortcut grids                                           |
| Empty list                                                          | `EmptyCard` / `EmptyStateCta`: icon, one title, one muted line, full-width button                                                                                                                                                                                   | a bare "No items" text                                              |
| Pick a currency                                                     | `CurrencySheet` (`components/expense/CurrencySheet.tsx`): search, pinned and recent cards, then every offered currency                                                                                                                                              | a per-screen currency list                                          |
| A write nobody awaits (fire and forget)                             | `useAttempt(context)` (`lib/useAttempt.ts`): a failure shows a toast, never looks like a save                                                                                                                                                                       | `void promise` or an empty `.catch`                                 |
| Month / period summary                                              | `SummaryCard`                                                                                                                                                                                                                                                       | another gradient card                                               |
| Colours, radii, spacing                                             | `theme.color`, `theme.radius`, `theme.spacing`, `iconSize`; tints from `theme.tint`                                                                                                                                                                                 | hex literals, raw `borderRadius: 14`, magic gaps                    |

## Search and filter row

- Search is one pill plus a square filter button (count badge when filters are on) in a single row; tight gap to the first list header. No second search or filter control.

## Editor sheets

- One `EditorSheet` family for detail editors (rental Phone, Address, Notes, Occupants, Maintenance, More details): soft brand icon tile + bold title + one-line subtitle in the header; filled rounded fields with a leading icon and a clear button; soft "Add another" pill; footer of equal-width Save and outlined Cancel.
- Labels sit above framed fields (Amount shows the user's currency symbol); choices are equal cards.

## Option cards and status pills

- Option card (setup wizard, pickers): brand border, soft brand fill and a check badge when selected. Picking only marks; Continue moves on, Skip sits above it.
- Status pills (Estimates & Bills and similar): Unpaid amber, Sent blue, Paid green, Accepted violet, Part paid neutral (with the balance). Always words, never colour alone.

## Accessibility

- Text and icons meet 4.5:1 on the surface they sit on, in light and dark, for every `theme.color` text token and every `theme.tint` ink/bg pair; `apps/mobile/test/a11yGuard.test.ts` checks the tokens. Do not pick a lighter grey for "quiet": use `textMuted`; `textFaint` is for placeholders and disabled only.
- Meaning is never colour alone: a red amount also has a sign or label; a status also has words or an icon.
- What you owe is calm amber (`owe` / `oweText` / `oweSoft`, `gradient.owe`; `MoneyText` balance mode, `Text tone="owe"`), never red. Red (`negative*`) is only for errors, failed sync, overdue and delete. A stake under an expense row is plain secondary text ("Borrowed" / "Lent"), no tinted pill. `oweColour.test.ts` checks contrast.
- Icon-only buttons have an `accessibilityLabel`; tap targets are at least 40dp (use `hitSlop` when the glyph is smaller). Layout uses logical start/end so RTL mirrors; check light, dark and 360dp.

## Forms and cards (Create group is the reference)

- Group label (Group name, Add friends, Group type, More options): `SectionLabel` only: a muted 18dp glyph, title 15sp/700 in full ink, 8dp gap. No disc.
- Sub-captions inside a group ("Suggested", "See all") are 13sp/600: muted, or `brand` for a link. Field text is 16sp; placeholders `textFaint`.
- Option rows (`DetailRow`) in a form card are always `tint={{ bg: brandSoft, ink: brand }}` and `dense`: the same 28dp disc, bold title, value on the right. No row without a disc.
- Cards: `FormCard` 12dp radius, 14dp padding, `spacing.sm` (8dp) between cards. Selected tile/chip: `brandSoft` fill with a `brand` outline.
- When you add a section to a form, use these; do not size a label or an icon by hand.

## Rules

- Compact, always. The header sits directly under the status bar: apply the safe-area top inset once (a screen inside `SafeAreaView edges={['top']}` must not also pad `insets.top` in its header). No empty band above the title. Title 20–24sp with a one-line 13sp subtitle; segmented controls, chips and month switchers about 32–36dp tall; cards 12dp padding; rows about 52dp. Chip rows fit a 360dp-wide screen without scrolling (shorter labels or icon-only extras before a scroll). Aim for the most content above the fold: when matching a mockup, match its layout and look but make it denser, never taller. Check on a phone screenshot (`adb exec-out screencap -p`) before calling a screen done.
- Lists: every list of items uses `ListCard` + `ListItem` (the Home dashboard list). No per-row cards/borders, no custom row paddings; extend the component, not the screen.
- Cards: every card is `StandardCard` (summary/hero cards use the same shell; only content differs). No per-screen radius, padding or shadow on a View acting as a card. Section titles above cards are `SectionHeader`.
- Headers: tab roots use the tab header; sub-screens use one back header (`ScenicHeader`/`PlainHeader`) directly under the status bar with a single top inset. No screen draws its own header. `PlainHeader`, `ScenicHeader` and `PlanningHeader` all render `HeaderBar`: round 40dp back button, 21sp/800 title, one-line 13sp subtitle, up to two round actions at the right, one top inset; change the header there, not on a screen.
- Pushed screens fold their title, one way: a screen whose body scrolls takes `const [collapseRef, collapse] = useCollapsingTitle()`, passes `collapse` to `PlainHeader`, puts `<LargeTitle collapse={collapse} … />` first in the body (a FlashList's `ListHeaderComponent`) and gives the body `ref={collapseRef}`. At rest the title sits large (28sp/800, the subtitle under it) with only back and actions in the bar; as the body scrolls it goes under the bar and the 17sp title fades into the bar, with the same progress, the same 45%/55% sequential fade and the same reduced-motion switch as `CollapsingHero` (`collapseMath.ts`). The bar applies the status-bar inset, so its `Screen` takes `edges={[]}` (or `['bottom']`). A loading or empty branch with nothing to scroll keeps the plain bar title. `apps/mobile/test/collapsingHeaderAudit.test.ts` enforces both, with its exceptions listed and reasoned.
- `apps/mobile/test/uiStandardGuard.test.ts` enforces the list, card and header rules above plus no uppercase captions, and that no file draws a ⋮ without `OverflowMenu`; `overflowAnchorGuard.test.ts` makes row-level ⋮ menus pass an `anchor`; its LEGACY lists are files still to migrate, and only ever shrink.
- An action is drawn only when it does something. Pass `undefined` for `SectionHeader.action` when there is nothing to open; no inert "See all", no empty chevron.
- Rows get `onPress` only when they go somewhere.
- Dark mode comes from the theme.
- New or changed screens use these components. If one is missing a variant, extend the component, not the screen.
- People always render through PersonAvatar (photo, else initials). The bare `Avatar` from `@waves/ui` is for non-people (a group mark); `apps/mobile/test/personAvatarGuard.test.ts` enforces it.
- All action buttons use the brand indigo; no black buttons.
- Every ⋮ (more) button opens `OverflowMenu`, the pop-up card anchored at the top corner, as on Home, the group screen and an expense. Never a bottom `Sheet` for a ⋮ menu. A bottom sheet is for a picker or form (switch company, add someone).
- Company mode: owner/manager inside a company get the company bar (Home (company overview) · Team · Payments · Vendors · More (Vendors is its own tab, not a More row); the bar is full at five, so Clients, Follow-ups and Complaints live in More, which is the All actions look (search box, `SectionHeader` per group, 4-across tinted `ActionTileButton`s) in four groups: Money in, Money out, Team, Books; leave the company via the space switcher) with an add FAB, no mic; Team opens one screen with the company header (SpacePill) and a white People | Attendance | Tasks segment under it (remembers the last per company; red dot on Tasks while a task is blocked); People lists employees by name, with a sort pop-up of two switches (Sort by name, Show admins) and Not employed in the header menu, and the old people / attendance / work routes open Team on that segment (none of the three views draws its own header); Pending is a card at the top of Overview ("View all" opens company-pending) and Home carries the pending-count badge; employees keep the shared bar.
- Bottom-bar tab roots (Personal and Company) use the one tab header (Personal: `PersonalTabHeader`, see Calm screens rule 9; company: `DashHeader` with `tab`, i.e. the Team header: SpacePill, round gear / ⋯ / action buttons, no subtitle); never a back button. Sub-screens use the back header (`ScenicHeader`).
- Customizable layouts: a screen of cards (the company Overview) may let people reorder and hide cards, never restyle them. Entry is the ⋮ OverflowMenu › "Edit layout", or a long press on the cards. Edit mode is one list: a − to hide, a ≡ handle to drag, a Hidden cards list with + to bring back, Reset to default and Done; the first card is locked (shown with a lock). Haptics only on pick-up and drop; every row has move up / move down / hide accessibility actions. The layout is a pure model (`lib/overviewLayout.ts`: per-role default merged with the saved one), saved per account and company on the phone and mirrored to `profiles.ui_prefs`.
- Spaces: Personal and each company are separate spaces, switched from the pill at the top left ("Personal" / the company name, with a chevron) which opens one "Switch space" sheet (`SpacePill` in `components/SpaceSwitcher.tsx`). Personal Home lists every group type except company; a company never shows groups. The last explicit switch (sheet, create, accept invite) is remembered per account and the app opens there; a company that is gone or left falls back to Personal. The Company tab opens the last company. Users with no company see a plain "Personal" label, no chevron.
- Top switcher: switching place (Personal or a company) uses ONE sheet, `TopSwitcherSheet` in `components/standard`, which drops down from the header (rounded bottom corners, grab handle at the foot, page dimmed; tap outside, drag up or back closes). Rows are `TopSwitcherRow` (round icon, name, "Active" badge on the current one, red count badge for what is pending, gear to that place's settings) built from `lib/topSwitcher` (`switcherRows`), with a `TopSwitcherAdd` row last. It opens from the company name in the company header (`SpacePill`) and from the Home hero label (chevron); both go through `SpaceSwitchSheet`. Never draw another switcher sheet.

## Home period switch

Personal Home is a Day | Week | Month | Year switch (`SegmentedPills`) with "‹ label ▾ ›" under it: the arrows step one period, the label opens a picker sheet (calendar for a day, calendar that picks a week, 12-month grid with year arrows, year list). Future periods are disabled and "This day/week/month/year" jumps back. Every number follows the period (`lib/period.ts` ranges and labels, `lib/personalPeriod.ts` figures); the budget bar, income and saved show only when they exist.

## Add controls

One add control per screen in the Personal space; never two that open the same form.

- Tab roots (Home, Transactions): the tab-bar FAB. No + in the header.
- Sub-screens with a back header (Loans, Recurring, Budgets, Upcoming): one + in the header (`PlainHeader` `trailing`). No FAB.
- Empty list: the button in the empty state (`EmptyStateCta`) is the only add control; hide the header +. Label is verb + noun ("Add loan").
- Empty state on a company screen: icon, one title, one muted line, then the add button `fullWidth` (never a centred shrink-wrapped chip, never a capsule). Company screens use theme colours only: no hex literals; accents come from `companyInk(theme)` (`components/company/ink.ts`). `companyUiGuard.test.ts` enforces both.
- Empty because of filters: "Clear filters" in the empty state; the screen's normal add control stays.

## Never say

Words that read as advice, a promise or a legal claim. They are banned in copy, notifications, store text and the Ask prompt, for every feature including Ask.

- Never: "You should invest / buy / sell / switch", "best fund", "recommended", "safe", "guaranteed", "risk-free", "expected return", projected growth, "you will save tax", "tax-free", "your deposit is protected", "legally compliant", "advice" or "adviser", "bank-grade", "official receipt".
- Say instead: "You put in", "Value you entered", "Estimate only", "Check local rules".

## Global-first

- Stored enums are neutral (`instant_transfer`, not `upi`); local words are display hints chosen by region. Old values are read as aliases and never migrated.
- Language, region and currency are independent settings. An unknown country gets a neutral default, never India.
- Currency lives on each record, as an ISO 4217 code with minor-unit amounts.
- Format money, dates and numbers through Intl / CLDR, never by hand.
- Week start and fiscal year follow the region (`weekStartForRegion`).
- Never infer religion or family shape.

## Calm screens (Before → After)

Personal Today, Budgets and Rentals follow ten rules. Shared pieces live in
`apps/mobile/src/components/calm/` (week strip, Needs-you card, done line, nudge
row, summary line, header): reuse them rather than drawing new ones.

1. One verb per screen: name the single thing the person came to do and make it the only filled button.
2. Group what needs action into ONE card ("Needs you"), never scatter it across the list.
3. Status is position, not a badge: needs action on top, done collapses to one quiet line, later sits below.
4. Done is one line: a tick and a sentence ("Netflix paid yesterday"), not N green rows.
5. Inline actions beat drill-in: put Mark paid / Remind / Settle on the row; open a detail screen only for editing.
6. One accent colour (brand blue): red and amber only for real money states (over budget, overdue amount), never as chrome.
7. Replace banners and alerts with a quiet nudge row: one plain sentence plus one text action, no yellow bars.
8. Lead with a one-line summary (a number plus a verdict: "on track") instead of a hero card or gradient.
9. The header says where you are, not the date: on every Personal tab root it is the `PersonalTabHeader` (`components/personal/PersonalTabHeader.tsx`): the "Personal ⌄" `SpacePill` on the left, then a bell, the voice mic and a ⋮ with the full grouped Personal menu (`lib/personalMenu.ts`: Vehicles & licence, Rentals, Investments | Budgets, Loans, Calendar, Big bills | Import a statement, Categories, Dates/reminders | Settings); the other tabs add their title under it. No date line, no FAB, no subtitle, no tab strip unless there are real siblings. Home's date lives in its period control.
10. Whitespace and hairlines, not boxes: 16dp gutters, flat white 12dp cards on the grey canvas, collapse everything past the top 3 rows into "Show N more".

## Known drift

Found by the 2026-12-01 sweep and cleaned up in part; the guard tests do not catch these yet. Fix when the screen is next touched, and delete the line.

- Hand-rolled back headers left on purpose (custom content, not a plain bar): `app/captures/messages.tsx` (back button scrolls with an illustrated intro), `app/verify-email.tsx` (back only, the big title sits in the body), `app/activity.tsx`, `app/groups.tsx` and `app/friends/person/[key].tsx` (scenic heroes with their own circle buttons).
- ⋮ drawn without `OverflowMenu` in the file: `components/GroupHero.tsx`, `components/TripRates.tsx`, `components/company/work/AttendanceToolbar.tsx`, `components/company/work/WorkSummaryControls.tsx`, `components/company/work/WorkTaskSections.tsx`. The parent owns the menu state, items and anchor, so moving them is a refactor, not a swap (allow-listed in the guard).
- Raw hex colours left: `app/group/[id]/index.tsx` (dark ink on the fixed unread green), `app/activity.tsx` (fixed navy ink on a fixed white circle over the photo), `app/welcome.tsx` (Apple and Google marks, a fixed white sign-in button), `app/settings/backup.tsx` and `app/settings/storage.tsx` (light-only track and border tints), tint tables in `components/Onboarding.tsx`, `app/phone.tsx`, `app/captures/paste.tsx` and `components/UpdateBar.tsx` (gradients and brand art). White that must stay white in both themes is `theme.color.fixedWhite`; `onBrand` is navy in dark mode.
- Raw numeric padding and margin instead of `theme.spacing`: about 200 sites in `app/`, mostly `app/settings/import.tsx` (22), `app/start.tsx` (17), `app/phone.tsx` (17), `app/welcome.tsx` (10) and `app/settings/backup.tsx` (9).
- Per-screen card copies and per-row cards: the LEGACY lists in `apps/mobile/test/uiStandardGuard.test.ts` (33 files).

## Changelog 2026-12-01

- `SegmentedPills`: equal-width, single track, surface pill with brand text; fit rules drop icons, shrink to 0.85, wrap (#2253).
- `CollapsingHero`: constant-height overlay, `translateY`, snap at 50% (#2253).
- Search pill plus filter button row (#2253); editor sheet family (#2245); option cards with check badge (#2239).
- Status pills for Estimates & Bills (#2250); Personal grouped ⋮ menu and its guard test (#2243).
- Setup offered, never forced (#2238); splash leaves on ready, 2 s cap (#2241).
- Replaced: the three-row Personal ⋮ and the grey-track-only `SegmentedPills` description.
