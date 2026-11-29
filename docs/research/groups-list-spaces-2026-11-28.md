# Should Personal and Family appear in the group list?

Written 28 November 2026. Code read at `01a41a417` (main). No code was changed.

**Short answer:** Family and Couple spaces: yes, pinned at the top of the list under their own label. Personal: no, it is not a group and already has its own tab. Company: no, it stays a separate space.

How this was checked: the app was walked from the code, not on a device. Splitwise, WhatsApp, Notion and Slack screens were looked at on Mobbin. Honeydue, Monarch and Tricount come from web sources. Settle Up, Google Pay, PhonePe, Zeta and YNAB are from memory and marked so.

---

## 1. What the app does today

**Bottom bar** (`apps/mobile/src/components/AppTabBar.tsx:402-455`): Home · Friends · Review (or Company, if the person is in one) · mic · Personal (wallet icon).

**Home tab** (`apps/mobile/src/app/(tabs)/index.tsx`), top to bottom:

1. "Hi, {name}" with a small "Groups & friends ▾" under it. It opens a menu (`lib/spaceSwitchItems.ts`): Groups & friends ✓ · Personal Finance ("Only you") · one row per couple or home group.
2. Balance card, then "Needs you", then "Coming up".
3. A card titled **Groups** (`components/home/HomeSpaces.tsx`, called `SpacesGrid` in code):
   - first row is always **Personal · "Just me" · "12,400 left this month"**; a tap switches to the Personal tab;
   - then up to 5 groups (`SPACES_LIMIT = 5`, `lib/homeToday.ts:13`), most recent activity first, every type mixed: trips, flats, couple, family;
   - couple, home and pooled groups show "left in pool" or "bill due 3 Dec" instead of owes / owed;
   - "See all" opens the full list.

**All groups** (`apps/mobile/src/app/groups.tsx`): title "Groups", every non-company group, most recent first, an unread dot per row. It has no Personal row, no search, no filter, no pinned rows and no door to archived groups.

**Other facts that matter**

- Opening a couple, home or pooled group swaps the bottom bar to Personal's five tabs with Members as the last one (`AppTabBar.tsx:381-400`, PR #1825). So a family space already behaves like a different mode from a trip, yet it sits in the list as an equal row.
- Companies never appear in the list (`groupsOutsideCompanies`, `lib/spaces.ts:11`). They are switched from a "Switch space" sheet (`components/SpaceSwitcher.tsx`), reached from Home's ⋮ menu or the pill in a company header.
- Archived groups are only under Settings › Archived (`app/settings/archived.tsx`).
- No pinning is wired to any screen. A search helper exists and nothing calls it (`filterGroups`, `lib/groupsList.ts:30`).
- A brand-new person sees three starter rows instead: My money · Split with friends · Run the home.

### Problems found in the code

| #   | Problem                                                                                                                                                                                                  | Where                                                                    |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| 1   | **"Personal" means three things.** The tab and the Home row mean "just my money". The Switch space sheet's Personal row says "Friends, groups & expenses". The ▾ menu calls my money "Personal Finance". | `i18n/index.ts:13482-13483`, `9286`, `16765`                             |
| 2   | **Two switchers.** "Groups & friends ▾" under the greeting, and "Switch space" in the ⋮ menu. They list different things.                                                                                | `(tabs)/index.tsx:146, 313-323`                                          |
| 3   | **Home and the full list disagree.** Home's Groups card starts with Personal; "See all" opens a list without it.                                                                                         | `HomeSpaces.tsx:221`, `groups.tsx`                                       |
| 4   | **A row that is not a group sits under the title "Groups".** "Personal · Just me" has no members and nothing owed.                                                                                       | `HomeSpaces.tsx:221-232`                                                 |
| 5   | **The family space can fall off Home.** It competes on recency with trips for 5 slots. A busy trip week pushes the household down or out.                                                                | `(tabs)/index.tsx:173-179`                                               |
| 6   | **A pooled family made as type "Other" is missing from the ▾ menu.** The menu filters on type `couple` / `home`; the household screen is given by type or pool mode.                                     | `spaceSwitchItems.ts:38` vs `packages/core/src/group/household.ts:13-19` |
| 7   | **"Space" and "group" are both used for the same rows.** Title "Groups", plus-button label "Add a space", hint "New space".                                                                              | `i18n/index.ts:9283-9299`                                                |

---

## 2. Three people walk the app

### (a) Single person who splits trips with friends

- **Expects:** trips in a list on the first screen; own money somewhere clearly private.
- **Finds:** trips on Home (good). Own money on the Personal tab (good).
- **Confused by:** a "Personal · Just me" row at the top of "Groups". "Groups & friends ▾" looks like a filter; it offers "Personal Finance", a third name for the tab already in the bar. After six trips, old ones only leave by archiving from inside each group, and there is no search.

### (b) Couple sharing a household and rentals

- **Expects:** "our home" as the first thing, always in the same place. Trips below.
- **Finds:** the couple space is one row among trips, ordered by last activity. During a holiday the trip sits above the household.
- **Confused by:** tapping the couple row changes the bottom bar to one that looks exactly like Personal. "Am I in my money or ours?" Rentals exist in Personal and, separately, in the couple space (the owner's rule), and nothing in the list says which place is which. The ▾ menu also lists the couple space, a second door few will find.

### (c) Joint family: parents, children, maid's salary, school fees

- **Expects:** one obvious "Family" entry. A parent may be in nothing else.
- **Finds:** for a parent in one family group, Home shows "Personal · Just me · 0 spent this month" above their only real thing.
- **Confused by:** a person in two households (own family and the parents' home) gets two rows that look like trips apart from a small tag. Maid salary and school fees are bill presets inside the family space (`household.ts:63-79`), which is right, but the row only shows one figure, so the person must open the space to see what is due. If the family was created as "Other" with a shared pool, it is missing from the ▾ menu (problem 6).

---

## 3. What other apps do with "mine" and "shared"

| App                  | Shared things                                                                                        | "My own stuff"                                                                                                                      | Household / family                                                                              | How checked                                                                                                                |
| -------------------- | ---------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| **Splitwise**        | Groups tab: one flat list, overall balance on top, search, filter                                    | Not tracked at all. The only non-group row is "Non-group expenses" (one-off splits with friends), shown as the last row of the list | A home is a normal group                                                                        | Mobbin screen [1], help page [5]                                                                                           |
| **WhatsApp**         | One chat list. Filter chips: All · Unread · Favorites · Groups                                       | "Message yourself" is an ordinary chat. It appears only once used, and can be pinned                                                | A family is a normal group that people pin. Communities (the "organisation" level) are separate | Mobbin screen [2]; Message yourself [8]. Pin limit: sources disagree (3 or 5) [9]                                          |
| **Tricount**         | One list of tricounts                                                                                | None                                                                                                                                | A home is a normal tricount                                                                     | Help centre [7]: archived tricounts move to an "archived tricounts" row at the bottom of the list. No Mobbin screens found |
| **Honeydue**         | The couple is the whole app                                                                          | Each partner picks which accounts the other sees                                                                                    | One couple only                                                                                 | CNBC, Money Crashers [10][11]                                                                                              |
| **Monarch**          | One household dashboard, separate logins                                                             | "Yours, mine, ours" labels: one competitor blog only, **not verified**                                                              | One household per account                                                                       | [12][13]                                                                                                                   |
| **Notion / Slack**   | Workspaces behind a switcher sheet or drawer; inside one, "Private" and shared sections are labelled | "Private" section in the same list                                                                                                  | n/a                                                                                             | Mobbin screens [3][4]                                                                                                      |
| Settle Up            | One group open at a time, switched from the top                                                      | None                                                                                                                                | Normal group                                                                                    | **From memory, not checked**                                                                                               |
| Google Pay / PhonePe | People and groups mixed in one grid or list; a split lives inside a group chat                       | Own transaction history is a separate screen                                                                                        | Normal group                                                                                    | **From memory, not checked**                                                                                               |
| Zeta / YNAB          | Joint and personal accounts or budgets, switched from a menu                                         | A separate budget                                                                                                                   | One household                                                                                   | **From memory, not checked**                                                                                               |

**Patterns**

1. Every splitting app shows shared groups as **one flat list**. None hides a family group behind a switcher.
2. A family is **a group that floats to the top** (pinned), not a separate place.
3. **Switchers are for things with different rules and roles**: a workspace, a company, another account. That is Waves' Company, not Family.
4. "My own stuff" is either absent (Splitwise, Tricount) or clearly private and separate (Notion's Private section, Honeydue's hidden accounts). WhatsApp is the one case where it sits in the list, and there it is a notes chat the person chose to start, not a five-tab finance area.
5. Archived items get **one quiet row at the bottom** of the list (Tricount; WhatsApp is the same from memory).

---

## 4. Recommendation: design B

**Family and Couple are pinned at the top of the Groups list under their own label. Personal is not in the list. Company stays a separate space.**

### The rules

1. **One list, two labelled parts.** "Home & family" first (every group that opens on the household screen: couple, home, or any pooled group), then "Groups" (everything else, most recent first). With no household group, the first label is not drawn and the list looks as it does today.
2. **Decide by behaviour, not type.** Use `hasHouseholdHome` (`packages/core/src/group/household.ts:13`). This also fixes problem 6.
3. **Personal leaves the Groups card.** It keeps its tab. On Home it may stay as one line labelled "My money" outside the Groups card (open question 2), so the glance figure is not lost. It never appears in the All groups list.
4. **Remove the "Groups & friends ▾" menu** under the greeting. All three of its destinations get a direct door: Home, the Personal tab, the pinned rows.
5. **"Switch space" is for companies only**, as today, and only for people who are in one.
6. **Home and All groups use the same rows in the same order**, so "See all" shows more of the same thing.

### Why B, not A or C

| Option                                                                       | Verdict                                                                                                                                                                         |
| ---------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **A.** Only shared groups in the list; Personal and Family in a top switcher | Hides the most-used shared thing behind a tap and a new idea ("space"). A parent who only has a family group would open the app onto an empty list. No splitting app does this. |
| **B.** Family / Couple pinned on top; Personal not in the list               | **Recommended.**                                                                                                                                                                |
| **C.** Everything in one list                                                | This is today. It causes problems 3, 4 and 5 above.                                                                                                                             |

### Top three reasons

1. **A list should hold one kind of thing: people I share money with.** A family is that. Personal is not: no members, nothing owed, nobody else sees it. Splitwise and WhatsApp both treat family as a group at the top and keep "mine" out or apart.
2. **Privacy must be obvious.** The owner's rule is that Personal is private and couple money stays in the couple space. A "Personal" row among shared rows makes a first-time user ask whether the family can see it. A separate tab answers that without words.
3. **The household is used daily and must not move.** Today it competes with trips for five slots on recency. Pinned, it is always the first row, which is the granny-simple answer to "where is our home money".

A fourth, smaller gain: one way to each place, and "Personal" goes back to meaning one thing on the Home tab.

### Edge cases

| Case                                                                                | Behaviour                                                                                                                                                                              |
| ----------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| No family or couple space                                                           | No "Home & family" label. The list is just groups. Nothing new to learn. Creating one stays under + › group type.                                                                      |
| In two families (own home and parents' home), or a couple space plus a joint family | Both pinned, most recent first. Row subtitle says which: "Couple", "Family · 6 people". No cap; more than three is rare.                                                               |
| Couple space vs family space                                                        | Same section, same row. Heart icon vs house icon. Figure is the pool line ("left this month", "bill due 3 Dec"), never owes / owed.                                                    |
| Flat-share of type "home"                                                           | Pinned too: it has running bills and is used daily. See open question 1 on the label.                                                                                                  |
| Company                                                                             | Not in the list. Company tab and "Switch space" as today.                                                                                                                              |
| Home's 5-row cap                                                                    | Pinned rows always show; then recent groups fill the card to 5 rows, with at least 3 groups shown.                                                                                     |
| Settled trips                                                                       | Stay in the list and sink by recency, as today. No auto-hide.                                                                                                                          |
| Archived                                                                            | Not in the list. One quiet row at the bottom of All groups: "Archived (3) ›", opening the existing archived screen. Drawn only when there is one.                                      |
| Former couple (a partner left)                                                      | No longer pinned. It behaves like any read-only or archived group.                                                                                                                     |
| Search                                                                              | A search field on All groups once there are more than about 8 groups. It searches pinned rows, groups and archived by name. Personal is never a result. `filterGroups` already exists. |
| Unread                                                                              | The dot per row stays, on pinned rows too.                                                                                                                                             |
| Needs-you count                                                                     | Stays on Home's "Needs you" card only. The pinned row shows the next bill as its second line; no second counter in the list.                                                           |
| A parent with only a family group                                                   | Home shows the family row first and nothing called "Groups".                                                                                                                           |

### Mockups (360dp phone)

**All groups**

```
+--------------------------------------+
| <  Groups                   [QR] [+] |
|    You are owed 2,400                |
| [ Search groups                    ] |
|                                      |
| HOME & FAMILY                        |
| +----------------------------------+ |
| | (heart) Madan & Priya     18,200 | |
| |   Couple · bill due 3 Dec   left | |
| |----------------------------------| |
| | (house) Amma's house  •    6,500 | |
| |   Family · 6 people    spent Nov | |
| +----------------------------------+ |
|                                      |
| GROUPS                               |
| +----------------------------------+ |
| | (pic) Goa trip        •   +1,200 | |
| |   5 people         you are owed  | |
| |----------------------------------| |
| | (pic) Flat 4B               -800 | |
| |   3 people              you owe  | |
| |----------------------------------| |
| | (pic) Office lunch       settled | |
| |   8 people                       | |
| +----------------------------------+ |
|                                      |
|  Archived (3)                     >  |
+--------------------------------------+
| Home  Friends  Review  (mic) Personal|
+--------------------------------------+
```

**Where Personal lives: its own tab, plus one line on Home**

```
+--------------------------------------+
| Hi, Madan                        ⋮   |
| [ balance card: you are owed 2,400 ] |
|                                      |
| Needs you (2)                        |
|   Pay electricity · due 3 Dec  [Pay] |
|                                      |
| My money        12,400 left Nov   >  |  <- opens the Personal tab
|                                      |
| Home & family                        |
|   (heart) Madan & Priya     18,200   |
| Groups                     See all   |
|   (pic) Goa trip      •     +1,200   |
|   (pic) Flat 4B               -800   |
+--------------------------------------+
| Home  Friends  Review  (mic)[Personal]|
+--------------------------------------+
        the Personal tab is unchanged ^
```

### Size of the change

Small, and no data change: an ordering key and two labels in `HomeSpaces.tsx` and `groups.tsx`, removal of the ▾ menu, an archived row, and a search field wired to the existing helper. Strings in four languages.

---

## 5. Open questions for the owner

1. **Label for the pinned part.** "Home & family", "Household", or "Family"? A flat-share and a couple both land there, and the design standard says never to infer family shape. "Home" alone clashes with the Home tab.
2. **Personal on Home.** Keep it as one "My money" line outside the Groups card (recommended), or remove it and rely on the tab?
3. **The word "Personal" in the Switch space sheet.** There it means "friends, groups & expenses". Rename that row (for example "Friends & groups") so Personal means only "just me"?
4. **"Space" vs "group".** Use "group" everywhere a user reads it, and keep "space" only for the company switch?
5. **Flat-shares.** Pin every type-"home" group, or only couple and pooled ones?
6. **Auto-archive.** Offer to archive a trip that has been settled and quiet for, say, 60 days, or leave archiving fully manual?

---

## Sources

Mobbin screens looked at:

1. Splitwise, Groups tab with "Non-group expenses" row: https://mobbin.com/screens/8d4a1f26-0dd5-488c-a257-990a28c15159?utm_source=claude&utm_medium=ai-assistant&utm_source_platform=mcp
2. WhatsApp, Chats list with All / Unread / Favorites / Groups chips: https://mobbin.com/screens/c0ce8cdc-8226-4668-a9b6-9df4c9de9629?utm_source=claude&utm_medium=ai-assistant&utm_source_platform=mcp
3. Notion, Accounts sheet with workspaces: https://mobbin.com/screens/fd81a99c-88ed-4274-a3cd-dfb4c04ad275?utm_source=claude&utm_medium=ai-assistant&utm_source_platform=mcp (Private section: https://mobbin.com/screens/fe199502-0dd2-44d7-8000-901596adb1fd?utm_source=claude&utm_medium=ai-assistant&utm_source_platform=mcp)
4. Slack, Workspaces drawer: https://mobbin.com/screens/12d6118d-14e6-462e-963b-2596b2dafc55?utm_source=claude&utm_medium=ai-assistant&utm_source_platform=mcp

Web (search summaries; the pages themselves were not opened):

5. Splitwise help, "How do I use Splitwise?": https://splitwise.uservoice.com/knowledgebase/articles/1088920-how-do-i-use-splitwise
6. Splitwise help, dashboard vs group balances: https://splitwise.uservoice.com/knowledgebase/articles/746853-my-dashboard-balances-are-different-than-my-group
7. Tricount, purpose of archiving: https://tricount.com/en/purpose-archive-tricount
8. TechCrunch, WhatsApp "Message yourself": https://techcrunch.com/2022/11/28/whatsapp-rolls-out-a-feature-that-makes-it-easier-to-message-yourself/
9. Android Central, WhatsApp pinning more chats: https://www.androidcentral.com/apps-software/whatsapp-testing-pinning-more-chats-and-messages
10. CNBC Select, Honeydue review: https://www.cnbc.com/select/honeydue-budgeting-app-review/
11. Money Crashers, Honeydue review: https://www.moneycrashers.com/honeydue-review/
12. The Penny Hoarder, budgeting apps for couples: https://www.thepennyhoarder.com/budgeting/best-budgeting-apps-couples/
13. Origin blog (a competitor), Monarch "yours, mine, ours" labels, unverified: https://useorigin.com/resources/blog/finance-apps-that-let-you-add-a-partner-in-2026

Not found on Mobbin: Tricount, Settle Up, Honeydue, Zeta. Not checked at all: Settle Up, Google Pay, PhonePe, Zeta, YNAB (marked "from memory" above).
