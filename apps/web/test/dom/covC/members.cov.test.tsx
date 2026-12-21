// @vitest-environment happy-dom
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeAll, describe, expect, it, vi } from 'vitest';

import { api, installDom, mount } from '../harness';
import { MEMBERS, seedGroup } from '../fixtures';

beforeAll(installDom);

async function open() {
  const Page = (await import('../../../src/app/g/[groupId]/members/page')).default;
  return mount(<Page />);
}

const calls = (name: string) => api.calls.filter((c) => c.path === name);
const button = (name: string) => screen.getByRole('button', { name });

const LEFT = {
  id: 'm4',
  group_id: 'g1',
  profile_id: 'p4',
  ghost_name: null,
  role: 'member',
  left_at: '2026-01-02T00:00:00Z',
  profile: { id: 'p4', display_name: 'Dee', avatar_url: null },
};

function seed() {
  seedGroup();
  api.handlers.allMembers = () => [...MEMBERS, LEFT];
  api.handlers.memberClaims = () => [
    { id: 'c1', requester_name: 'Eve', requested_name: null, ghost_name: 'Cy' },
  ];
}

describe('group members', () => {
  it('lists people, who left, and pending claims', async () => {
    seed();
    await open();
    expect(await screen.findByText('Bo')).toBeTruthy();
    expect(screen.getByText('You')).toBeTruthy();
    expect(screen.getByText('Left the group')).toBeTruthy();
    expect(screen.getByText('Dee').closest('a')!.getAttribute('href')).toBe('/g/g1/departed/m4');
    expect(screen.getByText('Eve says they are Cy.')).toBeTruthy();
  });

  it('approves and declines a claim and words the verdict', async () => {
    seed();
    let verdict: Record<string, unknown> = { ok: true };
    api.handlers.decideMemberClaim = () => verdict;
    await open();
    fireEvent.click(await screen.findByRole('button', { name: 'Approve' }));
    expect(await screen.findByText('Done. This place is now yours.')).toBeTruthy();
    fireEvent.click(button('Decline'));
    expect(await screen.findByText('Declined.')).toBeTruthy();
    verdict = { ok: false, reason: 'ALREADY_CLAIMED' };
    fireEvent.click(button('Approve'));
    expect(await screen.findByText('Somebody already took this place.')).toBeTruthy();
    verdict = { ok: false, reason: 'WHATEVER' };
    fireEvent.click(button('Approve'));
    expect(await screen.findByText('Could not send that. Try again.')).toBeTruthy();
    expect(calls('decideMemberClaim').map((c) => c.args)).toContainEqual(['c1', false]);
  });

  it('claims a placeholder as me', async () => {
    seed();
    api.handlers.claimMemberAsMe = () => ({ ok: true, status: 'pending' });
    await open();
    fireEvent.click(await screen.findByRole('button', { name: 'This is me' }));
    expect(await screen.findByText('Asked an admin to confirm this is you.')).toBeTruthy();
    expect(calls('claimMemberAsMe')[0]!.args).toEqual(['m3']);
  });

  it('changes a role, removes a placeholder and leaves', async () => {
    seed();
    const confirm = vi.fn(() => true);
    window.confirm = confirm;
    await open();
    fireEvent.click(await screen.findByRole('button', { name: 'Make admin' }));
    await waitFor(() => expect(calls('setMemberRole')[0]!.args).toEqual(['m2', 'admin']));
    confirm.mockReturnValueOnce(false);
    fireEvent.click(button('Remove'));
    expect(calls('rpc:waves_remove_member')).toHaveLength(0);
    fireEvent.click(button('Remove'));
    await waitFor(() => expect(calls('rpc:waves_remove_member')).toHaveLength(1));
    expect(await screen.findByText('Cy removed')).toBeTruthy();
    confirm.mockReturnValueOnce(false);
    fireEvent.click(button('Leave group'));
    expect(calls('leaveGroup')).toHaveLength(0);
    fireEvent.click(button('Leave group'));
    await waitFor(() => expect(calls('leaveGroup')[0]!.args).toEqual(['m1']));
    await waitFor(() => expect(api.router.replace).toHaveBeenCalledWith('/groups'));
  });

  it('adds somebody by name and shows a failed write', async () => {
    seed();
    let fail = false;
    api.handlers.addGhostMember = () => {
      if (fail) throw new Error('nope');
      return {};
    };
    await open();
    await screen.findByText('Bo');
    const name = screen.getByPlaceholderText('Name') as HTMLInputElement;
    const add = button('Add') as HTMLButtonElement;
    expect(add.disabled).toBe(true);
    fireEvent.change(name, { target: { value: 'Fay' } });
    fireEvent.change(screen.getByPlaceholderText('Email (optional)'), {
      target: { value: 'fay@example.com' },
    });
    fireEvent.change(screen.getByPlaceholderText('Phone with country code (optional)'), {
      target: { value: '+911234567890' },
    });
    fireEvent.click(add);
    await waitFor(() => expect(calls('addGhostMember')).toHaveLength(1));
    expect(calls('addGhostMember')[0]!.args[0]).toMatchObject({
      groupId: 'g1',
      name: 'Fay',
      email: 'fay@example.com',
      phone: '+911234567890',
    });
    await waitFor(() => expect(name.value).toBe(''));
    fail = true;
    fireEvent.change(name, { target: { value: 'Gus' } });
    fireEvent.click(add);
    expect(await screen.findByText(/couldn.t|could not|try again/i)).toBeTruthy();
    expect(name.value).toBe('Gus');
  });

  it('says it could not load', async () => {
    seedGroup();
    api.handlers.allMembers = () => {
      throw new Error('down');
    };
    await open();
    expect(await screen.findByText(/couldn.t|could not/i)).toBeTruthy();
  });
});
