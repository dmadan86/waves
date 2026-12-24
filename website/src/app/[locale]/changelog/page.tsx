import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';

import { BoardPage, Markdown, Unavailable } from '@/components/feedback-ui';
import { isLocale } from '@/i18n/config';
import { getDictionary } from '@/i18n/dictionaries';
import { socialMetadata } from '@/lib/compare-seo';
import { PAGE_SIZE } from '@/lib/feedback';
import { publicRpc, type ChangelogEntry } from '@/lib/feedback-api';

export const dynamicParams = false;
export const revalidate = 60;

export function generateStaticParams() {
  return [{ locale: 'en' }];
}

export async function generateMetadata(): Promise<Metadata> {
  const t = (await getDictionary('en')).feedback;
  return socialMetadata({
    title: t.changelogMetaTitle,
    description: t.changelogMetaDescription,
    path: '/changelog',
  });
}

export default async function ChangelogPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ page?: string }>;
}) {
  const { locale } = await params;
  if (!isLocale(locale) || locale !== 'en') notFound();
  const dict = await getDictionary('en');
  const t = dict.feedback;
  const page = Math.min(Math.max(Math.floor(Number((await searchParams).page)) || 1, 1), 500);
  const data = await publicRpc<{ total: number; items: ChangelogEntry[] }>(
    'waves_changelog_list',
    { p_limit: PAGE_SIZE, p_offset: (page - 1) * PAGE_SIZE },
    60,
  );
  const pages = data ? Math.ceil(data.total / PAGE_SIZE) : 1;

  return (
    <BoardPage
      dict={dict}
      path="/changelog"
      kicker={t.changelogKicker}
      title={t.changelogTitle}
      subtitle={t.changelogSubtitle}
    >
      {!data ? (
        <Unavailable t={t} />
      ) : data.items.length === 0 ? (
        <p className="rounded-xl bg-surface px-4 py-6 text-center text-ink-2">{t.changelogEmpty}</p>
      ) : (
        <ol className="space-y-8">
          {data.items.map((e) => (
            <li key={e.id} className="rounded-xl bg-surface px-5 py-5 shadow-[var(--w-shadow-sm)]">
              <time dateTime={e.published_at} className="text-xs font-semibold text-ink-3">
                {new Date(e.published_at).toLocaleDateString('en-GB', {
                  day: 'numeric',
                  month: 'long',
                  year: 'numeric',
                  timeZone: 'UTC',
                })}
              </time>
              <h2 className="mt-1 text-[1.2rem] font-semibold tracking-[-0.02em] text-ink">
                {e.title}
              </h2>
              <div className="mt-3">
                <Markdown source={e.body} />
              </div>
              {e.posts.length > 0 && (
                <p className="mt-4 text-sm text-ink-3">
                  {t.shippedFrom}:{' '}
                  {e.posts.map((post, i) => (
                    <span key={post.id}>
                      {i > 0 && ', '}
                      <Link href={`/en/feedback/${post.id}`} className="text-blue underline">
                        {post.title}
                      </Link>
                    </span>
                  ))}
                </p>
              )}
            </li>
          ))}
        </ol>
      )}
      {pages > 1 && (
        <nav className="mt-6 flex items-center justify-between text-sm" aria-label="Pages">
          {page > 1 ? (
            <Link href={`/en/changelog?page=${page - 1}`} className="text-blue underline">
              {t.prev}
            </Link>
          ) : (
            <span />
          )}
          {page < pages ? (
            <Link href={`/en/changelog?page=${page + 1}`} className="text-blue underline">
              {t.next}
            </Link>
          ) : (
            <span />
          )}
        </nav>
      )}
    </BoardPage>
  );
}
