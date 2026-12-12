import { describe, expect, it } from 'vitest';
import type { Goal, IncomeStream } from '../../../packages/core/src/forecast/types';
import {
  createForecastStore,
  EMPTY_FORECAST_STATE,
  parseState,
  serializeState,
  type ForecastBackend,
  type ForecastState,
} from '../src/lib/forecast/store';

const stream = (id: string, amount = 12345678901234567890n): IncomeStream => ({
  id,
  name: 'Salary',
  shape: 'fixed',
  currency: 'INR',
  amount,
  cadence: 'monthly',
  interval: 1,
  secondDay: null,
  anchorDate: '2026-01-01',
  endDate: null,
  workDays: [],
  low: null,
  expected: 98765432109876543210n,
  source: 'declared',
});

const goal = (id: string): Goal => ({
  id,
  name: 'Reserve',
  currency: 'INR',
  target: 12345678901234567890n,
  dueDate: '2027-01-01',
  saved: 98765432109876543210n,
  startFrom: null,
  priority: null,
});

function memoryBackend(initial: ForecastState | null = null) {
  const data = new Map<string, ForecastState>();
  if (initial) data.set('owner', initial);
  let active = 0;
  let maxActive = 0;
  const backend: ForecastBackend = {
    async load(ownerId) {
      return data.get(ownerId) ?? null;
    },
    async save(ownerId, state) {
      active += 1;
      maxActive = Math.max(active, maxActive);
      await Promise.resolve();
      data.set(ownerId, state);
      active -= 1;
    },
    async forgetOwner(ownerId) {
      data.delete(ownerId);
    },
    async forgetEverything() {
      data.clear();
    },
  };
  return { backend, data, maxActive: () => maxActive };
}

describe('forecast store', () => {
  it('round-trips bigint values as decimal strings', () => {
    const state: ForecastState = {
      streams: [stream('s')],
      goals: [goal('g')],
      cash: 123456789012345678901n,
      cashAsOf: '2026-12-12',
    };
    const raw = serializeState(state);
    expect(raw).toContain('"12345678901234567890"');
    expect(parseState(raw)).toEqual(state);
  });

  it('drops malformed entries instead of throwing', () => {
    const parsed = parseState(
      JSON.stringify(
        {
          streams: [
            { ...stream('ok'), amount: '5' },
            { ...stream('bad'), amount: 5 },
          ],
          goals: [
            { ...goal('ok'), target: '9', saved: '2' },
            { ...goal('bad'), dueDate: 'yesterday' },
          ],
          cash: 'broken',
          cashAsOf: 'bad',
        },
        (_key, value: unknown) => (typeof value === 'bigint' ? value.toString() : value),
      ),
    );
    expect(parsed.streams.map((item) => item.id)).toEqual(['ok']);
    expect(parsed.goals.map((item) => item.id)).toEqual(['ok']);
    expect(parsed.cash).toBeNull();
    expect(parsed.cashAsOf).toBeNull();
    expect(parseState('{')).toBe(EMPTY_FORECAST_STATE);
  });

  it('puts and removes streams and goals, replacing by id', async () => {
    const store = createForecastStore(memoryBackend().backend);
    await store.putStream('owner', stream('s', 1n));
    await store.putStream('owner', stream('s', 2n));
    await store.putGoal('owner', goal('g'));
    await store.putGoal('owner', { ...goal('g'), saved: 4n });
    expect(store.get('owner').streams).toHaveLength(1);
    expect(store.get('owner').streams[0]?.amount).toBe(2n);
    expect(store.get('owner').goals[0]?.saved).toBe(4n);
    await store.removeStream('owner', 's');
    await store.removeGoal('owner', 'g');
    expect(store.get('owner')).toEqual({ ...EMPTY_FORECAST_STATE, streams: [], goals: [] });
  });

  it('rejects additions beyond the stream and goal limits', async () => {
    const store = createForecastStore(memoryBackend().backend);
    for (let i = 0; i < 20; i += 1) await store.putStream('owner', stream(String(i)));
    await expect(store.putStream('owner', stream('extra'))).rejects.toThrow('limit');
    for (let i = 0; i < 100; i += 1) await store.putGoal('owner', goal(String(i)));
    await expect(store.putGoal('owner', goal('extra'))).rejects.toThrow('limit');
  });

  it('serializes disk writes and preserves concurrent updates', async () => {
    const memory = memoryBackend();
    const store = createForecastStore(memory.backend);
    await Promise.all([
      store.putStream('owner', stream('s')),
      store.setCash('owner', 42n, '2026-12-12'),
    ]);
    expect(memory.maxActive()).toBe(1);
    expect(store.get('owner').streams).toHaveLength(1);
    expect(store.get('owner').cash).toBe(42n);
  });

  it('keeps get referentially stable and notifies subscribers on changes', async () => {
    const store = createForecastStore(memoryBackend().backend);
    const initial = store.get('owner');
    expect(store.get('owner')).toBe(initial);
    let calls = 0;
    const unsubscribe = store.subscribe(() => {
      calls += 1;
    });
    await store.putStream('owner', stream('s'));
    expect(store.get('owner')).not.toBe(initial);
    expect(store.get('owner')).toBe(store.get('owner'));
    expect(calls).toBeGreaterThan(0);
    unsubscribe();
  });

  it('forgets an owner after removing persisted state', async () => {
    const memory = memoryBackend();
    const store = createForecastStore(memory.backend);
    await store.putStream('owner', stream('s'));
    await store.forgetOwner('owner');
    expect(memory.data.has('owner')).toBe(false);
    expect(store.get('owner')).toBe(EMPTY_FORECAST_STATE);
    expect(store.loaded('owner')).toBe(true);
  });
});
