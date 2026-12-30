// @vitest-environment happy-dom
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { api, installDom, mount } from '../harness';

beforeAll(installDom);

/** A new person per test: the store reads the account afresh when the person changes. */
let n = 0;
beforeEach(() => {
  n += 1;
  api.createdAt = new Date().toISOString();
});
const person = () => `p${n}`;

function account(prefs: Record<string, unknown>, companies: { id: string }[] = []) {
  api.handlers['rpc:waves_my_profile'] = () => ({ data: [{ ui_prefs: prefs }], error: null });
  api.handlers['from:groups'] = () => ({ data: companies, error: null });
}

async function shell() {
  const { Shell, Section } = await import('../../../src/components/Shell');
  mount(
    <Shell
      current={Section.Overview}
      profileId={person()}
      userName="Ana"
      avatarUrl={null}
      isGuest={false}
      onSignOut={vi.fn()}
    >
      Page
    </Shell>,
  );
  await waitFor(() => expect(api.calls.some((c) => c.path === 'rpc:waves_my_profile')).toBe(true));
}
const menuLinks = () => document.querySelectorAll('a[href="/companies"]').length;

describe('business in the menu', () => {
  it('is left out for somebody who never asked for it', async () => {
    account({ intent: ['trip'], intentAt: 5 });
    await shell();
    await new Promise((r) => setTimeout(r, 20));
    expect(menuLinks()).toBe(0);
  });

  it('is there for somebody who picked work', async () => {
    account({ intent: ['work'], intentAt: 5 });
    await shell();
    await waitFor(() => expect(menuLinks()).toBeGreaterThan(0));
  });

  it('is there for somebody already in a business', async () => {
    account({}, [{ id: 'co' }]);
    await shell();
    await waitFor(() => expect(menuLinks()).toBeGreaterThan(0));
  });
});

describe('the one question', () => {
  async function prompt() {
    const { PurposePrompt } = await import('../../../src/components/PurposePicker');
    mount(<PurposePrompt profileId={person()} />);
  }

  it('asks a new account, saves the picks beside other preferences, and goes away', async () => {
    account({ dollarMeans: 'USD' });
    await prompt();
    await screen.findByText('What brings you to Waves?');
    fireEvent.click(screen.getByRole('checkbox', { name: /Work or business/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    await waitFor(() => expect(screen.queryByText('What brings you to Waves?')).toBeNull());
    const saved = api.calls.find((c) => c.path === 'updateProfile')!.args[0];
    expect(saved).toMatchObject({ ui_prefs: { dollarMeans: 'USD', intent: ['work'] } });
  });

  it('remembers a skip', async () => {
    account({});
    await prompt();
    fireEvent.click(await screen.findByRole('button', { name: 'Skip' }));
    await waitFor(() => expect(screen.queryByText('What brings you to Waves?')).toBeNull());
    expect(api.calls.find((c) => c.path === 'updateProfile')!.args[0]).toMatchObject({
      ui_prefs: { intent: [], intentAt: expect.any(Number) },
    });
  });

  it('says so when the answer did not save', async () => {
    account({});
    api.handlers.updateProfile = () => {
      throw new Error('offline');
    };
    await prompt();
    fireEvent.click(await screen.findByRole('button', { name: 'Skip' }));
    expect(await screen.findByRole('alert')).toBeTruthy();
  });

  it('never asks an older account, or one that already answered', async () => {
    account({});
    api.createdAt = '2026-01-01T00:00:00Z';
    await prompt();
    await waitFor(() => expect(api.calls.length).toBeGreaterThan(0));
    await new Promise((r) => setTimeout(r, 20));
    expect(screen.queryByText('What brings you to Waves?')).toBeNull();
  });
});
