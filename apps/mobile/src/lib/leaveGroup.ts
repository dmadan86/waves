import { isViewer, type MemberRow } from '@/data/types';

/** Nobody else is in the group: leaving does not hand it on, it empties it. */
export function isLastMember(members: readonly { left_at?: string | null }[]): boolean {
  return members.filter((member) => !member.left_at).length <= 1;
}

/** The viewer is a company's only owner and others are still in it: the server refuses the leave (LAST_OWNER). */
export function isLastCompanyOwner(
  members: readonly Pick<MemberRow, 'profile_id' | 'role' | 'left_at'>[],
  viewerId: string | null | undefined,
): boolean {
  const live = members.filter((m) => !m.left_at);
  const others = live.filter((m) => m.profile_id && !isViewer(m, viewerId));
  const meOwner = live.some((m) => isViewer(m, viewerId) && m.role === 'admin');
  return meOwner && others.length > 0 && !others.some((m) => m.role === 'admin');
}
