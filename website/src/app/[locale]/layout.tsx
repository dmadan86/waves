import type { Metadata, Viewport } from 'next';
import { headers } from 'next/headers';
import { notFound } from 'next/navigation';
import {
  IBM_Plex_Mono,
  Noto_Sans_Arabic,
  Noto_Sans_Devanagari,
  Noto_Sans_Tamil,
  Onest,
} from 'next/font/google';
import localFont from 'next/font/local';
import { Analytics } from '@vercel/analytics/next';

import { PageViewBeacon } from '@/components/page-view-beacon';

import '../globals.css';
import { dirFor, htmlLang, isLocale, locales, type Locale, ogLocale } from '@/i18n/config';
import { getDictionary } from '@/i18n/dictionaries';
import { absoluteUrl, localeAlternates, site } from '@/lib/site';

/*
 * Three faces, all SIL OFL 1.1, all self-hosted. The licence text for the two
 * local ones sits next to the font file in `src/fonts`.
 *
 * Overused Grotesk is one variable file covering 300–900, so the whole weight
 * range costs a single 92 kB request. Departure Mono is the pixel face and is
 * used only for the wordmark and for Latin digits — it has no Tamil,
 * Devanagari or Arabic glyphs, so it must never be put on translated prose.
 */
const grotesk = localFont({
  src: '../../fonts/OverusedGrotesk-VF.woff2',
  weight: '300 900',
  variable: '--font-grotesk',
  display: 'swap',
  // Metrics from the file, so the fallback holds the same space and the
  // headline does not jump when the real face arrives.
  adjustFontFallback: 'Arial',
});

const departure = localFont({
  src: '../../fonts/DepartureMono-Regular.woff2',
  weight: '400',
  variable: '--font-departure',
  display: 'swap',
  adjustFontFallback: false,
});

const plex = IBM_Plex_Mono({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-plex',
  display: 'swap',
  preload: false, // not above the fold; keeps the hero's bandwidth
});

// Orbit display face: thin headlines on the dark hero (website/design.md).
const onest = Onest({
  subsets: ['latin'],
  weight: ['200', '300'],
  variable: '--font-onest',
  display: 'swap',
  preload: false,
});

const notoArabic = Noto_Sans_Arabic({
  subsets: ['arabic'],
  variable: '--font-arabic',
  display: 'swap',
});

const notoDevanagari = Noto_Sans_Devanagari({
  subsets: ['devanagari'],
  variable: '--font-devanagari',
  display: 'swap',
});

const notoTamil = Noto_Sans_Tamil({
  subsets: ['tamil'],
  variable: '--font-tamil',
  display: 'swap',
});

/** Only the script this page is written in is loaded. */
const scriptFont: Record<Locale, string> = {
  en: '',
  ar: notoArabic.variable,
  hi: notoDevanagari.variable,
  ta: notoTamil.variable,
};

export function generateStaticParams() {
  return locales.map((locale) => ({ locale }));
}

export const viewport: Viewport = {
  /* Orbit is dark by default; the light theme is an opt-in from the header. */
  themeColor: '#06142B',
  colorScheme: 'dark light',
};

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  const t = await getDictionary(locale);

  return {
    metadataBase: new URL(site.url),
    title: { default: t.meta.title, template: `%s · ${site.name}` },
    description: t.meta.description,
    applicationName: site.name,
    // The Markdown alternate is *not* declared here: this layout also wraps
    // /privacy, /terms and the 404, and none of them have a Markdown twin.
    // The home page adds it to its own copy of this block.
    alternates: localeAlternates(locale),
    openGraph: {
      type: 'website',
      siteName: site.name,
      title: t.meta.title,
      description: t.meta.description,
      url: absoluteUrl(`/${locale}`),
      locale: ogLocale[locale],
    },
    twitter: {
      card: 'summary_large_image',
      title: t.meta.title,
      description: t.meta.description,
    },
    robots: { index: true, follow: true },
    // Bing site verification: must stay permanently, or Bing Webmaster Tools drops the site.
    verification: { other: { 'msvalidate.01': 'B7CC11553E8933FFC7A50AA4190A5FE8' } },
    other: { 'apple-itunes-app': `app-id=${site.appStoreId}` },
  };
}

/*
 * The theme is resolved before the first paint. Without this the page renders
 * in the OS theme and then snaps to the stored choice, which is a white flash
 * for anyone who chose dark. It is deliberately tiny and dependency-free, and
 * it fails closed: any error leaves the OS preference in charge.
 */
const themeScript = `try{var t=localStorage.getItem('waves-theme');if(t==='dark'||t==='light'){document.documentElement.classList.add('theme-'+t)}}catch(e){}`;

export default async function LocaleLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  // Set by proxy.ts; reading it opts every page into per-request rendering (CSP nonce).
  const nonce = (await headers()).get('x-nonce') ?? undefined;

  return (
    <html
      lang={htmlLang[locale]}
      dir={dirFor(locale)}
      className={`${grotesk.variable} ${departure.variable} ${plex.variable} ${onest.variable} ${scriptFont[locale]}`}
      suppressHydrationWarning
      data-dbg={String((await headers()).get('content-security-policy')).slice(0, 80)}
    >
      <head>
        {/* Our own literal, not user input. */}
        <script nonce={nonce} dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="min-h-screen antialiased">
        {children}
        <Analytics />
        <PageViewBeacon />
      </body>
    </html>
  );
}
