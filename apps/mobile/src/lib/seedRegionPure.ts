/**
 * A new account is born with no country and the database's default currency
 * (INR), so a first-time user in the US, UK, UAE or Australia would see rupees
 * until they found the Account screen. Seeding the phone's own region once, for
 * a fresh account only, makes every default (currency, dial code, rails) local.
 */

const FRESH_MS = 3 * 24 * 60 * 60 * 1000;
/** The database default: the only currency that is "untouched", never a choice. */
const UNTOUCHED = 'INR';

/** The profile patch to write, or null. Country fills when null; currency only
 *  while still the untouched default, with no groups yet, and when the region's differs. */
export function regionSeed(input: {
  countryCode: string | null | undefined;
  currency: string | null | undefined;
  accountCreatedAt: string | null | undefined;
  now: number;
  /** Synced and holding no groups (so no expenses either). */
  hasNoData: boolean;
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
    input.hasNoData &&
    input.deviceCurrency &&
    (input.currency ?? UNTOUCHED).toUpperCase() === UNTOUCHED &&
    input.deviceCurrency.toUpperCase() !== UNTOUCHED
  )
    patch.default_currency = input.deviceCurrency;
  return patch;
}
