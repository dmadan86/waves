/**
 * Ask Waves scopes: one chat per space. Personal answers only from Personal
 * data, a Family space only from that family, a Company only from that
 * company. Pure, so the isolation is testable in node.
 *
 * A scope is `undefined` (Personal) or a group id (a Family or Company space).
 * Personal covers the person's own ledger, records and ordinary groups, and
 * never a Family or Company group, whose data belongs to its own chat.
 */

import { isPersonalScopeGroup } from '@/data/types';

export { isPersonalScopeGroup };

/** The scope's stable key: 'personal' or the group id. */
export const scopeKey = (space: string | undefined): string => space || 'personal';

/** Whether a group's data may be read in this scope. */
export function groupInScope(
  space: string | undefined,
  group: { id: string; type?: string | null },
): boolean {
  return space ? group.id === space : isPersonalScopeGroup(group.type);
}

/** The groups a scope may read, in their order. */
export function scopeGroups<T extends { id: string; type?: string | null }>(
  space: string | undefined,
  groups: readonly T[],
): T[] {
  return groups.filter((g) => groupInScope(space, g));
}
