# Product

<!-- impeccable:product-schema 1 -->

## Platform

adaptive

One Expo app on iOS and Android, sharing the Waves design (DESIGN.md) and respecting each OS's own conventions: iOS sheets and back gestures, Android back and menus. A web app (`apps/web`, Next.js) and an admin console (`apps/admin`) sit beside it.

## Users

Two audiences, weighted equally. When a design choice helps one at the other's expense, it is a product decision, not a default.

- **Small businesses:** owners and their teams (contractors, agencies, shops, lorry owners) running crew expenses, wages, advances and bata, vendors, clients and approvals. Employees see their own entries; owners see everything. Often used on a site or on the move, one-handed.
- **Groups splitting money:** friends, flatmates, trips, couples and families splitting expenses and settling up. A family or couple can act as one member inside a bigger group.

Both audiences include people who are not confident with apps. The bar is "granny-simple".

## Product Purpose

Waves makes money between people simple: record it in seconds (typed, spoken, scanned from a receipt or imported from a bank statement), see who owes what, and settle with a deep link to the payment app people already use. Success means people keep logging every day without being asked, and every balance is trusted.

## Positioning

"WhatsApp for finance", leading with business: dead simple money for teams and crews first, with the same app splitting money between friends, families and couples. Talk or type an expense; families act as one; the ledger is unlimited and free, paid for by ads and Pro rather than a paywall on everyday use. Global-first, with India leading.

## Operating Context

- Markets: India first, then the US, UK, UAE and Australia. Every feature is generic at its core, with regional hints (UPI in India, PayPal / PayID elsewhere). Never India-only.
- Languages: English, Hindi, Tamil and Arabic (right-to-left).
- Works offline: entries queue on the phone and sync later.
- Surfaces beyond the app: home-screen widgets, a watch app, an iOS App Clip, voice capture, and an AI-assistant connector (MCP) with view-only and spending limits.
- In the UI, the business mode is called "Business", never "Company". The brand is "Waves".

## Capabilities and Constraints

- Tiers: Free and Pro (₹79/month, ₹699/year; local prices elsewhere). Plus is retired.
- Ads pay for the free tier. They never sit inside core money flows, and an ad gate that fails to load blocks, it does not let the action through.
- Every amount is stored in ISO-4217 minor units, and any group can hold several currencies.
- The architecture ADRs (`waves-adr.md`) are binding. If code and an ADR disagree, the ADR wins.
- Flows stay on one screen: no route jumps mid-flow, one question at a time.

## Brand Commitments

- Name: Waves. Social handles: @waves_app_hq on X and Instagram, @waves_app on YouTube.
- Voice: calm, plain, professional. Lead with the problem the person has, not with the founder.
- Founder story: Waves exists because splitting apps made you type everything and capped you per day, and because a family should be able to act as one member.

## Evidence on Hand

- Live store listings: App Store (id6813446645) and Google Play (`app.waves.mobile`).
- Store screenshots and frames: `infra/art/store-screenshots/2026-12/`.
- Testing credits: BrowserStack (open-source programme).
- No customer testimonials, case studies or published usage numbers exist yet. Do not invent any.

## Product Principles

1. **Simplicity beats features.** Progressive disclosure: the everyday path is obvious, and power lives one tap deeper.
2. **Trust the numbers.** A balance that could be wrong is worse than a missing feature. Money maths is exact and never silently drops data.
3. **One standard.** One list style, one card, one header and one ⋮ menu across the app. No per-screen variations.
4. **Global core, local hints.** Nothing is designed for one country only.
5. **Never blame the person.** No "server refused" errors: prevent the problem in the app, retry quietly, and explain only when the person must act.

## Accessibility & Inclusion

- Full right-to-left support for Arabic: directional icons flip, and layouts mirror.
- Designed for people who are not confident with technology. Large, clear targets, plain words and one decision per screen.
