// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { SubgroupPrompt } from '@/components/SubgroupPrompt';
import type { GroupRow, MemberRow } from '@/data/types';
import { activeStrings } from '@/i18n';
import { cleanup, mount, press } from './covA-dom';
import { adminMe, otherMember } from './covA-departed-fixture';

const state = vi.hoisted(() => ({
  enabled: true,
  dismissed: false as boolean | null,
  dismiss: vi.fn(),
  push: vi.fn(),
}));
vi.mock('@/lib/auth', () => ({
  useViewerId: () => 'viewer',
  useAuth: () => ({ session: { user: { id: 'viewer' } }, loading: false }),
}));
vi.mock('@/lib/dismissed', () => ({
  useDismissed: () => ({ dismissed: state.dismissed, dismiss: state.dismiss }),
}));
vi.mock('@/lib/flags', () => ({ useFlagEnabled: () => state.enabled }));
vi.mock('@/lib/navigation', () => ({ router: { push: state.push } }));

const t = activeStrings();
const me = adminMe as unknown as MemberRow;
const other = (id: string): MemberRow => ({ ...(otherMember as unknown as MemberRow), id });
const four = [me, other('a'), other('b'), other('c')];
const trip = { id: 'g1', type: 'trip', units: null } as unknown as GroupRow;

beforeEach(() => {
  state.enabled = true;
  state.dismissed = false;
});
afterEach(cleanup);

const shown = async (group: GroupRow, members: readonly MemberRow[]): Promise<string> =>
  (await mount(<SubgroupPrompt group={group} members={members} />)).el.textContent ?? '';

describe('SubgroupPrompt', () => {
  it('suggests subgroups to the admin of a group of four, opens the screen and can be closed', async () => {
    const view = await mount(<SubgroupPrompt group={trip} members={four} />);
    expect(view.text()).toContain(t.families.promptTitle);
    await press(`${t.families.promptTitle} ${t.families.promptBody} ${t.families.create}`);
    expect(state.push).toHaveBeenCalledWith('/group/g1/families');
    await press(t.common.close);
    expect(state.dismiss).toHaveBeenCalled();
  });

  it('stays away when it would not help', async () => {
    expect(await shown(trip, four.slice(0, 3))).toBe('');
    const gone = { ...other('c'), left_at: '2026-12-01T00:00:00Z' } as MemberRow;
    expect(await shown(trip, [...four.slice(0, 3), gone])).toBe('');
    expect(await shown(trip, [{ ...me, role: 'member' } as MemberRow, ...four.slice(1)])).toBe('');
    const units = { u1: { name: 'Room 2', members: ['a', 'b'] } };
    expect(await shown({ ...trip, units } as GroupRow, four)).toBe('');
    expect(await shown({ ...trip, type: 'company' } as GroupRow, four)).toBe('');
    expect(await shown({ ...trip, type: 'home' } as GroupRow, four)).toBe('');
    expect(await shown({ ...trip, isDemo: true } as GroupRow, four)).toBe('');
  });

  it('stays closed, and shows nothing while the flag is off or still being read', async () => {
    state.dismissed = true;
    expect(await shown(trip, four)).toBe('');
    state.dismissed = null;
    expect(await shown(trip, four)).toBe('');
    state.dismissed = false;
    state.enabled = false;
    expect(await shown(trip, four)).toBe('');
  });
});
