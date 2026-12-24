/**
 * Pure helpers for the feedback board, roadmap and changelog. No imports, so the
 * node self-check (tests/feedback.test.mjs) can load it. The same limits are
 * enforced again in the database (migration 20270423090000_feedback_board).
 */

export const CATEGORIES = [
  'feature',
  'improvement',
  'bug',
  'splitting',
  'personal',
  'voice',
  'web',
  'other',
] as const;
export const STATUSES = ['under_review', 'planned', 'in_progress', 'shipped', 'closed'] as const;
export const SORTS = ['top', 'trending', 'new'] as const;
export type Category = (typeof CATEGORIES)[number];
export type Status = (typeof STATUSES)[number];
export type Sort = (typeof SORTS)[number];

export const LIMITS = { title: 120, body: 4000, comment: 2000 } as const;
export const PAGE_SIZE = 20;

export interface PostCard {
  id: string;
  title: string;
  body: string;
  category: Category;
  status: Status;
  vote_count: number;
  comment_count: number;
  created_at: string;
  author: string;
  mine: boolean;
}

/** The first thing wrong with a post, as a key into `errors`, or null. */
export function validatePost(input: { title: string; body: string; category: string }) {
  if (!input.title.trim() || input.title.trim().length > LIMITS.title) return 'invalid_input';
  if (input.body.length > LIMITS.body) return 'invalid_input';
  if (!(CATEGORIES as readonly string[]).includes(input.category)) return 'invalid_input';
  return null;
}

export function validateComment(body: string) {
  return body.trim() && body.trim().length <= LIMITS.comment ? null : 'invalid_input';
}

/** Search-param values from the URL, clamped to what the database accepts. */
export function parseListParams(sp: Record<string, string | string[] | undefined>) {
  const one = (k: string) => (Array.isArray(sp[k]) ? sp[k]![0] : sp[k]) ?? '';
  const sort = (SORTS as readonly string[]).includes(one('sort')) ? (one('sort') as Sort) : 'top';
  const category = (CATEGORIES as readonly string[]).includes(one('category'))
    ? (one('category') as Category)
    : null;
  const page = Math.min(Math.max(Math.floor(Number(one('page'))) || 1, 1), 500);
  return { sort, category, q: one('q').trim().slice(0, 100), page };
}

/** The /feedback URL for a set of params; defaults are left out. */
export function listHref(p: { sort?: Sort; category?: string | null; q?: string; page?: number }) {
  const qs = new URLSearchParams();
  if (p.sort && p.sort !== 'top') qs.set('sort', p.sort);
  if (p.category) qs.set('category', p.category);
  if (p.q) qs.set('q', p.q);
  if (p.page && p.page > 1) qs.set('page', String(p.page));
  const s = qs.toString();
  return `/en/feedback${s ? `?${s}` : ''}`;
}

/** "3 days ago". English only, like the board. */
export function timeAgo(iso: string, now = Date.now()): string {
  const s = Math.max(0, Math.round((now - new Date(iso).getTime()) / 1000));
  const units: [number, string][] = [
    [31536000, 'year'],
    [2592000, 'month'],
    [86400, 'day'],
    [3600, 'hour'],
    [60, 'minute'],
  ];
  for (const [size, name] of units) {
    if (s >= size) {
      const n = Math.floor(s / size);
      return `${n} ${name}${n === 1 ? '' : 's'} ago`;
    }
  }
  return 'just now';
}

/** The error key for a PostgREST / GoTrue failure body. */
export function errorKey(message: unknown): string {
  const m = typeof message === 'string' ? message : '';
  for (const k of ['sign_in_required', 'invalid_input', 'rate_limited', 'not_found', 'has_votes']) {
    if (m.includes(k)) return k;
  }
  return 'network';
}

export type Block = { type: 'p'; text: string } | { type: 'ul'; items: string[] };

/**
 * Just enough markdown for changelog entries: paragraphs and "- " bullet lists.
 * Inline `**bold**` is handled by the renderer. Anything else stays plain text,
 * and nothing becomes HTML.
 */
export function miniMarkdown(src: string): Block[] {
  const blocks: Block[] = [];
  for (const chunk of src.replace(/\r/g, '').split(/\n{2,}/)) {
    const lines = chunk.split('\n').filter((l) => l.trim());
    if (!lines.length) continue;
    if (lines.every((l) => /^\s*[-*] /.test(l))) {
      blocks.push({ type: 'ul', items: lines.map((l) => l.replace(/^\s*[-*] /, '').trim()) });
    } else {
      blocks.push({ type: 'p', text: lines.join(' ').trim() });
    }
  }
  return blocks;
}
