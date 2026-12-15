import { usdPlans } from './plans';
import { absoluteUrl, launchDate, site, socialLinks } from './site';

/** Stable ids so every page's JSON-LD points at the same entities (https://openwaves.ai/#org). */
export const orgId = `${site.url}/#org`;
export const appId = `${site.url}/#app`;
export const websiteId = `${site.url}/#site`;

/**
 * The full app node lives on the locale home pages only; every other page
 * points at it with this reference instead of redefining it.
 */
export const appRef = { '@id': appId } as const;

/**
 * Brand profiles confirmed in the repo (launch log, press kit; Medium renamed to @openwaves). The store
 * listings belong to the app node, so they are not repeated here.
 */
const brandProfiles = [
  site.githubUrl,
  'https://x.com/waves_app_hq',
  'https://medium.com/@openwaves',
  'https://www.producthunt.com/products/waves-3',
];

/** Markets served, lead market first. */
export const areaServed = ['US', 'GB', 'AE', 'AU', 'IN'].map((name) => ({
  '@type': 'Country',
  name,
}));

export const organizationNode = () => ({
  '@type': 'Organization',
  '@id': orgId,
  name: site.name,
  url: `${site.url}/`,
  email: site.supportEmail,
  logo: absoluteUrl('/brand/waves-mark.png'),
  areaServed,
  sameAs: [...new Set([...brandProfiles, ...socialLinks.map((l) => l.href)])],
});

/** The Waves app, with whichever install URLs are configured. */
export const appNode = (opts: {
  description: string;
  url: string;
  priceCurrency: string;
  inLanguage?: string;
}) => {
  const installUrl = [site.androidUrl, site.iosUrl].filter(Boolean);
  // Free to install everywhere; Pro is an in-app purchase, listed at the US store price.
  // Other currencies are priced by the app stores, so only English gets paid offers here.
  const offers =
    opts.priceCurrency === 'USD'
      ? [
          { '@type': 'Offer', name: 'Free', price: '0', priceCurrency: 'USD' },
          {
            '@type': 'Offer',
            name: 'Pro, monthly (in-app purchase)',
            price: usdPlans.pro.monthly.toFixed(2),
            priceCurrency: 'USD',
          },
          {
            '@type': 'Offer',
            name: 'Pro, yearly (in-app purchase)',
            price: usdPlans.pro.yearly.toFixed(2),
            priceCurrency: 'USD',
          },
        ]
      : [...new Set([opts.priceCurrency, 'USD', 'GBP', 'AED', 'AUD', 'INR'])].map((c) => ({
          '@type': 'Offer',
          price: '0',
          priceCurrency: c,
        }));
  return {
    '@type': 'MobileApplication',
    '@id': appId,
    name: site.name,
    applicationCategory: 'FinanceApplication',
    applicationSubCategory: 'Expense sharing',
    datePublished: launchDate,
    // iOS is claimed while an App Store URL is configured (default: the live listing).
    operatingSystem: site.iosUrl ? 'Android, iOS, Web' : 'Android, Web',
    description: opts.description,
    url: opts.url,
    ...(opts.inLanguage ? { inLanguage: opts.inLanguage } : {}),
    publisher: { '@id': orgId },
    ...(installUrl.length
      ? { installUrl: installUrl.length === 1 ? installUrl[0] : installUrl }
      : {}),
    areaServed,
    offers,
  };
};
