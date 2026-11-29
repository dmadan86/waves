/** Nobody else is in the group: leaving does not hand it on, it empties it. */
export function isLastMember(members: readonly { left_at?: string | null }[]): boolean {
  return members.filter((member) => !member.left_at).length <= 1;
}

/** The viewer is a company's only owner and others are still in it: the server refuses the leave (LAST_OWNER). */
export function isLastCompanyOwner(
  members: readonly { profile_id?: string | null; role?: string | null; left_at?: string | null }[],
  viewerId: string | null | undefined,
): boolean {
  const others = members.filter((m) => !m.left_at && m.profile_id && m.profile_id !== viewerId);
  const meOwner = members.some(
    (m) => !m.left_at && m.profile_id === viewerId && m.role === 'admin',
  );
  return meOwner && others.length > 0 && !others.some((m) => m.role === 'admin');
}
