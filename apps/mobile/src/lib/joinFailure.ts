import { isLeftGroup, isRemovedFromGroup } from '@waves/core';

export type JoinFailure = 'removed' | 'left' | 'invalid' | 'network' | 'other';

/** Why an invite could not be opened or joined, so the screen can say so instead of "expired". */
export function joinFailureKind(caught: unknown): JoinFailure {
  if (isRemovedFromGroup(caught)) return 'removed';
  if (isLeftGroup(caught)) return 'left';
  const e = (caught ?? {}) as { message?: unknown };
  const message =
    typeof e.message === 'string' ? e.message : typeof caught === 'string' ? caught : '';
  if (/INVITE_INVALID|INVITE_EXPIRED|no longer valid/i.test(message)) return 'invalid';
  if (
    /network request failed|fetch failed|failed to fetch|failed to send a request|timeout|offline|tls|secure connection/i.test(
      message,
    )
  )
    return 'network';
  return 'other';
}
