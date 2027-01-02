import { post as voice } from './add-expenses-by-voice';
import { post as families } from './families-in-a-group-trip';
import { post as introducing } from './introducing-waves';
import { post as offline } from './offline-encryption-family-sync';
import { post as crew } from './pay-a-small-crew';
import { post as scenarios } from './scenarios';
import { post as price } from './splitwise-pro-price';
import { post as flat } from './split-rent-and-bills-with-flatmates';
import { post as trip } from './split-group-trip-with-families';
import { post as why } from './why-track-your-expenses';
import { post as choose } from './why-people-choose-waves';
import type { Block, Post } from './types';

export type { Block, Post };

/** Newest first. */
export const posts: Post[] = [
  offline,
  families,
  scenarios,
  introducing,
  trip,
  flat,
  crew,
  voice,
  why,
  price,
  choose,
].sort((a, b) => b.date.localeCompare(a.date));

export const findPost = (slug: string) => posts.find((p) => p.slug === slug);

const textOf = (b: Block) => {
  if (typeof b === 'string') return b;
  if ('h' in b) return b.h;
  if ('list' in b) return b.list.join(' ');
  if ('film' in b) return b.caption;
  if ('link' in b) return b.text;
  if ('table' in b) return [b.table.head, ...b.table.rows].flat().join(' ');
  return '';
};

export const wordCount = (p: Post) =>
  p.body.map(textOf).join(' ').split(/\s+/).filter(Boolean).length;

export const readingMinutes = (p: Post) => Math.max(1, Math.round(wordCount(p) / 220));

/** Posts sharing the most tags first, then the newest, up to `n`. */
export function relatedPosts(p: Post, n = 3): Post[] {
  const score = (o: Post) => o.tags.filter((t) => p.tags.includes(t)).length;
  return posts
    .filter((o) => o.slug !== p.slug)
    .sort((a, b) => score(b) - score(a))
    .slice(0, n);
}
