import test from 'node:test';
import assert from 'node:assert/strict';
import { select } from './prune.mjs';

const day = (tier, d) => [`db/${tier}/${d}/waves-x.dump.age`, `db/${tier}/${d}/manifest.json`];
const dates = (n) =>
  Array.from({ length: n }, (_, i) => `2026-11-${String(i + 1).padStart(2, '0')}`);

test('keeps everything when under the limit', () => {
  assert.deepEqual(select(dates(14).flatMap((d) => day('daily', d))), []);
});

test('deletes the oldest daily dates, both files of each', () => {
  const out = select(dates(16).flatMap((d) => day('daily', d)));
  assert.deepEqual(out, [...day('daily', '2026-11-01'), ...day('daily', '2026-11-02')].sort());
});

test('tiers are independent and use their own limits', () => {
  const keys = [
    ...dates(9).flatMap((d) => day('weekly', d)),
    ...dates(13).flatMap((d) => day('monthly', d)),
    ...dates(14).flatMap((d) => day('daily', d)),
  ];
  assert.deepEqual(
    select(keys),
    [...day('monthly', '2026-11-01'), ...day('weekly', '2026-11-01')].sort(),
  );
});

test('several files on one date count as one date', () => {
  const keys = dates(14).flatMap((d) => day('daily', d));
  keys.push('db/daily/2026-11-14/waves-second-run.dump.age');
  assert.deepEqual(select(keys), []);
});

test('ignores unknown keys and never deletes the newest date', () => {
  const keys = ['db/other/2020-01-01/a', 'README', ...day('daily', '2026-12-07')];
  assert.deepEqual(select(keys, { daily: 1, weekly: 1, monthly: 1 }), []);
});
