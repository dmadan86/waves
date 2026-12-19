import Image from 'next/image';
import Link from 'next/link';

import { readingMinutes, type Block, type Post } from '@/content/blog';

export const postDate = (iso: string) =>
  new Date(iso).toLocaleDateString('en-GB', { dateStyle: 'long', timeZone: 'UTC' });

export function PostMeta({ post }: { post: Post }) {
  return (
    <p className="text-[0.85rem] text-ink-3">
      <time dateTime={post.date}>{postDate(post.date)}</time> · {readingMinutes(post)} min read
    </p>
  );
}

/** The post's section headings, for a one-line "In this post" summary. */
export const outlineOf = (post: Post) =>
  post.body.flatMap((b) =>
    typeof b !== 'string' && 'h' in b ? [b.h.replace(/^\d+\.\s*/, '')] : [],
  );

export function PostCard({ post, outline = false }: { post: Post; outline?: boolean }) {
  return (
    <li>
      <Link
        href={`/en/blog/${post.slug}`}
        className="block rounded-xl border border-line bg-paper px-5 py-4 transition-colors hover:border-brand-300"
      >
        <PostMeta post={post} />
        <h2 className="mt-1 text-[1.15rem] font-semibold tracking-[-0.02em] text-ink">
          {post.title}
        </h2>
        <p className="mt-1.5 text-[0.95rem] leading-[1.6] text-ink-2">{post.description}</p>
        {outline ? (
          <p className="mt-2 text-[0.85rem] leading-[1.6] text-ink-3">
            In this post: {outlineOf(post).join('; ')}.
          </p>
        ) : null}
      </Link>
    </li>
  );
}

/** Reading column: ~65 characters wide, generous leading, design-token colours only. */
export function PostBody({ body }: { body: Block[] }) {
  return (
    <div className="mt-8 text-[1.0625rem] leading-[1.8] text-ink-2">
      {body.map((b, i) =>
        typeof b === 'string' ? (
          <p key={i} className="mt-5">
            {b}
          </p>
        ) : 'h' in b ? (
          <h2
            key={i}
            className="mt-10 text-[1.4rem] leading-snug font-semibold tracking-[-0.02em] text-ink"
          >
            {b.h}
          </h2>
        ) : 'img' in b ? (
          <Image
            key={i}
            src={b.img}
            alt={b.alt}
            width={b.width}
            height={b.height}
            unoptimized
            className="mt-8 h-auto w-full rounded-xl"
          />
        ) : (
          <ul key={i} className="mt-5 list-disc space-y-2 ps-6 marker:text-ink-3">
            {b.list.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        ),
      )}
    </div>
  );
}
