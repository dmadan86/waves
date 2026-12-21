// @vitest-environment happy-dom
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { api, installDom, mount } from '../harness';
import { GROUP, MEMBERS } from '../fixtures';

const who = { user: { id: 'u1', phone: '', phone_confirmed_at: null as string | null } };

beforeAll(async () => {
  await installDom();
  vi.doMock('@/lib/auth', () => ({
    useAuth: () => ({ session: who, profileId: 'p1', isGuest: false, loading: false }),
    useAccount: () => ({ userName: 'Ana', avatarUrl: null }),
  }));
});
beforeEach(() => {
  who.user.phone = '';
  who.user.phone_confirmed_at = null;
});

async function open() {
  const Page = (await import('../../../src/app/new/page')).default;
  return mount(<Page />);
}
const called = (p: string) => api.calls.filter((c) => c.path === p);
const button = (name: string) => screen.getByRole('button', { name }) as HTMLButtonElement;
const FAMILY = { ...GROUP, id: 'fam', name: 'Home folks', type: 'home', cover_emoji: '🏠' };

describe('new group', () => {
  it('copies a group, its people, and creates it with dates and a budget', async () => {
    api.handlers.myProfile = () => ({ country_code: 'IN', default_currency: ' EUR ' });
    api.handlers.myGroups = () => [GROUP, { ...GROUP, id: 'co', type: 'company', name: 'Biz' }];
    api.handlers.members = () => MEMBERS;
    api.handlers.createGroup = () => 'g9';
    await open();
    const clone = (await screen.findByRole('combobox', { name: /Copy from/ })) as HTMLSelectElement;
    const values = [...clone.options].map((o) => o.value);
    expect(values).toContain('g1');
    expect(values).not.toContain('co');
    fireEvent.change(clone, { target: { value: 'g1' } });
    await screen.findByRole('button', { name: /Remove Bo/ });
    expect((screen.getByPlaceholderText(/Goa trip/) as HTMLInputElement).value).toBe('Goa trip');
    // own emoji wins over the chips
    fireEvent.change(screen.getByLabelText('Or type your own'), { target: { value: '🚀x' } });
    fireEvent.click(screen.getByRole('button', { name: /Remove Bo/ }));
    const person = screen.getByPlaceholderText('Name');
    fireEvent.change(person, { target: { value: 'Dee' } });
    fireEvent.keyDown(person, { key: 'Enter' });
    fireEvent.change(person, { target: { value: '   ' } });
    fireEvent.click(button('Add'));
    const [start, end] = [...document.querySelectorAll('input[type="date"]')] as HTMLInputElement[];
    fireEvent.change(end!, { target: { value: '2026-02-01' } });
    fireEvent.click(button('Create group'));
    expect(
      await screen.findAllByText('Pick both a start and an end date, or leave both empty.'),
    ).not.toHaveLength(0);
    fireEvent.change(start!, { target: { value: '2026-03-01' } });
    fireEvent.click(button('Create group'));
    expect(await screen.findAllByText('The end date is before the start date.')).not.toHaveLength(
      0,
    );
    fireEvent.change(end!, { target: { value: '2026-03-05' } });
    fireEvent.change(screen.getByLabelText(/Starting budget/), { target: { value: '500' } });
    fireEvent.click(button('Create group'));
    await waitFor(() =>
      expect(api.router.push.mock.calls.length + api.router.replace.mock.calls.length).toBe(1),
    );
    expect(called('createGroup')[0]!.args[0]).toMatchObject({
      name: 'Goa trip',
      emoji: '🚀',
      type: 'trip',
    });
    expect(called('updateGroup')).toHaveLength(1);
    expect(called('setGroupBudget')[0]!.args[0]).toMatchObject({ groupId: 'g9' });
    const ghosts = called('addGhostMember').map((c) => (c.args[0] as { name: string }).name);
    expect(ghosts).toContain('Dee');
    expect(ghosts).not.toContain('Bo');
  });

  it('reports a failed create and keeps the form', async () => {
    api.handlers.createGroup = () => {
      throw new Error('down');
    };
    await open();
    fireEvent.click(await screen.findByRole('button', { name: 'Other' }));
    fireEvent.click(button('Create group'));
    await waitFor(() => expect(document.querySelector('p.error')).toBeTruthy());
    expect(button('Create group')).toBeTruthy();
  });

  it('retries only what failed after the group was made', async () => {
    let fail = true;
    api.handlers.createGroup = () => 'g9';
    api.handlers.addGhostMember = () => {
      if (fail) {
        fail = false;
        throw new Error('down');
      }
      return {};
    };
    await open();
    fireEvent.click(await screen.findByRole('button', { name: 'Other' }));
    const person = screen.getByPlaceholderText('Name');
    fireEvent.change(person, { target: { value: 'Dee' } });
    fireEvent.click(button('Add'));
    fireEvent.click(button('Create group'));
    await screen.findByText(/some details or people did not save/);
    expect(screen.getByText('Continue to the group').getAttribute('href')).toBe('/g/g9');
    fireEvent.click(button('Retry'));
    await waitFor(() =>
      expect(api.router.push.mock.calls.length + api.router.replace.mock.calls.length).toBe(1),
    );
    expect(called('createGroup')).toHaveLength(1);
    expect(called('addGhostMember')).toHaveLength(2);
  });

  it('asks for a verified phone before a family group', async () => {
    api.handlers.myGroups = () => [FAMILY];
    api.handlers.members = () => {
      throw new Error('x');
    };
    await open();
    fireEvent.change(await screen.findByRole('combobox', { name: /Copy from/ }), {
      target: { value: 'fam' },
    });
    await screen.findByText('Verify your phone number first');
    expect(button('Create group').disabled).toBe(true);
  });

  it('invites family by phone, skipping my own number, and says which did not go', async () => {
    who.user.phone = '+919800000000';
    who.user.phone_confirmed_at = '2026-01-01';
    api.handlers.myProfile = () => ({ country_code: 'IN' });
    api.handlers.myGroups = () => [FAMILY];
    api.handlers.createGroup = () => 'gf';
    api.handlers.inviteFamilyByPhone = (_id: unknown, phone: unknown) =>
      String(phone).endsWith('11') ? { ok: true, on_waves: false } : { ok: false, reason: 'x' };
    await open();
    fireEvent.change(await screen.findByRole('combobox', { name: /Copy from/ }), {
      target: { value: 'fam' },
    });
    const phone = await screen.findByLabelText('Their phone number');
    fireEvent.change(phone, { target: { value: '+91 98000 00000' } });
    fireEvent.click(button('Add'));
    await screen.findByText('That is your own number.');
    fireEvent.change(phone, { target: { value: '+91 98111 11111' } });
    fireEvent.keyDown(phone, { key: 'Enter' });
    fireEvent.change(phone, { target: { value: '+91 98222 22222' } });
    fireEvent.click(button('Add'));
    fireEvent.change(phone, { target: { value: '+91 98333 33333' } });
    fireEvent.click(button('Add'));
    const chip = await screen.findByRole('button', { name: /Remove \+?91.*33/ });
    fireEvent.click(chip);
    fireEvent.click(button('Create group'));
    await screen.findByText(/Invites sent: 1\. The group is made, but some invites did not go/);
    expect(called('inviteFamilyByPhone')).toHaveLength(2);
  });
});
