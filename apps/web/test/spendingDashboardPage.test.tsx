import { renderToString } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({
  txns: [] as unknown[],
  people: [] as unknown[],
  hydrated: true,
}));

vi.mock('../src/lib/sync', () => ({
  useSync: () => ({ mirror: {}, hydrated: state.hydrated, error: null, mutate: vi.fn() }),
}));
vi.mock('../src/lib/me', async (orig) => ({
  ...(await orig<typeof import('../src/lib/me')>()),
  ledgerTxns: () => state.txns,
}));
vi.mock('../src/lib/waves', () => ({
  waves: { peopleBalances: () => Promise.resolve(state.people) },
}));

beforeEach(() => {
  state.txns = [];
  state.people = [];
  state.hydrated = true;
});

const d = new Date();
const iso = (offset: number) => {
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate() - offset);
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
};
const txn = (id: string, kind: 'expense' | 'income', amount: bigint, date: string) => ({
  id,
  kind,
  amount,
  currency: 'INR',
  category: kind === 'expense' ? 'food' : null,
  note: null,
  date,
  loanId: null,
  recurringId: null,
});

async function open(): Promise<string> {
  const [{ Language }, { StringsProvider }, { SpendingDashboard }] = await Promise.all([
    import('../src/i18n'),
    import('../src/i18n-context'),
    import('../src/components/SpendingDashboard'),
  ]);
  return renderToString(
    <StringsProvider language={Language.En} locale="en-GB">
      <SpendingDashboard profileId="p1" />
    </StringsProvider>,
  );
}

// Server render: effects do not run, so this covers the first paint of each state.
describe('SpendingDashboard', () => {
  it('says it is loading before the ledger is ready', async () => {
    state.hydrated = false;
    const html = await open();
    expect(html).toContain('role="status"');
    expect(html).toContain('<h1>Spending</h1>');
  });

  it('shows the empty state for an empty ledger', async () => {
    expect(await open()).toContain('No entries yet');
  });

  it('totals real entries and keeps empty cards honest', async () => {
    state.txns = [txn('a', 'expense', 25_000n, iso(0)), txn('b', 'expense', 5_000n, iso(0))];
    const html = await open();
    expect(html).toContain('data-testid="spending-spent"');
    expect(html).toMatch(/data-testid="spending-spent">[^<]*300/);
    // No income entered: no invented "left" or "saved" figure.
    expect(html).toContain('Needs an income entry');
    expect(html).toContain('Add an income entry for this period to see where it went.');
    expect(html).not.toMatch(/NaN|Infinity|undefined/);
  });

  it('turns income into left, saved and an allocation', async () => {
    state.txns = [txn('i', 'income', 100_000n, iso(0)), txn('a', 'expense', 25_000n, iso(0))];
    const html = await open();
    expect(html).toContain('75% of income');
    expect(html).not.toContain('Needs an income entry');
  });
});
