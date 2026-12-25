import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

import { BoardPage, PostRow, Unavailable } from '@/components/feedback-ui';
import { isLocale } from '@/i18n/config';
import { getDictionary } from '@/i18n/dictionaries';
import { socialMetadata } from '@/lib/compare-seo';
import { publicRpc, type Roadmap } from '@/lib/feedback-api';

export const dynamicParams = false;
export const revalidate = 60;

export function generateStaticParams() {
  return [{ locale: 'en' }];
}

export async function generateMetadata(): Promise<Metadata> {
  const t = (await getDictionary('en')).feedback;
  return socialMetadata({
    title: t.roadmapMetaTitle,
    description: t.roadmapMetaDescription,
    path: '/roadmap',
  });
}

export default async function RoadmapPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale) || locale !== 'en') notFound();
  const dict = await getDictionary('en');
  const t = dict.feedback;
  const data = await publicRpc<Roadmap>('waves_feedback_roadmap', {}, 60);
  const columns = [
    ['planned', data?.planned],
    ['in_progress', data?.in_progress],
    ['shipped', data?.shipped],
  ] as const;

  return (
    <BoardPage
      dict={dict}
      path="/roadmap"
      kicker={t.roadmapKicker}
      title={t.roadmapTitle}
      subtitle={t.roadmapSubtitle}
    >
      {!data ? (
        <Unavailable t={t} />
      ) : (
        <div className="grid gap-6 md:grid-cols-3">
          {columns.map(([status, posts]) => (
            <section key={status} aria-labelledby={`${status}-h`}>
              <h2 id={`${status}-h`} className="text-[1.05rem] font-semibold text-ink">
                {t.statuses[status]} <span className="text-ink-3">{posts?.length ?? 0}</span>
              </h2>
              {posts?.length ? (
                <ul className="mt-3 space-y-3">
                  {posts.map((post) => (
                    <PostRow key={post.id} post={post} t={t} vote={false} />
                  ))}
                </ul>
              ) : (
                <p className="mt-3 text-sm text-ink-3">{t.roadmapEmpty}</p>
              )}
            </section>
          ))}
        </div>
      )}
    </BoardPage>
  );
}
