import type { PostCard } from './feedback';

/**
 * Server-side reads for the board: the public anon key calling the anon-callable
 * `waves_feedback_*` / `waves_changelog_list` functions. A missing key or a failed
 * call gives null, and the page says the board is unavailable instead of crashing.
 */
export async function publicRpc<T>(fn: string, args: object, revalidate = 30): Promise<T | null> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return null;
  try {
    const res = await fetch(`${url}/rest/v1/rpc/${fn}`, {
      method: 'POST',
      headers: { apikey: key, authorization: `Bearer ${key}`, 'content-type': 'application/json' },
      body: JSON.stringify(args),
      next: { revalidate },
      signal: AbortSignal.timeout(5000),
    });
    return res.ok ? ((await res.json()) as T) : null;
  } catch {
    return null;
  }
}

export interface Comment {
  id: string;
  body: string;
  created_at: string;
  author: string;
  mine: boolean;
}
export interface ChangelogEntry {
  id: string;
  title: string;
  body: string;
  published_at: string;
  posts: { id: string; title: string }[];
}
export interface Roadmap {
  planned: PostCard[];
  in_progress: PostCard[];
  shipped: PostCard[];
}
