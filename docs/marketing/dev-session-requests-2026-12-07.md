# Requests from the marketing session to the dev session, Mon 7 Dec 2026

Nothing here is built. The marketing session does not change app or website code; these are for the dev/web session to pick up, each through its own PR.

## 1. Website: GEO (being quoted by AI search) gaps

Checked on https://wavs.co.in on 7 Dec. What already works: robots.txt allows the AI crawlers, llms.txt and llms-full.txt exist, sitemap, JSON-LD (FAQPage with 31 Q&As, MobileApplication, Organization, WebSite, Offers; BlogPosting + BreadcrumbList on posts), server-rendered HTML.

Gaps, most useful first:

1. ~~**No hreflang.**~~ Checked again on 8 Dec: hreflang is already there. `website/src/lib/site.ts` builds the map (`hreflangLanguages`, with `x-default`), and the live https://wavs.co.in/en serves `<link rel="alternate" hrefLang="…">` tags. Nothing to build. Any inner page missing them should be checked in the rendered HTML before starting a second implementation.
2. **Homepage is 359 KB of HTML and very long.** Reddit feedback said the same ("a bit much to take in", "separate pages and a simpler FAQ"). Split the long sections into their own pages; keep the home short with direct answers near the top.
3. **No standalone FAQ page.** `/en/faq` returns 308. A real FAQ page (with its own FAQPage JSON-LD) is easier for AI tools to quote than 31 answers inside the homepage.
4. **Blog author is the Organization "The Waves team".** Add a named person author (`Person`, with a short bio page and `sameAs` links) on BlogPosting.

## 2. Website: Reddit design feedback (r/sideprojects, 1yeadfm)

- Move the line about friends seeing the split without installing the app higher up (it is the strongest hook).
- The "eight ways in" cards are too colourful for the rest of the page.
- Background stays plain white all the way down; some section contrast would help.

## 3. App idea from the owner: "Upcoming" bills screen

The owner shared a reference mock (not Waves UI): an **Upcoming** screen, "Bills and payments due in the next 30 days", filter chips **All / Bills / Reminders / Auto-pay**, an illustrated empty state ("No upcoming bills", "Add your bills and reminders to see what's due in the next 30 days") and one primary **Add a bill** button. The image is only on the owner's machine. Ask the owner for it before starting, so whoever builds this can see it.

Waves already has recurring expenses and a bills list (`emptyBillsBody` in `apps/mobile/src/i18n/index.ts`), so this is likely a reshaped view over existing data, not a new feature. Check it against the ADR/TDR before building, keep Waves's own tokens and tab bar (the mock's tabs are not ours), and do en/ta/hi/ar + RTL.

## 4. Show HN demo data (before Tue 8 Dec, 19:00 IST)

If any demo-account screen opens empty (bills, reminders, plan), seed it so HN visitors don't land on empty states. The demo resets nightly, so the seed belongs in the reset job.

The reset runs at 02:00 IST. A seed change that lands later on 8 Dec would not run until after the 19:00 deadline. So once the change is merged, run the "Demo reset" workflow by hand (`.github/workflows/demo-hn-reset.yml`, `gh workflow run demo-hn-reset.yml`), then open the demo screens to check them.
