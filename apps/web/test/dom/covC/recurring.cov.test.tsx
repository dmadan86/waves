// @vitest-environment happy-dom
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeAll, describe, expect, it } from 'vitest';

import { api, installDom, mount } from '../harness';
import { seedGroup } from '../fixtures';

beforeAll(installDom);

async function open() {
  const Page = (await import('../../../src/app/g/[groupId]/recurring/page')).default;
  return mount(<Page />);
}

const calls = (name: string) => api.calls.filter((c) => c.path === name);

const rule = (over: Record<string, unknown>) => ({
  id: 'r1',
  description: 'Rent',
  amount: '3000000',
  currency: 'INR',
  cadence: 'monthly',
  interval: 1,
  status: 'active',
  next_date: '2026-02-01',
  end_date: null,
  last_generated_on: null,
  ...over,
});

const RULES = [
  rule({ last_generated_on: '2026-01-01' }),
  rule({ id: 'r2', description: 'Cleaner', cadence: 'weekly', status: 'paused' }),
  rule({ id: 'r3', description: 'Gym', cadence: 'weekly', interval: 2 }),
  rule({ id: 'r4', description: 'Water', cadence: 'semimonthly' }),
  rule({ id: 'r5', description: 'Insurance', interval: 3 }),
  rule({ id: 'r6', description: 'Tax', interval: 6 }),
  rule({ id: 'r7', description: 'Domain', cadence: 'yearly' }),
  rule({ id: 'r8', description: 'Service', interval: 4 }),
  rule({ id: 'r9', description: 'Old wifi', status: 'stopped' }),
  rule({ id: 'r10', description: 'Lapsed', end_date: '2026-01-15' }),
];

describe('repeating expenses', () => {
  it('names each cadence and hides ended rules until asked', async () => {
    seedGroup();
    api.handlers.groupRecurring = () => RULES;
    await open();
    expect(await screen.findByText('Rent')).toBeTruthy();
    const text = document.body.textContent ?? '';
    for (const word of [
      'Monthly',
      'Weekly',
      'Fortnightly',
      'Twice a month',
      'Quarterly',
      'Half-yearly',
      'Yearly',
      'Every 4 months',
      'Paused',
      'Last added',
    ]) {
      expect(text).toContain(word);
    }
    expect(screen.queryByText('Old wifi')).toBeNull();
    fireEvent.click(screen.getByText('Show ended (2)'));
    expect(await screen.findByText('Old wifi')).toBeTruthy();
    expect(screen.getByText('Lapsed')).toBeTruthy();
    fireEvent.click(screen.getByText('Hide ended'));
    await waitFor(() => expect(screen.queryByText('Old wifi')).toBeNull());
    expect(screen.getAllByText('Edit')[0]!.closest('a')!.getAttribute('href')).toBe(
      '/g/g1/recurring/edit?rule=r1',
    );
  });

  it('pauses, resumes and stops after asking', async () => {
    seedGroup();
    api.handlers.groupRecurring = () => RULES.slice(0, 2);
    await open();
    await screen.findByText('Rent');
    fireEvent.click(screen.getByRole('button', { name: 'Pause' }));
    await waitFor(() =>
      expect(calls('setGroupRecurringStatus')[0]!.args).toEqual(['r1', 'paused']),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Resume' }));
    await waitFor(() =>
      expect(calls('setGroupRecurringStatus')[1]!.args).toEqual(['r2', 'active']),
    );
    fireEvent.click(screen.getAllByRole('button', { name: 'Stop repeating' })[0]!);
    expect(await screen.findByText(/Stop "Rent"\?/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Keep it' }));
    expect(calls('setGroupRecurringStatus')).toHaveLength(2);
    fireEvent.click(screen.getAllByRole('button', { name: 'Stop repeating' })[0]!);
    fireEvent.click(await screen.findByRole('button', { name: 'Stop it' }));
    await waitFor(() =>
      expect(calls('setGroupRecurringStatus')[2]!.args).toEqual(['r1', 'stopped']),
    );
  });

  it('says when a change fails, and when nothing repeats', async () => {
    seedGroup();
    api.handlers.groupRecurring = () => RULES.slice(0, 1);
    api.handlers.setGroupRecurringStatus = () => {
      throw new Error('no');
    };
    await open();
    fireEvent.click(await screen.findByRole('button', { name: 'Pause' }));
    expect(await screen.findByText("Couldn't update. Try again.")).toBeTruthy();
  });

  it('shows the empty state and a load failure', async () => {
    seedGroup();
    api.handlers.groupRecurring = () => [];
    await open();
    expect(await screen.findByText('Nothing repeating yet')).toBeTruthy();
  });

  it('says it could not load', async () => {
    seedGroup();
    api.handlers.groupRecurring = () => {
      throw new Error('down');
    };
    await open();
    expect(await screen.findByText(/couldn.t|could not/i)).toBeTruthy();
  });
});
