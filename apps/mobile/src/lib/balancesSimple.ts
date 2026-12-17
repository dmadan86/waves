/**
 * The simplified Balances tab, decided in plain functions so the order and the
 * words are tests rather than screenshots. Presentation only: the amounts are
 * the ledger's, and the plan (simplified or pairwise, as the group chose) is
 * never recomputed here.
 */

/**
 * Everyone's net, biggest first whichever way it runs, so the person with the
 * most at stake leads. Ties keep the order they came in (the members' own
 * order), so the list does not shuffle between renders.
 */
export function sortEveryone<T extends { readonly id: string }>(
  members: readonly T[],
  balances: ReadonlyMap<string, bigint>,
): T[] {
  const size = (member: T): bigint => {
    const balance = balances.get(member.id) ?? 0n;
    return balance < 0n ? -balance : balance;
  };
  return members
    .map((member, index) => ({ member, index, size: size(member) }))
    .sort((a, b) => (a.size === b.size ? a.index - b.index : a.size > b.size ? -1 : 1))
    .map(({ member }) => member);
}

/** Nobody owes anybody: every listed member's net is zero (or there is nobody). */
export function everyoneSquare(
  members: readonly { readonly id: string }[],
  balances: ReadonlyMap<string, bigint>,
): boolean {
  return members.every((member) => (balances.get(member.id) ?? 0n) === 0n);
}

/** The word beside a member's net on the Everyone list. Never colour alone. */
export type EveryoneWord = 'youGetBack' | 'youOwe' | 'getsBack' | 'owes' | 'settled';

export function everyoneWord(balance: bigint, isViewerRow: boolean): EveryoneWord {
  if (balance === 0n) return 'settled';
  if (isViewerRow) return balance > 0n ? 'youGetBack' : 'youOwe';
  return balance > 0n ? 'getsBack' : 'owes';
}

/**
 * The sub-line under "You pay {name}". "Settles everything you owe in this
 * group" is only true when this is the one person you pay; otherwise the card
 * says its status (pending, not on Waves) or nothing.
 */
export function owingCardSubtitle(input: {
  readonly status: string | null;
  readonly onlyDebt: boolean;
  readonly settlesEverything: string;
}): string | null {
  if (input.status) return input.status;
  return input.onlyDebt ? input.settlesEverything : null;
}

/**
 * The day an unconfirmed claim says the money moved, for "Says paid on {date}":
 * the payer's own paid-on day when they gave one, else when they recorded it.
 * The latest claim wins when there are several. Null when there is none.
 */
export function claimDay(
  claims: readonly {
    readonly paid_at?: string | null;
    readonly initiated_at: string;
  }[],
): { readonly iso: string; readonly dayOnly: boolean } | null {
  let best: { iso: string; dayOnly: boolean; sortKey: string } | null = null;
  for (const claim of claims) {
    const dayOnly = Boolean(claim.paid_at);
    const iso = claim.paid_at ?? claim.initiated_at;
    const sortKey = claim.initiated_at;
    if (!best || sortKey > best.sortKey) best = { iso, dayOnly, sortKey };
  }
  return best ? { iso: best.iso, dayOnly: best.dayOnly } : null;
}
