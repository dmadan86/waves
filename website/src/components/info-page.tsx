import { comparePageUrl } from '@/components/compare-page';
import { appRef, organizationNode } from '@/lib/structured-data';

/** Shared bits of the English info pages (pricing, invite, open source, roundup). */

export type Faq = { q: string; a: string };

export const infoH2 = 'text-[1.25rem] font-semibold tracking-[-0.02em] text-ink';
export const infoCard = 'rounded-xl bg-surface px-4 py-3 shadow-[var(--w-shadow-sm)]';

/** Organization + breadcrumb (Waves > name) + FAQPage, plus any page-specific nodes. */
export function infoPageJsonLd(
  page: { name: string; path: string },
  faq: Faq[],
  extra: object[] = [],
) {
  return {
    '@context': 'https://schema.org',
    '@graph': [
      organizationNode(),
      ...extra,
      {
        '@type': 'BreadcrumbList',
        itemListElement: [{ name: 'Waves', path: '' }, page].map((c, i) => ({
          '@type': 'ListItem',
          position: i + 1,
          name: c.name,
          item: comparePageUrl(c.path),
        })),
      },
      {
        '@type': 'FAQPage',
        about: appRef,
        mainEntity: faq.map((f) => ({
          '@type': 'Question',
          name: f.q,
          acceptedAnswer: { '@type': 'Answer', text: f.a },
        })),
      },
    ],
  };
}

export function FaqSection({ faq, heading = 'Questions' }: { faq: Faq[]; heading?: string }) {
  return (
    <section className="mt-10" aria-labelledby="faq-h">
      <h2 id="faq-h" className={infoH2}>
        {heading}
      </h2>
      <dl className="mt-3 space-y-3">
        {faq.map((f) => (
          <div key={f.q} className={infoCard}>
            <dt className="text-[0.95rem] font-semibold text-ink">{f.q}</dt>
            <dd className="mt-1 text-[0.9rem] leading-[1.6] text-ink-2">{f.a}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
