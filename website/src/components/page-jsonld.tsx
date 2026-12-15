import { absoluteUrl, site } from '@/lib/site';
import { orgId, websiteId } from '@/lib/structured-data';

/**
 * BreadcrumbList + WebPage for a top-level page, plus FAQPage when the page
 * shows questions. Our own copy, not user input.
 */
export function PageJsonLd({
  locale,
  path,
  name,
  description,
  english,
  faq,
}: {
  locale: string;
  path: string;
  name: string;
  description?: string;
  /** The page body is English whatever the locale (legal pages). */
  english?: boolean;
  /** The questions the page itself renders, as [question, answer]. */
  faq?: readonly (readonly [string, string])[];
}) {
  const url = absoluteUrl(`/${locale}${path}`);
  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: site.name, item: absoluteUrl(`/${locale}`) },
          { '@type': 'ListItem', position: 2, name, item: url },
        ],
      },
      {
        '@type': 'WebPage',
        '@id': `${url}#page`,
        url,
        name,
        inLanguage: english && locale !== 'en' ? [locale, 'en'] : locale,
        ...(description ? { description } : {}),
        isPartOf: { '@id': websiteId },
        publisher: { '@id': orgId },
      },
      ...(faq?.length
        ? [
            {
              '@type': 'FAQPage',
              '@id': `${url}#faq`,
              isPartOf: { '@id': `${url}#page` },
              mainEntity: faq.map(([q, a]) => ({
                '@type': 'Question',
                name: q,
                acceptedAnswer: { '@type': 'Answer', text: a },
              })),
            },
          ]
        : []),
    ],
  };
  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c') }}
    />
  );
}
