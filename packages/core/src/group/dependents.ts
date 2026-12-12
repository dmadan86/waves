/**
 * Family groups (TDR A87): who each member is to the family, and the kids who
 * are not members at all.
 *
 * Labels only. A relationship never changes a split, and a dependent is never a
 * `group_members` row: they cannot pay, owe, be owed, be settled with or be a
 * placeholder (Family members are real, phone-verified accounts, 20270408090000).
 * The server holds the same rules (20270409090000_family_relationships_dependents);
 * these are the app's half, kept pure so they are tested without a screen.
 *
 * Not the same thing as a Personal "child" record (A86, `personal/children.ts`):
 * that one is one parent's private planner (fees, terms, saving up), end-to-end
 * encrypted when kept in a shared space. A group dependent is a plain, shared
 * name the whole family tags spending with.
 */

/** The relationship a member can carry in a Family group, in picker order. */
export const FAMILY_RELATIONSHIPS = [
  'wife',
  'husband',
  'partner',
  'son',
  'daughter',
  'father',
  'mother',
  'father_in_law',
  'mother_in_law',
  'brother',
  'sister',
  'grandparent',
  'other',
] as const;
export type FamilyRelationship = (typeof FAMILY_RELATIONSHIPS)[number];

/** A dependent (a kid with no account) is one of these. */
export const DEPENDENT_RELATIONSHIPS = ['son', 'daughter', 'other'] as const;
export type DependentRelationship = (typeof DEPENDENT_RELATIONSHIPS)[number];

/** The group type that has relationships and dependents. */
export const FAMILY_GROUP_TYPE = 'home';

export const DEPENDENT_NAME_MAX = 60;
/** The server's bound on live dependents per family. */
export const DEPENDENTS_MAX = 30;

export function isFamilyRelationship(value: unknown): value is FamilyRelationship {
  return typeof value === 'string' && (FAMILY_RELATIONSHIPS as readonly string[]).includes(value);
}

export function isDependentRelationship(value: unknown): value is DependentRelationship {
  return (
    typeof value === 'string' && (DEPENDENT_RELATIONSHIPS as readonly string[]).includes(value)
  );
}

/** A stored value read back safely: anything unknown (a newer app's value) is null. */
export function readFamilyRelationship(value: unknown): FamilyRelationship | null {
  return isFamilyRelationship(value) ? value : null;
}

/** Relationships and dependents exist in Family groups only. */
export function hasFamilyRelationships(groupType: string | null | undefined): boolean {
  return groupType === FAMILY_GROUP_TYPE;
}

/** An admin labels anybody; everyone else only themselves. */
export function canSetRelationship(input: {
  readonly viewerMemberId: string | null | undefined;
  readonly viewerIsAdmin: boolean;
  readonly targetMemberId: string;
}): boolean {
  if (!input.viewerMemberId) return false;
  return input.viewerIsAdmin || input.viewerMemberId === input.targetMemberId;
}

/** Any member adds a dependent; the one who added them and the admins edit or remove. */
export function canManageDependent(input: {
  readonly viewerMemberId: string | null | undefined;
  readonly viewerIsAdmin: boolean;
  readonly createdBy: string | null | undefined;
}): boolean {
  if (!input.viewerMemberId) return false;
  return input.viewerIsAdmin || input.createdBy === input.viewerMemberId;
}

export enum DependentProblem {
  NameEmpty = 'name_empty',
  NameTooLong = 'name_too_long',
  Relationship = 'relationship',
  BirthYear = 'birth_year',
}

export interface DependentInput {
  readonly name: string;
  readonly relationship: string;
  /** Typed text or a number; blank is "not given". */
  readonly birthYear?: string | number | null;
}

export interface CleanDependent {
  readonly name: string;
  readonly relationship: DependentRelationship;
  readonly birthYear: number | null;
}

/**
 * The form as the server will accept it, or the first problem. `thisYear` is
 * passed in so the rule is testable; the server allows up to next year.
 */
export function validateDependent(
  input: DependentInput,
  thisYear: number,
): { ok: true; value: CleanDependent } | { ok: false; problem: DependentProblem } {
  const name = input.name.trim().replace(/\s+/g, ' ');
  if (!name) return { ok: false, problem: DependentProblem.NameEmpty };
  if (name.length > DEPENDENT_NAME_MAX) return { ok: false, problem: DependentProblem.NameTooLong };
  if (!isDependentRelationship(input.relationship))
    return { ok: false, problem: DependentProblem.Relationship };
  let birthYear: number | null = null;
  const raw = input.birthYear;
  if (raw !== null && raw !== undefined && String(raw).trim() !== '') {
    const text = String(raw).trim();
    if (!/^\d{4}$/.test(text)) return { ok: false, problem: DependentProblem.BirthYear };
    birthYear = Number(text);
    if (birthYear < 1900 || birthYear > thisYear + 1)
      return { ok: false, problem: DependentProblem.BirthYear };
  }
  return { ok: true, value: { name, relationship: input.relationship, birthYear } };
}

/** Age in whole years at the end of `thisYear`, or null without a birth year. */
export function dependentAge(birthYear: number | null, thisYear: number): number | null {
  if (birthYear === null) return null;
  const age = thisYear - birthYear;
  return age >= 0 ? age : null;
}

/** One expense, as much of it as a spending total needs. */
export interface DependentSpendExpense {
  readonly id: string;
  /** 'YYYY-MM-DD'. */
  readonly date: string;
  readonly currency: string;
  /** Minor units, as a decimal string or bigint. */
  readonly amount: string | bigint;
}

export interface DependentSpending {
  /** Per currency, minor units, this calendar month (by the expense's own date). */
  readonly thisMonth: ReadonlyMap<string, bigint>;
  /** Per currency, minor units, every tagged expense. */
  readonly allTime: ReadonlyMap<string, bigint>;
  /** How many live expenses carry the tag. */
  readonly count: number;
}

/**
 * What a family spent "for" one dependent: the whole bill of every live expense
 * tagged with them, per currency (a total across currencies would be a made-up
 * number). `today` is 'YYYY-MM-DD'; "this month" is that month by the
 * expense's own date. Pass live (not deleted) expenses only.
 */
export function dependentSpending(
  expenses: readonly DependentSpendExpense[],
  tags: ReadonlyMap<string, string>,
  dependentId: string,
  today: string,
): DependentSpending {
  const month = today.slice(0, 7);
  const thisMonth = new Map<string, bigint>();
  const allTime = new Map<string, bigint>();
  let count = 0;
  for (const expense of expenses) {
    if (tags.get(expense.id) !== dependentId) continue;
    let amount: bigint;
    try {
      amount = typeof expense.amount === 'bigint' ? expense.amount : BigInt(expense.amount);
    } catch {
      continue;
    }
    count += 1;
    allTime.set(expense.currency, (allTime.get(expense.currency) ?? 0n) + amount);
    if (expense.date.slice(0, 7) === month) {
      thisMonth.set(expense.currency, (thisMonth.get(expense.currency) ?? 0n) + amount);
    }
  }
  return { thisMonth, allTime, count };
}
