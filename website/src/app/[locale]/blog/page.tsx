import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';

import { PostCard } from '@/components/blog';
import { CompareShell, comparePageUrl } from '@/components/compare-page';
import { posts } from '@/content/blog';
import { isLocale } from '@/i18n/config';
import { getDictionary } from '@/i18n/dictionaries';
import { socialMetadata } from '@/lib/compare-seo';
import { absoluteUrl } from '@/lib/site';
import { orgId, organizationNode } from '@/lib/structured-data';

export const dynamicParams = false;

export function generateStaticParams() {
  return [{ locale: 'en' }];
}

const title = 'The Waves blog: shared money, trips, flats and small teams';
const description =
  'Practical, plain guides on splitting trips, rent and bills, paying a small crew, and adding expenses by voice.';

export const metadata: Metadata = {
  ...socialMetadata({ title, description, path: '/blog' }),
  alternates: {
    canonical: comparePageUrl('/blog'),
    types: { 'application/rss+xml': absoluteUrl('/blog/rss.xml') },
  },
};

export default async function BlogIndex({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale) || locale !== 'en') notFound();
  const t = await getDictionary('en');

  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      organizationNode(),
      {
        '@type': 'Blog',
        '@id': `${comparePageUrl('/blog')}#blog`,
        url: comparePageUrl('/blog'),
        name: 'The Waves blog',
        description,
        inLanguage: 'en',
        publisher: { '@id': orgId },
        blogPost: posts.map((p) => ({
          '@type': 'BlogPosting',
          headline: p.title,
          url: comparePageUrl(`/blog/${p.slug}`),
          datePublished: p.date,
        })),
      },
    ],
  };

  return (
    <CompareShell t={t} jsonLd={jsonLd}>
      <div className="mx-auto max-w-3xl pt-4">
        <nav aria-label="Breadcrumb" className="text-[0.8rem] text-ink-3">
          <Link href="/en" className="hover:text-ink">
            Waves
          </Link>{' '}
          <span aria-hidden="true">/</span> <span aria-current="page">Blog</span>
        </nav>
        <h1 className="display mt-4 text-[clamp(2rem,4.5vw,3.25rem)] text-ink">The Waves blog</h1>
        <p className="mt-4 text-base leading-relaxed text-ink-2">{description}</p>
        <ul className="mt-8 space-y-4">
          {posts.map((p) => (
            <PostCard key={p.slug} post={p} />
          ))}
        </ul>
        <p className="mt-8 text-[0.9rem] text-ink-3">
          <a href="/blog/rss.xml" className="text-blue underline">
            RSS feed
          </a>
        </p>
      </div>
    </CompareShell>
  );
}
