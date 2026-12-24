import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';

import { BoardScope, NewPostPanel } from '@/components/feedback-client';
import { BoardPage, PostRow, Unavailable } from '@/components/feedback-ui';
import { isLocale } from '@/i18n/config';
import { getDictionary } from '@/i18n/dictionaries';
import { socialMetadata } from '@/lib/compare-seo';
import {
  CATEGORIES,
  listHref,
  PAGE_SIZE,
  parseListParams,
  SORTS,
  type PostCard,
} from '@/lib/feedback';
import { publicRpc } from '@/lib/feedback-api';

export const dynamicParams = false;

export function generateStaticParams() {
  return [{ locale: 'en' }];
}

export async function generateMetadata(): Promise<Metadata> {
  const t = (await getDictionary('en')).feedback;
  return socialMetadata({
    title: t.metaTitle,
    description: t.metaDescription,
    path: '/feedback',
  });
}

export default async function FeedbackPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { locale } = await params;
  if (!isLocale(locale) || locale !== 'en') notFound();
  const dict = await getDictionary('en');
  const t = dict.feedback;
  const p = parseListParams(await searchParams);

  const data = await publicRpc<{ total: number; items: PostCard[] }>('waves_feedback_list', {
    p_sort: p.sort,
    p_category: p.category,
    p_q: p.q || null,
    p_limit: PAGE_SIZE,
    p_offset: (p.page - 1) * PAGE_SIZE,
  });
  const pages = data ? Math.max(1, Math.ceil(data.total / PAGE_SIZE)) : 1;
  const pill = (on: boolean) =>
    `rounded-full px-3 py-1 text-sm ${on ? 'bg-ink text-bg' : 'bg-chip text-ink-2 hover:text-ink'}`;

  return (
    <BoardPage dict={dict} path="/feedback" kicker={t.kicker} title={t.title} subtitle={t.subtitle}>
      <NewPostPanel t={t} />

      <form action="/en/feedback" className="mt-8 flex flex-wrap items-center gap-3">
        <input type="hidden" name="sort" value={p.sort} />
        {p.category && <input type="hidden" name="category" value={p.category} />}
        <input
          type="search"
          name="q"
          defaultValue={p.q}
          placeholder={t.search}
          aria-label={t.search}
          maxLength={100}
          className="min-w-0 flex-1 rounded-md border border-line-strong bg-paper px-3 py-2 text-[0.95rem] text-ink"
        />
        <nav aria-label={t.sortLabel} className="flex gap-2">
          {SORTS.map((s) => (
            <Link
              key={s}
              href={listHref({ ...p, sort: s, page: 1 })}
              className={pill(s === p.sort)}
            >
              {t.sort[s]}
            </Link>
          ))}
        </nav>
      </form>
      <nav aria-label={t.categoryLabel} className="mt-3 flex flex-wrap gap-2">
        <Link href={listHref({ ...p, category: null, page: 1 })} className={pill(!p.category)}>
          {t.allCategories}
        </Link>
        {CATEGORIES.map((c) => (
          <Link
            key={c}
            href={listHref({ ...p, category: c, page: 1 })}
            className={pill(c === p.category)}
          >
            {t.categories[c]}
          </Link>
        ))}
      </nav>

      <div className="mt-6">
        {!data ? (
          <Unavailable t={t} />
        ) : data.items.length === 0 ? (
          <p className="rounded-xl bg-surface px-4 py-6 text-center text-ink-2">{t.noPosts}</p>
        ) : (
          <BoardScope postIds={data.items.map((i) => i.id)}>
            <ul className="space-y-3">
              {data.items.map((post) => (
                <PostRow key={post.id} post={post} t={t} />
              ))}
            </ul>
          </BoardScope>
        )}
      </div>

      {pages > 1 && (
        <nav className="mt-6 flex items-center justify-between text-sm" aria-label="Pages">
          {p.page > 1 ? (
            <Link href={listHref({ ...p, page: p.page - 1 })} className="text-blue underline">
              {t.prev}
            </Link>
          ) : (
            <span />
          )}
          <span className="text-ink-3">
            {t.page.replace('{page}', String(p.page)).replace('{pages}', String(pages))}
          </span>
          {p.page < pages ? (
            <Link href={listHref({ ...p, page: p.page + 1 })} className="text-blue underline">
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
