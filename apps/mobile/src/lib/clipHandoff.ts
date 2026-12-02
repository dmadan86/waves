/**
 * The App Clip's hint to the full app: "this person just joined that group".
 *
 * The clip (targets/clip) writes `{"groupId", "at"}` into the App Group after a
 * join. It is not a secret and carries no session: the account lives on the
 * server, so after one tap of Continue with Apple the group is already there,
 * and the app opens it. Pure, so it can be tested without a phone.
 */

/** A hint older than this is a stale install, not somebody mid-flow. */
export const CLIP_HANDOFF_MAX_AGE_MS = 14 * 24 * 60 * 60 * 1000;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The group to open, or null when the hint is missing, malformed, from the future or too old. */
export function parseClipHandoff(raw: string | null | undefined, now: number): string | null {
  if (!raw) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (parsed === null || typeof parsed !== 'object') return null;
  const { groupId, at } = parsed as Record<string, unknown>;
  if (typeof groupId !== 'string' || !UUID.test(groupId)) return null;
  if (typeof at !== 'number' || !Number.isFinite(at)) return null;
  const age = now - at;
  if (age < 0 || age > CLIP_HANDOFF_MAX_AGE_MS) return null;
  return groupId;
}

/** Where the app goes for a handoff. */
export function clipHandoffRoute(groupId: string): string {
  return `/group/${groupId}`;
}
