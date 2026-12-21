// @vitest-environment happy-dom
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import { api, installDom, mount } from '../harness';
import { seedGroup } from '../fixtures';

beforeAll(installDom);

async function open() {
  const Page = (await import('../../../src/app/g/[groupId]/invite/page')).default;
  return mount(<Page />);
}

const calls = (name: string) => api.calls.filter((c) => c.path === name);
const nav = navigator as unknown as Record<string, unknown>;

function setNavigator(key: string, value: unknown) {
  Object.defineProperty(navigator, key, { value, configurable: true, writable: true });
}

afterEach(() => {
  setNavigator('share', undefined);
});

describe('invite page', () => {
  it('shows the link, copies it, and resets it after asking', async () => {
    seedGroup();
    api.handlers.ensureGroupJoinToken = () => 'tok1';
    api.handlers.resetGroupJoinToken = () => 'tok2';
    const writeText = vi.fn(async () => undefined);
    setNavigator('clipboard', { writeText });
    const confirm = vi.fn(() => true);
    window.confirm = confirm;
    await open();
    const link = `${window.location.origin}/join#tok1`;
    expect(await screen.findByText(link)).toBeTruthy();
    expect(screen.getByText('3 people already here')).toBeTruthy();
    const wa = screen.getByText(/WhatsApp/).closest('a')!;
    expect(decodeURIComponent(wa.getAttribute('href')!)).toContain(link);

    fireEvent.click(screen.getByRole('button', { name: 'Copy link' }));
    expect(await screen.findByRole('button', { name: 'Copied' })).toBeTruthy();
    expect(writeText).toHaveBeenCalledWith(link);

    // No share sheet on this browser: Share falls back to copying.
    fireEvent.click(screen.getByRole('button', { name: 'Share invite' }));
    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(2));

    confirm.mockReturnValueOnce(false);
    fireEvent.click(screen.getByRole('button', { name: 'Reset link' }));
    expect(calls('resetGroupJoinToken')).toHaveLength(0);
    fireEvent.click(screen.getByRole('button', { name: 'Reset link' }));
    expect(await screen.findByText(`${window.location.origin}/join#tok2`)).toBeTruthy();
  });

  it('uses the share sheet where there is one, and survives a dismissed one', async () => {
    seedGroup();
    api.handlers.ensureGroupJoinToken = () => 'tok1';
    const share = vi.fn(async (..._args: unknown[]) => undefined);
    setNavigator('share', share);
    setNavigator('clipboard', {
      writeText: async () => {
        throw new Error('denied');
      },
    });
    await open();
    fireEvent.click(await screen.findByRole('button', { name: 'Share invite' }));
    await waitFor(() => expect(share).toHaveBeenCalledTimes(1));
    expect(share.mock.calls[0]![0]).toMatchObject({ title: 'Goa trip' });
    share.mockRejectedValueOnce(new Error('AbortError'));
    fireEvent.click(screen.getByRole('button', { name: 'Share invite' }));
    await waitFor(() => expect(share).toHaveBeenCalledTimes(2));
    // A refused clipboard is not a red line.
    fireEvent.click(screen.getByRole('button', { name: 'Copy link' }));
    expect(screen.queryByRole('button', { name: 'Copied' })).toBeNull();
    expect(nav.share).toBe(share);
  });

  it('shows a load error and a failed reset', async () => {
    seedGroup();
    api.handlers.ensureGroupJoinToken = () => {
      throw new Error('down');
    };
    api.handlers.resetGroupJoinToken = () => {
      throw new Error('down');
    };
    window.confirm = () => true;
    await open();
    expect(await screen.findByText(/couldn.t|could not/i)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Reset link' }));
    await waitFor(() => expect(calls('resetGroupJoinToken')).toHaveLength(1));
    expect(await screen.findByText(/couldn.t|could not|try again/i)).toBeTruthy();
  });
});
