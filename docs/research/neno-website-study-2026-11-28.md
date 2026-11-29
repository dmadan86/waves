# neno.co website study (2026-11-28)

Method: WebFetch of https://www.neno.co/, Playwright at 1440x900 and 390x844 with scroll-through, computed-style and head inspection. Reference screenshots (internal only) in docs/research/neno/ (d-* desktop, m-* mobile). Nothing from neno is reused: this documents the experience pattern only.

## Information architecture and section order

1. Announcement bar (slim, brand-colour, one link to a lead-magnet assessment).
2. Header: logo left, 4-5 text links (Solutions, About, Pricing, Reviews, Resources), language picker, Log in (text), Get started (filled pill). Dark translucent over the hero, becomes solid and stays sticky on scroll.
3. Hero: full-bleed looping video/photo behind a dark scrim, centred two-line h1 (72/72 px, weight 400, white), 20px two-sentence sub, ratings row (Google 5.0, Trustpilot 4.8), two pills (white secondary "Pricing", blue primary "Book demo").
4. Trust: "Trusted by 400+ businesses", an auto-scrolling logo marquee on the dark ground.
5. Stats band (light): answer-style h2 plus 4 big-number columns separated by hairlines, then a "Featured in" press marquee.
6. Overview "Everything you need": h2 two-liner left-aligned, short paragraph, segmented toggle (Services / Products) switching a row of 3 cards. Each card = a pastel-lavender panel holding a floating UI fragment (balance, payroll, etc.) plus title, blurb, "Learn more".
7. Process (dark, scroll-driven): h2 "Smart automation that saves you up to" followed by a huge counter that counts up as it scrolls into view; below, 4 step cards stacked, each a rounded 1px-border box with a number dot that fills as the section scrolls.
8. Product showcase (dark): large UI mock panels (cash flow, bills list with flags) offset against rounded photography.
9. Security (light, 2 columns): mono eyebrow, h2, paragraph, ghost pill to trust centre, certification badges; right column three icon + title + text rows separated by hairlines.
10. Testimonials grid (cards: headline, quote, name, company).
11. FAQ accordion: six question-as-h3 items.
12. Closing CTA: one-line h2 pair and a single primary button.
13. Blog preview: 3 cards (tag, title, excerpt, date, read time) and See all.
14. Footer: 4-6 link columns (Company, Services, Products, Pricing, Resources, Legal), contact lines, certification badges.

## Rhythm and visual system

- Alternates dark and light full-width bands: dark hero, light stats/overview, dark process + showcase, light security/testimonials/FAQ, dark footer-ish CTA. The alternation gives scroll "chapters".
- Type: one variable grotesk (Uncut Sans) at weight 400 everywhere (no heavy weights), mono (Roboto Mono 12px, uppercase, tracked) only for eyebrows. h1 72/72, h2 40/44, body 15-16/22, small 14/21. Tight line-height on headings, generous body.
- Colour: near-black #0A0A0A, ink #111826, muted #4D5761 and #6C727E, cool tinted backgrounds (#F7FAFF), one saturated blue accent for primary actions. Cards use soft pastel panels rather than shadows.
- Spacing: ~120-160px vertical padding between sections, 60px side gutters at 1440 with a ~1320px max width, cards 24px radius, pills fully round.
- Product shown as flat HTML-like UI fragments floating on pastel panels, never as phone frames; photography only for warmth.

## Motion

- Hero background video (muted, loop), logo marquees (continuous linear), counter count-up on scroll, scroll-driven fill of step dots, toggle swaps cards, hover lifts on cards. Entrances are subtle fades/translate. Triggers are viewport entry; no heavy parallax.

## CTAs and social proof

- Primary action repeated: header pill, hero, closing band, between sections. Secondary is a white or ghost pill. Proof appears immediately under the hero (ratings, count of customers, logos), again as stats, press, and a testimonials grid.

## Performance

- Framer-built: images served as resized SVG/WebP with width params, mostly `loading=auto`; hero is video. Cookie banner overlaps the first viewport (a polish negative). Page is mostly client rendered.

## SEO / AI

- Title + description present, canonical present, OG + Twitter (summary_large_image) present, 3 JSON-LD blocks. No evident FAQPage or llms.txt in content. Headings: one h1, h2 per section, h3 for FAQ/steps. Footer exposes a deep link tree (services, products, resources).
- Gaps Waves should beat: hreflang per locale, FAQPage + SoftwareApplication offers + BreadcrumbList, llms.txt/llms-full.txt, explicit AI-crawler policy, server-rendered everything.

## What Waves adopts (original expression)

Announcement strip, transparent-to-solid sticky header with pill CTAs, a hero with stacked product UI instead of video, proof row, stats band with count-up, tabbed overview cards on tinted panels, a scroll-driven "how it works" with filling step markers, security/privacy two-column, FAQ accordion with FAQPage JSON-LD, one closing CTA, rich footer. Waves blue (#0A66C2 family), Waves copy, real app screenshots.
