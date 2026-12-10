/**
 * How Kids writes stay whole. A child is one record, so every change rewrites the whole blob;
 * built from what a screen rendered, two quick changes would each start from the same old child
 * and the second would undo the first. Here every write for a child waits for the one before it,
 * and starts from the newest child this phone knows: the one it just wrote, until the store has
 * caught up with it.
 *
 * Pure (no React, no native modules), so it is tested directly.
 */

import {
  childOverCap,
  deterministicId,
  encodeChild,
  type ChildCap,
  type PersonalChild,
} from '@waves/core';

/** A write that would put a child past a limit the decoder enforces by dropping data. */
export class KidsCapError extends Error {
  constructor(readonly cap: ChildCap) {
    super(`KIDS_CAP_${cap.toUpperCase()}`);
    this.name = 'KidsCapError';
  }
}

/** Refuse a child past a limit, rather than write it and let the decoder drop the overflow. */
export function assertWithinCaps(c: Pick<PersonalChild, 'items'>): void {
  const cap = childOverCap(c);
  if (cap) throw new KidsCapError(cap);
}

/**
 * The ledger entry paying a term is written under. Derived from the term, so a retry (or a
 * second tap) upserts the same entry instead of recording the payment twice.
 */
export const kidTermTxnId = (childId: string, itemId: string, termId: string): string =>
  deterministicId(`kidterm:${childId}:${itemId}:${termId}`);

const chains = new Map<string, Promise<void>>();

/** Run `work` once every earlier write for `key` has settled, failed ones included. */
export function serialise<T>(key: string, work: () => Promise<T>): Promise<T> {
  const before = chains.get(key) ?? Promise.resolve();
  const run = before.then(work);
  const tail = run.then(
    () => undefined,
    () => undefined,
  );
  chains.set(key, tail);
  void tail.then(() => {
    if (chains.get(key) === tail) chains.delete(key);
  });
  return run;
}

/** How long this phone trusts its own last write over a store that has not shown it yet. */
export const WRITTEN_FRESH_MS = 15_000;

interface Written {
  readonly wire: string;
  readonly child: PersonalChild;
  readonly at: number;
}
const written = new Map<string, Written>();

const wireOf = (c: PersonalChild): string => {
  const { id: _id, ...rest } = c;
  return JSON.stringify(encodeChild(rest));
};

/**
 * The child the next write builds on: `rendered` (what the store last showed), unless this phone
 * wrote a newer one moments ago that the store has not caught up with yet.
 */
export function latestChild(rendered: PersonalChild, now: number): PersonalChild {
  const mine = written.get(rendered.id);
  if (!mine) return rendered;
  if (wireOf(rendered) === mine.wire || now - mine.at >= WRITTEN_FRESH_MS) {
    // The store has it (or it is old enough that the store's copy is the truth).
    written.delete(rendered.id);
    return rendered;
  }
  return mine.child;
}

/** Remember what was just written, for `latestChild`. */
export function noteWritten(c: PersonalChild, now: number): void {
  written.set(c.id, { wire: wireOf(c), child: c, at: now });
}

/** Forget a child (it was deleted). */
export function forgetWritten(childId: string): void {
  written.delete(childId);
}
