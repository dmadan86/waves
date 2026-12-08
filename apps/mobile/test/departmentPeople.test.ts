import { describe, expect, it } from 'vitest';

import { peopleByDepartment } from '../src/lib/departmentPeople';

const m = (
  id: string,
  department_id: string | null,
  left_at: string | null = null,
  role = 'member',
) => ({
  id,
  role,
  left_at,
  department_id,
});

describe('peopleByDepartment', () => {
  it('lists active people per department and skips left, vendor and unassigned', () => {
    const map = peopleByDepartment([
      m('a', 'd1'),
      m('b', 'd1', '2026-01-01'),
      m('c', 'd1', null, 'vendor'),
      m('d', null),
      m('e', 'd2', null, 'admin'),
    ]);
    expect(map.get('d1')?.map((p) => p.id)).toEqual(['a']);
    expect(map.get('d2')?.length).toBe(1);
    expect(map.has('d3')).toBe(false);
  });
});
