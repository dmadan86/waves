// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { STRINGS_BY_LANGUAGE } from '@/i18n';
import { MissingRatesCard } from '@/components/MissingRates';
import { mount, tick } from './covB-dom';

type Row = {
  id: string;
  cand?: boolean;
  deleted_at?: string | null;
  currentVersion?: { currency: string; fx: unknown; expense_date: string };
};
const env = vi.hoisted(() => ({
  currency: 'INR' as string | null,
  rows: [] as Row[],
  extraMissing: 0,
  pinned: null as unknown,
  block: false,
  mutateFails: false,
  writes: [] as unknown[],
  fetches: [] as string[],
}));

vi.mock('@/data/hooks', () => ({
  useGroup: () => ({
    group: { data: env.currency ? { default_currency: env.currency } : null },
    members: { data: [] },
    expenses: { rows: env.rows },
  }),
  useGroupFxRates: () => ({ data: [] }),
}));
vi.mock('@/sync', () => ({
  useSync: () => ({
    mutate: async (_k: unknown, _g: unknown, payload: unknown) => {
      if (env.mutateFails) throw new Error('x');
      env.writes.push(payload);
    },
  }),
}));
vi.mock('@/lib/guestGuard', () => ({ useGuestGuard: () => ({ blockWrite: () => env.block }) }));
vi.mock('@/lib/auth', () => ({ useViewerId: () => 'me' }));
vi.mock('@/lib/expenseEdit', () => ({
  editStateFromVersion: () => ({}),
  expenseWritePayload: (p: { expenseId: string; state: { fx: unknown } }) => ({
    id: p.expenseId,
    fx: p.state.fx,
  }),
}));
vi.mock('@/lib/tripRates', () => ({ tripRateFor: () => env.pinned }));
vi.mock('@/data/api', () => ({
  fetchFxRate: async (c: string) => {
    env.fetches.push(c);
    await new Promise((r) => setTimeout(r, 1));
    if (c === 'EUR') throw Object.assign(new Error('stale'), { stale: true });
    if (c === 'GBP') throw new Error('offline');
    return { rate: c };
  },
}));
vi.mock('@/lib/fxAutoRate', () => ({
  activeMemberId: () => 'me',
  selectBackfill: (rows: Row[]) => rows.filter((r) => r.cand),
  countMissing: (rows: Row[]) => rows.length + env.extraMissing,
  fetchKey: (c: string, d: string | null) => `${c}:${d}`,
  localToday: () => '2026-12-21',
  needsRate: (v: { fx: unknown }) => !v.fx,
  rateDateFor: (d: string) => d,
  backfillRateFor: (_v: unknown, _g: unknown, pinned: unknown, usable: unknown) => pinned ?? usable,
}));
vi.mock('@/lib/fxStale', () => ({
  lookupFromError: (e: { stale?: boolean }) =>
    e.stale ? { kind: 'stale', day: '2026-12-01', record: { rate: 'old' } } : { kind: 'failed' },
  usableRate: (f: { kind: string; record?: unknown }, accept: boolean) =>
    f.kind === 'fresh' || (f.kind === 'stale' && accept) ? f.record : null,
  staleLabel: (_d: string, tmpl: string) => tmpl,
  backfillOutcome: (p: { failed: number; updated: number; staleDays: string[] }) => {
    const stale = p.staleDays.length;
    return {
      staleCount: stale,
      allDone: p.failed === 0 && stale === 0,
      staleFrom: p.staleDays[0] ?? null,
      onlyStale: p.updated === 0 && p.failed === 0 && stale > 0,
      headline: p.failed > 0 ? 'partial' : p.updated === 0 && stale > 0 ? 'stale' : 'done',
    };
  },
}));

const en = STRINGS_BY_LANGUAGE.en;
const bill = (id: string, currency: string, extra: Partial<Row> = {}): Row => ({
  id,
  cand: true,
  deleted_at: null,
  currentVersion: { currency, fx: null, expense_date: '2026-11-01' },
  ...extra,
});

beforeEach(() => {
  env.currency = 'INR';
  env.rows = [];
  env.extraMissing = 0;
  env.pinned = null;
  env.block = false;
  env.mutateFails = false;
  env.writes = [];
  env.fetches = [];
});

describe('MissingRatesCard (mounted)', () => {
  it('is empty without a group currency or anything to fix', async () => {
    env.currency = null;
    env.rows = [bill('a', 'USD')];
    const a = await mount(<MissingRatesCard groupId="g" />);
    expect(a.text()).toBe('');
    env.currency = 'INR';
    env.rows = [];
    const b = await mount(<MissingRatesCard groupId="g" />);
    expect(b.text()).toBe('');
    await b.unmount();
  });

  it('a guest cannot run it', async () => {
    env.block = true;
    env.rows = [bill('a', 'USD')];
    const m = await mount(<MissingRatesCard groupId="g" />);
    await m.press(en.fx.missingRatesAction);
    expect(env.fetches).toEqual([]);
    await m.unmount();
  });

  it('fills fresh rates, skips stale and offline ones, then uses stale rates on request', async () => {
    env.extraMissing = 1;
    env.rows = [
      bill('a', 'USD'),
      bill('b', 'USD'),
      bill('c', 'EUR'),
      bill('d', 'GBP'),
      bill('gone', 'USD', { deleted_at: 'x' }),
      bill('nov', 'USD', { currentVersion: undefined }),
      bill('has', 'USD', {
        currentVersion: { currency: 'USD', fx: { r: 1 }, expense_date: 'x' },
      }),
    ];
    const m = await mount(<MissingRatesCard groupId="g" />);
    expect(m.text()).toContain(en.fx.missingRatesLead);
    expect(m.text()).toContain(en.fx.missingRatesOthers);
    await m.press(en.fx.missingRatesAction);
    await tick(20);
    expect(env.fetches.filter((c) => c === 'USD')).toHaveLength(1);
    expect(env.writes).toEqual([
      { id: 'a', fx: { rate: 'USD' } },
      { id: 'b', fx: { rate: 'USD' } },
    ]);
    expect(m.text()).toContain(en.fx.missingRatesStale.replace('{n}', '1'));
    await m.press(en.fx.missingRatesUseStale);
    await tick(20);
    expect(env.writes).toContainEqual({ id: 'c', fx: { rate: 'old' } });
    expect(m.byLabel(en.fx.retryRate)).not.toBeNull();
    await m.unmount();
  });

  it('only stale rates: the explanation is the headline', async () => {
    env.rows = [bill('c', 'EUR')];
    const m = await mount(<MissingRatesCard groupId="g" />);
    await m.press(en.fx.missingRatesAction);
    await tick(10);
    expect(m.text()).toContain(en.fx.missingRatesStale.replace('{n}', '1'));
    expect(m.byLabel(en.fx.missingRatesUseStale)).not.toBeNull();
    await m.unmount();
  });

  it('a pinned trip rate needs no fetch; all done; a refused write counts as failed', async () => {
    env.pinned = { rate: 'trip' };
    env.rows = [bill('a', 'USD')];
    const m = await mount(<MissingRatesCard groupId="g" />);
    await m.press(en.fx.missingRatesAction);
    await tick(5);
    expect(env.fetches).toEqual([]);
    expect(env.writes).toEqual([{ id: 'a', fx: { rate: 'trip' } }]);
    expect(m.byLabel(en.fx.retryRate)).toBeNull();
    await m.unmount();

    env.mutateFails = true;
    const f = await mount(<MissingRatesCard groupId="g" />);
    await f.press(en.fx.missingRatesAction);
    await tick(5);
    expect(f.byLabel(en.fx.retryRate)).not.toBeNull();
    await f.unmount();
  });
});
