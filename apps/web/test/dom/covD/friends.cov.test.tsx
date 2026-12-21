// @vitest-environment happy-dom
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeAll, describe, expect, it } from 'vitest';

import { api, installDom, mount } from '../harness';
import { MEMBERS, PROFILE, seedGroup } from '../fixtures';

beforeAll(installDom);

const calls = (path: string) => api.calls.filter((c) => c.path === path);
const stringify = (v: unknown) =>
  JSON.stringify(v, (_k, x) => (typeof x === 'bigint' ? x.toString() : x));

describe('add a person', () => {
  async function open() {
    const Page = (await import('../../../src/app/friends/add/page')).default;
    return mount(<Page />);
  }
  async function fill(name: string, amount: string, note = '') {
    const [nameInput, amountInput, noteInput] = await screen.findAllByRole('textbox');
    fireEvent.change(nameInput!, { target: { value: name } });
    fireEvent.change(amountInput!, { target: { value: amount } });
    if (note) fireEvent.change(noteInput!, { target: { value: note } });
  }

  it('records what they owe me as one exact expense and opens the group', async () => {
    seedGroup();
    api.handlers.createGroup = () => 'g7';
    api.handlers.members = () => MEMBERS;
    api.handlers.addGhostMember = () => 'ghost1';
    api.handlers.writeExpense = () => ({});
    await open();
    const save = (await screen.findByText('Record it')) as HTMLButtonElement;
    expect(save.disabled).toBe(true);
    await fill('  Ravi ', '0');
    expect(save.disabled).toBe(true);
    await fill('  Ravi ', 'abc');
    expect(save.disabled).toBe(true);
    await fill('  Ravi ', '500');
    expect(save.disabled).toBe(false);
    fireEvent.click(save);
    await waitFor(() => expect(api.router.replace).toHaveBeenCalledWith('/g/g7'));
    expect(calls('createGroup')[0]!.args[0]).toMatchObject({ name: 'Ravi', currency: 'INR' });
    const expense = stringify(calls('writeExpense')[0]!.args[0]);
    expect(expense).toContain('"description":"Ravi"');
    expect(expense).toContain('"payers":{"m1":"50000"}');
    expect(expense).toContain('"expectedShares":{"ghost1":"50000","m1":"0"}');
  });

  it('flips the direction when I owe them and uses the note', async () => {
    seedGroup();
    api.handlers.createGroup = () => 'g7';
    api.handlers.members = () => MEMBERS;
    api.handlers.addGhostMember = () => 'ghost1';
    await open();
    await fill('Ravi', '20', ' Movie ');
    const iOwe = screen.getByRole('radio', { name: 'I owe them' });
    fireEvent.click(iOwe);
    expect(iOwe.getAttribute('aria-checked')).toBe('true');
    fireEvent.click(screen.getByText('Record it'));
    await waitFor(() => expect(calls('writeExpense')).toHaveLength(1));
    const expense = stringify(calls('writeExpense')[0]!.args[0]);
    expect(expense).toContain('"description":"Movie"');
    expect(expense).toContain('"payers":{"ghost1":"2000"}');
  });

  it('names a half-finished save and links to the group', async () => {
    seedGroup();
    api.handlers.myProfile = () => ({ ...PROFILE, id: 'nobody' });
    api.handlers.createGroup = () => 'g8';
    api.handlers.members = () => MEMBERS;
    await open();
    await fill('Ravi', '5');
    fireEvent.click(screen.getByText('Record it'));
    expect(await screen.findByText(/The group was made/)).toBeTruthy();
    expect(screen.getByText('Open the group').getAttribute('href')).toBe('/g/g8');
    expect(api.router.replace).not.toHaveBeenCalled();
  });

  it('just says it failed when no group was made', async () => {
    seedGroup();
    api.handlers.createGroup = () => {
      throw new Error('x');
    };
    await open();
    await fill('Ravi', '5');
    fireEvent.click(screen.getByText('Record it'));
    await waitFor(() => expect(document.querySelector('.error')).toBeTruthy());
    expect(screen.queryByText('Open the group')).toBeNull();
  });
});

describe('friends list', () => {
  async function open() {
    const Page = (await import('../../../src/app/friends/page')).default;
    return mount(<Page />);
  }
  const row = (over: Record<string, unknown>) => ({
    person_key: 'k1',
    profile_id: 'p2',
    member_id: 'm2',
    display_name: 'Bo',
    avatar_url: null,
    is_ghost: false,
    currency: 'INR',
    net: '5000',
    group_count: 1,
    only_group_id: 'g1',
    ...over,
  });

  it('shows the empty state', async () => {
    seedGroup();
    api.handlers.peopleBalances = () => [row({ net: '0' })];
    await open();
    expect(await screen.findByText("You're square with everyone.")).toBeTruthy();
  });

  it('nets by person and currency, reminds, invites, and sorts', async () => {
    seedGroup();
    api.handlers.peopleBalances = () => [
      row({}),
      row({ currency: 'USD', net: '-300' }),
      row({
        person_key: 'k2',
        member_id: 'm3',
        display_name: 'Cy',
        is_ghost: true,
        profile_id: null,
        net: '700',
      }),
      row({
        person_key: 'k3',
        member_id: 'm4',
        display_name: 'Dee',
        net: '-100',
        group_count: 3,
        only_group_id: null,
      }),
    ];
    api.handlers.nudgeToSettle = () => ({});
    await open();
    expect(await screen.findByText('Bo')).toBeTruthy();
    expect(screen.getByText('Not on Waves yet')).toBeTruthy();
    expect(screen.getByText('across 3 groups')).toBeTruthy();
    expect(screen.getByText('Owed to you')).toBeTruthy();
    expect(screen.getByText('Invite').getAttribute('href')).toBe('/g/g1/invite');
    fireEvent.click(screen.getByText('Remind'));
    await waitFor(() => expect(screen.getByText('Reminded')).toBeTruthy());
    expect(calls('nudgeToSettle')[0]!.args[0]).toEqual({
      groupId: 'g1',
      toMemberId: 'm2',
      currency: 'INR',
    });
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'name' } });
    const names = [...document.querySelectorAll('.list .title')].map((n) => n.textContent);
    expect(names).toEqual(['Bo', 'Cy', 'Dee']);
  });

  it('treats the daily limit as reminded and reports other failures', async () => {
    seedGroup();
    api.handlers.peopleBalances = () => [
      row({}),
      row({ person_key: 'k2', member_id: 'm9', display_name: 'Eve' }),
    ];
    let first = true;
    api.handlers.nudgeToSettle = () => {
      if (first) {
        first = false;
        throw new Error('NUDGE_RATE_LIMIT');
      }
      throw new Error('boom');
    };
    await open();
    const reminds = await screen.findAllByText('Remind');
    fireEvent.click(reminds[0]!);
    expect(await screen.findByText('Reminded')).toBeTruthy();
    fireEvent.click(screen.getByText('Remind'));
    expect(await screen.findByText('Could not send the reminder. Try again.')).toBeTruthy();
  });
});

describe('merge people', () => {
  async function open() {
    const Page = (await import('../../../src/app/friends/merge/page')).default;
    return mount(<Page />);
  }
  const ghost = (id: string, name: string, over: Record<string, unknown> = {}) => ({
    id,
    group_id: 'g1',
    profile_id: null,
    ghost_name: name,
    left_at: null,
    invite_email: null,
    invite_phone: null,
    ...over,
  });

  it('says so when the guests cannot load, or there are none', async () => {
    seedGroup();
    api.handlers.mergeableGuests = () => {
      throw new Error('x');
    };
    const view = await open();
    await waitFor(() => expect(document.querySelector('.error')).toBeTruthy());
    view.unmount();
    api.handlers.mergeableGuests = () => [];
    await open();
    expect(await screen.findByText(/No guests to merge/)).toBeTruthy();
  });

  it('picks likely duplicates, keeps a chosen name, and merges', async () => {
    seedGroup();
    api.handlers.mergeableGuests = () => [
      ghost('a1', 'Ravi'),
      ghost('a2', 'ravi', { group_id: 'g2', invite_email: 'r@x.com' }),
      ghost('a3', 'Priya'),
    ];
    api.handlers.ghostMerges = () => [];
    api.handlers.mergeGhosts = () => ({});
    await open();
    const merge = (await screen.findByText('Merge')) as HTMLButtonElement;
    expect(merge.disabled).toBe(true);
    expect(screen.getByText(/You have their contact details/)).toBeTruthy();
    fireEvent.click(screen.getByText('Select likely duplicates (2)'));
    expect(screen.getByText('2 people selected')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'ravi' }));
    expect(screen.getByRole('button', { name: 'ravi' }).getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(merge);
    await waitFor(() => expect(api.router.replace).toHaveBeenCalledWith('/friends'));
    const [ids, name] = calls('mergeGhosts')[0]!.args as [string[], string];
    expect([...ids].sort()).toEqual(['a1', 'a2']);
    expect(name).toBe('ravi');
  });

  it('toggles guests by hand, types a name, and explains a refusal', async () => {
    seedGroup();
    api.handlers.mergeableGuests = () => [ghost('a1', 'Ravi'), ghost('a3', 'Priya')];
    api.handlers.mergeGhosts = () => {
      throw new Error('boom');
    };
    await open();
    const boxes = await screen.findAllByRole('checkbox');
    fireEvent.click(boxes[0]!);
    fireEvent.click(boxes[1]!);
    fireEvent.click(boxes[1]!);
    expect(screen.getByText('1 person selected')).toBeTruthy();
    fireEvent.click(boxes[1]!);
    fireEvent.change(screen.getByPlaceholderText('e.g. Alex'), { target: { value: 'R. Priya' } });
    fireEvent.click(screen.getByText('Merge'));
    await waitFor(() => expect(document.querySelector('.error')).toBeTruthy());
    expect(calls('mergeGhosts')[0]!.args[1]).toBe('R. Priya');
  });
});
