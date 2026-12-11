/**
 * Family groups (TDR A87): the words for relationships, dependents and the
 * expense "for" tag, as the Members list, the member page and the feed show them.
 */

import { describe, expect, it } from 'vitest';

import { DependentProblem, FAMILY_RELATIONSHIPS } from '@waves/core';

import { familyPeopleAr, familyPeopleEn, familyPeopleTa } from '../src/i18n/family';
import {
  dependentProblemText,
  forTagText,
  relationshipLabel,
  relationshipOptions,
  withRelationship,
} from '../src/lib/familyPeople';

describe('relationshipLabel', () => {
  it('names every relationship the server accepts', () => {
    for (const value of FAMILY_RELATIONSHIPS) {
      expect(relationshipLabel(value, familyPeopleEn)).toBeTruthy();
    }
    expect(relationshipLabel('father_in_law', familyPeopleEn)).toBe('Father-in-law');
  });

  it('says nothing for an unset or unknown value', () => {
    expect(relationshipLabel(null, familyPeopleEn)).toBeNull();
    expect(relationshipLabel(undefined, familyPeopleEn)).toBeNull();
    expect(relationshipLabel('cousin', familyPeopleEn)).toBeNull();
  });
});

describe('withRelationship', () => {
  it('joins the member line and the label: "Renny Benita · Wife"', () => {
    expect(withRelationship('Renny Benita', 'wife', familyPeopleEn)).toBe('Renny Benita · Wife');
  });

  it('keeps either part alone, and nothing when both are empty', () => {
    expect(withRelationship(undefined, 'son', familyPeopleEn)).toBe('Son');
    expect(withRelationship('Born 2018', null, familyPeopleEn)).toBe('Born 2018');
    expect(withRelationship(undefined, null, familyPeopleEn)).toBeUndefined();
  });
});

describe('relationshipOptions', () => {
  it('keeps the order it was given, one row per value', () => {
    const rows = relationshipOptions(FAMILY_RELATIONSHIPS, familyPeopleEn);
    expect(rows.map((r) => r.value)).toEqual([...FAMILY_RELATIONSHIPS]);
    expect(rows[0]).toEqual({ value: 'wife', label: 'Wife' });
  });
});

describe('dependentProblemText', () => {
  it('has words for every problem', () => {
    for (const problem of [
      DependentProblem.NameEmpty,
      DependentProblem.NameTooLong,
      DependentProblem.BirthYear,
      DependentProblem.Relationship,
    ]) {
      expect(dependentProblemText(problem, familyPeopleEn)).toBeTruthy();
    }
  });
});

describe('forTagText', () => {
  it('reads "for Aarav" and nothing when untagged', () => {
    expect(forTagText('Aarav', familyPeopleEn)).toBe('for Aarav');
    expect(forTagText(null, familyPeopleEn)).toBeNull();
  });
});

describe('translations', () => {
  it('translate the sentences rather than repeat the English', () => {
    expect(familyPeopleTa.sheetBody).not.toBe(familyPeopleEn.sheetBody);
    expect(familyPeopleAr.forHint).not.toBe(familyPeopleEn.forHint);
  });
});
