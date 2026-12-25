'use client';

/**
 * The interactive parts of the board: sign-in with the existing Waves account,
 * voting, posting and commenting.
 *
 * The site has no Supabase client, so sign-in is the one-time email code over
 * Supabase's own REST endpoints (the same six digits the app sends). The session
 * lives in localStorage and every write is a `waves_feedback_*` call made with the
 * person's own token, so the database, not this file, decides what they may do.
 */

import { useRouter } from 'next/navigation';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  useSyncExternalStore,
  type FormEvent,
  type ReactNode,
} from 'react';

import type { Dictionary } from '@/i18n/dictionaries';
import { errorKey, LIMITS, validateComment, validatePost, CATEGORIES } from '@/lib/feedback';

type T = Dictionary['feedback'];
interface Session {
  access_token: string;
  refresh_token: string;
  expires_at: number;
}

const KEY = 'waves-feedback-session';
const base = () => process.env.NEXT_PUBLIC_SUPABASE_URL ?? '';
const anon = () => process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? '';
const listeners = new Set<() => void>();

const read = (): string =>
  typeof localStorage === 'undefined' ? '' : (localStorage.getItem(KEY) ?? '');
function write(s: Session | null) {
  if (s) localStorage.setItem(KEY, JSON.stringify(s));
  else localStorage.removeItem(KEY);
  listeners.forEach((l) => l());
}
function subscribe(cb: () => void) {
  listeners.add(cb);
  window.addEventListener('storage', cb);
  return () => {
    listeners.delete(cb);
    window.removeEventListener('storage', cb);
  };
}
/** True when a session is stored. */
const useSignedIn = () =>
  useSyncExternalStore(
    subscribe,
    () => read() !== '',
    () => false,
  );

async function auth(path: string, body: object): Promise<Response> {
  return fetch(`${base()}/auth/v1/${path}`, {
    method: 'POST',
    headers: { apikey: anon(), 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
}

function toSession(j: {
  access_token: string;
  refresh_token: string;
  expires_in: number;
}): Session {
  return {
    access_token: j.access_token,
    refresh_token: j.refresh_token,
    expires_at: Math.floor(Date.now() / 1000) + j.expires_in,
  };
}

/** A usable access token, refreshed when it is about to expire; null when signed out. */
async function token(): Promise<string | null> {
  const raw = read();
  if (!raw) return null;
  let s: Session = JSON.parse(raw);
  if (s.expires_at - 60 < Date.now() / 1000) {
    const res = await auth('token?grant_type=refresh_token', { refresh_token: s.refresh_token });
    if (!res.ok) return (write(null), null);
    s = toSession(await res.json());
    write(s);
  }
  return s.access_token;
}

/** Calls one `waves_feedback_*` function as the signed-in person. Throws an error key. */
async function call<R>(fn: string, args: object): Promise<R> {
  const jwt = await token();
  if (!jwt) throw new Error('sign_in_required');
  let res: Response;
  try {
    res = await fetch(`${base()}/rest/v1/rpc/${fn}`, {
      method: 'POST',
      headers: {
        apikey: anon(),
        authorization: `Bearer ${jwt}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify(args),
    });
  } catch {
    throw new Error('network');
  }
  const j = await res.json().catch(() => null);
  if (!res.ok) throw new Error(errorKey(j?.message));
  return j as R;
}

const input =
  'w-full rounded-md border border-line-strong bg-paper px-3 py-2 text-[0.95rem] text-ink placeholder:text-ink-3';
const primary =
  'inline-flex min-h-10 items-center justify-center rounded-sm bg-blue px-4 text-sm font-semibold text-white disabled:opacity-60';
const ghost =
  'inline-flex min-h-10 items-center rounded-sm border border-line-strong px-4 text-sm font-semibold text-ink hover:bg-chip';

/* ------------------------------------------------------------------ */

function SignInBox({ t }: { t: T }) {
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [code, setCode] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  async function send(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr('');
    try {
      // create_user:false, so only an existing Waves account can sign in here.
      const res = await auth('otp', { email: email.trim(), create_user: false });
      if (res.ok) setSent(true);
      else setErr(res.status === 429 ? t.errors.rate_limited : t.errors.no_account);
    } catch {
      setErr(t.errors.network);
    }
    setBusy(false);
  }
  async function verify(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr('');
    try {
      const res = await auth('verify', { type: 'email', email: email.trim(), token: code.trim() });
      if (res.ok) write(toSession(await res.json()));
      else setErr(t.errors.bad_code);
    } catch {
      setErr(t.errors.network);
    }
    setBusy(false);
  }

  return (
    <form onSubmit={sent ? verify : send} className="space-y-3">
      <p className="text-[0.9rem] text-ink-2">{t.signInTo}</p>
      {sent ? (
        <>
          <p className="text-[0.85rem] text-ink-2">{t.codeSent.replace('{email}', email.trim())}</p>
          <label className="block text-sm font-medium text-ink">
            {t.codeLabel}
            <input
              className={`${input} mt-1`}
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={8}
              value={code}
              onChange={(e) => setCode(e.target.value)}
              required
            />
          </label>
        </>
      ) : (
        <label className="block text-sm font-medium text-ink">
          {t.emailLabel}
          <input
            className={`${input} mt-1`}
            type="email"
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
        </label>
      )}
      {err && (
        <p role="alert" className="text-sm text-red-600">
          {err}
        </p>
      )}
      <button type="submit" className={primary} disabled={busy}>
        {sent ? t.verifyCode : t.sendCode}
      </button>
    </form>
  );
}

/* ------------------------------------------------------------------ */

interface Scope {
  voted: Set<string>;
  mine: Set<string>;
  setVoted: (id: string, on: boolean) => void;
}
const none = new Set<string>();
const ScopeCtx = createContext<Scope>({ voted: none, mine: none, setVoted: () => {} });

/**
 * Wraps a page of posts. Once someone is signed in it asks, in one call each, which of
 * these posts they voted for and (on a post page) which post and comments are theirs.
 */
export function BoardScope({
  postIds,
  detailId,
  children,
}: {
  postIds: string[];
  detailId?: string;
  children: ReactNode;
}) {
  const signedIn = useSignedIn();
  const [voted, setVotedSet] = useState<Set<string>>(new Set());
  const [mine, setMine] = useState<Set<string>>(new Set());
  const idsKey = postIds.join(',');

  useEffect(() => {
    let live = true;
    if (!signedIn) return;
    call<string[]>('waves_feedback_my_votes', { p_post_ids: idsKey ? idsKey.split(',') : [] })
      .then((ids) => live && setVotedSet(new Set(ids)))
      .catch(() => {});
    if (detailId) {
      call<{
        post: { id: string; mine: boolean };
        comments: { id: string; mine: boolean }[];
      } | null>('waves_feedback_get', { p_id: detailId })
        .then((d) => {
          if (!live || !d) return;
          setMine(
            new Set([
              ...(d.post.mine ? [d.post.id] : []),
              ...d.comments.filter((c) => c.mine).map((c) => c.id),
            ]),
          );
        })
        .catch(() => {});
    }
    return () => {
      live = false;
    };
  }, [signedIn, idsKey, detailId]);

  const setVoted = useCallback(
    (id: string, on: boolean) =>
      setVotedSet((prev) => {
        const next = new Set(prev);
        if (on) next.add(id);
        else next.delete(id);
        return next;
      }),
    [],
  );
  return (
    <ScopeCtx.Provider
      value={{ voted: signedIn ? voted : none, mine: signedIn ? mine : none, setVoted }}
    >
      {children}
    </ScopeCtx.Provider>
  );
}

export function VoteButton({ id, count, t }: { id: string; count: number; t: T }) {
  const signedIn = useSignedIn();
  const { voted, setVoted } = useContext(ScopeCtx);
  const [shown, setShown] = useState(count);
  const [asking, setAsking] = useState(false);
  const [err, setErr] = useState('');
  const on = voted.has(id);

  async function toggle() {
    if (!signedIn) return setAsking((v) => !v);
    setErr('');
    try {
      const r = await call<{ voted: boolean; vote_count: number }>('waves_feedback_vote', {
        p_post_id: id,
      });
      setVoted(id, r.voted);
      setShown(r.vote_count);
    } catch (e) {
      setErr(t.errors[(e as Error).message as keyof T['errors']] ?? t.errors.network);
    }
  }
  return (
    <div className="relative">
      <button
        type="button"
        onClick={toggle}
        aria-pressed={on}
        aria-label={`${on ? t.voted : t.vote}, ${shown} ${t.votes}`}
        className={`flex min-h-14 w-14 flex-col items-center justify-center rounded-md border text-sm font-semibold ${
          on ? 'border-blue bg-blue text-white' : 'border-line-strong text-ink hover:bg-chip'
        }`}
      >
        <span aria-hidden>▲</span>
        <span>{shown}</span>
      </button>
      {err && (
        <p role="alert" className="absolute end-0 top-full z-10 mt-1 w-56 text-xs text-red-600">
          {err}
        </p>
      )}
      {asking && !signedIn && (
        <div className="absolute start-0 top-full z-20 mt-2 w-72 rounded-xl bg-surface p-4 shadow-[var(--w-shadow-sm)]">
          <SignInBox t={t} />
        </div>
      )}
    </div>
  );
}

export function NewPostPanel({ t }: { t: T }) {
  const router = useRouter();
  const signedIn = useSignedIn();
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ title: '', body: '', category: 'feature' });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const bad = validatePost(f);
    if (bad) return setErr(t.errors.invalid_input);
    setBusy(true);
    setErr('');
    try {
      const id = await call<string>('waves_feedback_create', {
        p_title: f.title,
        p_body: f.body,
        p_category: f.category,
      });
      router.push(`/en/feedback/${id}`);
    } catch (x) {
      setErr(t.errors[(x as Error).message as keyof T['errors']] ?? t.errors.network);
      setBusy(false);
    }
  }

  return (
    <div>
      <button
        type="button"
        className={primary}
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
      >
        {t.createPost}
      </button>
      {open && (
        <div className="mt-4 grid gap-6 rounded-xl bg-surface p-5 shadow-[var(--w-shadow-sm)] md:grid-cols-[1fr_16rem]">
          {signedIn ? (
            <form onSubmit={submit} className="space-y-3">
              <label className="block text-sm font-medium text-ink">
                {t.postTitle}
                <input
                  className={`${input} mt-1`}
                  maxLength={LIMITS.title}
                  placeholder={t.postTitleHint}
                  value={f.title}
                  onChange={(e) => setF({ ...f, title: e.target.value })}
                  required
                />
              </label>
              <label className="block text-sm font-medium text-ink">
                {t.postCategory}
                <select
                  className={`${input} mt-1`}
                  value={f.category}
                  onChange={(e) => setF({ ...f, category: e.target.value })}
                >
                  {CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {t.categories[c]}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block text-sm font-medium text-ink">
                {t.postBody}
                <textarea
                  className={`${input} mt-1 min-h-32`}
                  maxLength={LIMITS.body}
                  placeholder={t.postBodyHint}
                  value={f.body}
                  onChange={(e) => setF({ ...f, body: e.target.value })}
                />
              </label>
              {err && (
                <p role="alert" className="text-sm text-red-600">
                  {err}
                </p>
              )}
              <div className="flex items-center gap-3">
                <button type="submit" className={primary} disabled={busy}>
                  {t.submitPost}
                </button>
                <button type="button" className={ghost} onClick={() => write(null)}>
                  {t.signOut}
                </button>
              </div>
            </form>
          ) : (
            <SignInBox t={t} />
          )}
          <aside>
            <h2 className="text-sm font-semibold text-ink">{t.guidelinesTitle}</h2>
            <ul className="mt-2 list-disc space-y-1.5 ps-5 text-[0.85rem] leading-relaxed text-ink-2">
              {t.guidelines.map((g) => (
                <li key={g}>{g}</li>
              ))}
            </ul>
          </aside>
        </div>
      )}
    </div>
  );
}

export function CommentForm({ postId, t }: { postId: string; t: T }) {
  const router = useRouter();
  const signedIn = useSignedIn();
  const [body, setBody] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  if (!signedIn) return <SignInBox t={t} />;
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (validateComment(body)) return setErr(t.errors.invalid_input);
    setBusy(true);
    setErr('');
    try {
      await call('waves_feedback_comment', { p_post_id: postId, p_body: body });
      setBody('');
      router.refresh();
    } catch (x) {
      setErr(t.errors[(x as Error).message as keyof T['errors']] ?? t.errors.network);
    }
    setBusy(false);
  }
  return (
    <form onSubmit={submit} className="space-y-3">
      <label className="block text-sm font-medium text-ink">
        {t.addComment}
        <textarea
          className={`${input} mt-1 min-h-24`}
          maxLength={LIMITS.comment}
          placeholder={t.commentPlaceholder}
          value={body}
          onChange={(e) => setBody(e.target.value)}
          required
        />
      </label>
      {err && (
        <p role="alert" className="text-sm text-red-600">
          {err}
        </p>
      )}
      <button type="submit" className={primary} disabled={busy}>
        {t.comment}
      </button>
    </form>
  );
}

/** Shown only on the signed-in person's own post or comment. */
export function DeleteButton({ kind, id, t }: { kind: 'post' | 'comment'; id: string; t: T }) {
  const router = useRouter();
  const { mine } = useContext(ScopeCtx);
  const [err, setErr] = useState('');
  if (!mine.has(id)) return null;
  async function remove() {
    try {
      await call(kind === 'post' ? 'waves_feedback_delete_post' : 'waves_feedback_delete_comment', {
        p_id: id,
      });
      if (kind === 'post') router.push('/en/feedback');
      else router.refresh();
    } catch (x) {
      setErr(t.errors[(x as Error).message as keyof T['errors']] ?? t.errors.network);
    }
  }
  return (
    <span>
      <button
        type="button"
        onClick={remove}
        className="text-xs font-medium text-ink-3 underline hover:text-ink"
      >
        {t.delete}
      </button>
      {err && (
        <span role="alert" className="ms-2 text-xs text-red-600">
          {err}
        </span>
      )}
    </span>
  );
}
