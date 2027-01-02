import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import { notFound } from 'next/navigation';

import { PostBody, PostCard, PostMeta, postDate } from '@/components/blog';
import { CompareShell, comparePageUrl } from '@/components/compare-page';
import { StoreBadges } from '@/components/store-badges';
import { ResourceList } from '@/components/resource-list';
import { findPost, posts, relatedPosts, wordCount } from '@/content/blog';
import { isLocale } from '@/i18n/config';
import { getDictionary } from '@/i18n/dictionaries';
import { socialMetadata } from '@/lib/compare-seo';
import { absoluteUrl, site } from '@/lib/site';
import { orgId, organizationNode } from '@/lib/structured-data';

export const dynamicParams = false;

export function generateStaticParams() {
  return posts.map((p) => ({ locale: 'en', slug: p.slug }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const p = findPost(slug);
  if (!p) return {};
  const base = socialMetadata({
    title: p.seoTitle ?? p.title,
    description: p.description,
    path: `/blog/${p.slug}`,
  });
  return {
    ...base,
    authors: [{ name: p.author }],
    openGraph: {
      ...base.openGraph,
      type: 'article',
      publishedTime: p.date,
      authors: [p.author],
      tags: p.tags,
    },
  };
}

export default async function BlogPostPage({
  params,
}: {
  params: Promise<{ locale: string; slug: string }>;
}) {
  const { locale, slug } = await params;
  const p = findPost(slug);
  if (!isLocale(locale) || locale !== 'en' || !p) notFound();
  const t = await getDictionary('en');
  const url = comparePageUrl(`/blog/${p.slug}`);

  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      organizationNode(),
      {
        '@type': 'BlogPosting',
        '@id': `${url}#post`,
        mainEntityOfPage: url,
        url,
        headline: p.title,
        description: p.description,
        datePublished: p.date,
        dateModified: p.updated,
        inLanguage: 'en',
        keywords: p.tags.join(', '),
        wordCount: wordCount(p),
        image: absoluteUrl(p.image?.src ?? '/en/opengraph-image'),
        author: { '@type': 'Organization', name: p.author, url: site.url },
        publisher: { '@id': orgId },
        isPartOf: { '@type': 'Blog', '@id': `${comparePageUrl('/blog')}#blog` },
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { name: 'Waves', path: '' },
          { name: 'Blog', path: '/blog' },
          { name: p.title, path: `/blog/${p.slug}` },
        ].map((c, i) => ({
          '@type': 'ListItem',
          position: i + 1,
          name: c.name,
          item: comparePageUrl(c.path),
        })),
      },
      ...p.body.flatMap((b) =>
        typeof b !== 'string' && 'film' in b
          ? [
              {
                '@type': 'VideoObject',
                '@id': `${url}#${b.film}`,
                name: b.name,
                description: b.caption,
                thumbnailUrl: absoluteUrl(`/films/${b.film}-v2.jpg`),
                contentUrl: absoluteUrl(`/films/${b.film}-v2.mp4`),
                uploadDate: `${p.date}T00:00:00Z`,
                duration: `PT${b.seconds}S`,
                isPartOf: { '@id': `${url}#post` },
              },
            ]
          : [],
      ),
      ...(p.faq
        ? [
            {
              '@type': 'FAQPage',
              '@id': `${url}#faq`,
              mainEntity: p.faq.map((f) => ({
                '@type': 'Question',
                name: f.q,
                acceptedAnswer: { '@type': 'Answer', text: f.a },
              })),
            },
          ]
        : []),
    ],
  };

  return (
    <CompareShell t={t} jsonLd={jsonLd}>
      <article className="mx-auto max-w-[42rem] pt-4">
        <nav aria-label="Breadcrumb" className="text-[0.8rem] text-ink-3">
          <Link href="/en" className="hover:text-ink">
            Waves
          </Link>{' '}
          <span aria-hidden="true">/</span>{' '}
          <Link href="/en/blog" className="hover:text-ink">
            Blog
          </Link>
        </nav>
        <h1 className="display mt-5 text-[clamp(1.9rem,4.2vw,2.75rem)] text-ink">{p.title}</h1>
        <div className="mt-3">
          <PostMeta post={p} />
          <p className="mt-0.5 text-[0.85rem] text-ink-3">
            By{' '}
            <Link href="/en/about" className="text-blue underline">
              Waves team
            </Link>{' '}
            · Last updated <time dateTime={p.updated}>{postDate(p.updated)}</time>
          </p>
        </div>
        {p.image ? (
          <Image
            src={p.image.src}
            alt={p.image.alt}
            width={p.image.width}
            height={p.image.height}
            unoptimized
            priority
            className="mt-8 h-auto w-full rounded-xl"
          />
        ) : null}
        {p.takeaways ? (
          <section
            aria-labelledby="takeaways"
            className="mt-8 rounded-xl border border-line bg-paper px-5 py-4"
          >
            <h2 id="takeaways" className="text-[1rem] font-semibold text-ink">
              The short answer
            </h2>
            <ul className="mt-2 list-disc space-y-1.5 ps-6 text-[0.98rem] leading-[1.65] text-ink-2 marker:text-ink-3">
              {p.takeaways.map((t) => (
                <li key={t}>{t}</li>
              ))}
            </ul>
          </section>
        ) : null}
        <PostBody body={p.body} />

        {p.faq ? (
          <section aria-labelledby="faq" className="mt-12">
            <h2 id="faq" className="text-[1.4rem] font-semibold tracking-[-0.02em] text-ink">
              Questions people ask
            </h2>
            <dl className="mt-4 space-y-5 text-[1.0625rem] leading-[1.75]">
              {p.faq.map((f) => (
                <div key={f.q}>
                  <dt className="font-semibold text-ink">{f.q}</dt>
                  <dd className="mt-1 text-ink-2">{f.a}</dd>
                </div>
              ))}
            </dl>
          </section>
        ) : null}

        {p.links ? <ResourceList id="links" heading="Useful next" items={p.links} /> : null}

        <section
          aria-labelledby="get-waves"
          className="mt-12 rounded-xl bg-surface px-5 py-5 shadow-[var(--w-shadow-sm)]"
        >
          <h2 id="get-waves" className="text-[1.15rem] font-semibold text-ink">
            Try Waves
          </h2>
          <p className="mt-1 text-[0.95rem] leading-[1.6] text-ink-2">
            Free to start on iPhone, Android and the web. No cap on people or expenses.
          </p>
          <StoreBadges t={t.stores} className="mt-4" />
        </section>

        <section aria-labelledby="more" className="mt-12">
          <h2 id="more" className="text-[1.25rem] font-semibold tracking-[-0.02em] text-ink">
            Keep reading
          </h2>
          <ul className="mt-4 space-y-4">
            {relatedPosts(p).map((o) => (
              <PostCard key={o.slug} post={o} />
            ))}
          </ul>
        </section>
      </article>
    </CompareShell>
  );
}
