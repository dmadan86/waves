import { nameSimilarity, nameTokens } from '../voice/names';

/**
 * The one place a spoken or typed name is lined up with people already known.
 * Pure: callers flatten their groups into {@link KnownPerson}s and read back the
 * matches, so voice, join-time claims and merge suggestions agree.
 */

/** Someone already known (a member of one of the reader's groups). */
export interface KnownPerson {
  name: string;
  /** Set when the person is on Waves: adding them adds the account, not a placeholder. */
  profileId?: string | null;
  /** A placeholder's contact details, so a later join can claim it. */
  email?: string | null;
  phone?: string | null;
  /** Where they were seen (a group name), for display. */
  from: string;
}

/** Lower-case, trimmed, single-spaced: the form names are compared in. */
export function personNameKey(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, ' ');
}

/**
 * Whether a name could mean this person: the same full name, or — for one word —
 * any word of theirs ("Joseph" is "Joseph Mathew" and "Salath Joseph").
 */
export function nameMatches(spoken: string, known: string): boolean {
  const want = personNameKey(spoken);
  const have = personNameKey(known);
  if (!want || !have) return false;
  return want === have || (!want.includes(' ') && have.split(' ').includes(want));
}

/**
 * The known people a name could mean, one per distinct person: an account beats
 * a placeholder of the same name, the first sighting otherwise wins.
 */
export function findKnownPeople(spoken: string, people: readonly KnownPerson[]): KnownPerson[] {
  const found = new Map<string, KnownPerson>();
  for (const person of people) {
    if (!nameMatches(spoken, person.name)) continue;
    const key = person.profileId ? `p:${person.profileId}` : `n:${personNameKey(person.name)}`;
    if (found.has(key)) continue;
    const sameName = [...found.entries()].filter(
      ([, kept]) => personNameKey(kept.name) === personNameKey(person.name),
    );
    if (person.profileId) {
      // An account takes the place of a placeholder with its name; two different accounts with
      // the same name stay two people.
      for (const [foundKey, kept] of sameName) if (!kept.profileId) found.delete(foundKey);
      found.set(key, person);
    } else if (sameName.length === 0) {
      found.set(key, person);
    }
  }
  return [...found.values()];
}

/**
 * Which match to take without asking: only a full-name match. A first name that fits one longer
 * name ("ravi" for "Ravi Kumar") or several people stays undecided (null): the reader picks.
 */
export function defaultMatchIndex(spoken: string, matches: readonly KnownPerson[]): number | null {
  const exact = matches
    .map((person, index) => (personNameKey(person.name) === personNameKey(spoken) ? index : -1))
    .filter((index) => index >= 0);
  // Two people with the very same name (two accounts) still ask.
  return exact.length === 1 ? (exact[0] ?? null) : null;
}

/* ─────────── fuzzy strength: close spellings and sounds, for join-time claims and merge suggestions ───────────
 * Built on the voice matcher's token similarity (spelling, sound keys, Hindi/Arabic script), so
 * "Vivin Antony" ~ "Vivian Anthony" while "Joseph" is not "Josephine". `nameMatches` above stays the exact-word rule. */
export type NameMatch = 'strong' | 'weak' | 'none';

function bestTokenScores(a: string, b: string): number[] {
  const aTokens = nameTokens(a);
  const bTokens = nameTokens(b);
  if (aTokens.length === 0 || bTokens.length === 0) return [];

  const shorter = aTokens.length <= bTokens.length ? aTokens : bTokens;
  const longer = aTokens.length <= bTokens.length ? bTokens : aTokens;
  return shorter.map((token) => Math.max(...longer.map((other) => nameSimilarity(token, other))));
}

export function nameMatchScore(a: string, b: string): number {
  const bests = bestTokenScores(a, b);
  if (bests.length === 0 || bests.some((score) => score < 0.5)) return 0;
  return bests.reduce((sum, score) => sum + score, 0) / bests.length;
}

export function nameMatchStrength(a: string, b: string): NameMatch {
  const bests = bestTokenScores(a, b);
  if (bests.length === 0 || bests.some((score) => score < 0.5)) return 'none';
  return bests.every((score) => score >= 0.75) ? 'strong' : 'weak';
}

export function bestNameMatch<T>(
  name: string,
  candidates: readonly T[],
  nameOf: (c: T) => string | null | undefined,
): T | null {
  let winner: T | null = null;
  let topScore = -1;
  let tied = false;

  for (const candidate of candidates) {
    const candidateName = nameOf(candidate);
    if (candidateName == null || nameMatchStrength(name, candidateName) !== 'strong') continue;
    const score = nameMatchScore(name, candidateName);
    if (score > topScore) {
      winner = candidate;
      topScore = score;
      tied = false;
    } else if (score === topScore) {
      tied = true;
    }
  }

  return tied ? null : winner;
}
