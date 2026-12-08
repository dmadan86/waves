/**
 * Why a company logo upload was refused, so the screen says the true reason.
 *
 * `waves_can_upload_group_photo` answers a company with `is_group_admin`, which is also false
 * for an owner whose company requires two-step while this session has not verified it. Saying
 * "Only an admin can change the logo" to that owner is wrong; they need to verify.
 */

export interface TwoStepState {
  sessionVerified: boolean;
  requiring: readonly { groupId: string }[];
}

/** True when two-step, not the role, is what stands between this session and the company. */
export function twoStepBlocksGroup(
  status: TwoStepState | null | undefined,
  groupId: string,
): boolean {
  if (!status || status.sessionVerified) return false;
  return status.requiring.some((c) => c.groupId === groupId);
}

export type LogoRefusal = 'twoStep' | 'notAdmin';

export function logoRefusal(status: TwoStepState | null | undefined, groupId: string): LogoRefusal {
  return twoStepBlocksGroup(status, groupId) ? 'twoStep' : 'notAdmin';
}
