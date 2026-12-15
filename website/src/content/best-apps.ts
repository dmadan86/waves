import { competitors, type Cell, type Competitor } from './competitors';

/*
 * Copy for /best-bill-splitting-apps. Every competitor line here restates a fact that is already
 * on that app's /compare page (rows, theyAreBetter, summary) with its sources; nothing new is
 * claimed. Waves' limits and cons are read from the Waves cells in competitors.ts, so they follow
 * whatever those cells say.
 */

export const slugs = [
  'splitwise',
  'tricount',
  'settle-up',
  'splid',
  'spliit',
  'splitkaro',
  'venmo',
] as const;

export const byRowSlug = (slug: string): Competitor => {
  const c = competitors.find((x) => x.slug === slug);
  if (!c) throw new Error(`no competitor ${slug}`);
  return c;
};

/** A row's cell for an app, or undefined when the compare page has no such row. */
export function cell(c: Competitor, feature: string, who: 'them' | 'waves' = 'them') {
  return c.rows.find((r) => r.feature === feature)?.[who];
}

export const text = (v: Cell | undefined) =>
  v === true ? 'Yes' : v === false ? 'No' : (v ?? 'Not listed');

const splitwise = byRowSlug('splitwise');
const venmo = byRowSlug('venmo');

/** The Waves cells, taken from the pages that already show them. */
export const wavesCells = {
  limits: text(cell(splitwise, 'Free plan limits', 'waves')),
  ads: text(cell(splitwise, 'Ads', 'waves')),
  currency: text(cell(splitwise, 'Multi-currency', 'waves')),
  receipts: text(cell(splitwise, 'Receipt scanning', 'waves')),
  offline: text(cell(splitwise, 'Works offline', 'waves')),
  platforms: text(cell(splitwise, 'Platforms', 'waves')),
  privacy: text(cell(venmo, 'Privacy', 'waves')),
  signup: text(cell(byRowSlug('tricount'), 'Sign-up', 'waves')),
};

export interface AppEntry {
  slug: string;
  /** One sentence for "The short answer". */
  short: string;
  bestFor: string;
  pros: string[];
  cons: string[];
}

export const apps: Record<(typeof slugs)[number], AppEntry> = {
  splitwise: {
    slug: 'splitwise',
    short:
      'the app your friends probably already have, and the pick if you want card transaction import in the US.',
    bestFor: 'groups where everyone already uses it, or US users who want card import.',
    pros: [
      'Widely used, with about 29K ratings on the iOS App Store',
      'Offline mode with cloud sync',
      '100+ currencies',
      'iOS, Android and web; Pro can import card transactions in the US',
    ],
    cons: [
      'The free plan has a daily limit on new expenses (exact count not verified)',
      'Receipt scanning is Pro only',
      'Automatic currency conversion is Pro',
    ],
  },
  tricount: {
    slug: 'tricount',
    short:
      'the lightest option for a one-trip tab: free, no ads, and you can try it without signing up.',
    bestFor: 'a quick tab for one trip, with nothing to learn.',
    pros: [
      'Free, with no ads and no daily expense cap',
      'You can try it without signing up',
      'Works offline, with later sync, and handles several currencies',
      '37 languages on iOS',
    ],
    cons: [
      'In-app CSV and PDF export was removed when Premium was retired',
      'Receipt photo attachments are listed, but not scanning',
      'iOS and Android only on its listing',
    ],
  },
  'settle-up': {
    slug: 'settle-up',
    short: 'a long-running, offline-friendly option that shares groups by link or QR code.',
    bestFor: 'offline groups you share by link or QR, and one-off paid upgrades per group.',
    pros: [
      'Works offline and syncs later',
      'Several currencies, with exchange rates',
      'Share a group by link or QR; others can view balances without the app',
      'Rated 4.8 from about 1.8K ratings on the App Store when checked',
    ],
    cons: [
      'The free version contains ads; Premium removes them',
      'Premium is $3.99 a month or $19.99 a year (US App Store)',
      'Receipt photos and Excel export are on Premium',
    ],
  },
  splid: {
    slug: 'splid',
    short: 'a small, account-free tally for a trip, with 150+ currencies.',
    bestFor: 'a clean, simple tally with no sign-up.',
    pros: [
      'Free to download, with no sign-up',
      'Offline groups, or online sync',
      '150+ currencies with automatic conversion',
      'Lightweight to learn',
    ],
    cons: [
      'Excel export is an in-app purchase (Splid Plus, $3.99 on iOS)',
      'Receipt scanning is not listed',
      'iOS and Android only on its listing',
    ],
  },
  spliit: {
    slug: 'spliit',
    short: 'a free, open-source splitter with no ads and no account.',
    bestFor: 'people who want open source and no account at all.',
    pros: [
      'Free, open source and ad-free',
      'No account needed',
      '24 languages, translated by volunteers',
      'AI receipt scan (beta) on the web',
    ],
    cons: [
      'Anyone with a group link can read and edit the group',
      'Receipt images from the web version are sent to OpenAI',
      'Offline entry is not listed',
    ],
  },
  splitkaro: {
    slug: 'splitkaro',
    short: 'an India-focused splitter that imports Splitwise data and UPI share details.',
    bestFor: 'groups in India who want UPI share import and a Splitwise import.',
    pros: [
      'Imports Splitwise data and shared UPI payment details',
      'Premium starts around INR 37.50 a month on annual billing',
      'Expenses added offline sync later',
      '3 receipt scans a month on Free',
    ],
    cons: [
      'English only on its iOS listing',
      'PDF export is a Premium feature',
      'iOS and Android only on its listing',
    ],
  },
  venmo: {
    slug: 'venmo',
    short: 'the easiest path if every friend in a US group already has Venmo.',
    bestFor: 'US friends who all use Venmo and want to track and pay in one place.',
    pros: [
      'Track and pay in the same app',
      'Nothing new to install if everyone has Venmo',
      'Up to 30 members in a group',
    ],
    cons: [
      'A Venmo account is required',
      'Settling happens in Venmo only',
      'Currencies, offline use and receipt scanning are not listed',
    ],
  },
};
