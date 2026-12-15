import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';

import { PostBody, PostCard, PostMeta, postDate } from '@/components/blog';
import { CompareShell, comparePageUrl } from '@/components/compare-page';
import { StoreBadges } from '@/components/store-badges';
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
        dateModified: p.date,
        inLanguage: 'en',
        keywords: p.tags.join(', '),
        wordCount: wordCount(p),
        image: absoluteUrl('/en/opengraph-image'),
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
        <PostBody body={p.body} />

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
