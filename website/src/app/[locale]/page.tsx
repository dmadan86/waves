import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';

import { PersonalBand } from '@/components/personal-band';
import { HomeBand } from '@/components/home-band';
import { CompaniesBand } from '@/components/companies-band';
import { DownloadBanner } from '@/components/download-banner';
import { Faq } from '@/components/faq';
import { ExploreGrid } from '@/components/explore-grid';
import { Hero } from '@/components/hero';
import { OpenSourceBand } from '@/components/open-source-band';
import { OfflineBand } from '@/components/offline-band';
import { ProofBand } from '@/components/proof-band';
import { Showcase } from '@/components/showcase';
import { Pricing } from '@/components/pricing';
import { PrivacyBand } from '@/components/privacy-band';
import { SiteFooter } from '@/components/site-footer';
import { SiteHeader } from '@/components/site-header';
import { Steps } from '@/components/steps';
import { WhoFor } from '@/components/who-for';
import { VoiceBand } from '@/components/voice-band';
import { WearablesBand } from '@/components/wearables-band';
import { isLocale } from '@/i18n/config';
import { getDictionary } from '@/i18n/dictionaries';
import { absoluteUrl, localeAlternates, site } from '@/lib/site';
import { appNode, orgId, organizationNode, websiteId } from '@/lib/structured-data';

/**
 * `/{locale}/index.md` is a twin of *this* page and no other, so this is the
 * only route that may advertise it. Declaring it on the shared layout had
 * /privacy and /terms pointing at the home document as their own alternate
 * representation, which is a different claim and a false one. The HTTP `Link:`
 * header half is scoped the same way, in proxy.ts.
 */
export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};

  return {
    alternates: {
      ...localeAlternates(locale),
      types: { 'text/markdown': absoluteUrl(`/${locale}/index.md`) },
    },
  };
}

/** Full-width chapter: neno-style alternation of light and dark bands with generous rhythm. */
function Band({ light = false, children }: { light?: boolean; children: React.ReactNode }) {
  return <div className={`${light ? 'on-light' : 'bg-bg text-ink'} py-8 lg:py-16`}>{children}</div>;
}

export default async function HomePage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();

  const t = await getDictionary(locale);

  /*
   * `SoftwareApplication` and `Organization` are the two types that still earn
   * their keep — the first for the app itself, the second because it is the
   * block search engines and language models use to resolve "Waves" to an
   * entity. `FAQPage` stays because it costs nothing, but Google retired FAQ
   * rich results in May 2026, so it is not doing SEO work any more.
   *
   * There is deliberately no `aggregateRating`: it must reflect real reviews,
   * and inventing one is a manual-action risk as well as a lie. The price is
   * zero and the currency is the locale's, not one country's.
   */
  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      organizationNode(),
      {
        '@type': 'WebSite',
        '@id': websiteId,
        name: site.name,
        // Google's site-name hint: "Waves" alone is a common word.
        alternateName: ['Waves app', 'Waves Split'],
        url: `${site.url}/`,
        inLanguage: locale,
        publisher: { '@id': orgId },
      },
      appNode({
        description: t.meta.description,
        url: absoluteUrl(`/${locale}`),
        priceCurrency: t.meta.priceCurrency,
        inLanguage: locale,
      }),
      {
        '@type': 'FAQPage',
        mainEntity: t.faq.items.map((item) => ({
          '@type': 'Question',
          name: item.q,
          acceptedAnswer: { '@type': 'Answer', text: item.a },
        })),
      },
    ],
  };

  return (
    <>
      <script
        type="application/ld+json"
        // The payload is our own copy, not user input.
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c') }}
      />

      <SiteHeader locale={locale} nav={t.nav} appUrl={site.appUrl} onDark />

      {/* The skip link targets this, so it has to be able to take focus —
          without the tabindex the jump lands on <body> and nothing changes. */}
      <main id="main" tabIndex={-1} className="overflow-x-clip">
        <Hero t={t.hero} stores={t.stores} locale={locale} announce={t.announce} />
        <Band light>
          <ExploreGrid t={t.explore} wearables={t.wearables} locale={locale} />
        </Band>
        <ProofBand t={t.proof} stores={t.stores} locale={locale} />
        <Showcase t={t.showcase} />
        <Band light>
          <WhoFor t={t.whoFor} locale={locale} />
          <Steps t={t.how} appUrl={site.appUrl} />
          <Pricing t={t.pricing} locale={locale} />
        </Band>
        <Band>
          <OfflineBand t={t.offline} />
          <VoiceBand t={t.voice} a={t.agents} locale={locale} />
          <WearablesBand t={t.wearables} />
        </Band>
        <Band light>
          <PersonalBand t={t.personal} mock={t.personalMock} locale={locale} />
          <HomeBand t={t.homeBand} locale={locale} />
          <CompaniesBand t={t.companies} mock={t.companyMock} locale={locale} />
        </Band>
        <Band>
          <PrivacyBand t={t.privacy} locale={locale} />
          <OpenSourceBand t={t.openSource} />
        </Band>
        <Band light>
          <Faq t={t.faq} />
          {locale === 'en' && (
            <p className="mx-auto w-full max-w-[73rem] px-5 pb-6 text-[0.9rem] sm:px-8">
              Coming from Splitwise?{' '}
              <Link
                href="/en/alternatives/splitwise-alternative"
                className="font-semibold underline"
              >
                See Waves as a free Splitwise alternative
              </Link>
              .
            </p>
          )}
        </Band>
        <DownloadBanner t={t.cta} stores={t.stores} result={t.hero.split.result} />
      </main>

      <SiteFooter locale={locale} t={t.footer} legal={t.legal} appUrl={site.appUrl} />
    </>
  );
}
