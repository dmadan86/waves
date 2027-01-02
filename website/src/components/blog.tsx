import Image from 'next/image';
import Link from 'next/link';

import { LazyVideo } from '@/components/lazy-video';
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

/** Figures side by side; scrolls inside itself on a phone, so the page never does. */
function PostTable({ caption, head, rows }: { caption: string; head: string[]; rows: string[][] }) {
  const end = (i: number) => (i === 0 ? 'text-start' : 'text-end');
  return (
    <div role="region" aria-label={caption} tabIndex={0} className="mt-6 overflow-x-auto">
      <table className="w-full border-collapse text-[0.92rem] leading-[1.5] tabular-nums">
        <caption className="pb-2 text-start text-[0.85rem] text-ink-3">{caption}</caption>
        <thead>
          <tr className="border-b border-line text-ink">
            {head.map((h, i) => (
              <th key={h} scope="col" className={`py-2 pe-4 font-semibold last:pe-0 ${end(i)}`}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row[0]} className="border-b border-line">
              {row.map((cell, i) =>
                i === 0 ? (
                  <th key={i} scope="row" className="py-2 pe-4 text-start font-medium text-ink">
                    {cell}
                  </th>
                ) : (
                  <td key={i} className="py-2 pe-4 text-end whitespace-nowrap last:pe-0">
                    {cell}
                  </td>
                ),
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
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
          <figure key={i} className={b.phone ? 'mx-auto mt-8 max-w-[26rem]' : 'mt-8'}>
            <Image
              src={b.img}
              alt={b.alt}
              width={b.width}
              height={b.height}
              unoptimized
              className="h-auto w-full rounded-xl"
            />
            {b.caption ? (
              <figcaption className="mt-2 text-[0.85rem] leading-[1.6] text-ink-3">
                {b.caption}
              </figcaption>
            ) : null}
          </figure>
        ) : 'film' in b ? (
          <figure key={i} className="mt-8">
            <LazyVideo name={b.film} label={b.name} className="aspect-video" />
            <figcaption className="mt-2 text-[0.85rem] leading-[1.6] text-ink-3">
              {b.caption}
            </figcaption>
          </figure>
        ) : 'table' in b ? (
          <PostTable key={i} {...b.table} />
        ) : 'link' in b ? (
          <p key={i} className="mt-5">
            <Link href={b.link} className="text-blue underline">
              {b.text}
            </Link>
          </p>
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
