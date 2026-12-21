// @vitest-environment happy-dom
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { installDom, mount } from '../harness';

const auth = {
  session: {
    user: { id: 'u1', email: 'a@x.com', user_metadata: {} },
    access_token: 't',
  } as unknown,
  profileId: 'p1' as string | null,
  isGuest: false,
  loading: false,
  signInWithGoogle: vi.fn(async () => {}),
};

beforeAll(async () => {
  await installDom();
  vi.doMock('@/lib/auth', () => ({
    useAuth: () => ({
      ...auth,
      signInWithGoogleCredential: async () => {},
      signInWithApple: async () => {},
      signInWithEmail: async () => {},
      verifyEmailCode: async () => {},
      withPassword: async () => ({ confirmEmail: false }),
      signOut: async () => {},
    }),
    useAccount: () => ({ userName: 'Ana', avatarUrl: null }),
    AuthProvider: ({ children }: { children: ReactNode }) => children,
  }));
});
beforeEach(() => {
  auth.profileId = 'p1';
  auth.isGuest = false;
  auth.loading = false;
  auth.signInWithGoogle.mockClear();
});

async function open() {
  const { AppFrame } = await import('../../../src/components/AppFrame');
  const { Section } = await import('../../../src/components/Shell');
  const body = vi.fn(({ profileId }: { profileId: string }) => <p>Body for {profileId}</p>);
  mount(<AppFrame current={Section.Overview}>{body}</AppFrame>);
  return body;
}

describe('AppFrame', () => {
  it('shows the shell skeleton while the session resolves', async () => {
    auth.loading = true;
    const body = await open();
    expect(screen.getByRole('status').getAttribute('aria-busy')).toBe('true');
    expect(body).not.toHaveBeenCalled();
  });

  it('shows the sign-in door without a profile', async () => {
    auth.profileId = null;
    const body = await open();
    expect(body).not.toHaveBeenCalled();
    expect(document.querySelector('main, form, .door, .guest')).toBeTruthy();
  });

  it('renders the page with the guest banner for a guest', async () => {
    auth.isGuest = true;
    await open();
    expect(screen.getByText('Body for p1')).toBeTruthy();
    fireEvent.click(document.querySelector('.guest-banner button')!);
    expect(auth.signInWithGoogle).toHaveBeenCalledTimes(1);
  });

  it('shows a flash, holds it while hovered, and runs undo', async () => {
    const { showFlash, currentFlash } = await import('../../../src/lib/flash');
    await open();
    const run = vi.fn();
    act(() => showFlash({ message: 'Expense deleted', undo: { label: 'Undo', run } }));
    const toast = await screen.findByText('Expense deleted');
    const box = toast.closest('.toast')!;
    fireEvent.mouseEnter(box);
    fireEvent.mouseLeave(box);
    fireEvent.focus(box);
    fireEvent.blur(box);
    fireEvent.click(screen.getByText('Undo'));
    expect(run).toHaveBeenCalledTimes(1);
    expect(box.hasAttribute('data-leaving')).toBe(true);
    // A second press while it leaves does nothing.
    fireEvent.click(screen.getByText('Undo'));
    expect(run).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(screen.queryByText('Expense deleted')).toBeNull());
    expect(currentFlash()).toBeNull();
  });

  it('drops a flash on its own after its time', async () => {
    const { showFlash } = await import('../../../src/lib/flash');
    await open();
    vi.useFakeTimers();
    try {
      act(() => showFlash({ message: 'Saved' }));
      expect(screen.getByText('Saved')).toBeTruthy();
      act(() => vi.advanceTimersByTime(8200));
      expect(screen.queryByText('Saved')).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('ImageViewer', () => {
  it('focuses close, traps tab, closes on Escape, backdrop and button, and restores scroll', async () => {
    const { ImageViewer } = await import('../../../src/components/ImageViewer');
    const opener = document.createElement('button');
    document.body.appendChild(opener);
    opener.focus();
    const onClose = vi.fn();
    const view = mount(<ImageViewer url="http://x/bill.jpg" alt="Bill" onClose={onClose} />);
    const close = screen.getByRole('button', { name: 'Close' });
    const original = screen.getByText('Open original').closest('a')!;
    expect(document.activeElement).toBe(close);
    expect(document.body.style.overflow).toBe('hidden');
    expect(original.getAttribute('href')).toBe('http://x/bill.jpg');

    fireEvent.keyDown(document, { key: 'Tab' });
    expect(document.activeElement).toBe(original);
    fireEvent.keyDown(document, { key: 'Tab', shiftKey: true });
    expect(document.activeElement).toBe(close);
    fireEvent.keyDown(document, { key: 'a' });

    fireEvent.keyDown(document, { key: 'Escape' });
    fireEvent.click(screen.getByRole('img', { name: 'Bill' }));
    fireEvent.click(screen.getByRole('dialog'));
    fireEvent.click(close);
    expect(onClose).toHaveBeenCalledTimes(3);

    view.rerender(
      <ImageViewer url="http://x/bill.jpg" alt="Bill" onClose={() => onClose('new')} />,
    );
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).toHaveBeenLastCalledWith('new');
    view.unmount();
    expect(document.body.style.overflow).toBe('');
    expect(document.activeElement).toBe(opener);
  });
});
