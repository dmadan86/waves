# Waves Personal Home: Monthly Money Check-in

## 1. Purpose and design rules

The top of Home answers: **“Am I OK this month, and what should I do?”**

- Use one compact monthly card, not a dashboard. Show a verdict only when coverage is good enough.
- Never show a verdict, safe-to-spend amount, or projection with low coverage.
- Use existing system components and theme tokens. No gradients, card shadows, or capsule buttons.
- Use `spacing.lg` (16dp) as the Home content gutter. Use logical `start`/`end` for RTL.
- All money is computed on device using bigint minor units. Format for display only after calculations.

## 2. Data and state selection

### Included amounts

- **Spent:** personal entries plus the user’s share of group expenses in trips, flat, and family spaces.
- Exclude company-group expenses, settlements, and synced-loan expenses.
- **Income:** recurring income rules received or still expected this month.
- **Bills still due:** unposted recurring expense rules due this month.
- In family and couple spaces, use the household plan for income and spending.

### Coverage

Compare this month’s known spending with the median of the last three months that have data, adjusted to the same day of month. Coverage is **low** if any applies:

- There are no prior months with data.
- Known spending is under approximately 40% of usual spending by this day of month.
- Fewer than five entries exist this month.

Otherwise, coverage is **good**. Treat the 40% threshold as a product constant and apply consistently.

### State priority

Choose exactly one state, in this order:

1. **New user / no data:** no spending entries, recurring income rules, or recurring expense rules exist.
2. **Low coverage:** show “what we know”; no verdict, safe-to-spend, or projection.
3. **Already over:** good coverage and `income − bills still due − spent < 0`.
4. **Good coverage, no income:** show income setup and last-month pace; no safe-to-spend or projection.
5. **Good coverage + income, heading negative:** projected month-end balance is negative.
6. **Good coverage + income, on track:** projected month-end balance is zero or positive.

For states 3, 5, and 6, compute:

- `remaining = expected income this month − bills still due − spent so far`
- `daysLeft = days remaining in the month, including today`
- `safeToSpendToday = max(0, remaining / daysLeft)` in minor units, rounded for display.
- `projection = expected income this month − bills still due − projected month-end spending at current pace`.

Use the same current-pace projection consistently in the verdict and pace display. Do not render projections or derived verdicts when inputs are missing or coverage is low.

## 3. Shared screen structure

```text
┌──────────────────────────────────┐
│ Existing Home header             │
├──────────────────────────────────┤
│ Monthly money check-in card      │
│                                  │
│ Optional group-share breakdown   │
│ Optional one smart nudge         │
├──────────────────────────────────┤
│ Latest entries                   │
│ Existing entry rows              │
├──────────────────────────────────┤
│ Existing bottom navigation       │
└──────────────────────────────────┘
```

- Place the monthly card at the top of Home content, before Latest entries.
- Preserve the existing entries section and bottom navigation.
- The card should fit within approximately **190dp tall** on a 360dp-wide phone. Entries should remain visible below it without scrolling past more than one card.
- Use `StandardCard`: `color.surface`, `radius.lg`, 1dp `color.border` hairline, no shadow. Internal horizontal padding 16dp; vertical padding 12dp.
- Use `SectionHeader` for the card title and `ListCard`/`ListItem` for tappable group-share rows.
- Primary action uses `Button` with `color.brand` fill and `color.surface` text. No capsule buttons.
- Display all money with tabular numerals. Existing large figure style is 30/36 bold; compact card figures use 24/28 bold.
- Add `See breakdown` as a disclosure. Expanded content reveals the existing Day/Week/Month/Year summary, including its chart and entries context. Collapsed by default.

### Shared group-share breakdown

When group shares exist, show at most three rows after the primary monthly content:

```text
Group spending
Goa trip                 Your share $340
Flat                     Your share $120
Family                   Your share $80
```

- Order rows by largest share first. If there are more than three, show a final “See all group spending” row.
- Use `ListItem` row padding 8dp vertical, `body` 14/20. Amount uses `expenseText`; labels use `text`.
- Each row is tappable and opens that group’s expense breakdown.
- Group shares are included in the monthly spending figure. Do not add them again to totals.

### Shared smart nudge

Show at most one nudge, after the main card content and before the group-share breakdown. Choose the largest category overspend against its usual median at the same day of month, or against its budget when available. If no category is over, use the positive fallback.

- Overspend copy: **“{Category} is {amount} above usual. Skip {suggested action} to end the month positive.”**
- Positive fallback: **“Spending is lighter than usual — {amount} more could go to a treat.”**
- Include a text action **“Not now”**. Dismiss for the day.
- Use `StandardCard` styling with `color.brandSoft` surface; body `text`; dismiss action `brand`.
- Enter with 180ms fade and 4dp rise. No motion under reduced motion.

## 4. State specifications

### State 1 — Good coverage + income, on track

**Layout**

```text
┌──────────────────────────────────┐
│ This month                       │
│ You’re on track                  │
│ Safe to spend today              │
│ $42                              │
│ Pace bar ─────●────────           │
│ At this pace: +$340 at month end │
│ See breakdown                    │
└──────────────────────────────────┘
```

**Exact copy**

- Title: **“This month”**
- Verdict: **“You’re on track”**
- Amount label: **“Safe to spend today”**
- Amount: **“{safeToSpend}”**
- Pace caption: **“Spent {spent} of {income}”**
- Projection: **“At this pace: +{projection} at month end”**
- Disclosure: **“See breakdown”**

**Hierarchy and styling**

- Verdict uses `subheading` 16/22 semibold, `positive`.
- Amount label uses `caption` 12/16, `textMuted`.
- Safe-to-spend amount uses 24/28 bold, `text`.
- Pace bar: 6dp high, rounded ends; track `surfaceMuted`, filled segment `positive`, today marker `text`. Use a small `micro` label beneath if needed: “Today”.
- Projection uses `caption` 12/16, `textMuted`.
- Disclosure uses `body` 14/20 medium, `brand`.

### State 2 — Good coverage + income, heading negative

**Layout**

```text
┌──────────────────────────────────┐
│ This month                       │
│ You’re heading over              │
│ Safe to spend today              │
│ $18                              │
│ Pace bar ─────────●──             │
│ Heading for -$120 by Dec 31      │
│ See breakdown                    │
└──────────────────────────────────┘
```

**Exact copy**

- Title: **“This month”**
- Verdict: **“You’re heading over”**
- Amount label: **“Safe to spend today”**
- Amount: **“{safeToSpend}”**
- Pace caption: **“Spent {spent} of {income}”**
- Projection: **“Heading for -{projection} by {monthEndDate}”**
- Disclosure: **“See breakdown”**

**Hierarchy and styling**

- Verdict uses `subheading` 16/22 semibold, `warning`.
- Amount label uses `caption` 12/16, `textMuted`.
- Amount uses 24/28 bold, `text`.
- Pace bar track `surfaceMuted`, filled segment `warning`, today marker `text`.
- Projection uses `caption` 12/16, `negativeText`.
- Disclosure uses `body` 14/20 medium, `brand`.

### State 3 — Already over

Already over means `income − bills still due − spent < 0`.

**Layout**

```text
┌──────────────────────────────────┐
│ This month                       │
│ You’re over by $120              │
│ Safe to spend today              │
│ $0                               │
│ Pace bar ─────────●              │
│ Month-end gap: -$120             │
│ See breakdown                    │
└──────────────────────────────────┘
```

**Exact copy**

- Title: **“This month”**
- Verdict: **“You’re over by {deficit}”**
- Amount label: **“Safe to spend today”**
- Amount: **“{zero}”**
- Pace caption: **“Spent {spent}; income and bills {incomeLessBills}”**
- Projection: **“Month-end gap: -{projection}”**
- Disclosure: **“See breakdown”**

**Hierarchy and styling**

- Verdict uses `subheading` 16/22 semibold, `negativeText`.
- Amount label uses `caption` 12/16, `textMuted`.
- Zero uses 24/28 bold, `text`.
- Pace bar track `surfaceMuted`, filled segment `negative`, today marker `text`.
- Projection uses `caption` 12/16, `negativeText`.
- Disclosure uses `body` 14/20 medium, `brand`.

### State 4 — Low coverage (“what we know”)

**Layout**

```text
┌──────────────────────────────────┐
│ What we know                     │
│ This month so far: $380,          │
│ including $340 from Goa trip     │
│ Based on 1 entry                 │
│ [Read spending from SMS]         │
│ See breakdown                    │
└──────────────────────────────────┘
```

**Exact copy**

- Title: **“What we know”**
- Summary: **“This month so far: {spent}, including {groupShare} from {groupName}”**
- If no group shares: **“This month so far: {spent}”**
- Evidence: **“Based on {entryCount} {entryLabel}”** (`entryLabel` is “entry” or “entries”).
- Button is exactly one of:
  1. Android device, SMS reading available and off: **“Read spending from SMS”**
  2. Otherwise, if statement import is available to this user: **“Import a bank statement”** with **“Pro”** indicator.
  3. Otherwise, if no income is set: **“Add your monthly income”**
  4. If none apply, omit the button.
- Disclosure: **“See breakdown”**

**Hierarchy and styling**

- Title uses `subheading` 16/22 semibold, `text`.
- Summary uses `body` 14/20, `text`.
- Evidence uses `caption` 12/16, `textMuted`.
- Button uses primary `Button`, `brand` fill and `surface` text.
- Do not show pace bar, verdict, safe-to-spend, income projection, or nudge.
- Group-share breakdown may appear below the button.

### State 5 — Good coverage, no income

**Layout**

```text
┌──────────────────────────────────┐
│ This month                       │
│ Add your monthly income to see   │
│ where you’re heading             │
│ Spent $380                       │
│ Last month’s pace: $420          │
│ [Add monthly income]             │
│ See breakdown                    │
└──────────────────────────────────┘
```

**Exact copy**

- Title: **“This month”**
- Message: **“Add your monthly income to see where you’re heading”**
- Spent: **“Spent {spent} so far”**
- Pace comparison: **“Last month’s pace: {lastMonthSpend}”**
- Button: **“Add monthly income”**
- Disclosure: **“See breakdown”**

**Hierarchy and styling**

- Message uses `subheading` 16/22 semibold, `text`.
- Spent figure uses 24/28 bold, `text`.
- Pace comparison uses `caption` 12/16, `textMuted`.
- Button uses primary `Button`, `brand` fill and `surface` text.
- Do not show safe-to-spend or projection.
- Show the one smart nudge and group-share breakdown when available.

### State 6 — New user / no data at all

**Layout**

```text
┌──────────────────────────────────┐
│ Your month starts here            │
│ Add your income and spending to  │
│ get a helpful monthly check-in.  │
│ [Add monthly income]             │
│ See breakdown                    │
└──────────────────────────────────┘
```

**Exact copy**

- Title: **“Your month starts here”**
- Message: **“Add your income and spending to get a helpful monthly check-in.”**
- Button: **“Add monthly income”**
- Disclosure: **“See breakdown”**

**Hierarchy and styling**

- Title uses `subheading` 16/22 semibold, `text`.
- Message uses `body` 14/20, `textMuted`.
- Button uses primary `Button`, `brand` fill and `surface` text.
- No verdict, safe-to-spend, projection, pace bar, nudge, or group-share rows.

### State 7 — Family/couple space

Use the applicable state layout above. The income and spending figures represent the household plan and household spending.

- Add a small `caption` label **“Household”** below the title, using `textMuted`.
- Use the same calculations, coverage rules, compact sizing, and actions.
- Do not imply that the figures are an individual member’s personal balance.

## 5. Interaction, motion, and accessibility

### Interactions

- Tapping **“See breakdown”** expands/collapses the existing Day/Week/Month/Year summary. Announce expanded/collapsed state to assistive technology.
- Group-share rows open the corresponding group’s expense breakdown.
- Tapping **“Not now”** dismisses the nudge until the next local calendar day.
- Primary buttons open their matching setup/import flow. Only show an action when that action is available.

### Motion

- Use `ValueTick` on changing money values: 180ms fade plus 4dp rise. No animation on mount; none when reduced motion is enabled.
- Pace-bar fill animates from 0 to value over 400ms ease-out on first appearance only. No animation when reduced motion is enabled.
- Nudge enters with 180ms fade plus 4dp rise. No animation when reduced motion is enabled.
- Respect existing press feedback for buttons, disclosure, and list rows.

### Accessibility

- Expose each monthly card as one `accessibilityRole="summary"` with a complete spoken summary of its visible state.
- Give the main amount its own spoken label, e.g. **“Safe to spend today: 42 dollars”**. Localize currency and plural forms.
- Pace bar has an accessible label and value text, e.g. **“Month pace: 380 dollars spent of 2,000 dollars planned; today’s pace marker shown.”**
- Buttons use their visible copy as accessible names. Include the Pro status in the import button’s accessible name.
- Group rows announce group name and share amount, e.g. **“Goa trip, your share, 340 dollars.”**
- The nudge dismissal action is announced as **“Not now, dismiss suggestion for today.”**
- Do not rely on color alone for status; verdict text conveys the same meaning.

## 6. Dark mode and RTL

- Use theme tokens for every surface, text, border, status, and chart color. No hard-coded color values.
- In dark mode, resolve all tokens from the dark theme; maintain legible contrast for `positive`, `warning`, `negativeText`, and `brand`.
- Keep the pace bar’s track, fill, and marker distinguishable in both themes.
- In RTL, mirror directional icons and chart reading order as appropriate, align content with logical start/end, and keep money formatting locale-aware. Do not reorder semantic text or group names.

## 7. Color token mapping

| Element                                | Token                |
| -------------------------------------- | -------------------- |
| Screen background                      | `color.bg`           |
| Standard card                          | `color.surface`      |
| Nudge card and muted pace track        | `color.surfaceMuted` |
| Card border and separators             | `color.border`       |
| Main text and figures                  | `color.text`         |
| Supporting text and labels             | `color.textMuted`    |
| Optional faint decoration              | `color.textFaint`    |
| Links, disclosure, primary button fill | `color.brand`        |
| Nudge emphasis surface                 | `color.brandSoft`    |
| On-track verdict and pace fill         | `color.positive`     |
| Positive status surface, if needed     | `color.positiveSoft` |
| Negative projection text               | `color.negativeText` |
| Negative pace fill                     | `color.negative`     |
| Negative status surface, if needed     | `color.negativeSoft` |
| Income values                          | `color.incomeText`   |
| Expense values                         | `color.expenseText`  |
| Heading-over verdict and pace fill     | `color.warning`      |
| Warning surface, if needed             | `color.warningSoft`  |
| Primary button label                   | `color.surface`      |
| Pace marker                            | `color.text`         |

## 8. Translation keys

1. `home.monthlyCheckIn.onTrack` — “You’re on track”
2. `home.monthlyCheckIn.headingOver` — “You’re heading over”
3. `home.monthlyCheckIn.overBy` — “You’re over by {deficit}”
4. `home.monthlyCheckIn.safeToSpendToday` — “Safe to spend today: {amount}”
5. `home.monthlyCheckIn.lowCoverageSummary` — “This month so far: {spent}, including {groupShare} from {groupName}”
6. `home.monthlyCheckIn.addIncome` — “Add your monthly income”

## 9. Owner decisions that override sections 2 to 4 (applied in the build)

- The low-coverage state is titled "Show Waves your month" with the line "Upload a statement and see where your money actually went." It shows what is known ("This month so far: $380, including $340 from Goa trip"), "Based on N entries", then: primary button "Upload your bank statement" (the existing, Pro-gated statement import with its Free preview), secondary button "Add an expense", and, only on Android where SMS reading is available and off, a text link "Or read spending from SMS". The older ordered single-step rule is dropped.
- The new-user state uses the same low-coverage card. "Add income" shows only at good coverage with no income.
- Savings goals do not exist in the app, so there is no goals strip. Group shares are counted in spending and listed (max 3) under the card.
- The heading state reads "Heading for -$120 by Dec 31" as the verdict line itself; the over state reads "You're $X past this month's income".
- Real keys live under `t.verdict` (en, ta, hi, ar).
