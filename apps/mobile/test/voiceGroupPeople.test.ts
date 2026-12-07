/**
 * "Create a group … with Joseph": a person the reader already knows is added as themselves, two
 * who fit ask, an unknown name is a placeholder, and lowercase known names still match.
 */

import { describe, expect, it } from 'vitest';

import type { AgentLocalData } from '@/lib/voiceAgentPlan';
import { resolveGroupPeople } from '@/lib/voiceAgentListPure';
import { groupPeopleRows, groupPeopleSettled } from '@/lib/voiceGroupPeople';
import { detectCreateGroup, parseVoiceExpenses } from '@/lib/voiceExpense';

const member = (id: string, name: string, extra: Record<string, string | null> = {}) => ({
  id,
  name,
  isViewer: false,
  ...extra,
});
const local = (members: ReturnType<typeof member>[], extra?: AgentLocalData['groups']) =>
  ({
    groups: [{ id: 'g1', name: 'Goa trip', currency: 'INR', members }, ...(extra ?? [])],
  }) as AgentLocalData;

describe('known people in a new group', () => {
  it('a known Joseph is the real person, not a placeholder', () => {
    const data = local([member('m1', 'Joseph', { profileId: 'p-joseph' })]);
    const [row] = groupPeopleRows(['Joseph'], {}, data);
    expect(row?.pick).toBe(0);
    expect(row?.ambiguous).toBe(false);
    const [person] = resolveGroupPeople(['Joseph'], {}, data);
    expect(person).toMatchObject({ name: 'Joseph', profileId: 'p-joseph' });
  });

  it('two Josephs ask instead of guessing, and settle once one is picked', () => {
    const data = local([
      member('m1', 'Joseph Mathew', { profileId: 'p1' }),
      member('m2', 'Salath Joseph', { profileId: 'p2' }),
    ]);
    const rows = groupPeopleRows(['Joseph'], {}, data);
    expect(rows[0]?.ambiguous).toBe(true);
    expect(groupPeopleSettled(rows)).toBe(false);
    const picked = groupPeopleRows(['Joseph'], { 0: 1 }, data);
    expect(groupPeopleSettled(picked)).toBe(true);
    expect(resolveGroupPeople(['Joseph'], { picks: { 0: 1 } }, data)[0]?.profileId).toBe('p2');
  });

  it('an unknown name is a new placeholder', () => {
    const data = local([member('m1', 'Joseph', { profileId: 'p-joseph' })]);
    const [row] = groupPeopleRows(['Vivian Anthony'], {}, data);
    expect(row?.candidates).toEqual([]);
    expect(row?.pick).toBeNull();
    expect(row?.ambiguous).toBe(false);
    expect(resolveGroupPeople(['Vivian Anthony'], {}, data)[0]).toMatchObject({
      name: 'Vivian Anthony',
      profileId: null,
    });
  });

  it('a first name for one longer name asks; it does not link by itself', () => {
    const data = local([member('m1', 'Ravi Kumar', { profileId: 'p-ravi' })]);
    const [row] = groupPeopleRows(['ravi'], {}, data);
    expect(row?.candidates).toHaveLength(1);
    expect(row?.ambiguous).toBe(true);
    expect(groupPeopleRows(['Ravi Kumar'], {}, data)[0]?.ambiguous).toBe(false);
  });

  it('two different accounts with the same name stay two candidates', () => {
    const data = local([
      member('m1', 'Sam', { profileId: 'p1' }),
      member('m2', 'Sam', { profileId: 'p2' }),
    ]);
    const [row] = groupPeopleRows(['Sam'], {}, data);
    expect(row?.candidates.map((c) => c.profileId)).toEqual(['p1', 'p2']);
    expect(row?.ambiguous).toBe(true);
  });

  it('a placeholder keeps its contact so a later join can claim it', () => {
    const data = local([member('m1', 'Priya', { email: 'priya@example.com' })]);
    expect(resolveGroupPeople(['Priya'], {}, data)[0]).toMatchObject({
      name: 'Priya',
      email: 'priya@example.com',
    });
  });
});

describe('lowercase names after "with"', () => {
  const known = ['Ravi Kumar', 'Priya'];
  it('known people match in lowercase', () => {
    expect(detectCreateGroup('create group goa trip with ravi and priya', known)?.members).toEqual([
      'ravi',
      'priya',
    ]);
    expect(
      parseVoiceExpenses('create group goa trip with ravi and priya', [], { knownPeople: known })
        .group,
    ).toMatchObject({ kind: 'create', name: 'goa trip', members: ['ravi', 'priya'] });
  });
  it('unknown lowercase words stay part of the name', () => {
    expect(detectCreateGroup('create group Friends with benefits', known)?.members).toBeUndefined();
    expect(detectCreateGroup('create group goa trip with ravi and priya')?.members).toBeUndefined();
  });
  it('unknown but capitalised names still count', () => {
    expect(detectCreateGroup('create group goa trip with Arjun', known)?.members).toEqual([
      'Arjun',
    ]);
  });
});
