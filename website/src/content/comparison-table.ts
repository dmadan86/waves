/**
 * Data for /expense-splitting-app-comparison: one at-a-glance table, apps as columns.
 *
 * Rules: Waves cells come from the app and plans (packages/core/src/billing/plans.ts, the
 * competitors.ts `W` cells, answers.ts). Every other cell cites a source index into that
 * app's `sources`, all read on CHECKED. Unsure or not stated in those sources: "Unclear".
 * No overall score. The publisher makes Waves; the page says so.
 */
import { W } from './competitors';

export const CHECKED = '18 December 2026';

export type Verdict = 'Yes' | 'Partly' | 'No' | 'Unclear';
export type TCell = { v: Verdict; n: string; s?: number[] };

export type AppCol = {
  id: string;
  name: string;
  /** Link to the one-to-one comparison, when there is one. */
  vs?: string;
  sources: { label: string; url: string }[];
};

const waves = (label: string, url: string) => ({ label, url });

export const apps: AppCol[] = [
  {
    id: 'waves',
    name: 'Waves',
    sources: [
      waves('Waves pricing', '/en/pricing'),
      waves('Waves answers', '/en/answers'),
      waves('Waves open source', '/en/open-source'),
    ],
  },
  {
    id: 'splitwise',
    name: 'Splitwise',
    vs: '/en/compare/waves-vs-splitwise',
    sources: [
      waves('Splitwise Pro page', 'https://www.splitwise.com/pro'),
      waves('Splitwise home page', 'https://www.splitwise.com'),
      waves('Splitwise on the App Store', 'https://apps.apple.com/us/app/splitwise/id458023433'),
    ],
  },
  {
    id: 'tricount',
    name: 'Tricount',
    vs: '/en/compare/waves-vs-tricount',
    sources: [
      waves('Tricount home page', 'https://tricount.com/en'),
      waves('Tricount FAQ', 'https://help.tricount.com/en/articles/tricount-faqs'),
      waves(
        'Tricount on the App Store',
        'https://apps.apple.com/us/app/tricount-split-settle-bills/id349866256',
      ),
    ],
  },
  {
    id: 'settle-up',
    name: 'Settle Up',
    vs: '/en/compare/waves-vs-settle-up',
    sources: [
      waves(
        'Settle Up on the App Store',
        'https://apps.apple.com/us/app/settle-up-group-expenses/id737534985',
      ),
    ],
  },
  {
    id: 'splid',
    name: 'Splid',
    vs: '/en/compare/waves-vs-splid',
    sources: [
      waves('Splid website', 'https://splid.app/english'),
      waves(
        'Splid on the App Store',
        'https://apps.apple.com/us/app/splid-split-group-bills/id991473495',
      ),
    ],
  },
  {
    id: 'kittysplit',
    name: 'Kittysplit',
    vs: '/en/compare/waves-vs-kittysplit',
    sources: [
      waves('Kittysplit pricing', 'https://www.kittysplit.com/en/pricing'),
      waves('Kittysplit help', 'https://www.kittysplit.com/en/help'),
    ],
  },
  {
    id: 'cashinator',
    name: 'Cashinator',
    vs: '/en/compare/waves-vs-cashinator',
    sources: [
      waves('Cashinator website', 'https://www.cashinator.net/'),
      waves('Cashinator pricing', 'https://www.cashinator.net/pricing/'),
      waves(
        'Cashinator comparison page (published by Cashinator)',
        'https://www.cashinator.net/expense-splitting-app-comparison/',
      ),
    ],
  },
];

const NS = 'Not listed in the sources we checked.';
const u = (n = NS): TCell => ({ v: 'Unclear', n });

export type TRow = {
  id: string;
  label: string;
  /** The detailed section this row is repeated in. */
  area: string;
  cells: Record<string, TCell>;
};

export const rows: TRow[] = [
  {
    id: 'cost',
    label: 'Cost',
    area: 'Cost and ads',
    cells: {
      waves: {
        v: 'Partly',
        n: `Free to start. ${W.limits}. Pro removes ads and raises scan and voice allowances; ${W.price.replace('Free forever. ', '')}.`,
        s: [0, 1],
      },
      splitwise: {
        v: 'Partly',
        n: 'Free plan plus a Pro subscription; store prices listed from $2.99 to $39.99 by plan and country. Exact free daily limit not stated.',
        s: [0, 2],
      },
      tricount: { v: 'Yes', n: 'Free, no monthly fees; Premium discontinued.', s: [1] },
      'settle-up': {
        v: 'Partly',
        n: 'Free with ads. Premium $3.99/month or $19.99/year (US App Store); group plans from $5.99.',
        s: [0],
      },
      splid: {
        v: 'Partly',
        n: '"Splid is free"; in-app purchases listed, including Plus at $3.99 (what it covers is not stated).',
        s: [0, 1],
      },
      kittysplit: {
        v: 'Partly',
        n: 'Free for up to 9 people; Super Kitty is a one-time payment per group (INR 299 on the page we read; EUR 2.99 in some markets).',
        s: [0],
      },
      cashinator: {
        v: 'Partly',
        n: 'First journey free; USD 1.99 per extra journey or USD 7.99 for unlimited, one-time, no subscription (indicative).',
        s: [1],
      },
    },
  },
  {
    id: 'registration',
    label: 'No account needed',
    area: 'Access and platforms',
    cells: {
      waves: { v: 'No', n: W.signup + '.', s: [1] },
      splitwise: u('The pages show Sign up and Log in; whether one is required is not stated.'),
      tricount: { v: 'Partly', n: '"Try tricount without signing up."', s: [0] },
      'settle-up': u(),
      splid: { v: 'Yes', n: '"No sign-up required."', s: [0, 1] },
      kittysplit: { v: 'Yes', n: 'Accounts are optional; the group link is enough.', s: [1] },
      cashinator: { v: 'Yes', n: 'No login, no account.', s: [0] },
    },
  },
  {
    id: 'ads',
    label: 'No ads',
    area: 'Cost and ads',
    cells: {
      waves: {
        v: 'Partly',
        n: 'Free is ad-supported: banner ads on some screens, and short ads you can watch for credits. Non-personalised; Pro and the web app have none.',
        s: [0, 1],
      },
      splitwise: {
        v: 'Partly',
        n: 'Pro lists "a totally ad-free experience", so Free has ads.',
        s: [0],
      },
      tricount: { v: 'Yes', n: '"No ads. No limits."', s: [1] },
      'settle-up': {
        v: 'Partly',
        n: 'Listing says it contains advertising; Premium is ad-free.',
        s: [0],
      },
      splid: u('The listing does not say.'),
      kittysplit: u(),
      cashinator: { v: 'Yes', n: '"No Ads."', s: [0] },
    },
  },
  {
    id: 'offline',
    label: 'Add expenses offline',
    area: 'Adding expenses',
    cells: {
      waves: { v: 'Yes', n: W.offline + '.', s: [1] },
      splitwise: { v: 'Yes', n: '"Support for offline entry" in the App Store listing.', s: [2] },
      tricount: { v: 'Yes', n: 'Listed as available; the listing says "even offline".', s: [0, 2] },
      'settle-up': { v: 'Yes', n: '"Works offline and syncs when you’re back."', s: [0] },
      splid: { v: 'Yes', n: 'Works online and offline; sync is optional.', s: [0, 1] },
      kittysplit: u(),
      cashinator: {
        v: 'Yes',
        n: 'Adding works offline; joining, scanning and rate updates need internet.',
        s: [2],
      },
    },
  },
  {
    id: 'currencies',
    label: 'Foreign currencies',
    area: 'Currencies',
    cells: {
      waves: { v: 'Yes', n: W.currency + '.', s: [1] },
      splitwise: { v: 'Partly', n: '100+ currencies; automatic conversion is Pro.', s: [0, 2] },
      tricount: { v: 'Yes', n: 'Conversion listed as included.', s: [0, 2] },
      'settle-up': { v: 'Yes', n: 'All currencies with real-time exchange rates.', s: [0] },
      splid: { v: 'Yes', n: '150+ currencies with automatic conversion.', s: [0, 1] },
      kittysplit: {
        v: 'Partly',
        n: 'Several currencies in one group need Super Kitty.',
        s: [0, 1],
      },
      cashinator: { v: 'Yes', n: '160+ currencies at daily rates, own rate per expense.', s: [2] },
    },
  },
  {
    id: 'splitting',
    label: 'Splitting and households',
    area: 'Splitting and settling',
    cells: {
      waves: {
        v: 'Yes',
        n: 'Equal, exact amounts, shares, percent and by item, all free; split by family with per-family amounts; Home groups for flats.',
        s: [1],
      },
      splitwise: u(),
      tricount: u(),
      'settle-up': u(),
      splid: u(),
      kittysplit: {
        v: 'Yes',
        n: 'Equal, share, percentage and fixed splits free; family and couple presets need Super Kitty.',
        s: [0],
      },
      cashinator: u('Pick who paid and who took part; other split methods are not stated.'),
    },
  },
  {
    id: 'recurring',
    label: 'Recurring expenses',
    area: 'Adding expenses',
    cells: {
      waves: {
        v: 'Yes',
        n: 'Repeat weekly, monthly or yearly, with pause and an end date.',
        s: [1],
      },
      splitwise: {
        v: 'Yes',
        n: 'Bills can repeat weekly, fortnightly, monthly or yearly.',
        s: [1, 2],
      },
      tricount: u('Not stated.'),
      'settle-up': { v: 'Partly', n: 'Premium includes recurring and future expenses.', s: [0] },
      splid: u('Not stated.'),
      kittysplit: u('Not stated.'),
      cashinator: { v: 'Yes', n: 'Added automatically at chosen times, at no extra cost.', s: [2] },
    },
  },
  {
    id: 'receipts',
    label: 'Receipts',
    area: 'Adding expenses',
    cells: {
      waves: {
        v: 'Partly',
        n: 'Scan a bill and split by item: 20 scans a month on Free, then 2 credits each; 300 on Pro. Receipt photos can be attached.',
        s: [0, 1],
      },
      splitwise: { v: 'Partly', n: 'Receipt scanning and storage are Pro.', s: [0, 2] },
      tricount: { v: 'Partly', n: 'Expense photos; scanning not listed.', s: [2] },
      'settle-up': { v: 'Partly', n: 'Receipt photos on Premium; scanning not listed.', s: [0] },
      splid: u('Not stated as a feature.'),
      kittysplit: { v: 'Partly', n: 'Receipt and photo attachments need Super Kitty.', s: [0] },
      cashinator: {
        v: 'Partly',
        n: 'Express Scan: 5 free, then paid packs; photo attachments.',
        s: [1, 2],
      },
    },
  },
  {
    id: 'export',
    label: 'Export',
    area: 'Data and export',
    cells: {
      waves: {
        v: 'Partly',
        n: 'JSON, CSV, PDF and Excel. On the free phone app an export needs a short ad or 6 credits; the web app exports with no ad.',
        s: [1],
      },
      splitwise: { v: 'Partly', n: 'CSV export listed; JSON backups are Pro.', s: [2] },
      tricount: {
        v: 'Partly',
        n: 'In-app CSV/PDF export was part of the discontinued Premium; support can supply CSV.',
        s: [1],
      },
      'settle-up': { v: 'Partly', n: 'CSV listed free; Excel is Premium.', s: [0] },
      splid: {
        v: 'Partly',
        n: 'PDF and Excel summaries; Excel needs an in-app purchase.',
        s: [0, 1],
      },
      kittysplit: { v: 'Yes', n: 'Expenses and balances download as XLSX.', s: [1] },
      cashinator: { v: 'Yes', n: 'PDF with receipt photos, and CSV.', s: [2] },
    },
  },
  {
    id: 'permissions',
    label: 'Permissions',
    area: 'Access and platforms',
    cells: {
      waves: {
        v: 'Partly',
        n: 'Asks for camera (scans, QR), microphone (voice), contacts and location, each only for its own feature; location is optional per expense.',
        s: [1],
      },
      splitwise: u('The App Store privacy section lists data types, not device permissions.'),
      tricount: u(),
      'settle-up': u(),
      splid: u(),
      kittysplit: u(),
      cashinator: u(
        'Their comparison lists "Permissions" under a paid licence; we did not verify what it covers.',
      ),
    },
  },
  {
    id: 'browser',
    label: 'In the browser, no app',
    area: 'Access and platforms',
    cells: {
      waves: {
        v: 'Yes',
        n: 'Web app with groups, balances, settling up and recurring; the Personal space is phone only.',
        s: [1],
      },
      splitwise: { v: 'Yes', n: '"Free for iPhone, Android, and web."', s: [1] },
      tricount: u('Web version not stated.'),
      'settle-up': {
        v: 'Partly',
        n: 'Friends can view balances in a browser from a group link.',
        s: [0],
      },
      splid: u('Web version not stated.'),
      kittysplit: { v: 'Yes', n: 'Web version on any device.', s: [1] },
      cashinator: { v: 'No', n: 'App only, per their comparison page.', s: [2] },
    },
  },
  {
    id: 'voice',
    label: 'Voice entry',
    area: 'Where Waves differs',
    cells: {
      waves: { v: 'Yes', n: W.voice + '.', s: [0, 1] },
      splitwise: u(),
      tricount: u(),
      'settle-up': u(),
      splid: u(),
      kittysplit: u(),
      cashinator: u(),
    },
  },
  {
    id: 'ask',
    label: 'Ask-your-money assistant',
    area: 'Where Waves differs',
    cells: {
      waves: {
        v: 'Partly',
        n: 'Ask questions about your own spending in the Personal space on the phone: Pro, 60 a month. Groups can also be read by an AI assistant over MCP.',
        s: [0, 1],
      },
      splitwise: u(),
      tricount: u(),
      'settle-up': u(),
      splid: u(),
      kittysplit: u(),
      cashinator: u(),
    },
  },
  {
    id: 'settle',
    label: 'Settle via payment links / UPI',
    area: 'Where Waves differs',
    cells: {
      waves: { v: 'Yes', n: W.upi + '.', s: [1] },
      splitwise: u(),
      tricount: u(),
      'settle-up': u(),
      splid: u(),
      kittysplit: u(),
      cashinator: u(),
    },
  },
  {
    id: 'spaces',
    label: 'Family and business spaces',
    area: 'Where Waves differs',
    cells: {
      waves: {
        v: 'Yes',
        n: 'A Family space (shared pot, budget, private "only me" entries) on iPhone and Android, and a Business space for team expenses on phone and web.',
        s: [1],
      },
      splitwise: u(),
      tricount: u(),
      'settle-up': u(),
      splid: u(),
      kittysplit: u(),
      cashinator: u(),
    },
  },
  {
    id: 'oss',
    label: 'Open source',
    area: 'Where Waves differs',
    cells: {
      waves: { v: 'Yes', n: 'AGPL-3.0; the code is on GitHub.', s: [2] },
      splitwise: u(),
      tricount: u(),
      'settle-up': u(),
      splid: u(),
      kittysplit: u(),
      cashinator: u(),
    },
  },
];

export const areas = [
  [
    'Access and platforms',
    'Whether you need an account, what the app asks your phone for, and where it runs.',
  ],
  ['Cost and ads', 'What is free, what is paid, and whether ads sit in the free version.'],
  ['Adding expenses', 'Offline entry, recurring bills and receipts.'],
  ['Splitting and settling', 'Split types, households and how people pay each other back.'],
  ['Currencies', 'Trips and households that cross borders.'],
  ['Data and export', 'Getting your records out.'],
  [
    'Where Waves differs',
    'Features we make that the other apps do not list in the pages we read. "Unclear" there means not listed, not missing.',
  ],
] as const;
