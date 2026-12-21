// @vitest-environment happy-dom
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { api, installDom, mount } from '../harness';

beforeAll(installDom);
const writeText = vi.fn(async (_text: string) => {});
beforeEach(() => {
  writeText.mockClear();
  Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
});

async function open() {
  const { FamilyInvitePanel } = await import('../../../src/components/FamilyInvitePanel');
  api.handlers.myProfile ??= () => ({ country_code: 'IN' });
  return mount(<FamilyInvitePanel groupId="g1" groupName="Home" />);
}
const phone = () => screen.getByPlaceholderText('Their phone number');
const sendBtn = () => screen.getByRole('button', { name: 'Invite by phone number' });

describe('FamilyInvitePanel', () => {
  it('shares the group link for a number not on Waves, and copies link and message', async () => {
    let waiting: { id: string; phone: string }[] = [];
    api.handlers.groupFamilyInvites = () => waiting;
    api.handlers.inviteFamilyByPhone = (_g, p) => {
      waiting = [{ id: 'i1', phone: p as string }];
      return { ok: true, on_waves: false };
    };
    api.handlers.ensureGroupJoinToken = () => 'tok';
    await open();
    fireEvent.change(phone(), { target: { value: '98765 43210' } });
    fireEvent.keyDown(phone(), { key: 'Enter' });
    expect(await screen.findByText(/Invite saved for \+919876543210/)).toBeTruthy();
    const link = screen.getByDisplayValue(/\/join#tok$/) as HTMLInputElement;
    fireEvent.focus(link);
    fireEvent.click(screen.getByText('Copy link'));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(link.value));
    expect(await screen.findByText('Copied')).toBeTruthy();
    fireEvent.click(screen.getByText('Copy message'));
    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(2));
    expect(writeText.mock.calls[1]![0]).toContain('Join Home on Waves');
    expect((phone() as HTMLInputElement).value).toBe('');
    expect(await screen.findByText('Invited, waiting to join')).toBeTruthy();

    // Cancelling the number being shared hides its link.
    api.handlers.cancelFamilyInvite = () => {
      waiting = [];
      return {};
    };
    fireEvent.click(screen.getByRole('button', { name: 'Cancel the invite to +919876543210' }));
    await waitFor(() => expect(screen.queryByText('Invited, waiting to join')).toBeNull());
    expect(screen.queryByText('Copy link')).toBeNull();
  });

  it('words each server answer', async () => {
    const answers: unknown[] = [
      { ok: true, on_waves: true },
      { ok: true, on_waves: true, already_invited: true },
      { ok: false, reason: 'SELF' },
      { ok: false, reason: 'TOO_MANY_PENDING' },
      { ok: false, reason: 'NOT_FAMILY' },
      { ok: false, reason: 'WHATEVER' },
    ];
    api.handlers.inviteFamilyByPhone = () => answers.shift();
    await open();
    const expectations = [
      /is on Waves/,
      /is already invited/,
      /That is your own number/,
      /Too many invites/,
      /Only Family groups/,
      /Could not send the invite/,
    ];
    for (const text of expectations) {
      fireEvent.change(phone(), { target: { value: '+919876543210' } });
      fireEvent.click(sendBtn());
      await waitFor(() => expect(document.body.textContent).toMatch(text));
    }
  });

  it('asks for a country code when the country is unknown, and reports a thrown invite', async () => {
    api.handlers.myProfile = () => ({ country_code: null });
    api.handlers.inviteFamilyByPhone = () => {
      throw new Error('x');
    };
    await open();
    fireEvent.change(phone(), { target: { value: '98765 43210' } });
    fireEvent.click(sendBtn());
    expect((await screen.findByRole('alert')).textContent).toBe(
      'Add the country code to the number, like +91.',
    );
    expect(api.calls.some((c) => c.path === 'inviteFamilyByPhone')).toBe(false);
    fireEvent.change(phone(), { target: { value: '+919876543210' } });
    fireEvent.click(sendBtn());
    await waitFor(() => expect(api.calls.some((c) => c.path === 'inviteFamilyByPhone')).toBe(true));
    expect(screen.getByRole('alert')).toBeTruthy();
  });

  it('shows the link for a waiting number, and reports a failed cancel', async () => {
    api.handlers.groupFamilyInvites = () => [{ id: 'i1', phone: '+911111111111' }];
    api.handlers.ensureGroupJoinToken = () => 'tok2';
    api.handlers.cancelFamilyInvite = () => {
      throw new Error('x');
    };
    writeText.mockRejectedValueOnce(new Error('denied'));
    await open();
    fireEvent.click(await screen.findByText('Group link'));
    expect(await screen.findByDisplayValue(/join#tok2/)).toBeTruthy();
    fireEvent.click(screen.getByText('Copy link'));
    await waitFor(() => expect(writeText).toHaveBeenCalled());
    expect(screen.queryByText('Copied')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel the invite to +911111111111' }));
    expect(await screen.findByRole('alert')).toBeTruthy();
  });
});
