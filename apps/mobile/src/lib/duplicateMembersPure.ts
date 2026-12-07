import { bestNameMatch, nameMatchStrength } from '@waves/core';

import { isGhost, type MemberRow } from '@/data/types';

/**
 * Duplicate people in one group: a placeholder ("Joseph", no account) added by
 * hand or by voice, and the real person who later joined under their full name
 * ("Salath Joseph"). Both the join prompt and the admin suggestion use the one
 * name matcher in @waves/core (it is the voice matcher underneath).
 */

type Person = Pick<MemberRow, 'id' | 'profile_id' | 'ghost_name' | 'left_at'> & {
  role: string;
  profile?: { display_name?: string | null } | null;
};

const realName = (member: Person): string =>
  member.profile?.display_name ?? member.ghost_name ?? '';

/**
 * The placeholder a joiner most likely is, or null. Only a strong, unique match
 * is pre-selected; the person can always choose "I'm new" or another name.
 */
export function likelyClaim(
  joinerName: string | null | undefined,
  claimable: readonly { memberId: string; name: string | null }[],
): string | null {
  if (!joinerName?.trim()) return null;
  return bestNameMatch(joinerName, claimable, (c) => c.name)?.memberId ?? null;
}

export interface MergeSuggestion<T extends Person = Person> {
  readonly placeholder: T;
  readonly into: T;
}

/** What "Not the same" remembers: this pair, in this group. */
export const pairKey = (placeholderId: string, intoId: string): string =>
  `${placeholderId}:${intoId}`;

/**
 * One placeholder and the real member it is probably the same person as, for an
 * admin to confirm. Merging is admin-only, so a non-admin never gets one. A
 * pair with several strong candidates is skipped: the card must not guess.
 */
export function mergeSuggestion<T extends Person>(
  members: readonly T[],
  viewerIsAdmin: boolean,
  dismissed: ReadonlySet<string>,
  /** Never a target: the viewer (their own row has its own "This is me" rule) and blocked people. */
  excluded: (member: T) => boolean = () => false,
): MergeSuggestion<T> | null {
  if (!viewerIsAdmin) return null;
  const present = members.filter((m) => !m.left_at && m.role !== 'vendor');
  const real = present.filter((m) => !isGhost(m) && !excluded(m));
  for (const placeholder of present.filter((m) => isGhost(m) && m.ghost_name)) {
    const open = real.filter((m) => !dismissed.has(pairKey(placeholder.id, m.id)));
    const strong = open.filter(
      (m) => nameMatchStrength(placeholder.ghost_name ?? '', realName(m)) === 'strong',
    );
    if (strong.length === 1 && strong[0]) return { placeholder, into: strong[0] };
  }
  return null;
}

export interface KeyValueStore {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
}

const dismissedKey = (groupId: string): string => `waves.dupMembers.dismissed.${groupId}`;

export async function readDismissedPairs(
  store: KeyValueStore,
  groupId: string,
): Promise<Set<string>> {
  try {
    const raw = await store.getItem(dismissedKey(groupId));
    const list: unknown = raw ? JSON.parse(raw) : [];
    return new Set(
      Array.isArray(list) ? list.filter((x): x is string => typeof x === 'string') : [],
    );
  } catch {
    return new Set();
  }
}

export async function dismissPair(
  store: KeyValueStore,
  groupId: string,
  key: string,
): Promise<Set<string>> {
  const next = await readDismissedPairs(store, groupId);
  next.add(key);
  try {
    await store.setItem(dismissedKey(groupId), JSON.stringify([...next]));
  } catch {
    // Not remembered across launches; still hidden for this session.
  }
  return next;
}
