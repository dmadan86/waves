// @vitest-environment happy-dom
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import { api, installDom, mount } from '../harness';
import { seedGroup } from '../fixtures';
import { fns, installFunctions } from './functions';

// Devices and two-step are hidden on the web behind a flag; these tests render them as if it were on.
beforeAll(async () => {
  await installDom();
  await installFunctions();
  vi.doMock('@/lib/webFeatures', () => ({ guardWebRoute: () => {}, webHidden: () => false }));
});
afterEach(() => fns.reset());

const DEVICE = {
  deviceId: 'd1',
  label: 'Pixel 9',
  platform: 'android',
  appVersion: '3.1.0',
  lastSeenAt: '2026-01-02T10:00:00Z',
  revokedAt: null,
};

describe('devices', () => {
  async function open() {
    const Page = (await import('../../../src/app/settings/devices/page')).default;
    return mount(<Page />);
  }

  it('says so when the list cannot load', async () => {
    seedGroup();
    api.handlers.devices = () => {
      throw new Error('x');
    };
    await open();
    await waitFor(() => expect(document.querySelector('.error')).toBeTruthy());
  });

  it('shows the empty state with sign-out disabled', async () => {
    seedGroup();
    api.handlers.devices = () => [];
    await open();
    const btn = (await screen.findAllByText('Sign out everywhere else')).find(
      (b) => b.tagName === 'BUTTON',
    ) as HTMLButtonElement;
    expect(btn.disabled).toBe(true);
  });

  it('lists devices, marks a revoked one, and signs out everywhere else', async () => {
    seedGroup();
    let revoked = false;
    api.handlers.devices = () =>
      revoked
        ? [{ ...DEVICE, revokedAt: '2026-01-05T00:00:00Z' }]
        : [
            DEVICE,
            {
              ...DEVICE,
              deviceId: 'd2',
              label: 'Old phone',
              appVersion: null,
              lastSeenAt: 'bad',
              revokedAt: 'x',
            },
          ];
    api.handlers.signOutOtherDevices = () => {
      revoked = true;
      return 1;
    };
    await open();
    expect(await screen.findByText('Pixel 9')).toBeTruthy();
    expect(document.body.textContent).toContain('android · 3.1.0');
    expect(document.body.textContent).toContain('Last active bad');
    expect(screen.getAllByText('Signed out')).toHaveLength(1);
    const btn = screen
      .getAllByText('Sign out everywhere else')
      .find((b) => b.tagName === 'BUTTON')!;
    fireEvent.click(btn);
    expect(await screen.findByText('Signed out 1 device.')).toBeTruthy();
    expect(api.calls.find((c) => c.path === 'signOutOtherDevices')?.args[0]).toMatch(
      /not-a-registered/,
    );
    await waitFor(() => expect(screen.queryByText('Old phone')).toBeNull());
  });

  it('reports a failed sign-out, and survives a failed refresh after one', async () => {
    seedGroup();
    let n = 0;
    api.handlers.devices = () => {
      n += 1;
      if (n > 1) throw new Error('refresh failed');
      return [DEVICE];
    };
    api.handlers.signOutOtherDevices = () => {
      throw new Error('nope');
    };
    await open();
    const btn = () =>
      screen.getAllByText('Sign out everywhere else').find((b) => b.tagName === 'BUTTON')!;
    fireEvent.click(await waitFor(btn));
    await waitFor(() => expect(document.querySelector('.error')).toBeTruthy());
    api.handlers.signOutOtherDevices = () => 2;
    fireEvent.click(btn());
    expect(await screen.findByText('Signed out 2 devices.')).toBeTruthy();
    expect(screen.getByText('Pixel 9')).toBeTruthy();
  });
});

describe('two-step setup', () => {
  async function open() {
    const Page = (await import('../../../src/app/settings/two-step/page')).default;
    return mount(<Page />);
  }
  const refuse = (code: string) => ({
    data: null,
    error: Object.assign(new Error('x'), {
      context: new Response(JSON.stringify({ code }), { status: 400 }),
    }),
  });

  it('starts, shows the key, copies it, and turns on with a code', async () => {
    seedGroup();
    const writeText = vi.fn(async () => {});
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    fns.handlers['two-step-authenticator'] = (body) =>
      body.action === 'start'
        ? { data: { secret: 'SECRET1', uri: 'otpauth://totp/x' }, error: null }
        : { data: {}, error: null };
    await open();
    fireEvent.click(await screen.findByText('Set up'));
    expect(await screen.findByText('SECRET1')).toBeTruthy();
    fireEvent.click(screen.getByText('Copy key'));
    expect(await screen.findByText('Copied')).toBeTruthy();
    expect(writeText).toHaveBeenCalledWith('SECRET1');
    const turnOn = screen.getByText('Turn on') as HTMLButtonElement;
    expect(turnOn.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText('6-digit code'), { target: { value: '12a3456' } });
    expect(turnOn.disabled).toBe(false);
    fireEvent.click(turnOn);
    expect(await screen.findByText('Authenticator is on.')).toBeTruthy();
    expect(fns.calls.at(-1)!.body).toEqual({ action: 'confirm', code: '123456' });
  });

  it('asks for proof first when the server wants it, then sends it', async () => {
    seedGroup();
    let first = true;
    fns.handlers['two-step-authenticator'] = (body) => {
      if (first) {
        first = false;
        return refuse('CODE_REQUIRED');
      }
      expect(body).toEqual({ action: 'start', code: '654321' });
      return refuse('BAD_CODE');
    };
    await open();
    fireEvent.click(await screen.findByText('Set up'));
    expect(await screen.findByText(/Enter the code from your Waves app/)).toBeTruthy();
    fireEvent.change(screen.getByLabelText('6-digit code'), { target: { value: '654321' } });
    fireEvent.click(screen.getByText('Set up'));
    expect((await screen.findByRole('alert')).textContent).toBe(
      'That code is not right. Try the new one.',
    );
  });

  it('starts again when the setup expired, and routes to the check when required', async () => {
    seedGroup();
    let step = 0;
    fns.handlers['two-step-authenticator'] = () => {
      step += 1;
      if (step === 1) return { data: { secret: 'S', uri: 'u' }, error: null };
      if (step === 2) return refuse('NO_PENDING');
      if (step === 3) return refuse('TWO_STEP_REQUIRED');
      return { data: null, error: new Error('down') };
    };
    await open();
    fireEvent.click(await screen.findByText('Set up'));
    fireEvent.change(await screen.findByLabelText('6-digit code'), { target: { value: '111111' } });
    fireEvent.click(screen.getByText('Turn on'));
    expect((await screen.findByRole('alert')).textContent).toBe('That setup expired. Start again.');
    fireEvent.click(screen.getByText('Set up'));
    await waitFor(() =>
      expect(api.router.replace).toHaveBeenCalledWith('/auth/two-step?next=/settings/two-step'),
    );
    fireEvent.click(screen.getByText('Set up'));
    await waitFor(() =>
      expect(screen.getByRole('alert').textContent).toBe('Could not check the code. Try again.'),
    );
  });
});
