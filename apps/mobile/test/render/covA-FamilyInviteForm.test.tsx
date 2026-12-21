// @vitest-environment happy-dom
import { Share } from 'react-native';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { FamilyInviteForm } from '@/components/FamilyInviteForm';
import { cleanup, find, flush, mount, press, type } from './covA-dom';

const s = vi.hoisted(() => ({
  group: { name: 'Weekend family', type: 'home', join_token: '' } as Record<string, unknown>,
  invite: vi.fn(),
  pending: { data: [] as { id: string; phone: string }[], isLoading: false },
  cancel: vi.fn(),
  picked: null as null | ((p: { name: string; phone: string | null }[]) => void),
  push: vi.fn(),
  token: vi.fn(async () => 'tok123'),
}));

vi.mock('@/lib/auth', () => ({ useAuth: () => ({ profile: { country_code: 'IN' } }) }));
vi.mock('@/data/hooks', () => ({
  useGroup: () => ({ group: { data: s.group } }),
  useInviteFamilyByPhone: () => ({ mutateAsync: s.invite }),
  useGroupFamilyInvites: () => s.pending,
  useCancelFamilyInvite: () => ({ isPending: false, mutate: s.cancel }),
}));
vi.mock('@/data/api', () => ({
  ensureGroupJoinToken: s.token,
  groupJoinLink: (t: string) => `https://waves.app/j/${t}`,
  disabledCountries: async () => [],
}));
vi.mock('@/lib/contactPickerBridge', () => ({
  requestContacts: (r: { onPicked: typeof s.picked }) => {
    s.picked = r.onPicked;
  },
}));
vi.mock('@/lib/navigation', () => ({ router: { push: s.push } }));

let share: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  share = vi.spyOn(Share, 'share').mockResolvedValue({ action: 'sharedAction' } as never);
});
afterEach(async () => {
  await cleanup();
  share.mockRestore();
  s.group = { name: 'Weekend family', type: 'home', join_token: '' };
  s.invite.mockReset();
  s.pending = { data: [], isLoading: false };
  s.cancel.mockReset();
  s.picked = null;
  s.push.mockReset();
  s.token.mockClear();
});

async function send(phone = '98765 43210') {
  await type('Their phone number', phone);
  await press('Send invite');
  await flush(5);
}

describe('FamilyInviteForm', () => {
  it('invites a number not on Waves and opens the share sheet with the link', async () => {
    s.invite.mockResolvedValue({ ok: true, on_waves: false });
    const m = await mount(<FamilyInviteForm groupId="g1" />);
    expect(m.text()).toContain('Add a member');
    await send();
    expect(s.invite).toHaveBeenCalledWith('+919876543210');
    expect(m.text()).toContain('Invite saved for');
    expect(s.token).toHaveBeenCalledWith('g1');
    expect(share).toHaveBeenCalledWith({
      message: expect.stringContaining('https://waves.app/j/tok123'),
    });
    // The share door stays for a second try.
    share.mockClear();
    await press('Send the link');
    await flush(5);
    expect(share).toHaveBeenCalled();
  });

  it('says when the number is on Waves, already invited, or already a member', async () => {
    s.group = { ...s.group, join_token: 'have' };
    s.invite.mockResolvedValueOnce({ ok: true, on_waves: true });
    const m = await mount(<FamilyInviteForm groupId="g1" />);
    await send();
    expect(m.text()).toContain('is on Waves');
    await cleanup();
    s.invite.mockResolvedValueOnce({ ok: true, on_waves: true, already_invited: true });
    const b = await mount(<FamilyInviteForm groupId="g1" />);
    await send();
    expect(b.text()).toContain('is already invited');
    await cleanup();
    s.invite.mockResolvedValueOnce({ ok: true, already_member: true });
    const c = await mount(<FamilyInviteForm groupId="g1" />);
    await send();
    expect(c.text()).toContain('already in this group');
  });

  it.each([
    ['SELF', 'That is your own number.'],
    ['TOO_MANY_PENDING', 'Too many invites'],
    ['NOT_FAMILY', 'Only Family groups'],
    ['PHONE_NEEDS_COUNTRY_CODE', 'country code'],
    ['WHATEVER', 'Could not send the invite'],
  ])('words the refusal %s', async (reason, words) => {
    s.invite.mockResolvedValue({ ok: false, reason });
    const m = await mount(<FamilyInviteForm groupId="g1" />);
    await send();
    expect(m.text()).toContain(words);
  });

  it('shows a friendly error when the invite throws, and when sharing fails', async () => {
    s.invite.mockRejectedValueOnce(new Error('network down'));
    const m = await mount(<FamilyInviteForm groupId="g1" />);
    await send();
    expect(m.text()).toContain('Could not send the invite');
    await cleanup();
    s.invite.mockResolvedValueOnce({ ok: true, on_waves: false });
    share.mockRejectedValueOnce(new Error('no share'));
    const b = await mount(<FamilyInviteForm groupId="g1" />);
    await send();
    expect(b.text()).toContain('Could not send the invite');
  });

  it('ignores an unreadable number', async () => {
    await mount(<FamilyInviteForm groupId="g1" />);
    await send('12');
    expect(s.invite).not.toHaveBeenCalled();
  });

  it('invites picked contacts one by one, naming any without a number', async () => {
    s.invite.mockResolvedValue({ ok: true, on_waves: true });
    const m = await mount(<FamilyInviteForm groupId="g1" />);
    await press('Pick from contacts');
    expect(s.push).toHaveBeenCalledWith('/contact-picker');
    s.picked!([
      { name: 'Asha', phone: '+91 98765 11111' },
      { name: 'Ravi', phone: null },
    ]);
    await flush(10);
    expect(s.invite).toHaveBeenCalledWith('+919876511111');
    expect(m.text()).toContain('Ravi has no phone number');
  });

  it('adds a child through the callback or the members screen, and cancels', async () => {
    const onAddChild = vi.fn();
    const onCancel = vi.fn();
    await mount(<FamilyInviteForm groupId="g1" onAddChild={onAddChild} onCancel={onCancel} />);
    await press('Add a child (no phone)');
    expect(onAddChild).toHaveBeenCalled();
    await press('Cancel');
    expect(onCancel).toHaveBeenCalled();
    await cleanup();
    await mount(<FamilyInviteForm groupId="g1" />);
    await press('Add a child (no phone)');
    expect(s.push).toHaveBeenCalledWith('/group/g1/members?addKid=1');
  });

  it('lists pending invites: re-share one, cancel one, and report a failed cancel', async () => {
    s.pending = { data: [{ id: 'i1', phone: '+919876543210' }], isLoading: true };
    s.cancel.mockImplementation((_id: string, o: { onError: (e: unknown) => void }) =>
      o.onError(new Error('nope')),
    );
    const m = await mount(<FamilyInviteForm groupId="g1" />);
    expect(m.text()).toContain('Invited, waiting to join');
    await press(/^Send the link \+91/);
    await flush(5);
    expect(share).toHaveBeenCalled();
    await press(/^Cancel the invite to/);
    expect(s.cancel).toHaveBeenCalledWith('i1', expect.any(Object));
    expect(m.text()).toContain('Could not save');
    expect(find(/Add a child/)).not.toBeNull();
  });
});
