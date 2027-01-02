// @vitest-environment happy-dom
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { api, installDom, mount } from '../harness';
import { EXPENSES, GROUP, MEMBERS, seedGroup } from '../fixtures';

const ctl = vi.hoisted(() => ({
  fx: { kind: 'none' } as unknown,
  scan: null as unknown,
  attach: null as null | (() => Promise<void>),
  geo: null as unknown,
  families: false,
}));

vi.mock('@/lib/expenseFx', async (orig) => ({
  ...(await orig<typeof import('../../../src/lib/expenseFx')>()),
  fetchFx: async () => ctl.fx,
}));
vi.mock('@/lib/receiptScan', async (orig) => ({
  ...(await orig<typeof import('../../../src/lib/receiptScan')>()),
  scanReceipt: async () => {
    if (ctl.scan instanceof Error) throw ctl.scan;
    return ctl.scan;
  },
}));
vi.mock('@/lib/expenseAttachments', async (orig) => ({
  ...(await orig<typeof import('../../../src/lib/expenseAttachments')>()),
  attachReceipt: async () => ctl.attach?.(),
}));
vi.mock('@/lib/geo', async (orig) => ({
  ...(await orig<typeof import('../../../src/lib/geo')>()),
  geolocationSupported: true,
  captureLocation: async () => ctl.geo,
}));
vi.mock('@/lib/flags', () => ({ useFlagEnabled: () => ctl.families }));

beforeAll(installDom);
beforeEach(() => {
  ctl.fx = { kind: 'none' };
  ctl.scan = null;
  ctl.attach = null;
  ctl.geo = null;
  ctl.families = false;
});

const calls = (path: string) => api.calls.filter((c) => c.path === path);
const btn = (name: string | RegExp) => screen.getByRole('button', { name });
const USD_RATE = {
  num: '83',
  den: '1',
  from: 'USD',
  to: 'INR',
  ts: '2026-01-03T00:00:00Z',
  source: 'ecb',
};

async function render(props: { expenseId?: string | null; copyFrom?: string | null } = {}) {
  const { ExpenseForm } = await import('../../../src/components/ExpenseForm');
  mount(
    <ExpenseForm
      groupId="g1"
      myProfileId="p1"
      expenseId={props.expenseId ?? null}
      copyFrom={props.copyFrom ?? null}
    />,
  );
  return screen.findByLabelText('What was it?');
}

function withVersion(over: Record<string, unknown>, deleted: string | null = null) {
  return {
    ...EXPENSES[0],
    deleted_at: deleted,
    currentVersion: { ...EXPENSES[0]!.currentVersion, ...over },
  };
}

describe('ExpenseForm: editing', () => {
  it('loads an exact split with two payers and saves it under the same id', async () => {
    seedGroup();
    const v = withVersion({
      split_type: 'exact',
      split_params: { kind: 'exact', amounts: { m1: 50000, m2: 40000 } },
      payers: [
        { member_id: 'm1', amount: '60000' },
        { member_id: 'm2', amount: '30000' },
      ],
      shares: [
        { member_id: 'm1', amount: '50000' },
        { member_id: 'm2', amount: '40000' },
      ],
      notes: 'kept note',
      reimbursable: true,
      payment_method: 'upi',
      location: { lat: 12.9, lng: 77.6, name: 'Cafe' },
    });
    api.handlers.expense = () => v;
    api.handlers.writeExpense = () => ({});
    await render({ expenseId: 'e1' });
    expect(await screen.findByText('Edit expense')).toBeTruthy();
    expect((screen.getByLabelText('What was it?') as HTMLInputElement).value).toBe(
      'Dinner at Zeta',
    );
    expect((screen.getByLabelText('Amount in INR') as HTMLInputElement).value).toBe('900.00');
    expect((screen.getByLabelText('Amount paid by You') as HTMLInputElement).value).toBe('600.00');
    expect(screen.getByText('Cafe')).toBeTruthy();
    expect(btn('UPI').getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(btn('Save'));
    await waitFor(() => expect(calls('writeExpense')).toHaveLength(1));
    const body = calls('writeExpense')[0]!.args[0] as Record<string, unknown>;
    expect(body.expenseId).toBe('e1');
    expect(body.notes).toBe('kept note');
    expect(body.reimbursable).toBe(true);
    expect(body.paymentMethod).toBe('upi');
    expect(api.router.replace).toHaveBeenCalledWith('/g/g1');
  });

  it('stops when the expense was deleted elsewhere and offers to restore it', async () => {
    seedGroup();
    let reads = 0;
    api.handlers.expense = () =>
      reads++ === 0 ? EXPENSES[0] : withVersion({}, '2026-01-09T00:00:00Z');
    api.handlers.restoreExpense = () => ({});
    await render({ expenseId: 'e1' });
    await screen.findByText('Edit expense');
    fireEvent.click(btn('Save'));
    const restore = await screen.findByRole('button', { name: 'Restore' });
    expect(calls('writeExpense')).toHaveLength(0);
    fireEvent.click(restore);
    await waitFor(() => expect(calls('restoreExpense')).toHaveLength(1));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Restore' })).toBeNull());
  });

  it('refuses to edit an itemised split here', async () => {
    seedGroup();
    api.handlers.expense = () =>
      withVersion({ split_params: { kind: 'itemized', items: [{ total: 90000 }], claims: [] } });
    const { ExpenseForm } = await import('../../../src/components/ExpenseForm');
    mount(<ExpenseForm groupId="g1" myProfileId="p1" expenseId="e1" />);
    expect(await screen.findByText(/the web cannot edit yet/)).toBeTruthy();
    fireEvent.click(btn('Cancel'));
    expect(api.router.back).toHaveBeenCalled();
  });

  it('shows a load failure instead of the form', async () => {
    seedGroup();
    api.handlers.group = () => {
      throw new Error('boom');
    };
    const { ExpenseForm } = await import('../../../src/components/ExpenseForm');
    mount(<ExpenseForm groupId="g1" myProfileId="p1" expenseId={null} />);
    await waitFor(() => expect(document.querySelector('.error')).toBeTruthy());
    expect(screen.queryByLabelText('What was it?')).toBeNull();
  });

  it('duplicates an expense as a new one dated today', async () => {
    seedGroup();
    api.handlers.writeExpense = () => ({});
    // Serve the expense that was asked for, so the form provably copies e2 (not a default).
    api.handlers.expense = (id: unknown) => EXPENSES.find((e) => e.id === id);
    await render({ copyFrom: 'e2' });
    await waitFor(() =>
      expect((screen.getByLabelText('What was it?') as HTMLInputElement).value).toBe(
        'Taxi to airport',
      ),
    );
    expect(calls('expense').map((c) => c.args[0])).toEqual(['e2']);
    expect(screen.getByText('Add an expense')).toBeTruthy();
    fireEvent.click(btn('Save'));
    await waitFor(() => expect(calls('writeExpense')).toHaveLength(1));
    const saved = (calls('writeExpense')[0]!.args[0] as { expenseId?: string }).expenseId;
    expect(saved).toEqual(expect.any(String));
    expect(saved).not.toBe('');
    expect(saved).not.toBe('e2');
  });
});

describe('ExpenseForm: a foreign bill', () => {
  it('needs a rate, fetches today’s, and offers a stale one without applying it', async () => {
    seedGroup();
    api.handlers.expense = () => withVersion({ currency: 'USD', amount: '1000' });
    await render({ expenseId: 'e1' });
    expect(await screen.findByText('Enter a rate to save a bill in USD.')).toBeTruthy();
    expect((btn('Save') as HTMLButtonElement).disabled).toBe(true);

    ctl.fx = { kind: 'stale', record: USD_RATE, day: '2025-12-30' };
    fireEvent.click(btn('Get today’s rate'));
    expect(await screen.findByText('Rate from 2025-12-30')).toBeTruthy();
    fireEvent.click(btn('Use it'));
    expect(await screen.findByText(/About .* in INR/)).toBeTruthy();

    ctl.fx = { kind: 'none' };
    fireEvent.click(btn('Get today’s rate'));
    expect(await screen.findByText('No rate available just now. Type one.')).toBeTruthy();

    ctl.fx = { kind: 'fresh', record: USD_RATE };
    fireEvent.click(btn('Get today’s rate'));
    await waitFor(() =>
      expect(screen.queryByText('No rate available just now. Type one.')).toBeNull(),
    );

    const rate = screen.getByLabelText(/Rate: 1 USD equals/) as HTMLInputElement;
    fireEvent.change(rate, { target: { value: 'abc' } });
    expect(await screen.findByText('That is not a rate.')).toBeTruthy();
    fireEvent.change(rate, { target: { value: '80' } });
    fireEvent.change(screen.getByLabelText('Amount in USD'), { target: { value: '' } });
    expect(await screen.findByText('Typed by you')).toBeTruthy();
  });

  it('keeps a stored rate on an edit and saves it', async () => {
    seedGroup();
    api.handlers.expense = () => withVersion({ currency: 'USD', amount: '1000', fx: USD_RATE });
    api.handlers.writeExpense = () => ({});
    await render({ expenseId: 'e1' });
    await screen.findByText(/About .* in INR/);
    fireEvent.click(btn('Save'));
    await waitFor(() => expect(calls('writeExpense')).toHaveLength(1));
    expect((calls('writeExpense')[0]!.args[0] as { fx: unknown }).fx).toMatchObject({ num: '83' });
  });
});

describe('ExpenseForm: new expense', () => {
  it('works through payers, methods, chips and split validation', async () => {
    seedGroup();
    api.handlers.writeExpense = () => {
      throw new Error('server said no');
    };
    await render();
    fireEvent.change(screen.getByLabelText('What was it?'), {
      target: { value: 'Uber to airport' },
    });
    fireEvent.change(screen.getByLabelText('Amount in INR'), { target: { value: 'abc' } });
    expect(await screen.findByText('That is not an amount.')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Amount in INR'), { target: { value: '90' } });

    // payment method toggles on and off; work expense tick
    fireEvent.click(btn('Cash'));
    expect(btn('Cash').getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(btn('Cash'));
    expect(btn('Cash').getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(screen.getByLabelText('Work expense (to claim)'));

    // a second payer: typed figures that overshoot, then evenly
    const payerChips = screen.getAllByRole('button', { name: 'Bo' });
    fireEvent.click(payerChips[0]!);
    fireEvent.change(screen.getByLabelText('Amount paid by You'), { target: { value: '100' } });
    expect(await screen.findByText(/more than the bill/)).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Amount paid by You'), { target: { value: '10' } });
    fireEvent.change(screen.getByLabelText('Amount paid by Bo'), { target: { value: '10' } });
    expect(await screen.findByText(/is not covered yet/)).toBeTruthy();
    fireEvent.click(btn('Split evenly between payers'));
    await waitFor(() => expect(screen.queryByText(/is not covered yet/)).toBeNull());

    // percent that does not add up, then shares and adjustments
    fireEvent.click(btn('By percentage'));
    fireEvent.change(screen.getByLabelText('You'), { target: { value: '10' } });
    expect((await screen.findAllByText('These shares do not add up yet.')).length).toBeGreaterThan(
      0,
    );
    fireEvent.change(screen.getByLabelText('You'), { target: { value: 'x' } });
    fireEvent.click(btn('By shares'));
    fireEvent.change(screen.getByLabelText('Cy'), { target: { value: '2' } });
    fireEvent.click(btn('With adjustments'));
    expect(screen.getByLabelText('Adjustment for Cy')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Adjustment for Cy'), { target: { value: '-10' } });
    fireEvent.click(btn('Exact amounts'));
    fireEvent.click(btn('Split equally'));

    // drop a participant from the split
    const participantChips = screen.getAllByRole('button', { name: 'Cy' });
    fireEvent.click(participantChips[participantChips.length - 1]!);

    fireEvent.click(btn('Save'));
    expect(await screen.findByText(/didn.t save/i)).toBeTruthy();
    const body = calls('writeExpense')[0]!.args[0] as Record<string, unknown>;
    expect(body.participants).toEqual(['m1', 'm2']);
    expect(body.category).toBe('travel');
    expect(body.reimbursable).toBe(true);
  });

  it('copies the split of the latest expense, or says there is none', async () => {
    seedGroup();
    api.handlers.expenses = () => [];
    await render();
    fireEvent.click(btn('Same split as last time'));
    expect(await screen.findByText('No earlier expense to copy.')).toBeTruthy();
  });

  it('copies the latest expense’s people and method', async () => {
    seedGroup();
    api.handlers.expenses = () => [
      withVersion({
        split_params: { kind: 'shares', weights: { m1: 2, m2: 1 } },
        shares: [
          { member_id: 'm1', amount: '60000' },
          { member_id: 'm2', amount: '30000' },
        ],
      }),
    ];
    await render();
    fireEvent.click(btn('Same split as last time'));
    expect(btn('By shares').getAttribute('aria-pressed')).toBe('true');
    expect((screen.getByLabelText('You') as HTMLInputElement).value).toBe('2');
  });

  it('picks and unpicks a category by hand', async () => {
    seedGroup();
    await render();
    const chips = screen.getAllByRole('button').filter((b) => b.className === 'chip');
    const food = chips.find((b) => /food/i.test(b.textContent ?? ''))!;
    fireEvent.click(food);
    expect(food.getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(food);
    expect(food.getAttribute('aria-pressed')).toBe('false');
  });

  it('adds and removes a location, and explains a refusal', async () => {
    seedGroup();
    await render();
    ctl.geo = { ok: false, why: 'denied' };
    fireEvent.click(btn('Add location'));
    expect(await screen.findByText(/Location is blocked/)).toBeTruthy();
    ctl.geo = { ok: false, why: 'unavailable' };
    fireEvent.click(btn('Add location'));
    expect(await screen.findByText(/Couldn't get your location/)).toBeTruthy();
    ctl.geo = { ok: true, location: { lat: 1.5, lng: 2.5, name: null } };
    fireEvent.click(btn('Add location'));
    const remove = await screen.findByRole('button', { name: 'Remove' });
    fireEvent.click(remove);
    expect(await screen.findByRole('button', { name: 'Add location' })).toBeTruthy();
  });

  it('fills the form from a scanned bill, and links to itemising', async () => {
    seedGroup();
    ctl.scan = {
      receiptId: 'r1',
      status: 'needs_review',
      parsed: { merchant: 'Cafe Uno', grandTotal: 123400, date: '2026-01-02', currency: 'INR' },
      check: {},
      quota: { used: 1, limit: 30 },
    };
    api.handlers.writeExpense = () => ({});
    await render();
    fireEvent.change(screen.getByTestId('scan-input'), {
      target: { files: [new File(['x'], 'bill.jpg', { type: 'image/jpeg' })] },
    });
    expect(await screen.findByText('Some lines need a look before you save.')).toBeTruthy();
    expect((screen.getByLabelText('Amount in INR') as HTMLInputElement).value).toBe('1234.00');
    expect((screen.getByLabelText('What was it?') as HTMLInputElement).value).toBe('Cafe Uno');
    fireEvent.click(screen.getByText('Split it line by line'));
    expect(sessionStorage.getItem('waves.scan.g1')).toContain('Cafe Uno');
    fireEvent.click(btn('Save'));
    await waitFor(() => expect(calls('writeExpense')).toHaveLength(1));
    expect((calls('writeExpense')[0]!.args[0] as { receiptId: string }).receiptId).toBe('r1');
  });

  it('switches currency for a foreign scan, and says when scans run out', async () => {
    seedGroup();
    ctl.fx = { kind: 'fresh', record: USD_RATE };
    ctl.scan = {
      receiptId: 'r1',
      status: 'parsed',
      parsed: { merchant: '', grandTotal: 500, date: null, currency: 'USD' },
      check: {},
      quota: { used: 1, limit: 30 },
    };
    await render();
    fireEvent.change(screen.getByTestId('scan-input'), {
      target: { files: [new File(['x'], 'b.jpg')] },
    });
    expect(await screen.findByText('Filled in from the bill. Please check it.')).toBeTruthy();
    expect(screen.getByLabelText('Amount in USD')).toBeTruthy();
    const { ScanError } = await import('../../../src/lib/receiptScan');
    ctl.scan = new ScanError('SCAN_QUOTA_REACHED', 'quota');
    fireEvent.change(screen.getByTestId('scan-input'), {
      target: { files: [new File(['x'], 'b.jpg')] },
    });
    expect(await screen.findByText('You have used this month’s scans.')).toBeTruthy();
    ctl.scan = new Error('x');
    fireEvent.change(screen.getByTestId('scan-input'), {
      target: { files: [new File(['x'], 'b.jpg')] },
    });
    expect(await screen.findByText('Could not read that bill. Type it in instead.')).toBeTruthy();
  });

  it('uploads chosen receipts after saving and reports the ones that failed', async () => {
    seedGroup();
    api.handlers.writeExpense = () => ({});
    const attach = vi.fn(async () => {
      throw new Error('upload failed');
    });
    ctl.attach = attach;
    await render();
    fireEvent.change(screen.getByLabelText('Amount in INR'), { target: { value: '30' } });
    const receipt = screen.getByTestId('receipt-input');
    fireEvent.change(receipt, {
      target: {
        files: [
          new File(['a'], 'a.jpg', { type: 'image/jpeg' }),
          new File(['b'], 'b.jpg', { type: 'image/jpeg' }),
          new File(['c'], 'c.pdf', { type: 'application/pdf' }),
        ],
      },
    });
    expect(await screen.findByText('Pick a picture under 15 MB.')).toBeTruthy();
    fireEvent.click(btn('Remove b.jpg'));
    fireEvent.change(screen.getByLabelText('Who can see it'), { target: { value: 'parties' } });
    fireEvent.click(btn('Save'));
    await waitFor(() => expect(attach).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(api.router.replace).toHaveBeenCalledWith('/g/g1'));
  });
});

describe('ExpenseForm: families', () => {
  it('splits by family when the group has families', async () => {
    seedGroup();
    ctl.families = true;
    const units = { f1: { name: 'Team A', members: ['m1', 'm2'], head: 'm1' } };
    api.handlers.group = () => ({ ...GROUP, units, members: MEMBERS });
    api.handlers.writeExpense = () => ({});
    await render();
    fireEvent.change(screen.getByLabelText('Amount in INR'), { target: { value: '90' } });
    expect(await screen.findByText('Each subgroup pays')).toBeTruthy();
    expect(screen.getByText('On their own')).toBeTruthy();
    // pay as the family
    fireEvent.click(screen.getAllByRole('button', { name: 'Team A' })[0]!);
    fireEvent.click(btn('By size'));
    const familyChip = () => screen.getAllByRole('button', { name: /Team A/ }).at(-1)!;
    fireEvent.click(familyChip());
    expect(familyChip().getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(familyChip());
    expect(familyChip().getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(btn('By shares'));
    fireEvent.click(btn('People'));
    expect(screen.queryByText('Each subgroup pays')).toBeNull();
    fireEvent.click(btn('Subgroups'));
    fireEvent.click(btn('Split equally'));
    fireEvent.click(btn('Save'));
    await waitFor(() => expect(calls('writeExpense')).toHaveLength(1));
    expect(
      JSON.stringify((calls('writeExpense')[0]!.args[0] as { splitParams: unknown }).splitParams),
    ).toContain('units');
  });
});
