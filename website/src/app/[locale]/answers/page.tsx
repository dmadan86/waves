import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';

import { CompareShell, comparePageUrl } from '@/components/compare-page';
import { allAnswers, answersUpdated, answerTopics } from '@/content/answers';
import { isLocale } from '@/i18n/config';
import { getDictionary } from '@/i18n/dictionaries';
import { socialMetadata } from '@/lib/compare-seo';
import { site } from '@/lib/site';
import { appRef, orgId, organizationNode } from '@/lib/structured-data';

export const dynamicParams = false;

/** English only for now, like /blog and /use-cases (see route-locales.ts). */
export function generateStaticParams() {
  return [{ locale: 'en' }];
}

const path = '/answers';
const title = 'Split bills app FAQ: settling up, privacy, pricing | Waves';
const description = `${allAnswers.length} plain answers about Waves: splitting bills and rent, settling up in your payment app, trips offline, couples, Business, voice, privacy, ads and Pro.`;

export const metadata: Metadata = {
  ...socialMetadata({ title, description, path }),
  alternates: {
    canonical: comparePageUrl(path),
    types: { 'text/markdown': comparePageUrl('/answers.md') },
  },
};

const updatedLabel = new Date(`${answersUpdated}T00:00:00Z`).toLocaleDateString('en-GB', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
});

export default async function AnswersPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale) || locale !== 'en') notFound();
  const t = await getDictionary('en');
  const url = comparePageUrl(path);

  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      organizationNode(),
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { name: site.name, path: '' },
          { name: 'Answers', path },
        ].map((c, i) => ({
          '@type': 'ListItem',
          position: i + 1,
          name: c.name,
          item: comparePageUrl(c.path),
        })),
      },
      {
        '@type': 'FAQPage',
        '@id': `${url}#faq`,
        url,
        name: title,
        description,
        inLanguage: 'en',
        dateModified: answersUpdated,
        publisher: { '@id': orgId },
        about: appRef,
        mainEntity: allAnswers.map((item) => ({
          '@type': 'Question',
          '@id': `${url}#${item.id}`,
          url: `${url}#${item.id}`,
          name: item.q,
          acceptedAnswer: { '@type': 'Answer', text: item.a },
        })),
      },
    ],
  };

  const h2 = 'scroll-mt-20 text-[1.25rem] font-semibold tracking-[-0.02em] text-ink';
  const card = 'scroll-mt-20 rounded-xl bg-surface px-4 py-3 shadow-[var(--w-shadow-sm)]';

  return (
    <CompareShell t={t} jsonLd={jsonLd}>
      <article className="mx-auto max-w-3xl pt-4">
        <nav aria-label="Breadcrumb" className="text-[0.8rem] text-ink-3">
          <Link href="/en" className="hover:text-ink">
            Waves
          </Link>{' '}
          <span aria-hidden="true">/</span> <span aria-current="page">Answers</span>
        </nav>
        <h1 className="display mt-6 text-[clamp(2rem,4.5vw,3.25rem)] text-ink">
          Questions and answers
        </h1>
        <p className="mt-4 text-base leading-relaxed text-ink-2">
          Plain answers about how Waves splits, settles, syncs and charges. Each one stands on its
          own and has its own link. Checked against the app on{' '}
          <time dateTime={answersUpdated}>{updatedLabel}</time>. Also available as{' '}
          <a href="/en/answers.md" className="text-blue underline">
            Markdown
          </a>
          .
        </p>

        <nav aria-labelledby="topics-h" className="mt-8">
          <h2 id="topics-h" className="text-[0.95rem] font-semibold text-ink">
            Topics
          </h2>
          <ul className="mt-2 flex flex-wrap gap-2">
            {answerTopics.map((topic) => (
              <li key={topic.id}>
                <a
                  href={`#${topic.id}`}
                  className="inline-flex h-9 items-center rounded-full bg-surface px-4 text-[0.84rem] font-semibold text-ink-2 shadow-[var(--w-shadow-sm)] hover:text-ink"
                >
                  {topic.title}
                  <span className="ms-2 text-[0.72rem] text-ink-3">{topic.items.length}</span>
                </a>
              </li>
            ))}
          </ul>
        </nav>

        {answerTopics.map((topic) => (
          <section key={topic.id} className="mt-10" aria-labelledby={topic.id}>
            <h2 id={topic.id} className={h2}>
              {topic.title}
            </h2>
            <div className="mt-3 space-y-3">
              {topic.items.map((item) => (
                <div key={item.id} id={item.id} className={card}>
                  <h3 className="text-[0.95rem] font-semibold text-ink">
                    <a href={`#${item.id}`} className="hover:text-blue">
                      {item.q}
                    </a>
                  </h3>
                  <p className="mt-1 text-[0.9rem] leading-[1.6] text-ink-2">
                    {item.a}
                    {item.href && (
                      <>
                        {' '}
                        <Link href={item.href} className="text-blue underline">
                          Read the comparison
                        </Link>
                      </>
                    )}
                  </p>
                </div>
              ))}
            </div>
          </section>
        ))}

        <p className="mt-10 text-[0.9rem] text-ink-2">
          Not answered here? Email{' '}
          <a href={`mailto:${site.supportEmail}`} className="text-blue underline">
            {site.supportEmail}
          </a>
          , read the{' '}
          <Link href="/en/support" className="text-blue underline">
            support page
          </Link>
          , or see{' '}
          <Link href="/en/privacy" className="text-blue underline">
            what Waves holds and does not
          </Link>
          .
        </p>
      </article>
    </CompareShell>
  );
}
