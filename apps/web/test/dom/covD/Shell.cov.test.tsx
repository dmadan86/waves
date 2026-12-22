// @vitest-environment happy-dom
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { beforeAll, describe, expect, it, vi } from 'vitest';

import { api, installDom, mount } from '../harness';
import { seedGroup } from '../fixtures';

beforeAll(installDom);

async function renderShell(over: Record<string, unknown> = {}) {
  const { Shell, Section } = await import('../../../src/components/Shell');
  const onSignOut = vi.fn();
  mount(
    <Shell
      current={Section.Activity}
      profileId="p1"
      userName="Ana"
      avatarUrl={null}
      isGuest={false}
      onSignOut={onSignOut}
      {...over}
    >
      <p>Page body</p>
    </Shell>,
  );
  return { onSignOut };
}

const key = (k: string, extra: KeyboardEventInit = {}) =>
  fireEvent.keyDown(window, { key: k, ...extra });

describe('Shell', () => {
  it('lists recent groups from the palette data in the rail', async () => {
    seedGroup();
    await renderShell();
    expect(screen.getByText('Page body')).toBeTruthy();
    await waitFor(() => expect(screen.getAllByLabelText('Goa trip').length).toBeGreaterThan(0));
    expect(screen.getAllByText('🏖️').length).toBeGreaterThan(0);
  });

  it('opens the account menu, shows the guest label, and signs out', async () => {
    const { onSignOut } = await renderShell({ isGuest: true, avatarUrl: 'http://x/a.png' });
    const acct = screen.getByRole('button', { name: 'Ana' });
    expect(acct.querySelector('img')?.getAttribute('src')).toBe('http://x/a.png');
    fireEvent.click(acct);
    expect(acct.getAttribute('aria-expanded')).toBe('true');
    const menu = screen.getAllByRole('menu')[0]!;
    expect(menu.textContent).toMatch(/guest/i);
    // Escape closes it.
    fireEvent.keyDown(document, { key: 'Escape' });
    await waitFor(() => expect(acct.getAttribute('aria-expanded')).toBe('false'));
    fireEvent.click(acct);
    // A click outside closes it.
    fireEvent.pointerDown(document.body);
    await waitFor(() => expect(acct.getAttribute('aria-expanded')).toBe('false'));
    fireEvent.click(acct);
    const out = screen.getAllByRole('menuitem').find((b) => /sign out/i.test(b.textContent ?? ''))!;
    fireEvent.click(out);
    expect(onSignOut).toHaveBeenCalledTimes(1);
  });

  it('opens the More tab menu and closes it on Escape and outside press', async () => {
    await renderShell();
    const more = screen
      .getAllByRole('button')
      .find(
        (b) => b.getAttribute('aria-haspopup') === 'menu' && /more/i.test(b.textContent ?? ''),
      )!;
    // Activity is one of the spare destinations, so More is the current tab.
    expect(more.getAttribute('aria-current')).toBe('page');
    fireEvent.click(more);
    expect(more.getAttribute('aria-expanded')).toBe('true');
    const items = screen.getAllByRole('menuitem').map((a) => a.getAttribute('href'));
    expect(items).toContain('/settings');
    expect(items).toContain('/settle');
    fireEvent.keyDown(document, { key: 'Escape' });
    await waitFor(() => expect(more.getAttribute('aria-expanded')).toBe('false'));
    fireEvent.click(more);
    fireEvent.pointerDown(document.body);
    await waitFor(() => expect(more.getAttribute('aria-expanded')).toBe('false'));
  });

  it('cycles the theme and collapses the rail', async () => {
    await renderShell();
    const theme = screen
      .getAllByRole('button')
      .find((b) => /theme/i.test(b.getAttribute('aria-label') ?? ''));
    if (theme) {
      const before = theme.getAttribute('aria-label');
      fireEvent.click(theme);
      await waitFor(() =>
        expect(
          screen
            .getAllByRole('button')
            .find((b) => /theme/i.test(b.getAttribute('aria-label') ?? ''))
            ?.getAttribute('aria-label'),
        ).not.toBe(before),
      );
    }
    const app = document.querySelector('.app')!;
    const was = app.getAttribute('data-rail');
    fireEvent.click(document.querySelector('.side-toggle')!);
    await waitFor(() => expect(app.getAttribute('data-rail')).not.toBe(was));
    fireEvent.click(document.querySelector('.side-toggle')!);
    await waitFor(() => expect(app.getAttribute('data-rail')).toBe(was));
  });

  it('routes the single-key shortcuts', async () => {
    await renderShell();
    key('a');
    expect(api.router.push).toHaveBeenLastCalledWith('/add');
    key('n');
    expect(api.router.push).toHaveBeenLastCalledWith('/new');
    for (const [k, to] of [
      ['h', '/'],
      ['g', '/groups'],
      ['f', '/friends'],
      ['a', '/activity'],
      ['s', '/settings'],
    ] as const) {
      key('g');
      key(k);
      expect(api.router.push).toHaveBeenLastCalledWith(to);
    }
    // A lone g followed by an unknown key does nothing.
    const n = api.router.push.mock.calls.length;
    key('g');
    key('z');
    key('a', { altKey: true });
    expect(api.router.push.mock.calls.length).toBe(n);
  });

  it('opens the help sheet with ?, and once it is closed Ctrl+K opens the palette', async () => {
    await renderShell();
    const dialogOf = (el: Element) => el.closest('dialog') as HTMLDialogElement;
    const help = dialogOf(screen.getByText('Keyboard shortcuts'));
    const palette = dialogOf(screen.getByRole('combobox', { hidden: true }));
    expect(help.open).toBe(false);
    key('?');
    await waitFor(() => expect(help.open).toBe(true));
    // useShortcuts ignores every key while a dialog is open, so close the help first.
    fireEvent.click(within(help).getByRole('button', { name: 'Close' }));
    await waitFor(() => expect(document.querySelector('dialog[open]')).toBeNull());
    expect(palette.open).toBe(false);
    key('k', { ctrlKey: true });
    await waitFor(() => expect(palette.open).toBe(true));
    expect(within(palette).getByRole('combobox')).toBeTruthy();
  });

  it('with shortcuts turned off, single keys do nothing but Ctrl+K still opens the palette', async () => {
    const { setShortcutsEnabled } = await import('../../../src/lib/shortcuts');
    setShortcutsEnabled(false);
    try {
      await renderShell();
      const n = api.router.push.mock.calls.length;
      key('a');
      key('n');
      key('?');
      expect(api.router.push.mock.calls.length).toBe(n);
      expect(document.querySelector('dialog[open]')).toBeNull();
      key('k', { ctrlKey: true });
      const palette = screen.getByRole('combobox', { hidden: true }).closest('dialog')!;
      await waitFor(() => expect(palette.open).toBe(true));
    } finally {
      setShortcutsEnabled(true);
    }
  });

  it('shows a rail tooltip for a hidden label and dismisses it', async () => {
    await renderShell();
    const link = document.querySelector('.side-nav [data-tip]') as HTMLElement;
    const label = link.querySelector('.side-text') as HTMLElement;
    label.style.display = 'none';
    fireEvent.mouseOver(link);
    const tip = await screen.findByRole('tooltip');
    expect(tip.textContent).toBe(link.dataset.tip);
    fireEvent.keyDown(document, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('tooltip')).toBeNull());
    fireEvent.mouseOver(link);
    await screen.findByRole('tooltip');
    fireEvent.mouseLeave(document.querySelector('.sidebar')!);
    await waitFor(() => expect(screen.queryByRole('tooltip')).toBeNull());
  });
});
