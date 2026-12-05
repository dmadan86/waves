/**
 * One person entered once is one person added.
 *
 * The new-group screen collects people from two places: names typed in the box
 * and contacts ticked from the address book. Each was added as its own member
 * on Create. Typing "Renny" and then ticking Renny's contact queued a
 * name-only placeholder AND a contact add that matched her account: two rows
 * for one person. Folding them here, by name, sends one add carrying the
 * address.
 */

import type { PickedContact } from '@/components/ContactPicker';

type Person = PickedContact & { readonly profileId?: string | null };

const nameKey = (person: PickedContact): string => person.name.trim().toLocaleLowerCase();
const hasAddress = (person: Person): boolean =>
  Boolean(person.email || person.phone || person.profileId);
const addressKey = (person: Person): string =>
  `${person.email ?? ''}|${person.phone ?? ''}|${person.profileId ?? ''}|${nameKey(person)}`;

/**
 * `incoming` folded into `current`:
 *  - the very same entry twice stays one;
 *  - a name with no address next to a person of that name who has one is the
 *    same person: the one with the address wins, whichever came first.
 * Two differently addressed people who share a name stay two (two Ravis).
 */
export function mergePeople<T extends Person>(current: readonly T[], incoming: readonly T[]): T[] {
  const merged = [...current];
  for (const person of incoming) {
    if (merged.some((existing) => addressKey(existing) === addressKey(person))) continue;
    const sameName = (existing: T): boolean => nameKey(existing) === nameKey(person);
    if (!hasAddress(person)) {
      if (merged.some(sameName)) continue;
    } else {
      const bare = merged.findIndex((existing) => sameName(existing) && !hasAddress(existing));
      if (bare >= 0) {
        merged[bare] = person;
        continue;
      }
    }
    merged.push(person);
  }
  return merged;
}
