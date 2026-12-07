import { describe, expect, it } from 'vitest';

import { activeMembers } from '../src/data/types';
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
    });
  });

  it('drops the leaver from a shares split', () => {
    expect(checkParticipants(members, everyone, 'shares')).toMatchObject({ status: 'dropped' });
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
});
