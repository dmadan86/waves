// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';

import { DepartedExpensesBanner } from '@/components/DepartedExpensesBanner';
import { activeStrings } from '@/i18n';
import { cleanup, mount, press } from './covA-dom';
import { adminMe, bill, departedMember, otherMember } from './covA-departed-fixture';

const state = vi.hoisted(() => ({
  members: [] as unknown[],
  everyone: [] as unknown[],
  rows: [] as unknown[],
  net: new Map<string, Map<string, bigint>>(),
  dismissed: false as boolean | null,
  dismiss: vi.fn(),
  push: vi.fn(),
}));
vi.mock('@/data/hooks', () => ({
  useGroup: () => ({
    members: { data: state.members },
    everyone: { data: state.everyone },
    expenses: { rows: state.rows },
  }),
  useGroupLedger: () => ({ myMemberId: 'me', net: state.net }),
}));
vi.mock('@/lib/auth', () => ({
  useViewerId: () => 'viewer',
  useAuth: () => ({ session: { user: { id: 'viewer' } }, loading: false }),
}));
vi.mock('@/lib/dismissed', () => ({
  useDismissed: () => ({ dismissed: state.dismissed, dismiss: state.dismiss }),
}));
vi.mock('@/lib/navigation', () => ({ router: { push: state.push } }));

afterEach(cleanup);

const t = activeStrings().departedExpenses;

function seed() {
  state.members = [adminMe, otherMember];
  state.everyone = [adminMe, otherMember, departedMember];
  state.rows = [bill(1, '2026-12-02'), bill(2, '2026-12-03')];
  state.net = new Map([['INR', new Map([['m1', -2000n]])]]);
}

describe('DepartedExpensesBanner', () => {
  it('offers the admin a banner per departed member with open bills', async () => {
    seed();
    state.dismissed = false;
    const m = await mount(<DepartedExpensesBanner groupId="g1" />);
    expect(m.text()).toContain('Ravi');
    await press(t.decideFor.replace('{name}', 'Ravi'));
    expect(state.push).toHaveBeenCalledWith('/group/g1/departed/m1');
    await press(t.keepAsIs);
    expect(state.dismiss).toHaveBeenCalled();
  });

  it('stays hidden once dismissed, for a non-admin, and when nothing is owed', async () => {
    seed();
    state.dismissed = true;
    const a = await mount(<DepartedExpensesBanner groupId="g1" />);
    expect(a.el.textContent).toBe('');
    state.dismissed = false;
    state.members = [{ ...adminMe, role: 'member' }, otherMember];
    const b = await mount(<DepartedExpensesBanner groupId="g1" />);
    expect(b.el.textContent).toBe('');
    seed();
    state.rows = [];
    const c = await mount(<DepartedExpensesBanner groupId="g1" />);
    expect(c.el.textContent).toBe('');
  });
});
