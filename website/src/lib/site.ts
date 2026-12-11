import type { Metadata } from 'next';

import { htmlLang, locales, type Locale, ogLocale } from '@/i18n/config';

/**
 * Everything about "where this site lives" in one place. The marketing site is
 * the apex domain; the product itself is a separate deployment, so the CTAs
 * point outward rather than into a route that does not exist here.
 */
const siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? 'https://wavs.co.in';

export const site = {
  name: 'Waves',
  domain: new URL(siteUrl).hostname,
  url: siteUrl,
  appUrl: process.env.NEXT_PUBLIC_APP_URL ?? 'https://app.wavs.co.in',
  supportEmail: process.env.NEXT_PUBLIC_SUPPORT_EMAIL ?? 'hello@wavs.co.in',
  /** The app is open source (AGPL-3.0); the repo is public. */
  githubUrl: 'https://github.com/dmadan86/waves',
  /** Sales WhatsApp number, digits with country code. Empty hides the WhatsApp button. */
  salesWhatsapp: process.env.NEXT_PUBLIC_SALES_WHATSAPP ?? '',

  /*
   * Store listings. The App Store link is country-neutral: Apple sends the
   * visitor to their own storefront.
   */
  appStoreId: '6813446645',
  iosUrl: process.env.NEXT_PUBLIC_IOS_URL ?? 'https://apps.apple.com/app/id6813446645',
  androidUrl:
    process.env.NEXT_PUBLIC_ANDROID_URL ??
    'https://play.google.com/store/apps/details?id=app.waves.mobile',

  /*
   * Official social profiles. Empty hides the footer link and drops the entry
   * from the Organization `sameAs`; set the env vars once the accounts exist.
   */
  instagramUrl: process.env.NEXT_PUBLIC_INSTAGRAM_URL ?? '',
  xUrl: process.env.NEXT_PUBLIC_X_URL ?? '',
} as const;

/** Official public launch (Product Hunt launch day). Single source for JSON-LD and the launch post. */
export const launchDate = '2026-12-04';

/** Profiles that are actually configured, for the footer and structured data. */
export const socialLinks = [
  { name: 'Instagram', href: site.instagramUrl },
  { name: 'X', href: site.xUrl },
].filter((l) => l.href);

/** Absolute URL for a locale-prefixed path, used by metadata and the sitemap. */
export function absoluteUrl(path = ''): string {
  const trimmed = path.startsWith('/') ? path : `/${path}`;
  return `${site.url}${trimmed === '/' ? '' : trimmed}`;
}

/**
 * Target English-speaking markets. One /en page serves them all, so each tag points at it.
 * en-US comes from `htmlLang.en`, which is the lead market; the bare `en` covers everyone else.
 */
const englishMarkets = ['en', 'en-GB', 'en-AU', 'en-AE', 'en-IN'];

/** hreflang map for a path: one tag per locale, the English page repeated per target market. */
export function hreflangLanguages(supported: readonly Locale[], path = ''): Record<string, string> {
  const map: Record<string, string> = {};
  for (const l of supported) {
    map[htmlLang[l]] = absoluteUrl(`/${l}${path}`);
    if (l === 'en') for (const m of englishMarkets) map[m] = absoluteUrl(`/en${path}`);
  }
  map['x-default'] = absoluteUrl(`/en${path}`);
  return map;
}

/**
 * The home page's canonical URL and the hreflang map that goes with it.
 *
 * Next merges metadata shallowly: a page that declares `alternates` at all
 * replaces the layout's block entirely. The home page has to declare one,
 * because it is the only route with a Markdown twin to point at, so the rest
 * of the block lives here rather than being written out twice.
 */
export function localeAlternates(locale: Locale): NonNullable<Metadata['alternates']> {
  return {
    canonical: absoluteUrl(`/${locale}`),
    languages: hreflangLanguages(locales),
  };
}

/**
 * Metadata for a locale-prefixed page: self-canonical, hreflang for the locales
 * it exists in, and page-specific OG/Twitter text and URL. The share image is
 * named explicitly because a page that declares `openGraph` stops inheriting
 * the file-convention image.
 */
export function pageMetadata({
  locale,
  path,
  title,
  description,
  supportedLocales = locales,
}: {
  locale: Locale;
  path: string;
  title: string;
  description: string;
  supportedLocales?: readonly Locale[];
}): Metadata {
  const url = absoluteUrl(`/${locale}${path}`);
  const image = absoluteUrl(`/${locale}/opengraph-image`);
  return {
    title,
    description,
    alternates: {
      canonical: url,
      languages: hreflangLanguages(supportedLocales, path),
    },
    openGraph: {
      type: 'website',
      siteName: site.name,
      title,
      description,
      url,
      locale: ogLocale[locale],
      images: [{ url: image, width: 1200, height: 630, alt: title }],
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
      images: [{ url: image, alt: title }],
    },
  };
}
