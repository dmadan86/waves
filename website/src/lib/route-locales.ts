import { defaultLocale, locales, type Locale } from '../i18n/config';

/**
 * Route families that exist in English only. The proxy, the sitemap and any
 * future translation links read this one list, so they cannot disagree. When a
 * family gets translations, drop it here and add the locales it now has.
 */
const englishOnlyPrefixes = [
  '/compare',
  '/alternatives',
  '/press',
  '/feedback',
  '/roadmap',
  '/changelog',
  '/security',
  '/use-cases',
  '/blog',
  '/answers',
  '/expense-splitting-app-comparison',
  '/best-bill-splitting-apps',
  '/best-travel-expense-apps',
  '/open-source',
  '/invite',
  '/pricing',
  '/about',
  '/calculators',
  '/split-bill-calculator',
  '/rent-split-calculator',
  '/trip-expense-calculator',
  '/restaurant-bill-calculator',
  '/used-furniture-price-calculator',
  '/guest-stay-cost-calculator',
  '/noisy-neighbour-cost-calculator',
  '/contents-insurance-calculator',
  '/tools',
] as const;

/** Exact path-boundary match: `/press` and `/press/x`, never `/pressroom`. */
export function isEnglishOnlyPath(path: string): boolean {
  return englishOnlyPrefixes.some((p) => path === p || path.startsWith(`${p}/`));
}

/** Locales a locale-less path (`/press`, `/privacy`) is published in. */
export function routeLocales(path: string): readonly Locale[] {
  return isEnglishOnlyPath(path) ? [defaultLocale] : locales;
}
