// @vitest-environment happy-dom
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { api, installDom, mount } from '../harness';
import { PROFILE, seedGroup } from '../fixtures';

const apps = {
  list: vi.fn(),
  modes: vi.fn(),
  setViewOnly: vi.fn(),
  disconnect: vi.fn(),
};
const saveFile = vi.fn();

beforeAll(async () => {
  await installDom();
  vi.doMock('@/lib/connectedApps', async (importOriginal) => {
    const real = await importOriginal<typeof import('../../../src/lib/connectedApps')>();
    return {
      ...real,
      listConnectedApps: (...a: unknown[]) => apps.list(...a),
      listViewOnlyClients: (...a: unknown[]) => apps.modes(...a),
      setViewOnly: (...a: unknown[]) => apps.setViewOnly(...a),
      disconnectApp: (...a: unknown[]) => apps.disconnect(...a),
    };
  });
  vi.doMock('@/lib/download', async (importOriginal) => ({
    ...(await importOriginal<object>()),
    saveFile: (...a: unknown[]) => saveFile(...a),
  }));
});

const button = (re: RegExp) =>
  screen.getAllByRole('button').find((b) => re.test(b.textContent ?? '')) as HTMLButtonElement;

describe('connected apps', () => {
  // Fresh mocks per test: a call left over from an earlier test must not satisfy an assertion here.
  beforeEach(() => {
    for (const fn of Object.values(apps)) fn.mockReset();
  });
  async function open() {
    const Page = (await import('../../../src/app/settings/connected-apps/page')).default;
    return mount(<Page />);
  }
  const APP = {
    clientId: 'c1',
    name: 'Claude',
    logoUri: 'http://x/logo.png',
    scopes: ['read', 'write'],
    grantedAt: '2026-01-02T00:00:00Z',
  };

  it('says so when the list cannot load', async () => {
    seedGroup();
    apps.list.mockRejectedValueOnce(new Error('x'));
    await open();
    await waitFor(() => expect(document.querySelector('.error')).toBeTruthy());
  });

  it('shows the empty guide when nothing is connected', async () => {
    seedGroup();
    apps.list.mockResolvedValueOnce([]);
    apps.modes.mockRejectedValueOnce(new Error('ignored'));
    await open();
    expect(await screen.findByText('No connected apps')).toBeTruthy();
  });

  it('toggles view-only both ways and disconnects after confirming', async () => {
    seedGroup();
    apps.list.mockResolvedValueOnce([
      APP,
      { ...APP, clientId: 'c2', name: '', logoUri: null, scopes: [], grantedAt: 'nope' },
    ]);
    apps.modes.mockResolvedValueOnce(new Set(['c2']));
    apps.setViewOnly.mockResolvedValue(undefined);
    apps.disconnect.mockResolvedValue(undefined);
    await open();
    expect(await screen.findByText('Claude')).toBeTruthy();
    expect(document.body.textContent).toContain('read · write · ');
    expect(document.body.textContent).toContain('Unnamed app');
    expect(document.body.textContent).toContain('View only · Connected nope');
    fireEvent.click(button(/^Make view only$/));
    await waitFor(() =>
      expect(apps.setViewOnly).toHaveBeenCalledWith(expect.anything(), 'c1', true),
    );
    await waitFor(() => expect(screen.getAllByText('Allow changes')).toHaveLength(2));
    fireEvent.click(screen.getAllByText('Allow changes')[1]!);
    await waitFor(() =>
      expect(apps.setViewOnly).toHaveBeenCalledWith(expect.anything(), 'c2', false),
    );

    vi.stubGlobal('confirm', () => false);
    fireEvent.click(screen.getAllByText('Disconnect')[0]!);
    expect(apps.disconnect).not.toHaveBeenCalled();
    vi.stubGlobal('confirm', () => true);
    fireEvent.click(screen.getAllByText('Disconnect')[0]!);
    expect(await screen.findByText('Claude disconnected.')).toBeTruthy();
    expect(screen.queryByText('Claude')).toBeNull();
  });

  it('reports failed toggles and disconnects', async () => {
    seedGroup();
    apps.list.mockResolvedValueOnce([APP]);
    apps.modes.mockResolvedValueOnce(new Set());
    apps.setViewOnly.mockRejectedValueOnce(new Error('x'));
    apps.disconnect.mockRejectedValueOnce(new Error('x'));
    await open();
    fireEvent.click(await screen.findByText('Make view only'));
    await waitFor(() => expect(document.querySelector('.error')).toBeTruthy());
    vi.stubGlobal('confirm', () => true);
    fireEvent.click(screen.getByText('Disconnect'));
    await waitFor(() => expect(apps.disconnect).toHaveBeenCalledTimes(1));
    expect(screen.getByText('Claude')).toBeTruthy();
  });
});

describe('delete account', () => {
  async function open() {
    const Page = (await import('../../../src/app/settings/delete-account/page')).default;
    return mount(<Page />);
  }

  it('shows what stays, exports first, and erases only after the word is typed', async () => {
    seedGroup();
    api.handlers.erasurePreview = () => ({
      groups_count: 2,
      expenses_authored: 1,
      settlements_involved: 3,
      outstanding_currencies: ['INR', 'EUR'],
    });
    api.handlers.exportData = () => ({ filename: 'a.json', mime: 'application/json', body: '{}' });
    api.handlers.deleteMyAccount = () => ({ memberships_anonymised: 2 });
    await open();
    expect(await screen.findByText('You are in 2 groups.')).toBeTruthy();
    expect(screen.getByText('You entered 1 expense that will stay.')).toBeTruthy();
    expect(screen.getByText('You still have an unsettled balance in INR, EUR.')).toBeTruthy();

    fireEvent.click(screen.getByText('Download JSON'));
    await waitFor(() => expect(saveFile).toHaveBeenCalledTimes(1));
    expect(api.calls.find((c) => c.path === 'exportData')?.args[0]).toEqual({ format: 'json' });

    const erase = button(/^Delete my data$/);
    expect(erase.disabled).toBe(true);
    fireEvent.change(screen.getByPlaceholderText(/It helps to know/), {
      target: { value: '  moving on ' },
    });
    fireEvent.change(screen.getByPlaceholderText('DELETE'), { target: { value: ' delete ' } });
    expect(erase.disabled).toBe(false);
    fireEvent.click(erase);
    expect(await screen.findByText('Your data has been deleted.')).toBeTruthy();
    expect(screen.getByText('You are now a former member of 2 groups.')).toBeTruthy();
    expect(api.calls.find((c) => c.path === 'deleteMyAccount')?.args[0]).toBe('moving on');
  });

  it('still lets somebody leave without the counts, and reports failures', async () => {
    seedGroup();
    api.handlers.erasurePreview = () => {
      throw new Error('x');
    };
    api.handlers.exportData = () => {
      throw new Error('x');
    };
    api.handlers.deleteMyAccount = () => {
      throw new Error('x');
    };
    await open();
    fireEvent.click(await screen.findByText('Download JSON'));
    await waitFor(() => expect(document.querySelector('.error')).toBeTruthy());
    expect(screen.queryByText(/You are in/)).toBeNull();
    fireEvent.change(screen.getByPlaceholderText('DELETE'), { target: { value: 'DELETE' } });
    fireEvent.click(button(/^Delete my data$/));
    await waitFor(() => expect(api.calls.some((c) => c.path === 'deleteMyAccount')).toBe(true));
    expect(api.calls.find((c) => c.path === 'deleteMyAccount')?.args[0]).toBeNull();
    expect(screen.queryByText('Your data has been deleted.')).toBeNull();
  });
});

describe('paying', () => {
  async function open() {
    const Page = (await import('../../../src/app/settings/paying/page')).default;
    return mount(<Page />);
  }
  const updates = () => api.calls.filter((c) => c.path === 'updateProfile');

  it('reads a legacy UPI id, refuses a bad handle, and saves a good one', async () => {
    seedGroup();
    api.handlers.myProfile = () => ({ ...PROFILE, default_vpa: 'ana@okbank' });
    api.handlers.updateProfile = () => ({});
    await open();
    const input = (await screen.findByDisplayValue('ana@okbank')) as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'not a handle' } });
    expect(input.getAttribute('aria-invalid')).toBe('true');
    expect(button(/^Save$/).disabled).toBe(true);
    fireEvent.change(input, { target: { value: ' ana@upi ' } });
    fireEvent.click(button(/^Save$/));
    await waitFor(() => expect(updates()).toHaveLength(1));
    expect(updates()[0]!.args[0]).toEqual({
      country_code: 'IN',
      payment_rail: 'upi',
      payment_handle: 'ana@upi',
      default_vpa: 'ana@upi',
    });
    expect(await screen.findByText('Saved')).toBeTruthy();
  });

  it('clears the handle on a country change and clears the pair when empty', async () => {
    seedGroup();
    api.handlers.myProfile = () => ({ ...PROFILE, payment_rail: 'upi', payment_handle: 'ana@upi' });
    api.handlers.updateProfile = () => ({});
    await open();
    await screen.findByDisplayValue('ana@upi');
    const [country] = screen.getAllByRole('combobox');
    fireEvent.change(country!, { target: { value: 'BR' } });
    expect(screen.queryByDisplayValue('ana@upi')).toBeNull();
    fireEvent.click(button(/^Save$/));
    await waitFor(() => expect(updates()).toHaveLength(1));
    expect(updates()[0]!.args[0]).toMatchObject({
      country_code: 'BR',
      payment_rail: null,
      payment_handle: null,
      default_vpa: null,
    });
  });

  it('says there is nothing to add for cash, and reports a failed save and load', async () => {
    seedGroup();
    api.handlers.myProfile = () => ({ ...PROFILE });
    api.handlers.updateProfile = () => {
      throw new Error('x');
    };
    await open();
    await waitFor(() => expect(screen.getAllByRole('combobox')).toHaveLength(2));
    const rail = screen.getAllByRole('combobox')[1]! as HTMLSelectElement;
    fireEvent.change(rail, { target: { value: 'cash' } });
    expect(document.body.textContent).toMatch(/nothing to add|Nothing to add/i);
    fireEvent.click(button(/^Save$/));
    await waitFor(() => expect(document.querySelector('.error')).toBeTruthy());
    expect(updates()[0]!.args[0]).toMatchObject({ payment_rail: 'cash', payment_handle: null });
  });

  it('reports a failed load', async () => {
    seedGroup();
    api.handlers.myProfile = () => {
      throw new Error('x');
    };
    await open();
    await waitFor(() => expect(document.querySelector('.error')).toBeTruthy());
  });
});
