// @vitest-environment happy-dom
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { WavesApiError } from '@waves/api-client';
import { beforeAll, describe, expect, it, vi } from 'vitest';

import { api, installDom, mount } from '../harness';
import { GROUP, MEMBERS, seedGroup } from '../fixtures';

const putImage = vi.fn(async (..._args: unknown[]) => undefined);
class StorageCapError extends Error {}

beforeAll(async () => {
  await installDom();
  vi.doMock('@/lib/upload', () => ({ putImage, StorageCapError }));
});

async function open() {
  const Page = (await import('../../../src/app/g/[groupId]/settings/page')).default;
  return mount(<Page />);
}

const calls = (name: string) => api.calls.filter((c) => c.path === name);
const button = (re: RegExp) =>
  screen.getAllByRole('button').find((b) => re.test(b.textContent ?? '')) as HTMLButtonElement;

function seed(over: Record<string, unknown> = {}) {
  seedGroup();
  const row = { ...GROUP, updated_seq: 4, archived_at: null, ...over };
  api.handlers.groupRow = () => row;
  api.handlers.expenses = () => [];
  api.handlers.settlements = () => [];
}

function pickPhoto(file: File) {
  const input = screen.getByLabelText('Choose a photo') as HTMLInputElement;
  Object.defineProperty(input, 'files', { value: [file], configurable: true });
  fireEvent.change(input);
}

describe('group settings', () => {
  it('shows the not-yours panel when no row comes back', async () => {
    seedGroup();
    api.handlers.groupRow = () => null;
    await open();
    expect(await screen.findByText(/Groups/)).toBeTruthy();
    expect(screen.queryByText('Group settings')).toBeNull();
  });

  it('sends a company to its own settings', async () => {
    seed({ type: 'company' });
    await open();
    await waitFor(() => expect(api.router.replace).toHaveBeenCalledWith('/c/g1/settings'));
  });

  it('shows a load error', async () => {
    seedGroup();
    api.handlers.groupRow = () => {
      throw new Error('down');
    };
    await open();
    expect(await screen.findByText(/couldn.t|could not/i)).toBeTruthy();
  });

  it('saves the edited form against the loaded revision', async () => {
    seed();
    await open();
    const name = (await screen.findByText('Name'))
      .closest('label')!
      .querySelector('input') as HTMLInputElement;
    await waitFor(() => expect(name.value).toBe('Goa trip'));
    fireEvent.change(name, { target: { value: 'Goa 2026' } });
    fireEvent.change(screen.getByLabelText('Or type your own'), { target: { value: '🎉x' } });
    fireEvent.click(button(/^Save$/));
    await waitFor(() => expect(calls('updateGroup').length).toBe(1));
    const [id, patch, opts] = calls('updateGroup')[0]!.args as [
      string,
      Record<string, unknown>,
      Record<string, unknown>,
    ];
    expect(id).toBe('g1');
    expect(patch.name).toBe('Goa 2026');
    expect(patch.cover_emoji).toBe('🎉');
    expect(opts.ifUpdatedSeq).toBe(4);
    expect(await screen.findByText('Saved')).toBeTruthy();
  });

  it('explains a currency lock, a stale revision and a family refusal', async () => {
    seed();
    let mode = 'lock';
    api.handlers.updateGroup = () => {
      if (mode === 'lock') throw new Error('CURRENCY_LOCKED');
      if (mode === 'stale') throw new WavesApiError('stale', 'stale_revision');
      if (mode === 'family') throw new Error('FAMILY_NEEDS_ACCOUNT');
      if (mode === 'phone') throw new Error('FAMILY_NEEDS_PHONE');
      throw new Error('other');
    };
    await open();
    await screen.findByText('Group settings');
    fireEvent.click(button(/^Save$/));
    expect(await screen.findAllByText(/can't be changed once/)).toBeTruthy();
    mode = 'stale';
    fireEvent.click(button(/^Save$/));
    expect(await screen.findByText(/Somebody else changed this group/)).toBeTruthy();
    mode = 'family';
    fireEvent.click(button(/^Save$/));
    await waitFor(() => expect(document.body.textContent).toMatch(/Cy/));
    mode = 'phone';
    api.handlers.members = () => MEMBERS.filter((m) => m.profile_id);
    fireEvent.click(button(/^Save$/));
    await waitFor(() => expect(calls('members').length).toBeGreaterThan(2));
    mode = 'family';
    fireEvent.click(button(/^Save$/));
    await waitFor(() => expect(calls('updateGroup').length).toBe(5));
    mode = 'other';
    fireEvent.click(button(/^Save$/));
    await waitFor(() => expect(calls('updateGroup').length).toBe(6));
  });

  it('flags trip dates in the wrong order and saves a budget', async () => {
    seed();
    await open();
    await screen.findByText('Group settings');
    const dates = document.querySelectorAll('input[type=date]');
    expect(dates.length).toBe(2);
    fireEvent.change(dates[0]!, { target: { value: '2026-03-10' } });
    fireEvent.change(dates[1]!, { target: { value: '2026-03-01' } });
    expect(
      (await screen.findAllByText('The end date is before the start date.')).length,
    ).toBeGreaterThan(0);
    expect(button(/^Save$/).disabled).toBe(true);
    fireEvent.change(dates[1]!, { target: { value: '' } });
    fireEvent.change(dates[0]!, { target: { value: '' } });
    await waitFor(() => expect(button(/^Save$/).disabled).toBe(false));
    fireEvent.click(button(/^Save$/));
    await waitFor(() => expect(calls('updateGroup').length).toBe(1));
    expect((calls('updateGroup')[0]!.args[1] as Record<string, unknown>).start_date).toBeNull();
    fireEvent.click(button(/Starting budget/));
    await waitFor(() => expect(calls('setGroupBudget').length).toBe(1));
  });

  it('toggles mute and convert, archives and deletes', async () => {
    seed();
    const confirm = vi.fn(() => true);
    window.confirm = confirm;
    await open();
    await screen.findByText('Group settings');
    const mute = screen.getByText('Mute notifications for this group').closest('label')!;
    fireEvent.click(mute.querySelector('input')!);
    await waitFor(() => expect(calls('setGroupMuted').length).toBe(1));
    const convert = screen.getByText('Settle in the group currency').closest('label')!;
    fireEvent.click(convert.querySelector('input')!);
    await waitFor(() => expect(calls('setGroupConvert').length).toBe(1));
    fireEvent.click(button(/^Archive group$/));
    await waitFor(() =>
      expect(
        calls('updateGroup').some((c) => 'archived_at' in (c.args[1] as Record<string, unknown>)),
      ).toBe(true),
    );
    confirm.mockReturnValueOnce(false);
    fireEvent.click(button(/^Delete for everybody$/));
    expect(calls('deleteGroup').length).toBe(0);
    confirm.mockReturnValueOnce(true);
    fireEvent.click(button(/^Delete for everybody$/));
    await waitFor(() => expect(api.router.replace).toHaveBeenCalledWith('/groups'));
  });

  it('brings an archived group back and says only admins delete', async () => {
    seed({ archived_at: '2026-01-01T00:00:00Z' });
    api.handlers.members = () => MEMBERS.map((m) => ({ ...m, role: 'member' }));
    await open();
    expect(await screen.findByText('Bring it back')).toBeTruthy();
    expect(screen.getByText(/Only an admin of this group/)).toBeTruthy();
  });

  it('uploads, refuses and removes a cover photo', async () => {
    seed({ photo_path: 'g1/cover.jpg' });
    api.handlers.imageUrl = () => 'http://img/cover.jpg';
    let allowed = false;
    api.handlers.canUploadGroupPhoto = () => allowed;
    await open();
    await screen.findByText('Group settings');
    pickPhoto(new File([new Uint8Array(11 * 1024 * 1024)], 'big.jpg', { type: 'image/jpeg' }));
    expect(await screen.findByText(/too large/)).toBeTruthy();
    pickPhoto(new File(['x'], 'a.png', { type: 'image/png' }));
    expect(await screen.findByText(/Pro feature/)).toBeTruthy();
    allowed = true;
    pickPhoto(new File(['x'], 'a.png', { type: 'image/png' }));
    await waitFor(() => expect(putImage).toHaveBeenCalled());
    expect((putImage.mock.calls[0]![0] as { path: string }).path).toBe('g1/cover.png');
    await waitFor(() =>
      expect(
        calls('updateGroup').some(
          (c) => (c.args[1] as Record<string, unknown>).photo_path === 'g1/cover.png',
        ),
      ).toBe(true),
    );
    putImage.mockRejectedValueOnce(new StorageCapError('cap'));
    pickPhoto(new File(['x'], 'a.webp', { type: 'image/webp' }));
    await waitFor(() => expect(putImage).toHaveBeenCalledTimes(2));
    fireEvent.click(await screen.findByText('Remove photo'));
    await waitFor(() =>
      expect(
        calls('updateGroup').some(
          (c) => (c.args[1] as Record<string, unknown>).photo_path === null,
        ),
      ).toBe(true),
    );
  });
});
