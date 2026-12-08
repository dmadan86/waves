/**
 * Which `voice?heard=` visits may act on their own.
 *
 * Any app or web page can open `waves://voice?heard=…`, so a sentence on a link
 * is only read, filed and saved unattended when its `hn` nonce is one this app
 * issued itself (the hold-to-talk mic, which hands its own transcript over by an
 * in-app push). Any other link just puts the sentence in the composer and waits
 * for the reader to send it. Nonces live in memory only: a restart forgets them.
 */
const issued = new Set<string>();

/** Remember a nonce this app is about to put on its own voice-screen push. */
export function issueLinkNonce(hn: string): void {
  if (hn) issued.add(hn);
}

/** True only for a nonce this process issued. A missing or guessed one is not. */
export function isIssuedLinkNonce(hn: unknown): boolean {
  return typeof hn === 'string' && hn !== '' && issued.has(hn);
}

/** Test seam. */
export function resetIssuedLinkNonces(): void {
  issued.clear();
}
