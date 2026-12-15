import { byRowSlug } from './best-apps';
import { W } from './competitors';

/*
 * Copy for /best-travel-expense-apps, checked 15 December 2026. Competitor cells restate what each
 * app's own site said that day (docs/competitors/research.md, "Travel roundup" section); "-" means
 * the official page did not say, not that the app lacks it. Waves cells come from W.
 */

export const TRAVEL_CHECKED = '15 December 2026';
export const DASH = '—';

export const travelSlugs = ['tricount', 'splid', 'settle-up', 'splitwise', 'travelspend'] as const;
type TravelSlug = (typeof travelSlugs)[number];

/** Column order: the 5 others, then Waves. Each row lists cells in that same order. */
export const featureRows: { feature: string; cells: string[]; waves: string }[] = [
  {
    feature: 'Unlimited free expenses',
    cells: ['Yes: no daily cap', DASH, DASH, 'No: daily limit on Free', DASH],
    waves: W.limits,
  },
  { feature: 'Works offline', cells: ['Yes', 'Yes', 'Yes', 'Yes', 'Yes'], waves: 'Yes' },
  {
    feature: 'Multiple currencies',
    cells: ['Yes', '150+', 'Yes', '100+', 'Any currency'],
    waves: W.currency,
  },
  {
    feature: 'Free currency conversion',
    cells: [
      'Included (free not stated)',
      'Automatic (free not stated)',
      DASH,
      'No: Pro',
      'Automatic to home currency (free not stated)',
    ],
    waves: 'Free, but not automatic: you set the rate per bill, person or trip. No live rates',
  },
  {
    feature: 'Unequal splitting',
    cells: ['Yes: set each share', 'Yes', 'Yes (weights)', 'Yes', DASH],
    waves: 'Yes: exact amounts, shares, percentages or item by item',
  },
  {
    feature: 'Simplifies debts',
    cells: ['Suggests repayments', 'Yes', 'Yes', 'Yes', DASH],
    waves: 'Yes: fewest repayments, on by default for trip groups',
  },
  {
    feature: 'Android & iOS',
    cells: ['Yes', 'Yes', 'Yes', 'Yes', 'Yes'],
    waves: 'Yes, and web',
  },
  {
    feature: 'Ads on free plan',
    cells: ['No ads', DASH, 'Yes; Premium removes them', 'Pro is ad-free', DASH],
    waves: W.ads,
  },
  {
    feature: 'Join without an account',
    cells: [
      'Yes: try it without signing up',
      'Yes: no sign-up',
      'Viewers can see balances without the app',
      DASH,
      DASH,
    ],
    waves: 'No: joining needs a free account, and there is no guest mode in a group',
  },
  {
    feature: 'Receipt scan',
    cells: ['Photos only', DASH, 'Photos on Premium', 'Yes, Pro', DASH],
    waves: W.receipts,
  },
  { feature: 'Voice entry', cells: [DASH, DASH, DASH, DASH, DASH], waves: W.voice },
  { feature: 'Web app', cells: [DASH, DASH, 'Yes', 'Yes', DASH], waves: 'Yes' },
];

export const pickByTrip: [string, string][] = [
  [
    'Weekend trip',
    'Tricount: free, no ads, and you can try it without signing up, so nothing to set up before you leave.',
  ],
  [
    'International trip with several currencies',
    'Splid for automatic conversion across 150+ currencies, or Waves if you want to fix the rate you actually got, per bill, person or trip.',
  ],
  [
    'Two families on one trip',
    'Waves, which can split a bill by family as a unit. The other apps here do not list it.',
  ],
  [
    'Road trip',
    'Waves or Tricount: both work offline, so fuel and tolls can be added between towns. Waves adds scanning and voice entry.',
  ],
  [
    'No signal or backpacking',
    'Splid or Tricount for the lightest offline tab. Splid needs no sign-up at all.',
  ],
  [
    'Keeping to a trip budget',
    'TravelSpend: its trip overview shows spending against the budget, with a daily average and charts by day, category and country.',
  ],
];

export interface TravelEntry {
  suits: string;
  pros: string[];
  short: string;
  link: { label: string; url: string };
}

const apps = {
  tricount: {
    suits: 'the simplest free pick for most trips',
    pros: [
      'Free, with no ads and no daily expense cap',
      'You can try it without signing up',
      'Works offline, and handles several currencies with conversion included',
      'Available on iOS and Android',
    ],
    short:
      'In-app CSV and PDF export was removed with Premium; it suggests repayments, but fewest-payments simplification and a web app are not described on its pages.',
    link: { label: 'tricount.com', url: 'https://tricount.com/en' },
  },
  splid: {
    suits: 'a small tally with no sign-up and many currencies',
    pros: [
      'No sign-up required',
      'Works on and offline',
      'More than 150 currencies, converted automatically',
      'On the App Store and Google Play',
    ],
    short: 'Excel export is an in-app purchase; a web app is not listed on its site.',
    link: { label: 'splid.app', url: 'https://splid.app/english' },
  },
  'settle-up': {
    suits: 'groups that want the fewest transactions, plus a web app',
    pros: [
      'Says it minimizes the transactions and shows who pays next',
      'Works offline and syncs later, with exchange rates',
      'Share a group by link or QR; others can view balances without the app',
      'iOS, Android and web',
    ],
    short:
      'The free version has ads, and Premium (receipt photos, Excel export, no ads) costs $3.99 a month or $19.99 a year in the US App Store.',
    link: { label: 'settleup.io', url: 'https://settleup.io' },
  },
  splitwise: {
    suits: 'the app your friends probably already have',
    pros: [
      'Equal or unequal splits, and simplified debts',
      'Offline mode, 100+ currencies',
      'iPhone, Android and web',
      'Widely used, with about 29K ratings on the iOS App Store',
    ],
    short:
      'The free plan has a daily limit on new expenses, and currency conversion and receipt scanning are Pro.',
    link: { label: 'splitwise.com', url: 'https://www.splitwise.com' },
  },
  travelspend: {
    suits: 'keeping to a trip budget',
    pros: [
      'Shows total spent against your budget, with a daily average',
      'Charts by day, category and country',
      'Works offline; any currency, converted to your home currency',
      'Group members can add what they paid and see balances and settlements',
    ],
    short:
      'It is a budget tracker first: unequal splitting and debt simplification are not listed, and Premium holds the extras (prices are not on its site).',
    link: { label: 'travel-spend.com', url: 'https://travel-spend.com' },
  },
} satisfies Record<TravelSlug, TravelEntry>;

export const travelApps = apps as Record<TravelSlug, TravelEntry>;

export const wavesTravel = {
  pros: [
    'Works offline: every expense is saved on the phone first',
    'Every currency, free, with the rate you actually got',
    'Splits a bill by family as a unit, or by exact amount, shares or percentage',
    'Voice entry in English, Hindi, Tamil, Arabic and Hinglish, and receipt scanning',
  ],
  cons: [
    'Newer and smaller than Splitwise and Tricount',
    'Ads on Free (Pro removes them)',
    'A free account is needed to join a group',
    'Exports cost 6 credits on Free',
    'Currency rates are set by you, not live',
  ],
};

export const appName = (s: TravelSlug) => byRowSlug(s).name;
