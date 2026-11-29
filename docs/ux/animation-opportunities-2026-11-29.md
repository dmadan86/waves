# Animation opportunities — 2026-11-29

Sweep of `apps/mobile` with the find-animation-opportunities gate (frequency, purpose, speed,
function). Motion tokens come from `src/lib/anim.tsx`: `EASE_OUT` = cubic-bezier(0.23, 1, 0.32, 1),
`SPRING_SETTLE`, `SPRING_POP`. Every item below is off under reduced motion (`useReducedMotion`,
`src/lib/reducedMotion.tsx`): a hard cut, no motion.

What already moves and stays as is: screen transitions (260ms), toasts, the collapsing headers,
PressableScale on cards (Friends, Rentals, Vehicles, wealth tiles), the splash, the assistant/voice
motion, Upcoming and Loans row exits.

## Built

| #   | Screen                                                       | Element                         | Today                                                | Purpose                                        | Frequency                                       | Motion                                                                                                                                                                        | Where                                                 |
| --- | ------------------------------------------------------------ | ------------------------------- | ---------------------------------------------------- | ---------------------------------------------- | ----------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------- |
| 1   | Home (scenic + plain balance card)                           | The big net figure              | Swaps instantly after an add or a settle             | State indication (a number changed)            | Occasional (only when the value changes)        | New figure fades in while rising 4dp: opacity 0→1 and translateY 4→0, 180ms `EASE_OUT`. Not on first mount. Keyed on the signed net, so a flip from "owed" to "owe" ticks too | `ValueTick` in `ScenicBalanceCard`, `HomeBalanceCard` |
| 2   | Personal Day / Week / Month / Year                           | "Spent" figure                  | Teleports when the period steps                      | State indication                               | Tens/day, but only the figure moves, 180ms, 4dp | Same `ValueTick`                                                                                                                                                              | `PersonalToday`                                       |
| 3   | Transactions, Loans, Rentals, Company payments (SummaryCard) | Money in / out / net / headline | Swap instantly on month change or new entry          | State indication                               | Occasional                                      | Same `ValueTick` on each figure                                                                                                                                               | `SummaryCard`                                         |
| 4   | Any SummaryCard with a progress bar                          | Progress bar fill               | Jumps to the new width                               | Preventing a jarring change                    | Occasional                                      | Width animates to the new share, 240ms `EASE_OUT`                                                                                                                             | `SummaryCard` `ProgressFill`                          |
| 5   | Switcher sheet (space / group switcher)                      | Drop-down sheet                 | 220ms in / 180ms out, linear, ignored reduced motion | Spatial consistency (kept) + accessibility fix | Occasional                                      | Same durations, now `EASE_OUT`; zero-length under reduced motion                                                                                                              | `TopSwitcherSheet`                                    |
| 6   | Settle up                                                    | A row that gets settled         | Vanishes; rows below jump up                         | Preventing a jarring change                    | Occasional                                      | Row fades out 180ms; rows below glide up with a 220ms `EASE_OUT` layout transition. Rows on first render do not animate (`LayoutAnimationConfig skipEntering`)                | `ListPresence` in `SettleBody`                        |
| 7   | Settle up                                                    | "All settled" moment            | Plain muted line appears                             | Delight (rare success)                         | Rare                                            | Check icon pops in with `SPRING_POP` (from 60% scale, 400ms, dampingRatio 0.7) only when the last debt clears on this screen, not when you open an already-settled group      | `SettleBody`                                          |

Shared pieces live in `components/standard`: `ValueTick` (figure change) and `ListPresence`
(row exit + reflow). Reuse them; do not hand-roll `entering`/`exiting` per screen.

## Rejected

- **Plan tabs, Review tabs, Day/Week/Month/Year pill highlight, bottom tab bar** — tab and page
  switches. Tens to hundreds a day, and the owner asked for Plan tabs with no animation. A sliding
  highlight would only make switching feel slower.
- **List row press (ListItem) scale** — tapped tens of times a day; the existing 0.6 opacity dip is
  already the right weight. A scale on every row of every list adds motion with no new information.
- **Count-up of balances (rolling digits)** — reads as decoration on money the user is trying to
  read, and a 600ms+ count cannot stay inside budget. The 180ms tick says "changed" without making
  the number unreadable.
- **Staggered entrance of Home / Friends / Groups lists on every open** — seen many times a day;
  staggering blocks the eye from the row it wants. Only first-run empty states may stagger.
- **Charts (Personal spending bars, Company dashboard) drawing in** — functional data; drawing
  animation hinders reading. Company dashboard figures get nothing for the same reason.
- **All actions tiles, Save-to sheet rows, add-expense keypad** — high-frequency entry points;
  sheets already slide with the platform sheet; adding motion inside slows input.
- **Onboarding / splash → home** — already animated (AnimatedSplash, AssistantEnter); no gap found.
