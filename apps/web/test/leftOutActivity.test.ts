import { describe, expect, it } from 'vitest';

import { describeActivity } from '../src/lib/activity';
import type { ActivityRow } from '../src/lib/activity';

const row = (payload: Record<string, unknown>) =>
  ({
    id: 'a1',
    group_id: 'g1',
    actor_member_id: 'm1',
    actor: { id: 'm1', profile_id: 'p1', ghost_name: null, profile: { display_name: 'Asha' } },
    verb: 'left_out',
    object_type: 'expense',
    object_id: 'e1',
    payload,
    created_at: '2026-12-07T07:11:27Z',
  }) as unknown as ActivityRow;

describe('left_out activity', () => {
  it('names who the bill was split without', () => {
    expect(describeActivity(row({ description: 'Stay', names: ['Joseph'] }), 'p1')).toBe(
      'Joseph had left the group, so Stay was split without them',
    );
  });

  it('copes with a missing name or description', () => {
    expect(describeActivity(row({}), 'p1')).toBe(
      'Someone had left the group, so a bill was split without them',
    );
  });
});
