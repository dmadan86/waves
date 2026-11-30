# Family and Couple spaces: UX review (2026-11-30)

Method: code walk of the household home (`components/household/*`, `app/group/[id]/index.tsx`, settings, invite, rentals) as a first-time user, plus Mobbin references. No device run: visual findings are from code and need a screenshot pass. UI only; backend asks are listed at the end.

## P1

| Issue                                                                     | Why it hurts                                                                                    | Reference                                                  | Fix                                                          |
| ------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- | ---------------------------------------------------------- | ------------------------------------------------------------ |
| Balance card says "You owe" / "You are owed" with no name (family: who?). | The one question a shared ledger answers is "to whom"; the user must open another screen.       | Splitwise friends list: "You owe John D. $200.00".         | Named line when there is one counterparty. Shipped in #2091. |
| Share-it (pool) home always shows a "Who paid / All settled" card.        | In a pot where nobody owes anybody it is permanent noise and suggests a debt model that is off. | Honeydue / Monarch household: no debt UI for pooled money. | Hide the card when pool and settled. Shipped in #2091.       |

## P2

| Issue                                                                                                                 | Why it hurts                                                        | Fix                                                                                                                                      |
| --------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| Home uses the flat standard card; Bills, Income, Planning, Rentals and Vehicles rows used the shadowed scenic `Card`. | Two card styles in one space; breaks the ONE-component rule.        | Swapped to `StandardCard`. Shipped in #2093.                                                                                             |
| Household home wears the calm header/cards, not the scenic photo look the house rule gives Family/Couple.             | Owner rule vs. code (it was built to mirror Personal).              | Owner decided scenic (2026-11-30): household home now uses the scenic `CollapsingHeader` with `GroupHero` / `GroupSlimBar`, like groups. |
| Bills/Income tabs draw their own row dividers (`borderTopWidth: i > 0`).                                              | Spacing drift vs `ListCard`/`ListItem`; guard only scans `src/app`. | Migrate to `ListCard`; deferred (touches every row, needs screenshots).                                                                  |
| The "Add family member" relation chip (Partner, Father...) is not saved; it only fills a blank name.                  | Looks like data, is not; a partner cannot later be told apart.      | Needs a relation field on ghost members (backend).                                                                                       |

## P3

- Invite card says "join the group" for a couple (`inviteTypeWordKey` maps couple to "other"). Cheap, but needs en/ta/hi/ar strings and a test change; deferred.
- Ledger view for Share-it still repeats the "Our month" card above the expense list (`HouseholdHome.tsx`); the Home already shows it.
- Header menu had Settle up in a Share-it pot where nothing is owed: hidden now (owner decision).
- Rentals empty state and the former-couple list are fine; new-phone notice lacks an Approve action pointer (see backend).
- Settings still offers trip/event type switches for a couple space; hide them.

## Backend / permission asks (not done)

- Relation field on ghost members.
- Cap a couple space at two people on join-link accept (today the link is open).
- Approval of a partner's new phone is only a notice in the UI.

## Owner decisions

1. Scenic photo vs calm look for Family/Couple home: **scenic** (decided; done). The round bell with its due dot is no longer in the header; Upcoming stays on the bar tab and the menu.
2. Should a Share-it pot hide Settle up entirely? **Yes** (decided; done: menu item and the Settle up need row).
