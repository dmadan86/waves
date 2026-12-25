/** The daily rate table: which stored rate answers, and what may be stored as "that day's". */

import { beforeEach, expect, it } from 'vitest';

import { fakeSupabase, type FakeSupabase } from '../_shared/test/backend.ts';
import { createClient } from '../_shared/test/realSupabase.ts';
import { supabaseFxStore } from './handler.ts';

const rate = (day: string, num = '3', source = 'ecb') => ({
  from_currency: 'KWD',
  to_currency: 'JPY',
  day,
  num,
  den: '1',
  source,
});

let backend: FakeSupabase;
let store: ReturnType<typeof supabaseFxStore>;
beforeEach(() => {
  backend = fakeSupabase();
  store = supabaseFxStore(
    createClient(backend.url, 'service', { global: { fetch: backend.fetch } }) as never,
  );
  backend.tables.fx_daily_rates = [
    rate('2026-10-28'),
    rate('2026-10-30', '4'),
    rate('2026-11-03', '5'),
    { ...rate('2026-11-01', '9'), from_currency: 'JPY', to_currency: 'KWD' },
  ];
});

it('finds the exact day of the exact pair', async () => {
  expect(await store.get('KWD', 'JPY', '2026-10-30')).toEqual({
    day: '2026-10-30',
    num: '4',
    den: '1',
    source: 'ecb',
  });
  expect(await store.get('KWD', 'JPY', '2026-11-01')).toBeNull();
});

it('takes the latest rate before the bill, and a later one only when there is none', async () => {
  expect((await store.nearest('KWD', 'JPY', '2026-11-01'))?.day).toBe('2026-10-30');
  expect((await store.nearest('KWD', 'JPY', '2026-10-01'))?.day).toBe('2026-10-28');
  expect(await store.nearest('KWD', 'EUR', '2026-10-01')).toBeNull();
});

it('never changes a rate already recorded for a day', async () => {
  const day = { day: '2026-10-30', num: '8', den: '1', source: 'currency-api' };
  await store.put('KWD', 'JPY', day);
  expect((await store.get('KWD', 'JPY', day.day))?.num).toBe('4');
  await store.put('KWD', 'JPY', { ...day, day: '2026-11-02' });
  expect((await store.get('KWD', 'JPY', '2026-11-02'))?.num).toBe('8');
});

it('never records a latest-only rate as some day’s own', async () => {
  await store.put('KWD', 'JPY', {
    day: '2026-11-02',
    num: '8',
    den: '1',
    source: 'exchangerate-api',
  });
  expect(await store.get('KWD', 'JPY', '2026-11-02')).toBeNull();
});

it('says so when the table cannot be read', async () => {
  backend.refuse.fx_daily_rates = { error: { message: 'timeout' }, status: 500 };
  await expect(store.get('KWD', 'JPY', '2026-11-02')).rejects.toThrow('timeout');
  await expect(store.nearest('KWD', 'JPY', '2026-11-02')).rejects.toThrow('timeout');
});
