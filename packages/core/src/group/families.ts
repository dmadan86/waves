/**
 * The family lens on the phone: pure helpers over `@waves/core`'s `GroupUnits`
 * that the Families screen, the balances tab, settle-up and the split editor
 * read. Nothing here computes money — a family's balance is the sum its
 * members already have, and the split itself is core's `units` kind.
 */

import type { NetBalances } from '../balances/types';
import { simplify, type Transfer } from '../simplify/simplify';
import type { MemberId } from '../split/types';
import {
  headOf,
  headsFor,
  unitMembers,
  unitNetBalances,
  unitOf,
  type GroupUnit,
  type GroupUnits,
} from './units';

export interface FamilyGroup<M extends { id: MemberId }> {
  readonly id: string;
  readonly unit: GroupUnit;
  /** The family's members among `members`, in the family's own order. */
  readonly members: readonly M[];
}

/** A family's emoji, from its size: no emoji is stored. */
export function familyEmoji(count: number): string {
  return count <= 1 ? '🏠' : count === 2 ? '👫' : '👨‍👩‍👧';
}

/** Whether the group has at least one family. */
export function hasFamilies(units: GroupUnits | null | undefined): boolean {
  return Boolean(units && Object.keys(units).length > 0);
}

/** The families with their member rows, then everyone in no family. Members
 *  the family names but the list does not have (departed, not loaded) are
 *  skipped, and so is an entry that is not a family at all (no name, no
 *  member list) — the map is validated on write, but a reader never crashes on it. */
export function familyRows<M extends { id: MemberId }>(
  units: GroupUnits | null | undefined,
  members: readonly M[],
): { families: FamilyGroup<M>[]; onTheirOwn: M[] } {
  const byId = new Map(members.map((member) => [member.id, member]));
  const placed = new Set<MemberId>();
  const families: FamilyGroup<M>[] = [];
  for (const [id, unit] of Object.entries(units ?? {})) {
    if (typeof unit?.name !== 'string' || !Array.isArray(unit.members)) continue;
    const rows = unitMembers(unit)
      .map((memberId) => byId.get(memberId))
      .filter((member): member is M => member !== undefined && !placed.has(member.id));
    for (const member of rows) placed.add(member.id);
    families.push({ id, unit, members: rows });
  }
  return { families, onTheirOwn: members.filter((member) => !placed.has(member.id)) };
}

/** The family a member is in, or null. */
export function familyOf(
  units: GroupUnits | null | undefined,
  memberId: MemberId,
): (GroupUnit & { id: string }) | null {
  const id = unitOf(units, memberId);
  const unit = id ? units?.[id] : undefined;
  return id && unit ? { id, ...unit } : null;
}

export type FamilyBalanceItem<M extends { id: MemberId }> =
  | { kind: 'family'; id: string; name: string; members: readonly M[]; balance: bigint }
  | { kind: 'person'; member: M; balance: bigint };

/**
 * The balances list in the family lens: one item per family (its members'
 * balances added up) and one per person on their own, in the order the
 * members list has them. `members` is already filtered the way the tab
 * filters it (departed people only while they still owe or are owed).
 */
export function familyBalanceItems<M extends { id: MemberId }>(
  units: GroupUnits | null | undefined,
  members: readonly M[],
  balances: ReadonlyMap<MemberId, bigint>,
): FamilyBalanceItem<M>[] {
  const { families, onTheirOwn } = familyRows(units, members);
  const items: FamilyBalanceItem<M>[] = families
    .filter((family) => family.members.length > 0)
    .map((family) => ({
      kind: 'family',
      id: family.id,
      name: family.unit.name,
      members: family.members,
      balance: family.members.reduce((sum, member) => sum + (balances.get(member.id) ?? 0n), 0n),
    }));
  for (const member of onTheirOwn) {
    items.push({ kind: 'person', member, balance: balances.get(member.id) ?? 0n });
  }
  return items;
}

/**
 * Who pays whom when families settle as one: `simplify` over the family
 * balances, each family named by its settler so the existing
 * `settlement.create` (member → member) records it. Only a settler pays or
 * collects for a family; a person on their own is their own settler. Families
 * whose settler is unknown (an empty family) are dropped — there is nobody to pay.
 */
export function familyTransfers(
  net: NetBalances,
  units: GroupUnits | null | undefined,
): Transfer[] {
  const transfers: Transfer[] = [];
  for (const transfer of simplify(unitNetBalances(net, units))) {
    const from = headsFor(units, transfer.from);
    const to = headsFor(units, transfer.to);
    if (from && to && from !== to) transfers.push({ ...transfer, from, to });
  }
  return transfers;
}

/**
 * Who owes whom inside each family once its settler has settled for it: the
 * settler takes on the family's whole cross-family balance, and the members'
 * balances left over are simplified within the family. Each family's leftovers
 * sum to zero, so this and `familyTransfers` together square every member.
 */
export function intraFamilyTransfers(
  net: NetBalances,
  units: GroupUnits | null | undefined,
): Transfer[] {
  const transfers: Transfer[] = [];
  for (const unit of Object.values(units ?? {})) {
    // A malformed entry (written past validation) is no family at all.
    if (unitMembers(unit).length === 0) continue;
    const head = headOf(unit);
    if (!head) continue;
    const members = unitMembers(unit);
    const inside: NetBalances = new Map();
    for (const [currency, perMember] of net) {
      const balances = new Map(members.map((member) => [member, perMember.get(member) ?? 0n]));
      const family = [...balances.values()].reduce((sum, balance) => sum + balance, 0n);
      balances.set(head, (balances.get(head) ?? 0n) - family);
      inside.set(currency, balances);
    }
    transfers.push(...simplify(inside));
  }
  return transfers;
}

/**
 * The debts the delete-group warning spells out when the group has families:
 * the family lines, then what is left between people of the same family. Both
 * come from the one family settlement plan, so a debt the settler has paid is
 * never listed again, and the list is empty exactly when everyone is square.
 */
export function warningTransfers(
  ledger: { net: NetBalances },
  units: GroupUnits | null | undefined,
): Transfer[] {
  return [...familyTransfers(ledger.net, units), ...intraFamilyTransfers(ledger.net, units)];
}

/** A new family of `memberIds`, each taken out of the family they were in.
 *  The settler is the creator when they are in it, else the first member with
 *  an account: a settler added by name only can never confirm a payment. */
export function createFamily(
  units: GroupUnits | null | undefined,
  id: string,
  name: string,
  memberIds: readonly MemberId[],
  settler: { creator?: MemberId | null; hasAccount?: (memberId: MemberId) => boolean } = {},
): GroupUnits | null {
  let next: GroupUnits | null = units ?? null;
  for (const memberId of memberIds) next = placeMember(next, memberId, null);
  const hasAccount = settler.hasAccount ?? (() => false);
  const head =
    memberIds.find((member) => member === settler.creator && hasAccount(member)) ??
    memberIds.find(hasAccount);
  return withFamily(next, id, { name, members: [...memberIds], ...(head ? { head } : {}) });
}

/** "Sharma family (Ravi)" for a head on a family-lens settle row; the plain
 *  name for anyone on their own. */
export function familyLabel(
  units: GroupUnits | null | undefined,
  memberId: MemberId,
  name: string,
): string {
  const family = familyOf(units, memberId);
  return family ? `${family.name} (${name})` : name;
}

/** `units` with family `id` set to `unit`, or removed when `unit` is null; null once empty. */
export function withFamily(
  units: GroupUnits | null | undefined,
  id: string,
  unit: GroupUnit | null,
): GroupUnits | null {
  const next: Record<string, GroupUnit> = { ...(units ?? {}) };
  if (unit === null) delete next[id];
  else next[id] = unit;
  return Object.keys(next).length === 0 ? null : next;
}

/** `units` with `memberId` in exactly `familyId` (null: in none). The head
 *  follows them out when they leave a family. */
export function placeMember(
  units: GroupUnits | null | undefined,
  memberId: MemberId,
  familyId: string | null,
): GroupUnits | null {
  let next: GroupUnits | null = units ?? null;
  const current = unitOf(next, memberId);
  if (current && current !== familyId) {
    const unit = next?.[current];
    if (unit) {
      const members = unitMembers(unit).filter((member) => member !== memberId);
      next = withFamily(
        next,
        current,
        members.length === 0
          ? null
          : {
              ...unit,
              members,
              ...(unit.weights
                ? {
                    weights: Object.fromEntries(
                      Object.entries(unit.weights).filter(([id]) => id !== memberId),
                    ),
                  }
                : {}),
              ...(unit.head === memberId ? { head: members[0] } : {}),
            },
      );
    }
  }
  if (familyId && current !== familyId) {
    const unit = next?.[familyId];
    if (unit) {
      next = withFamily(next, familyId, { ...unit, members: [...unitMembers(unit), memberId] });
    }
  }
  return next;
}
