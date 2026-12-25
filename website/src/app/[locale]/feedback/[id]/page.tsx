import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';

import { BoardScope, CommentForm, DeleteButton, VoteButton } from '@/components/feedback-client';
import { BoardPage, StatusChip, Unavailable } from '@/components/feedback-ui';
import { isLocale } from '@/i18n/config';
import { getDictionary } from '@/i18n/dictionaries';
import { socialMetadata } from '@/lib/compare-seo';
import { timeAgo, type PostCard } from '@/lib/feedback';
import { publicRpc, type Comment } from '@/lib/feedback-api';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
type Detail = { post: PostCard; comments: Comment[] } | null;

// A post can be added or removed at any time, so ids are not known at build time.
export function generateStaticParams() {
  return [{ locale: 'en' }];
}

const load = (id: string) => publicRpc<Detail>('waves_feedback_get', { p_id: id }, 0);

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string; id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const d = UUID.test(id) ? await load(id) : null;
  if (!d) return { robots: { index: false } };
  return socialMetadata({
    title: `${d.post.title} · Waves feedback`,
    description: d.post.body.slice(0, 160) || d.post.title,
    path: `/feedback/${id}`,
  });
}

export default async function PostPage({
  params,
}: {
  params: Promise<{ locale: string; id: string }>;
}) {
  const { locale, id } = await params;
  if (!isLocale(locale) || locale !== 'en' || !UUID.test(id)) notFound();
  const dict = await getDictionary('en');
  const t = dict.feedback;
  const d = await load(id);
  if (d === null) {
    // Distinguish a missing post (null from the function) from an unreachable board.
    const probe = await publicRpc<unknown>('waves_feedback_roadmap', {}, 0);
    if (probe) notFound();
  }

  return (
    <BoardPage
      dict={dict}
      path="/feedback"
      kicker={t.kicker}
      title={d?.post.title ?? t.title}
      subtitle=""
    >
      <Link href="/en/feedback" className="text-sm text-blue underline">
        ← {t.back}
      </Link>
      {!d ? (
        <div className="mt-4">
          <Unavailable t={t} />
        </div>
      ) : (
        <BoardScope postIds={[d.post.id]} detailId={d.post.id}>
          <article className="mt-4 flex gap-4 rounded-xl bg-surface px-4 py-5 shadow-[var(--w-shadow-sm)]">
            <VoteButton id={d.post.id} count={d.post.vote_count} t={t} />
            <div className="min-w-0 flex-1">
              <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-3">
                <StatusChip status={d.post.status} t={t} />
                <span>{t.categories[d.post.category]}</span>
                <span>{t.by.replace('{name}', d.post.author)}</span>
                <span>{timeAgo(d.post.created_at)}</span>
                <DeleteButton kind="post" id={d.post.id} t={t} />
              </p>
              {d.post.body && (
                <p className="mt-3 text-[0.95rem] leading-[1.65] whitespace-pre-line text-ink-2">
                  {d.post.body}
                </p>
              )}
            </div>
          </article>

          <section className="mt-8" aria-labelledby="comments-h">
            <h2
              id="comments-h"
              className="text-[1.25rem] font-semibold tracking-[-0.02em] text-ink"
            >
              {d.post.comment_count} {t.comments}
            </h2>
            <ul className="mt-3 space-y-3">
              {d.comments.map((c) => (
                <li
                  key={c.id}
                  className="rounded-xl bg-surface px-4 py-3 shadow-[var(--w-shadow-sm)]"
                >
                  <p className="flex flex-wrap items-center gap-x-3 text-xs text-ink-3">
                    <span className="font-semibold text-ink-2">{c.author}</span>
                    <span>{timeAgo(c.created_at)}</span>
                    <DeleteButton kind="comment" id={c.id} t={t} />
                  </p>
                  <p className="mt-1 text-[0.92rem] leading-relaxed whitespace-pre-line text-ink-2">
                    {c.body}
                  </p>
                </li>
              ))}
            </ul>
            <div className="mt-6 rounded-xl bg-surface p-5 shadow-[var(--w-shadow-sm)]">
              <CommentForm postId={d.post.id} t={t} />
            </div>
          </section>
        </BoardScope>
      )}
    </BoardPage>
  );
}
