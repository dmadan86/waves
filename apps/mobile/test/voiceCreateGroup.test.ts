import { describe, expect, it } from 'vitest';

import { AdGateCancelledError } from '@/lib/adGateBridge';
import { STRINGS_BY_LANGUAGE } from '@/i18n';
import { parseVoiceExpenses } from '@/lib/voiceExpense';

const create = (say: string) => {
  const result = parseVoiceExpenses(say, [], {});
  return result.group?.kind === 'create'
    ? { name: result.group.name, members: result.group.members ?? [] }
    : null;
};

describe('create a group with people', () => {
  it('"with <names>" are the members, the name stays short', () => {
    expect(create('Create a group called testing 1 with Joseph and Vivian Anthony')).toEqual({
      name: 'testing 1',
      members: ['Joseph', 'Vivian Anthony'],
    });
  });
  it('a comma list: three people', () => {
    expect(create('create group goa trip with Ravi, Priya and Arjun')).toEqual({
      name: 'goa trip',
      members: ['Ravi', 'Priya', 'Arjun'],
    });
  });
  it('a name that merely contains "with" stays whole', () => {
    expect(create('Create group Friends with benefits')).toEqual({
      name: 'Friends with benefits',
      members: [],
    });
    expect(create('Create group Friends with Kids')).toEqual({
      name: 'Friends with Kids',
      members: [],
    });
  });
  it('lowercase words after "with" are not read as people', () => {
    expect(create('create group goa trip with ravi and priya')?.members).toEqual([]);
  });
  it('no "with": unchanged', () => {
    expect(create('create group Goa Trip')).toEqual({ name: 'Goa Trip', members: [] });
  });
});

describe('a skipped group-create ad', () => {
  it('is its own error type, with a message in every language', () => {
    expect(new AdGateCancelledError()).toBeInstanceOf(Error);
    for (const strings of Object.values(STRINGS_BY_LANGUAGE)) {
      expect(strings.voiceScreen.adToCreateGroup.length).toBeGreaterThan(10);
    }
  });
});
