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
    const nameSeen = [...found.entries()].find(
      ([, kept]) => personNameKey(kept.name) === personNameKey(person.name),
    );
    if (found.has(key)) continue;
    if (nameSeen) {
      // The same name as a placeholder already kept: take the account instead.
      if (person.profileId && !nameSeen[1].profileId) {
        found.delete(nameSeen[0]);
        found.set(key, person);
      }
      continue;
    }
    found.set(key, person);
  }
  return [...found.values()];
}

/**
 * Which match to take without asking: a full-name match, else the only match.
 * Several loose ones stay undecided (null) — a new person until the reader picks.
 */
export function defaultMatchIndex(spoken: string, matches: readonly KnownPerson[]): number | null {
  const exact = matches.findIndex((person) => personNameKey(person.name) === personNameKey(spoken));
  if (exact >= 0) return exact;
  return matches.length === 1 ? 0 : null;
}
