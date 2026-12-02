/**
 * A new account is born with no country and the database's default currency
 * (INR), so a first-time user in the US, UK, UAE or Australia would see rupees
 * until they found the Account screen. Seeding the phone's own region once, for
 * a fresh account only, makes every default (currency, dial code, rails) local.
 */

const FRESH_MS = 3 * 24 * 60 * 60 * 1000;
/** The database default: the only currency that is "untouched", never a choice. */
const UNTOUCHED = 'INR';

/**
 * Whether India-only features (the bank-SMS reader parses Indian banks only) suit
 * this account. The account's country wins once chosen or seeded; until then the
 * phone's region decides. Unknown both ways: no, never a guess.
 */
export function isIndiaRegion(
  profileCountry: string | null | undefined,
  deviceCountry: string | null | undefined,
): boolean {
  return (profileCountry || deviceCountry || '').trim().toUpperCase() === 'IN';
}

/**
 * The currency to start on for an account. A fresh profile carries the database
 * default (INR) with no country until `SeedRegion` writes the phone's region,
 * which waits on the first sync (and never runs offline) — so until then a US
 * or UAE phone would show rupees on Home and in a new group. A profile with a
 * country, or any other currency, was chosen: kept. Unknown device region: the
 * stored value, never a guess.
 */
export function accountDefaultCurrency(
  profile: { default_currency?: string | null; country_code?: string | null },
  deviceCurrency: string | null,
  countryCurrency: string | null,
  /** Account age: an old account with no country is long settled on its stored currency. */
  fresh: { accountCreatedAt: string | null | undefined; now?: number },
): string | null {
  const stored = profile.default_currency || null;
  const created = fresh.accountCreatedAt ? Date.parse(fresh.accountCreatedAt) : NaN;
  const isFresh = Number.isFinite(created) && (fresh.now ?? Date.now()) - created < FRESH_MS;
  const untouched =
    isFresh && !profile.country_code && (stored ?? UNTOUCHED).toUpperCase() === UNTOUCHED;
  if (untouched && deviceCurrency) return deviceCurrency;
  return stored || countryCurrency || deviceCurrency;
}

/** The profile patch to write, or null. Country fills when null; currency only
 *  while still the untouched default, with no groups or personal records yet, and when the region's differs. */
export function regionSeed(input: {
  countryCode: string | null | undefined;
  currency: string | null | undefined;
  accountCreatedAt: string | null | undefined;
  now: number;
  /** Groups (and so their expenses) and personal records (transactions, budgets, recurring) held. */
  groupCount: number;
  personalCount: number;
  deviceCountry: string | null;
  deviceCurrency: string | null;
}): { country_code?: string; default_currency?: string } | null {
  if (input.countryCode || !input.deviceCountry) return null; // chosen or seeded: never overwrite
  const created = input.accountCreatedAt ? Date.parse(input.accountCreatedAt) : NaN;
  if (!Number.isFinite(created) || input.now - created >= FRESH_MS) return null;
  const patch: { country_code?: string; default_currency?: string } = {
    country_code: input.deviceCountry,
  };
  if (
    input.groupCount === 0 &&
    input.personalCount === 0 &&
    input.deviceCurrency &&
    (input.currency ?? UNTOUCHED).toUpperCase() === UNTOUCHED &&
    input.deviceCurrency.toUpperCase() !== UNTOUCHED
  )
    patch.default_currency = input.deviceCurrency;
  return patch;
}
