// @vitest-environment happy-dom
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeAll, describe, expect, it, vi } from 'vitest';

import { pageTitle } from '../../../src/lib/documentTitle';
import { seedGroup } from '../fixtures';
import { api, installDom, mount } from '../harness';

beforeAll(installDom);

async function shell(section: string, body: React.ReactNode) {
  const { Shell } = await import('../../../src/components/Shell');
  return mount(
    <Shell
      current={section as never}
      profileId="p1"
      userName="Ana"
      avatarUrl={null}
      isGuest={false}
      onSignOut={vi.fn()}
    >
      {body}
    </Shell>,
  );
}

describe('page title', () => {
  it('is the heading, then the section, and never "Waves · Waves"', () => {
    expect(pageTitle(' Goa \n trip ', 'Groups')).toBe('Goa trip · Waves');
    expect(pageTitle('', 'Groups')).toBe('Groups · Waves');
    expect(pageTitle(null, 'Waves')).toBe('Waves');
  });

  it('follows a heading that arrives after the page, and wins over a replaced title', async () => {
    await shell('groups', <p>Loading</p>);
    expect(document.title).toBe('Your groups · Waves');
    await act(async () => {
      const h1 = document.createElement('h1');
      h1.textContent = 'Goa trip';
      document.getElementById('main')!.append(h1);
    });
    await waitFor(() => expect(document.title).toBe('Goa trip · Waves'));
    document.title = 'Waves';
    await waitFor(() => expect(document.title).toBe('Goa trip · Waves'));
  });
});

describe('menus', () => {
  it('the account menu takes focus, and Escape gives it back to the button', async () => {
    await shell('groups', null);
    const button = screen.getByRole('button', { name: 'Ana' });
    fireEvent.click(button);
    const menu = screen.getByRole('menu', { name: 'Ana' });
    expect(menu.contains(document.activeElement)).toBe(true);
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    expect(screen.queryByRole('menu')).toBeNull();
    expect(document.activeElement).toBe(button);
  });

  it('arrows, Home and End walk the items and wrap', async () => {
    const { OverflowMenu } = await import('../../../src/components/OverflowMenu');
    mount(
      <OverflowMenu
        label="More"
        items={['One', 'Two', 'Three'].map((label) => ({ label, href: `/${label}` }))}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'More' }));
    const at = () => document.activeElement?.textContent;
    const press = (key: string) => fireEvent.keyDown(document.activeElement!, { key });
    expect(at()).toBe('One');
    press('ArrowUp');
    expect(at()).toBe('Three');
    press('ArrowDown');
    expect(at()).toBe('One');
    press('End');
    expect(at()).toBe('Three');
    press('Home');
    expect(at()).toBe('One');
  });
});

describe('dialogs', () => {
  it('the name prompt is a modal dialog that Escape skips', async () => {
    const { NamePrompt } = await import('../../../src/components/NamePrompt');
    sessionStorage.clear();
    api.handlers.myProfile = () => ({ display_name: null });
    const modal = vi.spyOn(HTMLDialogElement.prototype, 'showModal');
    mount(<NamePrompt />);
    const dialog = await screen.findByRole('dialog', { name: /call you/i });
    expect(modal).toHaveBeenCalled();
    fireEvent(dialog, new Event('cancel', { cancelable: true }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(sessionStorage.getItem('waves.nameSkipped.u1')).toBe('1');
  });

  it('a dialog removed while open is closed first, so focus can return', async () => {
    const { Dialog } = await import('../../../src/components/Dialog');
    const close = vi.spyOn(HTMLDialogElement.prototype, 'close');
    const view = mount(
      <Dialog open onClose={() => {}} title="Hi">
        x
      </Dialog>,
    );
    close.mockClear();
    view.unmount();
    expect(close).toHaveBeenCalledTimes(1);
  });
});

describe('add expense', () => {
  it('ties the amount error to its field and names each set of people', async () => {
    const { ExpenseForm } = await import('../../../src/components/ExpenseForm');
    seedGroup();
    mount(<ExpenseForm groupId="g1" myProfileId="p1" expenseId={null} />);
    const amount = await screen.findByLabelText('Amount in INR');
    expect(amount.getAttribute('aria-invalid')).toBeNull();
    fireEvent.change(amount, { target: { value: 'abc' } });
    expect(amount.getAttribute('aria-invalid')).toBe('true');
    const error = document.getElementById(amount.getAttribute('aria-describedby')!)!;
    expect(error.getAttribute('role')).toBe('alert');
    expect(error.textContent).not.toBe('');
    for (const name of [/who paid/i, /split between/i, /category|kind/i])
      expect(screen.getAllByRole('group', { name }).length).toBeGreaterThan(0);
  });
});

/** An error drawn without a role appears in silence for a screen reader. */
describe('error text', () => {
  const src = join(process.cwd(), 'src');
  // Not messages that appear: a list of skipped rows and two resting states.
  const allowed = ['app/c/[groupId]/import/page.tsx', 'app/c/[groupId]/storage/page.tsx'];
  it('every <p className="error"> has a role', () => {
    const bad = (readdirSync(src, { recursive: true }) as string[])
      .map((file) => file.replace(/\\/g, '/'))
      .filter((file) => file.endsWith('.tsx') && !allowed.includes(file))
      .flatMap((file) =>
        [...readFileSync(join(src, file), 'utf8').matchAll(/<p\b[^>]*className="error"[^>]*>/g)]
          .filter((m) => !/\brole=/.test(m[0]))
          .map(() => file),
      );
    expect(bad).toEqual([]);
  });
});
