import Link from 'next/link';
import type { ReactNode } from 'react';

import { CompareShell, comparePageUrl } from '@/components/compare-page';
import type { Dictionary } from '@/i18n/dictionaries';
import { timeAgo, miniMarkdown, type PostCard, type Status } from '@/lib/feedback';
import { VoteButton } from './feedback-client';

type T = Dictionary['feedback'];

const chipTone: Record<Status, string> = {
  under_review: 'bg-chip text-ink-2',
  planned: 'bg-blue/10 text-blue',
  in_progress: 'bg-amber-100 text-amber-900',
  shipped: 'bg-green-100 text-green-900',
  closed: 'bg-chip text-ink-3',
};

export function StatusChip({ status, t }: { status: Status; t: T }) {
  return (
    <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${chipTone[status]}`}>
      {t.statuses[status]}
    </span>
  );
}

/** Page frame shared by the four pages: the site shell, a kicker, a headline and the three tabs. */
export function BoardPage({
  dict,
  path,
  kicker,
  title,
  subtitle,
  children,
}: {
  dict: Dictionary;
  path: string;
  kicker: string;
  title: string;
  subtitle: string;
  children: ReactNode;
}) {
  const t = dict.feedback;
  const tabs = [
    ['/feedback', t.navFeedback],
    ['/roadmap', t.navRoadmap],
    ['/changelog', t.navChangelog],
  ] as const;
  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { name: 'Waves', path: '' },
      { name: kicker, path },
    ].map((c, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      name: c.name,
      item: comparePageUrl(c.path),
    })),
  };
  return (
    <CompareShell t={dict} jsonLd={jsonLd}>
      <div className="mx-auto max-w-4xl pt-4">
        <nav aria-label="Feedback" className="flex gap-6 border-b border-line text-sm">
          {tabs.map(([href, label]) => (
            <Link
              key={href}
              href={`/en${href}`}
              aria-current={href === path || path.startsWith(`${href}/`) ? 'page' : undefined}
              className={
                href === path || path.startsWith(`${href}/`)
                  ? 'border-b-2 border-blue py-2 font-medium text-blue'
                  : 'py-2 text-ink-2 hover:text-blue'
              }
            >
              {label}
            </Link>
          ))}
        </nav>
        <p className="mt-8 text-xs font-semibold tracking-[0.18em] text-blue uppercase">{kicker}</p>
        <h1 className="display mt-3 text-[clamp(2rem,4.5vw,3.25rem)] text-ink">{title}</h1>
        <p className="mt-4 max-w-2xl text-base leading-relaxed text-ink-2">{subtitle}</p>
        <div className="mt-8">{children}</div>
      </div>
    </CompareShell>
  );
}

export function PostRow({ post, t, vote = true }: { post: PostCard; t: T; vote?: boolean }) {
  return (
    <li className="flex gap-4 rounded-xl bg-surface px-4 py-4 shadow-[var(--w-shadow-sm)]">
      {vote && <VoteButton id={post.id} count={post.vote_count} t={t} />}
      <div className="min-w-0 flex-1">
        <h3 className="text-[1.02rem] font-semibold text-ink">
          <Link href={`/en/feedback/${post.id}`} className="hover:text-blue">
            {post.title}
          </Link>
        </h3>
        {post.body && (
          <p className="mt-1 line-clamp-2 text-[0.9rem] leading-relaxed text-ink-2">{post.body}</p>
        )}
        <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-3">
          <StatusChip status={post.status} t={t} />
          <span>{t.categories[post.category]}</span>
          <span>{t.by.replace('{name}', post.author)}</span>
          <span>{timeAgo(post.created_at)}</span>
          <span>
            {post.comment_count} {t.comments}
          </span>
        </p>
      </div>
    </li>
  );
}

/** `**bold**` is the only inline markup. Everything is rendered as React text, never as HTML. */
function Inline({ text }: { text: string }) {
  return (
    <>
      {text
        .split(/(\*\*[^*]+\*\*)/g)
        .map((part, i) =>
          part.startsWith('**') && part.endsWith('**') && part.length > 4 ? (
            <strong key={i}>{part.slice(2, -2)}</strong>
          ) : (
            part
          ),
        )}
    </>
  );
}

export function Markdown({ source }: { source: string }) {
  return (
    <div className="space-y-3 text-[0.95rem] leading-[1.65] text-ink-2">
      {miniMarkdown(source).map((b, i) =>
        b.type === 'ul' ? (
          <ul key={i} className="list-disc space-y-1 ps-5">
            {b.items.map((item, j) => (
              <li key={j}>
                <Inline text={item} />
              </li>
            ))}
          </ul>
        ) : (
          <p key={i}>
            <Inline text={b.text} />
          </p>
        ),
      )}
    </div>
  );
}

export function Unavailable({ t }: { t: T }) {
  return <p className="rounded-xl bg-surface px-4 py-3 text-ink-2">{t.errors.unavailable}</p>;
}
