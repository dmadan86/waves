# Worst-case UI pass, 2026-11-30

Read-only review plus fixes of the most-used rows and cards against 60-char names with no spaces, emoji, Arabic, 1-letter names, 99,99,99,999.99 and yen amounts, 0 and 500 members, and a missing avatar. Source review only; not screenshot-verified on a device.

## Found and fixed

| Where                                           | Problem                                                                            | Fix                                                                                     |
| ----------------------------------------------- | ---------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| `MoneyText` (every amount)                      | No `numberOfLines`, no shrink: a huge amount wrapped or pushed the name off-screen | One line, `adjustsFontSizeToFit` (min 0.7), `flexShrink: 1`; callers can still override |
| `Badge` (`@waves/ui`)                           | Long label wrapped and grew the row                                                | `numberOfLines={1}`, shrinkable                                                         |
| `ListItem` (group row, friend row, expense row) | Amount column had no cap, so a wide amount squeezed the title to nothing           | Amount column `maxWidth: 50%`, shrinkable                                               |
| `GroupCard`                                     | Same, plus status text could wrap                                                  | `maxWidth: 45%` on the right column, status one line                                    |
| `SaveToSheet` compact row                       | Text column lacked `minWidth: 0`, so a 60-char name pushed the radio off-screen    | `minWidth: 0`                                                                           |
| Settle `RatelessTile`                           | Same missing `minWidth: 0` beside the amount and button                            | `minWidth: 0`                                                                           |
| `TopSwitcherAdd` label                          | No line cap                                                                        | `numberOfLines={1}`                                                                     |
| Timeline entry row                              | Fixed 44dp time column clipped at large font                                       | `minWidth` instead of `width`                                                           |
| Company activity feed                           | Amount text had no line cap                                                        | `numberOfLines={1}`                                                                     |

Guard: `apps/mobile/test/worstCaseTextGuard.test.ts`.

## Checked, already fine

Balance headers (`ScenicBalanceCard`, `BalanceSide`, `HomeBalanceCard`: one line, fit), `SpacePill`, `TopSwitcherRow`, settle `PersonTile` and `OtherTile`, `StakePill`, friend `PersonRow`. `initialsOf` handles emoji (falls back to `?`), Arabic and 1-letter names. Row directions use `Row`/start-end props, so RTL mirrors.

## Skipped

- 500-member lists: member counts are text only; list virtualisation not reviewed here.
- Company entry form screens and per-screen custom rows not on the listed surfaces.
- On-device screenshots.
