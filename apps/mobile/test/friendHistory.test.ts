import { describe, expect, it } from 'vitest';

import { personHistory } from '../src/lib/friendHistory';
import type { TimelineEntry } from '../src/lib/timeline';

const e = (
  id: string,
  groupId: string,
  day: string,
  memberIds: string[],
  at: number | null = null,
) => ({ id, groupId, day, at, memberIds }) as unknown as TimelineEntry;

describe('personHistory', () => {
  it('keeps only bills with that person in their group, newest first', () => {
    const out = personHistory(
      [
        e('a', 'g1', '2026-11-01', ['m1']),
        e('b', 'g2', '2026-11-05', ['m2']),
        e('c', 'g1', '2026-11-05', ['m9']),
        e('d', 'g2', '2026-11-05', ['m1']),
        e('f', 'g3', '2026-11-09', ['m1']),
        e('g', 'g1', '2026-11-05', ['m1'], 10),
      ],
      [
        { groupId: 'g1', otherMemberId: 'm1' },
        { groupId: 'g2', otherMemberId: 'm2' },
      ],
    );
    expect(out.map((x) => x.id)).toEqual(['g', 'b', 'a']);
  });
});
