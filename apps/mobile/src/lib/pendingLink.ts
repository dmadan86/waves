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
  /** Inbox draft the widget sentence was filed as, so a replay updates it instead of filing a second. */
  draftId?: string;
  filedAt?: number;
}

type KV = {
  getItem: (k: string) => Promise<string | null>;
  setItem: (k: string, v: string) => Promise<void>;
};

/** The longest sentence kept: a widget recogniser never returns more, a crafted link might. */
export const MAX_HEARD_CHARS = 500;
const SAFE_ID = /^[\w.~-]{1,200}$/;
const SAFE_FLAG = /^\w{1,40}$/;

/**
 * The resumable link a URL carries, else null. The path is rebuilt from an
 * allowlist of targets and params — nothing else of the input is replayed — so a
 * crafted link cannot steer the app to another route. Never throws.
 */
export function parseResumableLink(url: string): Pick<PendingLink, 'path' | 'base' | 'key'> | null {
  try {
    const scheme = /^([a-z][a-z0-9+.-]*):\/\//i.exec(url)?.[1]?.toLowerCase();
    if (scheme !== undefined && scheme !== 'waves' && scheme !== 'exp+waves') return null;
    const rest = url.split('#')[0]!.replace(/^(?:[a-z][a-z0-9+.-]*:\/\/)?\/*/i, '');
    const [base = '', query = ''] = rest.split('?');
    const q = new URLSearchParams(query);
    const out = new URLSearchParams();
    const flag = (name: string): string | null => {
      const v = q.get(name);
      return v !== null && SAFE_FLAG.test(v) ? v : null;
    };
    if (base === 'voice') {
      const heard = (q.get('heard') ?? '').trim().slice(0, MAX_HEARD_CHARS);
      if (!heard) return { path: '/voice', base, key: '/voice' };
      const hn = flag('hn');
      out.set('heard', heard);
      if (hn) out.set('hn', hn);
      return { path: `/voice?${out}`, base, key: hn ?? heard };
    }
    if (base === 'capture') {
      for (const name of ['scan', 'gallery', 'category']) {
        const v = flag(name);
        if (v) out.set(name, v);
      }
      const qs = out.toString();
      return { path: qs ? `/capture?${qs}` : '/capture', base, key: qs || '/capture' };
    }
    if (base === 'join') {
      const token = q.get('token');
      if (token === null || !SAFE_ID.test(token)) return null;
      out.set('token', token);
      return { path: `/join?${out}`, base, key: token };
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

/** A plain link carries nothing to lose, so it only replays for a moment, not a day. */
export const PLAIN_LINK_TTL_MS = 2 * 60 * 1000;

export const carriesSentence = (p: Pick<PendingLink, 'path'>): boolean => p.path.includes('heard=');

/**
 * Once its draft is saved a sentence is safe in Review; it is only replayed (for the person to
 * see it) if the app was interrupted — the lock gate — so only for a few minutes.
 */
export const FILED_REPLAY_TTL_MS = 10 * 60 * 1000;

const fresh = (p: PendingLink | null, now: number): p is PendingLink =>
  p !== null &&
  !p.handled &&
  (p.filedAt !== undefined
    ? now - p.filedAt <= FILED_REPLAY_TTL_MS
    : now - p.at <= (carriesSentence(p) ? PENDING_LINK_TTL_MS : PLAIN_LINK_TTL_MS));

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

async function patchLink(store: KV, key: string, patch: Partial<PendingLink>): Promise<void> {
  if (mem && mem.key === key) mem = { ...mem, ...patch };
  try {
    const raw = await store.getItem(KEY);
    const stored = raw ? (JSON.parse(raw) as PendingLink) : null;
    if (stored && stored.key === key) {
      await store.setItem(KEY, JSON.stringify({ ...stored, ...patch }));
    }
  } catch {
    // Worst case the screen opens once more and reuses the same draft.
  }
}

/** The link `key` has done its job: stop replaying it. */
export const markLinkHandled = (store: KV, key: string): Promise<void> =>
  patchLink(store, key, { handled: true });

/** The sentence is saved as inbox draft `draftId`: a replay reuses it rather than filing again. */
export const markLinkFiled = (
  store: KV,
  key: string,
  draftId: string,
  now = Date.now(),
): Promise<void> => patchLink(store, key, { draftId, filedAt: now });

/** Test seam. */
export function resetPendingLink(): void {
  mem = null;
  listeners.clear();
}
