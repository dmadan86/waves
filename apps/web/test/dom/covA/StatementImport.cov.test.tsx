// @vitest-environment happy-dom
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { api, installDom, mount } from '../harness';

const ctl = vi.hoisted(() => ({
  read: null as unknown,
  aiOutcome: null as unknown,
  freeFirst: false,
  mutate: null as unknown as (...a: unknown[]) => Promise<void>,
}));

vi.mock('@/lib/statementImport', async (orig) => ({
  ...(await orig<typeof import('../../../src/lib/statementImport')>()),
  readStatementFile: async () => {
    if (ctl.read instanceof Error) throw ctl.read;
    return ctl.read;
  },
}));
vi.mock('@/lib/meCloud', () => ({
  fetchFreeFirst: async () => ctl.freeFirst,
  callParseStatement: async () => ({}),
}));
vi.mock('@waves/core', async (orig) => ({
  ...(await orig<typeof import('@waves/core')>()),
  readStatementPages: async () => ctl.aiOutcome,
}));
vi.mock('@/lib/sync', async (orig) => {
  const real = await orig<typeof import('../../../src/lib/sync')>();
  const { emptyMirror } = await import('@waves/core');
  const mirror = emptyMirror();
  return {
    ...real,
    useSync: () => ({ ...real.useSync(), mirror, mutate: (...a: unknown[]) => ctl.mutate(...a) }),
  };
});

beforeAll(installDom);

const row = (index: number, description: string, amount: string, direction = 'debit') => ({
  index,
  date: '2026-01-0' + (index + 1),
  description,
  amount,
  direction,
  ref: null,
  balance: null,
  confidence: 1,
  warnings: [],
});
const ROWS = [
  row(0, 'Swiggy order', '45000'),
  row(1, 'Uber trip', '20000'),
  row(2, 'Salary', '5000000', 'credit'),
];
const PAGES = [{ kind: 'text', text: 'statement' }];

const setPlan = (plan: 'pro' | 'free') => {
  api.handlers['rpc:waves_my_plan'] = () => ({ data: { plan }, error: null });
};

async function pickFile() {
  const { StatementImport } = await import('../../../src/components/StatementImport');
  mount(<StatementImport profileId="p1" />);
  const button = await screen.findByText('Choose file');
  await waitFor(() => expect((button as HTMLButtonElement).disabled).toBe(false));
  const input = screen.getByTestId('statement-file') as HTMLInputElement;
  const file = new File(['a,b'], 'hdfc.csv', { type: 'text/csv' });
  fireEvent.change(input, { target: { files: [file] } });
}

beforeEach(() => {
  ctl.read = null;
  ctl.aiOutcome = null;
  ctl.freeFirst = false;
  ctl.mutate = async () => {};
  localStorage.clear();
});

describe('StatementImport on Pro', () => {
  it('reviews the rows, edits one and adds the ticked ones', async () => {
    setPlan('pro');
    ctl.read = { ok: true, bank: 'hdfc', currency: 'INR', rows: ROWS };
    const mutate = vi.fn(async () => {});
    ctl.mutate = mutate;
    await pickFile();
    expect(await screen.findByText('Review 3 rows')).toBeTruthy();
    expect(screen.getByText('Money out')).toBeTruthy();
    expect(screen.getByText('Money in')).toBeTruthy();
    const amount = screen.getByLabelText('Amount: Swiggy order') as HTMLInputElement;
    expect(amount.value).toBe('450.00');
    fireEvent.change(amount, { target: { value: '0' } });
    expect(await screen.findByText('Enter an amount above zero.')).toBeTruthy();
    const add = screen.getByText(/to my ledger/) as HTMLButtonElement;
    expect(add.disabled).toBe(true);
    fireEvent.change(amount, { target: { value: '500' } });
    fireEvent.change(screen.getByLabelText('Category: Uber trip'), {
      target: { value: 'transport' },
    });
    // untick and retick one row, then the select-all toggle
    const tick = screen.getByLabelText('Add this row: Salary') as HTMLInputElement;
    const wasTicked = tick.checked;
    fireEvent.click(tick);
    expect(tick.checked).toBe(!wasTicked);
    fireEvent.click(tick);
    const all = screen.getByLabelText('Select new rows') as HTMLInputElement;
    fireEvent.click(all);
    if (!/3 selected/.test(screen.getByTestId('selected-summary').textContent ?? ''))
      fireEvent.click(all);
    expect(screen.getByTestId('selected-summary').textContent).toMatch(/3 selected/);
    fireEvent.click(screen.getByText('Add 3 to my ledger'));
    expect(await screen.findByText('Added 3 entries')).toBeTruthy();
    expect(mutate).toHaveBeenCalledTimes(3);
    expect(JSON.stringify(mutate.mock.calls[0])).toContain('"recordKind":"txn"');
  });

  it('says so and keeps the review when a save fails', async () => {
    setPlan('pro');
    ctl.read = { ok: true, bank: 'hdfc', currency: 'INR', rows: ROWS.slice(0, 1) };
    ctl.mutate = async () => {
      throw new Error('offline');
    };
    await pickFile();
    fireEvent.click(await screen.findByText('Add 1 to my ledger'));
    expect(await screen.findByText('Some rows could not be added. Try again.')).toBeTruthy();
    expect(screen.getByText('Review 1 rows')).toBeTruthy();
  });

  it('sends an unknown layout to the reader and reviews what comes back', async () => {
    setPlan('pro');
    ctl.read = { ok: false, failure: 'unknown_layout', pages: PAGES };
    ctl.aiOutcome = {
      ok: true,
      rows: ROWS.slice(0, 2),
      currency: 'INR',
      openingBalance: null,
      quota: null,
      truncated: false,
    };
    await pickFile();
    expect(await screen.findByText('Review 2 rows')).toBeTruthy();
  });

  it.each([
    ['quota', "You have used this month's statement reads (30)."],
    ['rate', 'Too many requests. Wait a moment and try again.'],
    ['dense', 'A page held too many rows to read.'],
    ['weird', 'Something went wrong. Try again.'],
  ])('maps a reader failure %s to its message', async (reason, message) => {
    setPlan('pro');
    ctl.read = { ok: false, failure: 'no_transactions', pages: PAGES };
    ctl.aiOutcome = { ok: false, reason };
    await pickFile();
    expect(await screen.findByText(message)).toBeTruthy();
    expect(screen.getByText('Choose file')).toBeTruthy();
  });

  it('shows the read failure itself, and an empty reader result', async () => {
    setPlan('pro');
    ctl.read = { ok: false, failure: 'too_large' };
    await pickFile();
    expect(await screen.findByText('That file is too big.')).toBeTruthy();
  });

  it('says nothing was found when the reader returns no rows', async () => {
    setPlan('pro');
    ctl.read = { ok: true, bank: null, currency: 'INR', rows: [] };
    await pickFile();
    expect(await screen.findByText('No transactions were found.')).toBeTruthy();
  });

  it('falls back to a generic error when reading throws', async () => {
    setPlan('pro');
    ctl.read = new Error('boom');
    await pickFile();
    expect(await screen.findByText('Something went wrong. Try again.')).toBeTruthy();
  });
});

describe('StatementImport on Free', () => {
  it('previews three rows locally and counts down the free previews', async () => {
    setPlan('free');
    ctl.read = { ok: true, bank: 'hdfc', currency: 'INR', rows: ROWS };
    await pickFile();
    expect(await screen.findByText('Preview')).toBeTruthy();
    expect(screen.getByTestId('preview-summary').textContent).toMatch(/^3 transactions/);
    expect(screen.getByText('Swiggy order')).toBeTruthy();
    expect(screen.getByTestId('upgrade-card')).toBeTruthy();
    expect(screen.getByText(/Free previews left this month: 1/)).toBeTruthy();
    fireEvent.click(screen.getByText('Import another'));
    expect(await screen.findByText('Choose file')).toBeTruthy();
  });

  it('refuses once the free previews are spent', async () => {
    setPlan('free');
    ctl.read = { ok: true, bank: 'hdfc', currency: 'INR', rows: ROWS };
    const { PREVIEW_STORAGE_KEY, afterPreview } = await import('../../../src/lib/statementImport');
    let raw: string | null = null;
    for (let i = 0; i < 5; i++) raw = afterPreview(raw, new Date());
    localStorage.setItem(PREVIEW_STORAGE_KEY, raw!);
    await pickFile();
    expect(await screen.findByText('No free previews left this month.')).toBeTruthy();
    expect(screen.getByTestId('upgrade-card')).toBeTruthy();
  });

  it('offers Pro for a layout only Pro can read', async () => {
    setPlan('free');
    ctl.read = { ok: false, failure: 'unknown_layout', pages: PAGES };
    await pickFile();
    expect(
      await screen.findByText(
        'Only the five big banks are read on Free. Pro can read other layouts.',
      ),
    ).toBeTruthy();
  });

  it('spends the free first import on the reader, then upsells', async () => {
    setPlan('free');
    ctl.freeFirst = true;
    ctl.read = { ok: true, bank: 'hdfc', currency: 'INR', rows: ROWS, pages: PAGES };
    ctl.aiOutcome = {
      ok: true,
      rows: ROWS.slice(0, 1),
      currency: null,
      openingBalance: null,
      quota: null,
      truncated: false,
    };
    const { StatementImport } = await import('../../../src/components/StatementImport');
    mount(<StatementImport profileId="p1" />);
    expect(await screen.findByText('Your first statement is free')).toBeTruthy();
    fireEvent.change(screen.getByTestId('statement-file'), {
      target: { files: [new File(['x'], 'a.csv')] },
    });
    fireEvent.click(await screen.findByText('Add 1 to my ledger'));
    expect(await screen.findByText('Import every month with Pro')).toBeTruthy();
  });

  it('turns a paid-only reader answer into the upgrade card', async () => {
    setPlan('free');
    ctl.freeFirst = true;
    ctl.read = { ok: false, failure: 'unknown_layout', pages: PAGES };
    ctl.aiOutcome = { ok: false, reason: 'paid' };
    await pickFile();
    expect(await screen.findByTestId('upgrade-card')).toBeTruthy();
  });
});
