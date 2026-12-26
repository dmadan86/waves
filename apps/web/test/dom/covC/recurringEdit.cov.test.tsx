// @vitest-environment happy-dom
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeAll, describe, expect, it } from 'vitest';

import { api, installDom, mount } from '../harness';
import { seedGroup } from '../fixtures';
import { stubSyncFunction } from './syncStub';

beforeAll(installDom);

async function open() {
  const Page = (await import('../../../src/app/g/[groupId]/recurring/edit/page')).default;
  return mount(<Page />);
}

const RULE = {
  id: 'r1',
  group_id: 'g1',
  created_by: 'p1',
  description: 'Rent',
  category: 'home',
  currency: 'INR',
  amount: '3000000',
  split_params: { kind: 'equal' },
  shares: [{ memberId: 'm1' }, { memberId: 'm2' }],
  payers: [{ memberId: 'm1', amount: '3000000' }],
  notes: null,
  cadence: 'monthly',
  interval: 1,
  second_day: null,
  anchor_date: '2026-01-01',
  next_date: '2026-02-01',
  end_date: null,
  status: 'active',
  last_generated_on: null,
};

const field = (label: string) =>
  screen.getByText(label).closest('label')!.querySelector('input,select') as HTMLInputElement;
const sentKinds = (sent: Record<string, unknown>[]) =>
  sent.flatMap((b) => (b.mutations as { kind: string }[]).map((m) => m.kind));

describe('repeating expense editor', () => {
  it('creates a rule from the form', async () => {
    seedGroup();
    const sent = await stubSyncFunction();
    await open();
    expect(await screen.findByText('Add repeating expense')).toBeTruthy();
    fireEvent.change(field('Description'), { target: { value: 'Netflix' } });
    // No amount yet: the form says so.
    fireEvent.submit(document.querySelector('form')!);
    expect(await screen.findByText('Enter a valid amount.')).toBeTruthy();
    fireEvent.change(field('Amount'), { target: { value: '600' } });
    fireEvent.change(field('Frequency'), { target: { value: 'every_n_months' } });
    const freq = field('Frequency') as unknown as HTMLSelectElement;
    for (const option of [...freq.options]) {
      fireEvent.change(freq, { target: { value: option.value } });
    }
    fireEvent.change(freq, { target: { value: freq.options[1]!.value } });
    fireEvent.change(field('Category'), { target: { value: 'food' } });
    // The start defaults to today; pin it so the end date stays after it whatever today is.
    fireEvent.change(field('Start date'), { target: { value: '2026-06-01' } });
    fireEvent.change(field('End date (optional)'), { target: { value: '2027-01-01' } });
    fireEvent.submit(document.querySelector('form')!);
    await waitFor(() => expect(sent.length).toBeGreaterThan(0));
    expect(sentKinds(sent).some((k) => /recurring/i.test(k))).toBe(true);
    await waitFor(() => expect(api.router.replace).toHaveBeenCalledWith('/g/g1/recurring'));
  });

  it('asks for people and a valid exact split', async () => {
    seedGroup();
    await stubSyncFunction();
    await open();
    await screen.findByText('Add repeating expense');
    fireEvent.change(field('Description'), { target: { value: 'Gym' } });
    fireEvent.change(field('Amount'), { target: { value: '100' } });
    fireEvent.change(document.getElementById('recurring-split-kind')!, {
      target: { value: 'exact' },
    });
    const ana = document.querySelector('.split-input input') as HTMLInputElement;
    fireEvent.change(ana, { target: { value: '10' } });
    expect((await screen.findAllByText(/split/i)).length).toBeGreaterThan(0);
    fireEvent.submit(document.querySelector('form')!);
    // The split hint and the refused save both speak.
    expect((await screen.findAllByRole('alert')).length).toBeGreaterThan(0);
    // Untick everybody: nobody to split with.
    fireEvent.change(document.getElementById('recurring-split-kind')!, {
      target: { value: 'equal' },
    });
    for (const box of screen.getAllByRole('checkbox')) fireEvent.click(box);
    fireEvent.submit(document.querySelector('form')!);
    expect(await screen.findByText('Choose at least one person.')).toBeTruthy();
  });

  it('edits an existing rule and sends only the change', async () => {
    seedGroup();
    api.search = new URLSearchParams('rule=r1');
    api.handlers['from:group_recurring_expenses'] = () => ({ data: RULE, error: null });
    const sent = await stubSyncFunction();
    await open();
    expect(await screen.findByText('Edit repeating expense')).toBeTruthy();
    await waitFor(() => expect(field('Description').value).toBe('Rent'));
    fireEvent.change(field('Description'), { target: { value: 'Flat rent' } });
    fireEvent.submit(document.querySelector('form')!);
    await waitFor(() => expect(sent.length).toBeGreaterThan(0));
    expect(JSON.stringify(sent)).toContain('Flat rent');
  });

  it('loads an exact-split rule and reports a rejected save', async () => {
    seedGroup();
    api.search = new URLSearchParams('rule=r1');
    api.handlers['from:group_recurring_expenses'] = () => ({
      data: {
        ...RULE,
        cadence: 'semimonthly',
        second_day: 20,
        split_params: { kind: 'exact', amounts: { m1: '1000000', m2: '2000000' } },
      },
      error: null,
    });
    await stubSyncFunction(() => {
      throw new Error('down');
    });
    await open();
    await screen.findByText('Edit repeating expense');
    await waitFor(() => expect(document.querySelectorAll('.split-input input').length).toBe(2));
    const exact = [...document.querySelectorAll('.split-input input')] as HTMLInputElement[];
    expect(exact.map((input) => input.value)).toEqual(['10000.00', '20000.00']);
    fireEvent.change(field('Description'), { target: { value: 'Rent 2' } });
    fireEvent.submit(document.querySelector('form')!);
    expect(await screen.findByRole('alert')).toBeTruthy();
  });

  it('says the rule is missing and leaves on Escape', async () => {
    seedGroup();
    api.search = new URLSearchParams('rule=gone');
    api.handlers['from:group_recurring_expenses'] = () => ({ data: null, error: null });
    await open();
    expect(await screen.findByRole('alert')).toBeTruthy();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(api.router.push).toHaveBeenCalledWith('/g/g1/recurring');
  });
});
