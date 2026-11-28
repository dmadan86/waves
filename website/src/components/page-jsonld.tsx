import { absoluteUrl, site } from '@/lib/site';
import { orgId } from '@/lib/structured-data';

/** BreadcrumbList + WebPage for a top-level page. Our own copy, not user input. */
export function PageJsonLd({
  locale,
  path,
  name,
  description,
}: {
  locale: string;
  path: string;
  name: string;
  description?: string;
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
        inLanguage: locale,
        ...(description ? { description } : {}),
        isPartOf: { '@id': `${site.url}#site` },
        publisher: { '@id': orgId },
      },
    ],
  };
  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
    />
  );
}
