import { GroupType } from '@/data/types';

/**
 * A couple group is two people: whoever makes it and one other. The server
 * holds it to that (`waves_couple_cap_members` refuses a third account with
 * COUPLE_FULL), so the form must not let anyone pick a third: a person the
 * phone queued and the server refused used to linger as a member nothing could
 * be done to.
 *
 * Everyone picked counts. Family and Couple groups are moving to account-only
 * members, so there is no "a name without an account does not count" exception.
 */
export const COUPLE_OTHERS = 1;

/** How many people over the couple limit the picked list is (0 when it fits, or not a couple). */
export function coupleOverflow(type: GroupType | string, picked: readonly unknown[]): number {
  if (type !== GroupType.Couple) return 0;
  return Math.max(0, picked.length - COUPLE_OTHERS);
}
