// @vitest-environment happy-dom
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import { api, installDom, mount } from '../harness';
import { GROUP, MEMBERS, seedGroup } from '../fixtures';
import { fns, installFunctions, syncOk } from './functions';

beforeAll(async () => {
  await installDom();
  await installFunctions();
});
afterEach(() => fns.reset());

describe('AddFromGroup', () => {
  async function open(onAdded = vi.fn()) {
    const { AddFromGroup } = await import('../../../src/components/AddFromGroup');
    mount(<AddFromGroup groupId="g1" profileId="p1" here={MEMBERS as never} onAdded={onAdded} />);
    return onAdded;
  }

  it('renders nothing without another group to copy from', async () => {
    api.handlers.myGroups = () => [GROUP, { ...GROUP, id: 'c1', type: 'company' }];
    await open();
    await waitFor(() => expect(api.calls.some((c) => c.path === 'myGroups')).toBe(true));
    expect(screen.queryByRole('combobox')).toBeNull();
  });

  it('adds only the people not already here', async () => {
    api.handlers.myGroups = () => [GROUP, { ...GROUP, id: 'g2', name: ' ', cover_emoji: null }];
    api.handlers.members = () => [
      ...MEMBERS,
      { ...MEMBERS[2], id: 'x1', ghost_name: 'Dev' },
      { ...MEMBERS[2], id: 'x2', ghost_name: 'Eli', left_at: '2026-01-01' },
    ];
    api.handlers.addGhostMember = () => 'new';
    const onAdded = await open();
    const select = await screen.findByRole('combobox');
    expect(select.textContent).toContain('👥 a group');
    fireEvent.change(select, { target: { value: 'g2' } });
    expect(await screen.findByText('Added 1.')).toBeTruthy();
    expect(api.calls.filter((c) => c.path === 'addGhostMember').map((c) => c.args[0])).toEqual([
      { groupId: 'g1', name: 'Dev' },
    ]);
    expect(onAdded).toHaveBeenCalledTimes(1);
  });

  it('says when everyone is already here, and when the copy fails', async () => {
    api.handlers.myGroups = () => [GROUP, { ...GROUP, id: 'g2' }];
    api.handlers.members = () => MEMBERS;
    const onAdded = await open();
    const select = await screen.findByRole('combobox');
    fireEvent.change(select, { target: { value: 'g2' } });
    expect(await screen.findByText('Everyone there is already here.')).toBeTruthy();
    api.handlers.members = () => {
      throw new Error('x');
    };
    fireEvent.change(select, { target: { value: 'g2' } });
    await waitFor(() =>
      expect(screen.getByRole('status').textContent).not.toBe('Everyone there is already here.'),
    );
    expect(onAdded).not.toHaveBeenCalled();
  });
});

describe('GroupFxSection', () => {
  async function open() {
    const { GroupFxSection } = await import('../../../src/components/GroupFxSection');
    return mount(<GroupFxSection groupId="g1" groupCurrency={'INR' as never} />);
  }
  const fxWrites = () =>
    fns.calls
      .filter((c) => c.name === 'sync')
      .flatMap((c) => (c.body.mutations as { kind: string; payload: unknown }[]) ?? []);

  it('lists pinned rates and removes one', async () => {
    seedGroup();
    fns.handlers.sync = syncOk();
    api.handlers.group = () => ({
      ...GROUP,
      fx_rates: {
        USD: { num: '83', den: '1', ts: '2026-01-01T00:00:00Z', source: 'manual' },
        EUR: { num: 'bad', den: '0', ts: 'x', source: 'manual' },
      },
    });
    await open();
    expect(await screen.findByText('1 USD = 83 INR')).toBeTruthy();
    expect(screen.getByText('EUR')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Remove the rate for USD' }));
    await waitFor(() => expect(fxWrites()).toHaveLength(1));
    expect(fxWrites()[0]).toMatchObject({
      kind: 'group_fx_rate.set',
      payload: { from: 'USD', num: null, den: null },
    });
  });

  it('pins the fetched rate itself, not its rounded text', async () => {
    seedGroup();
    api.handlers.group = () => ({ ...GROUP, fx_rates: {} });
    fns.handlers['fx-rate'] = () => ({
      data: {
        from: 'VND',
        to: 'INR',
        num: '32845678',
        den: '10000000000',
        ts: '2026-01-01T00:00:00Z',
        source: 'currency-api',
      },
      error: null,
    });
    fns.handlers.sync = syncOk();
    await open();
    fireEvent.change(await screen.findByRole('combobox'), { target: { value: 'VND' } });
    fireEvent.click(screen.getByText('Get today’s rate'));
    await screen.findByDisplayValue('0.00328457');
    fireEvent.click(screen.getByText('Pin rate'));
    await waitFor(() => expect(fxWrites()).toHaveLength(1));
    expect(fxWrites()[0]!.payload).toEqual({
      from: 'VND',
      num: '32845678',
      den: '10000000000',
      source: 'currency-api',
    });
  });

  it('pins a typed rate, fetches today’s rate, and reports failures', async () => {
    seedGroup();
    api.handlers.group = () => {
      throw new Error('x');
    };
    fns.handlers['fx-rate'] = () => ({
      data: {
        from: 'AED',
        to: 'INR',
        num: '45',
        den: '2',
        ts: '2026-01-01T00:00:00Z',
        source: 'api',
      },
      error: null,
    });
    fns.handlers.sync = syncOk();
    await open();
    expect(await screen.findByText('No rates pinned.')).toBeTruthy();
    const pin = screen.getByText('Pin rate') as HTMLButtonElement;
    expect(pin.disabled).toBe(true);
    const select = screen.getByRole('combobox') as HTMLSelectElement;
    fireEvent.change(select, { target: { value: 'AED' } });
    fireEvent.click(screen.getByText('Get today’s rate'));
    const input = (await screen.findByDisplayValue('22.5')) as HTMLInputElement;
    expect(fns.calls.find((c) => c.name.startsWith('fx-rate'))!.name).toContain('from=AED&to=INR');
    fireEvent.change(input, { target: { value: '22,6' } });
    fireEvent.click(pin);
    await waitFor(() => expect(fxWrites()).toHaveLength(1));
    expect(fxWrites()[0]!.payload).toMatchObject({ from: 'AED', source: 'manual' });

    fns.handlers['fx-rate'] = () => ({ data: null, error: new Error('x') });
    fireEvent.click(screen.getByText('Get today’s rate'));
    expect((await screen.findByRole('alert')).textContent).toBe(
      'No rate available just now. Type one.',
    );

    fns.handlers.sync = () => ({ data: null, error: new Error('down') });
    fireEvent.click(pin);
    await waitFor(() =>
      expect(screen.getByRole('alert').textContent).toBe('Could not save that rate.'),
    );
  });
});
