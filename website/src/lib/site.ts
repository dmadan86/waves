import type { Metadata } from 'next';

import { locales, type Locale, ogLocale } from '@/i18n/config';

/**
 * Everything about "where this site lives" in one place. The marketing site is
 * the apex domain; the product itself is a separate deployment, so the CTAs
 * point outward rather than into a route that does not exist here.
 */
const siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? 'https://openwaves.ai';

export const site = {
  name: 'Waves',
  domain: new URL(siteUrl).hostname,
  url: siteUrl,
  appUrl: process.env.NEXT_PUBLIC_APP_URL ?? 'https://app.openwaves.ai',
  supportEmail: process.env.NEXT_PUBLIC_SUPPORT_EMAIL ?? 'hello@openwaves.ai',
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
 * hreflang map for a path: one tag per locale plus x-default.
 *
 * English is one page for every English-speaking market, so it is tagged with
 * the bare `en`. Repeating it as en-US, en-GB, en-AU and so on, every tag
 * pointing at the same /en URL, told search engines nothing the bare tag did
 * not, and only added weight to every page head and sitemap entry.
 */
export function hreflangLanguages(supported: readonly Locale[], path = ''): Record<string, string> {
  const map: Record<string, string> = {};
  for (const l of supported) map[l] = absoluteUrl(`/${l}${path}`);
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
  fullTitle,
  supportedLocales = locales,
}: {
  locale: Locale;
  path: string;
  title: string;
  description: string;
  /** A complete search title that already names Waves; skips the `· Waves` template. */
  fullTitle?: string;
  supportedLocales?: readonly Locale[];
}): Metadata {
  const url = absoluteUrl(`/${locale}${path}`);
  const image = absoluteUrl(`/${locale}/opengraph-image`);
  const shown = fullTitle ?? title;
  return {
    title: fullTitle ? { absolute: fullTitle } : title,
    description,
    alternates: {
      canonical: url,
      languages: hreflangLanguages(supportedLocales, path),
    },
    openGraph: {
      type: 'website',
      siteName: site.name,
      title: shown,
      description,
      url,
      locale: ogLocale[locale],
      images: [{ url: image, width: 1200, height: 630, alt: shown }],
    },
    twitter: {
      card: 'summary_large_image',
      title: shown,
      description,
      images: [{ url: image, alt: shown }],
    },
  };
}
