/**
 * The statement screen, opened from the Ask chat (`/captures/statement?for=ask`),
 * hands its digest back here instead of planning drafts; the chat takes it when
 * it is focused again. In memory only: a digest nobody took is gone with the
 * app, and nothing is written to disk until the chat stores it with its history.
 */

import type { StatementDigest } from './statementDigest';

let pending: StatementDigest | null = null;
const listeners = new Set<() => void>();

export function offerAttachment(digest: StatementDigest): void {
  pending = digest;
  for (const listener of listeners) listener();
}

/** The digest waiting for the chat, once: a second call returns null. */
export function takeAttachment(): StatementDigest | null {
  const digest = pending;
  pending = null;
  return digest;
}

export function onAttachment(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
