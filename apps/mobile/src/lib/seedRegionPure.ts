/**
 * A new account is born with no country and the database's default currency
 * (INR), so a first-time user in the US, UK, UAE or Australia would see rupees
 * until they found the Account screen. Seeding the phone's own region once, for
 * a fresh account only, makes every default (currency, dial code, rails) local.
 */

const FRESH_MS = 3 * 24 * 60 * 60 * 1000;

export function shouldSeedRegion(input: {
  countryCode: string | null | undefined;
  accountCreatedAt: string | null | undefined;
  now: number;
}): boolean {
  if (input.countryCode) return false; // chosen (or already seeded): never overwrite
  const created = input.accountCreatedAt ? Date.parse(input.accountCreatedAt) : NaN;
  return Number.isFinite(created) && input.now - created < FRESH_MS;
}
