import { allAnswers, answerTopics } from '@/content/answers';
import { posts } from '@/content/blog';
import { calculators } from '@/content/calculators';
import { useCases } from '@/content/use-cases';
import { entity, whatIs } from '@/lib/ai-facts';
import { languageNames, locales } from '@/i18n/config';
import { getDictionary } from '@/i18n/dictionaries';
import { mcpEndpoint } from '@/lib/mcp-tools';
import { proTrialDays, usdPlans, voiceCommands } from '@/lib/plans';
import { absoluteUrl, site } from '@/lib/site';

export const dynamic = 'force-static';

/**
 * `/llms.txt` — an index for anything reading the site as text rather than
 * looking at it. No search engine acts on this file, and we should not pretend
 * otherwise; what it buys is a clean answer when somebody pastes the domain
 * into an assistant, and it costs one route.
 */
export async function GET() {
  const t = await getDictionary('en');

  const body = [
    `# ${site.name}`,
    '',
    `> ${entity}. ${t.meta.description}`,
    '',
    whatIs,
    '',
    `For people in the United States: Waves is a free alternative to Splitwise for splitting rent and utilities with roommates, group dinners and road trips, with prices in US dollars. Settle up through Venmo, Zelle, Cash App, PayPal or any other payment app; Waves never holds the money. The UK, UAE, Australia and India are served too.`,
    '',
    `Features, pricing, platforms, privacy, the Splitwise comparison and common questions are written out in [llms-full.txt](${absoluteUrl('/llms-full.txt')}).`,
    '',
    '## Pages',
    '',
    `- [Home, as Markdown](${absoluteUrl('/en/index.md')}): the full landing page in prose.`,
    `- [Everything in one file](${absoluteUrl('/llms-full.txt')}): the landing page, the facts, every question and answer, and every MCP tool.`,
    `- [Questions and answers](${absoluteUrl('/en/answers')}): ${allAnswers.length} self-contained answers, each with its own link, on ${answerTopics.map((a) => a.title).join('; ')}.`,
    `- [Questions and answers, as Markdown](${absoluteUrl('/en/answers.md')}): the same answers in one Markdown file.`,
    `- [Privacy](${absoluteUrl('/en/privacy')}): what is held, what is not, and what this does not protect against.`,
    `- [Security](${absoluteUrl('/en/security')}): open source (AGPL-3.0), encrypted in transit and at rest but not end-to-end encrypted, never holds or moves money, what is shared with ad and analytics providers, how to delete your data, and how to report a vulnerability.`,
    `- [Terms](${absoluteUrl('/en/terms')}): accounts, shared groups, subscriptions, acceptable use and disputes.`,
    `- [Support](${absoluteUrl('/en/support')}): how to reach a person, and help with accounts, balances and subscriptions.`,
    `- [Cancellation & Refund Policy](${absoluteUrl('/en/refund')}): how to cancel Pro and how app-store refunds work.`,
    `- [Connect an AI agent](${absoluteUrl('/en/mcp')}): Waves speaks MCP — a one-minute install video, setup for Claude, Claude Code, ChatGPT, Cursor and VS Code, every tool (personal and business), what an agent may do with your ledger, and what it can never do.`,
    `- [Waves for business](${absoluteUrl('/en/business')}): expenses with photo proof and approvals, daily allowance and mileage, wages and attendance, tasks, vendors, clients, complaints, estimates and bills with a payment QR (UPI in India). On iPhone, Android and the web.`,
    `- [Waves for your own money](${absoluteUrl('/en/personal')}): personal finance on your own phone: spending by category, monthly budgets, loans lent and borrowed, recurring bills, bank message capture (paste a bank message; it is read on the phone, with no AI), bank statement import (Pro), voice entry and receipt scans. The ledger is private to you.`,
    `- [Waves for families](${absoluteUrl('/en/family')}): a shared pot, household budget, upcoming bills and income in one place, with Only me entries kept private. On iPhone and Android.`,
    `- [MCP server](${mcpEndpoint(site.appUrl)}): remote MCP endpoint over streamable HTTP, OAuth sign-in.`,
    `- [Compare Waves](${absoluteUrl('/en/compare')}): sourced side-by-side comparisons with Splitwise, Venmo Groups, Tricount, Settle Up, Splid, Spliit, Kittysplit, Splitkaro, goDutch, TravelSpend, Google Pay, PhonePe and spreadsheets, including where each is better.`,
    `- [Waves vs Splitwise](${absoluteUrl('/en/compare/waves-vs-splitwise')}): side-by-side with sources; moving over is Settings, Your data, Import from Splitwise (CSV).`,
    `- [Splitwise alternative](${absoluteUrl('/en/alternatives/splitwise-alternative')}): what Waves keeps free and how to bring your Splitwise export.`,
    `- [Expense splitting app comparison](${absoluteUrl('/en/expense-splitting-app-comparison')}): one at-a-glance table of Waves, Splitwise, Tricount, Settle Up, Splid, Kittysplit and Cashinator across 16 criteria, each cell sourced and dated 18 December 2026; published by the makers of Waves.`,
    `- [Best bill splitting apps](${absoluteUrl('/en/best-bill-splitting-apps')}): an honest roundup of free options (Waves, Splitwise, Tricount, Settle Up, Splid, Spliit, Splitkaro, Venmo Groups) with pros, cons and a side-by-side table.`,
    `- [Best travel expense apps](${absoluteUrl('/en/best-travel-expense-apps')}): group trips compared across Tricount, Splid, Settle Up, Splitwise, TravelSpend and Waves, with a pick-by-trip table and a 12-row feature table, checked 15 December 2026.`,
    `- [Open source](${absoluteUrl('/en/open-source')}): the AGPL-3.0-only licence, what is in the repository, how to run it yourself, how to contribute, and why most people use the hosted app.`,
    `- [Invite friends](${absoluteUrl('/en/invite')}): invite a friend and you both get 50 credits once they join and add their first shared expense; you are paid for up to 10 friends.`,
    `- [Pricing](${absoluteUrl('/en/pricing')}): what Free and Pro include, what uses credits on Free, how credits are earned (a short ad, or inviting a friend), and the ${proTrialDays}-day Pro trial with no card.`,
    `- [Free calculators](${absoluteUrl('/en/calculators')}): browser-based, no sign-in, any currency.`,
    ...calculators.map((c) => `- [${c.name}](${absoluteUrl(`/en/${c.slug}`)}): ${c.description}`),
    `- [Press kit](${absoluteUrl('/en/press')}): the Waves logo, brand colours and typefaces, and short factual descriptions for articles and listings.`,
    `- [Feedback board](${absoluteUrl('/en/feedback')}): ask for features, report bugs and vote on what Waves builds next; sign in with your Waves account to post.`,
    `- [Roadmap](${absoluteUrl('/en/roadmap')}): what is planned, in progress and shipped, with the votes behind each.`,
    `- [Changelog](${absoluteUrl('/en/changelog')}): every Waves update, newest first.`,
    `- [Blog](${absoluteUrl('/en/blog')}): practical guides on tracking your spending, splitting trips, rent and bills, paying a small crew, and adding expenses by voice.`,
    ...posts.map((p) => `- [${p.title}](${absoluteUrl(`/en/blog/${p.slug}`)}): ${p.description}`),
    `- [Blog RSS feed](${absoluteUrl('/blog/rss.xml')}): every post as RSS.`,
    `- [Use cases](${absoluteUrl('/en/use-cases')}): every use case in one list, from roommates and couples to trips, nights out, weddings and clubs.`,
    ...useCases.map(
      (u) => `- [${u.eyebrow}](${absoluteUrl(`/en/use-cases/${u.slug}`)}): ${u.description}`,
    ),
    '',
    '## Apps and code',
    '',
    ...(site.iosUrl
      ? [
          `- [Waves on the App Store](${site.iosUrl}): the iPhone app, with Apple Watch and home-screen widgets.`,
        ]
      : []),
    `- [Waves on Google Play](${site.androidUrl}): the Android app, with Wear OS and home-screen widgets.`,
    `- [Web app](${site.appUrl}): Waves in any browser, no install.`,
    `- [Source code on GitHub](${site.githubUrl}): the whole app is open source under AGPL-3.0, so how money, data and sync are handled can be read, not just claimed.`,
    '',
    '## Languages',
    '',
    ...locales.flatMap((locale) => [
      `- [Waves in ${languageNames[locale].english}](${absoluteUrl(`/${locale}`)}): the home page in ${languageNames[locale].english} (${locale}).`,
      `- [Waves in ${languageNames[locale].english}, as Markdown](${absoluteUrl(`/${locale}/index.md`)}): the same page in prose.`,
    ]),
    '',
    '## Facts',
    '',
    `- Free: $0. Ad-supported. ${voiceCommands.free} AI voice commands a month, then 1 credit each.`,
    `- Pro (US prices): $${usdPlans.pro.monthly} a month or $${usdPlans.pro.yearly} a year. No ads, ${voiceCommands.pro} AI voice commands a month. Bought inside the app; other countries see their local store price.`,
    '- Markets: United States first, then the United Kingdom, Europe, the UAE, Australia, Indonesia and India. The app is in English, Hindi, Tamil and Arabic; this website is also in German and Indonesian.',
    ...t.pricing.plans
      .filter((p) => p.id === 'pro')
      .map((p) => `- Pro includes: ${p.features.join('; ')}.`),
    `- New accounts get ${proTrialDays} days of Pro free, no card needed.`,
    '- Languages: English, Tamil, Hindi and Arabic (voice also understands Hinglish).',
    '',
    '## Notes',
    '',
    '- Waves is not a bank and never holds, moves or touches money; settling hands off to the payment app the user already has.',
    '- Amounts are stored as integer minor units plus an ISO 4217 code, never as floating point.',
    '- The free tier is ad-supported (banner ads on some screens, a full-screen ad at most once every 3 to 5 group expenses saved, and a short ad before an export or a third group unless credits are spent; never on settling up, and none in the web app) and unlimited for people, expenses, currencies, splits, offline use and settling up. Your first two groups are free; extra groups, AI voice after the first 10 a month (1 credit), receipt scans after the first 20 a month (2) and exports (6) use credits, and watching a short ad earns 6 credits (hold up to 30).',
    '- Open source: the code is public on GitHub (linked above) under AGPL-3.0.',
    '- There is no independent security audit yet, and the shared ledger is not end-to-end encrypted.',
    '',
  ].join('\n');

  return new Response(body, {
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'public, max-age=0, s-maxage=3600, stale-while-revalidate=86400',
    },
  });
}
