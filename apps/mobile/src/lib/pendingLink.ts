/**
 * "Never lost" for a link that opens the app on something to do: the widget
 * mic's `waves:///voice?heard=…`, the plain `voice` and `capture` shortcuts, and
 * an invite (`join?token=…`).
 *
 * Such a link only reaches its screen if the router is mounted and routable at
 * that moment — not while the lock gate has the navigator unmounted, not under
 * the intro or the launch splash, not before sign-in, and a remount after
 * unlock starts again at Home. So the link is written down the moment JS sees it
 * (before any gate), and `PendingLinkReplay` re-opens it once the app can show
 * it. It stops replaying when the target screen has been reached, or — for a
 * widget sentence — when the voice screen has filed the inbox draft.
 */

const KEY = 'link.pending';
/** A link older than this is a stale tap, not something to spring on somebody. */
export const PENDING_LINK_TTL_MS = 24 * 60 * 60 * 1000;

export interface PendingLink {
  /** Route to open, e.g. `/voice?heard=…&hn=…`. */
  path: string;
  /** First path segment, e.g. `voice`. */
  base: string;
  /** Identity of this tap: the widget nonce, the invite token, else the path. */
  key: string;
  at: number;
  handled: boolean;
}

type KV = {
  getItem: (k: string) => Promise<string | null>;
  setItem: (k: string, v: string) => Promise<void>;
};

/** The resumable link a URL (or route) carries, else null. Never throws. */
export function parseResumableLink(url: string): Pick<PendingLink, 'path' | 'base' | 'key'> | null {
  try {
    const rest = url.split('#')[0]!.replace(/^(?:[a-z][a-z0-9+.-]*:\/\/)?\/*/i, '');
    const [base = '', query = ''] = rest.split('?');
    const q = new URLSearchParams(query);
    const path = `/${rest}`;
    if (base === 'voice') {
      const heard = (q.get('heard') ?? '').trim();
      // A bare `voice` link (app-icon shortcut) has nothing to lose, but must still land.
      return { path, base, key: heard ? q.get('hn') || heard : path };
    }
    if (base === 'capture') return { path, base, key: q.get('scan') ?? q.get('gallery') ?? path };
    if (base === 'join') {
      const token = q.get('token');
      return token ? { path, base, key: token } : null;
    }
    return null;
  } catch {
    return null;
  }
}

// Also kept in memory: the write below is async and a link can be replayed before it lands.
let mem: PendingLink | null = null;
const listeners = new Set<() => void>();

/** Called whenever a new link is written down (a warm tap while the app is open). */
export function onLinkStashed(cb: () => void): () => void {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

/** Write the link down. Resolves once stored; a storage failure keeps the memory copy. */
export async function stashLink(store: KV, url: string, now = Date.now()): Promise<void> {
  const p = parseResumableLink(url);
  if (!p) return;
  if (mem && mem.key === p.key && !mem.handled) return;
  mem = { ...p, at: now, handled: false };
  listeners.forEach((cb) => cb());
  try {
    await store.setItem(KEY, JSON.stringify(mem));
  } catch {
    // Storage unavailable: the in-memory copy still serves this process.
  }
}

const fresh = (p: PendingLink | null, now: number): p is PendingLink =>
  p !== null && !p.handled && now - p.at <= PENDING_LINK_TTL_MS;

/** The link still waiting to be shown, or null. Does not consume it. */
export async function pendingLink(store: KV, now = Date.now()): Promise<PendingLink | null> {
  if (mem) return fresh(mem, now) ? mem : null;
  try {
    const raw = await store.getItem(KEY);
    const stored = raw ? (JSON.parse(raw) as PendingLink) : null;
    if (fresh(stored, now)) {
      mem = stored;
      return stored;
    }
  } catch {
    // Unreadable: nothing is pending.
  }
  return null;
}

/** The link `key` has done its job: stop replaying it. */
export async function markLinkHandled(store: KV, key: string): Promise<void> {
  if (mem && mem.key === key) mem = { ...mem, handled: true };
  try {
    const raw = await store.getItem(KEY);
    const stored = raw ? (JSON.parse(raw) as PendingLink) : null;
    if (stored && stored.key === key) {
      await store.setItem(KEY, JSON.stringify({ ...stored, handled: true }));
    }
  } catch {
    // Worst case the screen opens once more and files the same sentence again.
  }
}

/** Test seam. */
export function resetPendingLink(): void {
  mem = null;
  listeners.clear();
}
