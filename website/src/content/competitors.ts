/**
 * Everything the /compare pages say, in one place. The pages are generated from
 * this file, so a fact is edited once.
 *
 * Rules for editing:
 *   - A competitor fact needs a source in `sources` and a row in
 *     docs/competitors/research.md. If it is not sourced, it is not here.
 *   - "Not listed" means we did not find it in the sources we checked. It does
 *     not claim the product lacks it.
 *   - Waves facts mirror en.json, docs/pricing.md and the app. Pro-only things
 *     say so.
 *   - No superlatives ("best", "#1"), no logos: names in text only.
 */

/** true renders a tick, false a cross, a string renders as text. */
export type Cell = boolean | string;

export type Row = { feature: string; waves: Cell; them: Cell };
export type Source = { label: string; url: string };
export type Faq = { q: string; a: string };

export type Competitor = {
  heroTicks?: string[];
  heroChip?: string;
  slug: string;
  /** When this competitor's facts were last checked; defaults to CHECKED_ON. */
  checkedOn?: string;
  name: string;
  /** Second line of the H1, after "Waves vs {name}": what sets the two apart, unique per page. */
  h1Tail: string;
  /** One line for the /compare index. */
  blurb: string;
  /** <title>, 60 characters or fewer. */
  seoTitle: string;
  /** Meta description, 155 characters or fewer. */
  seoDescription: string;
  /** Exactly two lines, shown under the H1. */
  summary: [string, string];
  rows: Row[];
  switchReasons: { title: string; body: string }[];
  theyAreBetter: { title: string; body: string }[];
  move: { title: string; steps: string[] };
  faq: Faq[];
  sources: Source[];
};

/** When the competitor facts were last checked. */
export const CHECKED_ON = '25 October 2026';
export const CHECKED_MONTH = 'October 2026';

export const disclaimerFor = (date: string) =>
  `Competitor details from their public sites and app-store listings as of ${date}; trademarks belong to their owners. "Not listed" means we did not find it in the sources we checked, not that it is missing. Plans and prices change, so check their site before you decide.`;

export const disclaimer = disclaimerFor(CHECKED_ON);

/** The date this competitor's facts were checked, e.g. "25 October 2026". */
export const checkedOnOf = (c: Competitor) => c.checkedOn ?? CHECKED_ON;
/** Month and year only, e.g. "October 2026". */
export const checkedMonthOf = (c: Competitor) => checkedOnOf(c).replace(/^\d+ /, '');

const NL = 'Not listed';

/**
 * The group-limit wording. false: "first 2 groups free, then 6 credits" (what is live). true: the
 * "No limit ... groups" wording, only once the owner turns the server flag group_create_gate OFF and
 * approves it. The other "first 2 groups" copy (answers.ts, ai-facts.ts, llms.txt, terms, privacy,
 * the pricing dictionaries) is separate and must change with it.
 */
export const GROUPS_FREE = false;

const W_LIMITS_NO_GROUP_LIMIT =
  'No limit on people, expenses, currencies, splits or groups. Every group is free';
const W_LIMITS_TWO_GROUPS =
  'No limit on people, expenses, currencies or splits. The first 2 groups are free; each extra group costs 6 credits on Free';

/** Waves cells reused across pages so a change is made once. */
export const W = {
  price:
    'Free forever. Pro is $1.49/month or $13.99/year in the US; other countries priced in the app store',
  limits: GROUPS_FREE ? W_LIMITS_NO_GROUP_LIMIT : W_LIMITS_TWO_GROUPS,
  ads: 'Free is ad-supported: banner ads on some screens, and short ads you can watch for credits. Pro: no ads',
  offline: 'Yes, every expense is saved on the phone first and syncs later',
  currency: 'Every ISO 4217 currency, free. Fix the rate per bill, person or trip',
  receipts: 'Yes: 20 scans a month on Free, then 2 credits a scan; 300 a month on Pro',
  voice:
    'English, Hindi, Tamil, Arabic and Hinglish: 10 AI commands a month on Free, then 1 credit each; 100 a month on Pro',
  upi: 'Opens your payment app with the exact amount: a Cash App or PayPal link, or UPI in India. For Venmo, Zelle, PayNow, Pix and others it shows the payee details to copy. Waves never holds money',
  export: 'JSON, CSV and PDF. On Free an export costs 6 credits',
  signup: 'Join a group from a link in a browser or the app; joining needs a free account',
  languages: 'English, Hindi, Tamil and Arabic (right to left)',
  platforms: 'iPhone, Android and web',
  privacy: 'Never sold. The shared ledger is on our server and is not end-to-end encrypted',
  families: 'Yes: split by family with per-family amounts',
} as const;

const moveSplitwise = {
  title: 'Move from Splitwise to Waves',
  steps: [
    'In Splitwise, export the group you want to bring over as a CSV file (see Splitwise help for where the export lives).',
    'In Waves, open Settings, then Your data, then Import from Splitwise, and pick the file.',
    'Match each name in the file to a person in Waves. The preview shows what will be created before anything is saved.',
    'Check the balances. They carry over to the paisa. Splitwise files do not record who paid on each row, so Waves reconstructs the payer and tells you so in the preview.',
  ],
};

const moveGeneric = (name: string): Competitor['move'] => ({
  title: `Move from ${name} to Waves`,
  steps: [
    `Waves has no one-tap import from ${name}, but it can import a CSV or spreadsheet. If ${name} lets you export your group as one, download it.`,
    'In Waves, create a group, open it and choose Import. Waves reads the columns, you match each name to a person, and you review every row before anything is saved. Results depend on the file, so check the totals.',
    `No export? Create the group, add the same people and start from today's balances, one expense per person. Waves exports its own data as JSON, CSV or PDF at any time.`,
  ],
});

export const competitors: Competitor[] = [
  {
    slug: 'splitwise',
    heroTicks: [
      'No daily limits',
      'Free forever plan',
      'Settle in any payment app',
      'Works globally',
    ],
    heroChip: 'No daily limits',
    name: 'Splitwise',
    h1Tail: 'No daily cap on new expenses.',
    blurb:
      'A widely used splitter. Daily limit on the free plan, Pro for scanning and currency conversion.',
    seoTitle: 'Waves vs Splitwise: Pro price, free limits, features',
    seoDescription:
      'Waves and Splitwise compared: Splitwise Pro price, free-plan limits, ads, receipt scanning, offline, currencies and payments, plus where Splitwise wins.',
    summary: [
      'Splitwise is a widely used expense splitter, with about 29K ratings on the iOS App Store. Its free plan has a daily limit on new expenses, and scanning and currency conversion are on Pro.',
      'Waves keeps people, expenses and currencies unlimited on Free, includes export, works offline first, and adds payment hand-off (Venmo, Zelle, Cash App, UPI) and voice entry in four languages. It is newer and smaller.',
    ],
    rows: [
      {
        feature: 'Free plan limits',
        waves: W.limits,
        them: 'A daily limit on new expenses (exact count not verified); Pro removes it',
      },
      {
        feature: 'Price',
        waves: W.price,
        them: 'Pro is a paid subscription; store prices vary by country',
      },
      { feature: 'Ads', waves: W.ads, them: 'Pro is described as ad-free' },
      { feature: 'Works offline', waves: true, them: 'Yes, offline mode with cloud sync' },
      {
        feature: 'Multi-currency',
        waves: W.currency,
        them: '100+ currencies; automatic conversion is Pro',
      },
      { feature: 'Receipt scanning', waves: W.receipts, them: 'Pro only' },
      { feature: 'Voice entry', waves: W.voice, them: NL },
      { feature: 'Payment hand-off (Venmo, Zelle, UPI)', waves: W.upi, them: NL },
      { feature: 'Data export', waves: W.export, them: 'CSV; JSON backup on Pro' },
      { feature: 'Languages', waves: W.languages, them: '12 on iOS, no Indian language listed' },
      { feature: 'Platforms', waves: W.platforms, them: 'iOS, Android and web' },
      { feature: 'Family splits', waves: W.families, them: NL },
    ],
    switchReasons: [
      {
        title: 'No daily cap on Free',
        body: 'Add as many expenses as the day needs. People, expenses and currencies are unlimited on Waves Free.',
      },
      {
        title: 'Scan and convert without paying',
        body: 'Currency handling is free, and Free scans 20 receipts a month, then 2 credits each. On Splitwise, scanning and automatic conversion sit behind Pro.',
      },
      {
        title: 'Built for everywhere, including the US',
        body: 'Waves works in any currency and offline, hands the exact amount to your payment app, and also understands voice entry in Hindi, Tamil, Arabic and Hinglish.',
      },
      {
        title: 'Ads stay off settling up',
        body: 'Free is ad-supported: banner ads show on some screens, and you can watch a short ad to earn credits for scans, voice and exports. No ad ever sits on the settle-up screen. Pro has no ads.',
      },
    ],
    theyAreBetter: [
      {
        title: 'Reach and track record',
        body: 'Your friends may already have Splitwise. Waves is newer and smaller, so expect a shorter track record.',
      },
      {
        title: 'Card transaction import',
        body: 'Splitwise Pro can import card transactions in the US. Waves has no bank or card feed.',
      },
      {
        title: 'More app languages in Europe and Asia',
        body: 'Its app lists 12 languages. Waves has four: English, Hindi, Tamil and Arabic.',
      },
    ],
    move: moveSplitwise,
    faq: [
      {
        q: 'Is Waves a good Splitwise alternative?',
        a: 'If you want unlimited expenses on a free plan, offline-first entry, payment hand-off and voice entry in several languages, Waves is worth trying. If your group already lives in Splitwise and nobody wants to move, staying is a fair choice.',
      },
      {
        q: 'Can I import my Splitwise data into Waves?',
        a: 'Yes. Export your Splitwise group as a CSV and use Import from Splitwise under Settings, Your data. Balances carry over; the payer on each row is reconstructed because Splitwise files do not record it, and Waves tells you that in the preview.',
      },
      {
        q: 'Does Waves have a daily expense limit?',
        a: 'No. People, expenses and currencies are unlimited on Free. Credits cover AI voice after the first 10 a month (1), receipt scans after the first 20 a month (2), exports (6) and extra groups after the first 2 (6). Pro is ad-free with 100 AI voice commands and 300 scans a month.',
      },
      {
        q: 'Does everyone in my group have to switch?',
        a: 'No. Invite them by link or QR code. They open it in a browser or the app and make a free account to join; there is no guest mode.',
      },
      {
        q: 'How much does Waves Pro cost compared with Splitwise Pro?',
        a: 'Waves Pro is $1.49 a month or $13.99 a year in the US, and other countries are priced by the app stores. Splitwise Pro prices vary by country in the app stores, so compare the price your store shows.',
      },
      {
        q: 'Does Waves show ads?',
        a: 'Free is ad-supported: banner ads show on some screens, and you can watch a short ad for 6 credits towards scans, voice and exports. Pro has no ads.',
      },
    ],
    sources: [
      { label: 'Splitwise home page', url: 'https://www.splitwise.com' },
      { label: 'Splitwise Pro page', url: 'https://www.splitwise.com/pro' },
      {
        label: 'Splitwise: why am I seeing an expense limit',
        url: 'https://feedback.splitwise.com/knowledgebase/articles/2010350-why-am-i-seeing-an-expense-limit',
      },
      {
        label: 'Splitwise on the App Store',
        url: 'https://apps.apple.com/us/app/splitwise/id458023433',
      },
    ],
  },
  {
    slug: 'venmo',
    name: 'Venmo Groups',
    h1Tail: 'Any currency, any payment app.',
    blurb: 'Groups inside the US payments app. Up to 30 members, Venmo account required.',
    seoTitle: 'Waves vs Venmo Groups: shared expenses compared',
    seoDescription:
      'Waves vs Venmo Groups: members, accounts, currencies, offline, receipt scanning, voice and export, with where Venmo is more convenient for US friends.',
    summary: [
      'Venmo Groups tracks ongoing shared expenses inside Venmo, with up to 30 members, and settles in the Venmo app.',
      'Waves works outside one payments network, in any currency and offline, and lists Venmo as one of many ways to pay.',
    ],
    rows: [
      {
        feature: 'What it is',
        waves: 'A dedicated expense-splitting app',
        them: 'A feature inside a payments app',
      },
      { feature: 'Account', waves: W.signup, them: 'Venmo account required' },
      { feature: 'Group size', waves: 'No limit on people', them: 'Up to 30 members' },
      { feature: 'Settling up', waves: W.upi, them: 'Settle in Venmo' },
      { feature: 'Multi-currency', waves: W.currency, them: NL },
      { feature: 'Works offline', waves: true, them: NL },
      { feature: 'Receipt scanning', waves: W.receipts, them: NL },
      { feature: 'Voice entry', waves: W.voice, them: NL },
      { feature: 'Languages', waves: W.languages, them: 'English only on iOS' },
      { feature: 'Privacy', waves: W.privacy, them: 'Group activity is visible to group members' },
    ],
    switchReasons: [
      {
        title: 'Not tied to one network',
        body: 'Your friends can pay by Venmo, PayPal, a bank transfer or UPI; Waves shows what is owed and the payee details for the method you pick.',
      },
      {
        title: 'International groups',
        body: 'Any currency, any country. Venmo Groups is part of the Venmo app.',
      },
      {
        title: 'Offline and scanning',
        body: 'Add expenses with no signal; scan receipts and speak them when you are online.',
      },
    ],
    theyAreBetter: [
      {
        title: 'Pay in the same app',
        body: 'If everyone has Venmo, tracking and paying in one place is the smoothest path.',
      },
      {
        title: 'No extra app',
        body: 'If everyone in the group already has Venmo, there is nothing new to install.',
      },
    ],
    move: {
      title: 'Use Waves alongside Venmo',
      steps: [
        'Create a group in Waves and add the same people.',
        'Add expenses as they happen.',
        'To settle, pick Venmo as the payment method in Waves. It shows the payee details to copy into Venmo; Waves does not open Venmo for you.',
      ],
    },
    faq: [
      {
        q: 'Does Waves replace Venmo?',
        a: 'No. Waves tracks and splits; payments happen in Venmo or whichever app you pick.',
      },
      {
        q: 'Does Waves work in the US?',
        a: 'Yes, it supports USD. For Venmo it shows the payee details to copy, and for PayPal it opens a payment link. Waves never holds the money.',
      },
      {
        q: 'Do my friends need Waves?',
        a: 'They join from a link in a browser or the app, with a free account.',
      },
    ],
    sources: [
      { label: 'Venmo: start sending and receiving', url: 'https://venmo.com/send-receive/start' },
      {
        label: 'Venmo help: group members',
        url: 'https://help.venmo.com/cs/articles/adding-or-removing-members-for-a-group-vhel153',
      },
      {
        label: 'Venmo Groups launch coverage (Nov 2023)',
        url: 'https://www.fox32chicago.com/news/venmo-groups-splitwise-alternative-bill-calculator',
      },
    ],
  },
  {
    slug: 'tricount',
    name: 'Tricount',
    h1Tail: 'Add receipt scans, voice and export.',
    blurb:
      'Free with no ads or daily cap, no sign-up to try. Premium and in-app export were retired.',
    seoTitle: 'Waves vs Tricount: features, export, languages',
    seoDescription:
      'Waves and Tricount compared: price, ads, offline, receipt scanning, voice, UPI, export and languages. Includes where Tricount is the simpler choice.',
    summary: [
      'Tricount is free with no ads or daily expense cap, and you can try it without signing up. It is a simple, well-liked splitter on iOS and Android.',
      'Waves adds receipt scanning, voice entry, UPI hand-off and built-in export, at the cost of a paid Pro tier for the heavier features.',
    ],
    rows: [
      { feature: 'Price', waves: W.price, them: 'Free. Its former Premium plan has been retired' },
      { feature: 'Ads and limits', waves: W.ads, them: 'No ads, no daily expense cap' },
      { feature: 'Works offline', waves: true, them: 'Yes, with later sync' },
      { feature: 'Multi-currency', waves: W.currency, them: 'Yes, with conversion' },
      {
        feature: 'Receipt scanning',
        waves: W.receipts,
        them: 'Receipt photo attachments; scanning not listed',
      },
      { feature: 'Voice entry', waves: W.voice, them: NL },
      { feature: 'Payment hand-off (Venmo, Zelle, UPI)', waves: W.upi, them: NL },
      {
        feature: 'Data export',
        waves: W.export,
        them: 'In-app CSV/PDF export was removed with Premium; ask support',
      },
      { feature: 'Sign-up', waves: W.signup, them: 'You can try it without signing up' },
      { feature: 'Languages', waves: W.languages, them: '37 on iOS, including Hindi' },
      { feature: 'Platforms', waves: W.platforms, them: 'iOS and Android' },
    ],
    switchReasons: [
      {
        title: 'Export you control',
        body: 'Waves exports JSON, CSV and PDF from the app, and a Free export costs 6 credits. Tricount removed in-app CSV and PDF export when it retired Premium.',
      },
      {
        title: 'Scan and speak',
        body: 'Point the camera at a bill or say it in your language. Tricount lists receipt photo attachments but not scanning or voice.',
      },
      {
        title: 'UPI hand-off',
        body: 'Waves opens your UPI app with the exact amount to settle. We did not find a UPI hand-off listed for Tricount.',
      },
      {
        title: 'Tamil and Arabic',
        body: 'Waves is available in Tamil and Arabic, with full right-to-left layout.',
      },
    ],
    theyAreBetter: [
      {
        title: 'Fewer limits to think about',
        body: 'Tricount is free, with no ads and no daily cap. Waves Free is ad-supported: scanning, AI voice, exports and extra groups cost credits, and Pro costs money.',
      },
      { title: 'More languages', body: 'Tricount lists 37 languages on iOS. Waves has four.' },
      {
        title: 'Nothing to learn',
        body: 'If all you want is a quick tab for one trip, Tricount is very light. Waves does more, so there is more to look at.',
      },
    ],
    move: moveGeneric('Tricount'),
    faq: [
      {
        q: 'Is Waves free like Tricount?',
        a: 'The core of Waves is free forever: unlimited people, expenses and currencies. Pro ($1.49 a month in the US) removes ads and adds 100 AI voice commands and 300 scans a month, on up to 3 devices.',
      },
      {
        q: 'Can I import a Tricount into Waves?',
        a: "There is no one-tap import. If it can export a CSV or spreadsheet, use Import inside a Waves group; otherwise start from today's balances.",
      },
      {
        q: 'Does Waves need a sign-up?',
        a: 'Yes. Joining a group, from a link in a browser or in the app, needs a free account; new accounts get 15 days of Pro free.',
      },
      {
        q: 'Does Waves work offline?',
        a: 'Yes. Every expense is saved on your phone first and syncs when you are back online.',
      },
      {
        q: 'Which has export?',
        a: 'Waves exports JSON, CSV and PDF from the app. Tricount directs export requests to its support.',
      },
    ],
    sources: [
      { label: 'Tricount home page', url: 'https://tricount.com/en' },
      { label: 'Tricount FAQ', url: 'https://help.tricount.com/en/articles/tricount-faqs' },
      {
        label: 'Tricount on the App Store',
        url: 'https://apps.apple.com/us/app/tricount-split-settle-bills/id349866256',
      },
    ],
  },
  {
    slug: 'settle-up',
    name: 'Settle Up',
    h1Tail: 'No ads on the settle-up screen.',
    blurb:
      'Offline-friendly with link and QR sharing. Ads on Free, Premium or per-group plans to remove them.',
    seoTitle: 'Waves vs Settle Up: price, ads, offline, languages',
    seoDescription:
      'Waves and Settle Up compared: free-plan ads, Premium prices, offline, currencies, receipts, voice, UPI and languages, and where Settle Up is stronger.',
    summary: [
      'Settle Up works offline, handles several currencies and shares groups by link or QR code. Its free version has ads and Premium removes them.',
      'Waves keeps ads off the settle-up screen, adds receipt scanning and voice entry, and opens your UPI app to settle.',
    ],
    rows: [
      {
        feature: 'Price',
        waves: W.price,
        them: 'Free with ads. Premium $3.99/month or $19.99/year (US App Store); group plans too',
      },
      { feature: 'Ads', waves: W.ads, them: 'Free contains ads; Premium removes them' },
      { feature: 'Works offline', waves: true, them: 'Yes, syncs later' },
      { feature: 'Multi-currency', waves: W.currency, them: 'Yes, with exchange rates' },
      {
        feature: 'Receipt scanning',
        waves: W.receipts,
        them: 'Receipt photos on Premium; scanning not listed',
      },
      { feature: 'Voice entry', waves: W.voice, them: NL },
      { feature: 'Payment hand-off (Venmo, Zelle, UPI)', waves: W.upi, them: NL },
      { feature: 'Data export', waves: W.export, them: 'CSV; Excel on Premium' },
      {
        feature: 'Sharing without the app',
        waves: W.signup,
        them: 'Share by link or QR; others can view balances without the app',
      },
      { feature: 'Languages', waves: W.languages, them: '16 on iOS, no Indian language listed' },
      { feature: 'Platforms', waves: W.platforms, them: 'iOS, Android and web' },
    ],
    switchReasons: [
      {
        title: 'Settling up is ad-free',
        body: 'Waves Free shows banner ads on some screens and earns credits from short ads you choose to watch, but never on the settle-up screen. Settle Up lists ads on its free version.',
      },
      {
        title: 'Export and scanning in the free app',
        body: 'Waves exports JSON, CSV and PDF and scans receipts on Free, paid for in credits. Settle Up puts receipt photos and Excel export on Premium.',
      },
      {
        title: 'UPI and Indian languages',
        body: 'Waves opens a UPI app with the exact amount, and offers Hindi and Tamil in the app and in voice.',
      },
    ],
    theyAreBetter: [
      {
        title: 'A long track record',
        body: 'Settle Up is well established and rated 4.8 from about 1.8K ratings on the App Store at the time we checked.',
      },
      {
        title: 'Pay once for one group',
        body: 'Settle Up sells per-group premium for a week, month, year or lifetime, which suits a single trip. Waves Pro is a subscription.',
      },
      {
        title: 'Statistics and recurring tools',
        body: 'Premium lists statistics, recurring and future expenses and custom categories.',
      },
    ],
    move: moveGeneric('Settle Up'),
    faq: [
      {
        q: 'Does Settle Up have ads?',
        a: 'Its free version contains ads and Premium removes them, per its store listings. Waves Free is ad-supported, with banner ads on some screens and short ads you can watch for credits; none on the settle-up screen.',
      },
      {
        q: 'Can I import from Settle Up?',
        a: "There is no one-tap import. If it can export a CSV or spreadsheet, use Import inside a Waves group; otherwise start from today's balances.",
      },
      {
        q: 'Does Waves work offline like Settle Up?',
        a: 'Yes. Expenses are saved on the phone first and sync later.',
      },
      {
        q: 'Can people see balances without installing Waves?',
        a: 'Yes. A shared link or QR opens the group in a browser or the app; they make a free account to join.',
      },
    ],
    sources: [
      {
        label: 'Settle Up on the App Store (US)',
        url: 'https://apps.apple.com/us/app/settle-up-group-expenses/id737534985',
      },
      {
        label: 'Settle Up on the App Store (India)',
        url: 'https://apps.apple.com/in/app/settle-up-group-expenses/id737534985',
      },
      {
        label: 'Settle Up on Google Play',
        url: 'https://play.google.com/store/apps/details?id=cz.destil.settleup',
      },
    ],
  },
  {
    slug: 'splid',
    name: 'Splid',
    h1Tail: 'Scan the receipt, or just say it.',
    blurb:
      'Free, no sign-up, offline groups and 150+ currencies. Excel export is an in-app purchase.',
    seoTitle: 'Waves vs Splid: offline, currencies, export, price',
    seoDescription:
      'Waves and Splid compared: free features, Splid Plus price, offline groups, currencies, export and languages. See where Splid is the lighter choice.',
    summary: [
      'Splid is free to download, needs no sign-up and supports offline groups and 150+ currencies. Extras such as Excel export are in-app purchases.',
      'Waves goes further on capture, with receipt scanning and voice, and on settling, with UPI hand-off. Splid is lighter and simpler.',
    ],
    rows: [
      {
        feature: 'Price',
        waves: W.price,
        them: 'Free to download; Splid Plus $3.99 (iOS in-app purchase)',
      },
      { feature: 'Works offline', waves: true, them: 'Yes, offline groups or online sync' },
      {
        feature: 'Multi-currency',
        waves: W.currency,
        them: '150+ currencies with automatic conversion',
      },
      { feature: 'Receipt scanning', waves: W.receipts, them: NL },
      { feature: 'Voice entry', waves: W.voice, them: NL },
      { feature: 'Payment hand-off (Venmo, Zelle, UPI)', waves: W.upi, them: NL },
      { feature: 'Data export', waves: W.export, them: 'PDF summaries; Excel via in-app purchase' },
      { feature: 'Sign-up', waves: W.signup, them: 'No sign-up required' },
      {
        feature: 'Languages',
        waves: W.languages,
        them: 'English, French, German, Italian and Spanish on iOS',
      },
      { feature: 'Platforms', waves: W.platforms, them: 'iOS and Android' },
    ],
    switchReasons: [
      {
        title: 'Scan and say it',
        body: 'Waves reads receipts and takes voice entry in four languages plus Hinglish. We did not find either listed for Splid.',
      },
      { title: 'Hand-off to UPI', body: 'Waves opens your UPI app with the amount filled in.' },
      {
        title: 'Indian languages',
        body: 'Hindi and Tamil are in the app, and Arabic is laid out right to left.',
      },
      {
        title: 'Excel-style export built in',
        body: 'CSV and PDF export are in Waves Free; Splid sells Excel export as an add-on.',
      },
    ],
    theyAreBetter: [
      {
        title: 'Account-free from the start',
        body: 'Splid needs no sign-up at all. Waves lets friends join by link, but each of them makes a free account.',
      },
      {
        title: 'Lightweight',
        body: 'If you only want a clean tally on a trip, Splid is a smaller thing to learn.',
      },
      {
        title: '150+ currencies with automatic conversion',
        body: 'Waves supports every ISO 4217 currency, but you set the rate you actually got.',
      },
    ],
    move: moveGeneric('Splid'),
    faq: [
      {
        q: 'Is Splid free?',
        a: 'It is free to download; Splid Plus and extras are in-app purchases, per its App Store listing.',
      },
      {
        q: 'Can I import from Splid?',
        a: "There is no one-tap import. If it can export a CSV or spreadsheet, use Import inside a Waves group; otherwise start from today's balances.",
      },
      {
        q: 'Does Waves need sign-up?',
        a: 'Yes. Friends join by link with a free account; new accounts get 15 days of Pro free.',
      },
      { q: 'Does Waves work offline?', a: 'Yes. Every expense is saved on your phone first.' },
    ],
    sources: [
      { label: 'Splid website', url: 'https://splid.app/english' },
      {
        label: 'Splid on the App Store (US)',
        url: 'https://apps.apple.com/us/app/splid-split-group-bills/id991473495',
      },
      {
        label: 'Splid on the App Store (India)',
        url: 'https://apps.apple.com/in/app/splid-split-group-bills/id991473495',
      },
    ],
  },
  {
    slug: 'spliit',
    name: 'Spliit',
    h1Tail: 'Both open source. One works offline.',
    blurb: 'Free, open source, no ads and no account. Anyone with the group link can edit.',
    seoTitle: 'Waves vs Spliit: open source vs full app, compared',
    seoDescription:
      'Waves and Spliit compared: price, ads, accounts, receipt scanning, privacy, export and languages. Spliit is free and open source; see what each does best.',
    summary: [
      'Spliit is a free, open-source splitter with no ads and no account, available in 24 languages and with AI receipt scanning in beta.',
      'Waves adds offline-first sync, voice and UPI hand-off, with an optional paid Pro tier.',
    ],
    rows: [
      { feature: 'Price', waves: W.price, them: 'Free, open source' },
      { feature: 'Ads', waves: W.ads, them: 'No ads' },
      { feature: 'Account', waves: W.signup, them: 'No account needed' },
      {
        feature: 'Receipt scanning',
        waves: W.receipts,
        them: 'AI receipt scan (beta) on the web; on-device recognition in the iPhone app',
      },
      { feature: 'Voice entry', waves: W.voice, them: NL },
      { feature: 'Payment hand-off (Venmo, Zelle, UPI)', waves: W.upi, them: NL },
      {
        feature: 'Data export',
        waves: W.export,
        them: 'CSV/JSON on the web, per the project roadmap',
      },
      {
        feature: 'Privacy',
        waves: W.privacy,
        them: 'Anyone with a group link can read and edit it; web receipt images are sent to OpenAI',
      },
      { feature: 'Languages', waves: W.languages, them: '24, translated by volunteers' },
    ],
    switchReasons: [
      {
        title: 'Offline-first sync',
        body: 'Waves saves each expense on the phone first and syncs it in order. We did not find offline entry listed for Spliit.',
      },
      {
        title: 'Voice and UPI',
        body: 'Say an expense in Hindi, Tamil, Arabic or English, then settle through your UPI app.',
      },
      {
        title: 'Edit history',
        body: 'Waves keeps a full edit history and comments on every expense, so nothing changes quietly.',
      },
    ],
    theyAreBetter: [
      { title: 'Open source', body: 'You can read, run and change Spliit yourself.' },
      {
        title: 'Free with nothing behind it',
        body: 'No ads, no accounts, no tiers. Waves Free runs on ads and credits, and Pro is ad-free.',
      },
      { title: '24 languages', body: 'Spliit lists 24 languages, far more than Waves.' },
    ],
    move: moveGeneric('Spliit'),
    faq: [
      {
        q: 'Is Spliit really free?',
        a: 'Yes, per its site: free, open source, no ads and no account.',
      },
      {
        q: 'Why choose Waves over an open-source option?',
        a: 'Choose Waves if you want offline-first entry, voice, receipt scanning on Free and Pro, and UPI hand-off. Choose Spliit if open source and zero accounts matter most.',
      },
      {
        q: 'Can I import from Spliit?',
        a: "There is no one-tap import. If it can export a CSV or spreadsheet, use Import inside a Waves group; otherwise start from today's balances.",
      },
      {
        q: 'Who sees my data on Waves?',
        a: 'Your shared ledger is on our server and is not end-to-end encrypted. We never sell data. See the privacy policy for detail.',
      },
    ],
    sources: [
      { label: 'Spliit website', url: 'https://spliit.app' },
      { label: 'Spliit privacy policy', url: 'https://spliit.app/privacy-policy' },
      {
        label: 'Spliit iOS repository roadmap',
        url: 'https://github.com/spliit-app/spliit-ios/blob/main/ROADMAP.md',
      },
    ],
  },
  {
    slug: 'kittysplit',
    name: 'Kittysplit',
    h1Tail: 'No cap on people in a group.',
    blurb:
      'Free for up to 9 people; Super Kitty is a one-time per-group payment for more people and currencies.',
    seoTitle: 'Waves vs Kittysplit: group size, currencies, price',
    seoDescription:
      'Waves and Kittysplit compared: group size limits, per-group pricing, currencies, receipts, export and languages. Plus where Kittysplit is the easier pick.',
    summary: [
      'Kittysplit is a web, iOS and Android splitter where nobody has to register. Free groups hold up to 9 people, and Super Kitty (a one-time payment per group, €2.99 or INR 299 depending on market) lifts that to 100 and adds currencies.',
      'Waves has no people or currency limits on Free, and adds offline-first entry, receipt scanning and voice.',
    ],
    rows: [
      {
        feature: 'Price',
        waves: W.price,
        them: 'Free up to 9 people; Super Kitty is one payment per group (€2.99 or INR 299 depending on market)',
      },
      {
        feature: 'Group size',
        waves: 'No limit on people',
        them: 'Up to 9 free; up to 100 with Super Kitty',
      },
      { feature: 'Multi-currency', waves: W.currency, them: 'Super Kitty only' },
      {
        feature: 'Receipt attachments',
        waves: W.receipts,
        them: 'Receipt and photo attachments on Super Kitty',
      },
      { feature: 'Voice entry', waves: W.voice, them: NL },
      { feature: 'Payment hand-off (Venmo, Zelle, UPI)', waves: W.upi, them: NL },
      { feature: 'Data export', waves: W.export, them: 'XLSX' },
      { feature: 'Account', waves: W.signup, them: 'No account required, including to upgrade' },
      {
        feature: 'Languages',
        waves: W.languages,
        them: '8 in the website language menu, no Indian language listed',
      },
      { feature: 'Platforms', waves: W.platforms, them: 'Web, iOS and Android' },
    ],
    switchReasons: [
      {
        title: 'No people cap',
        body: 'A hostel or a wedding party is not a problem on Waves Free; Kittysplit asks for Super Kitty beyond 9 people.',
      },
      {
        title: 'Currencies on the free plan',
        body: 'Waves handles any currency and a rate you set. Kittysplit lists several currencies only on Super Kitty.',
      },
      {
        title: 'UPI and local languages',
        body: 'Waves opens a UPI app with the amount, and speaks Hindi and Tamil.',
      },
    ],
    theyAreBetter: [
      {
        title: 'Pay once, per group',
        body: 'Super Kitty is a single payment shared by everyone in the group, with no subscription.',
      },
      { title: 'Nobody registers', body: 'The whole flow works with no account, in a browser.' },
    ],
    move: moveGeneric('Kittysplit'),
    faq: [
      { q: 'How many people can be in a Waves group?', a: 'There is no people limit on Free.' },
      {
        q: 'Does Waves charge per group?',
        a: 'No. Waves Free has no per-group fee. Pro is a subscription for higher scan, voice and device limits.',
      },
      {
        q: 'Can I import from Kittysplit?',
        a: "There is no one-tap import. If it can export a CSV or spreadsheet, use Import inside a Waves group; otherwise start from today's balances.",
      },
      {
        q: 'Do people need an account to join?',
        a: 'A shared link opens the group in a browser or the app; joining needs a free account.',
      },
    ],
    sources: [
      { label: 'Kittysplit pricing', url: 'https://www.kittysplit.com/en/pricing' },
      { label: 'Kittysplit help', url: 'https://www.kittysplit.com/en/help' },
      { label: 'Kittysplit website', url: 'https://www.kittysplit.com/en' },
    ],
  },
  {
    slug: 'cashinator',
    checkedOn: '18 December 2026',
    name: 'Cashinator',
    h1Tail: 'Unlimited journeys and a web app on Free.',
    blurb:
      'No account and no ads; first journey free, then a one-time payment per journey or for unlimited journeys.',
    seoTitle: 'Waves vs Cashinator: price, accounts, ads, offline',
    seoDescription:
      'Waves and Cashinator compared: one-time purchases versus a free core, accounts, ads, offline, currencies, receipts, export and web access, with where Cashinator is the easier pick.',
    summary: [
      'Cashinator is an iOS and Android splitter with no account and no ads. Your first journey is free; more journeys are a one-time in-app purchase (USD 1.99 for one, USD 7.99 for unlimited, indicative), with no subscription.',
      'Waves keeps people, expenses, groups of any size and currencies unlimited on Free, adds a web app, voice entry and a hand-off to your payment app, and shows ads on the free plan. It needs an account to join, and is newer and smaller.',
    ],
    rows: [
      {
        feature: 'Price',
        waves: W.price,
        them: 'First journey free; USD 1.99 for one more journey or USD 7.99 for unlimited, one-time, no subscription (prices vary by country)',
      },
      { feature: 'Account', waves: W.signup, them: 'No account or login to create or join' },
      { feature: 'Ads', waves: W.ads, them: 'No ads' },
      {
        feature: 'Works offline',
        waves: W.offline,
        them: 'Adding expenses works offline; joining and scanning need internet',
      },
      {
        feature: 'Multi-currency',
        waves: W.currency,
        them: '160+ currencies, daily rates, own rate per expense',
      },
      {
        feature: 'Recurring expenses',
        waves: 'Yes: Repeat weekly, monthly or yearly in a group',
        them: 'Yes, added automatically at chosen times',
      },
      {
        feature: 'Receipt scanning',
        waves: W.receipts,
        them: 'Express Scan: 5 free, then paid packs; photo attachments',
      },
      { feature: 'Voice entry', waves: W.voice, them: NL },
      { feature: 'Payment hand-off (Venmo, Zelle, UPI)', waves: W.upi, them: NL },
      { feature: 'Data export', waves: W.export, them: 'PDF with receipt photos, and CSV' },
      { feature: 'Platforms', waves: W.platforms, them: 'iOS and Android; no browser version' },
    ],
    switchReasons: [
      {
        title: 'A web app',
        body: 'Waves works in a browser as well as on the phone, so someone without the app can still see and add expenses.',
      },
      {
        title: 'Voice and payment hand-off',
        body: 'Waves lets you add an expense by voice and opens your payment app with the exact amount.',
      },
      {
        title: 'No per-journey purchase',
        body: 'Groups, people and currencies are unlimited on Waves Free, with ads supporting the free plan.',
      },
    ],
    theyAreBetter: [
      {
        title: 'No ads at all',
        body: 'Cashinator lists no ads, even on the free journey; Waves Free shows ads outside the money screens.',
      },
      {
        title: 'No account',
        body: 'Creating and joining a journey needs no login; Waves needs a free account to join.',
      },
      { title: 'Pay once', body: 'Paid options are one-time purchases with no subscription.' },
    ],
    move: moveGeneric('Cashinator'),
    faq: [
      {
        q: 'Does Cashinator have ads?',
        a: 'Cashinator says it has no ads. Waves Free shows ads outside the money screens; Pro removes them.',
      },
      {
        q: 'Do I need an account on Waves?',
        a: 'Joining a group needs a free account. Cashinator says no account is needed.',
      },
      {
        q: 'Is there a web version?',
        a: 'Waves has a web app. Cashinator describes itself as app only.',
      },
      {
        q: 'Can I import from Cashinator?',
        a: "There is no one-tap import. Cashinator exports CSV, which you can bring in with Import inside a Waves group; otherwise start from today's balances.",
      },
    ],
    sources: [
      { label: 'Cashinator website', url: 'https://www.cashinator.net/' },
      { label: 'Cashinator pricing', url: 'https://www.cashinator.net/pricing/' },
      {
        label: 'Cashinator comparison page (published by Cashinator)',
        url: 'https://www.cashinator.net/expense-splitting-app-comparison/',
      },
    ],
  },
  {
    slug: 'splitkaro',
    name: 'Splitkaro',
    h1Tail: 'Voice entry in four languages.',
    blurb: 'India-focused splitter with Splitwise import and UPI share import. English only.',
    seoTitle: 'Waves vs Splitkaro: Indian expense splitters compared',
    seoDescription:
      'Waves and Splitkaro compared: free receipt scans, Premium price, UPI import, export, languages and offline, with where Splitkaro does more for India.',
    summary: [
      'Splitkaro is an India-focused splitter with Splitwise import and UPI share import. Its iOS listing is in English only.',
      'Waves offers Hindi, Tamil and Arabic, voice entry in those languages, JSON, CSV and PDF export on Free, and receipt scanning on Free.',
    ],
    rows: [
      {
        feature: 'Price',
        waves: W.price,
        them: 'Free; Premium from INR 37.50/month equivalent, billed annually or quarterly',
      },
      {
        feature: 'Receipt scanning',
        waves: W.receipts,
        them: '3 scans a month Free; unlimited on Premium',
      },
      { feature: 'Voice entry', waves: W.voice, them: NL },
      {
        feature: 'UPI',
        waves: W.upi,
        them: 'Imports shared UPI payment details; unlimited on Premium (India)',
      },
      { feature: 'Data export', waves: W.export, them: 'PDF export is Premium' },
      { feature: 'Ads', waves: W.ads, them: 'Premium is ad-free' },
      {
        feature: 'Works offline',
        waves: true,
        them: 'Offline-added expenses sync, per its release notes',
      },
      { feature: 'Splitwise import', waves: 'Yes, from a Splitwise CSV export', them: 'Yes' },
      { feature: 'Languages', waves: W.languages, them: 'English only on iOS' },
      { feature: 'Platforms', waves: W.platforms, them: 'iOS and Android' },
    ],
    switchReasons: [
      {
        title: 'More free scans',
        body: 'Waves Free scans a receipt for 2 credits, earned by watching short ads; Splitkaro Free lists 3 scans a month.',
      },
      {
        title: 'Indian-language voice',
        body: 'Hold the mic and speak in Hindi, Tamil, English, Arabic or Hinglish.',
      },
      {
        title: 'Export on Free',
        body: 'JSON, CSV and PDF export are in the free plan, at 6 credits an export.',
      },
    ],
    theyAreBetter: [
      {
        title: 'Built around Indian payment habits',
        body: 'Splitkaro lists UPI share import, which adds expenses from UPI apps (unlimited on Premium). Waves uses UPI for settling up.',
      },
      {
        title: 'Lower entry price',
        body: 'Premium starts around INR 37.50 a month on annual billing. Waves Pro is $1.49 a month or $13.99 a year in the US, with local prices set by the app stores.',
      },
    ],
    move: {
      title: 'Move from Splitkaro to Waves',
      steps: [
        'If your group came from Splitwise, import the original Splitwise CSV into Waves (Settings, Your data, Import from Splitwise).',
        "Otherwise create a group in Waves, add the same people and start from today's balances, or import a CSV or spreadsheet into the group if you have one.",
      ],
    },
    faq: [
      {
        q: 'Is Splitkaro free?',
        a: 'Yes, with optional Premium. Free lists 3 receipt scans a month, per its Premium FAQ.',
      },
      {
        q: 'Does Waves open UPI apps?',
        a: 'Yes. Waves works out who pays whom and opens your UPI app with the exact amount. It never holds or moves the money.',
      },
      {
        q: 'Does Waves support Hindi and Tamil?',
        a: 'Yes, in the app and for voice entry, along with Arabic and English.',
      },
      {
        q: 'Can I import from Splitkaro?',
        a: "No one-tap import. Use Import inside a Waves group if you have a CSV or spreadsheet; otherwise start from today's balances.",
      },
    ],
    sources: [
      { label: 'Splitkaro Premium FAQ', url: 'https://www.splitkaro.com/faq/premium' },
      { label: 'Splitkaro on the App Store', url: 'https://apps.apple.com/us/app/-/id1573115695' },
      { label: 'Splitkaro FAQ', url: 'https://www.splitkaro.com/faq' },
    ],
  },
  {
    slug: 'godutch',
    name: 'goDutch',
    h1Tail: 'Offline entry, exact amounts to pay.',
    blurb:
      'Two different apps share the name: a 2019 Indian UPI group-payments startup (listed inactive) and a current multi-currency splitter on iOS and Android.',
    seoTitle: 'Waves vs goDutch: expense splitters compared',
    seoDescription:
      'Waves and goDutch compared: the Indian UPI startup and the current goDutch app, price, currencies, UPI, voice, export and offline, with where goDutch is better.',
    summary: [
      'The name covers two products. The Indian goDutch (2019) paid friends back through UPI inside the app and had chat, but Y Combinator lists it as inactive. The goDutch on the App Store and Google Play today is a separate multi-currency splitter with a free tier, ads and optional VIP.',
      'Waves adds offline-first entry, voice in Hindi, Tamil and Arabic, receipt scanning and JSON, CSV and PDF export, and opens your UPI app with the exact amount.',
    ],
    rows: [
      {
        feature: 'Which goDutch',
        waves: 'One app, live on iPhone, Android and web',
        them: 'Indian UPI startup (2019, listed inactive) and a separate current app; the rows below describe the current app unless noted',
      },
      {
        feature: 'Price',
        waves: W.price,
        them: 'Free with ads and in-app purchases; VIP from $0.99 a week to $39.99 lifetime (App Store)',
      },
      { feature: 'Currencies', waves: W.currency, them: 'Multi-currency support' },
      {
        feature: 'UPI',
        waves: W.upi,
        them: 'Indian goDutch: pay friends through PhonePe, Google Pay, WhatsApp or BHIM (2020 report). Current app: not listed',
      },
      {
        feature: 'Chat',
        waves: 'Not in the app',
        them: 'Indian goDutch: group and one-to-one chat (2020 report). Current app: not listed',
      },
      { feature: 'Voice entry', waves: W.voice, them: NL },
      { feature: 'Receipt scanning', waves: W.receipts, them: NL },
      {
        feature: 'Works offline',
        waves: W.offline,
        them: 'Not listed; iCloud backup and local backups are listed',
      },
      { feature: 'Data export', waves: W.export, them: NL },
      { feature: 'Family splitting', waves: W.families, them: NL },
      { feature: 'Languages', waves: W.languages, them: 'English and 32 more on iOS' },
      {
        feature: 'Platforms',
        waves: W.platforms,
        them: 'iPhone, iPad, Mac, Apple Vision and Android',
      },
    ],
    switchReasons: [
      {
        title: 'Maintained and built for India',
        body: 'Waves opens your UPI app with the exact amount, speaks Hindi and Tamil, and works offline. The Indian goDutch is listed inactive by Y Combinator.',
      },
      {
        title: 'More on the free plan',
        body: 'Waves Free includes receipt scans, voice commands and JSON, CSV and PDF export (credits apply beyond the monthly allowance); none are listed for goDutch.',
      },
      {
        title: 'Web and family splits',
        body: 'Waves runs in a browser as well as on phones, and splits by family with per-family amounts.',
      },
    ],
    theyAreBetter: [
      {
        title: 'UPI payments inside the app (Indian goDutch)',
        body: 'The Indian goDutch let users start UPI payments from inside the app and chat in groups. Waves hands the payment to your UPI app and has no chat. That product is listed inactive, so check it still runs before relying on it.',
      },
      {
        title: 'Lifetime option and Apple-device reach',
        body: 'The current goDutch sells a one-time lifetime VIP ($39.99) and lists Mac, Apple Vision and desktop widgets. Waves Pro is a subscription.',
      },
      {
        title: 'Cheap weekly or monthly VIP',
        body: 'Its VIP starts at $0.99 a week or $1.99 a month on the App Store.',
      },
    ],
    move: moveGeneric('goDutch'),
    faq: [
      {
        q: 'Is goDutch the same as the Indian UPI app?',
        a: 'No. The Indian goDutch was a 2019 Mumbai startup from IIT Bombay alumni, listed inactive by Y Combinator. The goDutch: split group expenses app on the App Store and Google Play is a separate product.',
      },
      {
        q: 'Is goDutch still maintained?',
        a: 'The current app shows version 1.6.25 on the App Store and was updated on Google Play on 12 October 2026. For the Indian startup we found no recent news, and Y Combinator lists it as inactive.',
      },
      {
        q: 'Does Waves pay friends through UPI?',
        a: 'Waves works out who pays whom and opens your UPI app with the exact amount. It never holds or moves the money.',
      },
      {
        q: 'Can I import from goDutch?',
        a: "No one-tap import. Use Import inside a Waves group if you have a CSV or spreadsheet; otherwise start from today's balances.",
      },
    ],
    sources: [
      { label: 'goDutch on the App Store', url: 'https://apps.apple.com/app/id1363868328' },
      {
        label: 'goDutch on Google Play',
        url: 'https://play.google.com/store/apps/details?id=com.momostudio.godutch',
      },
      {
        label: 'YourStory on the Indian goDutch (2020)',
        url: 'https://yourstory.com/2020/07/group-payments-startup-go-dutch-iit-bombay-alumni-matrix-partners',
      },
      { label: 'Y Combinator: goDutch', url: 'https://www.ycombinator.com/companies/godutch' },
    ],
  },
  {
    slug: 'google-pay',
    name: 'Google Pay split',
    h1Tail: 'A full ledger before you pay.',
    blurb:
      "Group expenses inside India's Google Pay app, settled to the bill creator's bank account.",
    seoTitle: 'Waves vs Google Pay split bills: what each does',
    seoDescription:
      'Waves vs Google Pay split bills in India: group tracking, UPI settle-up, currencies, history, export and languages, and what Google Pay does better.',
    summary: [
      'Google Pay in India lets members of a group chat track shared expenses and settle with one tap inside the payment app.',
      'Waves is a dedicated ledger: any currency, offline-first, receipt scanning, voice and export, handing the final payment to Google Pay or any UPI app.',
    ],
    rows: [
      {
        feature: 'What it is',
        waves: 'A dedicated expense-splitting app',
        them: 'A feature inside a payments app',
      },
      { feature: 'Price', waves: W.price, them: 'Free app; no split-specific fee listed' },
      {
        feature: 'Settling up',
        waves: W.upi,
        them: "Settles through Google Pay to the bill creator's linked bank account, as Google's help page describes. UPI collect requests were reported discontinued from October 2025, so check the app",
      },
      { feature: 'Multi-currency', waves: W.currency, them: NL },
      { feature: 'Works offline', waves: true, them: NL },
      { feature: 'Receipt scanning', waves: W.receipts, them: NL },
      { feature: 'Voice entry', waves: W.voice, them: NL },
      { feature: 'Data export', waves: W.export, them: NL },
      {
        feature: 'Languages',
        waves: W.languages,
        them: 'English plus 12 Indian languages including Hindi and Tamil, on iOS',
      },
      {
        feature: 'Privacy',
        waves: W.privacy,
        them: "Only the bill creator sees each person's payment status",
      },
    ],
    switchReasons: [
      {
        title: 'History and comments',
        body: 'Waves keeps a running balance, a full edit history and comments on every expense, per group, across trips and flats.',
      },
      {
        title: 'Any currency, offline',
        body: 'Record spend abroad, even with no signal, set the rate, and settle later.',
      },
      {
        title: 'Use it with Google Pay',
        body: 'Waves does not replace Google Pay. It works out who pays whom, then opens your UPI app, Google Pay included, with the amount.',
      },
    ],
    theyAreBetter: [
      {
        title: 'Everything in one app',
        body: 'If everyone already uses Google Pay, tracking and paying in the same place is simpler.',
      },
      {
        title: 'Indian-language coverage',
        body: 'Google Pay lists 12 Indian languages; Waves has Hindi and Tamil.',
      },
      {
        title: 'Direct payments',
        body: 'Google Pay moves the money itself. Waves never holds or moves money.',
      },
    ],
    move: {
      title: 'Use Waves alongside Google Pay',
      steps: [
        'Create a group in Waves and add the same people.',
        'Add expenses as they happen, in any currency, even offline.',
        'When it is time to settle, tap the amount; Waves opens your UPI app with the exact amount and the payee filled in.',
      ],
    },
    faq: [
      {
        q: 'Does Waves replace Google Pay?',
        a: 'No. Waves tracks and splits; payments happen in your UPI app, Google Pay included.',
      },
      {
        q: 'Is Google Pay split still available?',
        a: 'Google India support pages document group expense tracking as of our check, but UPI collect requests were reported discontinued from October 2025, so check what the app offers today.',
      },
      {
        q: 'Do my friends need Waves?',
        a: 'They join by link in a browser or the app, with a free account.',
      },
      {
        q: 'Can Waves settle with people outside India?',
        a: 'UPI opens your payment app with the amount. For PayPal it opens a payment link, and for Venmo, PayNow, Pix and others it shows the payee details to copy. Waves never holds the money.',
      },
    ],
    sources: [
      {
        label: 'Google Pay India: group expenses',
        url: 'https://support.google.com/pay/india/answer/12025420?hl=en-IN',
      },
      {
        label: 'Report on NPCI ending UPI collect requests (Oct 2025)',
        url: 'https://www.moneycontrol.com/technology/npci-to-stop-upi-person-to-person-collect-requests-from-october-to-combat-fraud-article-13449038.html',
      },
      {
        label: 'Google Pay India: split a bill',
        url: 'https://support.google.com/pay/india/answer/11420982?hl=en-gb',
      },
      {
        label: 'Google Pay on the App Store (India)',
        url: 'https://apps.apple.com/in/app/google-pay-upi-cards-loans/id1193357041',
      },
    ],
  },
  {
    slug: 'phonepe',
    name: 'PhonePe split',
    h1Tail: 'A ledger that outlasts one payment.',
    blurb: 'Split Expense inside PhonePe, with groups or contacts you already have on the app.',
    seoTitle: 'Waves vs PhonePe Split Expense: compared',
    seoDescription:
      'Waves vs PhonePe Split Expense in India: running ledger, currencies, offline, receipts, voice, export and languages, and where PhonePe is more convenient.',
    summary: [
      'PhonePe Split Expense lets you split a payment with a group or contacts on PhonePe and notifies them what they owe.',
      'Waves keeps a full group ledger over time, in any currency and offline, then opens your UPI app, PhonePe included, to settle.',
    ],
    rows: [
      {
        feature: 'What it is',
        waves: 'A dedicated expense-splitting app',
        them: 'A feature inside a payments app',
      },
      { feature: 'Price', waves: W.price, them: 'Free app; no split-specific fee listed' },
      { feature: 'Who can take part', waves: W.signup, them: 'Groups or contacts on PhonePe' },
      {
        feature: 'Settling up',
        waves: W.upi,
        them: 'Settle through PhonePe; check the app for what is available today',
      },
      { feature: 'Multi-currency', waves: W.currency, them: NL },
      { feature: 'Works offline', waves: true, them: NL },
      {
        feature: 'Receipt scanning',
        waves: W.receipts,
        them: 'Receipt sharing advertised; scanning not listed',
      },
      { feature: 'Voice entry', waves: W.voice, them: NL },
      { feature: 'Data export', waves: W.export, them: NL },
      {
        feature: 'Languages',
        waves: W.languages,
        them: 'English plus 10 Indian languages, including Hindi and Tamil, on iOS',
      },
    ],
    switchReasons: [
      {
        title: 'Not tied to one payments app',
        body: 'Anyone can take part by link; they do not need PhonePe, and pay with whichever UPI app they use.',
      },
      {
        title: 'A ledger over time',
        body: 'Running balances, edit history and comments, by group.',
      },
      { title: 'Travel-ready', body: 'Any currency, and expenses can be added with no network.' },
    ],
    theyAreBetter: [
      {
        title: 'It is already there',
        body: 'If your group lives in PhonePe, splitting and paying in the same app is one fewer app.',
      },
      {
        title: 'More Indian languages',
        body: 'PhonePe lists 10 Indian languages; Waves has Hindi and Tamil.',
      },
    ],
    move: {
      title: 'Use Waves alongside PhonePe',
      steps: [
        'Create a group in Waves and add the same people.',
        'Add expenses as they happen.',
        'To settle, Waves opens your UPI app, PhonePe included, with the amount.',
      ],
    },
    faq: [
      {
        q: 'Does Waves replace PhonePe?',
        a: 'No. Waves tracks and splits; payments happen in your UPI app.',
      },
      {
        q: 'Do my friends need PhonePe?',
        a: 'Not for Waves. A shared link opens the group in a browser or the app; they make a free Waves account to join.',
      },
      {
        q: 'Can I export my Waves data?',
        a: 'Yes, as JSON, CSV or PDF; on Free an export costs 6 credits.',
      },
    ],
    sources: [
      {
        label: 'PhonePe Split Expense help',
        url: 'https://cms.phonepe.com/en/myhelp/money-transfers/spilt-expense/what-split-expense-phonepe/',
      },
      { label: 'PhonePe payments page', url: 'https://www.phonepe.com/payments/' },
      {
        label: 'PhonePe on the App Store (India)',
        url: 'https://apps.apple.com/in/app/phonepe-upi-payment-recharge/id1170055821',
      },
    ],
  },
  {
    slug: 'money-manager',
    checkedOn: '15 December 2026',
    name: 'Money Manager',
    h1Tail: 'Your own money, and shared money too.',
    blurb:
      'A personal expense and budget tracker by Realbyte, with double-entry accounts. Not listed as sharing with others.',
    seoTitle: 'Waves vs Money Manager: a free expense tracker you can share',
    seoDescription:
      'Waves and Money Manager compared: sharing and splitting, budgets, voice and receipt entry, price, ads and platforms, plus where Money Manager is the better fit.',
    summary: [
      'Money Manager by Realbyte is a personal expense and budget tracker with accounts, double-entry bookkeeping and a PC manager. The sources we checked do not list sharing or splitting with other people.',
      'Waves tracks your own money too, and adds a shared Family space, splitting with friends, voice entry, receipt scanning and a web app in one free, open-source app. It is newer and has fewer app languages.',
    ],
    rows: [
      {
        feature: 'Price',
        waves: W.price,
        them: 'Free to download with in-app purchases. A Data Sync Service subscription is $2.49/month or $19.99/year. A separate paid app removes ads',
      },
      {
        feature: 'Ads',
        waves: W.ads,
        them: 'The free app contains ads; the paid Remove Ads app has none',
      },
      {
        feature: 'Shared or group expenses',
        waves: 'Yes: groups with friends, and a shared Family space',
        them: NL,
      },
      {
        feature: 'Splitting a bill with others',
        waves: 'Yes: equal, exact, shares, percentage, itemised and by family',
        them: NL,
      },
      { feature: 'Voice entry', waves: W.voice, them: NL },
      {
        feature: 'Receipt scanning',
        waves: W.receipts,
        them: 'Photo attach is listed; scanning is not',
      },
      {
        feature: 'Budgets',
        waves: 'A monthly budget in the Family space',
        them: 'Weekly, monthly and annual budgets, with a budget per category',
      },
      {
        feature: 'Accounts and bookkeeping',
        waves: 'Not a bookkeeping tool',
        them: 'Accounts and assets, credit-card payment tracking, automatic transfers and double-entry bookkeeping',
      },
      { feature: 'Multi-currency', waves: W.currency, them: 'Multiple currencies' },
      {
        feature: 'Platforms',
        waves: W.platforms,
        them: 'iPhone, iPad, Vision Pro and Android; a PC manager is available',
      },
      { feature: 'Web app', waves: 'Yes', them: NL },
      { feature: 'Backup and export', waves: W.export, them: 'Backup by email, iTunes and iCloud' },
      { feature: 'Languages', waves: W.languages, them: '19 on iOS' },
      { feature: 'Open source', waves: 'Yes, under the AGPL-3.0 license', them: NL },
    ],
    switchReasons: [
      {
        title: 'Share the money with your family',
        body: 'Make a Family space and share it: one pot, a monthly budget, upcoming bills and income. Entries marked Only me stay private to the person who added them.',
      },
      {
        title: 'Split with friends in the same app',
        body: 'Groups handle the split and the settling, in any currency. Waves hands the exact amount to your payment app and never holds money.',
      },
      {
        title: 'Say it or scan it',
        body: 'Add an expense by voice in English, Hindi, Tamil, Arabic or Hinglish, or scan a receipt. Free has monthly allowances; credits cover the rest.',
      },
      {
        title: 'On the web, and open source',
        body: 'Open Waves in a browser with the same account. The whole app is open source under the AGPL-3.0 license, so anyone can read how money and sync are handled.',
      },
    ],
    theyAreBetter: [
      {
        title: 'Double-entry bookkeeping and assets',
        body: 'Money Manager tracks accounts and assets, credit-card payments and automatic transfers with double-entry bookkeeping. Waves does not do bookkeeping.',
      },
      {
        title: 'A PC manager',
        body: 'Its listing says you can manage your data from a PC. Waves has a web app, but no desktop manager of that kind.',
      },
      {
        title: 'A very mature app',
        body: 'Realbyte lists 20M+ downloads and a 4.7 rating, and the iOS app is rated 4.8 from about 20K ratings. Waves is newer and smaller.',
      },
      {
        title: 'More app languages',
        body: 'The iOS app lists 19 languages. Waves has four: English, Hindi, Tamil and Arabic.',
      },
    ],
    move: {
      title: 'Move from Money Manager to Waves',
      steps: [
        'We could not confirm from its public pages that Money Manager exports your data to a file, so there is no one-tap import from it.',
        'Start fresh: in Waves, add your accounts or a Family space and enter this month. Past months can stay in Money Manager.',
        'If you do have a CSV or Excel file from it, you can try the import: Waves reads the columns, you match names and review every row before saving. Results depend on the file, so check the totals.',
      ],
    },
    faq: [
      {
        q: 'Is Waves a good Money Manager alternative?',
        a: 'If you want to share money with family or split with friends, or add expenses by voice or receipt, Waves is worth trying. If you want double-entry bookkeeping, asset tracking or a PC manager, Money Manager fits better.',
      },
      {
        q: 'Can Money Manager split expenses with other people?',
        a: 'We did not find sharing or splitting listed in its App Store page or on the Realbyte site. That does not claim it is missing; check the app before you decide.',
      },
      {
        q: 'Can I import my Money Manager data into Waves?',
        a: 'We could not confirm that Money Manager exports to a file. If you have a CSV or Excel file, you can try Import in a group; otherwise start fresh and add this month.',
      },
      {
        q: 'Is Waves free?',
        a: 'Yes, the core is free forever. Free is ad-supported, and Pro removes the ads. In the US Pro is $1.49 a month or $13.99 a year.',
      },
      {
        q: 'Is Waves open source?',
        a: 'Yes. The whole app is open source under the AGPL-3.0 license, and the code is on GitHub.',
      },
    ],
    sources: [
      {
        label: 'Money Manager on the App Store',
        url: 'https://apps.apple.com/us/app/money-manager-expense-budget/id560481810',
      },
      {
        label: 'Money Manager (Remove Ads) on the App Store',
        url: 'https://apps.apple.com/us/app/id564730202',
      },
      {
        label: 'Money Manager on Google Play',
        url: 'https://play.google.com/store/apps/details?id=com.realbyteapps.moneymanagerfree',
      },
      { label: 'Realbyte', url: 'https://www.realbyteapps.com' },
      { label: 'Waves pricing and features', url: 'https://openwaves.ai/en' },
    ],
  },
  {
    slug: 'travelspend',
    checkedOn: '15 December 2026',
    name: 'TravelSpend',
    h1Tail: 'A travel budget tracker, or a splitter.',
    blurb:
      'A travel budget tracker that also shares costs with your group. Free, with Premium for extras.',
    seoTitle: 'Waves vs TravelSpend: budget tracker or splitter?',
    seoDescription:
      'Waves and TravelSpend compared: a trip budget tracker with sharing against a group splitter with balances and settle-up. Offline, currencies, price and where TravelSpend wins.',
    summary: [
      'TravelSpend is a travel budget tracker: you log what you spend, see what is left of the budget, and share costs with the people you travel with. It is free to use, with Premium for extras.',
      'Waves is a splitter first: balances for everyone, the fewest repayments, and a hand-off to your payment app. It also works offline and handles every currency, but you set the rate yourself.',
    ],
    rows: [
      {
        feature: 'Price',
        waves: W.price,
        them: 'Free to use; extra features are in TravelSpend Premium (prices not on its site)',
      },
      { feature: 'Works offline', waves: W.offline, them: 'Yes' },
      {
        feature: 'Multi-currency',
        waves: W.currency,
        them: 'Any currency, converted automatically to your home currency',
      },
      {
        feature: 'Budget and charts',
        waves: 'Monthly budgets in Personal and Family spaces; Waves is not a trip budget tracker',
        them: 'Total spent against the budget, a daily average, and charts by day, category and country',
      },
      {
        feature: 'Group balances and settle-up',
        waves: 'Balances for everyone, the fewest repayments, and a hand-off to your payment app',
        them: 'Members add what they paid; shows balances and settlements',
      },
      { feature: 'Receipt scanning', waves: W.receipts, them: NL },
      { feature: 'Voice entry', waves: W.voice, them: NL },
      { feature: 'Ads', waves: W.ads, them: NL },
      { feature: 'Platforms', waves: W.platforms, them: 'iOS and Android' },
    ],
    switchReasons: [
      {
        title: 'Built around who owes whom',
        body: 'Waves keeps a balance for each person, suggests the fewest repayments and hands each one to a payment app.',
      },
      {
        title: 'Split by exact amount, shares, percentage or item',
        body: 'Pick who was in each expense and how it divides. We did not find unequal splitting listed on the TravelSpend site.',
      },
      {
        title: 'Voice and receipt scanning',
        body: 'Say an expense in English, Hindi, Tamil, Arabic or Hinglish, or scan the bill. We did not find either listed for TravelSpend.',
      },
    ],
    theyAreBetter: [
      {
        title: 'Budget charts',
        body: 'TravelSpend shows spending against your trip budget, with charts by day, category and country.',
      },
      {
        title: 'A daily average',
        body: 'The trip overview shows your daily average, which helps you pace a long trip.',
      },
      {
        title: 'Automatic currency conversion',
        body: 'TravelSpend converts expenses to your home currency for you. Waves lets you set the rate per bill, person or trip and does not fetch live rates.',
      },
      {
        title: 'Free to use',
        body: 'TravelSpend says it is free to use, with Premium for extras. Waves Free is ad-supported, and Pro removes the ads.',
      },
    ],
    move: moveGeneric('TravelSpend'),
    faq: [
      {
        q: 'Is TravelSpend a bill splitter?',
        a: 'Partly. Its main job is tracking a travel budget, and group members can add what they paid and see balances and settlements. It does not say whether it simplifies debts or splits unequally.',
      },
      {
        q: 'Should I use TravelSpend or Waves for a trip?',
        a: 'Use TravelSpend if keeping to a budget is the point. Use Waves if the group needs a clear running balance and a way to settle up. Some people use one of each.',
      },
      {
        q: 'Does Waves convert currencies automatically?',
        a: 'No. Waves supports every currency, free, and you set the rate you actually got per bill, person or trip. It does not fetch live rates.',
      },
      {
        q: 'Can I import from TravelSpend?',
        a: "There is no one-tap import. If it can export a CSV or spreadsheet, use Import inside a Waves group; otherwise start from today's balances.",
      },
    ],
    sources: [
      { label: 'TravelSpend website', url: 'https://travel-spend.com' },
      { label: 'TravelSpend on the App Store', url: 'https://apps.apple.com/app/id1434284824' },
      {
        label: 'TravelSpend on Google Play',
        url: 'https://play.google.com/store/apps/details?id=tech.jonas.travelbudget',
      },
    ],
  },
  {
    slug: 'spreadsheets',
    name: 'Spreadsheets and WhatsApp notes',
    h1Tail: 'Let the app do the maths.',
    blurb: 'The manual way: Excel, Google Sheets or a note in a chat.',
    seoTitle: 'Waves vs spreadsheets and WhatsApp notes for splitting',
    seoDescription:
      'Splitting bills in Excel, Google Sheets or a WhatsApp note versus an app: what you build yourself, where it breaks, and when a sheet is still enough.',
    summary: [
      'A spreadsheet or a chat note costs nothing and fits any odd arrangement, but you write the maths, keep the history and chase the settlement yourself.',
      'Waves does the split arithmetic, keeps balances in every currency and hands the final payment to your payment app.',
    ],
    rows: [
      {
        feature: 'Who owes whom',
        waves: 'Calculated for you, as simplified suggested payments',
        them: 'Formulas you write and keep correct, or by hand',
      },
      {
        feature: 'Uneven splits',
        waves: 'Equal, exact, shares, percentage, itemised and by family',
        them: 'Anything you can build',
      },
      { feature: 'Several currencies', waves: W.currency, them: 'You convert and track the rate' },
      { feature: 'Receipts', waves: W.receipts, them: 'Paste or attach photos yourself' },
      { feature: 'Speaking an expense', waves: W.voice, them: 'Type it' },
      { feature: 'Settling up', waves: W.upi, them: 'Work out the amounts and pay separately' },
      {
        feature: 'History',
        waves: 'Edit history and comments on each expense',
        them: 'Whatever the tool keeps',
      },
      { feature: 'Cost', waves: W.price, them: 'Free tools you probably already have' },
    ],
    switchReasons: [
      {
        title: 'No formulas to break',
        body: 'Splits always add back to the bill, to the last paisa, and nobody edits a cell by accident.',
      },
      {
        title: 'One shared truth',
        body: 'Everyone sees the same balance. Changes are listed in Activity.',
      },
      {
        title: 'Capture in the moment',
        body: 'Scan, speak or type at the table. With no signal you can still type, and photos queue until you are back online; scanning itself needs a connection.',
      },
    ],
    theyAreBetter: [
      {
        title: 'Total flexibility',
        body: 'A sheet can model any arrangement: shared rent with odd rules, a one-off event budget, anything.',
      },
      { title: 'Nothing to install', body: 'Everyone already has a chat app or a browser.' },
      {
        title: 'Good for a one-time tally',
        body: 'For one dinner among three friends, a note is plenty.',
      },
    ],
    move: {
      title: 'Move from a sheet or a chat to Waves',
      steps: [
        'Create a group in Waves and add the people.',
        'Add the expenses by hand, or tidy the sheet into columns (date, description, amount, currency, paid by, split between). In the group, choose Import and Waves gives you a template to match.',
        "Or start from today's balances, one expense per person.",
      ],
    },
    faq: [
      {
        q: 'When is a spreadsheet enough?',
        a: 'For a one-off tally among a few people. It struggles when expenses arrive over weeks, in several currencies, or when people edit the same file.',
      },
      {
        q: 'Can I import my spreadsheet into Waves?',
        a: 'Yes, if it is a CSV or spreadsheet. Open the group and choose Import: Waves gives you a template, reads the columns, and lets you match people and review every row before saving. Results depend on the file.',
      },
      { q: 'Is Waves free?', a: 'Yes, the core is free forever. Pro is optional.' },
      {
        q: 'Can I still export to a spreadsheet?',
        a: 'Yes. Waves exports JSON, CSV and PDF; on Free an export costs 6 credits.',
      },
    ],
    sources: [{ label: 'Waves pricing and features', url: 'https://openwaves.ai/en' }],
  },
  {
    slug: 'beem',
    checkedOn: '3 January 2027',
    name: 'Beem',
    h1Tail: 'Any currency, and no card needed.',
    blurb: 'Australian payments app with shared groups. Pays by debit card, in Australian dollars.',
    seoTitle: 'Waves vs Beem: splitting bills in Australia',
    seoDescription:
      'Waves and Beem compared for share houses and trips: group tracking, payments, limits, currencies and offline use, with where Beem is the better choice.',
    summary: [
      'Beem (formerly Beem It) is an Australian app that moves money between people by debit card and keeps shared group tabs.',
      'Waves tracks and splits costs in any currency, online or off, and leaves the payment to your own bank app, for example by PayID.',
    ],
    rows: [
      {
        feature: 'What it is',
        waves: 'A dedicated expense-splitting app',
        them: 'A payments app with group expense tracking',
      },
      {
        feature: 'Price',
        waves: W.price,
        them: 'No fees charged by Beem at the time of its June 2026 disclosure statement; your card issuer may charge',
      },
      {
        feature: 'Who can use it',
        waves: 'Anyone with a free account, in any country',
        them: 'People in Australia with an Australian address, aged 14 or over, with identity verified; paying needs an Australian Visa or Mastercard debit card',
      },
      {
        feature: 'Settling up',
        waves:
          'You pay in your own app. Waves shows the PayID or bank details and the amount to copy. It never holds money',
        them: 'Inside the app by debit card, or in cash outside it',
      },
      {
        feature: 'Payment limits',
        waves: 'None from Waves; your bank’s limits apply',
        them: 'Pay up to $2,000 a day; send up to $10,000 a month',
      },
      { feature: 'Multi-currency', waves: W.currency, them: 'Payments in Australian dollars only' },
      { feature: 'Works offline', waves: W.offline, them: 'Needs an internet connection' },
      { feature: 'Receipt scanning', waves: W.receipts, them: NL },
      { feature: 'Voice entry', waves: W.voice, them: NL },
      { feature: 'Platforms', waves: W.platforms, them: 'iPhone and Android, plus a web wallet' },
      { feature: 'Ads', waves: W.ads, them: NL },
    ],
    switchReasons: [
      {
        title: 'Trips outside Australia',
        body: 'Add costs in rupiah, yen or euros, fix the rate you got, and settle in dollars when you are home.',
      },
      {
        title: 'Housemates without an Australian card',
        body: 'Someone who has just arrived can join the group and see what they owe before they have a local debit card.',
      },
      {
        title: 'Uneven shares',
        body: 'Split by exact amounts, shares, percentages, items or families, so the bigger room pays more rent.',
      },
    ],
    theyAreBetter: [
      {
        title: 'It moves the money',
        body: 'Beem pays your mate from your debit card in the same app, with no bank details to copy. Waves only records the payment.',
      },
      {
        title: 'Payment requests and bills',
        body: 'Beem has payment requests, QR codes, scheduled payments and BPAY. Waves has none of these as payments.',
      },
    ],
    move: {
      title: 'Use Waves alongside Beem',
      steps: [
        'Create a group in Waves and add the same people.',
        'Add costs as they happen, in any currency, even with no signal.',
        'When it is time to settle, pay the amount Waves shows with Beem, PayID or a bank transfer, then record it in Waves.',
      ],
    },
    faq: [
      {
        q: 'Does Waves replace Beem?',
        a: 'Not for paying. Waves keeps the running tab and works out who pays whom; you can still use Beem to send the money.',
      },
      {
        q: 'Does Waves work with PayID?',
        a: 'Waves can show the other person’s PayID and the exact amount to copy. You make the payment in your bank’s app.',
      },
      {
        q: 'Which is better for a share house?',
        a: 'If everyone has an Australian debit card and wants to pay inside one app, Beem is simpler. If you need uneven splits, other currencies or offline use, try Waves.',
      },
    ],
    sources: [
      {
        label: 'Beem product disclosure statement and terms, June 2026 (PDF)',
        url: 'https://a.storyblok.com/f/164765/x/e3aca60eed/beem_pds_tc-june-2026-final-v3-clean.pdf',
      },
      {
        label: 'Beem on the App Store (Australia)',
        url: 'https://apps.apple.com/au/app/beem-digital-wallet/id1363864739',
      },
      {
        label: 'Beem on Google Play',
        url: 'https://play.google.com/store/apps/details?id=it.beem.app',
      },
    ],
  },
  {
    slug: 'gopay-split-bill',
    checkedOn: '3 January 2027',
    name: 'GoPay Split Bill',
    h1Tail: 'A running tab for the whole trip.',
    blurb: 'Split Bill inside Indonesia’s GoPay wallet. Scans a receipt and asks friends to pay.',
    seoTitle: 'Waves vs GoPay Split Bill: trips and shared homes',
    seoDescription:
      'GoPay Split Bill and Waves compared: one-off bills or a running group tab, receipt scanning, payments, currencies and offline, and where GoPay is better.',
    summary: [
      'GoPay’s Split Bill turns one bill into payment requests inside the GoPay wallet in Indonesia, including from a photo of the receipt.',
      'Waves keeps a running balance for a group across many bills and currencies. It does not connect to GoPay or move money.',
    ],
    rows: [
      {
        feature: 'What it is',
        waves: 'A dedicated expense-splitting app',
        them: 'A feature inside a payments app',
      },
      { feature: 'Price', waves: W.price, them: 'Free app; no split-specific fee listed' },
      {
        feature: 'Running group balance',
        waves: 'Yes, across every expense in the group',
        them: 'One bill at a time, with paid status and history; a running group balance is not listed',
      },
      {
        feature: 'Settling up',
        waves: 'You pay in your own app, then record it. Waves never holds money',
        them: 'Friends pay inside GoPay from the request',
      },
      { feature: 'Receipt scanning', waves: W.receipts, them: 'Yes, from a photo of the receipt' },
      {
        feature: 'Uneven splits',
        waves: 'Amounts, shares, percentages, items or families',
        them: 'Equal or set amounts',
      },
      { feature: 'Multi-currency', waves: W.currency, them: NL },
      { feature: 'Works offline', waves: W.offline, them: NL },
      { feature: 'Data export', waves: W.export, them: NL },
      {
        feature: 'App languages',
        waves: W.languages,
        them: 'The App Store listing names English only',
      },
      { feature: 'Platforms', waves: W.platforms, them: 'iPhone and Android' },
    ],
    switchReasons: [
      {
        title: 'Many bills, one settle-up',
        body: 'On a week in Bali or in a shared house, add everything to one group and pay each other once.',
      },
      {
        title: 'Friends from abroad',
        body: 'Anyone can join with a free account, and each cost keeps the currency it was paid in.',
      },
      {
        title: 'No signal needed',
        body: 'Add a cost on the boat or in the hills. It is saved on your phone and syncs later.',
      },
    ],
    theyAreBetter: [
      {
        title: 'Paying is part of it',
        body: 'GoPay sends the request, takes the payment and marks it as paid. In Waves you pay elsewhere and record it.',
      },
      {
        title: 'One dinner with friends on GoPay',
        body: 'For a single bill where everyone uses GoPay, its Split Bill is quicker.',
      },
    ],
    move: {
      title: 'Use Waves alongside GoPay',
      steps: [
        'Create a group in Waves for the trip or the house.',
        'Add costs as they happen, in rupiah or any other currency.',
        'At the end, send the amounts Waves shows with GoPay or a bank transfer, then record each payment.',
      ],
    },
    faq: [
      {
        q: 'Does Waves connect to GoPay?',
        a: 'No. Waves shows who pays whom and how much. You send the money in GoPay or any other app, then record it in Waves.',
      },
      {
        q: 'Is GoPay Split Bill enough for a trip?',
        a: 'For one or two bills it can be. For a week of costs paid by different people, a running balance saves you from settling every bill separately.',
      },
    ],
    sources: [
      {
        label: 'GoPay: Split Bill in the GoPay app',
        url: 'https://gopay.co.id/blog/split-bill-aplikasi-gopay',
      },
      {
        label: 'GoPay: Split Bill from a receipt photo',
        url: 'https://gopay.co.id/blog/patungan-pakai-fitur-split-bill-ai',
      },
      {
        label: 'GoPay on the App Store (Indonesia)',
        url: 'https://apps.apple.com/id/app/id6446321594',
      },
      {
        label: 'GoPay on Google Play',
        url: 'https://play.google.com/store/apps/details?id=com.gojek.gopay',
      },
    ],
  },
  {
    slug: 'dana-split-bill',
    checkedOn: '3 January 2027',
    name: 'DANA Split Bill',
    h1Tail: 'For costs that do not end with one bill.',
    blurb: 'Split Bill inside Indonesia’s DANA wallet. Request shares and see who has paid.',
    seoTitle: 'Waves vs DANA Split Bill: what each does',
    seoDescription:
      'DANA Split Bill and Waves compared: payment requests or a running group tab, splits, currencies, offline and languages, and where DANA is the better pick.',
    summary: [
      'DANA’s Split Bill, also called Patungan, asks friends for their share of a bill inside the DANA wallet in Indonesia and shows who has paid.',
      'Waves keeps one balance for a group across all its costs, in any currency. It does not connect to DANA or move money.',
    ],
    rows: [
      {
        feature: 'What it is',
        waves: 'A dedicated expense-splitting app',
        them: 'A feature inside a payments app',
      },
      { feature: 'Price', waves: W.price, them: 'Free app; no split-specific fee listed' },
      {
        feature: 'Running group balance',
        waves: 'Yes, across every expense in the group',
        them: 'One bill at a time, showing who has paid; a running group balance is not listed',
      },
      {
        feature: 'Settling up',
        waves: 'You pay in your own app, then record it. Waves never holds money',
        them: 'Friends pay inside DANA',
      },
      {
        feature: 'Uneven splits',
        waves: 'Amounts, shares, percentages, items or families',
        them: 'Equal or an amount per person',
      },
      { feature: 'Receipt scanning', waves: W.receipts, them: NL },
      { feature: 'Multi-currency', waves: W.currency, them: NL },
      { feature: 'Works offline', waves: W.offline, them: NL },
      { feature: 'App languages', waves: W.languages, them: 'English and Indonesian' },
      { feature: 'Platforms', waves: W.platforms, them: 'iPhone and Android' },
    ],
    switchReasons: [
      {
        title: 'A home or a trip, not a single bill',
        body: 'Waves adds up rent, groceries and outings over weeks, then suggests a short list of payments.',
      },
      {
        title: 'More than one currency',
        body: 'Each cost keeps its own currency and the rate you chose, which helps on trips abroad.',
      },
      {
        title: 'Works without signal',
        body: 'Costs are saved on your phone first and sync when you reconnect.',
      },
    ],
    theyAreBetter: [
      {
        title: 'Requests and payment in one place',
        body: 'DANA lets friends pay from the request and shows who has paid. Waves leaves the payment to another app.',
      },
      {
        title: 'It speaks Indonesian',
        body: 'DANA’s app is available in Indonesian. Check the Waves languages above before you choose.',
      },
    ],
    move: {
      title: 'Use Waves alongside DANA',
      steps: [
        'Create a group in Waves and add the same people.',
        'Add each cost and who paid it.',
        'When you settle, send the amounts Waves shows with DANA or a bank transfer, then record each payment.',
      ],
    },
    faq: [
      {
        q: 'Does Waves connect to DANA?',
        a: 'No. Waves works out the amounts; you pay in DANA or any other app and record it.',
      },
      {
        q: 'When is DANA Split Bill the better choice?',
        a: 'When it is one bill and everyone already uses DANA. The request and the payment happen in the same app.',
      },
    ],
    sources: [
      {
        label: 'DANA help: Minta Uang, Split Bill and Patungan',
        url: 'https://www.dana.id/help-center/article/bagaimana-cara-menggunakan-fitur-minta-uang-atau-split-bill-atau-patungan',
      },
      {
        label: 'DANA: guide to Split Bill',
        url: 'https://www.dana.id/blog/panduan-lengkap-cara-menggunakan-fitur-split-bill-di-aplikasi-dana/',
      },
      {
        label: 'DANA on the App Store (Indonesia)',
        url: 'https://apps.apple.com/id/app/id1437123008',
      },
      {
        label: 'DANA on Google Play',
        url: 'https://play.google.com/store/apps/details?id=id.dana',
      },
    ],
  },
];

export const bySlug = (slug: string) => competitors.find((c) => c.slug === slug);

/** `/compare/waves-vs-splitwise` */
export const compareSlug = (c: Competitor) => `waves-vs-${c.slug}`;
export const comparePath = (c: Competitor) => `/en/compare/${compareSlug(c)}`;
