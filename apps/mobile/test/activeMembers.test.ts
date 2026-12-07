import { describe, expect, it } from 'vitest';

import { activeMembers } from '../src/data/types';
import { activityHeadline, describeActivity } from '../src/data/activity';
import type { ActivityRow } from '../src/data/types';
import { checkParticipants } from '../src/lib/expenseEdit';
import { planCaptureAssign } from '../src/lib/captureBulkAssign';

const row = (id: string, left_at: string | null = null, removed_at: string | null = null) => ({
  id,
  left_at,
  removed_at,
});
const JOSEPH = row('joseph', '2026-12-07T07:08:57Z', '2026-12-07T07:08:57Z');
const members = [row('me'), row('b'), row('c'), JOSEPH];

describe('activeMembers', () => {
  it('leaves out anyone who left or was removed', () => {
    expect(activeMembers(members).map((m) => m.id)).toEqual(['me', 'b', 'c']);
    expect(activeMembers([row('x', null, '2026-12-07T00:00:00Z')])).toEqual([]);
    expect(activeMembers(undefined)).toEqual([]);
  });

  it('is what a bulk capture assignment defaults to', () => {
    const plan = planCaptureAssign({
      captures: [],
      members: [JOSEPH],
      myMemberId: null,
      currency: 'INR',
    });
    expect(plan.problem).toBe('no-members');
  });
});

describe('checkParticipants (a member removed between opening the form and saving)', () => {
  const everyone = ['me', 'b', 'c', 'joseph'];

  it('is fine when nobody has left', () => {
    expect(checkParticipants([row('me'), row('b')], ['me', 'b'], 'equal')).toEqual({
      status: 'ok',
    });
  });

  it('drops the leaver from an equal split', () => {
    expect(checkParticipants(members, everyone, 'equal')).toEqual({
      status: 'dropped',
      participants: ['me', 'b', 'c'],
      ids: ['joseph'],
      moved: ['joseph'],
    });
  });

  it('drops the leaver from a shares split', () => {
    const shares = new Map([
      ['me', 100n],
      ['b', 100n],
      ['c', 100n],
      ['joseph', 100n],
    ]);
    expect(checkParticipants(members, everyone, 'shares', [], shares)).toMatchObject({
      status: 'dropped',
    });
  });

  it('blocks a shares split where only the leaver had any weight', () => {
    const shares = new Map([
      ['me', 0n],
      ['joseph', 300n],
    ]);
    expect(checkParticipants(members, ['me', 'joseph'], 'shares', [], shares)).toEqual({
      status: 'blocked',
      ids: ['joseph'],
    });
  });

  it.each(['exact', 'percent', 'adjustment', 'units'] as const)(
    'blocks a %s split for a re-check',
    (kind) => {
      expect(checkParticipants(members, everyone, kind)).toEqual({
        status: 'blocked',
        ids: ['joseph'],
      });
    },
  );

  it('keeps the share of someone who already holds one on the bill being edited', () => {
    expect(checkParticipants(members, everyone, 'exact', ['joseph'])).toEqual({ status: 'ok' });
  });

  it('leaves off a leaver who is on a typed split for nothing, with no note', () => {
    const shares = new Map([
      ['me', 500n],
      ['b', 500n],
      ['joseph', 0n],
    ]);
    expect(checkParticipants(members, ['me', 'b', 'joseph'], 'exact', [], shares)).toEqual({
      status: 'dropped',
      participants: ['me', 'b'],
      ids: ['joseph'],
      moved: [],
    });
  });

  it('blocks a typed split only when the leaver carries money', () => {
    const shares = new Map([
      ['me', 400n],
      ['joseph', 600n],
    ]);
    expect(checkParticipants(members, ['me', 'joseph'], 'percent', [], shares)).toEqual({
      status: 'blocked',
      ids: ['joseph'],
    });
  });

  it('names an equal-split leaver in the note', () => {
    const shares = new Map([
      ['me', 300n],
      ['joseph', 300n],
    ]);
    expect(checkParticipants(members, ['me', 'joseph'], 'equal', [], shares)).toMatchObject({
      status: 'dropped',
      moved: ['joseph'],
    });
  });
});

describe('left_out activity rows', () => {
  const row = {
    id: 'a1',
    group_id: 'g',
    actor_member_id: 'm1',
    actor: { id: 'm1', profile_id: 'p1', ghost_name: null, profile: { display_name: 'Asha' } },
    verb: 'left_out',
    object_type: 'expense',
    object_id: 'e1',
    payload: { description: 'Stay', names: ['Joseph', 'Mia'], profileIds: ['pj', 'pm'] },
    created_at: '2026-12-07T07:11:27Z',
  } as unknown as ActivityRow;

  it('shows who was left out in the visible headline and the spoken label', () => {
    expect(activityHeadline(row)).toBe('Joseph, Mia left out of Stay');
    expect(describeActivity(row, 'p1')).toContain('Joseph, Mia had left the group');
  });

  it('masks a blocked name in both', () => {
    const blocked = new Set(['pj']);
    expect(activityHeadline(row, undefined, undefined, blocked, 'Someone')).toBe(
      'Someone, Mia left out of Stay',
    );
    expect(describeActivity(row, 'p1', blocked, 'Someone')).toContain('Someone, Mia had left');
  });
});
