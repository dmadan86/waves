// @vitest-environment happy-dom
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { api, installDom, mount } from '../harness';
import { seedGroup } from '../fixtures';

beforeAll(installDom);
beforeEach(() => sessionStorage.clear());

const calls = (path: string) => api.calls.filter((c) => c.path === path);

async function render() {
  const { ItemizeForm } = await import('../../../src/components/ItemizeForm');
  mount(<ItemizeForm groupId="g1" myProfileId="p1" />);
  return screen.findByText('Split by item');
}

describe('ItemizeForm', () => {
  it('refuses an unclaimed line, then saves a claimed bill with extras', async () => {
    seedGroup();
    api.handlers.writeExpense = () => ({});
    await render();
    expect(screen.getByText('Add a line and say who had it.')).toBeTruthy();
    fireEvent.change(screen.getByPlaceholderText('Itemised bill'), {
      target: { value: 'Pizza night' },
    });
    fireEvent.change(screen.getByLabelText('Item'), { target: { value: 'Margherita' } });
    fireEvent.change(screen.getByLabelText('Amount in INR'), { target: { value: '400' } });
    fireEvent.click(screen.getByText('Add a line'));
    const labels = screen.getAllByLabelText('Item');
    const amounts = screen.getAllByLabelText('Amount in INR');
    fireEvent.change(amounts[1]!, { target: { value: '200' } });
    // first line claimed by Bo only: the second, unnamed, is unclaimed
    fireEvent.click(screen.getAllByRole('button', { name: 'Bo' })[0]!);
    expect(await screen.findByText('Nobody has claimed: an unnamed line')).toBeTruthy();
    fireEvent.change(labels[1]!, { target: { value: 'Coke' } });
    expect(await screen.findByText('Nobody has claimed: Coke')).toBeTruthy();
    fireEvent.click(screen.getAllByRole('button', { name: 'Cy' })[1]!);
    fireEvent.change(screen.getByLabelText('Tip'), { target: { value: '60' } });
    fireEvent.change(screen.getByLabelText('Tax'), { target: { value: '1.555' } });
    expect(await screen.findByText('That is not an amount.')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Tax'), { target: { value: '' } });
    // the payer defaults to me; switch to Bo
    fireEvent.click(screen.getAllByRole('button', { name: 'Bo' }).at(-1)!);
    expect(await screen.findByText('₹660.00')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(calls('writeExpense')).toHaveLength(1));
    const body = calls('writeExpense')[0]!.args[0] as Record<string, unknown>;
    expect(body.description).toBe('Pizza night');
    expect(body.participants).toEqual(['m2', 'm3']);
    expect(Object.keys(body.payers as object)).toEqual(['m2']);
    expect(api.router.replace).toHaveBeenCalledWith('/g/g1');
  });

  it('removes a line and toggles a claim off', async () => {
    seedGroup();
    await render();
    const remove = () => screen.getAllByRole('button', { name: 'Remove this line' });
    expect((remove()[0] as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByText('Add a line'));
    expect(remove()).toHaveLength(2);
    fireEvent.click(remove()[1]!);
    expect(remove()).toHaveLength(1);
    const you = screen.getAllByRole('button', { name: 'You' })[0]!;
    fireEvent.click(you);
    expect(you.getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(you);
    expect(you.getAttribute('aria-pressed')).toBe('false');
  });

  it('starts from a bill scanned on the add form, once', async () => {
    seedGroup();
    sessionStorage.setItem(
      'waves.scan.g1',
      JSON.stringify({
        currency: 'INR',
        merchant: 'Cafe Uno',
        items: [
          { label: 'Dosa', total: 12000 },
          { label: 'Tea', total: 3000 },
        ],
        taxes: [{ amount: 750 }],
        serviceCharge: 0,
        tip: 500,
        discounts: [],
      }),
    );
    await render();
    expect((screen.getByPlaceholderText('Itemised bill') as HTMLInputElement).value).toBe(
      'Cafe Uno',
    );
    expect(screen.getAllByLabelText('Item').map((i) => (i as HTMLInputElement).value)).toEqual([
      'Dosa',
      'Tea',
    ]);
    expect((screen.getByLabelText('Tax') as HTMLInputElement).value).toBe('7.50');
    expect(sessionStorage.getItem('waves.scan.g1')).toBeNull();
  });

  it('says why a save failed', async () => {
    seedGroup();
    api.handlers.writeExpense = () => {
      throw new Error('nope');
    };
    await render();
    fireEvent.change(screen.getByLabelText('Amount in INR'), { target: { value: '100' } });
    fireEvent.click(screen.getAllByRole('button', { name: 'You' })[0]!);
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText(/didn.t save/i)).toBeTruthy();
  });

  it('shows the load failure, and an empty state with nobody to split with', async () => {
    seedGroup();
    api.handlers.group = () => {
      throw new Error('down');
    };
    const { ItemizeForm } = await import('../../../src/components/ItemizeForm');
    const first = mount(<ItemizeForm groupId="g1" myProfileId="p1" />);
    await waitFor(() => expect(document.querySelector('.error')).toBeTruthy());
    first.unmount();
    seedGroup();
    api.handlers.members = () => [];
    mount(<ItemizeForm groupId="g1" myProfileId="p1" />);
    expect(await screen.findByText('Add somebody to this group first.')).toBeTruthy();
  });
});
