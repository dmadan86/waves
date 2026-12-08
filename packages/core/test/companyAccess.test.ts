import { describe, expect, it } from 'vitest';

import {
  companyAccessWidened,
  emptyMirror,
  SyncTable,
  type MirrorState,
  type SyncChange,
} from '../src';

const G = 'company-1';
const ME = 'profile-me';

function mirror(members: Record<string, unknown>[], type = 'company', cursor = 10): MirrorState {
  const base = emptyMirror();
  return {
    cursors: { [G]: cursor },
    tables: {
      ...base.tables,
      [SyncTable.Groups]: { [G]: { id: G, type } },
      [SyncTable.GroupMembers]: Object.fromEntries(members.map((m) => [m.id as string, m])),
    } as MirrorState['tables'],
  };
}

const member = (row: Record<string, unknown>): SyncChange => ({
  table: SyncTable.GroupMembers,
  groupId: G,
  seq: 11,
  row: { group_id: G, left_at: null, removed_at: null, ...row },
});

const meAs = (role: string) => ({ id: 'm-me', group_id: G, profile_id: ME, role, left_at: null });

describe('companyAccessWidened', () => {
  it('an employee promoted to owner pulls the company again', () => {
    const before = mirror([meAs('member')]);
    expect(companyAccessWidened(before, [member({ ...meAs('admin') })], ME)).toEqual([G]);
  });

  it('an employee made a manager pulls the company again', () => {
    const before = mirror([meAs('member')]);
    expect(companyAccessWidened(before, [member({ ...meAs('manager') })], ME)).toEqual([G]);
  });

  it('a manager given an employee they could not read pulls the company again', () => {
    const before = mirror([meAs('manager')]);
    const moved = member({ id: 'm-2', profile_id: 'p2', role: 'member', manager_id: 'm-me' });
    expect(companyAccessWidened(before, [moved], ME)).toEqual([G]);
  });

  it('an update to someone already on the team is not a widening', () => {
    const teammate = {
      id: 'm-2',
      group_id: G,
      profile_id: 'p2',
      role: 'member',
      manager_id: 'm-me',
    };
    const before = mirror([meAs('manager'), teammate]);
    expect(companyAccessWidened(before, [member({ ...teammate, note: 'x' })], ME)).toEqual([]);
  });

  it('an unchanged own row, or a demotion to employee, is not a widening', () => {
    const before = mirror([meAs('admin')]);
    expect(companyAccessWidened(before, [member({ ...meAs('admin') })], ME)).toEqual([]);
    expect(companyAccessWidened(before, [member({ ...meAs('member') })], ME)).toEqual([]);
  });

  it('a company still on its first pull, and an ordinary group, are left alone', () => {
    expect(
      companyAccessWidened(mirror([meAs('member')], 'company', 0), [member(meAs('admin'))], ME),
    ).toEqual([]);
    expect(
      companyAccessWidened(mirror([meAs('member')], 'trip'), [member(meAs('admin'))], ME),
    ).toEqual([]);
  });

  it('another person promoted is not the viewer widening', () => {
    const other = { id: 'm-2', group_id: G, profile_id: 'p2', role: 'member' };
    const before = mirror([meAs('admin'), other]);
    expect(companyAccessWidened(before, [member({ ...other, role: 'admin' })], ME)).toEqual([]);
  });
});
