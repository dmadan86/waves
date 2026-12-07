# Requests from the marketing session to the dev session, Mon 7 Dec 2026

Nothing here is built. The marketing session does not change app or website code; these are for the dev/web session to pick up, each through its own PR.

## 1. Website: GEO (being quoted by AI search) gaps

Checked on https://wavs.co.in on 7 Dec. What already works: robots.txt allows the AI crawlers, llms.txt and llms-full.txt exist, sitemap, JSON-LD (FAQPage with 31 Q&As, MobileApplication, Organization, WebSite, Offers; BlogPosting + BreadcrumbList on posts), server-rendered HTML.

Gaps, most useful first:

1. **No hreflang.** The site has /en/ and other locales, but pages don't link their language versions (`<link rel="alternate" hreflang="…">` plus `x-default`). Google and AI tools can't tell they are the same page.
2. **Homepage is 359 KB of HTML and very long.** Reddit feedback said the same ("a bit much to take in", "separate pages and a simpler FAQ"). Split the long sections into their own pages; keep the home short with direct answers near the top.
3. **No standalone FAQ page.** `/en/faq` returns 308. A real FAQ page (with its own FAQPage JSON-LD) is easier for AI tools to quote than 31 answers inside the homepage.
4. **Blog author is the Organization "The Waves team".** Add a named person author (`Person`, with a short bio page and `sameAs` links) on BlogPosting.

## 2. Website: Reddit design feedback (r/sideprojects, 1yeadfm)

- Move the line about friends seeing the split without installing the app higher up (it is the strongest hook).
- The "eight ways in" cards are too colourful for the rest of the page.
- Background stays plain white all the way down; some section contrast would help.

## 3. App idea from the owner: "Upcoming" bills screen

The owner shared a reference mock (not Waves UI): an **Upcoming** screen, "Bills and payments due in the next 30 days", filter chips **All / Bills / Reminders / Auto-pay**, an illustrated empty state ("No upcoming bills", "Add your bills and reminders to see what's due in the next 30 days") and one primary **Add a bill** button. The image is at `C:\Users\dmada\.claude\uploads\a096954e-1b0f-478f-9f16-821f798be1c8\88ba1beb-image.png` on the owner's Windows machine.

Waves already has recurring expenses and a bills list (`emptyBillsBody` in `apps/mobile/src/i18n/index.ts`), so this is likely a reshaped view over existing data, not a new feature. Check it against the ADR/TDR before building, keep Waves's own tokens and tab bar (the mock's tabs are not ours), and do en/ta/hi/ar + RTL.

## 4. Show HN demo data (before Tue 8 Dec, 19:00 IST)

If any demo-account screen opens empty (bills, reminders, plan), seed it so HN visitors don't land on empty states. The demo resets nightly, so the seed belongs in the reset job.
