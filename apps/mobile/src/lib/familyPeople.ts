/**
 * Family groups (TDR A87): the words for relationships and dependents, kept
 * pure so the choices are tested without rendering a screen.
 */

import { DependentProblem, readFamilyRelationship, type FamilyRelationship } from '@waves/core';

import type { FamilyPeopleStrings } from '@/i18n/family';

/** The label for a stored relationship, or null when none (or one this app does not know). */
export function relationshipLabel(
  value: string | null | undefined,
  strings: FamilyPeopleStrings,
): string | null {
  const known = readFamilyRelationship(value);
  return known ? strings.relationships[known] : null;
}

/** "Renny Benita · Wife": the member's line with their relationship, when set. */
export function withRelationship(
  base: string | undefined,
  relationship: string | null | undefined,
  strings: FamilyPeopleStrings,
): string | undefined {
  const label = relationshipLabel(relationship, strings);
  return [base, label].filter(Boolean).join(' · ') || undefined;
}

/** The picker's rows, in order, each with its label. */
export function relationshipOptions(
  values: readonly FamilyRelationship[],
  strings: FamilyPeopleStrings,
): { value: FamilyRelationship; label: string }[] {
  return values.map((value) => ({ value, label: strings.relationships[value] }));
}

export function dependentProblemText(
  problem: DependentProblem,
  strings: FamilyPeopleStrings,
): string {
  switch (problem) {
    case DependentProblem.NameEmpty:
      return strings.problemName;
    case DependentProblem.NameTooLong:
      return strings.problemNameLong;
    case DependentProblem.BirthYear:
      return strings.problemBirthYear;
    case DependentProblem.Relationship:
      return strings.problemName;
  }
}

/** "School fees · for Aarav": the expense row's subtitle part, or null untagged. */
export function forTagText(
  name: string | null | undefined,
  strings: FamilyPeopleStrings,
): string | null {
  return name ? strings.forTag.replace('{name}', name) : null;
}
