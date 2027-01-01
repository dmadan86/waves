import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';

import { PostCard } from '@/components/blog';
import { CompareShell, comparePageUrl } from '@/components/compare-page';
import { Lede, ResourceList } from '@/components/resource-list';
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

const lede = [
  'Waves (openwaves.ai) is an expense-splitting and household money app, and this is where the Waves team writes about shared money. The posts are practical guides: how to split a trip when two or three families travel together, how roommates can share rent and utilities without awkward chats, how a contractor can keep daily wages and advances for a small crew straight, and how to add an expense by saying it out loud.',
  'Most guides start with the method itself (what to agree on before the trip, what counts as shared, how to treat a room that is bigger than the others) and only then show where Waves does the arithmetic. If you split money with other people, the method is useful whichever app or spreadsheet you use.',
  'Every post below has a one-line summary and the sections it covers, so you can go straight to the part you need. New posts appear in the RSS feed at the bottom of the page.',
];

const beyond = [
  {
    href: '/en/answers',
    title: 'Answers',
    body: 'Short, plain answers to the questions people ask most about Waves: what is free, how settling up works, what happens offline and what we do with your data.',
  },
  {
    href: '/en/calculators',
    title: 'Calculators',
    body: 'Free calculators for splitting a bill, rent by room size, a trip and a restaurant bill with tax and tip. No sign-in needed.',
  },
  {
    href: '/en/pricing',
    title: 'Pricing',
    body: 'What Free and Pro include, what uses credits on Free, and how the Pro trial works.',
  },
  {
    href: '/en/compare',
    title: 'Compare',
    body: 'How Waves compares with other ways to split money, with the places each one is better and sources for every fact.',
  },
  {
    href: '/en/about',
    title: 'About Waves',
    body: 'Who Waves is for, how it is built and how to reach the team.',
  },
];

export default async function BlogIndex({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale) || locale !== 'en') notFound();
  const t = await getDictionary('en');

  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      organizationNode(),
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Waves', item: comparePageUrl('') },
          { '@type': 'ListItem', position: 2, name: 'Blog', item: comparePageUrl('/blog') },
        ],
      },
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
        <Lede paragraphs={lede} />
        <h2 className="mt-10 text-[1.25rem] font-semibold tracking-[-0.02em] text-ink">
          All posts
        </h2>
        <ul className="mt-4 space-y-4">
          {posts.map((p) => (
            <PostCard key={p.slug} post={p} outline />
          ))}
        </ul>
        <ResourceList
          id="beyond"
          heading="Beyond the blog"
          intro="Looking for a quick answer rather than a guide? These pages are shorter and to the point."
          items={beyond}
        />
        <p className="mt-8 text-[0.9rem] text-ink-3">
          <a href="/blog/rss.xml" className="text-blue underline">
            RSS feed
          </a>
        </p>
      </div>
    </CompareShell>
  );
}
